import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import type { GqlContextType } from '@nestjs/graphql';
import type { GraphQLResolveInfo } from 'graphql';
import type { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
	private readonly logger = new Logger(LoggingInterceptor.name);

	public intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
		if (context.getType<GqlContextType>() !== 'graphql') return next.handle();
		const start = Date.now();
		const operation = GqlExecutionContext.create(context).getInfo<GraphQLResolveInfo>()?.fieldName ?? 'GraphQL';
		return next.handle().pipe(finalize(() => this.logger.log(`${operation} ${Date.now() - start}ms`)));
	}
}
