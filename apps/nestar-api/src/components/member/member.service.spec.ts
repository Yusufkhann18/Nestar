import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, type TestingModule } from '@nestjs/testing';
import { mongo, Types } from 'mongoose';
import type { ObjectId } from 'mongoose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Message } from '../../libs/enums/common.enum';
import { MemberStatus, MemberType } from '../../libs/enums/member.enum';
import { ViewGroup } from '../../libs/enums/view.enum';
import { AuthService } from '../auth/auth.service';
import { ViewService } from '../view/view.service';
import { MemberService } from './member.service';

describe('MemberService', () => {
	let module: TestingModule;
	let service: MemberService;
	const memberId = new Types.ObjectId();
	const otherId = new Types.ObjectId();
	const actorId = memberId as unknown as ObjectId;
	const targetId = otherId as unknown as ObjectId;
	const member = { _id: memberId, memberType: MemberType.USER, memberStatus: MemberStatus.ACTIVE };
	const signup = { memberNick: 'test-user', memberPhone: '0000000001', memberPassword: 'test-pass' };
	const memberModel = {
		create: vi.fn(),
		findOne: vi.fn(),
		findOneAndUpdate: vi.fn(),
		aggregate: vi.fn(),
		db: { transaction: vi.fn() },
	};
	const viewModel = { exists: vi.fn(), findOneAndUpdate: vi.fn() };
	const auth = { hashPassword: vi.fn(), createToken: vi.fn() };

	beforeEach(async () => {
		vi.resetAllMocks();
		auth.hashPassword.mockResolvedValue('synthetic-password-hash');
		auth.createToken.mockResolvedValue('synthetic-token');
		memberModel.create.mockResolvedValue({ ...member });
		memberModel.findOneAndUpdate.mockReturnValue({ exec: vi.fn().mockResolvedValue({ ...member }) });
		memberModel.aggregate.mockReturnValue({ exec: vi.fn().mockResolvedValue([{ list: [], metaCounter: [] }]) });
		module = await Test.createTestingModule({
			providers: [
				MemberService,
				ViewService,
				{ provide: getModelToken('Member'), useValue: memberModel },
				{ provide: getModelToken('View'), useValue: viewModel },
				{ provide: AuthService, useValue: auth },
			],
		}).compile();
		service = module.get(MemberService);
	});

	afterEach(async () => {
		await module?.close();
	});

	it('allows USER and AGENT signup but forbids public ADMIN signup', async () => {
		await expect(service.signup({ ...signup, memberType: MemberType.ADMIN })).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		expect(memberModel.create).not.toHaveBeenCalled();
		expect(auth.hashPassword).not.toHaveBeenCalled();
		await service.signup(signup);
		await service.signup({ ...signup, memberType: MemberType.AGENT });
		expect(memberModel.create).toHaveBeenNthCalledWith(1, {
			memberNick: signup.memberNick,
			memberPhone: signup.memberPhone,
			memberPassword: 'synthetic-password-hash',
			memberType: MemberType.USER,
			memberAuthType: undefined,
		});
		expect(memberModel.create).toHaveBeenNthCalledWith(2, expect.objectContaining({ memberType: MemberType.AGENT }));
		expect(auth.hashPassword).toHaveBeenCalledWith(signup.memberPassword);
	});

	it('rejects duplicate signup without including the database error', async () => {
		memberModel.create.mockRejectedValue(
			new mongo.MongoServerError({ code: 11000, message: 'synthetic duplicate detail' }),
		);
		await expect(service.signup(signup)).rejects.toThrow(Message.USED_MEMBER_NICK_OR_PHONE);
	});

	it('rejects conflicting self IDs, types and statuses', async () => {
		await expect(service.updateMember(actorId, { _id: otherId.toHexString() })).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		await expect(
			service.updateMember(actorId, { _id: memberId.toHexString(), memberStatus: MemberStatus.BLOCK }),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(memberModel.findOneAndUpdate).not.toHaveBeenCalled();

		memberModel.findOneAndUpdate.mockReturnValue({ exec: vi.fn().mockResolvedValue(null) });
		await expect(
			service.updateMember(actorId, {
				_id: memberId.toHexString(),
				memberType: MemberType.ADMIN,
				memberFullName: 'New Name',
			}),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(memberModel.findOneAndUpdate).toHaveBeenCalledWith(
			{ _id: memberId, memberStatus: MemberStatus.ACTIVE, memberType: MemberType.ADMIN },
			{ $set: { memberFullName: 'New Name' } },
			{ new: true, runValidators: true },
		);
	});

	it('hashes a self password change and preserves echoed current role and status', async () => {
		await service.updateMember(actorId, {
			_id: memberId.toHexString(),
			memberType: MemberType.USER,
			memberStatus: MemberStatus.ACTIVE,
			memberPassword: signup.memberPassword,
		});
		expect(auth.hashPassword).toHaveBeenCalledWith(signup.memberPassword);
		expect(memberModel.findOneAndUpdate).toHaveBeenCalledWith(
			{ _id: memberId, memberStatus: MemberStatus.ACTIVE, memberType: MemberType.USER },
			{ $set: { memberPassword: 'synthetic-password-hash' } },
			{ new: true, runValidators: true },
		);
	});

	it('allows administrator status and role updates and hashes their password changes', async () => {
		await service.updateMemberByAdmin({
			_id: otherId.toHexString(),
			memberType: MemberType.AGENT,
			memberStatus: MemberStatus.ACTIVE,
			memberPassword: signup.memberPassword,
		});
		expect(auth.hashPassword).toHaveBeenCalledWith(signup.memberPassword);
		expect(memberModel.findOneAndUpdate).toHaveBeenCalledWith(
			{ _id: otherId },
			{
				$set: {
					memberType: MemberType.AGENT,
					memberStatus: MemberStatus.ACTIVE,
					memberPassword: 'synthetic-password-hash',
				},
			},
			{ new: true, runValidators: true },
		);
	});

	it('applies lower-case admin filters and literal nickname searches', async () => {
		const paging = { page: 1, limit: 10 };
		await service.getAllMembersByAdmin({
			...paging,
			search: { memberType: MemberType.AGENT, memberStatus: MemberStatus.BLOCK, text: 'Kim.*' },
		});
		expect(memberModel.aggregate.mock.calls[0][0][0]).toEqual({
			$match: { memberType: MemberType.AGENT, memberStatus: MemberStatus.BLOCK, memberNick: { $regex: /Kim\.\*/i } },
		});
		await service.getAgents(actorId, { ...paging, search: { text: 'Kim.*' } });
		expect(memberModel.aggregate.mock.calls[1][0][0]).toEqual({
			$match: { memberType: MemberType.AGENT, memberStatus: MemberStatus.ACTIVE, memberNick: { $regex: /Kim\.\*/i } },
		});
	});

	it('records a view and increments the member count in one transaction', async () => {
		const session = {};
		const target = { _id: otherId, memberViews: 3, memberStatus: MemberStatus.BLOCK };
		const viewQuery = vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue(null) });
		const memberQuery = vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue(target) });
		const inserted = { _id: new Types.ObjectId() };
		memberModel.db.transaction.mockImplementation(async (callback) => callback(session));
		memberModel.findOne.mockReturnValue({ session: memberQuery });
		memberModel.findOneAndUpdate.mockReturnValue({ exec: vi.fn().mockResolvedValue({ ...target, memberViews: 4 }) });
		viewModel.exists.mockReturnValue({ session: viewQuery });
		viewModel.findOneAndUpdate.mockReturnValue({
			exec: vi.fn().mockResolvedValue({ lastErrorObject: { upserted: inserted._id }, value: inserted }),
		});

		await expect(service.getMember(actorId, targetId)).resolves.toEqual({ ...target, memberViews: 4 });
		expect(memberQuery).toHaveBeenCalledWith(session);
		expect(viewQuery).toHaveBeenCalledWith(session);
		expect(viewModel.findOneAndUpdate).toHaveBeenCalledWith(
			expect.objectContaining({ memberId, viewRefId: otherId, viewGroup: ViewGroup.MEMBER }),
			{
				$setOnInsert: {
					memberId,
					viewRefId: otherId,
					viewGroup: ViewGroup.MEMBER,
					createdAt: expect.any(Date),
					updatedAt: expect.any(Date),
				},
			},
			expect.objectContaining({ session, upsert: true, includeResultMetadata: true, timestamps: false }),
		);
		expect(memberModel.findOneAndUpdate).toHaveBeenCalledWith(
			{ _id: otherId, memberStatus: { $in: [MemberStatus.ACTIVE, MemberStatus.BLOCK] } },
			{ $inc: { memberViews: 1 } },
			{ new: true, session },
		);
	});

	it('retries a competing view in a fresh transaction without incrementing again', async () => {
		const firstSession = {};
		const secondSession = {};
		const target = { _id: otherId, memberViews: 4 };
		memberModel.db.transaction
			.mockImplementationOnce(async (callback) => callback(firstSession))
			.mockImplementationOnce(async (callback) => callback(secondSession));
		memberModel.findOne.mockReturnValue({
			session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue(target) }),
		});
		viewModel.exists
			.mockReturnValueOnce({ session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue(null) }) })
			.mockReturnValueOnce({
				session: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ _id: new Types.ObjectId() }) }),
			});
		viewModel.findOneAndUpdate.mockReturnValue({
			exec: vi.fn().mockRejectedValue(new mongo.MongoServerError({ code: 11000, message: 'synthetic duplicate' })),
		});

		await expect(service.getMember(actorId, targetId)).resolves.toEqual(target);
		expect(memberModel.db.transaction).toHaveBeenCalledTimes(2);
		expect(viewModel.findOneAndUpdate).toHaveBeenCalledOnce();
		expect(memberModel.findOneAndUpdate).not.toHaveBeenCalled();
	});

	it('rejects malformed public member IDs before querying the database', async () => {
		await expect(service.getMember(actorId, 'invalid' as unknown as ObjectId)).rejects.toBeInstanceOf(
			BadRequestException,
		);
		expect(memberModel.db.transaction).not.toHaveBeenCalled();
		expect(memberModel.findOne).not.toHaveBeenCalled();
	});

	it('serves guests without recording a view or opening a transaction', async () => {
		const target = { _id: otherId, memberViews: 4 };
		memberModel.findOne.mockReturnValue({ exec: vi.fn().mockResolvedValue(target) });
		await expect(service.getMember(null as unknown as ObjectId, targetId)).resolves.toEqual(target);
		expect(memberModel.db.transaction).not.toHaveBeenCalled();
		expect(viewModel.exists).not.toHaveBeenCalled();
		expect(memberModel.findOneAndUpdate).not.toHaveBeenCalled();
	});
});
