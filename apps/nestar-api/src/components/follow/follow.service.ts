import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	HttpException,
	Injectable,
	InternalServerErrorException,
	NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'node:crypto';
import { Error as MongooseError, isObjectIdOrHexString, mongo, Types } from 'mongoose';
import type { ClientSession, Model } from 'mongoose';
import type { Follower, Followers, Following, Followings } from '../../libs/dto/follow/follow';
import type { MeFollowed } from '../../libs/dto/follow/follow-state';
import type { FollowInquiry } from '../../libs/dto/follow/follow.input';
import type { Member, TotalCounter } from '../../libs/dto/member/member';
import { Direction, Message } from '../../libs/enums/common.enum';
import { MemberStatus } from '../../libs/enums/member.enum';

const visibleMemberStatus = { $in: [MemberStatus.ACTIVE, MemberStatus.BLOCK] };
const memberProjection = { memberPassword: 0, accessToken: 0, authorization: 0 } as const;

interface FollowPage<T> {
	list: T[];
	metaCounter: TotalCounter[];
}

@Injectable()
export class FollowService {
	constructor(
		@InjectModel('Follow') private readonly followModel: Model<Follower>,
		@InjectModel('Member') private readonly memberModel: Model<Member>,
	) {}

	public async subscribe(followerId: Types.ObjectId, input: string): Promise<Follower> {
		const followingId = this.parseId(input);
		if (followingId.equals(followerId)) throw new BadRequestException(Message.SELF_SUBSCRIPTION_DENIED);
		return this.runMutation(followerId, Message.CREATE_FAILED, async (session) => {
			const pair = { followerId, followingId };
			// Preserve uniqueness for legacy edges whose IDs were generated randomly.
			if (await this.followModel.exists(pair).session(session).exec()) {
				throw new ConflictException(Message.CREATE_FAILED);
			}

			const follower = await this.memberModel
				.updateOne(
					{ _id: followerId, memberStatus: MemberStatus.ACTIVE },
					{ $inc: { memberFollowings: 1 } },
					{ session },
				)
				.exec();
			if (follower.matchedCount !== 1) throw new ForbiddenException(Message.NOT_ALLOWED_REQUEST);

			const following = await this.memberModel
				.updateOne(
					{ _id: followingId, memberStatus: MemberStatus.ACTIVE },
					{ $inc: { memberFollowers: 1 } },
					{ session },
				)
				.exec();
			if (following.matchedCount !== 1) throw new NotFoundException(Message.NO_DATA_FOUND);

			const key = `${new Types.ObjectId(followerId).toHexString()}:${followingId.toHexString()}`;
			const _id = new Types.ObjectId(createHash('sha256').update(key).digest('hex').slice(0, 24));
			const edge = new this.followModel({ _id, ...pair });
			await edge.save({ session });
			return edge.toObject();
		});
	}

	public async unsubscribe(followerId: Types.ObjectId, input: string): Promise<Follower> {
		const followingId = this.parseId(input);
		return this.runMutation(followerId, Message.REMOVE_FAILED, async (session) => {
			const edge = await this.followModel.findOneAndDelete({ followerId, followingId }, { session }).exec();
			if (!edge) throw new NotFoundException(Message.NO_DATA_FOUND);
			await this.memberModel
				.updateOne(
					{ _id: followerId, memberStatus: MemberStatus.ACTIVE, memberFollowings: { $gte: 1 } },
					{ $inc: { memberFollowings: -1 } },
					{ session },
				)
				.exec();
			await this.memberModel
				.updateOne({ _id: followingId, memberFollowers: { $gte: 1 } }, { $inc: { memberFollowers: -1 } }, { session })
				.exec();
			return edge.toObject();
		});
	}

	public getMemberFollowings(input: FollowInquiry): Promise<Followings> {
		return this.list<Following>(input, 'followerId', 'followingId', 'followingData');
	}

	public getMemberFollowers(input: FollowInquiry): Promise<Followers> {
		return this.list<Follower>(input, 'followingId', 'followerId', 'followerData');
	}

	public async findViewerFollows(viewerId: Types.ObjectId, ids: readonly Types.ObjectId[]): Promise<MeFollowed[]> {
		if (!ids.length) return [];
		const pairs = await this.followModel
			.find({ followerId: viewerId, followingId: { $in: ids } })
			.select('followingId followerId -_id')
			.lean<Pick<Follower, 'followingId' | 'followerId'>[]>()
			.exec();
		return [
			...new Map(
				pairs.map(({ followingId, followerId }) => [
					followingId.toHexString(),
					{ followingId, followerId, myFollowing: true },
				]),
			).values(),
		];
	}

	private async list<T extends Follower | Following>(
		input: FollowInquiry,
		ownerField: 'followerId' | 'followingId',
		profileField: 'followerId' | 'followingId',
		dataField: 'followerData' | 'followingData',
	): Promise<FollowPage<T>> {
		const { page, limit, search } = input;
		if (!Number.isInteger(page) || page < 1 || page > 10000 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
			throw new BadRequestException(Message.BAD_REQUEST);
		}
		const ownerId = this.parseId(search?.[ownerField]);
		const owner = await this.memberModel.exists({ _id: ownerId, memberStatus: visibleMemberStatus }).exec();
		if (!owner) return { list: [], metaCounter: [{ total: 0 }] };

		const [result] = await this.followModel
			.aggregate<FollowPage<T>>([
				{ $match: { [ownerField]: ownerId } },
				{ $sort: { createdAt: Direction.DESC, _id: Direction.DESC } },
				{
					$lookup: {
						from: 'members',
						localField: profileField,
						foreignField: '_id',
						pipeline: [{ $match: { memberStatus: visibleMemberStatus } }, { $project: memberProjection }],
						as: dataField,
					},
				},
				{ $unwind: `$${dataField}` },
				{
					$facet: {
						list: [{ $skip: (page - 1) * limit }, { $limit: limit }],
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

	private async runMutation(
		followerId: Types.ObjectId,
		failureMessage: Message,
		operation: (session: ClientSession) => Promise<Follower>,
	): Promise<Follower> {
		if (!isObjectIdOrHexString(followerId)) throw new ForbiddenException(Message.NOT_ALLOWED_REQUEST);
		try {
			return await this.followModel.db.transaction(async (session) => {
				const actor = await this.memberModel
					.exists({ _id: followerId, memberStatus: MemberStatus.ACTIVE })
					.session(session)
					.exec();
				if (!actor) throw new ForbiddenException(Message.NOT_ALLOWED_REQUEST);
				return operation(session);
			});
		} catch (error) {
			if (error instanceof HttpException) throw error;
			if (error instanceof mongo.MongoServerError && error.code === 11000) throw new ConflictException(failureMessage);
			if (error instanceof MongooseError.ValidationError) throw new BadRequestException(failureMessage);
			throw new InternalServerErrorException(failureMessage);
		}
	}

	private parseId(id?: string): Types.ObjectId {
		if (!isObjectIdOrHexString(id)) throw new BadRequestException(Message.BAD_REQUEST);
		return new Types.ObjectId(id);
	}
}
