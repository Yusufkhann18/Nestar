import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron } from '@nestjs/schedule';
import type { Model } from 'mongoose';
import type { Member } from '../../nestar-api/src/libs/dto/member/member';
import type { Property } from '../../nestar-api/src/libs/dto/property/property';
import { MemberStatus, MemberType } from '../../nestar-api/src/libs/enums/member.enum';
import { PropertyStatus } from '../../nestar-api/src/libs/enums/property.enum';

function points(field: keyof Member | keyof Property, weight: number) {
	return { $multiply: [{ $ifNull: [`$${field}`, 0] }, weight] };
}

@Injectable()
export class NestarBatchService {
	private readonly logger = new Logger(NestarBatchService.name);
	private running = false;

	constructor(
		@InjectModel('Property') private readonly properties: Model<Property>,
		@InjectModel('Member') private readonly members: Model<Member>,
	) {}

	getHello(): string {
		return 'Hello World!';
	}

	@Cron('0 0 1 * * *', { name: 'daily-rankings', timeZone: 'Asia/Seoul' })
	async refreshRanks(): Promise<void> {
		if (this.running) return;
		this.running = true;
		try {
			// Finish both jobs before releasing the lock, even if one fails.
			const results = await Promise.allSettled([this.batchTopProperties(), this.batchTopAgents()]);
			const failures = [];
			for (const [index, result] of results.entries()) {
				const name = index === 0 ? 'properties' : 'agents';
				if (result.status === 'rejected') failures.push(name);
				else this.logger.log(`Updated ${result.value} ${name}`);
			}
			if (failures.length) throw new Error(`Rank update failed for ${failures.join(', ')}`);
		} finally {
			this.running = false;
		}
	}

	async batchTopProperties(): Promise<number> {
		const propertyRank = { $add: [points('propertyLikes', 2), points('propertyViews', 1)] };
		const result = await this.properties
			.updateMany({ propertyStatus: PropertyStatus.ACTIVE }, [{ $set: { propertyRank } }], { timestamps: false })
			.exec();
		return result.modifiedCount;
	}

	async batchTopAgents(): Promise<number> {
		const memberRank = {
			$add: [
				points('memberProperties', 5),
				points('memberArticles', 3),
				points('memberLikes', 2),
				points('memberViews', 1),
			],
		};
		const result = await this.members
			.updateMany({ memberStatus: MemberStatus.ACTIVE, memberType: MemberType.AGENT }, [{ $set: { memberRank } }], {
				timestamps: false,
			})
			.exec();
		return result.modifiedCount;
	}
}
