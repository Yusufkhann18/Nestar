import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	InternalServerErrorException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Error as MongooseError, mongo } from 'mongoose';
import type { Model, Types } from 'mongoose';
import type { Member } from '../../libs/dto/member/member';
import type { Property } from '../../libs/dto/property/property';
import type { PropertyInput } from '../../libs/dto/property/property.input';
import { Message } from '../../libs/enums/common.enum';
import { MemberStatus, MemberType } from '../../libs/enums/member.enum';

@Injectable()
export class PropertyService {
	constructor(
		@InjectModel('Property') private readonly propertyModel: Model<Property>,
		@InjectModel('Member') private readonly memberModel: Model<Member>,
	) {}

	public async createProperty(ownerId: Types.ObjectId, input: PropertyInput): Promise<Property> {
		try {
			return await this.propertyModel.db.transaction(async (session) => {
				const owner = await this.memberModel
					.updateOne(
						{ _id: ownerId, memberType: MemberType.AGENT, memberStatus: MemberStatus.ACTIVE },
						{ $inc: { memberProperties: 1 } },
						{ session },
					)
					.exec();
				if (owner.matchedCount !== 1) throw new ForbiddenException('Only active agents can create properties.');

				const property = new this.propertyModel({
					propertyType: input.propertyType,
					propertyLocation: input.propertyLocation,
					propertyAddress: input.propertyAddress,
					propertyTitle: input.propertyTitle,
					propertyPrice: input.propertyPrice,
					propertySquare: input.propertySquare,
					propertyBeds: input.propertyBeds,
					propertyRooms: input.propertyRooms,
					propertyImages: input.propertyImages,
					propertyDesc: input.propertyDesc ?? undefined,
					propertyBarter: input.propertyBarter ?? undefined,
					propertyRent: input.propertyRent ?? undefined,
					constructedAt: input.constructedAt ?? undefined,
					memberId: ownerId,
				});
				await property.save({ session });
				return property.toObject();
			});
		} catch (error) {
			if (error instanceof ForbiddenException) throw error;
			if (error instanceof mongo.MongoServerError && error.code === 11000) {
				throw new ConflictException('This property already exists.');
			}
			if (error instanceof MongooseError.ValidationError) {
				throw new BadRequestException(Message.CREATE_FAILED);
			}
			throw new InternalServerErrorException(Message.CREATE_FAILED);
		}
	}
}
