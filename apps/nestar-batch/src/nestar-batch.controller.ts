import { Controller, Get } from '@nestjs/common';
import { nestar_apiBatchService } from './nestar-batch.service';

@Controller()
export class nestar_apiBatchController {
  constructor(
    private readonly nestar_apiBatchService: nestar_apiBatchService,
  ) {}

  @Get()
  getHello(): string {
    return this.nestar_apiBatchService.getHello();
  }
}
