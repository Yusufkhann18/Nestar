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

	afterAll(async () => {
		try {
			await app?.close();
		} finally {
			vi.unstubAllEnvs();
		}
	});
});
