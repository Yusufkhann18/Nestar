import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { BoardArticle, BoardArticles } from '../../libs/dto/board-article/board-article';
import {
	AllBoardArticlesInquiry,
	BoardArticleInput,
	BoardArticlesInquiry,
} from '../../libs/dto/board-article/board-article.input';
import { BoardArticleUpdate } from '../../libs/dto/board-article/board-article.update';
import { MemberType } from '../../libs/enums/member.enum';
import { Roles } from '../auth/decorators/roles.decorator';
import { ActiveMember, ActiveMemberGuard } from '../auth/guards/active-member.guard';
import type { ActiveMemberIdentity } from '../auth/guards/active-member.guard';
import { OptionalActiveMemberGuard } from '../auth/guards/optional-active-member.guard';
import { BoardArticleQueryService } from './board-article-query.service';
import { BoardArticleService } from './board-article.service';

@Resolver()
export class BoardArticleResolver {
	constructor(
		private readonly articleService: BoardArticleService,
		private readonly articleQuery: BoardArticleQueryService,
	) {}

	@Roles(MemberType.USER, MemberType.AGENT, MemberType.ADMIN)
	@UseGuards(ActiveMemberGuard)
	@Mutation(() => BoardArticle)
	public createBoardArticle(
		@Args('input') input: BoardArticleInput,
		@ActiveMember() member: ActiveMemberIdentity,
	): Promise<BoardArticle> {
		return this.articleService.createBoardArticle(member._id, input);
	}

	@UseGuards(OptionalActiveMemberGuard)
	@Query(() => BoardArticle)
	public getBoardArticle(
		@Args('articleId') articleId: string,
		@ActiveMember() member?: ActiveMemberIdentity,
	): Promise<BoardArticle> {
		return this.articleQuery.getBoardArticle(articleId, member?._id);
	}

	@Roles(MemberType.USER, MemberType.AGENT, MemberType.ADMIN)
	@UseGuards(ActiveMemberGuard)
	@Mutation(() => BoardArticle)
	public updateBoardArticle(
		@Args('input') input: BoardArticleUpdate,
		@ActiveMember() member: ActiveMemberIdentity,
	): Promise<BoardArticle> {
		return this.articleService.updateBoardArticle(member._id, input);
	}

	@UseGuards(OptionalActiveMemberGuard)
	@Query(() => BoardArticles)
	public getBoardArticles(@Args('input') input: BoardArticlesInquiry): Promise<BoardArticles> {
		return this.articleQuery.getBoardArticles(input);
	}

	@Roles(MemberType.ADMIN)
	@UseGuards(ActiveMemberGuard)
	@Query(() => BoardArticles)
	public getAllBoardArticlesByAdmin(@Args('input') input: AllBoardArticlesInquiry): Promise<BoardArticles> {
		return this.articleQuery.getAllBoardArticlesByAdmin(input);
	}

	@Roles(MemberType.ADMIN)
	@UseGuards(ActiveMemberGuard)
	@Mutation(() => BoardArticle)
	public updateBoardArticleByAdmin(
		@Args('input') input: BoardArticleUpdate,
		@ActiveMember() member: ActiveMemberIdentity,
	): Promise<BoardArticle> {
		return this.articleService.updateBoardArticleByAdmin(member._id, input);
	}

	@Roles(MemberType.ADMIN)
	@UseGuards(ActiveMemberGuard)
	@Mutation(() => BoardArticle)
	public removeBoardArticleByAdmin(
		@Args('articleId') articleId: string,
		@ActiveMember() member: ActiveMemberIdentity,
	): Promise<BoardArticle> {
		return this.articleService.removeBoardArticleByAdmin(member._id, articleId);
	}
}
