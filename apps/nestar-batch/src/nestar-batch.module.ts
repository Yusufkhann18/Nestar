import { Module } from '@nestjs/common';
import { NestarBatchController } from './nestar-batch.controller.js';
import { NestarBatchService } from './nestar-batch.service.js';
import {ConfigModule} from '@nestjs/config';

@Module({
  imports: [ConfigModule.forRoot()],
  controllers: [NestarBatchController],
  providers: [NestarBatchService],
})
export class NestarBatchModule {}
