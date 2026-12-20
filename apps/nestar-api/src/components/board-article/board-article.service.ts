import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, isObjectIdOrHexString } from 'mongoose';
import type { ClientSession, FilterQuery, Model } from 'mongoose';
import type { BoardArticle } from '../../libs/dto/board-article/board-article';
import type { BoardArticleInput } from '../../libs/dto/board-article/board-article.input';
import type { BoardArticleUpdate } from '../../libs/dto/board-article/board-article.update';
import type { Member } from '../../libs/dto/member/member';
import { BoardArticleStatus } from '../../libs/enums/board-article.enum';
import { Message } from '../../libs/enums/common.enum';
import { MemberStatus, MemberType } from '../../libs/enums/member.enum';

const authorRoles = [MemberType.USER, MemberType.AGENT, MemberType.ADMIN];

@Injectable()
export class BoardArticleService {
	constructor(
		@InjectModel('BoardArticle') private readonly articles: Model<BoardArticle>,
		@InjectModel('Member') private readonly members: Model<Member>,
	) {}

	public createBoardArticle(authorId: Types.ObjectId, input: BoardArticleInput): Promise<BoardArticle> {
		return this.articles.db.transaction(async (session) => {
			const author = await this.members
				.updateOne(
					{ _id: authorId, memberStatus: MemberStatus.ACTIVE, memberType: { $in: authorRoles } },
					{ $inc: { memberArticles: 1 } },
					{ session },
				)
				.exec();
			if (author.matchedCount !== 1) throw new ForbiddenException(Message.NOT_ALLOWED_REQUEST);

			const article = new this.articles({
				memberId: authorId,
				articleCategory: input.articleCategory,
				articleTitle: input.articleTitle,
				articleContent: input.articleContent,
				articleImage: input.articleImage ?? undefined,
			});
			await article.save({ session });
			return article.toObject();
		});
	}

	public updateBoardArticle(authorId: Types.ObjectId, input: BoardArticleUpdate): Promise<BoardArticle> {
		return this.updateArticle(authorId, input, false);
	}

	public updateBoardArticleByAdmin(adminId: Types.ObjectId, input: BoardArticleUpdate): Promise<BoardArticle> {
		return this.updateArticle(adminId, input, true);
	}

	public removeBoardArticleByAdmin(adminId: Types.ObjectId, articleId: string): Promise<BoardArticle> {
		const _id = this.articleId(articleId);
		return this.articles.db.transaction(async (session) => {
			await this.requireActive(adminId, [MemberType.ADMIN], session);
			const article = await this.articles
				.findOneAndDelete({ _id, articleStatus: BoardArticleStatus.DELETE }, { session })
				.exec();
			if (!article) throw new NotFoundException(Message.REMOVE_FAILED);
			return article.toObject();
		});
	}

	private updateArticle(actorId: Types.ObjectId, input: BoardArticleUpdate, isAdmin: boolean): Promise<BoardArticle> {
		const filter: FilterQuery<BoardArticle> = {
			_id: this.articleId(input._id),
			articleStatus: BoardArticleStatus.ACTIVE,
		};
		if (!isAdmin) filter.memberId = actorId;
		const changes = this.editableChanges(input);

		return this.articles.db.transaction(async (session) => {
			await this.requireActive(actorId, isAdmin ? [MemberType.ADMIN] : authorRoles, session);
			const article = Object.keys(changes).length
				? await this.articles
						.findOneAndUpdate(
							filter,
							{ $set: changes },
							{
								new: true,
								runValidators: true,
								session,
							},
						)
						.exec()
				: await this.articles.findOne(filter).session(session).exec();
			if (!article) throw new NotFoundException(Message.UPDATE_FAILED);

			if (input.articleStatus === BoardArticleStatus.DELETE) {
				await this.members
					.updateOne(
						{ _id: article.memberId, memberArticles: { $gt: 0 } },
						{ $inc: { memberArticles: -1 } },
						{ session },
					)
					.exec();
			}
			return article.toObject();
		});
	}

	private editableChanges(input: BoardArticleUpdate): Partial<BoardArticleUpdate> {
		const changes: Partial<BoardArticleUpdate> = {};
		if (input.articleTitle != null) changes.articleTitle = input.articleTitle;
		if (input.articleContent != null) changes.articleContent = input.articleContent;
		if (input.articleImage !== undefined) changes.articleImage = input.articleImage;
		if (input.articleStatus != null) {
			if (!Object.values(BoardArticleStatus).includes(input.articleStatus)) {
				throw new BadRequestException(Message.BAD_REQUEST);
			}
			changes.articleStatus = input.articleStatus;
		}
		return changes;
	}

	private async requireActive(actorId: Types.ObjectId, roles: MemberType[], session: ClientSession): Promise<void> {
		const actor = await this.members
			.exists({
				_id: actorId,
				memberStatus: MemberStatus.ACTIVE,
				memberType: { $in: roles },
			})
			.session(session)
			.exec();
		if (!actor) throw new ForbiddenException(Message.NOT_ALLOWED_REQUEST);
	}

	private articleId(value: string): Types.ObjectId {
		if (!isObjectIdOrHexString(value)) throw new BadRequestException(Message.BAD_REQUEST);
		return new Types.ObjectId(value);
	}
}
