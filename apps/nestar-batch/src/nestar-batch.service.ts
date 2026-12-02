import { Injectable } from '@nestjs/common';

@Injectable()
export class nestar_apiBatchService {
  getHello(): string {
    return 'Welcome nestar-batch server!';
  }
}
