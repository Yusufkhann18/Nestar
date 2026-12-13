import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { DatabaseModule } from '../../database/database.module';
import { AuthService } from './auth.service';

@Module({
	imports: [
		DatabaseModule,
		JwtModule.registerAsync({
			imports: [ConfigModule],
			inject: [ConfigService],
			useFactory: (config: ConfigService) => {
				const secret =
					config.get<string>('JWT_SECRET')?.trim() ||
					config.get<string>('SECRET_TOKEN')?.trim() ||
					config.get<string>('SECRE_TOKEN')?.trim();
				if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
					throw new Error('Set JWT_SECRET to a private key of at least 32 bytes.');
				}

				return {
					secret,
					signOptions: { algorithm: 'HS256', expiresIn: '3d', issuer: 'nestar-api', audience: 'nestar-app' },
					verifyOptions: { algorithms: ['HS256'], issuer: 'nestar-api', audience: 'nestar-app' },
				};
			},
		}),
	],
	providers: [AuthService],
	exports: [AuthService],
})
export class AuthModule {}
