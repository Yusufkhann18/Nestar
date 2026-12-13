import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { ClientSession, Model } from 'mongoose';
import type { View } from '../../libs/dto/view/view';
import type { ViewInput } from '../../libs/dto/view/view.input';

@Injectable()
export class ViewService {
	constructor(@InjectModel('View') private readonly viewModel: Model<View>) {}

	public async recordView({ memberId, viewGroup, viewRefId }: ViewInput, session?: ClientSession): Promise<boolean> {
		const identity = { memberId, viewGroup, viewRefId };
		// Earlier views can have a generated ObjectId, so check their logical identity first.
		if (
			await this.viewModel
				.exists(identity)
				.session(session ?? null)
				.exec()
		) {
			return false;
		}

		// Use MongoDB's existing _id index so concurrent inserts share a single identity.
		const key = `${memberId.toHexString()}:${viewGroup}:${viewRefId.toHexString()}`;
		const id = new Types.ObjectId(createHash('sha256').update(key).digest('hex').slice(0, 24));
		const now = new Date();
		const result = await this.viewModel
			.updateOne(
				{ _id: id },
				{ $setOnInsert: { ...identity, createdAt: now, updatedAt: now } },
				{ upsert: true, timestamps: false, session },
			)
			.exec();

		if (result.upsertedCount === 1) {
			return true;
		}

		if (
			!(await this.viewModel
				.exists(identity)
				.session(session ?? null)
				.exec())
		) {
			throw new Error('The view ID is already assigned to a different view.');
		}
		return false;
	}
}
