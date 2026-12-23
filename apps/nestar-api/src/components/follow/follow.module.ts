import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import FollowSchema from '../../schemas/Follow.model';
import MemberSchema from '../../schemas/Member.modul';
import { ActiveMemberAuthModule } from '../auth/active-member-auth.module';
import { OptionalActiveMemberGuard } from '../auth/guards/optional-active-member.guard';
import { FollowResolver } from './follow.resolver';
import { FollowService } from './follow.service';

@Module({
	imports: [
		ActiveMemberAuthModule,
		MongooseModule.forFeature([
			{ name: 'Follow', schema: FollowSchema },
			{ name: 'Member', schema: MemberSchema },
		]),
	],
	providers: [FollowResolver, FollowService, OptionalActiveMemberGuard],
	exports: [FollowService],
})
export class FollowModule {}
