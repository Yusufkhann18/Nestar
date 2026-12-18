import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import type { GqlContextType } from '@nestjs/graphql';
import { AuthService } from '../auth.service';
import type { MemberRequest } from '../auth.service';
import { Message } from '../../../libs/enums/common.enum';

@Injectable()
export class AuthGuard implements CanActivate {
	constructor(private readonly authService: AuthService) {}

	async canActivate(context: ExecutionContext): Promise<boolean> {
		if (context.getType<GqlContextType>() !== 'graphql') {
			throw new UnauthorizedException(Message.NOT_AUTHENTICATED);
		}
		const { req } = GqlExecutionContext.create(context).getContext<{ req: MemberRequest }>();
		req.authMember = await this.authService.authenticateRequest(req);
		return true;
	}
}
