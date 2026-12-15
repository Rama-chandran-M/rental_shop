import { Controller, Delete, Post, Query } from '@nestjs/common';
import { DevToolsService } from './dev-tools.service';

@Controller('dev-tools')
export class DevToolsController {
  constructor(private readonly devToolsService: DevToolsService) {}

  @Delete('clear-all')
  clearAllData() {
    return this.devToolsService.clearAllData();
  }

  @Post('seed-dummy-bills')
  injectDummyBills(@Query('count') count?: string) {
    const parsed = Number.parseInt(count ?? '300', 10);
    const safeCount =
      Number.isFinite(parsed) && parsed > 0 && parsed <= 1000 ? parsed : 300;
    return this.devToolsService.injectDummyBills(safeCount);
  }
}
