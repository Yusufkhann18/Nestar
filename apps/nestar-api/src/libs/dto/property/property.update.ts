import { Field, Float, InputType, Int } from '@nestjs/graphql';
import {
	ArrayNotEmpty,
	IsArray,
	IsBoolean,
	IsDate,
	IsEnum,
	IsIn,
	IsInt,
	IsMongoId,
	IsNumber,
	IsOptional,
	IsPositive,
	IsString,
	Length,
	Matches,
	Min,
} from 'class-validator';
import { PropertyLocation, PropertyStatus, PropertyType } from '../../enums/property.enum';

@InputType()
export class PropertyUpdate {
	@IsMongoId()
	@Field(() => String)
	_id: string;

	@IsOptional()
	@IsEnum(PropertyType)
	@Field(() => PropertyType, { nullable: true })
	propertyType?: PropertyType;

	@IsOptional()
	@IsIn([PropertyStatus.ACTIVE, PropertyStatus.SOLD, PropertyStatus.DELETE])
	@Field(() => PropertyStatus, { nullable: true })
	propertyStatus?: PropertyStatus;

	@IsOptional()
	@IsEnum(PropertyLocation)
	@Field(() => PropertyLocation, { nullable: true })
	propertyLocation?: PropertyLocation;

	@IsOptional()
	@IsString()
	@Length(3, 100)
	@Matches(/\S/)
	@Field(() => String, { nullable: true })
	propertyAddress?: string;

	@IsOptional()
	@IsString()
	@Length(3, 100)
	@Matches(/\S/)
	@Field(() => String, { nullable: true })
	propertyTitle?: string;

	@IsOptional()
	@IsNumber()
	@IsPositive()
	@Field(() => Float, { nullable: true })
	propertyPrice?: number;

	@IsOptional()
	@IsNumber()
	@IsPositive()
	@Field(() => Float, { nullable: true })
	propertySquare?: number;

	@IsOptional()
	@IsInt()
	@Min(1)
	@Field(() => Int, { nullable: true })
	propertyBeds?: number;

	@IsOptional()
	@IsInt()
	@Min(1)
	@Field(() => Int, { nullable: true })
	propertyRooms?: number;

	@IsOptional()
	@IsArray()
	@ArrayNotEmpty()
	@IsString({ each: true })
	@Matches(/\S/, { each: true })
	@Field(() => [String], { nullable: true })
	propertyImages?: string[];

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
