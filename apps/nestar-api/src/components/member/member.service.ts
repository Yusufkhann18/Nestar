import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	InternalServerErrorException,
	UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { HydratedDocument, Model, mongo } from 'mongoose';
import { Member } from '../../libs/dto/member/member';
import { LoginInput, MemberInput } from '../../libs/dto/member/member.input';
import { Message } from '../../libs/enums/common.enum';
import { MemberStatus, MemberType } from '../../libs/enums/member.enum';
import { AuthService } from '../auth/auth.service';

@Injectable()
export class MemberService {
	private memberIndexes?: Promise<void>;

	constructor(
		@InjectModel('Member') private readonly memberModel: Model<Member>,
		private readonly authService: AuthService,
	) {}

	public async signup(input: MemberInput): Promise<Member> {
		if (input.memberType && input.memberType !== MemberType.USER) {
			throw new BadRequestException('Public signup only supports regular members.');
		}

		const { memberNick, memberPhone, memberAuthType } = input;
		const memberPassword = await this.authService.hashPassword(input.memberPassword);

		try {
			// Create the unique nickname and phone indexes before accepting the first signup.
			this.memberIndexes ??= this.memberModel.createIndexes().catch((error) => {
				this.memberIndexes = undefined;
				throw error;
			});
			await this.memberIndexes;

			const member = await this.memberModel.create({
				memberNick,
				memberPhone,
				memberAuthType,
				memberPassword,
				memberType: MemberType.USER,
			});
			return this.toAuthenticatedProfile(member);
		} catch (error) {
			if (error instanceof mongo.MongoServerError && error.code === 11000) {
				throw new ConflictException('A member with that nickname or phone already exists.');
			}
			throw new InternalServerErrorException(Message.CREATE_FAILED);
		}
	}

	public async login({ memberNick, memberPassword }: LoginInput): Promise<Member> {
		let member: HydratedDocument<Member> | null;
		try {
			member = await this.memberModel.findOne({ memberNick }).select('+memberPassword').exec();
		} catch {
			throw new InternalServerErrorException(Message.SOMETHING_WENT_WRONG);
		}

		if (
			!member?.memberPassword ||
			member.memberStatus === MemberStatus.DELETE ||
			!(await this.authService.comparePasswords(memberPassword, member.memberPassword))
		) {
			throw new UnauthorizedException('Invalid nickname or password.');
		}

		if (member.memberStatus === MemberStatus.BLOCK) {
			throw new ForbiddenException(Message.BLOCKED_USER);
		}

		return this.toAuthenticatedProfile(member);
	}

	public async updateMember(): Promise<string> {
		return 'updateMember executed';
	}

	public async getMember(): Promise<string> {
		return 'getMember executed';
	}

	public async getAllMembersByAdmin(): Promise<string> {
		return 'getAllMembersByAdmin executed!';
	}

	public async updateMemberByAdmin(): Promise<string> {
		return 'updateMemberByAdmin executed!';
	}

	private async toAuthenticatedProfile(member: HydratedDocument<Member>): Promise<Member> {
		const profile = member.toObject();
		delete profile.memberPassword;
		profile.accessToken = await this.authService.createToken(member);
		return profile;
	}
}
