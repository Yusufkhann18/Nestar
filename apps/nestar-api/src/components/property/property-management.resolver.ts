import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { Property } from '../../libs/dto/property/property';
import { PropertyUpdate } from '../../libs/dto/property/property.update';
import { MemberType } from '../../libs/enums/member.enum';
import { Roles } from '../auth/decorators/roles.decorator';
import { ActiveMember, ActiveMemberGuard } from '../auth/guards/active-member.guard';
import type { ActiveMemberIdentity } from '../auth/guards/active-member.guard';
import { PropertyManagementService } from './property-management.service';

@Resolver()
export class PropertyManagementResolver {
	constructor(private readonly propertyManagementService: PropertyManagementService) {}

	@Roles(MemberType.AGENT)
	@UseGuards(ActiveMemberGuard)
	@Mutation(() => Property)
	public updateProperty(
		@Args('input') input: PropertyUpdate,
		@ActiveMember() member: ActiveMemberIdentity,
	): Promise<Property> {
		return this.propertyManagementService.updateProperty(member._id, input);
	}

	@Roles(MemberType.ADMIN)
	@UseGuards(ActiveMemberGuard)
	@Mutation(() => Property)
	public updatePropertyByAdmin(@Args('input') input: PropertyUpdate): Promise<Property> {
		return this.propertyManagementService.updatePropertyByAdmin(input);
	}

	@Roles(MemberType.ADMIN)
	@UseGuards(ActiveMemberGuard)
	@Mutation(() => Property)
	public removePropertyByAdmin(@Args('propertyId') propertyId: string): Promise<Property> {
		return this.propertyManagementService.removePropertyByAdmin(propertyId);
	}
}
