import { Field, InputType, Int } from '@nestjs/graphql';
import { Type } from 'class-transformer';
import { IsDefined, IsInt, IsMongoId, IsOptional, Max, Min, ValidateNested } from 'class-validator';

@InputType()
export class FollowSearch {
	@IsOptional()
	@IsMongoId()
	@Field(() => String, { nullable: true })
	followingId?: string;

	@IsOptional()
	@IsMongoId()
	@Field(() => String, { nullable: true })
	followerId?: string;
}

@InputType()
export class FollowInquiry {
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

	@IsDefined()
	@ValidateNested()
	@Type(() => FollowSearch)
	@Field(() => FollowSearch)
	search: FollowSearch;
}
