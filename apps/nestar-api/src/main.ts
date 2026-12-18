import './libs/startup-environment';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { LoggingInterceptor } from './libs/interceptor/Logging.interceptor';
import { configureImageUploads } from './components/image-upload/image-upload-http';

async function bootstrap() {
  const app = await NestFactory.create(AppModule); // Express + Nest = app                                                                                         
  app.useGlobalPipes(new ValidationPipe); // Validation Integration Globally 
  app.useGlobalInterceptors(new LoggingInterceptor());
  configureImageUploads(app);
  await app.listen(process.env.PORT_API ?? 3000);
}
void bootstrap();
