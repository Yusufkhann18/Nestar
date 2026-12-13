import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { ViewModule } from '../view/view.module';
import { MemberResolver } from './member.resolver';
import { MemberService } from './member.service';

@Module({
	imports: [DatabaseModule, AuthModule, ViewModule],
	providers: [MemberResolver, MemberService],
})
export class MemberModule {}
