import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { compare } from 'bcryptjs';
import { Types } from 'mongoose';
import request from 'supertest';
import { vi } from 'vitest';

const memberId = new Types.ObjectId();
const agentId = new Types.ObjectId();
const adminId = new Types.ObjectId();
const member = { _id: memberId, memberNick: 'nestar-member', memberType: 'USER' };
const agent = { _id: agentId, memberNick: 'nestar-agent', memberType: 'AGENT' };
const admin = { _id: adminId, memberNick: 'nestar-admin', memberType: 'ADMIN' };

const listMembersByAdmin = `
  query MembersByAdmin($input: MembersInquiry!) {
    getAllMembersByAdmin(input: $input) {
      list { _id memberNick }
      metaCounter { total }
    }
  }
`;
const updateMemberByAdmin = `
  mutation UpdateMemberByAdmin($input: MemberUpdate!) {
    updateMemberByAdmin(input: $input) { _id memberNick memberStatus }
  }
`;
const updateMember = `
  mutation UpdateMember($input: MemberUpdate!) {
    updateMember(input: $input) { _id memberNick }
  }
`;
const listInput = { page: 1, limit: 10, search: {} };

function queryResult<T>(result: T) {
	return {
		select: vi.fn().mockReturnThis(),
		lean: vi.fn().mockReturnThis(),
		session: vi.fn().mockReturnThis(),
		exec: vi.fn().mockResolvedValue(result),
	};
}

describe('AppController (e2e)', () => {
	let app: INestApplication;
	let memberToken: string;
	let adminToken: string;

	const memberModel = {
		findOne: vi.fn(),
		aggregate: vi.fn(),
		findOneAndUpdate: vi.fn(),
	};
	const viewModel = { exists: vi.fn(), updateOne: vi.fn() };
	const transaction = vi.fn();

	function graphql(query: string, variables: Record<string, unknown> = {}, token?: string) {
		const operation = request(app.getHttpServer()).post('/graphql').send({ query, variables });
		return token ? operation.set('Authorization', `Bearer ${token}`) : operation;
	}

	beforeAll(async () => {
		vi.stubEnv('MONGODB_URI', 'mongodb://127.0.0.1:1/nestar-e2e');
		vi.stubEnv('JWT_SECRET', 'nestar-e2e-test-secret-not-for-production');
		const { AppModule } = await import('../src/app.module.js');

		const moduleFixture = await Test.createTestingModule({
			imports: [AppModule],
		})
			.overrideProvider(getConnectionToken())
			.useValue({
				models: { Member: { ...memberModel, db: { transaction } }, View: viewModel },
				model: vi.fn(() => ({})),
				close: vi.fn(),
			})
			.compile();

		app = moduleFixture.createNestApplication();
		await app.init();

		const jwt = moduleFixture.get(JwtService);
		[memberToken, adminToken] = await Promise.all([
			jwt.signAsync({ sub: memberId.toHexString() }),
			jwt.signAsync({ sub: adminId.toHexString() }),
		]);
	});

	beforeEach(() => {
		for (const method of [...Object.values(memberModel), ...Object.values(viewModel), transaction]) method.mockReset();
	});

	it('/ (GET)', () => {
		return request(app.getHttpServer()).get('/').expect(200).expect('Hello Oscar!');
	});

	it('/health (GET)', () => {
		return request(app.getHttpServer()).get('/health').expect(200).expect({ status: 'ok' });
	});

	it('serves the public GraphQL greeting', () => {
		return graphql('{ sayHello }')
			.expect(200)
			.expect({ data: { sayHello: 'GraphQL API Server' } });
	});

	it('returns the public member profile without authentication', async () => {
		memberModel.findOne.mockReturnValue(queryResult(member));

		await graphql('query ($memberId: String!) { getMember(memberId: $memberId) { _id memberNick } }', {
			memberId: memberId.toHexString(),
		})
			.expect(200)
			.expect({ data: { getMember: { _id: memberId.toHexString(), memberNick: member.memberNick } } });
	});

	it('omits phone and credentials from the public member schema', async () => {
		const { body } = await graphql('{ __type(name: "PublicMember") { fields { name } } }').expect(200);

		const fields = body.data.__type.fields.map(({ name }: { name: string }) => name);
		expect(fields).toContain('memberNick');
		expect(fields).not.toContain('memberPhone');
		expect(fields).not.toContain('memberPassword');
		expect(fields).not.toContain('accessToken');
	});

	it('increments a profile view only once for the same signed-in viewer', async () => {
		const session = {};
		transaction.mockImplementation((operation: (session: object) => Promise<unknown>) => operation(session));
		memberModel.findOne
			.mockReturnValueOnce(queryResult(member))
			.mockReturnValueOnce(queryResult({ ...agent, memberViews: 4 }))
			.mockReturnValueOnce(queryResult(member))
			.mockReturnValueOnce(queryResult({ ...agent, memberViews: 5 }));
		memberModel.findOneAndUpdate.mockReturnValue(queryResult({ ...agent, memberViews: 5 }));
		viewModel.exists
			.mockReturnValueOnce(queryResult(null))
			.mockReturnValueOnce(queryResult({ _id: new Types.ObjectId() }));
		viewModel.updateOne.mockReturnValue(queryResult({ upsertedCount: 1 }));

		for (let visit = 0; visit < 2; visit += 1) {
			await graphql(
				'query ($memberId: String!) { getMember(memberId: $memberId) { memberViews } }',
				{ memberId: agentId.toHexString() },
				memberToken,
			)
				.expect(200)
				.expect({ data: { getMember: { memberViews: 5 } } });
		}

		expect(memberModel.findOneAndUpdate).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ _id: agentId }),
			{ $inc: { memberViews: 1 } },
			expect.objectContaining({ session }),
		);
		expect(viewModel.updateOne).toHaveBeenCalledOnce();
	});

	it('returns a public agent list and count without authentication', async () => {
		memberModel.aggregate.mockReturnValue(queryResult([{ list: [agent], metaCounter: [{ total: 1 }] }]));

		await graphql(
			'query ($input: AgentsInquiry!) { getAgents(input: $input) { list { _id memberNick } metaCounter { total } } }',
			{ input: listInput },
		)
			.expect(200)
			.expect({
				data: {
					getAgents: {
						list: [{ _id: agentId.toHexString(), memberNick: agent.memberNick }],
						metaCounter: [{ total: 1 }],
					},
				},
			});
	});

	it('denies a regular member access to the admin member list', async () => {
		memberModel.findOne.mockReturnValue(queryResult(member));

		const { body } = await graphql(listMembersByAdmin, { input: listInput }, memberToken).expect(200);

		expect(body.errors).toMatchObject([{ extensions: { code: 'FORBIDDEN' } }]);
		expect(memberModel.aggregate).not.toHaveBeenCalled();
	});

	it('denies a regular member access to admin updates', async () => {
		memberModel.findOne.mockReturnValue(queryResult(member));

		const { body } = await graphql(
			updateMemberByAdmin,
			{ input: { _id: agentId.toHexString(), memberStatus: 'BLOCK' } },
			memberToken,
		).expect(200);

		expect(body.errors).toMatchObject([{ extensions: { code: 'FORBIDDEN' } }]);
		expect(memberModel.findOneAndUpdate).not.toHaveBeenCalled();
	});

	it('allows an admin to search and update members', async () => {
		memberModel.findOne.mockReturnValue(queryResult(admin));
		memberModel.aggregate.mockReturnValue(queryResult([{ list: [agent], metaCounter: [{ total: 1 }] }]));
		memberModel.findOneAndUpdate.mockReturnValue(queryResult({ ...agent, memberStatus: 'BLOCK' }));

		await graphql(listMembersByAdmin, { input: { ...listInput, search: { text: 'nestar-agent' } } }, adminToken)
			.expect(200)
			.expect({
				data: {
					getAllMembersByAdmin: {
						list: [{ _id: agentId.toHexString(), memberNick: agent.memberNick }],
						metaCounter: [{ total: 1 }],
					},
				},
			});

		await graphql(updateMemberByAdmin, { input: { _id: agentId.toHexString(), memberStatus: 'BLOCK' } }, adminToken)
			.expect(200)
			.expect({
				data: {
					updateMemberByAdmin: { _id: agentId.toHexString(), memberNick: agent.memberNick, memberStatus: 'BLOCK' },
				},
			});
	});

	it('requires authentication for self-service updates', async () => {
		const { body } = await graphql(updateMember, {
			input: { _id: memberId.toHexString(), memberFullName: 'New Name' },
		}).expect(200);

		expect(body.errors).toMatchObject([{ extensions: { code: 'UNAUTHENTICATED' } }]);
		expect(memberModel.findOneAndUpdate).not.toHaveBeenCalled();
	});

	it('limits self-service updates to the current member and forbids role or status changes', async () => {
		memberModel.findOne.mockReturnValue(queryResult(member));

		for (const input of [
			{ _id: agentId.toHexString(), memberFullName: 'Other Member' },
			{ _id: memberId.toHexString(), memberType: 'AGENT' },
			{ _id: memberId.toHexString(), memberStatus: 'BLOCK' },
		]) {
			const { body } = await graphql(updateMember, { input }, memberToken).expect(200);
			expect(body.errors).toMatchObject([{ extensions: { code: 'FORBIDDEN' } }]);
		}

		expect(memberModel.findOneAndUpdate).not.toHaveBeenCalled();
	});

	it('hashes a password supplied in a self-service update', async () => {
		const password = 'BetterPass9!';
		memberModel.findOne.mockReturnValue(queryResult(member));
		memberModel.findOneAndUpdate.mockReturnValue(queryResult({ ...member, toObject: () => ({ ...member }) }));

		await graphql(updateMember, { input: { _id: memberId.toHexString(), memberPassword: password } }, memberToken)
			.expect(200)
			.expect({ data: { updateMember: { _id: memberId.toHexString(), memberNick: member.memberNick } } });

		const [filter, update] = memberModel.findOneAndUpdate.mock.calls[0];
		expect(filter).toMatchObject({ _id: memberId });
		expect(await compare(password, update.$set.memberPassword)).toBe(true);
	});

	afterAll(async () => {
		try {
			await app?.close();
		} finally {
			vi.unstubAllEnvs();
		}
	});
});
