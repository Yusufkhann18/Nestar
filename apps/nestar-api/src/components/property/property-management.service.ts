import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	HttpException,
	Injectable,
	InternalServerErrorException,
	NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Error as MongooseError, isObjectIdOrHexString, mongo, Types } from 'mongoose';
import type { FilterQuery, Model } from 'mongoose';
import type { Member } from '../../libs/dto/member/member';
import type { Property } from '../../libs/dto/property/property';
import type { PropertyUpdate } from '../../libs/dto/property/property.update';
import { Message } from '../../libs/enums/common.enum';
import { MemberStatus, MemberType } from '../../libs/enums/member.enum';
import { PropertyStatus } from '../../libs/enums/property.enum';

@Injectable()
export class PropertyManagementService {
	constructor(
		@InjectModel('Property') private readonly propertyModel: Model<Property>,
		@InjectModel('Member') private readonly memberModel: Model<Member>,
	) {}

	public updateProperty(ownerId: Types.ObjectId, input: PropertyUpdate): Promise<Property> {
		return this.updateActiveProperty(input, ownerId);
	}

	public updatePropertyByAdmin(input: PropertyUpdate): Promise<Property> {
		return this.updateActiveProperty(input);
	}

	public async removePropertyByAdmin(propertyId: string): Promise<Property> {
		const _id = this.parsePropertyId(propertyId);
		try {
			const property = await this.propertyModel.findOneAndDelete({ _id, propertyStatus: PropertyStatus.DELETE }).exec();
			if (!property) throw new NotFoundException(Message.REMOVE_FAILED);
			return property.toObject();
		} catch (error) {
			if (error instanceof HttpException) throw error;
			throw new InternalServerErrorException(Message.REMOVE_FAILED);
		}
	}

	private async updateActiveProperty(input: PropertyUpdate, ownerId?: Types.ObjectId): Promise<Property> {
		const _id = this.parsePropertyId(input._id);
		const status = input.propertyStatus;
		if (status != null && ![PropertyStatus.ACTIVE, PropertyStatus.SOLD, PropertyStatus.DELETE].includes(status)) {
			throw new BadRequestException(Message.NOT_ALLOWED_REQUEST);
		}

		const fields = [
			'propertyType',
			'propertyStatus',
			'propertyLocation',
			'propertyAddress',
			'propertyTitle',
			'propertyPrice',
			'propertySquare',
			'propertyBeds',
			'propertyRooms',
			'propertyImages',
			'propertyDesc',
			'propertyBarter',
			'propertyRent',
			'constructedAt',
		] as const;
		const changes: Record<string, PropertyUpdate[keyof PropertyUpdate] | null> = Object.fromEntries(
			fields.filter((field) => input[field] != null).map((field) => [field, input[field]]),
		);
		if (input.propertyDesc === null) changes.propertyDesc = null;
		if (input.constructedAt === null) changes.constructedAt = null;
		if (status === PropertyStatus.SOLD) changes.soldAt = new Date();
		if (status === PropertyStatus.DELETE) changes.deletedAt = new Date();

		const filter: FilterQuery<Property> = { _id, propertyStatus: PropertyStatus.ACTIVE };
		if (ownerId) filter.memberId = ownerId;

		try {
			return await this.propertyModel.db.transaction(async (session) => {
				if (ownerId) {
					const owner = await this.memberModel
						.exists({ _id: ownerId, memberType: MemberType.AGENT, memberStatus: MemberStatus.ACTIVE })
						.session(session)
						.exec();
					if (!owner) throw new ForbiddenException('Only active agents can update properties.');
				}

				const property = await this.propertyModel
					.findOneAndUpdate(filter, { $set: changes }, { new: true, runValidators: true, session })
					.exec();
				if (!property) throw new NotFoundException(Message.UPDATE_FAILED);

				if (
					(status === PropertyStatus.SOLD || status === PropertyStatus.DELETE) &&
					isObjectIdOrHexString(property.memberId)
				) {
					await this.memberModel
						.updateOne(
							{ _id: property.memberId, memberProperties: { $gt: 0 } },
							{ $inc: { memberProperties: -1 } },
							{ session },
						)
						.exec();
				}
				return property.toObject();
			});
		} catch (error) {
			if (error instanceof HttpException) throw error;
			if (error instanceof mongo.MongoServerError && error.code === 11000) {
				throw new ConflictException('This property already exists.');
			}
			if (error instanceof MongooseError.ValidationError) throw new BadRequestException(Message.UPDATE_FAILED);
			throw new InternalServerErrorException(Message.UPDATE_FAILED);
		}
	}

	private parsePropertyId(id: string): Types.ObjectId {
		if (!isObjectIdOrHexString(id)) throw new BadRequestException(Message.BAD_REQUEST);
		return new Types.ObjectId(id);
	}
}
