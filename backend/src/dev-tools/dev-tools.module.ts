import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Bill, BillSchema } from '../bills/schemas/bill.schema';
import { Counter, CounterSchema } from '../bills/schemas/counter.schema';
import { Tool, ToolSchema } from '../tools/schemas/tool.schema';
import { ToolsModule } from '../tools/tools.module';
import { DevToolsController } from './dev-tools.controller';
import { DevToolsService } from './dev-tools.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Bill.name, schema: BillSchema },
      { name: Counter.name, schema: CounterSchema },
      { name: Tool.name, schema: ToolSchema },
    ]),
    ToolsModule,
  ],
  controllers: [DevToolsController],
  providers: [DevToolsService],
})
export class DevToolsModule {}
