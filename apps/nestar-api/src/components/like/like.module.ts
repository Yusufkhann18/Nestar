import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import BoardArticleSchema from '../../schemas/BoardArticle.model';
import LikeSchema from '../../schemas/Like.model';
import MemberSchema from '../../schemas/Member.modul';
import PropertySchema from '../../schemas/Property.model';
import { ActiveMemberAuthModule } from '../auth/active-member-auth.module';
import { LikeResolver } from './like.resolver';
import { LikeService } from './like.service';

@Module({
	imports: [
		ActiveMemberAuthModule,
		MongooseModule.forFeature([
			{ name: 'Like', schema: LikeSchema },
			{ name: 'Member', schema: MemberSchema },
			{ name: 'Property', schema: PropertySchema },
			{ name: 'BoardArticle', schema: BoardArticleSchema },
		]),
	],
	providers: [LikeResolver, LikeService],
	exports: [LikeService],
})
export class LikeModule {}
