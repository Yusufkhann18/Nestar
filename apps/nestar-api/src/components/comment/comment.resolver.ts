import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Comment, Comments } from '../../libs/dto/comment/comment';
import { CommentInput, CommentsInquiry } from '../../libs/dto/comment/comment.input';
import { CommentUpdate } from '../../libs/dto/comment/comment.update';
import { MemberType } from '../../libs/enums/member.enum';
import { Roles } from '../auth/decorators/roles.decorator';
import { ActiveMember, ActiveMemberGuard } from '../auth/guards/active-member.guard';
import type { ActiveMemberIdentity } from '../auth/guards/active-member.guard';
import { OptionalActiveMemberGuard } from '../auth/guards/optional-active-member.guard';
import { CommentService } from './comment.service';

@Resolver()
export class CommentResolver {
	constructor(private readonly commentService: CommentService) {}

	@UseGuards(ActiveMemberGuard)
	@Mutation(() => Comment)
	public createComment(
		@Args('input') input: CommentInput,
		@ActiveMember() member: ActiveMemberIdentity,
	): Promise<Comment> {
		return this.commentService.createComment(member._id, input);
	}

	@UseGuards(ActiveMemberGuard)
	@Mutation(() => Comment)
	public updateComment(
		@Args('input') input: CommentUpdate,
		@ActiveMember() member: ActiveMemberIdentity,
	): Promise<Comment> {
		return this.commentService.updateComment(member._id, input);
	}

	@UseGuards(OptionalActiveMemberGuard)
	@Query(() => Comments)
	public getComments(@Args('input') input: CommentsInquiry): Promise<Comments> {
		return this.commentService.getComments(input);
	}

	@Roles(MemberType.ADMIN)
	@UseGuards(ActiveMemberGuard)
	@Mutation(() => Comment)
	public removeCommentByAdmin(
		@Args('commentId') commentId: string,
		@ActiveMember() member: ActiveMemberIdentity,
	): Promise<Comment> {
		return this.commentService.removeCommentByAdmin(member._id, commentId);
	}
}
