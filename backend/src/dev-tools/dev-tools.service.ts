import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { BillStatus, ReturnStatus } from '../common/enums/bill-status.enum';
import { IdCardType } from '../common/enums/id-card-type.enum';
import { PaymentMethod } from '../common/enums/payment-method.enum';
import {
  calculateLineAmount,
  calculateRentalDuration,
  RentalRuleConfig,
} from '../common/utils/rental-calculator.util';
import { Bill, BillDocument } from '../bills/schemas/bill.schema';
import { Counter, CounterDocument } from '../bills/schemas/counter.schema';
import { Tool, ToolDocument } from '../tools/schemas/tool.schema';
import { ToolsService } from '../tools/tools.service';

const SAMPLE_NAMES = [
  'Arun Kumar',
  'Karthik Raja',
  'Suresh Babu',
  'Vijay Anand',
  'Prakash Rao',
  'Manoj Verma',
  'Deepak Sharma',
  'Ramesh Nair',
  'Senthil Nathan',
  'Naveen Reddy',
  'Mahesh Patel',
  'Dinesh Gowda',
  'Harish Iyer',
  'Ganesh Murthy',
  'Kiran Deshmukh',
];

const SAMPLE_AREAS = [
  'Gandhipuram, Coimbatore',
  'RS Puram, Coimbatore',
  'Peelamedu Industrial Estate',
  'Sidco Kurichi, Coimbatore',
  'Anna Nagar, Chennai',
  'Guindy Industrial Area',
  'Whitefield, Bengaluru',
  'Peenya Phase 2, Bengaluru',
  'Kukatpally, Hyderabad',
  'Madhapur, Hyderabad',
];

const ID_TYPES: IdCardType[] = [
  IdCardType.AADHAAR,
  IdCardType.DRIVING_LICENSE,
  IdCardType.VOTER_ID,
];

@Injectable()
export class DevToolsService {
  constructor(
    @InjectModel(Bill.name) private readonly billModel: Model<BillDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    @InjectModel(Tool.name) private readonly toolModel: Model<ToolDocument>,
    private readonly toolsService: ToolsService,
    private readonly configService: ConfigService,
  ) {}

  async clearAllData(): Promise<{
    deletedBills: number;
    deletedTools: number;
    deletedCounters: number;
  }> {
    const [billsRes, toolsRes, countersRes] = await Promise.all([
      this.billModel.deleteMany({}).exec(),
      this.toolModel.deleteMany({}).exec(),
      this.counterModel.deleteMany({}).exec(),
    ]);

    return {
      deletedBills: billsRes.deletedCount ?? 0,
      deletedTools: toolsRes.deletedCount ?? 0,
      deletedCounters: countersRes.deletedCount ?? 0,
    };
  }

  async injectDummyBills(count: number = 300): Promise<{
    insertedBills: number;
    toolsAvailable: number;
  }> {
    // Ensure tools exist so generated bills reference real tool documents
    await this.toolsService.seedDefaultToolsIfEmpty();
    const tools = await this.toolModel.find({ isActive: true }).exec();
    if (tools.length === 0) {
      return { insertedBills: 0, toolsAvailable: 0 };
    }

    const rules: RentalRuleConfig = {
      baseDayHours: this.configService.get<number>('rental.baseDayHours') ?? 24,
      graceHours: this.configService.get<number>('rental.graceHours') ?? 2,
      minRentalDays: this.configService.get<number>('rental.minRentalDays') ?? 1,
    };
    const prefix = this.configService.get<string>('billPrefix') ?? 'BILL';
    const now = new Date();
    const dateCounterIncrements = new Map<string, number>();

    // Read existing counters so generated bill numbers never collide
    const existingCounters = await this.counterModel.find().exec();
    const currentSeqMap = new Map<string, number>(
      existingCounters.map((c) => [c.key, c.seq]),
    );

    const docsToInsert: Array<Record<string, unknown>> = [];

    for (let i = 0; i < count; i++) {
      // Spread rentals across the past 14 days
      const hoursAgo = 2 + ((i * 7) % (14 * 24));
      const rentedAt = new Date(now.getTime() - hoursAgo * 60 * 60 * 1000);

      const yyyy = rentedAt.getFullYear();
      const mm = String(rentedAt.getMonth() + 1).padStart(2, '0');
      const dd = String(rentedAt.getDate()).padStart(2, '0');
      const counterKey = `${prefix}-${yyyy}${mm}${dd}`;

      const nextSeq = (currentSeqMap.get(counterKey) ?? 0) + 1;
      currentSeqMap.set(counterKey, nextSeq);
      dateCounterIncrements.set(
        counterKey,
        (dateCounterIncrements.get(counterKey) ?? 0) + 1,
      );

      const billNo = `${counterKey}-${String(nextSeq).padStart(4, '0')}`;

      // Pick 1 to 3 unique tools per bill
      const numItems = (i % 3) + 1;
      const items: Array<{
        _id: Types.ObjectId;
        toolId: Types.ObjectId;
        toolName: string;
        dailyRate: number;
        quantity: number;
        returnedQuantity: number;
      }> = [];

      for (let j = 0; j < numItems; j++) {
        const tool = tools[(i * 3 + j) % tools.length];
        const qty = ((i + j) % 2) + 1;
        items.push({
          _id: new Types.ObjectId(),
          toolId: tool._id,
          toolName: tool.name,
          dailyRate: tool.dailyRate,
          quantity: qty,
          returnedQuantity: 0,
        });
      }

      // Mix scenarios:
      // 0: OPEN (pending)
      // 1: OPEN (partially returned + partial payment)
      // 2: PARTIAL (all returned, partial/zero paid)
      // 3,4: CLOSED (all returned, fully paid)
      const scenario = i % 5;
      const returnEvents: Array<Record<string, unknown>> = [];
      const payments: Array<Record<string, unknown>> = [];

      let finalizedAmount = 0;
      let paidAmount = 0;
      let returnStatus = ReturnStatus.PENDING;
      let status = BillStatus.OPEN;
      let closedAt: Date | null = null;

      if (scenario === 1 && items.length > 1) {
        // Staggered partial return on first item
        const firstItem = items[0];
        const returnOffsetHrs = Math.min(hoursAgo - 1, 20 + (i % 30));
        const returnedAt = new Date(
          rentedAt.getTime() + Math.max(1, returnOffsetHrs) * 60 * 60 * 1000,
        );
        const dur = calculateRentalDuration(rentedAt, returnedAt, rules);
        const lineAmount = calculateLineAmount(
          dur.billedDays,
          firstItem.quantity,
          firstItem.dailyRate,
        );
        firstItem.returnedQuantity = firstItem.quantity;

        returnEvents.push({
          _id: new Types.ObjectId(),
          itemId: firstItem._id,
          toolId: firstItem.toolId,
          toolName: firstItem.toolName,
          quantityReturned: firstItem.quantity,
          rentedAt,
          returnedAt,
          elapsedHours: dur.elapsedHours,
          daysCharged: dur.billedDays,
          dailyRate: firstItem.dailyRate,
          lineAmount,
        });

        finalizedAmount = lineAmount;
        const partialPay = i % 2 === 0 ? lineAmount : Math.round(lineAmount * 0.5);
        if (partialPay > 0) {
          paidAmount = partialPay;
          payments.push({
            _id: new Types.ObjectId(),
            amount: partialPay,
            method: i % 2 === 0 ? PaymentMethod.UPI : PaymentMethod.CASH,
            paidAt: returnedAt,
            note: 'Payment on partial return',
          });
        }
        returnStatus = ReturnStatus.PARTIALLY_RETURNED;
        status = BillStatus.OPEN;
      } else if (scenario >= 2) {
        // All items returned
        const returnOffsetHrs = Math.max(1, Math.min(hoursAgo, 18 + (i % 72)));
        const returnedAt = new Date(
          rentedAt.getTime() + returnOffsetHrs * 60 * 60 * 1000,
        );
        const dur = calculateRentalDuration(rentedAt, returnedAt, rules);

        for (const item of items) {
          const lineAmount = calculateLineAmount(
            dur.billedDays,
            item.quantity,
            item.dailyRate,
          );
          item.returnedQuantity = item.quantity;
          finalizedAmount += lineAmount;

          returnEvents.push({
            _id: new Types.ObjectId(),
            itemId: item._id,
            toolId: item.toolId,
            toolName: item.toolName,
            quantityReturned: item.quantity,
            rentedAt,
            returnedAt,
            elapsedHours: dur.elapsedHours,
            daysCharged: dur.billedDays,
            dailyRate: item.dailyRate,
            lineAmount,
          });
        }

        finalizedAmount = Number(finalizedAmount.toFixed(2));
        returnStatus = ReturnStatus.ALL_RETURNED;

        if (scenario === 2) {
          // PARTIAL bill
          paidAmount =
            i % 2 === 0 ? Math.round(finalizedAmount * 0.4) : 0;
          if (paidAmount > 0) {
            payments.push({
              _id: new Types.ObjectId(),
              amount: paidAmount,
              method: i % 2 === 0 ? PaymentMethod.CASH : PaymentMethod.UPI,
              paidAt: returnedAt,
              note: 'Partial payment on return',
            });
          }
          status = BillStatus.PARTIAL;
        } else {
          // CLOSED bill
          paidAmount = finalizedAmount;
          payments.push({
            _id: new Types.ObjectId(),
            amount: paidAmount,
            method: i % 2 === 0 ? PaymentMethod.UPI : PaymentMethod.CASH,
            paidAt: returnedAt,
            note: 'Full settlement',
          });
          status = BillStatus.CLOSED;
          closedAt = returnedAt;
        }
      }

      const balanceDue = Number(
        Math.max(0, finalizedAmount - paidAmount).toFixed(2),
      );
      const mobileNum = String(9000000000 + ((i * 7919) % 999999999)).slice(
        0,
        10,
      );

      docsToInsert.push({
        billNo,
        customerName: `${SAMPLE_NAMES[i % SAMPLE_NAMES.length]} #${i + 1}`,
        customerAddress: `${10 + (i % 190)}, ${SAMPLE_AREAS[i % SAMPLE_AREAS.length]}`,
        mobileNumber: mobileNum,
        idCardType: ID_TYPES[i % ID_TYPES.length],
        idCardNumber: '',
        rentedAt,
        items,
        returnEvents,
        payments,
        finalizedAmount,
        paidAmount,
        balanceDue,
        returnStatus,
        status,
        closedAt,
        notes: 'Dummy test record',
      });
    }

    await this.billModel.insertMany(docsToInsert);

    // Sync counters in DB so future real bills continue sequentially
    for (const [key, inc] of dateCounterIncrements.entries()) {
      await this.counterModel
        .findOneAndUpdate({ key }, { $inc: { seq: inc } }, { upsert: true })
        .exec();
    }

    return {
      insertedBills: docsToInsert.length,
      toolsAvailable: tools.length,
    };
  }
}
