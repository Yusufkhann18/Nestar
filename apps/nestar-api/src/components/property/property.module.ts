import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import LikeSchema from '../../schemas/Like.model';
import MemberSchema from '../../schemas/Member.modul';
import PropertySchema from '../../schemas/Property.model';
import ViewSchema from '../../schemas/View.model';
import { ActiveMemberAuthModule } from '../auth/active-member-auth.module';
import { OptionalActiveMemberGuard } from '../auth/guards/optional-active-member.guard';
import { PropertyQueryResolver } from './property-query.resolver';
import { PropertyQueryService } from './property-query.service';
import { PropertyResolver } from './property.resolver';
import { PropertyService } from './property.service';
import { PropertyViewService } from './property-view.service';

@Module({
	imports: [
		ActiveMemberAuthModule,
		MongooseModule.forFeature([
			{ name: 'Member', schema: MemberSchema },
			{ name: 'Property', schema: PropertySchema },
			{ name: 'Like', schema: LikeSchema },
			{ name: 'View', schema: ViewSchema },
		]),
	],
	providers: [
		OptionalActiveMemberGuard,
		PropertyResolver,
		PropertyService,
		PropertyQueryResolver,
		PropertyQueryService,
		PropertyViewService,
	],
})
export class PropertyModule {}
