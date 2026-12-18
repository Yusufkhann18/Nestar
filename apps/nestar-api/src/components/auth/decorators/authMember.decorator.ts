import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import type { GqlContextType } from '@nestjs/graphql';
import type { Member } from '../../../libs/dto/member/member';
import type { MemberRequest } from '../auth.service';

export const AuthMember = createParamDecorator((data: keyof Member | undefined, context: ExecutionContext) => {
	const request =
		context.getType<GqlContextType>() === 'graphql'
			? GqlExecutionContext.create(context).getContext<{ req: MemberRequest }>().req
			: context.switchToHttp().getRequest<MemberRequest>();
	const member = request.authMember;
	return member ? (data ? member[data] : member) : null;
});
