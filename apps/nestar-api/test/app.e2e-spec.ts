import type { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { WsAdapter } from '@nestjs/platform-ws';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { vi } from 'vitest';

describe('AppController (e2e)', () => {
	let app: INestApplication;

	beforeAll(async () => {
		const testUri = 'mongodb://127.0.0.1:1/nestar-e2e';
		const testSecret = 'nestar-e2e-test-secret-not-for-production';
		vi.stubEnv('NODE_ENV', 'test');
		vi.stubEnv('MONGODB_URI', testUri);
		vi.stubEnv('MONGO_DEV', testUri);
		vi.stubEnv('MONGO_PROD', testUri);
		vi.stubEnv('JWT_SECRET', testSecret);
		vi.stubEnv('SECRET_TOKEN', testSecret);
		const { AppModule } = await import('../src/app.module.js');

		const moduleFixture = await Test.createTestingModule({
			imports: [AppModule],
		})
			.overrideProvider(getConnectionToken())
			.useValue({ readyState: 0, models: {}, model: vi.fn(() => ({})), close: vi.fn() })
			.compile();

		app = moduleFixture.createNestApplication();
		app.useWebSocketAdapter(new WsAdapter(app));
		await app.listen(0, '127.0.0.1');
	});

	it('serves native WebSockets and tracks open connections alongside GraphQL', async () => {
		const url = (await app.getUrl()).replace('http:', 'ws:');
		const ask = async (client: WebSocket, event: string) => {
			const reply = once(client, 'message');
			client.send(JSON.stringify({ event, data: 'test' }));
			return JSON.parse(String((await reply)[0]));
		};
		const first = new WebSocket(url);
		const second = new WebSocket(url);
		try {
			await Promise.all([once(first, 'open'), once(second, 'open')]);
			expect(await ask(first, 'message')).toBe('Hello world!');
			expect(await ask(second, 'presence')).toEqual({ event: 'presence', data: { connections: 2 } });
			const closed = once(second, 'close');
			second.close();
			await closed;
			await vi.waitFor(async () => expect((await ask(first, 'presence')).data.connections).toBe(1));
		} finally {
			first.terminate();
			second.terminate();
		}
	});

	it('/ (GET)', () => {
		return request(app.getHttpServer()).get('/').expect(200).expect('Hello Oscar!');
	});

	it('serves the public GraphQL greeting', () => {
		return request(app.getHttpServer())
			.post('/graphql')
			.send({ query: '{ sayHello }' })
			.expect(200)
			.expect({ data: { sayHello: 'GraphQL API Server' } });
	});

	it('exposes the article and comment operations in the application schema', async () => {
		const response = await request(app.getHttpServer())
			.post('/graphql')
			.send({ query: '{ __schema { queryType { fields { name } } mutationType { fields { name } } } }' })
			.expect(200);
		expect(response.body.errors).toBeUndefined();
		const schema = response.body.data.__schema;
		expect(schema.queryType.fields).toEqual(expect.arrayContaining([
			{ name: 'getBoardArticle' },
			{ name: 'getBoardArticles' },
			{ name: 'getAllBoardArticlesByAdmin' },
			{ name: 'getComments' },
		]));
		expect(schema.mutationType.fields).toEqual(expect.arrayContaining([
			{ name: 'createBoardArticle' },
			{ name: 'updateBoardArticle' },
			{ name: 'updateBoardArticleByAdmin' },
			{ name: 'removeBoardArticleByAdmin' },
			{ name: 'createComment' },
			{ name: 'updateComment' },
			{ name: 'removeCommentByAdmin' },
		]));
	});

	it('exposes like and follow operations and viewer-specific response fields', async () => {
		const response = await request(app.getHttpServer())
			.post('/graphql')
			.send({ query: `{ __schema { queryType { fields { name } } mutationType { fields { name } } }
				member: __type(name: "Member") { fields { name } }
				property: __type(name: "Property") { fields { name } }
				article: __type(name: "BoardArticle") { fields { name } }
				follower: __type(name: "Follower") { fields { name } }
				following: __type(name: "Following") { fields { name } }
			}` })
			.expect(200);
		expect(response.body.errors).toBeUndefined();
		const data = response.body.data;
		expect(data.__schema.queryType.fields).toEqual(expect.arrayContaining([
			{ name: 'getMemberFollowers' }, { name: 'getMemberFollowings' },
		]));
		expect(data.__schema.mutationType.fields).toEqual(expect.arrayContaining([
			{ name: 'likeTargetMember' }, { name: 'likeTargetProperty' }, { name: 'likeTargetBoardArticle' },
			{ name: 'subscribe' }, { name: 'unsubscribe' },
		]));
		for (const type of [data.member, data.property, data.article, data.follower, data.following]) {
			expect(type.fields).toContainEqual({ name: 'meLiked' });
		}
		for (const type of [data.member, data.follower, data.following]) {
			expect(type.fields).toContainEqual({ name: 'meFollowed' });
		}
	});

	it.each(['getFavorites', 'getVisited'])('requires authentication for %s', async (method) => {
		const response = await request(app.getHttpServer())
			.post('/graphql')
			.send({
				query: `query ($input: OrdinaryInquiry!) {
					${method}(input: $input) { list { _id memberData { memberNick } meLiked { myFavorite } } metaCounter { total } }
				}`,
				variables: { input: { page: 1, limit: 10 } },
			})
			.expect(200);
		expect(response.body.errors[0].code).toBe('UNAUTHENTICATED');
		expect(response.body.data).toBeNull();
	});

	afterAll(async () => {
		try {
			await app?.close();
		} finally {
			vi.unstubAllEnvs();
		}
	});
});
