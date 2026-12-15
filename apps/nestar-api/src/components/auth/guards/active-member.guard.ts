import {
	CanActivate,
	ExecutionContext,
	ForbiddenException,
	Injectable,
	UnauthorizedException,
	createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GqlExecutionContext } from '@nestjs/graphql';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { Types, isObjectIdOrHexString } from 'mongoose';
import type { Model } from 'mongoose';
import type { Member } from '../../../libs/dto/member/member';
import { Message } from '../../../libs/enums/common.enum';
import { MemberStatus, MemberType } from '../../../libs/enums/member.enum';

export interface ActiveMemberIdentity {
	_id: Types.ObjectId;
	memberType: MemberType;
}

interface MemberRequest {
	headers: { authorization?: string };
	activeMember?: ActiveMemberIdentity;
}

export const ActiveMember = createParamDecorator((_data: unknown, context: ExecutionContext) => {
	return GqlExecutionContext.create(context).getContext<{ req: MemberRequest }>().req.activeMember;
});

@Injectable()
export class ActiveMemberGuard implements CanActivate {
	constructor(
		private readonly jwt: JwtService,
		private readonly reflector: Reflector,
		@InjectModel('Member') private readonly members: Model<Member>,
	) {}

	async canActivate(context: ExecutionContext): Promise<boolean> {
		const { req } = GqlExecutionContext.create(context).getContext<{ req: MemberRequest }>();
		const token = req.headers.authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
		const secret = process.env.SECRET_TOKEN || process.env.JWT_SECRET;
		if (!token || !secret?.trim() || ['undefined', 'null'].includes(secret.trim())) {
			throw new UnauthorizedException(Message.NOT_AUTHENTICATED);
		}

		let memberId: string;
		try {
			const claims = await this.jwt.verifyAsync<{ _id: string }>(token, { secret, algorithms: ['HS256'] });
			memberId = claims._id;
		} catch {
			throw new UnauthorizedException(Message.NOT_AUTHENTICATED);
		}
		if (!isObjectIdOrHexString(memberId)) throw new UnauthorizedException(Message.NOT_AUTHENTICATED);

		const member = await this.members
			.findOne({ _id: memberId, memberStatus: MemberStatus.ACTIVE })
			.select('_id memberType')
			.lean<ActiveMemberIdentity>()
			.exec();
		if (!member) throw new UnauthorizedException(Message.NOT_AUTHENTICATED);

		const roles = this.reflector.getAllAndOverride<readonly MemberType[]>('roles', [
			context.getHandler(),
			context.getClass(),
		]);
		if (roles && !roles.includes(member.memberType)) {
			throw new ForbiddenException(Message.ONLY_SPECIFIC_ROLES_ALLOWED);
		}
		req.activeMember = { _id: member._id, memberType: member.memberType };
		return true;
	}
}
