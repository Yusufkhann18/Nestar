import { BadRequestException, ForbiddenException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Error as MongooseError, isObjectIdOrHexString, mongo, Types } from 'mongoose';
import type { FilterQuery, Model, ObjectId } from 'mongoose';
import { Member, Members } from '../../libs/dto/member/member';
import { AgentsInquiry, LoginInput, MemberInput, MembersInquiry } from '../../libs/dto/member/member.input';
import { MemberStatus, MemberType } from '../../libs/enums/member.enum';
import { Direction, Message } from '../../libs/enums/common.enum';
import { AuthService } from '../auth/auth.service';
import { MemberUpdate } from '../../libs/dto/member/member.update';
import { T } from '../../libs/types/common';
import { ViewService } from '../view/view.service';
import { ViewGroup } from '../../libs/enums/view.enum';

@Injectable()
export class MemberService {
    constructor(
        @InjectModel("Member") private readonly memberModel: Model<Member>,
        private authService: AuthService,
        private viewService: ViewService,
    ) {}

    public async signup(input: MemberInput): Promise<Member> {
        const memberType = input.memberType ?? MemberType.USER;
        if (memberType !== MemberType.USER && memberType !== MemberType.AGENT) {
            throw new ForbiddenException(Message.ONLY_SPECIFIC_ROLES_ALLOWED);
        }
        try {
            const result = await this.memberModel.create({
                memberNick: input.memberNick,
                memberPhone: input.memberPhone,
                memberPassword: await this.authService.hashPassword(input.memberPassword),
                memberType,
                memberAuthType: input.memberAuthType ?? undefined,
            });
            result.accessToken = await this.authService.createToken(result);
            return result;
        } catch (error) {
            this.rethrowWriteError(error, Message.CREATE_FAILED);
        }
    }

    public async login(input: LoginInput): Promise<Member> {
        const {memberNick, memberPassword} = input;
        const response = await this.memberModel
            .findOne({memberNick: memberNick})
            .select("+memberPassword")
            .exec();

        if (!response || response.memberStatus === MemberStatus.DELETE) {
            throw new InternalServerErrorException(Message.NO_MEMBER_NICK);
        } else if (response.memberStatus === MemberStatus.BLOCK) {
            throw new InternalServerErrorException(Message.BLOCKED_USER);
        }

        const isMatch = response.memberPassword
            ? await this.authService.comparePasswords(memberPassword, response.memberPassword)
            : false;
        if (!isMatch) throw new InternalServerErrorException(Message.WRONG_PASSWORD);
        response.accessToken = await this.authService.createToken(response);

        return response;
    }

    public async updateMember(memberId: ObjectId, input: MemberUpdate): Promise<Member> {
        const targetId = this.parseMemberId(input._id);
        if (!isObjectIdOrHexString(memberId) || !targetId.equals(memberId as unknown as Types.ObjectId | string)) {
            throw new ForbiddenException(Message.NOT_ALLOWED_REQUEST);
        }
        if (input.memberStatus != null && input.memberStatus !== MemberStatus.ACTIVE) {
            throw new ForbiddenException(Message.NOT_ALLOWED_REQUEST);
        }

        const filter: FilterQuery<Member> = { _id: targetId, memberStatus: MemberStatus.ACTIVE };
        if (input.memberType != null) filter.memberType = input.memberType;
        const result = await this.updateMemberFields(filter, input, false);
        if (!result) throw new ForbiddenException(Message.NOT_ALLOWED_REQUEST);
        result.accessToken = await this.authService.createToken(result);
        return result;
    }

    public async getMember(memberId: ObjectId, targetId: ObjectId): Promise<Member> {
        if (!isObjectIdOrHexString(targetId)) throw new BadRequestException(Message.BAD_REQUEST);
        const search: FilterQuery<Member> = {
            _id: targetId,
            memberStatus: {
                $in: [MemberStatus.ACTIVE, MemberStatus.BLOCK],
            },
        };

        if (!memberId) {
            const targetMember = await this.memberModel.findOne(search).exec();
            if (!targetMember) throw new InternalServerErrorException(Message.NO_DATA_FOUND);
            return targetMember;
        }

        const viewInput = { memberId, viewRefId: targetId, viewGroup: ViewGroup.MEMBER };
        const readAndRecord = () => this.memberModel.db.transaction(async (session) => {
            const targetMember = await this.memberModel.findOne(search).session(session).exec();
            if (!targetMember) throw new InternalServerErrorException(Message.NO_DATA_FOUND);
            const newView = await this.viewService.recordView(viewInput, session);
            if (!newView) return targetMember;

            const updatedMember = await this.memberModel
                .findOneAndUpdate(search, { $inc: { memberViews: 1 } }, { new: true, session })
                .exec();
            if (!updatedMember) throw new InternalServerErrorException(Message.NO_DATA_FOUND);
            return updatedMember;
        });

        try {
            return await readAndRecord();
        } catch (error) {
            if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) throw error;
            return readAndRecord();
        }
    }

    public async getAgents(memberId: ObjectId, input: AgentsInquiry): Promise<Members> {
        const { text } = input.search;
        const match: T = { memberType: MemberType.AGENT, memberStatus: MemberStatus.ACTIVE};
        const sort: T = { [input?.sort ?? 'createdAt']: input?.direction ?? Direction.DESC };

        if(text) match.memberNick = { $regex: new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') };
        const result = await this.memberModel
            .aggregate([
                {$match: match},
                {$sort: sort},
                {
                    $facet: {
                        list: [
                            {$skip: (input.page -1) * input.limit},
                            {$limit: input.limit},
                            {$project: {memberPassword: 0, accessToken: 0, authorization: 0}},
                        ],
                        metaCounter: [{$count: 'total'}],
                    },
                },
            ])
            .exec();
            if (!result.length) throw new InternalServerErrorException(Message.NO_DATA_FOUND);
        return result[0];
    }

    public async getAllMembersByAdmin(input: MembersInquiry): Promise<Members> {
        const { memberStatus, memberType, text } = input.search;
        const match: T = {};
        const sort: T = { [input?.sort ?? 'createdAt']: input?.direction ?? Direction.DESC };

        if(memberStatus) match.memberStatus = memberStatus;
        if(memberType) match.memberType = memberType;
        if(text) match.memberNick = { $regex: new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') };

        const result = await this.memberModel
            .aggregate([
                {$match: match},
                {$sort: sort},
                {
                    $facet: {
                        list: [
                            {$skip: (input.page -1) * input.limit},
                            {$limit: input.limit},
                            {$project: {memberPassword: 0, accessToken: 0, authorization: 0}},
                        ],
                        metaCounter: [{$count: 'total'}],
                    },
                },
            ])
            .exec();
        if (!result.length) throw new InternalServerErrorException(Message.NO_DATA_FOUND);

        return result[0];
    }

    public async updateMemberByAdmin(input: MemberUpdate): Promise<Member> {
        const result = await this.updateMemberFields({ _id: this.parseMemberId(input._id) }, input, true);
        if (!result) throw new InternalServerErrorException(Message.UPDATE_FAILED);
        return result;
    }

    private async updateMemberFields(
        filter: FilterQuery<Member>,
        input: MemberUpdate,
        allowRoleChange: boolean,
    ): Promise<Member | null> {
        const changes: Record<string, string | null> = {};
        for (const field of ['memberPhone', 'memberNick', 'memberImage'] as const) {
            if (input[field] != null) changes[field] = input[field];
        }
        for (const field of ['memberFullName', 'memberAddress', 'memberDesc'] as const) {
            if (input[field] !== undefined) changes[field] = input[field];
        }
        if (allowRoleChange) {
            if (input.memberType != null) changes.memberType = input.memberType;
            if (input.memberStatus != null) changes.memberStatus = input.memberStatus;
        }

        try {
            if (input.memberPassword != null) {
                changes.memberPassword = await this.authService.hashPassword(input.memberPassword);
            }
            if (!Object.keys(changes).length) return await this.memberModel.findOne(filter).exec();
            return await this.memberModel
                .findOneAndUpdate(filter, { $set: changes }, { new: true, runValidators: true })
                .exec();
        } catch (error) {
            this.rethrowWriteError(error, Message.UPDATE_FAILED);
        }
    }

    private parseMemberId(id: string): Types.ObjectId {
        if (!isObjectIdOrHexString(id)) throw new BadRequestException(Message.BAD_REQUEST);
        return new Types.ObjectId(id);
    }

    private rethrowWriteError(error: unknown, failureMessage: Message): never {
        if (error instanceof mongo.MongoServerError && error.code === 11000) {
            throw new BadRequestException(Message.USED_MEMBER_NICK_OR_PHONE);
        }
        if (error instanceof MongooseError.ValidationError) throw new BadRequestException(Message.BAD_REQUEST);
        throw new InternalServerErrorException(failureMessage);
    }
}
