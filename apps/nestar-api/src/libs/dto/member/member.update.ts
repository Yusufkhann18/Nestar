import { Field, InputType } from '@nestjs/graphql';
import { IsEnum, IsMongoId, IsString, Length, MaxLength, ValidateIf } from 'class-validator';
import { MemberStatus, MemberType } from '../../enums/member.enum';

const isProvided = (_object: unknown, value: unknown) => value !== undefined;

@InputType()
export class MemberUpdate {
	@IsMongoId()
	@Field(() => String)
	_id: string;

	@ValidateIf(isProvided)
	@IsEnum(MemberType)
	@Field(() => MemberType, { nullable: true })
	memberType?: MemberType;

	@ValidateIf(isProvided)
	@IsEnum(MemberStatus)
	@Field(() => MemberStatus, { nullable: true })
	memberStatus?: MemberStatus;

	@ValidateIf(isProvided)
	@Length(1, 32)
	@Field(() => String, { nullable: true })
	memberPhone?: string;

	@ValidateIf(isProvided)
	@Length(3, 12)
	@Field(() => String, { nullable: true })
	memberNick?: string;

	@ValidateIf(isProvided)
	@Length(5, 12)
	@Field(() => String, { nullable: true })
	memberPassword?: string;

	@ValidateIf(isProvided)
	@Length(3, 100)
	@Field(() => String, { nullable: true })
	memberFullName?: string;

	@ValidateIf(isProvided)
	@IsString()
	@MaxLength(2048)
	@Field(() => String, { nullable: true })
	memberImage?: string;

	@ValidateIf(isProvided)
	@IsString()
	@MaxLength(300)
	@Field(() => String, { nullable: true })
	memberAddress?: string;

	@ValidateIf(isProvided)
	@IsString()
	@MaxLength(1000)
	@Field(() => String, { nullable: true })
	memberDesc?: string;
}
