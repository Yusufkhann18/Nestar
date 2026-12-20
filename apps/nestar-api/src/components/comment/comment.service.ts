import {
	BadRequestException,
	ForbiddenException,
	HttpException,
	Injectable,
	InternalServerErrorException,
	NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { length } from 'class-validator';
import { Error as MongooseError, isObjectIdOrHexString, Types } from 'mongoose';
import type { ClientSession, FilterQuery, Model } from 'mongoose';
import type { Comment, Comments } from '../../libs/dto/comment/comment';
import { availableCommentSorts } from '../../libs/dto/comment/comment.input';
import type { CommentInput, CommentsInquiry } from '../../libs/dto/comment/comment.input';
import type { CommentUpdate } from '../../libs/dto/comment/comment.update';
import { BoardArticleStatus } from '../../libs/enums/board-article.enum';
import { CommentGroup, CommentStatus } from '../../libs/enums/comment.enum';
import { Direction, Message } from '../../libs/enums/common.enum';
import { MemberStatus, MemberType } from '../../libs/enums/member.enum';
import { PropertyStatus } from '../../libs/enums/property.enum';

interface CommentTarget {
	_id: Types.ObjectId;
	memberType?: MemberType;
	memberStatus?: MemberStatus;
	memberComments?: number;
	articleStatus?: BoardArticleStatus;
	articleComments?: number;
	propertyStatus?: PropertyStatus;
	propertyComments?: number;
}

interface TargetRule {
	model: Model<CommentTarget>;
	activeFilter: FilterQuery<CommentTarget>;
	visibleFilter: FilterQuery<CommentTarget>;
	counter: 'memberComments' | 'articleComments' | 'propertyComments';
}

@Injectable()
export class CommentService {
	private readonly targets: ReadonlyMap<CommentGroup, TargetRule>;

	constructor(
		@InjectModel('Comment') private readonly commentModel: Model<Comment>,
		@InjectModel('Member') private readonly memberModel: Model<CommentTarget>,
		@InjectModel('BoardArticle') articleModel: Model<CommentTarget>,
		@InjectModel('Property') propertyModel: Model<CommentTarget>,
	) {
		this.targets = new Map<CommentGroup, TargetRule>([
			[
				CommentGroup.MEMBER,
				{
					model: memberModel,
					activeFilter: { memberStatus: MemberStatus.ACTIVE },
					visibleFilter: { memberStatus: { $in: [MemberStatus.ACTIVE, MemberStatus.BLOCK] } },
					counter: 'memberComments',
				},
			],
			[
				CommentGroup.ARTICLE,
				{
					model: articleModel,
					activeFilter: { articleStatus: BoardArticleStatus.ACTIVE },
					visibleFilter: { articleStatus: BoardArticleStatus.ACTIVE },
					counter: 'articleComments',
				},
			],
			[
				CommentGroup.PROPERTY,
				{
					model: propertyModel,
					activeFilter: { propertyStatus: PropertyStatus.ACTIVE },
					visibleFilter: { propertyStatus: PropertyStatus.ACTIVE },
					counter: 'propertyComments',
				},
			],
		]);
	}

	public async createComment(memberId: Types.ObjectId, input: CommentInput): Promise<Comment> {
		const target = this.targets.get(input.commentGroup);
		if (!target || !length(input.commentContent, 1, 100) || !/\S/.test(input.commentContent)) {
			throw new BadRequestException(Message.BAD_REQUEST);
		}
		const commentRefId = this.parseId(input.commentRefId);
		return this.runMutation(memberId, Message.CREATE_FAILED, async (session) => {
			const result = await target.model
				.updateOne({ _id: commentRefId, ...target.activeFilter }, { $inc: { [target.counter]: 1 } }, { session })
				.exec();
			if (result.matchedCount !== 1) throw new NotFoundException(Message.NO_DATA_FOUND);

			const comment = new this.commentModel({
				memberId,
				commentGroup: input.commentGroup,
				commentStatus: CommentStatus.ACTIVE,
				commentRefId,
				commentContent: input.commentContent,
			});
			await comment.save({ session });
			return comment.toObject();
		});
	}

	public async updateComment(memberId: Types.ObjectId, input: CommentUpdate): Promise<Comment> {
		const _id = this.parseId(input._id);
		const status = input.commentStatus;
		const content = input.commentContent;
		if (status != null && !Object.values(CommentStatus).includes(status))
			throw new BadRequestException(Message.BAD_REQUEST);
		if (content != null && (!length(content, 1, 100) || !/\S/.test(content))) {
			throw new BadRequestException(Message.BAD_REQUEST);
		}
		const changes: Partial<Pick<Comment, 'commentStatus' | 'commentContent'>> = {};
		if (status != null) changes.commentStatus = status;
		if (content != null) changes.commentContent = content;

		return this.runMutation(memberId, Message.UPDATE_FAILED, async (session) => {
			const filter = { _id, memberId, commentStatus: CommentStatus.ACTIVE };
			const comment = Object.keys(changes).length
				? await this.commentModel
						.findOneAndUpdate(filter, { $set: changes }, { new: true, runValidators: true, session })
						.exec()
				: await this.commentModel.findOne(filter).session(session).exec();
			if (!comment) throw new NotFoundException(Message.UPDATE_FAILED);
			if (status === CommentStatus.DELETE) await this.decrementTarget(comment, session);
			return comment.toObject();
		});
	}

	public async removeCommentByAdmin(adminId: Types.ObjectId, commentId: string): Promise<Comment> {
		const _id = this.parseId(commentId);
		return this.runMutation(
			adminId,
			Message.REMOVE_FAILED,
			async (session) => {
				const comment = await this.commentModel.findOneAndDelete({ _id }, { session }).exec();
				if (!comment) throw new NotFoundException(Message.REMOVE_FAILED);
				if (comment.commentStatus === CommentStatus.ACTIVE) await this.decrementTarget(comment, session);
				return comment.toObject();
			},
			MemberType.ADMIN,
		);
	}

	public async getComments(input: CommentsInquiry): Promise<Comments> {
		const { page, limit } = input;
		if (!Number.isInteger(page) || page < 1 || page > 10000 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
			throw new BadRequestException('Invalid comment pagination.');
		}
		const sort = input.sort ?? 'createdAt';
		const direction = input.direction ?? Direction.DESC;
		if (!availableCommentSorts.includes(sort) || (direction !== Direction.ASC && direction !== Direction.DESC)) {
			throw new BadRequestException('Invalid comment sort.');
		}
		if (!input.search) throw new BadRequestException(Message.BAD_REQUEST);
		const commentRefId = this.parseId(input.search.commentRefId);
		const requestedGroup = input.search.commentGroup;
		if (requestedGroup != null && !this.targets.has(requestedGroup)) throw new BadRequestException(Message.BAD_REQUEST);
		const requestedTargets = [...this.targets].filter(([group]) => requestedGroup == null || group === requestedGroup);
		const visibleGroups = await Promise.all(
			requestedTargets.map(async ([group, target]) => {
				const exists = await target.model.exists({ _id: commentRefId, ...target.visibleFilter }).exec();
				return exists ? group : null;
			}),
		);
		const validGroups = visibleGroups.filter((group): group is CommentGroup => group !== null);
		if (!validGroups.length) return { list: [], metaCounter: [{ total: 0 }] };

		const [result] = await this.commentModel
			.aggregate<Comments>([
				{ $match: { commentRefId, commentStatus: CommentStatus.ACTIVE, commentGroup: { $in: validGroups } } },
				{ $sort: { [sort]: direction, _id: direction } },
				{
					$facet: {
						list: [
							{ $skip: (page - 1) * limit },
							{ $limit: limit },
							{
								$lookup: {
									from: 'members',
									localField: 'memberId',
									foreignField: '_id',
									pipeline: [
										{ $match: { memberStatus: { $in: [MemberStatus.ACTIVE, MemberStatus.BLOCK] } } },
										{ $project: { memberPassword: 0, accessToken: 0, authorization: 0 } },
									],
									as: 'memberData',
								},
							},
							{ $unwind: { path: '$memberData', preserveNullAndEmptyArrays: true } },
						],
						metaCounter: [{ $count: 'total' }],
					},
				},
			])
			.exec();
		return {
			list: result?.list ?? [],
			metaCounter: result?.metaCounter?.length ? result.metaCounter : [{ total: 0 }],
		};
	}

	private async decrementTarget(comment: Comment, session: ClientSession): Promise<void> {
		const target = this.targets.get(comment.commentGroup);
		if (!target || !isObjectIdOrHexString(comment.commentRefId)) return;
		await target.model
			.updateOne(
				{ _id: comment.commentRefId, [target.counter]: { $gt: 0 } },
				{ $inc: { [target.counter]: -1 } },
				{ session },
			)
			.exec();
	}

	private async runMutation(
		memberId: Types.ObjectId,
		failureMessage: Message,
		operation: (session: ClientSession) => Promise<Comment>,
		role?: MemberType,
	): Promise<Comment> {
		if (!isObjectIdOrHexString(memberId)) throw new ForbiddenException(Message.NOT_ALLOWED_REQUEST);
		try {
			return await this.commentModel.db.transaction(async (session) => {
				const filter: FilterQuery<CommentTarget> = { _id: memberId, memberStatus: MemberStatus.ACTIVE };
				if (role) filter.memberType = role;
				const member = await this.memberModel.exists(filter).session(session).exec();
				if (!member) throw new ForbiddenException(Message.ONLY_SPECIFIC_ROLES_ALLOWED);
				return operation(session);
			});
		} catch (error) {
			if (error instanceof HttpException) throw error;
			if (error instanceof MongooseError.ValidationError) throw new BadRequestException(failureMessage);
			throw new InternalServerErrorException(failureMessage);
		}
	}

	private parseId(id: string): Types.ObjectId {
		if (!isObjectIdOrHexString(id)) throw new BadRequestException(Message.BAD_REQUEST);
		return new Types.ObjectId(id);
	}
}
