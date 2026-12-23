import { BadRequestException, ConflictException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Types, mongo } from 'mongoose';
import type { Model } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import type { BoardArticle } from '../../libs/dto/board-article/board-article';
import type { Like } from '../../libs/dto/like/like';
import type { Member } from '../../libs/dto/member/member';
import type { Property } from '../../libs/dto/property/property';
import { BoardArticleStatus } from '../../libs/enums/board-article.enum';
import { LikeGroup } from '../../libs/enums/like.enum';
import { MemberStatus } from '../../libs/enums/member.enum';
import { PropertyStatus } from '../../libs/enums/property.enum';
import { LikeService } from './like.service';

function sessionQuery<T>(value: T) {
	return { session: () => ({ lean: () => ({ exec: async () => value }), exec: async () => value }) };
}

function fixture() {
	const actorId = new Types.ObjectId();
	const refId = new Types.ObjectId();
	const session = {};
	const transaction = vi.fn(async (run: (session: object) => Promise<unknown>) => run(session));
	const findOne = vi.fn().mockReturnValue(sessionQuery(null));
	const create = vi.fn().mockResolvedValue([]);
	const deleteOne = vi.fn().mockReturnValue({ exec: async () => ({ deletedCount: 1 }) });
	const select = vi
		.fn()
		.mockReturnValue({ lean: () => ({ exec: async () => [{ memberId: actorId, likeRefId: refId }] }) });
	const find = vi.fn().mockReturnValue({ select });
	const likes = { db: { transaction }, findOne, create, deleteOne, find } as unknown as Model<Like>;
	const returnTarget = { _id: refId };
	const targetModel = () => ({
		exists: vi.fn().mockReturnValue(sessionQuery({ _id: refId })),
		findOneAndUpdate: vi.fn().mockReturnValue({ select: () => ({ lean: () => ({ exec: async () => returnTarget }) }) }),
	});
	const members = targetModel();
	const properties = targetModel();
	const articles = targetModel();
	const service = new LikeService(
		likes,
		members as unknown as Model<Member>,
		properties as unknown as Model<Property>,
		articles as unknown as Model<BoardArticle>,
	);
	return {
		actorId,
		refId,
		session,
		transaction,
		findOne,
		create,
		deleteOne,
		find,
		select,
		members,
		properties,
		articles,
		service,
	};
}

function expectedCounter(counter: string, delta: number) {
	return [{ $set: { [counter]: { $max: [0, { $add: [{ $max: [0, { $ifNull: [`$${counter}`, 0] }] }, delta] }] } } }];
}

describe('LikeService', () => {
	it('creates likes by group and atomically increments the corresponding active target counter', async () => {
		const f = fixture();
		await f.service.likeTargetMember(f.actorId, f.refId.toHexString());
		await f.service.likeTargetProperty(f.actorId, f.refId.toHexString());
		await f.service.likeTargetBoardArticle(f.actorId, f.refId.toHexString());
		for (const [i, group] of [LikeGroup.MEMBER, LikeGroup.PROPERTY, LikeGroup.ARTICLE].entries()) {
			expect(f.create).toHaveBeenNthCalledWith(
				i + 1,
				[expect.objectContaining({ memberId: f.actorId, likeRefId: f.refId, likeGroup: group })],
				{ session: f.session },
			);
		}
		expect(f.members.findOneAndUpdate).toHaveBeenCalledWith(
			{ _id: f.refId, memberStatus: MemberStatus.ACTIVE },
			expectedCounter('memberLikes', 1),
			{ session: f.session, new: true },
		);
		expect(f.properties.findOneAndUpdate).toHaveBeenCalledWith(
			{ _id: f.refId, propertyStatus: PropertyStatus.ACTIVE },
			expectedCounter('propertyLikes', 1),
			{ session: f.session, new: true },
		);
		expect(f.articles.findOneAndUpdate).toHaveBeenCalledWith(
			{ _id: f.refId, articleStatus: BoardArticleStatus.ACTIVE },
			expectedCounter('articleLikes', 1),
			{ session: f.session, new: true },
		);
		expect(f.transaction).toHaveBeenCalledTimes(3);
	});

	it('removes an existing same-group like and clamps the counter at zero', async () => {
		const f = fixture();
		const existingId = new Types.ObjectId();
		f.findOne.mockReturnValueOnce(sessionQuery({ _id: existingId, likeGroup: LikeGroup.PROPERTY }));
		await f.service.likeTargetProperty(f.actorId, f.refId.toHexString());
		expect(f.deleteOne).toHaveBeenCalledWith(
			{ _id: existingId, memberId: f.actorId, likeRefId: f.refId, likeGroup: LikeGroup.PROPERTY },
			{ session: f.session },
		);
		expect(f.create).not.toHaveBeenCalled();
		expect(f.properties.findOneAndUpdate).toHaveBeenCalledWith(
			{ _id: f.refId, propertyStatus: PropertyStatus.ACTIVE },
			expectedCounter('propertyLikes', -1),
			{ session: f.session, new: true },
		);
	});

	it('does not mutate counters if the same pair belongs to another group', async () => {
		const f = fixture();
		f.findOne.mockReturnValueOnce(sessionQuery({ _id: new Types.ObjectId(), likeGroup: LikeGroup.MEMBER }));
		await expect(f.service.likeTargetProperty(f.actorId, f.refId.toHexString())).rejects.toBeInstanceOf(
			ConflictException,
		);
		expect(f.create).not.toHaveBeenCalled();
		expect(f.deleteOne).not.toHaveBeenCalled();
		expect(f.properties.findOneAndUpdate).not.toHaveBeenCalled();
	});

	it('retries a duplicate insertion in a fresh transaction without applying the increment twice', async () => {
		const f = fixture();
		const duplicate = new mongo.MongoServerError({ message: 'duplicate', code: 11000 });
		f.create.mockRejectedValueOnce(duplicate).mockRejectedValueOnce(duplicate);
		f.findOne
			.mockReturnValueOnce(sessionQuery(null))
			.mockReturnValueOnce(sessionQuery(null))
			.mockReturnValueOnce(sessionQuery({ _id: new Types.ObjectId(), likeGroup: LikeGroup.ARTICLE }));
		await f.service.likeTargetBoardArticle(f.actorId, f.refId.toHexString());
		expect(f.transaction).toHaveBeenCalledTimes(3);
		expect(f.deleteOne).toHaveBeenCalledOnce();
		expect(f.articles.findOneAndUpdate).toHaveBeenCalledOnce();
		expect(f.articles.findOneAndUpdate).toHaveBeenCalledWith(
			{ _id: f.refId, articleStatus: BoardArticleStatus.ACTIVE },
			expectedCounter('articleLikes', -1),
			{ session: f.session, new: true },
		);
	});

	it('preserves the database error once duplicate retries are exhausted', async () => {
		const f = fixture();
		const duplicate = new mongo.MongoServerError({ message: 'duplicate', code: 11000 });
		f.create.mockRejectedValue(duplicate);
		await expect(f.service.likeTargetProperty(f.actorId, f.refId.toHexString())).rejects.toBe(duplicate);
		expect(f.transaction).toHaveBeenCalledTimes(5);
		expect(f.properties.findOneAndUpdate).not.toHaveBeenCalled();
	});

	it('rejects malformed ID, inactive actor and inactive target before updating likes', async () => {
		const f = fixture();
		await expect(f.service.likeTargetProperty(f.actorId, 'bad-id')).rejects.toBeInstanceOf(BadRequestException);
		f.members.exists.mockReturnValueOnce(sessionQuery(null));
		await expect(f.service.likeTargetProperty(f.actorId, f.refId.toHexString())).rejects.toBeInstanceOf(
			UnauthorizedException,
		);
		f.properties.exists.mockReturnValueOnce(sessionQuery(null));
		await expect(f.service.likeTargetProperty(f.actorId, f.refId.toHexString())).rejects.toBeInstanceOf(
			NotFoundException,
		);
		expect(f.create).not.toHaveBeenCalled();
		expect(f.deleteOne).not.toHaveBeenCalled();
		expect(f.properties.findOneAndUpdate).not.toHaveBeenCalled();
	});

	it('batch lookup returns only the viewer and group match as positive favorite state', async () => {
		const f = fixture();
		await expect(f.service.findViewerLikes(f.actorId, LikeGroup.MEMBER, [])).resolves.toEqual([]);
		await expect(f.service.findViewerLikes(f.actorId, LikeGroup.MEMBER, [f.refId])).resolves.toEqual([
			{ memberId: f.actorId, likeRefId: f.refId, myFavorite: true },
		]);
		expect(f.find).toHaveBeenCalledOnce();
		expect(f.find).toHaveBeenCalledWith({
			memberId: f.actorId,
			likeGroup: LikeGroup.MEMBER,
			likeRefId: { $in: [f.refId] },
		});
		expect(f.select).toHaveBeenCalledWith({ memberId: 1, likeRefId: 1, _id: 0 });
	});
});
