import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, type TestingModule } from '@nestjs/testing';
import { createHash } from 'node:crypto';
import { mongo, Types } from 'mongoose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Message } from '../../libs/enums/common.enum';
import { MemberStatus } from '../../libs/enums/member.enum';
import { FollowService } from './follow.service';

describe('FollowService', () => {
	let module: TestingModule;
	let service: FollowService;
	const followerId = new Types.ObjectId();
	const followingId = new Types.ObjectId();
	const pair = { followerId, followingId };
	const session = {};
	const create = vi.fn();
	const save = vi.fn();
	const transaction = vi.fn();
	const exists = vi.fn();
	const findOneAndDelete = vi.fn();
	const find = vi.fn();
	const aggregate = vi.fn();
	class FollowModel {
		static db = { transaction };
		static exists = exists;
		static findOneAndDelete = findOneAndDelete;
		static find = find;
		static aggregate = aggregate;
		constructor(private readonly input: object) {
			create(input);
		}
		save = save;
		toObject() {
			return this.input;
		}
	}
	const members = { exists: vi.fn(), updateOne: vi.fn() };
	const existsResult = (value: object | null) => ({
		exec: vi.fn().mockResolvedValue(value),
		session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue(value) }),
	});
	const updateResult = (matchedCount: number) => ({ exec: vi.fn().mockResolvedValue({ matchedCount }) });

	beforeEach(async () => {
		vi.resetAllMocks();
		transaction.mockImplementation(async (callback) => callback(session));
		members.exists.mockReturnValue(existsResult({ _id: followerId }));
		members.updateOne.mockReturnValue(updateResult(1));
		exists.mockReturnValue(existsResult(null));
		module = await Test.createTestingModule({
			providers: [
				FollowService,
				{ provide: getModelToken('Follow'), useValue: FollowModel },
				{ provide: getModelToken('Member'), useValue: members },
			],
		}).compile();
		service = module.get(FollowService);
	});

	afterEach(async () => {
		await module?.close();
	});

	it('creates a unique directed edge and updates both active members in the same transaction', async () => {
		const _id = new Types.ObjectId(
			createHash('sha256')
				.update(`${followerId.toHexString()}:${followingId.toHexString()}`)
				.digest('hex')
				.slice(0, 24),
		);
		await expect(service.subscribe(followerId, followingId.toHexString())).resolves.toEqual({ _id, ...pair });
		expect(members.exists).toHaveBeenCalledWith({ _id: followerId, memberStatus: MemberStatus.ACTIVE });
		expect(exists).toHaveBeenCalledWith(pair);
		expect(members.updateOne).toHaveBeenNthCalledWith(
			1,
			{ _id: followerId, memberStatus: MemberStatus.ACTIVE },
			{ $inc: { memberFollowings: 1 } },
			{ session },
		);
		expect(members.updateOne).toHaveBeenNthCalledWith(
			2,
			{ _id: followingId, memberStatus: MemberStatus.ACTIVE },
			{ $inc: { memberFollowers: 1 } },
			{ session },
		);
		expect(save).toHaveBeenCalledWith({ session });
	});

	it('rejects invalid IDs, self-subscription and an existing directed pair', async () => {
		await expect(service.subscribe(followerId, 'bad-id')).rejects.toBeInstanceOf(BadRequestException);
		await expect(service.subscribe(followerId, followerId.toHexString().toUpperCase())).rejects.toThrow(
			Message.SELF_SUBSCRIPTION_DENIED,
		);
		expect(transaction).not.toHaveBeenCalled();
		exists.mockReturnValue(existsResult({ _id: new Types.ObjectId() }));
		await expect(service.subscribe(followerId, followingId.toHexString())).rejects.toBeInstanceOf(ConflictException);
		expect(members.updateOne).not.toHaveBeenCalled();
		expect(save).not.toHaveBeenCalled();
	});

	it('requires active actor and target without creating an edge for a blocked or missing member', async () => {
		members.exists.mockReturnValueOnce(existsResult(null));
		await expect(service.subscribe(followerId, followingId.toHexString())).rejects.toBeInstanceOf(ForbiddenException);
		members.updateOne.mockReturnValueOnce(updateResult(1)).mockReturnValueOnce(updateResult(0));
		await expect(service.subscribe(followerId, followingId.toHexString())).rejects.toBeInstanceOf(NotFoundException);
		expect(create).not.toHaveBeenCalled();
	});

	it('sanitizes a concurrent duplicate insert failure within the transaction', async () => {
		save.mockRejectedValue(new mongo.MongoServerError({ code: 11000, message: 'synthetic duplicate pair detail' }));
		await expect(service.subscribe(followerId, followingId.toHexString())).rejects.toThrow(Message.CREATE_FAILED);
		expect(transaction).toHaveBeenCalledOnce();
	});

	it('deletes only the owned edge and allows cleanup of missing targets without negative counters', async () => {
		const removed = { _id: new Types.ObjectId(), ...pair };
		findOneAndDelete
			.mockReturnValueOnce({ exec: vi.fn().mockResolvedValue({ toObject: () => removed }) })
			.mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(null) });
		members.updateOne.mockReturnValue(updateResult(0));
		await expect(service.unsubscribe(followerId, followingId.toHexString())).resolves.toEqual(removed);
		expect(findOneAndDelete).toHaveBeenCalledWith(pair, { session });
		expect(members.updateOne).toHaveBeenNthCalledWith(
			1,
			{ _id: followerId, memberStatus: MemberStatus.ACTIVE, memberFollowings: { $gte: 1 } },
			{ $inc: { memberFollowings: -1 } },
			{ session },
		);
		expect(members.updateOne).toHaveBeenNthCalledWith(
			2,
			{ _id: followingId, memberFollowers: { $gte: 1 } },
			{ $inc: { memberFollowers: -1 } },
			{ session },
		);
		await expect(service.unsubscribe(followerId, followingId.toHexString())).rejects.toBeInstanceOf(NotFoundException);
		expect(members.updateOne).toHaveBeenCalledTimes(2);
	});

	it('filters visible profiles before pagination and count with stable sort for both list directions', async () => {
		aggregate.mockReturnValue({ exec: vi.fn().mockResolvedValue([]) });
		const paging = { page: 2, limit: 10 };
		await expect(
			service.getMemberFollowings({ ...paging, search: { followerId: followerId.toHexString() } }),
		).resolves.toEqual({ list: [], metaCounter: [{ total: 0 }] });
		await expect(
			service.getMemberFollowers({ ...paging, search: { followingId: followingId.toHexString() } }),
		).resolves.toEqual({ list: [], metaCounter: [{ total: 0 }] });
		const statuses = { $in: [MemberStatus.ACTIVE, MemberStatus.BLOCK] };
		expect(members.exists).toHaveBeenNthCalledWith(1, { _id: followerId, memberStatus: statuses });
		expect(members.exists).toHaveBeenNthCalledWith(2, { _id: followingId, memberStatus: statuses });
		const listPipeline = (owner: object, profileField: string, dataField: string) => [
			{ $match: owner },
			{ $sort: { createdAt: -1, _id: -1 } },
			{
				$lookup: {
					from: 'members',
					localField: profileField,
					foreignField: '_id',
					pipeline: [
						{ $match: { memberStatus: statuses } },
						{ $project: { memberPassword: 0, accessToken: 0, authorization: 0 } },
					],
					as: dataField,
				},
			},
			{ $unwind: '$' + dataField },
			{ $facet: { list: [{ $skip: 10 }, { $limit: 10 }], metaCounter: [{ $count: 'total' }] } },
		];
		expect(aggregate).toHaveBeenNthCalledWith(1, listPipeline({ followerId }, 'followingId', 'followingData'));
		expect(aggregate).toHaveBeenNthCalledWith(2, listPipeline({ followingId }, 'followerId', 'followerData'));
	});

	it('rejects missing required search IDs and returns an empty list for invisible owners', async () => {
		const paging = { page: 1, limit: 10 };
		await expect(
			service.getMemberFollowings({ ...paging, search: { followingId: followingId.toHexString() } }),
		).rejects.toBeInstanceOf(BadRequestException);
		await expect(
			service.getMemberFollowers({ ...paging, search: { followerId: followerId.toHexString() } }),
		).rejects.toBeInstanceOf(BadRequestException);
		await expect(
			service.getMemberFollowings({ ...paging, limit: 101, search: { followerId: followerId.toHexString() } }),
		).rejects.toBeInstanceOf(BadRequestException);
		members.exists.mockReturnValue(existsResult(null));
		await expect(
			service.getMemberFollowers({ ...paging, search: { followingId: followingId.toHexString() } }),
		).resolves.toEqual({ list: [], metaCounter: [{ total: 0 }] });
		expect(aggregate).not.toHaveBeenCalled();
	});

	it('batch-resolves only the requested directed viewer relationships with no duplicate state', async () => {
		await expect(service.findViewerFollows(followerId, [])).resolves.toEqual([]);
		expect(find).not.toHaveBeenCalled();
		const select = vi
			.fn()
			.mockReturnValue({ lean: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue([pair, pair]) }) });
		find.mockReturnValue({ select });
		await expect(service.findViewerFollows(followerId, [followingId])).resolves.toEqual([
			{ ...pair, myFollowing: true },
		]);
		expect(find).toHaveBeenCalledWith({ followerId, followingId: { $in: [followingId] } });
		expect(select).toHaveBeenCalledWith('followingId followerId -_id');
	});
});
