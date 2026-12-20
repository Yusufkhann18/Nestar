import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import BoardArticleSchema from '../../schemas/BoardArticle.model';
import CommentSchema from '../../schemas/Comment.model';
import MemberSchema from '../../schemas/Member.modul';
import PropertySchema from '../../schemas/Property.model';
import { ActiveMemberAuthModule } from '../auth/active-member-auth.module';
import { OptionalActiveMemberGuard } from '../auth/guards/optional-active-member.guard';
import { CommentResolver } from './comment.resolver';
import { CommentService } from './comment.service';

@Module({
	imports: [
		ActiveMemberAuthModule,
		MongooseModule.forFeature([
			{ name: 'Comment', schema: CommentSchema },
			{ name: 'Member', schema: MemberSchema },
			{ name: 'BoardArticle', schema: BoardArticleSchema },
			{ name: 'Property', schema: PropertySchema },
		]),
	],
	providers: [OptionalActiveMemberGuard, CommentResolver, CommentService],
})
export class CommentModule {}
