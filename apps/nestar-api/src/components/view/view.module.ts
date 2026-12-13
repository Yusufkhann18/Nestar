import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { ViewService } from './view.service';

@Module({
	imports: [DatabaseModule],
	providers: [ViewService],
	exports: [ViewService],
})
export class ViewModule {}
