import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import configuration from './config/configuration';
import { AppConfigController } from './app-config.controller';
import { AuthModule } from './auth/auth.module';
import { DatabaseInitService } from './database-init.service';
import { ToolsModule } from './tools/tools.module';
import { BillsModule } from './bills/bills.module';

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
    AuthModule,
    ToolsModule,
    BillsModule,
  ],
  controllers: [AppConfigController],
  providers: [DatabaseInitService],
})
export class AppModule {}
