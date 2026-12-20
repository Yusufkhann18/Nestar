import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import BoardArticleSchema from '../../schemas/BoardArticle.model';
import MemberSchema from '../../schemas/Member.modul';
import { ActiveMemberAuthModule } from '../auth/active-member-auth.module';
import { OptionalActiveMemberGuard } from '../auth/guards/optional-active-member.guard';
import { ViewModule } from '../view/view.module';
import { BoardArticleQueryService } from './board-article-query.service';
import { BoardArticleResolver } from './board-article.resolver';
import { BoardArticleService } from './board-article.service';

@Module({
	imports: [
		ActiveMemberAuthModule,
		ViewModule,
		MongooseModule.forFeature([
			{ name: 'BoardArticle', schema: BoardArticleSchema },
			{ name: 'Member', schema: MemberSchema },
		]),
	],
	providers: [OptionalActiveMemberGuard, BoardArticleResolver, BoardArticleService, BoardArticleQueryService],
})
export class BoardArticleModule {}
