import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { GqlContextType, GqlExecutionContext } from '@nestjs/graphql';
import type { GraphQLResolveInfo } from 'graphql';
import { Observable, finalize } from 'rxjs';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
	private readonly logger = new Logger(LoggingInterceptor.name);

	public intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
		const start = Date.now();
		let operation = `${context.getClass().name}.${context.getHandler().name}`;

		if (context.getType<GqlContextType>() === 'graphql') {
			const info = GqlExecutionContext.create(context).getInfo<GraphQLResolveInfo>();
			operation = `${info.parentType.name}.${info.fieldName}`;
		}
		return next.handle().pipe(finalize(() => this.logger.log(`${operation} ${Date.now() - start}ms`)));
	}
}
