import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	InternalServerErrorException,
	NotFoundException,
	UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { mongo } from 'mongoose';
import type { FilterQuery, HydratedDocument, Model, Types } from 'mongoose';
import { shapeIntoMongoObjectId } from '../../libs/config';
import type { Member, Members, PublicMember, PublicMembers } from '../../libs/dto/member/member';
import type { AgentsInquiry, LoginInput, MemberInput, MembersInquiry } from '../../libs/dto/member/member.input';
import type { MemberUpdate } from '../../libs/dto/member/member.update';
import { Direction, Message } from '../../libs/enums/common.enum';
import { MemberStatus, MemberType } from '../../libs/enums/member.enum';
import { ViewGroup } from '../../libs/enums/view.enum';
import { AuthService } from '../auth/auth.service';
import { ViewService } from '../view/view.service';

@Injectable()
export class MemberService {
	private memberIndexes?: Promise<void>;

	constructor(
		@InjectModel('Member') private readonly memberModel: Model<Member>,
		private readonly authService: AuthService,
		private readonly viewService: ViewService,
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

	public async updateMember(memberId: Types.ObjectId, input: MemberUpdate): Promise<Member> {
		if (memberId.toHexString() !== input._id.toLowerCase()) {
			throw new ForbiddenException(Message.NOT_ALLOWED_REQUEST);
		}
		if (input.memberType != null || input.memberStatus != null) {
			throw new ForbiddenException(Message.ONLY_SPECIFIC_ROLES_ALLOWED);
		}
		const changes = await this.profileChanges(input);
		const member = await this.applyMemberUpdate({ _id: memberId, memberStatus: MemberStatus.ACTIVE }, changes);
		return this.toAuthenticatedProfile(member);
	}

	public async getMember(targetId: Types.ObjectId, viewerId: Types.ObjectId | null): Promise<PublicMember> {
		const match = { _id: targetId, memberStatus: { $in: [MemberStatus.ACTIVE, MemberStatus.BLOCK] } };
		if (!viewerId) return this.requireMember(await this.memberModel.findOne(match).exec());

		const recordProfileView = () =>
			this.memberModel.db.transaction(async (session) => {
				const member = this.requireMember(await this.memberModel.findOne(match).session(session).exec());
				const isNew = await this.viewService.recordView(
					{ memberId: viewerId, viewRefId: targetId, viewGroup: ViewGroup.MEMBER },
					session,
				);
				if (!isNew) return member;

				const updated = await this.memberModel
					.findOneAndUpdate(match, { $inc: { memberViews: 1 } }, { new: true, session })
					.exec();
				return this.requireMember(updated);
			});
		try {
			return await recordProfileView();
		} catch (error) {
			if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) throw error;
			// A concurrent insert may win the upsert. Start a new transaction to read it.
			return recordProfileView();
		}
	}

	public getAgents(input: AgentsInquiry): Promise<PublicMembers> {
		return this.listMembers(input, { memberType: MemberType.AGENT, memberStatus: MemberStatus.ACTIVE });
	}

	public getAllMembersByAdmin(input: MembersInquiry): Promise<Members> {
		const { memberStatus, memberType } = input.search;
		const match: FilterQuery<Member> = {};
		if (memberStatus) match.memberStatus = memberStatus;
		if (memberType) match.memberType = memberType;
		return this.listMembers(input, match);
	}

	public async updateMemberByAdmin(input: MemberUpdate): Promise<Member> {
		const changes = await this.profileChanges(input);
		changes.memberType = input.memberType ?? undefined;
		changes.memberStatus = input.memberStatus ?? undefined;
		return this.applyMemberUpdate({ _id: shapeIntoMongoObjectId(input._id) }, changes);
	}

	private async listMembers(input: AgentsInquiry | MembersInquiry, match: FilterQuery<Member>): Promise<Members> {
		const { page, limit } = input;
		const sort = input.sort ?? 'createdAt';
		const direction = input.direction ?? Direction.DESC;
		const text = input.search.text?.trim();
		if (text) match.memberNick = { $regex: text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };

		const [result] = await this.memberModel
			.aggregate<Members>([
				{ $match: match },
				{ $sort: { [sort]: direction, _id: direction } },
				{
					$facet: {
						list: [{ $skip: (page - 1) * limit }, { $limit: limit }, { $project: { memberPassword: 0 } }],
						metaCounter: [{ $count: 'total' }],
					},
				},
			])
			.exec();
		return result ?? { list: [], metaCounter: [] };
	}

	private async profileChanges(input: MemberUpdate): Promise<Partial<Member>> {
		const changes: Partial<Member> = {
			memberPhone: input.memberPhone ?? undefined,
			memberNick: input.memberNick ?? undefined,
			memberFullName: input.memberFullName ?? undefined,
			memberImage: input.memberImage ?? undefined,
			memberAddress: input.memberAddress ?? undefined,
			memberDesc: input.memberDesc ?? undefined,
		};
		if (input.memberPassword != null)
			changes.memberPassword = await this.authService.hashPassword(input.memberPassword);
		return changes;
	}

	private async applyMemberUpdate(
		match: FilterQuery<Member>,
		changes: Partial<Member>,
	): Promise<HydratedDocument<Member>> {
		if (Object.values(changes).every((value) => value === undefined)) {
			throw new BadRequestException('Provide a member field to update.');
		}
		try {
			const member = await this.memberModel
				.findOneAndUpdate(match, { $set: changes }, { new: true, runValidators: true })
				.exec();
			return this.requireMember(member);
		} catch (error) {
			if (error instanceof mongo.MongoServerError && error.code === 11000) {
				throw new ConflictException('A member with that nickname or phone already exists.');
			}
			throw error;
		}
	}

	private requireMember(member: HydratedDocument<Member> | null): HydratedDocument<Member> {
		if (!member) throw new NotFoundException(Message.NO_DATA_FOUND);
		return member;
	}

	private async toAuthenticatedProfile(member: HydratedDocument<Member>): Promise<Member> {
		const profile = member.toObject();
		delete profile.memberPassword;
		profile.accessToken = await this.authService.createToken(member);
		return profile;
	}
}
