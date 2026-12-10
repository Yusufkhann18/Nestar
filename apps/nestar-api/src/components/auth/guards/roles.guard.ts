import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GqlExecutionContext } from '@nestjs/graphql';
import { Message } from '../../../libs/enums/common.enum';
import type { MemberType } from '../../../libs/enums/member.enum';
import type { AuthenticatedRequest } from '../auth.service';
import { MEMBER_ROLES_KEY } from '../decorators/roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
	constructor(private readonly reflector: Reflector) {}

	canActivate(context: ExecutionContext): boolean {
		const roles = this.reflector.getAllAndOverride<readonly MemberType[]>(MEMBER_ROLES_KEY, [
			context.getHandler(),
			context.getClass(),
		]);
		if (!roles?.length) return true;

		const { req } = GqlExecutionContext.create(context).getContext<{ req: AuthenticatedRequest }>();
		if (!req.authMember) throw new UnauthorizedException(Message.NOT_AUTHENTICATED);
		if (!roles.includes(req.authMember.memberType)) {
			throw new ForbiddenException(Message.ONLY_SPECIFIC_ROLES_ALLOWED);
		}
		return true;
	}
}
