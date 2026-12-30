import type { Model } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import type { Member } from '../../nestar-api/src/libs/dto/member/member';
import type { Property } from '../../nestar-api/src/libs/dto/property/property';
import { NestarBatchService } from './nestar-batch.service';

function fixture() {
	const properties = vi.fn().mockReturnValue({ exec: async () => ({ modifiedCount: 3 }) });
	const members = vi.fn().mockReturnValue({ exec: async () => ({ modifiedCount: 2 }) });
	const batch = new NestarBatchService(
		{ updateMany: properties } as unknown as Model<Property>,
		{ updateMany: members } as unknown as Model<Member>,
	);
	return { properties, members, batch };
}

describe('NestarBatchService', () => {
	it('recalculates existing ranks without touching timestamps or resetting counters', async () => {
		const { properties, members, batch } = fixture();
		await batch.refreshRanks();
		expect(properties).toHaveBeenCalledExactlyOnceWith(
			{ propertyStatus: 'ACTIVE' },
			[
				{
					$set: {
						propertyRank: {
							$add: [
								{ $multiply: [{ $ifNull: ['$propertyLikes', 0] }, 2] },
								{ $multiply: [{ $ifNull: ['$propertyViews', 0] }, 1] },
							],
						},
					},
				},
			],
			{ timestamps: false },
		);
		expect(members).toHaveBeenCalledExactlyOnceWith(
			{ memberType: 'AGENT', memberStatus: 'ACTIVE' },
			[
				{
					$set: {
						memberRank: {
							$add: [
								{ $multiply: [{ $ifNull: ['$memberProperties', 0] }, 5] },
								{ $multiply: [{ $ifNull: ['$memberArticles', 0] }, 3] },
								{ $multiply: [{ $ifNull: ['$memberLikes', 0] }, 2] },
								{ $multiply: [{ $ifNull: ['$memberViews', 0] }, 1] },
							],
						},
					},
				},
			],
			{ timestamps: false },
		);
	});

	it('skips overlapping runs and permits a new run after failure', async () => {
		const { properties, members, batch } = fixture();
		properties.mockReturnValueOnce({
			exec: async () => {
				throw new Error('failed');
			},
		});
		const first = batch.refreshRanks();
		await batch.refreshRanks();
		await expect(first).rejects.toThrow('properties');
		expect(properties).toHaveBeenCalledOnce();
		expect(members).toHaveBeenCalledOnce();
		await batch.refreshRanks();
		expect(properties).toHaveBeenCalledTimes(2);
		expect(members).toHaveBeenCalledTimes(2);
	});
});
