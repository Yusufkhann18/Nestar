import { Module } from '@nestjs/common';
import { ActiveMemberAuthModule } from '../auth/active-member-auth.module';
import { ImageUploadResolver } from './image-upload.resolver';
import { ImageUploadService } from './image-upload.service';

@Module({
	imports: [ActiveMemberAuthModule],
	providers: [ImageUploadResolver, ImageUploadService],
})
export class ImageUploadModule {}
