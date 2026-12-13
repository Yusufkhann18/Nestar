import { mongo, Types } from 'mongoose';
import type { ClientSession, Model } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import type { ViewInput } from '../../libs/dto/view/view.input';
import type { View } from '../../libs/dto/view/view';
import { ViewGroup } from '../../libs/enums/view.enum';
import { ViewService } from './view.service';

const view: ViewInput = {
	memberId: new Types.ObjectId(),
	viewGroup: ViewGroup.MEMBER,
	viewRefId: new Types.ObjectId(),
};

function setup(legacyView?: ViewInput) {
	const documents = new Map<string, ViewInput>();
	if (legacyView) documents.set(new Types.ObjectId().toHexString(), legacyView);

	const exists = vi.fn((filter: ViewInput) => ({
		session: vi.fn(() => ({
			exec: async () =>
				[...documents.values()].find(
					(document) =>
						document.memberId.equals(filter.memberId) &&
						document.viewGroup === filter.viewGroup &&
						document.viewRefId.equals(filter.viewRefId),
				),
		})),
	}));
	const updateOne = vi.fn(({ _id }: { _id: Types.ObjectId }, { $setOnInsert }: { $setOnInsert: ViewInput }) => ({
		exec: async () => {
			const key = _id.toHexString();
			if (documents.has(key)) return { upsertedCount: 0 };
			documents.set(key, $setOnInsert);
			return { upsertedCount: 1 };
		},
	}));
	const service = new ViewService({ exists, updateOne } as unknown as Model<View>);
	return { service, documents, updateOne };
}

describe('ViewService', () => {
	it('returns true for just one concurrent insert of the same view', async () => {
		const { service, documents, updateOne } = setup();

		const result = await Promise.all([service.recordView(view), service.recordView(view)]);

		expect(result.filter(Boolean)).toHaveLength(1);
		expect(documents.size).toBe(1);
		expect(updateOne.mock.calls[0][0]._id.equals(updateOne.mock.calls[1][0]._id)).toBe(true);
	});

	it('recognizes a legacy view stored under a generated ObjectId', async () => {
		const { service, updateOne } = setup(view);

		await expect(service.recordView(view)).resolves.toBe(false);
		expect(updateOne).not.toHaveBeenCalled();
	});

	it('assigns different IDs to the same member and target in different groups', async () => {
		const { service, documents } = setup();

		await expect(service.recordView(view)).resolves.toBe(true);
		await expect(
			service.recordView({ memberId: view.memberId, viewRefId: view.viewRefId, viewGroup: ViewGroup.ARTICLE }),
		).resolves.toBe(true);
		expect(documents.size).toBe(2);
	});

	it('propagates a duplicate-key failure to the transaction owner', async () => {
		const { service, updateOne } = setup();
		const error = new mongo.MongoServerError({ code: 11000, message: 'test duplicate key' });
		const session = {} as ClientSession;
		updateOne.mockReturnValueOnce({ exec: async () => Promise.reject(error) });

		await expect(service.recordView(view, session)).rejects.toBe(error);
		expect(updateOne).toHaveBeenCalledWith(
			{ _id: expect.any(Types.ObjectId) },
			{ $setOnInsert: expect.objectContaining(view) },
			{ upsert: true, timestamps: false, session },
		);
	});
});
