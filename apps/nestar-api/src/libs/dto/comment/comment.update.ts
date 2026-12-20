import { Field, InputType } from '@nestjs/graphql';
import { IsEnum, IsMongoId, IsOptional, IsString, Length, Matches } from 'class-validator';
import { CommentStatus } from '../../enums/comment.enum';

@InputType()
export class CommentUpdate {
	@IsMongoId()
	@Field(() => String)
	_id: string;

	@IsOptional()
	@IsEnum(CommentStatus)
	@Field(() => CommentStatus, { nullable: true })
	commentStatus?: CommentStatus;

	@IsOptional()
	@IsString()
	@Length(1, 100)
	@Matches(/\S/)
	@Field(() => String, { nullable: true })
	commentContent?: string;
}
