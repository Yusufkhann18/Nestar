import { BadRequestException, UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { isMongoId } from 'class-validator';
import type { Types } from 'mongoose';
import { shapeIntoMongoObjectId } from '../../libs/config';
import { AgentsInquiry, LoginInput, MemberInput, MembersInquiry } from '../../libs/dto/member/member.input';
import { Member, Members, PublicMember, PublicMembers } from '../../libs/dto/member/member';
import { MemberUpdate } from '../../libs/dto/member/member.update';
import { MemberType } from '../../libs/enums/member.enum';
import type { AuthenticatedMember } from '../auth/auth.service';
import { AuthMember } from '../auth/decorators/authMember.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthGuard } from '../auth/guards/auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { WithoutGuard } from '../auth/guards/without.guard';
import { MemberService } from './member.service';

@Resolver()
export class MemberResolver {
	constructor(private readonly memberService: MemberService) {}

	@Mutation(() => Member)
	public signup(@Args('input') input: MemberInput): Promise<Member> {
		return this.memberService.signup(input);
	}

	@Mutation(() => Member)
	public login(@Args('input') input: LoginInput): Promise<Member> {
		return this.memberService.login(input);
	}

	@UseGuards(AuthGuard)
	@Mutation(() => Member)
	public updateMember(
		@Args('input') input: MemberUpdate,
		@AuthMember('_id') memberId: Types.ObjectId,
	): Promise<Member> {
		return this.memberService.updateMember(memberId, input);
	}

	@UseGuards(AuthGuard)
	@Query(() => String)
	public checkAuth(@AuthMember('memberNick') memberNick: string): string {
		return `Hi ${memberNick}`;
	}

	@Roles(MemberType.USER, MemberType.AGENT)
	@UseGuards(AuthGuard, RolesGuard)
	@Query(() => String)
	public checkAuthRoles(@AuthMember() member: AuthenticatedMember): string {
		return `Hi ${member.memberNick}, you are ${member.memberType}`;
	}

	@UseGuards(WithoutGuard)
	@Query(() => PublicMember)
	public getMember(
		@Args('memberId') targetId: string,
		@AuthMember('_id') viewerId: Types.ObjectId | null,
	): Promise<PublicMember> {
		if (!isMongoId(targetId)) throw new BadRequestException('Invalid member ID.');
		return this.memberService.getMember(shapeIntoMongoObjectId(targetId), viewerId);
	}

	@UseGuards(WithoutGuard)
	@Query(() => PublicMembers)
	public getAgents(@Args('input') input: AgentsInquiry): Promise<PublicMembers> {
		return this.memberService.getAgents(input);
	}

	@Roles(MemberType.ADMIN)
	@UseGuards(AuthGuard, RolesGuard)
	@Query(() => Members)
	public getAllMembersByAdmin(@Args('input') input: MembersInquiry): Promise<Members> {
		return this.memberService.getAllMembersByAdmin(input);
	}

	@Roles(MemberType.ADMIN)
	@UseGuards(AuthGuard, RolesGuard)
	@Mutation(() => Member)
	public updateMemberByAdmin(@Args('input') input: MemberUpdate): Promise<Member> {
		return this.memberService.updateMemberByAdmin(input);
	}
}
