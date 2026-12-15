import { Field, Float, InputType, Int } from '@nestjs/graphql';
import {
	ArrayNotEmpty,
	IsArray,
	IsBoolean,
	IsDate,
	IsEnum,
	IsInt,
	IsOptional,
	IsPositive,
	IsString,
	Length,
	Matches,
	Min,
} from 'class-validator';
import { PropertyLocation, PropertyType } from '../../enums/property.enum';

@InputType()
export class PropertyInput {
	@IsEnum(PropertyType)
	@Field(() => PropertyType)
	propertyType: PropertyType;

	@IsEnum(PropertyLocation)
	@Field(() => PropertyLocation)
	propertyLocation: PropertyLocation;

	@IsString()
	@Length(3, 100)
	@Matches(/\S/)
	@Field(() => String)
	propertyAddress: string;

	@IsString()
	@Length(3, 100)
	@Matches(/\S/)
	@Field(() => String)
	propertyTitle: string;

	@IsPositive()
	@Field(() => Float)
	propertyPrice: number;

	@IsPositive()
	@Field(() => Float)
	propertySquare: number;

	@IsInt()
	@Min(1)
	@Field(() => Int)
	propertyBeds: number;

	@IsInt()
	@Min(1)
	@Field(() => Int)
	propertyRooms: number;

	@IsArray()
	@ArrayNotEmpty()
	@IsString({ each: true })
	@Matches(/\S/, { each: true })
	@Field(() => [String])
	propertyImages: string[];

	@IsOptional()
	@IsString()
	@Length(5, 500)
	@Field(() => String, { nullable: true })
	propertyDesc?: string;

	@IsOptional()
	@IsBoolean()
	@Field(() => Boolean, { nullable: true })
	propertyBarter?: boolean;

	@IsOptional()
	@IsBoolean()
	@Field(() => Boolean, { nullable: true })
	propertyRent?: boolean;

	@IsOptional()
	@IsDate()
	@Field(() => Date, { nullable: true })
	constructedAt?: Date;
}
