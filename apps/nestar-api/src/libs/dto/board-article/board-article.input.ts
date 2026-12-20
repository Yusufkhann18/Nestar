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
	MaxLength,
	Min,
	ValidateNested,
} from 'class-validator';
import { BoardArticleCategory, BoardArticleStatus } from '../../enums/board-article.enum';
import { Direction } from '../../enums/common.enum';

export const articleSorts = ['createdAt', 'updatedAt', 'articleLikes', 'articleViews', 'articleComments'] as const;
export type ArticleSort = (typeof articleSorts)[number];

@InputType()
export class BoardArticleInput {
	@IsEnum(BoardArticleCategory)
	@Field(() => BoardArticleCategory)
	articleCategory: BoardArticleCategory;

	@IsString()
	@Length(3, 50)
	@Matches(/\S/)
	@Field(() => String)
	articleTitle: string;

	@IsString()
	@Length(3, 250)
	@Matches(/\S/)
	@Field(() => String)
	articleContent: string;

	@IsOptional()
	@IsString()
	@Field(() => String, { nullable: true })
	articleImage?: string;
}

@InputType()
export class BAISearch {
	@IsOptional()
	@IsMongoId()
	@Field(() => String, { nullable: true })
	memberId?: string;

	@IsOptional()
	@IsEnum(BoardArticleCategory)
	@Field(() => BoardArticleCategory, { nullable: true })
	articleCategory?: BoardArticleCategory;

	@IsOptional()
	@IsString()
	@MaxLength(250)
	@Field(() => String, { nullable: true })
	text?: string;
}

@InputType()
export class ALBAISearch {
	@IsOptional()
	@IsEnum(BoardArticleStatus)
	@Field(() => BoardArticleStatus, { nullable: true })
	articleStatus?: BoardArticleStatus;

	@IsOptional()
	@IsEnum(BoardArticleCategory)
	@Field(() => BoardArticleCategory, { nullable: true })
	articleCategory?: BoardArticleCategory;
}

@InputType({ isAbstract: true })
abstract class ArticleInquiry {
	@IsInt()
	@Min(1)
	@Max(10_000)
	@Field(() => Int)
	page: number;

	@IsInt()
	@Min(1)
	@Max(100)
	@Field(() => Int)
	limit: number;

	@IsOptional()
	@IsIn(articleSorts)
	@Field(() => String, { nullable: true })
	sort?: ArticleSort;

	@IsOptional()
	@IsEnum(Direction)
	@Field(() => Direction, { nullable: true })
	direction?: Direction;
}

@InputType()
export class BoardArticlesInquiry extends ArticleInquiry {
	@IsDefined()
	@ValidateNested()
	@Type(() => BAISearch)
	@Field(() => BAISearch)
	search: BAISearch;
}

@InputType()
export class AllBoardArticlesInquiry extends ArticleInquiry {
	@IsDefined()
	@ValidateNested()
	@Type(() => ALBAISearch)
	@Field(() => ALBAISearch)
	search: ALBAISearch;
}
