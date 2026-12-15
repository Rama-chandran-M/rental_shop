import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Controller('config')
export class AppConfigController {
  constructor(private readonly configService: ConfigService) {}

  @Get()
  getPublicConfig() {
    return {
      shopName: this.configService.get<string>('shopName'),
      currencySymbol: this.configService.get<string>('currencySymbol'),
      billPrefix: this.configService.get<string>('billPrefix'),
      rental: this.configService.get('rental'),
    };
  }
}
