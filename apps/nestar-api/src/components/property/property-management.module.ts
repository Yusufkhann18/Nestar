import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import MemberSchema from '../../schemas/Member.modul';
import PropertySchema from '../../schemas/Property.model';
import ViewSchema from '../../schemas/View.model';
import { ActiveMemberAuthModule } from '../auth/active-member-auth.module';
import { OptionalActiveMemberGuard } from '../auth/guards/optional-active-member.guard';
import { PropertyQueryResolver } from './property-query.resolver';
import { PropertyQueryService } from './property-query.service';
import { PropertyManagementResolver } from './property-management.resolver';
import { PropertyManagementService } from './property-management.service';

@Module({
	imports: [
		ActiveMemberAuthModule,
		MongooseModule.forFeature([
			{ name: 'Member', schema: MemberSchema },
			{ name: 'Property', schema: PropertySchema },
			{ name: 'View', schema: ViewSchema },
		]),
	],
	providers: [
		OptionalActiveMemberGuard,
		PropertyQueryResolver,
		PropertyQueryService,
		PropertyManagementResolver,
		PropertyManagementService,
	],
})
export class PropertyManagementModule {}
