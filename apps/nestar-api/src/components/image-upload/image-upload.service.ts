import { randomUUID } from 'node:crypto';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { BadRequestException, Injectable } from '@nestjs/common';
import type { FileUpload } from 'graphql-upload';
import { Message } from '../../libs/enums/common.enum';
import { imageUploadDirectory, maxImageCount } from './image-upload-http';

const jpeg = { extension: 'jpg', signature: Buffer.from([0xff, 0xd8, 0xff]) };
const imageFormats = new Map([
	['image/jpeg', jpeg],
	['image/jpg', jpeg],
	['image/png', { extension: 'png', signature: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) }],
]);
const uploadTargets = new Set(['member', 'property', 'article']);

@Injectable()
export class ImageUploadService {
	async saveImages(files: (FileUpload | Promise<FileUpload>)[], target: string): Promise<string[]> {
		if (!uploadTargets.has(target)) throw new BadRequestException('Invalid image upload target.');
		if (!files.length || files.length > maxImageCount) {
			throw new BadRequestException(`Upload between 1 and ${maxImageCount} images.`);
		}

		const uploads = await Promise.all(files.map((file) => Promise.resolve(file)));
		const directory = join(imageUploadDirectory, target);
		await mkdir(directory, { recursive: true });
		const names: string[] = [];
		try {
			for (const file of uploads) names.push(await this.saveImage(file, directory));
		} catch (error) {
			await Promise.all(names.map((name) => rm(join(directory, name), { force: true })));
			throw error;
		}
		return names.map((name) => `uploads/${target}/${name}`);
	}

	private async saveImage(file: FileUpload, directory: string): Promise<string> {
		const format = imageFormats.get(file.mimetype);
		if (!format) throw new BadRequestException(Message.PROVIDE_ALLOWED_FORMAT);

		const name = `${randomUUID()}.${format.extension}`;
		const temporaryPath = join(directory, `.${name}.tmp`);
		const handle = await open(temporaryPath, 'wx');
		try {
			await pipeline(
				file.createReadStream(),
				(chunks) => verifyImage(chunks, format.signature),
				handle.createWriteStream(),
			);
			await rename(temporaryPath, join(directory, name));
			return name;
		} finally {
			await handle.close();
			await rm(temporaryPath, { force: true });
		}
	}
}

async function* verifyImage(chunks: AsyncIterable<Buffer>, signature: Buffer): AsyncGenerator<Buffer> {
	let prefix = Buffer.alloc(0);
	for await (const chunk of chunks) {
		if (prefix.length === signature.length) {
			yield chunk;
			continue;
		}

		const needed = signature.length - prefix.length;
		prefix = Buffer.concat([prefix, chunk.subarray(0, needed)]);
		if (prefix.length < signature.length) continue;
		if (!prefix.equals(signature)) throw new BadRequestException(Message.PROVIDE_ALLOWED_FORMAT);
		yield prefix;
		yield chunk.subarray(needed);
	}
	if (prefix.length !== signature.length) throw new BadRequestException(Message.PROVIDE_ALLOWED_FORMAT);
}
