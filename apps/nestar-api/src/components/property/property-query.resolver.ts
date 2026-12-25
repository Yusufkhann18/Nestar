import { BadRequestException, UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { Types, isObjectIdOrHexString } from 'mongoose';
import { Properties, Property } from '../../libs/dto/property/property';
import {
	AgentPropertiesInquiry,
	AllPropertiesInquiry,
	OrdinaryInquiry,
	PropertiesInquiry,
} from '../../libs/dto/property/property-query.input';
import { MemberType } from '../../libs/enums/member.enum';
import { Roles } from '../auth/decorators/roles.decorator';
import { ActiveMember, ActiveMemberGuard } from '../auth/guards/active-member.guard';
import type { ActiveMemberIdentity } from '../auth/guards/active-member.guard';
import { OptionalActiveMemberGuard } from '../auth/guards/optional-active-member.guard';
import { PropertyQueryService } from './property-query.service';

@Resolver()
export class PropertyQueryResolver {
	constructor(private readonly propertyQueryService: PropertyQueryService) {}

	@UseGuards(OptionalActiveMemberGuard)
	@Query(() => Property)
	public getProperty(
		@Args('propertyId') propertyId: string,
		@ActiveMember() member?: ActiveMemberIdentity,
	): Promise<Property> {
		if (!isObjectIdOrHexString(propertyId)) throw new BadRequestException('Invalid property ID.');
		return this.propertyQueryService.getProperty(new Types.ObjectId(propertyId), member?._id);
	}

	@UseGuards(OptionalActiveMemberGuard)
	@Query(() => Properties)
	public getProperties(@Args('input') input: PropertiesInquiry): Promise<Properties> {
		return this.propertyQueryService.getProperties(input);
	}

	@UseGuards(ActiveMemberGuard)
	@Query(() => Properties)
	public getFavorites(
		@Args('input') input: OrdinaryInquiry,
		@ActiveMember() member: ActiveMemberIdentity,
	): Promise<Properties> {
		return this.propertyQueryService.getFavorites(member._id, input);
	}

	@UseGuards(ActiveMemberGuard)
	@Query(() => Properties)
	public getVisited(
		@Args('input') input: OrdinaryInquiry,
		@ActiveMember() member: ActiveMemberIdentity,
	): Promise<Properties> {
		return this.propertyQueryService.getVisited(member._id, input);
	}

	@Roles(MemberType.AGENT)
	@UseGuards(ActiveMemberGuard)
	@Query(() => Properties)
	public getAgentProperties(
		@Args('input') input: AgentPropertiesInquiry,
		@ActiveMember() member: ActiveMemberIdentity,
	): Promise<Properties> {
		return this.propertyQueryService.getAgentProperties(member._id, input);
	}

	@Roles(MemberType.ADMIN)
	@UseGuards(ActiveMemberGuard)
	@Query(() => Properties)
	public getAllPropertiesByAdmin(@Args('input') input: AllPropertiesInquiry): Promise<Properties> {
		return this.propertyQueryService.getAllPropertiesByAdmin(input);
	}
}
