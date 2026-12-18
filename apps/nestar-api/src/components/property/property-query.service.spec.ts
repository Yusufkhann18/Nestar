import { BadRequestException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test, type TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PropertyStatus } from '../../libs/enums/property.enum';
import { PropertyQueryService } from './property-query.service';
import { PropertyViewService } from './property-view.service';

describe('PropertyQueryService', () => {
	let module: TestingModule;
	let service: PropertyQueryService;
	const aggregate = vi.fn();

	beforeEach(async () => {
		aggregate.mockReset().mockReturnValue({ exec: vi.fn().mockResolvedValue([]) });
		module = await Test.createTestingModule({
			providers: [
				PropertyQueryService,
				{ provide: getModelToken('Property'), useValue: { aggregate } },
				{ provide: getModelToken('Member'), useValue: {} },
				{ provide: PropertyViewService, useValue: {} },
			],
		}).compile();
		service = module.get(PropertyQueryService);
	});

	afterEach(async () => {
		await module?.close();
	});

	it('matches active listings and literal titles with a stable empty-page result', async () => {
		const memberId = new Types.ObjectId();
		const result = await service.getProperties({
			page: 1,
			limit: 10,
			search: {
				memberId: memberId.toHexString(),
				text: 'Sea. view',
				options: ['propertyRent', 'propertyBarter'],
			},
		});

		expect(result).toEqual({ list: [], metaCounter: [{ total: 0 }] });
		expect(aggregate).toHaveBeenCalledOnce();
		expect(aggregate).toHaveBeenCalledWith(
			expect.arrayContaining([
				{
					$match: {
						propertyStatus: PropertyStatus.ACTIVE,
						memberId,
						propertyTitle: { $regex: 'Sea\\. view', $options: 'i' },
						$or: [{ propertyRent: true }, { propertyBarter: true }],
					},
				},
				{ $sort: { createdAt: -1, _id: -1 } },
			]),
		);
	});

	it('keeps agent listings owner-scoped and limits deleted listings to admin queries', async () => {
		const memberId = new Types.ObjectId();
		const input = { page: 1, limit: 10 };

		await service.getAgentProperties(memberId, { ...input, search: { propertyStatus: PropertyStatus.HOLD } });
		expect(aggregate.mock.calls[0][0][0]).toEqual({ $match: { memberId, propertyStatus: PropertyStatus.HOLD } });

		expect(() =>
			service.getAgentProperties(memberId, { ...input, search: { propertyStatus: PropertyStatus.DELETE } }),
		).toThrow(BadRequestException);
		expect(aggregate).toHaveBeenCalledOnce();

		await service.getAllPropertiesByAdmin({ ...input, search: { propertyStatus: PropertyStatus.DELETE } });
		expect(aggregate.mock.calls[1][0][0]).toEqual({ $match: { propertyStatus: PropertyStatus.DELETE } });
	});
});
