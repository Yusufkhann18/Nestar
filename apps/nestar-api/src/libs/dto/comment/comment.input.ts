import { Field, InputType, Int } from '@nestjs/graphql';
import { Type } from 'class-transformer';
import {
	IsDefined,
	IsEnum,
	IsIn,
	IsInt,
	IsMongoId,
	IsOptional,
	IsString,
	Length,
	Matches,
	Max,
	Min,
	ValidateNested,
} from 'class-validator';
import { CommentGroup } from '../../enums/comment.enum';
import { Direction } from '../../enums/common.enum';

export const availableCommentSorts = ['createdAt', 'updatedAt'] as const;
export type CommentSort = (typeof availableCommentSorts)[number];

@InputType()
export class CommentInput {
	@IsEnum(CommentGroup)
	@Field(() => CommentGroup)
	commentGroup: CommentGroup;

	@IsString()
	@Length(1, 100)
	@Matches(/\S/)
	@Field(() => String)
	commentContent: string;

	@IsMongoId()
	@Field(() => String)
	commentRefId: string;
}

@InputType()
export class CISearch {
	@IsMongoId()
	@Field(() => String)
	commentRefId: string;

	@IsOptional()
	@IsEnum(CommentGroup)
	@Field(() => CommentGroup, { nullable: true })
	commentGroup?: CommentGroup;
}

@InputType()
export class CommentsInquiry {
	@IsInt()
	@Min(1)
	@Max(10000)
	@Field(() => Int)
	page: number;

	@IsInt()
	@Min(1)
	@Max(100)
	@Field(() => Int)
	limit: number;

	@IsOptional()
	@IsIn(availableCommentSorts)
	@Field(() => String, { nullable: true })
	sort?: CommentSort;

	@IsOptional()
	@IsEnum(Direction)
	@Field(() => Direction, { nullable: true })
	direction?: Direction;

	@IsDefined()
	@ValidateNested()
	@Type(() => CISearch)
	@Field(() => CISearch)
	search: CISearch;
}
