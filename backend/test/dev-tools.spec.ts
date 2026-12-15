import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import * as request from 'supertest';
import configuration from '../src/config/configuration';
import { BillsModule } from '../src/bills/bills.module';
import { DevToolsModule } from '../src/dev-tools/dev-tools.module';
import { ToolsModule } from '../src/tools/tools.module';

describe('DevTools (e2e)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          load: [
            () => ({
              ...configuration(),
              mongodbUri: uri,
              seedDefaultTools: true,
            }),
          ],
        }),
        MongooseModule.forRoot(uri),
        ToolsModule,
        BillsModule,
        DevToolsModule,
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  }, 60000);

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  it('injects 300 dummy bills and deletes all data cleanly', async () => {
    const injectRes = await request(app.getHttpServer())
      .post('/api/dev-tools/seed-dummy-bills')
      .expect(201);

    expect(injectRes.body.insertedBills).toBe(300);
    expect(injectRes.body.toolsAvailable).toBe(20);

    const billsRes = await request(app.getHttpServer())
      .get('/api/bills')
      .expect(200);
    expect(billsRes.body.length).toBe(300);

    const clearRes = await request(app.getHttpServer())
      .delete('/api/dev-tools/clear-all')
      .expect(200);
    expect(clearRes.body.deletedBills).toBe(300);
    expect(clearRes.body.deletedTools).toBe(20);

    const billsAfter = await request(app.getHttpServer())
      .get('/api/bills')
      .expect(200);
    expect(billsAfter.body.length).toBe(0);
  });
});
