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
import type { ClientSession, FilterQuery, Model } from 'mongoose';
import type { Member } from '../../libs/dto/member/member';
import type { Property } from '../../libs/dto/property/property';
import type { PropertyInput } from '../../libs/dto/property/property.input';
import type { PropertyUpdate } from '../../libs/dto/property/property.update';
import { Message } from '../../libs/enums/common.enum';
import { MemberStatus, MemberType } from '../../libs/enums/member.enum';
import { PropertyStatus } from '../../libs/enums/property.enum';

const editableFields = [
	'propertyType',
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

@Injectable()
export class PropertyService {
	constructor(
		@InjectModel('Property') private readonly propertyModel: Model<Property>,
		@InjectModel('Member') private readonly memberModel: Model<Member>,
	) {}

	public createProperty(ownerId: Types.ObjectId, input: PropertyInput): Promise<Property> {
		return this.runMutation(ownerId, MemberType.AGENT, Message.CREATE_FAILED, async (session) => {
			const owner = await this.memberModel
				.updateOne(
					{ _id: ownerId, memberType: MemberType.AGENT, memberStatus: MemberStatus.ACTIVE },
					{ $inc: { memberProperties: 1 } },
					{ session },
				)
				.exec();
			if (owner.matchedCount !== 1) throw new ForbiddenException(Message.ONLY_SPECIFIC_ROLES_ALLOWED);

			const property = new this.propertyModel({ ...this.selectAttributes(input), memberId: ownerId });
			await property.save({ session });
			return property.toObject();
		});
	}

	public updateProperty(ownerId: Types.ObjectId, input: PropertyUpdate): Promise<Property> {
		return this.updateActiveProperty(ownerId, MemberType.AGENT, input);
	}

	public updatePropertyByAdmin(adminId: Types.ObjectId, input: PropertyUpdate): Promise<Property> {
		return this.updateActiveProperty(adminId, MemberType.ADMIN, input);
	}

	public async removePropertyByAdmin(adminId: Types.ObjectId, propertyId: string): Promise<Property> {
		const _id = this.parsePropertyId(propertyId);
		return this.runMutation(adminId, MemberType.ADMIN, Message.REMOVE_FAILED, async (session) => {
			const property = await this.propertyModel
				.findOneAndDelete({ _id, propertyStatus: PropertyStatus.DELETE }, { session })
				.exec();
			if (!property) throw new NotFoundException(Message.REMOVE_FAILED);
			return property.toObject();
		});
	}

	private async updateActiveProperty(
		actorId: Types.ObjectId,
		role: MemberType,
		input: PropertyUpdate,
	): Promise<Property> {
		const status = input.propertyStatus;
		if (status != null && ![PropertyStatus.ACTIVE, PropertyStatus.SOLD, PropertyStatus.DELETE].includes(status)) {
			throw new BadRequestException(Message.NOT_ALLOWED_REQUEST);
		}

		const filter: FilterQuery<Property> = {
			_id: this.parsePropertyId(input._id),
			propertyStatus: PropertyStatus.ACTIVE,
		};
		if (role === MemberType.AGENT) filter.memberId = actorId;

		const changes = this.selectAttributes(input);
		if (input.propertyDesc === null) changes.propertyDesc = null;
		if (input.constructedAt === null) changes.constructedAt = null;
		if (status != null) changes.propertyStatus = status;
		if (status === PropertyStatus.SOLD) changes.soldAt = new Date();
		if (status === PropertyStatus.DELETE) changes.deletedAt = new Date();

		return this.runMutation(actorId, role, Message.UPDATE_FAILED, async (session) => {
			const property = Object.keys(changes).length
				? await this.propertyModel
						.findOneAndUpdate(filter, { $set: changes }, { new: true, runValidators: true, session })
						.exec()
				: await this.propertyModel.findOne(filter).session(session).exec();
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
	}

	private selectAttributes(
		input: PropertyInput | PropertyUpdate,
	): Record<string, PropertyInput[keyof PropertyInput] | null> {
		return Object.fromEntries(
			editableFields.filter((field) => input[field] != null).map((field) => [field, input[field]]),
		);
	}

	private async runMutation(
		actorId: Types.ObjectId,
		role: MemberType,
		failureMessage: Message,
		operation: (session: ClientSession) => Promise<Property>,
	): Promise<Property> {
		try {
			return await this.propertyModel.db.transaction(async (session) => {
				await this.requireActiveRole(actorId, role, session);
				return operation(session);
			});
		} catch (error) {
			if (error instanceof HttpException) throw error;
			if (error instanceof mongo.MongoServerError && error.code === 11000) {
				throw new ConflictException('This property already exists.');
			}
			if (error instanceof MongooseError.ValidationError) {
				throw new BadRequestException(failureMessage);
			}
			throw new InternalServerErrorException(failureMessage);
		}
	}

	private async requireActiveRole(actorId: Types.ObjectId, role: MemberType, session: ClientSession): Promise<void> {
		if (!isObjectIdOrHexString(actorId)) throw new ForbiddenException(Message.ONLY_SPECIFIC_ROLES_ALLOWED);
		const member = await this.memberModel
			.exists({ _id: actorId, memberType: role, memberStatus: MemberStatus.ACTIVE })
			.session(session)
			.exec();
		if (!member) throw new ForbiddenException(Message.ONLY_SPECIFIC_ROLES_ALLOWED);
	}

	private parsePropertyId(id: string): Types.ObjectId {
		if (!isObjectIdOrHexString(id)) throw new BadRequestException(Message.BAD_REQUEST);
		return new Types.ObjectId(id);
	}
}
