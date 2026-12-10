import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import { AuthService } from '../auth.service';
import type { AuthenticatedRequest } from '../auth.service';

@Injectable()
export class WithoutGuard implements CanActivate {
	constructor(private readonly authService: AuthService) {}

	async canActivate(context: ExecutionContext): Promise<boolean> {
		const { req } = GqlExecutionContext.create(context).getContext<{ req: AuthenticatedRequest }>();
		if (!req.headers.authorization) {
			delete req.authMember;
			return true;
		}

		try {
			req.authMember = await this.authService.authenticate(req);
		} catch (error) {
			if (!(error instanceof UnauthorizedException)) throw error;
			delete req.authMember;
		}
		return true;
	}
}
