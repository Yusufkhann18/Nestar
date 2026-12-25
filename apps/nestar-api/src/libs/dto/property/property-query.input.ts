import { Field, InputType, Int } from '@nestjs/graphql';
import { Type } from 'class-transformer';
import {
	IsArray,
	IsDate,
	IsDefined,
	IsEnum,
	IsIn,
	IsInt,
	IsMongoId,
	IsOptional,
	IsString,
	Max,
	MaxLength,
	Min,
	Validate,
	ValidateNested,
	ValidatorConstraint,
} from 'class-validator';
import type { ValidationArguments, ValidatorConstraintInterface } from 'class-validator';
import { Direction } from '../../enums/common.enum';
import { PropertyLocation, PropertyStatus, PropertyType } from '../../enums/property.enum';

export const availablePropertySorts = [
	'createdAt',
	'updatedAt',
	'propertyLikes',
	'propertyViews',
	'propertyRank',
	'propertyPrice',
] as const;
export const availableOptions = ['propertyBarter', 'propertyRent'] as const;
export type PropertySort = (typeof availablePropertySorts)[number];
export type PropertyOption = (typeof availableOptions)[number];

@ValidatorConstraint({ name: 'rangeEnd', async: false })
class RangeEnd implements ValidatorConstraintInterface {
	validate(end: unknown, args: ValidationArguments): boolean {
		const { start } = args.object as { start?: unknown };
		if (typeof start === 'number' && typeof end === 'number') return end >= start;
		return start instanceof Date && end instanceof Date && end.getTime() >= start.getTime();
	}

	defaultMessage(): string {
		return 'end must be greater than or equal to start';
	}
}

@InputType()
export class PricesRange {
	@IsInt()
	@Min(0)
	@Field(() => Int)
	start: number;

	@IsInt()
	@Min(0)
	@Validate(RangeEnd)
	@Field(() => Int)
	end: number;
}

@InputType()
export class SquaresRange {
	@IsInt()
	@Min(0)
	@Field(() => Int)
	start: number;

	@IsInt()
	@Min(0)
	@Validate(RangeEnd)
	@Field(() => Int)
	end: number;
}

@InputType()
export class PeriodsRange {
	@IsDate()
	@Field(() => Date)
	start: Date;

	@IsDate()
	@Validate(RangeEnd)
	@Field(() => Date)
	end: Date;
}

@InputType()
export class PISearch {
	@IsOptional()
	@IsMongoId()
	@Field(() => String, { nullable: true })
	memberId?: string;

	@IsOptional()
	@IsArray()
	@IsEnum(PropertyLocation, { each: true })
	@Field(() => [PropertyLocation], { nullable: true })
	locationList?: PropertyLocation[];

	@IsOptional()
	@IsArray()
	@IsEnum(PropertyType, { each: true })
	@Field(() => [PropertyType], { nullable: true })
	typeList?: PropertyType[];

	@IsOptional()
	@IsArray()
	@IsInt({ each: true })
	@Min(1, { each: true })
	@Field(() => [Int], { nullable: true })
	roomsList?: number[];

	@IsOptional()
	@IsArray()
	@IsInt({ each: true })
	@Min(1, { each: true })
	@Field(() => [Int], { nullable: true })
	bedsList?: number[];

	@IsOptional()
	@IsArray()
	@IsIn(availableOptions, { each: true })
	@Field(() => [String], { nullable: true })
	options?: PropertyOption[];

	@IsOptional()
	@ValidateNested()
	@Type(() => PricesRange)
	@Field(() => PricesRange, { nullable: true })
	pricesRange?: PricesRange;

	@IsOptional()
	@ValidateNested()
	@Type(() => PeriodsRange)
	@Field(() => PeriodsRange, { nullable: true })
	periodsRange?: PeriodsRange;

	@IsOptional()
	@ValidateNested()
	@Type(() => SquaresRange)
	@Field(() => SquaresRange, { nullable: true })
	squaresRange?: SquaresRange;

	@IsOptional()
	@IsString()
	@MaxLength(100)
	@Field(() => String, { nullable: true })
	text?: string;
}

@InputType()
export class APISearch {
	@IsOptional()
	@IsEnum(PropertyStatus)
	@Field(() => PropertyStatus, { nullable: true })
	propertyStatus?: PropertyStatus;
}

@InputType()
export class ALPISearch {
	@IsOptional()
	@IsEnum(PropertyStatus)
	@Field(() => PropertyStatus, { nullable: true })
	propertyStatus?: PropertyStatus;

	@IsOptional()
	@IsArray()
	@IsEnum(PropertyLocation, { each: true })
	@Field(() => [PropertyLocation], { nullable: true })
	propertyLocationList?: PropertyLocation[];
}

@InputType()
export class OrdinaryInquiry {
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
}

@InputType({ isAbstract: true })
abstract class PropertyInquiry extends OrdinaryInquiry {
	@IsOptional()
	@IsIn(availablePropertySorts)
	@Field(() => String, { nullable: true })
	sort?: PropertySort;

	@IsOptional()
	@IsEnum(Direction)
	@Field(() => Direction, { nullable: true })
	direction?: Direction;
}

@InputType()
export class PropertiesInquiry extends PropertyInquiry {
	@IsDefined()
	@ValidateNested()
	@Type(() => PISearch)
	@Field(() => PISearch)
	search: PISearch;
}

@InputType()
export class AgentPropertiesInquiry extends PropertyInquiry {
	@IsDefined()
	@ValidateNested()
	@Type(() => APISearch)
	@Field(() => APISearch)
	search: APISearch;
}

@InputType()
export class AllPropertiesInquiry extends PropertyInquiry {
	@IsDefined()
	@ValidateNested()
	@Type(() => ALPISearch)
	@Field(() => ALPISearch)
	search: ALPISearch;
}
