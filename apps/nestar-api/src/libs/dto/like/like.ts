import { Field, ObjectType } from '@nestjs/graphql';
import type { Types } from 'mongoose';
import { LikeGroup } from '../../enums/like.enum';

export interface Like {
	_id: Types.ObjectId;
	likeGroup: LikeGroup;
	likeRefId: Types.ObjectId;
	memberId: Types.ObjectId;
	createdAt: Date;
	updatedAt: Date;
}

@ObjectType()
export class MeLiked {
	@Field(() => String)
	memberId: Types.ObjectId;

	@Field(() => String)
	likeRefId: Types.ObjectId;

	@Field(() => Boolean)
	myFavorite: boolean;
}
