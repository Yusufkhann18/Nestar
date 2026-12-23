import { Injectable } from '@nestjs/common';
import { isObjectIdOrHexString, Types } from 'mongoose';
import type { MeFollowed } from '../../libs/dto/follow/follow-state';
import type { MeLiked } from '../../libs/dto/like/like';
import { LikeGroup } from '../../libs/enums/like.enum';
import { FollowService } from '../follow/follow.service';
import { LikeService } from '../like/like.service';

export interface SocialRequest {
	activeMember?: { _id: unknown };
	authMember?: { _id: unknown };
}

interface PendingBatch<Row> {
	ids: Map<string, Types.ObjectId>;
	result: Promise<Map<string, Row[]>>;
}

// Batch sibling GraphQL fields, but do not cache a result across mutations.
class ViewerBatch<Row> {
	private readonly requests = new WeakMap<SocialRequest, Map<string, PendingBatch<Row>>>();

	get(
		request: SocialRequest,
		key: string,
		id: Types.ObjectId,
		load: (ids: Types.ObjectId[]) => Promise<Row[]>,
		rowId: (row: Row) => Types.ObjectId,
	): Promise<Row[]> {
		const batches = this.requests.get(request) ?? new Map<string, PendingBatch<Row>>();
		this.requests.set(request, batches);
		let batch = batches.get(key);
		if (!batch) {
			const ids = new Map<string, Types.ObjectId>();
			const result = Promise.resolve().then(async () => {
				batches.delete(key);
				const rows = await load(Array.from(ids.values()));
				const byId = new Map<string, Row[]>();
				for (const row of rows) {
					const target = rowId(row).toHexString();
					const matches = byId.get(target) ?? [];
					matches.push(row);
					byId.set(target, matches);
				}
				return byId;
			});
			batch = { ids, result };
			batches.set(key, batch);
		}
		const target = id.toHexString();
		batch.ids.set(target, id);
		return batch.result.then((rows) => rows.get(target) ?? []);
	}
}

@Injectable()
export class SocialStateService {
	private readonly likes = new ViewerBatch<MeLiked>();
	private readonly follows = new ViewerBatch<MeFollowed>();

	constructor(
		private readonly likeService: LikeService,
		private readonly followService: FollowService,
	) {}

	public likesFor(request: SocialRequest | undefined, group: LikeGroup, targetId: unknown): Promise<MeLiked[]> {
		const viewerId = this.objectId(request?.activeMember?._id ?? request?.authMember?._id);
		const target = this.objectId(targetId);
		if (!request || !viewerId || !target) return Promise.resolve([]);
		return this.likes.get(
			request,
			`${viewerId.toHexString()}:${group}`,
			target,
			(ids) => this.likeService.findViewerLikes(viewerId, group, ids),
			(row) => row.likeRefId,
		);
	}

	public followsFor(request: SocialRequest | undefined, targetId: unknown): Promise<MeFollowed[]> {
		const viewerId = this.objectId(request?.activeMember?._id ?? request?.authMember?._id);
		const target = this.objectId(targetId);
		if (!request || !viewerId || !target) return Promise.resolve([]);
		return this.follows.get(
			request,
			viewerId.toHexString(),
			target,
			(ids) => this.followService.findViewerFollows(viewerId, ids),
			(row) => row.followingId,
		);
	}

	private objectId(value: unknown): Types.ObjectId | undefined {
		if (!isObjectIdOrHexString(value)) return undefined;
		return new Types.ObjectId(value as string | Types.ObjectId);
	}
}
