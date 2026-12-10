import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import type { AuthenticatedMember, AuthenticatedRequest } from '../auth.service';

export const AuthMember = createParamDecorator(
	(field: keyof AuthenticatedMember | undefined, context: ExecutionContext) => {
		const { req } = GqlExecutionContext.create(context).getContext<{ req: AuthenticatedRequest }>();
		const member = req.authMember;
		if (!member) return null;
		return field ? member[field] : member;
	},
);
