import { UsePipes, ValidationPipe } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { LoginInput, MemberInput } from '../../libs/dto/member/member.input';
import { Member } from '../../libs/dto/member/member';
import { MemberService } from './member.service';

@Resolver()
export class MemberResolver {
	constructor(private readonly memberService: MemberService) {}

	@Mutation(() => Member)
	@UsePipes(ValidationPipe)
	public signup(@Args('input') input: MemberInput): Promise<Member> {
		return this.memberService.signup(input);
	}

	@Mutation(() => Member)
	@UsePipes(ValidationPipe)
	public login(@Args('input') input: LoginInput): Promise<Member> {
		return this.memberService.login(input);
	}

	@Mutation(() => String)
	public updateMember(): Promise<string> {
		return this.memberService.updateMember();
	}

	@Query(() => String)
	public getMember(): Promise<string> {
		return this.memberService.getMember();
	}
}
