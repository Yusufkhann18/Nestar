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
	const likes = vi.fn();
	const views = vi.fn();

	beforeEach(async () => {
		for (const query of [aggregate, likes, views])
			query.mockReset().mockReturnValue({ exec: vi.fn().mockResolvedValue([]) });
		module = await Test.createTestingModule({
			providers: [
				PropertyQueryService,
				{ provide: getModelToken('Property'), useValue: { aggregate } },
				{ provide: getModelToken('Like'), useValue: { aggregate: likes } },
				{ provide: getModelToken('View'), useValue: { aggregate: views } },
				{ provide: getModelToken('Member'), useValue: {} },
				{ provide: PropertyViewService, useValue: {} },
			],
		}).compile();
		service = module.get(PropertyQueryService);
	});

	afterEach(async () => {
		await module?.close();
	});

	it.each([
		['getFavorites', likes, 'likeGroup', 'likeRefId'],
		['getVisited', views, 'viewGroup', 'viewRefId'],
	] as const)('%s scopes the property join and counts before paging', async (method, source, group, ref) => {
		const memberId = new Types.ObjectId();
		const page = { list: [{ _id: new Types.ObjectId() }], metaCounter: [{ total: 4 }] };
		source.mockReturnValueOnce({ exec: vi.fn().mockResolvedValue([page]) });
		expect(await service[method](memberId, { page: 2, limit: 3 })).toEqual(page);
		const [match, sort, join, unwind, root, facet] = source.mock.calls[0][0];
		expect(match).toEqual({ $match: { memberId, [group]: 'PROPERTY' } });
		expect(sort).toEqual({ $sort: { updatedAt: -1, _id: -1 } });
		expect(join.$lookup).toMatchObject({
			from: 'properties',
			localField: ref,
			foreignField: '_id',
			pipeline: [{ $match: { propertyStatus: { $ne: PropertyStatus.DELETE } } }],
		});
		expect(unwind).toEqual({ $unwind: '$property' });
		expect(root).toEqual({ $replaceRoot: { newRoot: '$property' } });
		expect(facet.$facet.list.slice(0, 2)).toEqual([{ $skip: 3 }, { $limit: 3 }]);
		expect(facet.$facet.metaCounter).toEqual([{ $count: 'total' }]);
		expect(facet.$facet.list[2].$lookup.pipeline).toContainEqual({
			$project: { memberPassword: 0, accessToken: 0, authorization: 0 },
		});
	});

	it('rejects invalid history pages and normalizes empty results', async () => {
		const memberId = new Types.ObjectId();
		await expect(service.getVisited(memberId, { page: 0, limit: 1 })).rejects.toThrow(BadRequestException);
		await expect(service.getFavorites(memberId, { page: 1, limit: 101 })).rejects.toThrow(BadRequestException);
		expect(views).not.toHaveBeenCalled();
		expect(likes).not.toHaveBeenCalled();
		expect(await service.getVisited(memberId, { page: 1, limit: 1 })).toEqual({
			list: [],
			metaCounter: [{ total: 0 }],
		});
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
