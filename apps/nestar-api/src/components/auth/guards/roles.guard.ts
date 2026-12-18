import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GqlExecutionContext } from '@nestjs/graphql';
import type { GqlContextType } from '@nestjs/graphql';
import { AuthService } from '../auth.service';
import type { MemberRequest } from '../auth.service';
import { Message } from '../../../libs/enums/common.enum';
import { MemberType } from '../../../libs/enums/member.enum';

@Injectable()
export class RolesGuard implements CanActivate {
	constructor(
		private readonly reflector: Reflector,
		private readonly authService: AuthService,
	) {}

	async canActivate(context: ExecutionContext): Promise<boolean> {
		const roles = this.reflector.getAllAndOverride<readonly MemberType[]>('roles', [
			context.getHandler(),
			context.getClass(),
		]);
		if (!roles) return true;
		if (context.getType<GqlContextType>() !== 'graphql') {
			throw new UnauthorizedException(Message.NOT_AUTHENTICATED);
		}

		const { req } = GqlExecutionContext.create(context).getContext<{ req: MemberRequest }>();
		const member = await this.authService.authenticateRequest(req);
		if (!roles.includes(member.memberType)) {
			throw new ForbiddenException(Message.ONLY_SPECIFIC_ROLES_ALLOWED);
		}
		req.authMember = member;
		return true;
	}
}
