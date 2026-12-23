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
import { SocialStateModule } from './social-state/social-state.module';

@Module({
  imports: [
    MemberModule, // Member MVC
    ImageUploadModule,
    PropertyModule, // Property MVC
    AuthModule, 
    BoardArticleModule, 
    LikeModule, 
    ViewModule, 
    CommentModule, 
    FollowModule, 
    SocialStateModule,
  ]
})
export class ComponentsModule {}
