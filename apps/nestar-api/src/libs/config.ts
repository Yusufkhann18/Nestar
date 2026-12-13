import { Types } from 'mongoose';

export const availableMemberSorts = ['createdAt', 'updatedAt', 'memberLikes', 'memberViews'] as const;
export const availableAgentSorts = [...availableMemberSorts, 'memberRank'] as const;

export function shapeIntoMongoObjectId(value: string | Types.ObjectId): Types.ObjectId {
	return typeof value === 'string' ? new Types.ObjectId(value) : value;
}
