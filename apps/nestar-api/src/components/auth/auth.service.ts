import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { compare, hash } from 'bcryptjs';
import type { Request } from 'express';
import type { Model } from 'mongoose';
import { shapeIntoMongoObjectId } from '../../libs/config';
import type { Member } from '../../libs/dto/member/member';
import { Message } from '../../libs/enums/common.enum';
import { MemberStatus } from '../../libs/enums/member.enum';

export type AuthenticatedMember = Pick<Member, '_id' | 'memberNick' | 'memberType'>;
export type AuthenticatedRequest = Request & { authMember?: AuthenticatedMember };

@Injectable()
export class AuthService {
	constructor(
		private readonly jwtService: JwtService,
		@InjectModel('Member') private readonly memberModel: Model<Member>,
	) {}

	public hashPassword(password: string): Promise<string> {
		return hash(password, 12);
	}

	public comparePasswords(password: string, storedHash: string): Promise<boolean> {
		return compare(password, storedHash);
	}

	public createToken(member: Pick<Member, '_id'>): Promise<string> {
		return this.jwtService.signAsync({ sub: member._id.toString() });
	}

	public async authenticate(request: AuthenticatedRequest): Promise<AuthenticatedMember> {
		const match = /^Bearer\s+(\S+)$/i.exec(request.headers.authorization ?? '');
		if (!match) {
			throw new UnauthorizedException(Message.NOT_AUTHENTICATED);
		}

		let subject: unknown;
		try {
			const claims = await this.jwtService.verifyAsync<{ sub?: string }>(match[1]);
			subject = claims?.sub;
		} catch {
			throw new UnauthorizedException(Message.NOT_AUTHENTICATED);
		}

		if (typeof subject !== 'string' || !/^[\da-f]{24}$/i.test(subject)) {
			throw new UnauthorizedException(Message.NOT_AUTHENTICATED);
		}

		let member: AuthenticatedMember | null;
		try {
			member = await this.memberModel
				.findOne({ _id: shapeIntoMongoObjectId(subject), memberStatus: MemberStatus.ACTIVE })
				.select('_id memberNick memberType')
				.lean<AuthenticatedMember>()
				.exec();
		} catch {
			throw new ServiceUnavailableException(Message.SOMETHING_WENT_WRONG);
		}

		if (!member) {
			throw new UnauthorizedException(Message.NOT_AUTHENTICATED);
		}
		return member;
	}
}
