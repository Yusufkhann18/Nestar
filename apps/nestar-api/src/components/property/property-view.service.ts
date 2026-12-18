import { Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'node:crypto';
import { Types, mongo } from 'mongoose';
import type { Model } from 'mongoose';
import type { Property } from '../../libs/dto/property/property';
import type { View } from '../../libs/dto/view/view';
import { Message } from '../../libs/enums/common.enum';
import { PropertyStatus } from '../../libs/enums/property.enum';
import { ViewGroup } from '../../libs/enums/view.enum';

@Injectable()
export class PropertyViewService {
	constructor(
		@InjectModel('Property') private readonly propertyModel: Model<Property>,
		@InjectModel('View') private readonly viewModel: Model<View>,
	) {}

	public async readActiveProperty(propertyId: Types.ObjectId, viewerId: Types.ObjectId): Promise<Property> {
		const match = { _id: propertyId, propertyStatus: PropertyStatus.ACTIVE };
		const identity = { memberId: viewerId, viewGroup: ViewGroup.PROPERTY, viewRefId: propertyId };
		// Keep the existing deterministic ID so repeated views remain unique across releases.
		const key = `${viewerId.toHexString()}:${ViewGroup.PROPERTY}:${propertyId.toHexString()}`;
		const viewId = new Types.ObjectId(createHash('sha256').update(key).digest('hex').slice(0, 24));
		const readAndRecord = () =>
			this.propertyModel.db.transaction(async (session) => {
				const property = this.requireProperty(
					await this.propertyModel.findOne(match).session(session).lean<Property>().exec(),
				);
				// Legacy records may have generated IDs. Match the logical identity first.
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
