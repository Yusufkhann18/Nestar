import { Module } from '@nestjs/common';
import { FollowModule } from '../follow/follow.module';
import { LikeModule } from '../like/like.module';
import {
	ArticleSocialResolver,
	FollowerSocialResolver,
	FollowingSocialResolver,
	MemberSocialResolver,
	PropertySocialResolver,
} from './social-state.resolvers';
import { SocialStateService } from './social-state.service';

@Module({
	imports: [LikeModule, FollowModule],
	providers: [
		SocialStateService,
		MemberSocialResolver,
		PropertySocialResolver,
		ArticleSocialResolver,
		FollowerSocialResolver,
		FollowingSocialResolver,
	],
})
export class SocialStateModule {}
