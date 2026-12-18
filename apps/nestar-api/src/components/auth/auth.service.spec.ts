import 'reflect-metadata';
import { ForbiddenException, Logger, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { JwtService } from '@nestjs/jwt';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import { lastValueFrom, of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Member } from '../../libs/dto/member/member';
import { MemberStatus, MemberType } from '../../libs/enums/member.enum';
import { LoggingInterceptor } from '../../libs/interceptor/Logging.interceptor';
import { AuthService } from './auth.service';
import type { MemberRequest } from './auth.service';
import { Roles } from './decorators/roles.decorator';
import { AuthGuard } from './guards/auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { WithoutGuard } from './guards/without.guard';

class TestResolver {
	@Roles(MemberType.ADMIN)
	adminQuery(this: void): string {
		return 'test response';
	}
}

function graphqlContext(request: MemberRequest, fieldName = 'adminQuery'): ExecutionContextHost {
	const context = new ExecutionContextHost(
		[{}, {}, { req: request }, { fieldName }],
		TestResolver,
		TestResolver.prototype.adminQuery,
	);
	context.setType('graphql');
	return context;
}

function requestWith(token?: string): MemberRequest & { body: object } {
	return {
		headers: token ? { authorization: `Bearer ${token}` } : {},
		body: { authMember: { memberType: MemberType.ADMIN } },
	};
}

function authFixture() {
	const jwtService = new JwtService({
		secret: 'fixture-only-signing-key-for-unit-tests',
		signOptions: { algorithm: 'HS256', expiresIn: '30d' },
	});
	const member = {
		_id: new Types.ObjectId(),
		memberNick: 'fixture',
		memberType: MemberType.USER,
		memberStatus: MemberStatus.ACTIVE,
	};
	const select = vi.fn().mockReturnThis();
	const findOne = vi.fn((filter: { _id: Types.ObjectId; memberStatus: MemberStatus }) => ({
		select,
		lean: vi.fn().mockReturnThis(),
		exec: async () => (filter._id.equals(member._id) && filter.memberStatus === member.memberStatus ? member : null),
	}));
	const model = { findOne } as unknown as Model<Member>;
	return { auth: new AuthService(jwtService, model), jwtService, member, findOne, select };
}

afterEach(() => vi.restoreAllMocks());

describe('Legacy member authentication', () => {
	it('keeps legacy JWT identity fields without signing private member data', async () => {
		const { auth, jwtService, member } = authFixture();
		const input = { ...member, memberPassword: 'fixture-password', memberPhone: 'fixture-phone' } as unknown as Member;
		const token = await auth.createToken(input);
		const claims = jwtService.verify(token, { algorithms: ['HS256'] });

		expect(claims).toMatchObject({
			_id: member._id.toHexString(),
			memberNick: member.memberNick,
			memberType: member.memberType,
			memberStatus: member.memberStatus,
		});
		expect(claims.exp - claims.iat).toBe(30 * 24 * 60 * 60);
		expect(claims).not.toHaveProperty('memberPassword');
		expect(claims).not.toHaveProperty('memberPhone');
	});

	it('uses the current database role instead of the old token role', async () => {
		const { auth, jwtService, member, select } = authFixture();
		const guard = new RolesGuard(new Reflector(), auth);
		const token = jwtService.sign({ _id: member._id.toHexString(), memberType: MemberType.ADMIN });
		const request = requestWith(token);

		await expect(guard.canActivate(graphqlContext(request))).rejects.toBeInstanceOf(ForbiddenException);
		expect(request.authMember).toBeUndefined();
		expect(select).toHaveBeenCalledWith({ memberPassword: 0, accessToken: 0, authorization: 0 });

		member.memberType = MemberType.ADMIN;
		const olderUserToken = jwtService.sign({ _id: member._id.toHexString(), memberType: MemberType.USER });
		const adminRequest = requestWith(olderUserToken);
		const originalBody = adminRequest.body;

		await expect(guard.canActivate(graphqlContext(adminRequest))).resolves.toBe(true);
		expect(adminRequest.authMember?.memberType).toBe(MemberType.ADMIN);
		expect(adminRequest.body).toBe(originalBody);
		expect(adminRequest.body).toEqual({ authMember: { memberType: MemberType.ADMIN } });
		expect(adminRequest.authMember).not.toHaveProperty('authorization');
	});

	it('denies a previously valid token after the member is blocked', async () => {
		const { auth, jwtService, member, findOne } = authFixture();
		const token = jwtService.sign({ _id: member._id.toHexString(), memberStatus: MemberStatus.ACTIVE });
		member.memberStatus = MemberStatus.BLOCK;
		const request = requestWith(token);

		await expect(new AuthGuard(auth).canActivate(graphqlContext(request))).rejects.toBeInstanceOf(
			UnauthorizedException,
		);
		expect(findOne).toHaveBeenCalledWith({ _id: member._id, memberStatus: MemberStatus.ACTIVE });
		expect(request.authMember).toBeUndefined();
	});

	it('treats a missing or invalid optional token as a guest', async () => {
		const { auth, member, findOne } = authFixture();
		const invalidToken = new JwtService({ secret: 'fixture-different-key' }).sign({ _id: member._id.toHexString() });
		const guest = new WithoutGuard(auth);

		for (const request of [requestWith(), requestWith(invalidToken)]) {
			await expect(guest.canActivate(graphqlContext(request))).resolves.toBe(true);
			expect(request.authMember).toBeUndefined();
		}
		expect(findOne).not.toHaveBeenCalled();
	});
});

describe('GraphQL request logging', () => {
	it('logs the field name and timing without request or response credentials', async () => {
		const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
		const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => undefined);
		const request = {
			headers: { authorization: 'Bearer fixture-input-token' },
			body: { variables: { memberPassword: 'fixture-input-password' } },
		};
		const response = { accessToken: 'fixture-output-token', memberPassword: 'fixture-output-password' };

		await expect(
			lastValueFrom(new LoggingInterceptor().intercept(graphqlContext(request, 'login'), { handle: () => of(response) })),
		).resolves.toBe(response);
		expect(log).toHaveBeenCalledTimes(1);
		expect(log).toHaveBeenCalledWith(expect.stringMatching(/^login \d+ms$/));
		expect(consoleLog).not.toHaveBeenCalled();
	});
});
