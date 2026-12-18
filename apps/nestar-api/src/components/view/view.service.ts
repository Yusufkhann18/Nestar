import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'node:crypto';
import { mongo, Types } from 'mongoose';
import type { ClientSession, Model } from 'mongoose';
import type { View } from '../../libs/dto/view/view';
import type { ViewInput } from '../../libs/dto/view/view.input';

@Injectable()
export class ViewService {
	constructor(@InjectModel('View') private readonly viewModel: Model<View>) {}

	public async recordView(input: ViewInput, session?: ClientSession): Promise<View | null> {
		const { memberId, viewGroup, viewRefId } = input;
		const identity = { memberId, viewGroup, viewRefId };
		const viewerId = memberId as unknown as Types.ObjectId | string;
		const referenceId = viewRefId as unknown as Types.ObjectId | string;
		const key = `${String(viewerId).toLowerCase()}:${viewGroup}:${String(referenceId).toLowerCase()}`;
		const _id = new Types.ObjectId(createHash('sha256').update(key).digest('hex').slice(0, 24));

		// Older views have generated IDs, so check the identity before upserting.
		if (
			await this.viewModel
				.exists(identity)
				.session(session ?? null)
				.exec()
		)
			return null;

		const now = new Date();
		try {
			const result = await this.viewModel
				.findOneAndUpdate(
					{ _id, ...identity },
					{ $setOnInsert: { ...identity, createdAt: now, updatedAt: now } },
					{ upsert: true, new: true, includeResultMetadata: true, session, timestamps: false },
				)
				.exec();
			return result.lastErrorObject?.upserted ? result.value : null;
		} catch (error) {
			// A duplicate aborts a transaction; the caller must retry with a fresh session.
			if (!session && error instanceof mongo.MongoServerError && error.code === 11000) {
				if (await this.viewModel.exists(identity).exec()) return null;
			}
			throw error;
		}
	}
}
