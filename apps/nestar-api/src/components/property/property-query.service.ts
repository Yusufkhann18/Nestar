import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, isObjectIdOrHexString } from 'mongoose';
import type { FilterQuery, Model, PipelineStage } from 'mongoose';
import type { Like } from '../../libs/dto/like/like';
import type { View } from '../../libs/dto/view/view';
import { LikeGroup } from '../../libs/enums/like.enum';
import { ViewGroup } from '../../libs/enums/view.enum';
import type { Member } from '../../libs/dto/member/member';
import type { Properties, Property } from '../../libs/dto/property/property';
import { availableOptions, availablePropertySorts } from '../../libs/dto/property/property-query.input';
import type {
	AgentPropertiesInquiry,
	AllPropertiesInquiry,
	OrdinaryInquiry,
	PropertiesInquiry,
} from '../../libs/dto/property/property-query.input';
import { Direction, Message } from '../../libs/enums/common.enum';
import { MemberStatus } from '../../libs/enums/member.enum';
import { PropertyStatus } from '../../libs/enums/property.enum';
import { PropertyViewService } from './property-view.service';

const ownerProjection = { memberPassword: 0, accessToken: 0, authorization: 0 } as const;
const publicOwnerFilter = { memberStatus: { $in: [MemberStatus.ACTIVE, MemberStatus.BLOCK] } };

@Injectable()
export class PropertyQueryService {
	constructor(
		@InjectModel('Property') private readonly propertyModel: Model<Property>,
		@InjectModel('Member') private readonly memberModel: Model<Member>,
		@InjectModel('Like') private readonly likeModel: Model<Like>,
		@InjectModel('View') private readonly viewModel: Model<View>,
		private readonly propertyViewService: PropertyViewService,
	) {}

	public async getProperty(propertyId: Types.ObjectId, viewerId?: Types.ObjectId): Promise<Property> {
		const property = viewerId
			? await this.propertyViewService.readActiveProperty(propertyId, viewerId)
			: await this.propertyModel
					.findOne({ _id: propertyId, propertyStatus: PropertyStatus.ACTIVE })
					.lean<Property>()
					.exec();
		if (!property) throw new NotFoundException(Message.NO_DATA_FOUND);

		const owner = await this.memberModel
			.findOne({ _id: property.memberId, ...publicOwnerFilter })
			.select(ownerProjection)
			.lean<Member>()
			.exec();
		property.memberData = owner ?? undefined;
		return property;
	}

	public getProperties(input: PropertiesInquiry): Promise<Properties> {
		const match: FilterQuery<Property> = { propertyStatus: PropertyStatus.ACTIVE };
		const {
			memberId,
			locationList,
			typeList,
			roomsList,
			bedsList,
			pricesRange,
			periodsRange,
			squaresRange,
			text,
			options,
		} = input.search;

		if (memberId) {
			if (!isObjectIdOrHexString(memberId)) throw new BadRequestException('Invalid member ID.');
			match.memberId = new Types.ObjectId(memberId);
		}
		if (locationList?.length) match.propertyLocation = { $in: locationList };
		if (typeList?.length) match.propertyType = { $in: typeList };
		if (roomsList?.length) match.propertyRooms = { $in: roomsList };
		if (bedsList?.length) match.propertyBeds = { $in: bedsList };
		if (pricesRange) {
			if (pricesRange.start > pricesRange.end) throw new BadRequestException('Invalid price range.');
			match.propertyPrice = { $gte: pricesRange.start, $lte: pricesRange.end };
		}
		if (squaresRange) {
			if (squaresRange.start > squaresRange.end) throw new BadRequestException('Invalid square range.');
			match.propertySquare = { $gte: squaresRange.start, $lte: squaresRange.end };
		}
		if (periodsRange) {
			if (periodsRange.start > periodsRange.end) throw new BadRequestException('Invalid period range.');
			match.createdAt = { $gte: periodsRange.start, $lte: periodsRange.end };
		}
		const title = text?.trim();
		if (title) match.propertyTitle = { $regex: title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
		if (options?.length) {
			if (options.some((option) => !availableOptions.includes(option))) {
				throw new BadRequestException('Invalid property option.');
			}
			match.$or = options.map((option) => ({ [option]: true }));
		}
		return this.listProperties(match, input, true);
	}

	public getFavorites(memberId: Types.ObjectId, input: OrdinaryInquiry): Promise<Properties> {
		return this.history(memberId, input, 'likes');
	}

	public getVisited(memberId: Types.ObjectId, input: OrdinaryInquiry): Promise<Properties> {
		return this.history(memberId, input, 'views');
	}

	private history(memberId: Types.ObjectId, input: OrdinaryInquiry, source: 'likes' | 'views'): Promise<Properties> {
		const favorite = source === 'likes';
		const group = favorite ? { likeGroup: LikeGroup.PROPERTY } : { viewGroup: ViewGroup.PROPERTY };
		return this.paginate(
			favorite ? this.likeModel : this.viewModel,
			input,
			[
				{ $match: { memberId, ...group } },
				{ $sort: { updatedAt: -1, _id: -1 } },
				{
					$lookup: {
						from: 'properties',
						localField: favorite ? 'likeRefId' : 'viewRefId',
						foreignField: '_id',
						pipeline: [{ $match: { propertyStatus: { $ne: PropertyStatus.DELETE } } }],
						as: 'property',
					},
				},
				// Remove stale references before both pagination and the total count.
				{ $unwind: '$property' },
				{ $replaceRoot: { newRoot: '$property' } },
			],
			true,
		);
	}

	public getAgentProperties(memberId: Types.ObjectId, input: AgentPropertiesInquiry): Promise<Properties> {
		const { propertyStatus } = input.search;
		if (propertyStatus === PropertyStatus.DELETE) throw new BadRequestException(Message.NOT_ALLOWED_REQUEST);
		return this.listProperties(
			{
				memberId,
				propertyStatus: propertyStatus ?? { $ne: PropertyStatus.DELETE },
			},
			input,
		);
	}

	public getAllPropertiesByAdmin(input: AllPropertiesInquiry): Promise<Properties> {
		const { propertyStatus, propertyLocationList } = input.search;
		const match: FilterQuery<Property> = {};
		if (propertyStatus) match.propertyStatus = propertyStatus;
		if (propertyLocationList?.length) match.propertyLocation = { $in: propertyLocationList };
		return this.listProperties(match, input);
	}

	private listProperties(
		match: FilterQuery<Property>,
		input: PropertiesInquiry | AgentPropertiesInquiry | AllPropertiesInquiry,
		publicOwnersOnly = false,
	): Promise<Properties> {
		const sort = input.sort ?? 'createdAt';
		const direction = input.direction ?? Direction.DESC;
		if (!availablePropertySorts.includes(sort) || (direction !== Direction.ASC && direction !== Direction.DESC)) {
			throw new BadRequestException('Invalid property sort.');
		}
		return this.paginate(
			this.propertyModel,
			input,
			[{ $match: match }, { $sort: { [sort]: direction, _id: direction } }],
			publicOwnersOnly,
		);
	}

	private async paginate(
		model: Model<Property> | Model<Like> | Model<View>,
		{ page, limit }: OrdinaryInquiry,
		stages: PipelineStage[],
		publicOwnersOnly: boolean,
	): Promise<Properties> {
		if (!Number.isInteger(page) || page < 1 || page > 10_000 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
			throw new BadRequestException('Invalid property pagination.');
		}
		const ownerPipeline = publicOwnersOnly
			? [{ $match: publicOwnerFilter }, { $project: ownerProjection }]
			: [{ $project: ownerProjection }];
		const [result] = await model
			.aggregate<Properties>([
				...stages,
				{
					$facet: {
						list: [
							{ $skip: (page - 1) * limit },
							{ $limit: limit },
							{
								$lookup: {
									from: 'members',
									localField: 'memberId',
									foreignField: '_id',
									pipeline: ownerPipeline,
									as: 'memberData',
								},
							},
							{ $unwind: { path: '$memberData', preserveNullAndEmptyArrays: true } },
						],
						metaCounter: [{ $count: 'total' }],
					},
				},
			])
			.exec();
		return {
			list: result?.list ?? [],
			metaCounter: result?.metaCounter?.length ? result.metaCounter : [{ total: 0 }],
		};
	}
}
