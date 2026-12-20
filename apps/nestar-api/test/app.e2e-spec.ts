import type { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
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
		await app.init();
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

	afterAll(async () => {
		try {
			await app?.close();
		} finally {
			vi.unstubAllEnvs();
		}
	});
});
