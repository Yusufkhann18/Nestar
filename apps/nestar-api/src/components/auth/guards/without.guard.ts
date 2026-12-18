import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import type { GqlContextType } from '@nestjs/graphql';
import { AuthService } from '../auth.service';
import type { MemberRequest } from '../auth.service';

@Injectable()
export class WithoutGuard implements CanActivate {
	constructor(private readonly authService: AuthService) {}

	async canActivate(context: ExecutionContext): Promise<boolean> {
		if (context.getType<GqlContextType>() !== 'graphql') return true;
		const { req } = GqlExecutionContext.create(context).getContext<{ req: MemberRequest }>();
		delete req.authMember;
		if (!req.headers.authorization) return true;
		try {
			req.authMember = await this.authService.authenticateRequest(req);
		} catch (error) {
			if (!(error instanceof UnauthorizedException)) throw error;
		}
		return true;
	}
}
