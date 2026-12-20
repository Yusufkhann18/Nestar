import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, type TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoardArticleStatus } from '../../libs/enums/board-article.enum';
import { CommentGroup, CommentStatus } from '../../libs/enums/comment.enum';
import { Direction } from '../../libs/enums/common.enum';
import { MemberStatus, MemberType } from '../../libs/enums/member.enum';
import { PropertyStatus } from '../../libs/enums/property.enum';
import { CommentService } from './comment.service';

describe('CommentService', () => {
	let module: TestingModule;
	let service: CommentService;
	const memberId = new Types.ObjectId();
	const targetId = new Types.ObjectId();
	const commentId = new Types.ObjectId();
	const session = {};
	const comment = {
		_id: commentId,
		memberId,
		commentRefId: targetId,
		commentGroup: CommentGroup.PROPERTY,
		commentStatus: CommentStatus.ACTIVE,
		commentContent: 'Original comment',
	};
	const asDocument = (result: typeof comment) => ({ ...result, toObject: () => result });
	const create = vi.fn();
	const save = vi.fn();
	const findOne = vi.fn();
	const findOneAndUpdate = vi.fn();
	const findOneAndDelete = vi.fn();
	const aggregate = vi.fn();
	const transaction = vi.fn();
	class CommentModel {
		static db = { transaction };
		static findOne = findOne;
		static findOneAndUpdate = findOneAndUpdate;
		static findOneAndDelete = findOneAndDelete;
		static aggregate = aggregate;
		constructor(private readonly input: object) {
			create(input);
		}
		save = save;
		toObject() {
			return this.input;
		}
	}
	const targetModel = () => ({ exists: vi.fn(), updateOne: vi.fn() });
	const members = targetModel();
	const articles = targetModel();
	const properties = targetModel();
	const existsResult = (result: object | null) => ({
		exec: vi.fn().mockResolvedValue(result),
		session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue(result) }),
	});
	beforeEach(async () => {
		vi.resetAllMocks();
		transaction.mockImplementation(async (callback) => callback(session));
		for (const model of [members, articles, properties]) {
			model.exists.mockReturnValue(existsResult({ _id: targetId }));
			model.updateOne.mockReturnValue({ exec: vi.fn().mockResolvedValue({ matchedCount: 1 }) });
		}
		module = await Test.createTestingModule({
			providers: [
				CommentService,
				{ provide: getModelToken('Comment'), useValue: CommentModel },
				{ provide: getModelToken('Member'), useValue: members },
				{ provide: getModelToken('BoardArticle'), useValue: articles },
				{ provide: getModelToken('Property'), useValue: properties },
			],
		}).compile();
		service = module.get(CommentService);
	});
	afterEach(async () => {
		await module?.close();
	});

	it.each([
		{
			group: CommentGroup.MEMBER,
			model: members,
			status: { memberStatus: MemberStatus.ACTIVE },
			counter: 'memberComments',
		},
		{
			group: CommentGroup.ARTICLE,
			model: articles,
			status: { articleStatus: BoardArticleStatus.ACTIVE },
			counter: 'articleComments',
		},
		{
			group: CommentGroup.PROPERTY,
			model: properties,
			status: { propertyStatus: PropertyStatus.ACTIVE },
			counter: 'propertyComments',
		},
	])(
		'creates an authenticated $group comment and increments its active target in one transaction',
		async ({ group, model, status, counter }) => {
			const input = {
				commentGroup: group,
				commentContent: '  New comment  ',
				commentRefId: targetId.toHexString(),
				memberId: targetId,
				commentStatus: CommentStatus.DELETE,
			};
			await service.createComment(memberId, input);
			expect(members.exists).toHaveBeenCalledWith({ _id: memberId, memberStatus: MemberStatus.ACTIVE });
			expect(model.updateOne).toHaveBeenCalledWith(
				{ _id: targetId, ...status },
				{ $inc: { [counter]: 1 } },
				{ session },
			);
			expect(create).toHaveBeenCalledWith({
				memberId,
				commentGroup: group,
				commentContent: input.commentContent,
				commentRefId: targetId,
				commentStatus: CommentStatus.ACTIVE,
			});
			expect(save).toHaveBeenCalledWith({ session });
		},
	);

	it('rejects invalid input, inactive actors, and missing active targets before saving', async () => {
		const input = {
			commentGroup: CommentGroup.PROPERTY,
			commentContent: 'Hello',
			commentRefId: targetId.toHexString(),
		};
		await expect(service.createComment(memberId, { ...input, commentRefId: 'invalid' })).rejects.toBeInstanceOf(
			BadRequestException,
		);
		await expect(service.createComment(memberId, { ...input, commentContent: 'x'.repeat(101) })).rejects.toBeInstanceOf(
			BadRequestException,
		);
		await expect(service.createComment(memberId, { ...input, commentContent: '   ' })).rejects.toBeInstanceOf(
			BadRequestException,
		);
		await expect(
			service.updateComment(memberId, { _id: commentId.toHexString(), commentContent: '  ' }),
		).rejects.toBeInstanceOf(BadRequestException);
		members.exists.mockReturnValueOnce(existsResult(null));
		await expect(service.createComment(memberId, input)).rejects.toBeInstanceOf(ForbiddenException);
		properties.updateOne.mockReturnValue({ exec: vi.fn().mockResolvedValue({ matchedCount: 0 }) });
		await expect(service.createComment(memberId, input)).rejects.toBeInstanceOf(NotFoundException);
		expect(create).not.toHaveBeenCalled();
		expect(save).not.toHaveBeenCalled();
	});

	it('allows only owned active comment updates and decrements the real target once on soft-delete', async () => {
		const deleted = { ...comment, commentStatus: CommentStatus.DELETE };
		findOneAndUpdate
			.mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(asDocument(deleted)) })
			.mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(null) });
		const input = {
			_id: commentId.toHexString(),
			commentStatus: CommentStatus.DELETE,
			commentGroup: CommentGroup.ARTICLE,
			commentRefId: memberId,
		};
		expect(await service.updateComment(memberId, input)).toEqual(deleted);
		expect(findOneAndUpdate).toHaveBeenCalledWith(
			{ _id: commentId, memberId, commentStatus: CommentStatus.ACTIVE },
			{ $set: { commentStatus: CommentStatus.DELETE } },
			{ new: true, runValidators: true, session },
		);
		expect(properties.updateOne).toHaveBeenCalledWith(
			{ _id: targetId, propertyComments: { $gt: 0 } },
			{ $inc: { propertyComments: -1 } },
			{ session },
		);
		await expect(service.updateComment(memberId, input)).rejects.toBeInstanceOf(NotFoundException);
		expect(properties.updateOne).toHaveBeenCalledOnce();
		expect(articles.updateOne).not.toHaveBeenCalled();
	});

	it('permits admin hard-delete of active or deleted comments and counts only active removal', async () => {
		findOneAndDelete.mockReturnValueOnce({ exec: vi.fn().mockResolvedValue(asDocument(comment)) }).mockReturnValueOnce({
			exec: vi.fn().mockResolvedValue(asDocument({ ...comment, commentStatus: CommentStatus.DELETE })),
		});
		await service.removeCommentByAdmin(memberId, commentId.toHexString());
		await service.removeCommentByAdmin(memberId, commentId.toHexString());
		expect(members.exists).toHaveBeenCalledWith({
			_id: memberId,
			memberStatus: MemberStatus.ACTIVE,
			memberType: MemberType.ADMIN,
		});
		expect(findOneAndDelete).toHaveBeenCalledWith({ _id: commentId }, { session });
		expect(properties.updateOne).toHaveBeenCalledOnce();
		members.exists.mockReturnValueOnce(existsResult(null));
		await expect(service.removeCommentByAdmin(memberId, commentId.toHexString())).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		expect(findOneAndDelete).toHaveBeenCalledTimes(2);
	});

	it('allows removal of comments whose old target no longer exists', async () => {
		findOneAndDelete.mockReturnValue({ exec: vi.fn().mockResolvedValue(asDocument(comment)) });
		properties.updateOne.mockReturnValue({ exec: vi.fn().mockResolvedValue({ matchedCount: 0 }) });
		await expect(service.removeCommentByAdmin(memberId, commentId.toHexString())).resolves.toEqual(comment);
	});

	it('scopes comment queries by visible target group, with stable sorting and nullable member data', async () => {
		aggregate.mockReturnValue({ exec: vi.fn().mockResolvedValue([{ list: [comment], metaCounter: [{ total: 1 }] }]) });
		const result = await service.getComments({
			page: 1,
			limit: 5,
			sort: 'updatedAt',
			direction: Direction.ASC,
			search: { commentRefId: targetId.toHexString(), commentGroup: CommentGroup.PROPERTY },
		});
		expect(result).toEqual({ list: [comment], metaCounter: [{ total: 1 }] });
		expect(properties.exists).toHaveBeenCalledWith({ _id: targetId, propertyStatus: PropertyStatus.ACTIVE });
		expect(members.exists).not.toHaveBeenCalled();
		expect(articles.exists).not.toHaveBeenCalled();
		const [pipeline] = aggregate.mock.calls[0];
		expect(pipeline[0]).toEqual({
			$match: {
				commentRefId: targetId,
				commentStatus: CommentStatus.ACTIVE,
				commentGroup: { $in: [CommentGroup.PROPERTY] },
			},
		});
		expect(pipeline[1]).toEqual({ $sort: { updatedAt: 1, _id: 1 } });
		expect(pipeline[2].$facet.list.at(-1)).toEqual({
			$unwind: { path: '$memberData', preserveNullAndEmptyArrays: true },
		});
	});

	it('preserves ref-only queries and excludes deleted or missing targets', async () => {
		members.exists.mockReturnValue(existsResult(null));
		articles.exists.mockReturnValue(existsResult(null));
		aggregate.mockReturnValue({ exec: vi.fn().mockResolvedValue([]) });
		const inquiry = { page: 1, limit: 5, search: { commentRefId: targetId.toHexString() } };
		await expect(service.getComments(inquiry)).resolves.toEqual({ list: [], metaCounter: [{ total: 0 }] });
		expect(aggregate.mock.calls[0][0][0].$match.commentGroup).toEqual({ $in: [CommentGroup.PROPERTY] });
		properties.exists.mockReturnValue(existsResult(null));
		await expect(service.getComments(inquiry)).resolves.toEqual({ list: [], metaCounter: [{ total: 0 }] });
		expect(aggregate).toHaveBeenCalledOnce();
	});
});
