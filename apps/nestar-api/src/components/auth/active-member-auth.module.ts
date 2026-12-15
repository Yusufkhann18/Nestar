import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import MemberSchema from '../../schemas/Member.modul';
import { ActiveMemberGuard } from './guards/active-member.guard';

@Module({
	imports: [JwtModule.register({}), MongooseModule.forFeature([{ name: 'Member', schema: MemberSchema }])],
	providers: [ActiveMemberGuard],
	exports: [ActiveMemberGuard, JwtModule, MongooseModule],
})
export class ActiveMemberAuthModule {}
