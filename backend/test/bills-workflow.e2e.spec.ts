import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getConnectionToken, MongooseModule } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Connection } from 'mongoose';
import * as request from 'supertest';
import configuration from '../src/config/configuration';
import { AppConfigController } from '../src/app-config.controller';
import { AuthModule } from '../src/auth/auth.module';
import { DatabaseInitService } from '../src/database-init.service';
import { BillsModule } from '../src/bills/bills.module';
import { ToolsModule } from '../src/tools/tools.module';
import { BillStatus, ReturnStatus } from '../src/common/enums/bill-status.enum';
import { IdCardType } from '../src/common/enums/id-card-type.enum';
import { PaymentMethod } from '../src/common/enums/payment-method.enum';

describe('Bills & Tools Rental Workflow (e2e)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let connection: Connection;
  let authToken: string;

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
            }),
          ],
        }),
        MongooseModule.forRoot(uri),
        AuthModule,
        ToolsModule,
        BillsModule,
      ],
      controllers: [AppConfigController],
      providers: [DatabaseInitService],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    connection = moduleFixture.get<Connection>(getConnectionToken());
  }, 60000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (mongod) {
      await mongod.stop();
    }
  });

  it('creates required collections on startup with no default data and blocks unauthenticated API calls', async () => {
    const collections = await connection.db!.listCollections().toArray();
    const names = collections.map((c) => c.name);
    expect(names).toEqual(
      expect.arrayContaining(['users', 'tools', 'bills', 'counters']),
    );

    await request(app.getHttpServer()).get('/api/tools').expect(401);
    await request(app.getHttpServer()).get('/api/bills').expect(401);
  });

  it('handles sign up (Full Name, Username, 4-digit PIN, Confirm PIN) and sign in (Username + PIN)', async () => {
    // Reject non-4-digit PIN
    await request(app.getHttpServer())
      .post('/api/auth/signup')
      .send({
        fullName: 'Shop Owner',
        username: 'owner1',
        pin: '123',
        confirmPin: '123',
      })
      .expect(400);

    // Reject mismatched Confirm PIN
    await request(app.getHttpServer())
      .post('/api/auth/signup')
      .send({
        fullName: 'Shop Owner',
        username: 'owner1',
        pin: '1234',
        confirmPin: '5678',
      })
      .expect(400);

    // Valid Sign Up
    const signupRes = await request(app.getHttpServer())
      .post('/api/auth/signup')
      .send({
        fullName: 'Shop Owner',
        username: 'owner1',
        pin: '2580',
        confirmPin: '2580',
      })
      .expect(201);

    expect(signupRes.body.accessToken).toBeTruthy();
    expect(signupRes.body.user.username).toBe('owner1');
    expect(signupRes.body.user.fullName).toBe('Shop Owner');

    // Duplicate username rejected
    await request(app.getHttpServer())
      .post('/api/auth/signup')
      .send({
        fullName: 'Another User',
        username: 'OWNER1',
        pin: '1111',
        confirmPin: '1111',
      })
      .expect(409);

    // Wrong PIN rejected
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ username: 'owner1', pin: '9999' })
      .expect(401);

    // Valid Sign In using only username + PIN
    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ username: 'owner1', pin: '2580' })
      .expect(200);

    authToken = loginRes.body.accessToken;
    expect(authToken).toBeTruthy();

    const meRes = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    expect(meRes.body.username).toBe('owner1');
  });

  it('rejects mobile numbers that are not exactly 10 digits', async () => {
    const toolRes = await request(app.getHttpServer())
      .post('/api/tools')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'Validation Test Drill', category: 'Drilling', dailyRate: 100 })
      .expect(201);
    const toolId = toolRes.body._id;

    await request(app.getHttpServer())
      .post('/api/bills')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        customerName: 'Short Number',
        customerAddress: '123 Main Rd',
        mobileNumber: '987654321',
        idCardType: IdCardType.AADHAAR,
        items: [{ toolId, quantity: 1 }],
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/bills')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        customerName: 'Long Number',
        customerAddress: '123 Main Rd',
        mobileNumber: '98765432101',
        idCardType: IdCardType.AADHAAR,
        items: [{ toolId, quantity: 1 }],
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/bills')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        customerName: 'Alpha Number',
        customerAddress: '123 Main Rd',
        mobileNumber: '98765abc10',
        idCardType: IdCardType.AADHAAR,
        items: [{ toolId, quantity: 1 }],
      })
      .expect(400);
  });

  it('handles full lifecycle: create bill, search, 26h/50h billing, staggered returns, partial payments, and closure', async () => {
    // 1. Create 3 custom tools (no stock fields)
    const t1Res = await request(app.getHttpServer())
      .post('/api/tools')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'Custom Hammer Drill', category: 'Drilling', dailyRate: 200 })
      .expect(201);
    const t2Res = await request(app.getHttpServer())
      .post('/api/tools')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'Custom Angle Grinder', category: 'Grinding', dailyRate: 150 })
      .expect(201);
    const t3Res = await request(app.getHttpServer())
      .post('/api/tools')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'Custom Marble Cutter', category: 'Cutting', dailyRate: 300 })
      .expect(201);

    const t1 = t1Res.body;
    const t2 = t2Res.body;
    const t3 = t3Res.body;

    const rentedAt = new Date('2026-12-10T10:00:00.000Z');

    // 2. Create a 3-item bill
    const billRes = await request(app.getHttpServer())
      .post('/api/bills')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        customerName: 'Karthik Rajan',
        customerAddress: '42 Industrial Estate, Coimbatore',
        mobileNumber: '9876543210',
        idCardType: IdCardType.AADHAAR,
        idCardNumber: '1234-5678-9012',
        rentedAt: rentedAt.toISOString(),
        items: [
          { toolId: t1._id, quantity: 1 },
          { toolId: t2._id, quantity: 1 },
          { toolId: t3._id, quantity: 2 },
        ],
      })
      .expect(201);

    const bill = billRes.body;
    expect(bill.status).toBe(BillStatus.OPEN);
    expect(bill.returnStatus).toBe(ReturnStatus.PENDING);

    // 3. Search by mobile number and customer name
    const searchMobile = await request(app.getHttpServer())
      .get('/api/bills?search=987654')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    expect(searchMobile.body.length).toBe(1);
    expect(searchMobile.body[0].billNo).toBe(bill.billNo);

    const searchName = await request(app.getHttpServer())
      .get('/api/bills?search=karthik')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    expect(searchName.body.length).toBe(1);

    // 4. Staggered Return Day 1 (25 hours -> 1 day): Return Hammer Drill (200) and pay 200 via UPI
    const day1Return = new Date(rentedAt.getTime() + 25 * 60 * 60 * 1000);
    const drillItem = bill.items.find((i: any) => i.toolId === t1._id);
    const grinderItem = bill.items.find((i: any) => i.toolId === t2._id);
    const cutterItem = bill.items.find((i: any) => i.toolId === t3._id);

    const afterDay1 = await request(app.getHttpServer())
      .post(`/api/bills/${bill._id}/return`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        returnedAt: day1Return.toISOString(),
        returns: [{ itemId: drillItem._id, quantity: 1 }],
        amountCollected: 200,
        paymentMethod: PaymentMethod.UPI,
      })
      .expect(201);

    expect(afterDay1.body.status).toBe(BillStatus.OPEN);
    expect(afterDay1.body.returnStatus).toBe(ReturnStatus.PARTIALLY_RETURNED);
    expect(afterDay1.body.finalizedAmount).toBe(200);
    expect(afterDay1.body.paidAmount).toBe(200);

    // 5. Staggered Return Day 2 (49 hours -> 2 days): Return Angle Grinder (2*150 = 300) + 1 Marble Cutter (2*300 = 600) -> added 900, pays 0 (will pay later)
    const day2Return = new Date(rentedAt.getTime() + 49 * 60 * 60 * 1000);
    const afterDay2 = await request(app.getHttpServer())
      .post(`/api/bills/${bill._id}/return`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        returnedAt: day2Return.toISOString(),
        returns: [
          { itemId: grinderItem._id, quantity: 1 },
          { itemId: cutterItem._id, quantity: 1 },
        ],
        amountCollected: 0,
      })
      .expect(201);

    expect(afterDay2.body.status).toBe(BillStatus.OPEN);
    expect(afterDay2.body.finalizedAmount).toBe(1100);
    expect(afterDay2.body.paidAmount).toBe(200);

    // 6. Staggered Return Day 3 (52 hours -> 3 days): Return remaining 1 Marble Cutter (3*300 = 900) -> total finalized 2000; pays 1000 CASH -> PARTIAL!
    const day3Return = new Date(rentedAt.getTime() + 52 * 60 * 60 * 1000);
    const afterDay3 = await request(app.getHttpServer())
      .post(`/api/bills/${bill._id}/return`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        returnedAt: day3Return.toISOString(),
        returns: [{ itemId: cutterItem._id, quantity: 1 }],
        amountCollected: 1000,
        paymentMethod: PaymentMethod.CASH,
      })
      .expect(201);

    expect(afterDay3.body.returnStatus).toBe(ReturnStatus.ALL_RETURNED);
    expect(afterDay3.body.status).toBe(BillStatus.PARTIAL);
    expect(afterDay3.body.finalizedAmount).toBe(2000);
    expect(afterDay3.body.paidAmount).toBe(1200);
    expect(afterDay3.body.balanceDue).toBe(800);

    // 7. Customer returns later to pay remaining 800 via UPI -> CLOSED!
    const finalPay = await request(app.getHttpServer())
      .post(`/api/bills/${bill._id}/payments`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        amount: 800,
        method: PaymentMethod.UPI,
        note: 'Final settlement',
      })
      .expect(201);

    expect(finalPay.body.status).toBe(BillStatus.CLOSED);
    expect(finalPay.body.paidAmount).toBe(2000);
    expect(finalPay.body.balanceDue).toBe(0);
    expect(finalPay.body.closedAt).toBeTruthy();
  });

  it('supports advance payment on bill creation and editing/deleting recorded payments', async () => {
    const toolRes = await request(app.getHttpServer())
      .post('/api/tools')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'Advance Test Welder', category: 'Welding', dailyRate: 500 })
      .expect(201);

    const rentedAt = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const createRes = await request(app.getHttpServer())
      .post('/api/bills')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        customerName: 'Vikram S',
        customerAddress: '10 Anna Nagar',
        mobileNumber: '9123456789',
        idCardType: IdCardType.VOTER_ID,
        rentedAt: rentedAt.toISOString(),
        items: [{ toolId: toolRes.body._id, quantity: 1 }],
        advanceAmount: 300,
        advancePaymentMethod: PaymentMethod.CASH,
      })
      .expect(201);

    const bill = createRes.body;
    expect(bill.status).toBe(BillStatus.OPEN);
    expect(bill.paidAmount).toBe(300);
    expect(bill.payments.length).toBe(1);
    expect(bill.payments[0].note).toBe('Advance payment');
    expect(bill.summary.estimatedTotalDue).toBe(200); // 500 (1 day) - 300 advance

    // Return after 2 hours (1 day = 500), collect remaining 200 via UPI -> CLOSED
    const returnRes = await request(app.getHttpServer())
      .post(`/api/bills/${bill._id}/return`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        returnedAt: new Date().toISOString(),
        returns: [{ itemId: bill.items[0]._id, quantity: 1 }],
        amountCollected: 200,
        paymentMethod: PaymentMethod.UPI,
      })
      .expect(201);

    expect(returnRes.body.status).toBe(BillStatus.CLOSED);
    expect(returnRes.body.paidAmount).toBe(500);
    expect(returnRes.body.balanceDue).toBe(0);

    // Edit the advance payment from 300 down to 150 -> CLOSED automatically reverts to PARTIAL with 150 due
    const advancePaymentId = returnRes.body.payments[0]._id;
    const editedDown = await request(app.getHttpServer())
      .patch(`/api/bills/${bill._id}/payments/${advancePaymentId}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ amount: 150, method: PaymentMethod.UPI, note: 'Corrected advance' })
      .expect(200);

    expect(editedDown.body.status).toBe(BillStatus.PARTIAL);
    expect(editedDown.body.paidAmount).toBe(350);
    expect(editedDown.body.balanceDue).toBe(150);
    expect(editedDown.body.closedAt).toBeNull();
    expect(editedDown.body.payments[0].method).toBe(PaymentMethod.UPI);

    // Edit it back up to 300 -> PARTIAL transitions back to CLOSED
    const editedUp = await request(app.getHttpServer())
      .patch(`/api/bills/${bill._id}/payments/${advancePaymentId}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ amount: 300 })
      .expect(200);

    expect(editedUp.body.status).toBe(BillStatus.CLOSED);
    expect(editedUp.body.paidAmount).toBe(500);
    expect(editedUp.body.balanceDue).toBe(0);

    // Delete the second payment -> reverts to PARTIAL with 200 due
    const secondPaymentId = editedUp.body.payments[1]._id;
    const afterDelete = await request(app.getHttpServer())
      .delete(`/api/bills/${bill._id}/payments/${secondPaymentId}`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    expect(afterDelete.body.status).toBe(BillStatus.PARTIAL);
    expect(afterDelete.body.paidAmount).toBe(300);
    expect(afterDelete.body.balanceDue).toBe(200);

    // Filter by createdFrom / createdTo: today includes created bills, yesterday excludes them
    const now = new Date();
    const todayStart = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      0,
      0,
      0,
      0,
    );
    const todayEnd = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      23,
      59,
      59,
      999,
    );
    const yesterdayStart = new Date(todayStart.getTime() - 24 * 60 * 60 * 1000);
    const yesterdayEnd = new Date(todayStart.getTime() - 1);

    const todayBills = await request(app.getHttpServer())
      .get(
        `/api/bills?createdFrom=${encodeURIComponent(
          todayStart.toISOString(),
        )}&createdTo=${encodeURIComponent(todayEnd.toISOString())}`,
      )
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    expect(todayBills.body.length).toBe(2);

    const yesterdayBills = await request(app.getHttpServer())
      .get(
        `/api/bills?createdFrom=${encodeURIComponent(
          yesterdayStart.toISOString(),
        )}&createdTo=${encodeURIComponent(yesterdayEnd.toISOString())}`,
      )
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    expect(yesterdayBills.body.length).toBe(0);
  });
});
