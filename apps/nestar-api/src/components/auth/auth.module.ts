import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import MemberSchema from '../../schemas/Member.modul';
import { AuthService } from './auth.service';

@Module({
	imports: [
		HttpModule,
		MongooseModule.forFeature([{ name: 'Member', schema: MemberSchema }]),
		JwtModule.registerAsync({
			imports: [ConfigModule],
			inject: [ConfigService],
			useFactory: (config: ConfigService) => {
				const secret = config.get<string>('SECRET_TOKEN') || config.get<string>('JWT_SECRET');
				if (!secret?.trim() || ['undefined', 'null'].includes(secret.trim())) {
					throw new Error('Set SECRET_TOKEN or JWT_SECRET to a private signing key.');
				}
				return {
					secret,
					signOptions: { expiresIn: '30d', algorithm: 'HS256' },
					verifyOptions: { algorithms: ['HS256'] },
				};
			},
		}),
	],
	providers: [AuthService],
	exports: [AuthService],
})
export class AuthModule {}
