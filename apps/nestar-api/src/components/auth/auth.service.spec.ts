import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import type { Member } from '../../libs/dto/member/member';
import { MemberStatus, MemberType } from '../../libs/enums/member.enum';
import { AuthService } from './auth.service';
import type { AuthenticatedMember, AuthenticatedRequest } from './auth.service';

const identity = { issuer: 'nestar-api', audience: 'nestar-app' };
const testSecret = 'auth-unit-test-signing-secret-not-for-deployment';
const memberId = new Types.ObjectId();

function request(authorization?: string): AuthenticatedRequest {
	return { headers: { authorization } } as AuthenticatedRequest;
}

function setup(memberStatus?: MemberStatus) {
	const jwt = new JwtService({
		secret: testSecret,
		signOptions: { ...identity, algorithm: 'HS256', expiresIn: '3d' },
		verifyOptions: { ...identity, algorithms: ['HS256'] },
	});
	const principal: AuthenticatedMember = {
		_id: memberId,
		memberNick: 'current-nick',
		memberType: MemberType.USER,
	};
	const exec = vi.fn<() => Promise<AuthenticatedMember | null>>();
	const select = vi.fn(() => ({ lean: () => ({ exec }) }));
	const findOne = vi.fn((filter: { _id: Types.ObjectId; memberStatus: MemberStatus }) => {
		const match = filter._id.equals(memberId) && memberStatus === filter.memberStatus;
		exec.mockResolvedValue(match ? principal : null);
		return { select };
	});
	const service = new AuthService(jwt, { findOne } as unknown as Model<Member>);
	return { service, jwt, principal, findOne, select, exec };
}

describe('AuthService', () => {
	it('signs only the member ID and standard JWT claims', async () => {
		const { service, jwt } = setup();
		const member = {
			_id: memberId,
			memberNick: 'fixture-nick',
			memberPhone: 'fixture-phone',
			memberPassword: 'fixture-hash',
			memberType: MemberType.ADMIN,
		};
		const token = await service.createToken(member);

		expect(jwt.decode(token)).toEqual({
			sub: memberId.toHexString(),
			iss: identity.issuer,
			aud: identity.audience,
			iat: expect.any(Number),
			exp: expect.any(Number),
		});
	});

	it.each([undefined, 'Basic credentials', 'Bearer', 'Bearer first second'])(
		'rejects a missing or malformed authorization header (%s)',
		async (authorization) => {
			const { service, findOne } = setup();

			await expect(service.authenticate(request(authorization))).rejects.toBeInstanceOf(UnauthorizedException);
			expect(findOne).not.toHaveBeenCalled();
		},
	);

	it('rejects a token signed by a different key before looking up a member', async () => {
		const { service, jwt, findOne } = setup();
		const token = await jwt.signAsync(
			{ sub: memberId.toHexString() },
			{ secret: 'another-test-signing-key-not-for-deployment' },
		);

		await expect(service.authenticate(request(`Bearer ${token}`))).rejects.toBeInstanceOf(UnauthorizedException);
		expect(findOne).not.toHaveBeenCalled();
	});

	it('rejects an expired token before looking up a member', async () => {
		const { service, jwt, findOne } = setup();
		const token = await jwt.signAsync({ sub: memberId.toHexString() }, { expiresIn: -1 });

		await expect(service.authenticate(request(`Bearer ${token}`))).rejects.toBeInstanceOf(UnauthorizedException);
		expect(findOne).not.toHaveBeenCalled();
	});

	it.each([undefined, MemberStatus.BLOCK, MemberStatus.DELETE])(
		'rejects a missing or inactive member (%s) even with a signed token',
		async (status) => {
			const { service, findOne } = setup(status);
			const token = await service.createToken({ _id: memberId });

			await expect(service.authenticate(request(`Bearer ${token}`))).rejects.toBeInstanceOf(UnauthorizedException);
			expect(findOne).toHaveBeenCalledWith({ _id: memberId, memberStatus: MemberStatus.ACTIVE });
		},
	);

	it('uses the current active member and role from the database', async () => {
		const { service, jwt, principal, select } = setup(MemberStatus.ACTIVE);
		const token = await jwt.signAsync({
			sub: memberId.toHexString(),
			memberNick: 'previous-nick',
			memberType: MemberType.ADMIN,
		});

		await expect(service.authenticate(request(`Bearer ${token}`))).resolves.toEqual(principal);
		expect(select).toHaveBeenCalledWith('_id memberNick memberType');
	});

	it('reports a database failure separately from an invalid token', async () => {
		const { service, exec } = setup(MemberStatus.ACTIVE);
		const token = await service.createToken({ _id: memberId });
		exec.mockRejectedValueOnce(new Error('test database unavailable'));

		await expect(service.authenticate(request(`Bearer ${token}`))).rejects.toBeInstanceOf(ServiceUnavailableException);
	});
});
