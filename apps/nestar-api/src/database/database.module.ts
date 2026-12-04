import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule, MongooseModuleOptions } from '@nestjs/mongoose';

import BoardArticleSchema from '../schemas/BoardArticle.model';
import CommentSchema from '../schemas/Comment.model';
import FollowSchema from '../schemas/Follow.model';
import LikeSchema from '../schemas/Like.model';
import MemberSchema from '../schemas/Member.model';
import NoticeSchema from '../schemas/Notice.model';
import NotificationSchema from '../schemas/Notification.model';
import PropertySchema from '../schemas/Property.model';
import ViewSchema from '../schemas/View.model';

@Module({
	imports: [
		MongooseModule.forRootAsync({
			imports: [ConfigModule],
			inject: [ConfigService],
			useFactory: (config: ConfigService): MongooseModuleOptions => {
				const legacyVariable =
					config.get<string>('NODE_ENV') === 'production' ? 'MONGO_PROD' : 'MONGO_DEV';
				const uri = config.get<string>('MONGODB_URI')?.trim() || config.get<string>(legacyVariable)?.trim();

				if (!uri || !/^mongodb(?:\+srv)?:\/\//.test(uri)) {
					throw new Error(`Set MONGODB_URI or ${legacyVariable} to a MongoDB connection URI.`);
				}

				return {
					uri,
					autoCreate: false,
					autoIndex: false,
				};
			},
		}),
		MongooseModule.forFeature([
			{ name: 'BoardArticle', schema: BoardArticleSchema },
			{ name: 'Comment', schema: CommentSchema },
			{ name: 'Follow', schema: FollowSchema },
			{ name: 'Like', schema: LikeSchema },
			{ name: 'Member', schema: MemberSchema },
			{ name: 'Notice', schema: NoticeSchema },
			{ name: 'Notification', schema: NotificationSchema },
			{ name: 'Property', schema: PropertySchema },
			{ name: 'View', schema: ViewSchema },
		]),
	],
	exports: [MongooseModule],
})
export class DatabaseModule {}
