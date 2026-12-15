import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import configuration from './config/configuration';
import { AppConfigController } from './app-config.controller';
import { ToolsModule } from './tools/tools.module';
import { BillsModule } from './bills/bills.module';
import { DevToolsModule } from './dev-tools/dev-tools.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        uri: configService.get<string>('mongodbUri'),
      }),
    }),
    ToolsModule,
    BillsModule,
    DevToolsModule,
  ],
  controllers: [AppConfigController],
})
export class AppModule {}
