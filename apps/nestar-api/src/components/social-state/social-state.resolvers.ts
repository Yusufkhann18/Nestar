import { Context, Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { BoardArticle } from '../../libs/dto/board-article/board-article';
import { Follower, Following } from '../../libs/dto/follow/follow';
import { MeFollowed } from '../../libs/dto/follow/follow-state';
import { MeLiked } from '../../libs/dto/like/like';
import { Member } from '../../libs/dto/member/member';
import { Property } from '../../libs/dto/property/property';
import { LikeGroup } from '../../libs/enums/like.enum';
import { SocialStateService } from './social-state.service';
import type { SocialRequest } from './social-state.service';

@Resolver(() => Member)
export class MemberSocialResolver {
	constructor(private readonly social: SocialStateService) {}

	@ResolveField(() => [MeLiked], { nullable: true })
	meLiked(@Parent() member: Member, @Context('req') request?: SocialRequest): Promise<MeLiked[]> {
		return this.social.likesFor(request, LikeGroup.MEMBER, member._id);
	}

	@ResolveField(() => [MeFollowed], { nullable: true })
	meFollowed(@Parent() member: Member, @Context('req') request?: SocialRequest): Promise<MeFollowed[]> {
		return this.social.followsFor(request, member._id);
	}
}

@Resolver(() => Property)
export class PropertySocialResolver {
	constructor(private readonly social: SocialStateService) {}

	@ResolveField(() => [MeLiked], { nullable: true })
	meLiked(@Parent() property: Property, @Context('req') request?: SocialRequest): Promise<MeLiked[]> {
		return this.social.likesFor(request, LikeGroup.PROPERTY, property._id);
	}
}

@Resolver(() => BoardArticle)
export class ArticleSocialResolver {
	constructor(private readonly social: SocialStateService) {}

	@ResolveField(() => [MeLiked], { nullable: true })
	meLiked(@Parent() article: BoardArticle, @Context('req') request?: SocialRequest): Promise<MeLiked[]> {
		return this.social.likesFor(request, LikeGroup.ARTICLE, article._id);
	}
}

@Resolver(() => Follower)
export class FollowerSocialResolver {
	constructor(private readonly social: SocialStateService) {}

	@ResolveField(() => [MeLiked], { nullable: true })
	meLiked(@Parent() edge: Follower, @Context('req') request?: SocialRequest): Promise<MeLiked[]> {
		return this.social.likesFor(request, LikeGroup.MEMBER, edge.followerId);
	}

	@ResolveField(() => [MeFollowed], { nullable: true })
	meFollowed(@Parent() edge: Follower, @Context('req') request?: SocialRequest): Promise<MeFollowed[]> {
		return this.social.followsFor(request, edge.followerId);
	}
}

@Resolver(() => Following)
export class FollowingSocialResolver {
	constructor(private readonly social: SocialStateService) {}

	@ResolveField(() => [MeLiked], { nullable: true })
	meLiked(@Parent() edge: Following, @Context('req') request?: SocialRequest): Promise<MeLiked[]> {
		return this.social.likesFor(request, LikeGroup.MEMBER, edge.followingId);
	}

	@ResolveField(() => [MeFollowed], { nullable: true })
	meFollowed(@Parent() edge: Following, @Context('req') request?: SocialRequest): Promise<MeFollowed[]> {
		return this.social.followsFor(request, edge.followingId);
	}
}
