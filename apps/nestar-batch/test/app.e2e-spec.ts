import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getConnectionToken } from '@nestjs/mongoose';
import { SchedulerRegistry } from '@nestjs/schedule';
import { vi } from 'vitest';
import request from 'supertest';
import { NestarBatchModule } from '../src/nestar-batch.module';

describe('NestarBatchController (e2e)', () => {
	let app: INestApplication;

	beforeAll(async () => {
		const moduleFixture = await Test.createTestingModule({
			imports: [NestarBatchModule],
		})
			.overrideProvider(getConnectionToken())
			.useValue({ readyState: 0, models: {}, model: vi.fn(() => ({})), close: vi.fn() })
			.compile();

		app = moduleFixture.createNestApplication();
		await app.init();
	});

	it('registers one daily ranking job at 01:00 Seoul time', () => {
		const jobs = app.get(SchedulerRegistry).getCronJobs();
		expect([...jobs.keys()]).toEqual(['daily-rankings']);
		expect(jobs.get('daily-rankings')?.nextDate().setZone('Asia/Seoul').toFormat('HH:mm:ss')).toBe('01:00:00');
	});

	it('/ (GET)', () => {
		return request(app.getHttpServer()).get('/').expect(200).expect('Hello World!');
	});

	afterAll(async () => {
		await app?.close();
	});
});
