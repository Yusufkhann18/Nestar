import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import { ActiveMemberGuard } from './active-member.guard';

@Injectable()
export class OptionalActiveMemberGuard implements CanActivate {
	constructor(private readonly activeMemberGuard: ActiveMemberGuard) {}

	async canActivate(context: ExecutionContext): Promise<boolean> {
		const { req } = GqlExecutionContext.create(context).getContext<{ req: { headers: { authorization?: string } } }>();
		if (!req.headers.authorization) return true;
		try {
			return await this.activeMemberGuard.canActivate(context);
		} catch (error) {
			if (error instanceof UnauthorizedException) return true;
			throw error;
		}
	}
}
