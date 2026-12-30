import '../../nestar-api/src/libs/startup-environment';
import { NestFactory } from '@nestjs/core';
import { NestarBatchModule } from './nestar-batch.module';

async function bootstrap() {
	const app = await NestFactory.create(NestarBatchModule);
	app.enableShutdownHooks();
	await app.listen(process.env.PORT_BATCH ?? 3001);
}
void bootstrap();
