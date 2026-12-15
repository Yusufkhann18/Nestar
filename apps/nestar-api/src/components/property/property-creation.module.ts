import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import MemberSchema from '../../schemas/Member.modul';
import PropertySchema from '../../schemas/Property.model';
import { ActiveMemberAuthModule } from '../auth/active-member-auth.module';
import { PropertyResolver } from './property.resolver';
import { PropertyService } from './property.service';

@Module({
	imports: [
		ActiveMemberAuthModule,
		MongooseModule.forFeature([
			{ name: 'Property', schema: PropertySchema },
			{ name: 'Member', schema: MemberSchema },
		]),
	],
	providers: [PropertyResolver, PropertyService],
})
export class PropertyCreationModule {}
