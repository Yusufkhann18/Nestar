import '../libs/startup-environment';
import { createConnection, mongo } from 'mongoose';
import type { Schema } from 'mongoose';
import BoardArticleSchema from '../schemas/BoardArticle.model';
import CommentSchema from '../schemas/Comment.model';
import FollowSchema from '../schemas/Follow.model';
import LikeSchema from '../schemas/Like.model';
import MemberSchema from '../schemas/Member.modul';
import PropertySchema from '../schemas/Property.model';
import ViewSchema from '../schemas/View.model';

const collections = [
	['members', MemberSchema],
	['properties', PropertySchema],
	['boardArticles', BoardArticleSchema],
	['comments', CommentSchema],
	['views', ViewSchema],
	['likes', LikeSchema],
	['follows', FollowSchema],
] as const;

async function ensureIndexes(): Promise<void> {
	const uri =
		process.env.MONGODB_URI?.trim() ||
		(process.env.NODE_ENV === 'production' ? process.env.MONGO_PROD : process.env.MONGO_DEV);
	if (!uri) throw new Error('MongoDB connection is not configured.');

	const connection = createConnection(uri, { autoCreate: false, autoIndex: false });
	try {
		await connection.asPromise();
		for (const [name, schema] of collections) {
			await connection.model(name, schema as Schema, name).createIndexes();
			console.log(`${name}: ${schema.indexes().length} declared indexes ensured`);
		}
	} finally {
		await connection.close();
	}
}

void ensureIndexes().catch((error: unknown) => {
	const code = error instanceof mongo.MongoServerError ? error.code : undefined;
	console.error(code ? `MongoDB index setup failed (code ${code}).` : 'MongoDB index setup failed.');
	process.exitCode = 1;
});
