declare module 'graphql-upload' {
	import type { Readable } from 'node:stream';
	import type { RequestHandler } from 'express';
	import type { GraphQLScalarType } from 'graphql';

	export interface FileUpload {
		mimetype: string;
		createReadStream(): Readable;
	}

	export const GraphQLUpload: GraphQLScalarType;
	export function graphqlUploadExpress(options: { maxFileSize: number; maxFiles: number }): RequestHandler;
}
