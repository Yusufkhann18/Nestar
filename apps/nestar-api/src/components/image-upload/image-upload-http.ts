import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { static as serveStatic } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { graphqlUploadExpress } from 'graphql-upload';

export const imageUploadDirectory = resolve('uploads');
export const maxImageCount = 10;

export function configureImageUploads(app: INestApplication): void {
	const parseUploads = graphqlUploadExpress({ maxFileSize: 15_000_000, maxFiles: maxImageCount });
	app.use('/graphql', (request: Request, response: Response, next: NextFunction) => {
		if (!request.is('multipart/form-data')) return next();
		if (!request.get('Apollo-Require-Preflight')?.trim() && !request.get('X-Apollo-Operation-Name')?.trim()) {
			return response.status(400).json({ errors: [{ message: 'Send the Apollo-Require-Preflight header.' }] });
		}
		if (!/^Bearer\s+\S+$/i.test(request.get('Authorization') ?? '')) {
			return response.status(401).json({ errors: [{ message: 'A bearer token is required.' }] });
		}
		return parseUploads(request, response, next);
	});
	app.use(
		'/uploads',
		serveStatic(imageUploadDirectory, {
			dotfiles: 'deny',
			index: false,
			setHeaders: (response) => response.setHeader('X-Content-Type-Options', 'nosniff'),
		}),
	);
}
