import { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import type { MeFollowed } from '../../libs/dto/follow/follow-state';
import type { MeLiked } from '../../libs/dto/like/like';
import { LikeGroup } from '../../libs/enums/like.enum';
import type { FollowService } from '../follow/follow.service';
import type { LikeService } from '../like/like.service';
import { SocialStateService } from './social-state.service';

function fixture() {
	const findViewerLikes = vi.fn<() => Promise<MeLiked[]>>().mockResolvedValue([]);
	const findViewerFollows = vi.fn<() => Promise<MeFollowed[]>>().mockResolvedValue([]);
	const service = new SocialStateService(
		{ findViewerLikes } as unknown as LikeService,
		{ findViewerFollows } as unknown as FollowService,
	);
	return { service, findViewerLikes, findViewerFollows };
}

describe('SocialStateService', () => {
	it('returns empty social state for guests and malformed target IDs without querying', async () => {
		const { service, findViewerLikes, findViewerFollows } = fixture();
		const memberId = new Types.ObjectId();
		expect(await service.likesFor(undefined, LikeGroup.MEMBER, memberId)).toEqual([]);
		expect(await service.followsFor({}, memberId)).toEqual([]);
		expect(await service.likesFor({ activeMember: { _id: memberId } }, LikeGroup.ARTICLE, 'invalid')).toEqual([]);
		expect(findViewerLikes).not.toHaveBeenCalled();
		expect(findViewerFollows).not.toHaveBeenCalled();
	});

	it('batches sibling likes, groups them by target, and loads again after a mutation', async () => {
		const { service, findViewerLikes } = fixture();
		const viewerId = new Types.ObjectId();
		const first = new Types.ObjectId();
		const second = new Types.ObjectId();
		const request = { activeMember: { _id: viewerId } };
		const liked = { memberId: viewerId, likeRefId: first, myFavorite: true };
		findViewerLikes.mockResolvedValueOnce([liked]);

		const result = await Promise.all([
			service.likesFor(request, LikeGroup.PROPERTY, first),
			service.likesFor(request, LikeGroup.PROPERTY, second.toHexString()),
			service.likesFor(request, LikeGroup.PROPERTY, first),
		]);
		expect(result).toEqual([[liked], [], [liked]]);
		expect(findViewerLikes).toHaveBeenCalledExactlyOnceWith(viewerId, LikeGroup.PROPERTY, [first, second]);
		expect(await service.likesFor(request, LikeGroup.PROPERTY, first)).toEqual([]);
		expect(findViewerLikes).toHaveBeenCalledTimes(2);
	});

	it('keeps distinct like groups and different authenticated requests separate', async () => {
		const { service, findViewerLikes } = fixture();
		const firstViewer = new Types.ObjectId();
		const secondViewer = new Types.ObjectId();
		const target = new Types.ObjectId();
		const request = { activeMember: { _id: firstViewer } };
		await Promise.all([
			service.likesFor(request, LikeGroup.MEMBER, target),
			service.likesFor(request, LikeGroup.ARTICLE, target),
			service.likesFor({ authMember: { _id: secondViewer.toHexString() } }, LikeGroup.MEMBER, target),
		]);
		expect(findViewerLikes).toHaveBeenCalledTimes(3);
		expect(findViewerLikes).toHaveBeenCalledWith(firstViewer, LikeGroup.MEMBER, [target]);
		expect(findViewerLikes).toHaveBeenCalledWith(firstViewer, LikeGroup.ARTICLE, [target]);
		expect(findViewerLikes).toHaveBeenCalledWith(secondViewer, LikeGroup.MEMBER, [target]);
	});

	it('returns only subscriptions directed from the current viewer to the requested target', async () => {
		const { service, findViewerFollows } = fixture();
		const viewerId = new Types.ObjectId();
		const first = new Types.ObjectId();
		const second = new Types.ObjectId();
		const request = { authMember: { _id: viewerId } };
		const followed = { followerId: viewerId, followingId: second, myFollowing: true };
		findViewerFollows.mockResolvedValueOnce([followed]);
		expect(await Promise.all([service.followsFor(request, first), service.followsFor(request, second)])).toEqual([
			[],
			[followed],
		]);
		expect(findViewerFollows).toHaveBeenCalledExactlyOnceWith(viewerId, [first, second]);
	});
});
