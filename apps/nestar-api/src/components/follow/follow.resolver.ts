import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Follower, Followers, Followings } from '../../libs/dto/follow/follow';
import { FollowInquiry } from '../../libs/dto/follow/follow.input';
import { ActiveMember, ActiveMemberGuard } from '../auth/guards/active-member.guard';
import type { ActiveMemberIdentity } from '../auth/guards/active-member.guard';
import { OptionalActiveMemberGuard } from '../auth/guards/optional-active-member.guard';
import { FollowService } from './follow.service';

@Resolver()
export class FollowResolver {
	constructor(private readonly followService: FollowService) {}

	@UseGuards(ActiveMemberGuard)
	@Mutation(() => Follower)
	public subscribe(@Args('input') input: string, @ActiveMember() member: ActiveMemberIdentity): Promise<Follower> {
		return this.followService.subscribe(member._id, input);
	}

	@UseGuards(ActiveMemberGuard)
	@Mutation(() => Follower)
	public unsubscribe(@Args('input') input: string, @ActiveMember() member: ActiveMemberIdentity): Promise<Follower> {
		return this.followService.unsubscribe(member._id, input);
	}

	@UseGuards(OptionalActiveMemberGuard)
	@Query(() => Followings)
	public getMemberFollowings(@Args('input') input: FollowInquiry): Promise<Followings> {
		return this.followService.getMemberFollowings(input);
	}

	@UseGuards(OptionalActiveMemberGuard)
	@Query(() => Followers)
	public getMemberFollowers(@Args('input') input: FollowInquiry): Promise<Followers> {
		return this.followService.getMemberFollowers(input);
	}
}
