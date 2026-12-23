import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
	UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'node:crypto';
import { Types, isObjectIdOrHexString, mongo } from 'mongoose';
import type { FilterQuery, Model } from 'mongoose';
import type { BoardArticle } from '../../libs/dto/board-article/board-article';
import type { Like, MeLiked } from '../../libs/dto/like/like';
import type { Member } from '../../libs/dto/member/member';
import type { Property } from '../../libs/dto/property/property';
import { BoardArticleStatus } from '../../libs/enums/board-article.enum';
import { Message } from '../../libs/enums/common.enum';
import { LikeGroup } from '../../libs/enums/like.enum';
import { MemberStatus } from '../../libs/enums/member.enum';
import { PropertyStatus } from '../../libs/enums/property.enum';

type LikeTarget = Member | Property | BoardArticle;
type CounterField = 'memberLikes' | 'propertyLikes' | 'articleLikes';
const safeFields = { memberPassword: 0, accessToken: 0, authorization: 0 };

@Injectable()
export class LikeService {
	constructor(
		@InjectModel('Like') private readonly likes: Model<Like>,
		@InjectModel('Member') private readonly members: Model<Member>,
		@InjectModel('Property') private readonly properties: Model<Property>,
		@InjectModel('BoardArticle') private readonly articles: Model<BoardArticle>,
	) {}

	public likeTargetMember(memberId: Types.ObjectId, targetId: string): Promise<Member> {
		return this.toggle(
			memberId,
			targetId,
			LikeGroup.MEMBER,
			this.members,
			{
				memberStatus: MemberStatus.ACTIVE,
			},
			'memberLikes',
		);
	}

	public likeTargetProperty(memberId: Types.ObjectId, targetId: string): Promise<Property> {
		return this.toggle(
			memberId,
			targetId,
			LikeGroup.PROPERTY,
			this.properties,
			{
				propertyStatus: PropertyStatus.ACTIVE,
			},
			'propertyLikes',
		);
	}

	public likeTargetBoardArticle(memberId: Types.ObjectId, targetId: string): Promise<BoardArticle> {
		return this.toggle(
			memberId,
			targetId,
			LikeGroup.ARTICLE,
			this.articles,
			{
				articleStatus: BoardArticleStatus.ACTIVE,
			},
			'articleLikes',
		);
	}

	public async findViewerLikes(
		viewerId: Types.ObjectId,
		group: LikeGroup,
		ids: readonly Types.ObjectId[],
	): Promise<MeLiked[]> {
		if (!ids.length) return [];
		const entries = await this.likes
			.find({ memberId: viewerId, likeGroup: group, likeRefId: { $in: ids } })
			.select({ memberId: 1, likeRefId: 1, _id: 0 })
			.lean<Pick<Like, 'memberId' | 'likeRefId'>[]>()
			.exec();
		return entries.map(({ memberId, likeRefId }) => ({ memberId, likeRefId, myFavorite: true }));
	}

	private async toggle<T extends LikeTarget>(
		memberId: Types.ObjectId,
		targetId: string,
		group: LikeGroup,
		targets: Model<T>,
		active: FilterQuery<T>,
		counter: CounterField,
	): Promise<T> {
		if (!isObjectIdOrHexString(memberId)) throw new UnauthorizedException(Message.NOT_AUTHENTICATED);
		if (!isObjectIdOrHexString(targetId)) throw new BadRequestException(Message.BAD_REQUEST);
		const actorId = new Types.ObjectId(memberId);
		const likeRefId = new Types.ObjectId(targetId);
		const pair = { memberId: actorId, likeRefId };
		const target = { _id: likeRefId, ...active } as FilterQuery<T>;
		// The pair (without its group) is the unique key in the existing Likes collection.
		const digest = createHash('sha256').update(`${actorId.toHexString()}:${likeRefId.toHexString()}`).digest('hex');
		const likeId = new Types.ObjectId(digest.slice(0, 24));

		const change = () =>
			this.likes.db.transaction(async (session) => {
				const actor = await this.members
					.exists({ _id: actorId, memberStatus: MemberStatus.ACTIVE })
					.session(session)
					.exec();
				if (!actor) throw new UnauthorizedException(Message.NOT_AUTHENTICATED);
				const targetExists = await targets.exists(target).session(session).exec();
				if (!targetExists) throw new NotFoundException(Message.NO_DATA_FOUND);

				const existing = await this.likes.findOne(pair).session(session).lean<Like>().exec();
				if (existing && existing.likeGroup !== group) {
					throw new ConflictException('This target ID already belongs to another like group.');
				}
				const delta = existing ? -1 : 1;
				if (existing) {
					const deleted = await this.likes
						.deleteOne({ _id: existing._id, ...pair, likeGroup: group }, { session })
						.exec();
					if (deleted.deletedCount !== 1) throw new ConflictException(Message.NOT_ALLOWED_REQUEST);
				} else {
					await this.likes.create([{ _id: likeId, ...pair, likeGroup: group }], { session });
				}

				// Update the selected counter in the same transaction, keeping older zero/missing counters valid.
				const previous = { $max: [0, { $ifNull: [`$${counter}`, 0] }] };
				const value = { $max: [0, { $add: [previous, delta] }] };
				const updated = await targets
					.findOneAndUpdate(target, [{ $set: { [counter]: value } }], { session, new: true })
					.select(safeFields)
					.lean<T>()
					.exec();
				if (!updated) throw new NotFoundException(Message.NO_DATA_FOUND);
				return updated;
			});

		for (let retry = 0; ; retry += 1) {
			try {
				return await change();
			} catch (error) {
				if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) throw error;
				if (retry === 4) throw error;
				// A concurrent insertion may have committed. Re-read the pair in a new transaction and toggle its new state.
			}
		}
	}
}
