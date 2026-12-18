import { BadRequestException, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import * as bcrypt from 'bcryptjs';
import { isObjectIdOrHexString, Types } from 'mongoose';
import type { Model } from 'mongoose';
import type { Member } from '../../libs/dto/member/member';
import { Message } from '../../libs/enums/common.enum';
import { MemberStatus } from '../../libs/enums/member.enum';

export interface MemberRequest {
	headers: { authorization?: string };
	authMember?: Member;
}

@Injectable()
export class AuthService {
	constructor(
		private readonly jwtService: JwtService,
		@InjectModel('Member') private readonly memberModel: Model<Member>,
	) {}

	public async hashPassword(memberPassword: string): Promise<string> {
		const salt = await bcrypt.genSalt();
		return bcrypt.hash(memberPassword, salt);
	}

	public comparePasswords(password: string, hashedPassword: string): Promise<boolean> {
		return bcrypt.compare(password, hashedPassword);
	}

	public createToken(member: Member): Promise<string> {
		const memberId = member._id as unknown as Types.ObjectId | string;
		return this.jwtService.signAsync({
			_id: typeof memberId === 'string' ? memberId : memberId.toHexString(),
			memberNick: member.memberNick,
			memberType: member.memberType,
			memberStatus: member.memberStatus,
		});
	}

	public async authenticateRequest(request: MemberRequest): Promise<Member> {
		const authorization = request.headers.authorization;
		if (!authorization) throw new BadRequestException(Message.TOKEN_NOT_EXIST);
		const token = /^Bearer\s+(\S+)$/i.exec(authorization)?.[1];
		if (!token) throw new UnauthorizedException(Message.NOT_AUTHENTICATED);
		return this.verifyToken(token);
	}

	public async verifyToken(token: string): Promise<Member> {
		let memberId: unknown;
		try {
			const claims = await this.jwtService.verifyAsync<{ _id?: unknown }>(token, { algorithms: ['HS256'] });
			memberId = claims._id;
		} catch {
			throw new UnauthorizedException(Message.NOT_AUTHENTICATED);
		}
		if (typeof memberId !== 'string' || !isObjectIdOrHexString(memberId)) {
			throw new UnauthorizedException(Message.NOT_AUTHENTICATED);
		}

		let member: Member | null;
		try {
			member = await this.memberModel
				.findOne({ _id: new Types.ObjectId(memberId), memberStatus: MemberStatus.ACTIVE })
				.select({ memberPassword: 0, accessToken: 0, authorization: 0 })
				.lean<Member>()
				.exec();
		} catch {
			throw new ServiceUnavailableException(Message.SOMETHING_WENT_WRONG);
		}
		if (!member) throw new UnauthorizedException(Message.NOT_AUTHENTICATED);
		return member;
	}
}
