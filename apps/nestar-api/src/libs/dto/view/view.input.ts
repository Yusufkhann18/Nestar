import { Field, InputType } from '@nestjs/graphql';
import { IsEnum, IsNotEmpty } from 'class-validator';
import type { Types } from 'mongoose';
import { ViewGroup } from '../../enums/view.enum';

@InputType()
export class ViewInput {
	@IsNotEmpty()
	@Field(() => String)
	memberId: Types.ObjectId;

	@IsNotEmpty()
	@Field(() => String)
	viewRefId: Types.ObjectId;

	@IsEnum(ViewGroup)
	@Field(() => ViewGroup)
	viewGroup: ViewGroup;
}
