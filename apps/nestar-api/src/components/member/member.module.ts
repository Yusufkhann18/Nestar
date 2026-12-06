import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { MemberResolver } from './member.resolver';
import { MemberService } from './member.service';

@Module({
	imports: [DatabaseModule],
	providers: [MemberResolver, MemberService],
})
export class MemberModule {}
