import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { BoardArticle } from '../../libs/dto/board-article/board-article';
import { Member } from '../../libs/dto/member/member';
import { Property } from '../../libs/dto/property/property';
import { ActiveMember, ActiveMemberGuard } from '../auth/guards/active-member.guard';
import type { ActiveMemberIdentity } from '../auth/guards/active-member.guard';
import { LikeService } from './like.service';

@Resolver()
@UseGuards(ActiveMemberGuard)
export class LikeResolver {
	constructor(private readonly likeService: LikeService) {}

	@Mutation(() => Member)
	public likeTargetMember(
		@Args('memberId') memberId: string,
		@ActiveMember() actor: ActiveMemberIdentity,
	): Promise<Member> {
		return this.likeService.likeTargetMember(actor._id, memberId);
	}

	@Mutation(() => Property)
	public likeTargetProperty(
		@Args('propertyId') propertyId: string,
		@ActiveMember() actor: ActiveMemberIdentity,
	): Promise<Property> {
		return this.likeService.likeTargetProperty(actor._id, propertyId);
	}

	@Mutation(() => BoardArticle)
	public likeTargetBoardArticle(
		@Args('articleId') articleId: string,
		@ActiveMember() actor: ActiveMemberIdentity,
	): Promise<BoardArticle> {
		return this.likeService.likeTargetBoardArticle(actor._id, articleId);
	}
}
