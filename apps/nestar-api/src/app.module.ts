import { HttpException, Module } from '@nestjs/common';
import { unwrapResolverError } from '@apollo/server/errors';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import {ConfigModule} from '@nestjs/config';
import { GraphQLModule } from '@nestjs/graphql';
import {ApolloDriver} from '@nestjs/apollo';
import { AppResolver } from './app.resolver';
import { ComponentsModule } from './components/components.module';
import { DatabaseModule } from './database/database.module';
import { SocketModule } from './socket/socket.module';
import { T } from './libs/types/common';
import { Message } from './libs/enums/common.enum';
@Module({
  imports: [
    ConfigModule.forRoot(), // EXTERNAL
    GraphQLModule.forRoot({
    driver: ApolloDriver,
    playground: true,
    uploads: false,
    autoSchemaFile: true,
    formatError: (error: T, originalError: unknown) => {
      const code = error?.extensions?.code ?? 'INTERNAL_SERVER_ERROR';
      const cause = unwrapResolverError(originalError);
      const graphQLFormattedError = {
        code,
        message: 
          code === 'INTERNAL_SERVER_ERROR' && !(cause instanceof HttpException)
            ? Message.SOMETHING_WENT_WRONG
            : error?.extensions?.exception?.response?.message || error?.extensions?.response?.message || error?.message,
      };
      return graphQLFormattedError;
    },
  }), ComponentsModule, // HTTP CONNECTION
      DatabaseModule, // TCP CONNECTION
      SocketModule,
],
  controllers: [AppController],
  providers: [AppService, AppResolver],
})
export class AppModule {}
