import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { Property } from '../../libs/dto/property/property';
import { PropertyInput } from '../../libs/dto/property/property.input';
import { PropertyUpdate } from '../../libs/dto/property/property.update';
import { MemberType } from '../../libs/enums/member.enum';
import { Roles } from '../auth/decorators/roles.decorator';
import { ActiveMember, ActiveMemberGuard } from '../auth/guards/active-member.guard';
import type { ActiveMemberIdentity } from '../auth/guards/active-member.guard';
import { PropertyService } from './property.service';

@Resolver()
export class PropertyResolver {
	constructor(private readonly propertyService: PropertyService) {}

	@Roles(MemberType.AGENT)
	@UseGuards(ActiveMemberGuard)
	@Mutation(() => Property)
	public createProperty(
		@Args('input') input: PropertyInput,
		@ActiveMember() member: ActiveMemberIdentity,
	): Promise<Property> {
		return this.propertyService.createProperty(member._id, input);
	}

	@Roles(MemberType.AGENT)
	@UseGuards(ActiveMemberGuard)
	@Mutation(() => Property)
	public updateProperty(
		@Args('input') input: PropertyUpdate,
		@ActiveMember() member: ActiveMemberIdentity,
	): Promise<Property> {
		return this.propertyService.updateProperty(member._id, input);
	}

	@Roles(MemberType.ADMIN)
	@UseGuards(ActiveMemberGuard)
	@Mutation(() => Property)
	public updatePropertyByAdmin(
		@Args('input') input: PropertyUpdate,
		@ActiveMember() member: ActiveMemberIdentity,
	): Promise<Property> {
		return this.propertyService.updatePropertyByAdmin(member._id, input);
	}

	@Roles(MemberType.ADMIN)
	@UseGuards(ActiveMemberGuard)
	@Mutation(() => Property)
	public removePropertyByAdmin(
		@Args('propertyId') propertyId: string,
		@ActiveMember() member: ActiveMemberIdentity,
	): Promise<Property> {
		return this.propertyService.removePropertyByAdmin(member._id, propertyId);
	}
}
