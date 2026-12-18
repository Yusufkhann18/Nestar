import { BadRequestException, Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'node:crypto';
import { Types, isObjectIdOrHexString, mongo } from 'mongoose';
import type { FilterQuery, Model } from 'mongoose';
import type { Member } from '../../libs/dto/member/member';
import type { Properties, Property } from '../../libs/dto/property/property';
import { availableOptions, availablePropertySorts } from '../../libs/dto/property/property-query.input';
import type {
	AgentPropertiesInquiry,
	AllPropertiesInquiry,
	PropertiesInquiry,
} from '../../libs/dto/property/property-query.input';
import type { View } from '../../libs/dto/view/view';
import { Direction, Message } from '../../libs/enums/common.enum';
import { MemberStatus } from '../../libs/enums/member.enum';
import { PropertyStatus } from '../../libs/enums/property.enum';
import { ViewGroup } from '../../libs/enums/view.enum';

@Injectable()
export class PropertyQueryService {
	constructor(
		@InjectModel('Property') private readonly propertyModel: Model<Property>,
		@InjectModel('Member') private readonly memberModel: Model<Member>,
		@InjectModel('View') private readonly viewModel: Model<View>,
	) {}

	public async getProperty(propertyId: Types.ObjectId, viewerId?: Types.ObjectId): Promise<Property> {
		const match = { _id: propertyId, propertyStatus: PropertyStatus.ACTIVE };
		const property = viewerId
			? await this.getPropertyWithView(match, viewerId)
			: this.requireProperty(await this.propertyModel.findOne(match).lean<Property>().exec());

		const owner = await this.memberModel
			.findOne({ _id: property.memberId, memberStatus: { $in: [MemberStatus.ACTIVE, MemberStatus.BLOCK] } })
			.select({ memberPassword: 0, accessToken: 0, authorization: 0 })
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
		return this.listProperties(match, input);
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

	private async listProperties(
		match: FilterQuery<Property>,
		input: PropertiesInquiry | AgentPropertiesInquiry | AllPropertiesInquiry,
	): Promise<Properties> {
		const { page, limit } = input;
		if (!Number.isInteger(page) || page < 1 || page > 10_000 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
			throw new BadRequestException('Invalid property pagination.');
		}
		const sort = input.sort ?? 'createdAt';
		const direction = input.direction ?? Direction.DESC;
		if (!availablePropertySorts.includes(sort) || (direction !== Direction.ASC && direction !== Direction.DESC)) {
			throw new BadRequestException('Invalid property sort.');
		}
		const [result] = await this.propertyModel
			.aggregate<Properties>([
				{ $match: match },
				{ $sort: { [sort]: direction, _id: direction } },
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
										pipeline: [{ $project: { memberPassword: 0, accessToken: 0, authorization: 0 } }],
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

	private async getPropertyWithView(
		match: { _id: Types.ObjectId; propertyStatus: PropertyStatus },
		viewerId: Types.ObjectId,
	): Promise<Property> {
		const identity = { memberId: viewerId, viewGroup: ViewGroup.PROPERTY, viewRefId: match._id };
		// Use MongoDB's existing _id index for concurrent inserts, even when autoIndex is disabled.
		const key = `${viewerId.toHexString()}:${ViewGroup.PROPERTY}:${match._id.toHexString()}`;
		const viewId = new Types.ObjectId(createHash('sha256').update(key).digest('hex').slice(0, 24));
		const readAndRecord = () =>
			this.propertyModel.db.transaction(async (session) => {
				const property = this.requireProperty(
					await this.propertyModel.findOne(match).session(session).lean<Property>().exec(),
				);
				// Older views have generated IDs, so check their logical identity before upserting.
				if (await this.viewModel.exists(identity).session(session).exec()) return property;

				const now = new Date();
				const view = await this.viewModel
					.updateOne(
						{ _id: viewId },
						{ $setOnInsert: { ...identity, createdAt: now, updatedAt: now } },
						{ upsert: true, session, timestamps: false },
					)
					.exec();
				if (view.upsertedCount !== 1) {
					if (!(await this.viewModel.exists(identity).session(session).exec())) {
						throw new InternalServerErrorException('Could not record property view.');
					}
					return property;
				}
				return this.requireProperty(
					await this.propertyModel
						.findOneAndUpdate(match, { $inc: { propertyViews: 1 } }, { new: true, session })
						.lean<Property>()
						.exec(),
				);
			});
		try {
			return await readAndRecord();
		} catch (error) {
			if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) throw error;
			// A concurrent transaction may have inserted the same view first.
			return readAndRecord();
		}
	}

	private requireProperty(property: Property | null): Property {
		if (!property) throw new NotFoundException(Message.NO_DATA_FOUND);
		return property;
	}
}
