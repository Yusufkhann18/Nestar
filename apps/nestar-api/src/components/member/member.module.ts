import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { MemberResolver } from './member.resolver';
import { MemberService } from './member.service';

@Module({
	imports: [DatabaseModule, AuthModule],
	providers: [MemberResolver, MemberService],
})
export class MemberModule {}
