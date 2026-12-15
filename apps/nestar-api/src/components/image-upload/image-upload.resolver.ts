import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { GraphQLUpload } from 'graphql-upload';
import type { FileUpload } from 'graphql-upload';
import { ActiveMemberGuard } from '../auth/guards/active-member.guard';
import { ImageUploadService } from './image-upload.service';

@UseGuards(ActiveMemberGuard)
@Resolver()
export class ImageUploadResolver {
	constructor(private readonly uploads: ImageUploadService) {}

	@Mutation(() => String)
	async imageUploader(
		@Args('file', { type: () => GraphQLUpload }) file: FileUpload | Promise<FileUpload>,
		@Args('target') target: string,
	): Promise<string> {
		const [url] = await this.uploads.saveImages([file], target);
		return url;
	}

	@Mutation(() => [String])
	imagesUploader(
		@Args('files', { type: () => [GraphQLUpload] }) files: (FileUpload | Promise<FileUpload>)[],
		@Args('target') target: string,
	): Promise<string[]> {
		return this.uploads.saveImages(files, target);
	}
}
