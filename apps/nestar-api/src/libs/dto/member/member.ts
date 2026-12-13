import { Field, HideField, Int, ObjectType, PickType } from '@nestjs/graphql';
import type { Types } from 'mongoose';
import { MemberAuthType, MemberStatus, MemberType } from '../../enums/member.enum';

@ObjectType()
export class Member {
	@Field(() => String)
	_id: Types.ObjectId;

	@Field(() => MemberType)
	memberType: MemberType;

	@Field(() => MemberStatus)
	memberStatus: MemberStatus;

	@Field(() => MemberAuthType)
	memberAuthType: MemberAuthType;

	@Field(() => String)
	memberPhone: string;

	@Field(() => String)
	memberNick: string;

	@HideField()
	memberPassword?: string;

	@Field(() => String, { nullable: true })
	memberFullName?: string;

	@Field(() => String)
	memberImage: string;

	@Field(() => String, { nullable: true })
	memberAddress?: string;

	@Field(() => String, { nullable: true })
	memberDesc?: string;

	@Field(() => Int)
	memberProperties: number;

	@Field(() => Int)
	memberArticles: number;

	@Field(() => Int)
	memberFollowers: number;

	@Field(() => Int)
	memberFollowings: number;

	@Field(() => Int)
	memberPoints: number;

	@Field(() => Int)
	memberLikes: number;

	@Field(() => Int)
	memberViews: number;

	@Field(() => Int)
	memberComments: number;

	@Field(() => Int)
	memberRank: number;

	@Field(() => Int)
	memberWarnings: number;

	@Field(() => Int)
	memberBlocks: number;

	@Field(() => Date, { nullable: true })
	deletedAt?: Date;

	@Field(() => Date, { nullable: true })
	createdAt: Date;

	@Field(() => Date, { nullable: true })
	updatedAt: Date;

	@Field(() => String, { nullable: true })
	accessToken?: string;
}

@ObjectType()
export class PublicMember extends PickType(Member, [
	'_id',
	'memberType',
	'memberStatus',
	'memberNick',
	'memberFullName',
	'memberImage',
	'memberDesc',
	'memberProperties',
	'memberArticles',
	'memberFollowers',
	'memberFollowings',
	'memberLikes',
	'memberViews',
	'memberComments',
	'memberRank',
	'createdAt',
	'updatedAt',
] as const) {}

@ObjectType()
export class TotalCounter {
	@Field(() => Int)
	total: number;
}

@ObjectType()
export class Members {
	@Field(() => [Member])
	list: Member[];

	@Field(() => [TotalCounter])
	metaCounter: TotalCounter[];
}

@ObjectType()
export class PublicMembers {
	@Field(() => [PublicMember])
	list: PublicMember[];

	@Field(() => [TotalCounter])
	metaCounter: TotalCounter[];
}
