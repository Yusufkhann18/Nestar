import { HttpException, Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { GraphQLModule } from '@nestjs/graphql';
import { unwrapResolverError } from '@apollo/server/errors';
import type { Request } from 'express';
import { AppController } from './app.controller';
import { AppResolver } from './app.resolver';
import { AppService } from './app.service';
import { ComponentsModule } from './components/components.module';
import { DatabaseModule } from './database/database.module';
import { Message } from './libs/enums/common.enum';
import { LoggingInterceptor } from './libs/interceptor/Logging.interceptor';

@Module({
	imports: [
		ConfigModule.forRoot(),
		GraphQLModule.forRoot<ApolloDriverConfig>({
			driver: ApolloDriver,
			playground: true,
			autoSchemaFile: true,
			context: ({ req }: { req: Request }) => ({ req }),
			includeStacktraceInErrorResponses: false,
			formatError: (formatted, error) => {
				const cause = unwrapResolverError(error);
				const code = formatted.extensions?.code ?? 'INTERNAL_SERVER_ERROR';
				const publicMessage =
					code !== 'INTERNAL_SERVER_ERROR' || (cause instanceof HttpException && cause.getStatus() < 500);
				return {
					message: publicMessage ? formatted.message : Message.SOMETHING_WENT_WRONG,
					locations: formatted.locations,
					path: formatted.path,
					extensions: { code },
				};
			},
		}),
		ComponentsModule,
		DatabaseModule,
	],
	controllers: [AppController],
	providers: [
		AppService,
		AppResolver,
		{
			provide: APP_PIPE,
			useFactory: () =>
				new ValidationPipe({
					whitelist: true,
					validationError: { target: false, value: false },
				}),
		},
		{ provide: APP_INTERCEPTOR, useClass: LoggingInterceptor },
	],
})
export class AppModule {}
