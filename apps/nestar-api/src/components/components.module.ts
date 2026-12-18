import { Module } from '@nestjs/common';
import { MemberModule } from './member/member.module';
import { PropertyModule } from './property/property.module';
import { AuthModule } from './auth/auth.module';
import { BoardArticleModule } from './board-article/board-article.module';
import { LikeModule } from './like/like.module';
import { ViewModule } from './view/view.module';
import { CommentModule } from './comment/comment.module';
import { FollowModule } from './follow/follow.module';
import { ImageUploadModule } from './image-upload/image-upload.module';
import { PropertyCreationModule } from './property/property-creation.module';
import { PropertyManagementModule } from './property/property-management.module';

@Module({
  imports: [
    MemberModule, // Member MVC
    ImageUploadModule,
    PropertyCreationModule,
    PropertyManagementModule,
    PropertyModule, // Property MVC
    AuthModule, 
    BoardArticleModule, 
    LikeModule, 
    ViewModule, 
    CommentModule, 
    FollowModule, 
  ]
})
export class ComponentsModule {}
