import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, isObjectIdOrHexString, mongo } from 'mongoose';
import type { FilterQuery, Model, ObjectId } from 'mongoose';
import type { BoardArticle, BoardArticles } from '../../libs/dto/board-article/board-article';
import { articleSorts } from '../../libs/dto/board-article/board-article.input';
import type { AllBoardArticlesInquiry, BoardArticlesInquiry } from '../../libs/dto/board-article/board-article.input';
import type { Member } from '../../libs/dto/member/member';
import { BoardArticleStatus } from '../../libs/enums/board-article.enum';
import { Direction, Message } from '../../libs/enums/common.enum';
import { MemberStatus } from '../../libs/enums/member.enum';
import { ViewGroup } from '../../libs/enums/view.enum';
import { ViewService } from '../view/view.service';

const publicMember = { memberStatus: { $in: [MemberStatus.ACTIVE, MemberStatus.BLOCK] } };
const safeMemberFields = { memberPassword: 0, accessToken: 0, authorization: 0 };

@Injectable()
export class BoardArticleQueryService {
	constructor(
		@InjectModel('BoardArticle') private readonly articles: Model<BoardArticle>,
		@InjectModel('Member') private readonly members: Model<Member>,
		private readonly views: ViewService,
	) {}

	public async getBoardArticle(articleId: string, viewerId?: Types.ObjectId): Promise<BoardArticle> {
		if (!isObjectIdOrHexString(articleId)) throw new BadRequestException(Message.BAD_REQUEST);
		const match = { _id: new Types.ObjectId(articleId), articleStatus: BoardArticleStatus.ACTIVE };
		const article = viewerId
			? await this.readAndRecordView(match, viewerId)
			: this.requireArticle(await this.articles.findOne(match).lean<BoardArticle>().exec());

		const member = await this.members
			.findOne({ _id: article.memberId, ...publicMember })
			.select(safeMemberFields)
			.lean<Member>()
			.exec();
		article.memberData = member ?? undefined;
		return article;
	}

	public getBoardArticles(input: BoardArticlesInquiry): Promise<BoardArticles> {
		const { memberId, articleCategory, text } = input.search;
		const match: FilterQuery<BoardArticle> = { articleStatus: BoardArticleStatus.ACTIVE };
		if (memberId) {
			if (!isObjectIdOrHexString(memberId)) throw new BadRequestException(Message.BAD_REQUEST);
			match.memberId = new Types.ObjectId(memberId);
		}
		if (articleCategory) match.articleCategory = articleCategory;
		const search = text?.trim();
		if (search) {
			const pattern = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
			match.$or = [{ articleTitle: pattern }, { articleContent: pattern }];
		}
		return this.listArticles(match, input, true);
	}

	public getAllBoardArticlesByAdmin(input: AllBoardArticlesInquiry): Promise<BoardArticles> {
		const { articleCategory, articleStatus } = input.search;
		const match: FilterQuery<BoardArticle> = {};
		if (articleCategory) match.articleCategory = articleCategory;
		if (articleStatus) match.articleStatus = articleStatus;
		return this.listArticles(match, input, false);
	}

	private async listArticles(
		match: FilterQuery<BoardArticle>,
		input: BoardArticlesInquiry | AllBoardArticlesInquiry,
		publicOnly: boolean,
	): Promise<BoardArticles> {
		const { page, limit } = input;
		const sort = input.sort ?? 'createdAt';
		const direction = input.direction ?? Direction.DESC;
		if (!Number.isInteger(page) || page < 1 || page > 10_000 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
			throw new BadRequestException('Invalid article pagination.');
		}
		if (!articleSorts.includes(sort) || (direction !== Direction.ASC && direction !== Direction.DESC)) {
			throw new BadRequestException('Invalid article sort.');
		}

		const memberPipeline = publicOnly
			? [{ $match: publicMember }, { $project: safeMemberFields }]
			: [{ $project: safeMemberFields }];
		const [result] = await this.articles
			.aggregate<BoardArticles>([
				{ $match: match },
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
									pipeline: memberPipeline,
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
		return { list: result?.list ?? [], metaCounter: result?.metaCounter?.length ? result.metaCounter : [{ total: 0 }] };
	}

	private async readAndRecordView(
		match: { _id: Types.ObjectId; articleStatus: BoardArticleStatus },
		viewerId: Types.ObjectId,
	): Promise<BoardArticle> {
		// ViewInput uses Mongoose's legacy schema ObjectId type; these are runtime ObjectIds.
		const identity = {
			memberId: viewerId as unknown as ObjectId,
			viewRefId: match._id as unknown as ObjectId,
			viewGroup: ViewGroup.ARTICLE,
		};
		const read = () =>
			this.articles.db.transaction(async (session) => {
				const article = this.requireArticle(
					await this.articles.findOne(match).session(session).lean<BoardArticle>().exec(),
				);
				const inserted = await this.views.recordView(identity, session);
				if (!inserted) return article;
				return this.requireArticle(
					await this.articles
						.findOneAndUpdate(match, { $inc: { articleViews: 1 } }, { session, new: true })
						.lean<BoardArticle>()
						.exec(),
				);
			});
		try {
			return await read();
		} catch (error) {
			if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) throw error;
			return read();
		}
	}

	private requireArticle(article: BoardArticle | null): BoardArticle {
		if (!article) throw new NotFoundException(Message.NO_DATA_FOUND);
		return article;
	}
}
