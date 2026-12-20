import { Field, InputType } from '@nestjs/graphql';
import { IsEnum, IsMongoId, IsOptional, IsString, Length, Matches } from 'class-validator';
import { BoardArticleStatus } from '../../enums/board-article.enum';

@InputType()
export class BoardArticleUpdate {
	@IsMongoId()
	@Field(() => String)
	_id: string;

	@IsOptional()
	@IsEnum(BoardArticleStatus)
	@Field(() => BoardArticleStatus, { nullable: true })
	articleStatus?: BoardArticleStatus;

	@IsOptional()
	@IsString()
	@Length(3, 50)
	@Matches(/\S/)
	@Field(() => String, { nullable: true })
	articleTitle?: string;

	@IsOptional()
	@IsString()
	@Length(3, 250)
	@Matches(/\S/)
	@Field(() => String, { nullable: true })
	articleContent?: string;

	@IsOptional()
	@IsString()
	@Field(() => String, { nullable: true })
	articleImage?: string | null;
}
