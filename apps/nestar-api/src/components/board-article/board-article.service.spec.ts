import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Types, mongo } from 'mongoose';
import type { Model } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import type { BoardArticle } from '../../libs/dto/board-article/board-article';
import type { Member } from '../../libs/dto/member/member';
import { BoardArticleCategory, BoardArticleStatus } from '../../libs/enums/board-article.enum';
import { MemberStatus, MemberType } from '../../libs/enums/member.enum';
import { ViewGroup } from '../../libs/enums/view.enum';
import type { ViewService } from '../view/view.service';
import { BoardArticleQueryService } from './board-article-query.service';
import { BoardArticleService } from './board-article.service';

function articleFixture() {
	const authorId = new Types.ObjectId();
	const articleId = new Types.ObjectId();
	const session = {};
	const input = {
		articleCategory: BoardArticleCategory.FREE,
		articleTitle: 'A useful post',
		articleContent: 'Some useful content',
	};
	const current = {
		_id: articleId,
		memberId: authorId,
		articleStatus: BoardArticleStatus.ACTIVE,
		articleViews: 0,
		...input,
	};
	const created = vi.fn();
	const save = vi.fn().mockResolvedValue(undefined);
	const toObject = vi.fn().mockReturnValue(current);
	const tx = vi.fn(async (work: (session: object) => Promise<unknown>) => work(session));
	const findOneAndUpdate = vi.fn().mockReturnValue({ exec: async () => ({ ...current, toObject }) });
	const findOneAndDelete = vi.fn().mockReturnValue({ exec: async () => ({ toObject }) });
	const updateMember = vi.fn().mockReturnValue({ exec: async () => ({ matchedCount: 1 }) });
	const memberExists = vi.fn().mockReturnValue({ session: () => ({ exec: async () => ({ _id: authorId }) }) });
	class ArticleDocument {
		constructor(data: unknown) {
			created(data);
		}
		save = save;
		toObject = toObject;
	}
	const articles = Object.assign(ArticleDocument, {
		db: { transaction: tx },
		findOneAndUpdate,
		findOneAndDelete,
	}) as unknown as Model<BoardArticle>;
	const members = { updateOne: updateMember, exists: memberExists } as unknown as Model<Member>;
	return {
		articleId,
		authorId,
		session,
		input,
		current,
		created,
		save,
		findOneAndUpdate,
		findOneAndDelete,
		updateMember,
		memberExists,
		tx,
		service: new BoardArticleService(articles, members),
	};
}

describe('Article mutations', () => {
	it('takes ownership from the actor and creates the article and counter in the same transaction', async () => {
		const f = articleFixture();
		const supplied = { ...f.input, memberId: new Types.ObjectId(), articleLikes: 99 };
		await f.service.createBoardArticle(f.authorId, supplied);
		expect(f.created).toHaveBeenCalledWith({ ...f.input, articleImage: undefined, memberId: f.authorId });
		expect(f.updateMember).toHaveBeenCalledWith(
			{
				_id: f.authorId,
				memberStatus: MemberStatus.ACTIVE,
				memberType: { $in: [MemberType.USER, MemberType.AGENT, MemberType.ADMIN] },
			},
			{ $inc: { memberArticles: 1 } },
			{ session: f.session },
		);
		expect(f.save).toHaveBeenCalledWith({ session: f.session });
	});

	it('scopes owner edits and decrements a soft-deleted article only once', async () => {
		const f = articleFixture();
		const input = { _id: f.articleId.toHexString(), articleStatus: BoardArticleStatus.DELETE };
		const supplied = { ...input, memberId: new Types.ObjectId(), articleViews: 99 };
		await f.service.updateBoardArticle(f.authorId, supplied);
		expect(f.findOneAndUpdate).toHaveBeenCalledWith(
			{ _id: f.articleId, memberId: f.authorId, articleStatus: BoardArticleStatus.ACTIVE },
			{ $set: { articleStatus: BoardArticleStatus.DELETE } },
			{ new: true, runValidators: true, session: f.session },
		);
		expect(f.updateMember).toHaveBeenCalledWith(
			{ _id: f.authorId, memberArticles: { $gt: 0 } },
			{ $inc: { memberArticles: -1 } },
			{ session: f.session },
		);
		f.findOneAndUpdate.mockReturnValueOnce({ exec: async () => null });
		await expect(f.service.updateBoardArticle(f.authorId, input)).rejects.toBeInstanceOf(NotFoundException);
		await f.service.removeBoardArticleByAdmin(f.authorId, f.articleId.toHexString());
		expect(f.findOneAndDelete).toHaveBeenCalledWith(
			{ _id: f.articleId, articleStatus: BoardArticleStatus.DELETE },
			{ session: f.session },
		);
		expect(f.updateMember).toHaveBeenCalledOnce();
	});

	it('checks the present admin role before any hard deletion', async () => {
		const f = articleFixture();
		f.memberExists.mockReturnValueOnce({ session: () => ({ exec: async () => null }) });
		await expect(f.service.removeBoardArticleByAdmin(f.authorId, f.articleId.toHexString())).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		expect(f.memberExists).toHaveBeenCalledWith({
			_id: f.authorId,
			memberStatus: MemberStatus.ACTIVE,
			memberType: { $in: [MemberType.ADMIN] },
		});
		expect(f.findOneAndDelete).not.toHaveBeenCalled();
	});
});

function queryFixture() {
	const viewerId = new Types.ObjectId();
	const memberId = new Types.ObjectId();
	const articleId = new Types.ObjectId();
	const current = { _id: articleId, memberId, articleViews: 1 };
	const session = {};
	const tx = vi.fn(async (work: (session: object) => Promise<unknown>) => work(session));
	const readArticle = () => ({ lean: () => ({ exec: async () => ({ ...current }) }) });
	const findOne = vi.fn(() => ({ session: readArticle, ...readArticle() }));
	const findOneAndUpdate = vi.fn(() => ({ lean: () => ({ exec: async () => ({ ...current, articleViews: 2 }) }) }));
	const aggregate = vi.fn().mockReturnValue({ exec: async () => [] });
	const memberFind = vi.fn().mockReturnValue({ select: () => ({ lean: () => ({ exec: async () => null }) }) });
	const recordView = vi.fn();
	const articles = { db: { transaction: tx }, findOne, findOneAndUpdate, aggregate } as unknown as Model<BoardArticle>;
	const members = { findOne: memberFind } as unknown as Model<Member>;
	return {
		viewerId,
		articleId,
		current,
		session,
		tx,
		findOneAndUpdate,
		aggregate,
		recordView,
		service: new BoardArticleQueryService(articles, members, { recordView } as unknown as ViewService),
	};
}

describe('Article queries', () => {
	it('uses literal text and stable active pagination, including empty lists', async () => {
		const q = queryFixture();
		const result = await q.service.getBoardArticles({ page: 1, limit: 20, search: { text: 'house.*' } });
		expect(q.aggregate).toHaveBeenCalledWith(
			expect.arrayContaining([
				{
					$match: {
						articleStatus: BoardArticleStatus.ACTIVE,
						$or: [{ articleTitle: /house\.\*/i }, { articleContent: /house\.\*/i }],
					},
				},
				{ $sort: { createdAt: -1, _id: -1 } },
			]),
		);
		expect(result).toEqual({ list: [], metaCounter: [{ total: 0 }] });
	});

	it('records an authenticated view and increments the article inside the same transaction', async () => {
		const q = queryFixture();
		q.recordView.mockResolvedValueOnce({ _id: new Types.ObjectId() });
		const article = await q.service.getBoardArticle(q.articleId.toHexString(), q.viewerId);
		expect(article.articleViews).toBe(2);
		expect(q.recordView).toHaveBeenCalledWith(
			{ memberId: q.viewerId, viewRefId: q.articleId, viewGroup: ViewGroup.ARTICLE },
			q.session,
		);
		expect(q.findOneAndUpdate).toHaveBeenCalledWith(
			{ _id: q.articleId, articleStatus: BoardArticleStatus.ACTIVE },
			{ $inc: { articleViews: 1 } },
			{ session: q.session, new: true },
		);
	});

	it('retries a duplicate view in a fresh transaction and does not count a guest', async () => {
		const q = queryFixture();
		q.recordView
			.mockRejectedValueOnce(new mongo.MongoServerError({ message: 'duplicate', code: 11000 }))
			.mockResolvedValueOnce(null);
		const article = await q.service.getBoardArticle(q.articleId.toHexString(), q.viewerId);
		await q.service.getBoardArticle(q.articleId.toHexString());
		expect(article.articleViews).toBe(1);
		expect(q.recordView).toHaveBeenCalledTimes(2);
		expect(q.tx).toHaveBeenCalledTimes(2);
		expect(q.findOneAndUpdate).not.toHaveBeenCalled();
	});
});
