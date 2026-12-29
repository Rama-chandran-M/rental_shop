import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { BillStatus, ReturnStatus } from '../common/enums/bill-status.enum';
import { PaymentMethod } from '../common/enums/payment-method.enum';
import {
  calculateLineAmount,
  calculateRentalDuration,
  RentalRuleConfig,
} from '../common/utils/rental-calculator.util';
import { ToolsService } from '../tools/tools.service';
import { AddPaymentDto } from './dto/add-payment.dto';
import { CreateBillDto } from './dto/create-bill.dto';
import { SearchBillsDto } from './dto/search-bills.dto';
import { UpdateBillReturnDto } from './dto/update-bill.dto';
import { UpdatePaymentDto } from './dto/update-payment.dto';
import { Bill, BillDocument } from './schemas/bill.schema';
import { Counter, CounterDocument } from './schemas/counter.schema';

@Injectable()
export class BillsService {
  constructor(
    @InjectModel(Bill.name) private readonly billModel: Model<BillDocument>,
    @InjectModel(Counter.name) private readonly counterModel: Model<CounterDocument>,
    private readonly toolsService: ToolsService,
    private readonly configService: ConfigService,
  ) {}

  private getRentalRules(): RentalRuleConfig {
    return {
      baseDayHours: this.configService.get<number>('rental.baseDayHours') ?? 24,
      graceHours: this.configService.get<number>('rental.graceHours') ?? 2,
      minRentalDays: this.configService.get<number>('rental.minRentalDays') ?? 1,
    };
  }

  async generateNextBillNo(referenceDate: Date = new Date()): Promise<string> {
    const prefix = this.configService.get<string>('billPrefix') ?? 'BILL';
    const yyyy = referenceDate.getFullYear();
    const mm = String(referenceDate.getMonth() + 1).padStart(2, '0');
    const dd = String(referenceDate.getDate()).padStart(2, '0');
    const dateKey = `${yyyy}${mm}${dd}`;
    const counterKey = `${prefix}-${dateKey}`;

    const counter = await this.counterModel
      .findOneAndUpdate(
        { key: counterKey },
        { $inc: { seq: 1 } },
        { new: true, upsert: true },
      )
      .exec();

    const seqStr = String(counter.seq).padStart(4, '0');
    return `${counterKey}-${seqStr}`;
  }

  async previewNextBillNo(referenceDate: Date = new Date()): Promise<{ nextBillNo: string }> {
    const prefix = this.configService.get<string>('billPrefix') ?? 'BILL';
    const yyyy = referenceDate.getFullYear();
    const mm = String(referenceDate.getMonth() + 1).padStart(2, '0');
    const dd = String(referenceDate.getDate()).padStart(2, '0');
    const dateKey = `${yyyy}${mm}${dd}`;
    const counterKey = `${prefix}-${dateKey}`;

    const counter = await this.counterModel.findOne({ key: counterKey }).exec();
    const nextSeq = (counter?.seq ?? 0) + 1;
    return { nextBillNo: `${counterKey}-${String(nextSeq).padStart(4, '0')}` };
  }

  async create(dto: CreateBillDto) {
    const rentedAt = dto.rentedAt ? new Date(dto.rentedAt) : new Date();
    if (Number.isNaN(rentedAt.getTime())) {
      throw new BadRequestException('Invalid rental date/time');
    }

    // Merge duplicate tool IDs into a single line item cleanly
    const mergedQuantities = new Map<string, number>();
    for (const item of dto.items) {
      mergedQuantities.set(
        item.toolId,
        (mergedQuantities.get(item.toolId) ?? 0) + item.quantity,
      );
    }

    let billNo = dto.billNo?.trim().toUpperCase();
    if (billNo) {
      const existingBill = await this.billModel.findOne({ billNo }).exec();
      if (existingBill) {
        throw new ConflictException(`Bill number "${billNo}" already exists`);
      }
    } else {
      billNo = await this.generateNextBillNo(rentedAt);
    }

    // Look up each tool and snapshot its name and daily rate
    const billItems: Array<{
      toolId: Types.ObjectId;
      toolName: string;
      dailyRate: number;
      quantity: number;
      returnedQuantity: number;
    }> = [];

    for (const [toolId, quantity] of mergedQuantities.entries()) {
      const tool = await this.toolsService.findOne(toolId).catch(() => null);
      if (!tool) {
        throw new NotFoundException(`Selected tool not found`);
      }
      if (!tool.isActive) {
        throw new BadRequestException(`Tool "${tool.name}" is inactive`);
      }

      billItems.push({
        toolId: tool._id,
        toolName: tool.name,
        dailyRate: tool.dailyRate,
        quantity,
        returnedQuantity: 0,
      });
    }

    const advanceAmount = Number((dto.advanceAmount ?? 0).toFixed(2));
    if (advanceAmount > 0 && !dto.advancePaymentMethod) {
      throw new BadRequestException(
        'Advance payment method (CASH or UPI) is required when advance amount is entered',
      );
    }

    const initialPayments =
      advanceAmount > 0 && dto.advancePaymentMethod
        ? [
            {
              _id: new Types.ObjectId(),
              amount: advanceAmount,
              method: dto.advancePaymentMethod,
              paidAt: rentedAt,
              note: 'Advance payment',
            },
          ]
        : [];

    const created = await this.billModel.create({
      billNo,
      customerName: dto.customerName.trim(),
      customerAddress: dto.customerAddress.trim(),
      mobileNumber: dto.mobileNumber.trim(),
      idCardType: dto.idCardType,
      idCardNumber: dto.idCardNumber?.trim() || '',
      rentedAt,
      items: billItems,
      returnEvents: [],
      payments: initialPayments,
      finalizedAmount: 0,
      paidAmount: advanceAmount,
      balanceDue: 0,
      returnStatus: ReturnStatus.PENDING,
      status: BillStatus.OPEN,
      closedAt: null,
      notes: dto.notes?.trim() || '',
    });

    return this.enrichBill(created, new Date());
  }

  async findAll(query: SearchBillsDto) {
    const filter: Record<string, unknown> = {};

    if (query.status && query.status !== 'ALL') {
      if (!Object.values(BillStatus).includes(query.status as BillStatus)) {
        throw new BadRequestException(`Invalid status filter: ${query.status}`);
      }
      filter.status = query.status;
    }

    if (query.search && query.search.trim()) {
      const escaped = this.escapeRegex(query.search.trim());
      filter.$or = [
        { billNo: { $regex: escaped, $options: 'i' } },
        { customerName: { $regex: escaped, $options: 'i' } },
        { mobileNumber: { $regex: escaped, $options: 'i' } },
      ];
    }

    if (query.createdFrom || query.createdTo) {
      const createdAtFilter: Record<string, Date> = {};
      if (query.createdFrom) {
        createdAtFilter.$gte = new Date(query.createdFrom);
      }
      if (query.createdTo) {
        createdAtFilter.$lte = new Date(query.createdTo);
      }
      filter.createdAt = createdAtFilter;
    }

    const asOfDate = query.asOf ? new Date(query.asOf) : new Date();
    const effectiveAsOf = Number.isNaN(asOfDate.getTime()) ? new Date() : asOfDate;

    const bills = await this.billModel
      .find(filter)
      .sort({ createdAt: -1 })
      .exec();

    return bills.map((bill) => this.enrichBill(bill, effectiveAsOf));
  }

  async findOne(id: string, asOf?: string) {
    const bill = await this.billModel.findById(id).exec();
    if (!bill) {
      throw new NotFoundException('Bill not found');
    }
    const asOfDate = asOf ? new Date(asOf) : new Date();
    const effectiveAsOf = Number.isNaN(asOfDate.getTime()) ? new Date() : asOfDate;
    return this.enrichBill(bill, effectiveAsOf);
  }

  async getDashboardStats() {
    const bills = await this.billModel.find().exec();
    const now = new Date();
    let openCount = 0;
    let partialCount = 0;
    let closedCount = 0;
    let totalRevenueCollected = 0;
    let totalOutstandingBalance = 0;
    let activeToolsOutCount = 0;

    for (const bill of bills) {
      if (bill.status === BillStatus.OPEN) openCount++;
      else if (bill.status === BillStatus.PARTIAL) partialCount++;
      else if (bill.status === BillStatus.CLOSED) closedCount++;

      totalRevenueCollected += bill.paidAmount;
      const enriched = this.enrichBill(bill, now);
      totalOutstandingBalance += enriched.summary.estimatedTotalDue;
      activeToolsOutCount += enriched.summary.totalRemainingQty;
    }

    return {
      totalBills: bills.length,
      openCount,
      partialCount,
      closedCount,
      activeToolsOutCount,
      totalRevenueCollected: Number(totalRevenueCollected.toFixed(2)),
      totalOutstandingBalance: Number(totalOutstandingBalance.toFixed(2)),
    };
  }

  /**
   * Handles both full and staggered item returns + optional payment collection in one atomic workflow.
   */
  async updateAndReturn(id: string, dto: UpdateBillReturnDto) {
    const bill = await this.billModel.findById(id).exec();
    if (!bill) {
      throw new NotFoundException('Bill not found');
    }

    if (bill.status === BillStatus.CLOSED) {
      throw new BadRequestException('This bill is already closed');
    }

    const returnedAt = dto.returnedAt ? new Date(dto.returnedAt) : new Date();
    if (Number.isNaN(returnedAt.getTime())) {
      throw new BadRequestException('Invalid return date/time');
    }

    if (returnedAt.getTime() < bill.rentedAt.getTime()) {
      throw new BadRequestException(
        'Return date and time cannot be earlier than rented date and time',
      );
    }

    const requestedReturns = dto.returns ?? [];
    const amountCollected = Number((dto.amountCollected ?? 0).toFixed(2));

    if (amountCollected > 0 && !dto.paymentMethod) {
      throw new BadRequestException(
        'Payment method (CASH or UPI) is required when collecting payment',
      );
    }

    if (requestedReturns.length === 0 && amountCollected <= 0) {
      throw new BadRequestException(
        'Select at least one tool to return or enter a payment amount',
      );
    }

    // Validate all requested item returns before mutating stock or bill
    const returnMap = new Map<string, number>();
    for (const r of requestedReturns) {
      returnMap.set(r.itemId, (returnMap.get(r.itemId) ?? 0) + r.quantity);
    }

    const rules = this.getRentalRules();
    const duration = calculateRentalDuration(bill.rentedAt, returnedAt, rules);

    const validatedUpdates: Array<{
      itemIndex: number;
      qtyToReturn: number;
      lineAmount: number;
    }> = [];

    for (const [itemId, qtyToReturn] of returnMap.entries()) {
      const itemIndex = bill.items.findIndex(
        (item) => item._id.toString() === itemId,
      );
      if (itemIndex === -1) {
        throw new NotFoundException(`Bill item ${itemId} not found`);
      }
      const item = bill.items[itemIndex];
      const remainingQty = item.quantity - item.returnedQuantity;
      if (qtyToReturn > remainingQty) {
        throw new BadRequestException(
          `Cannot return ${qtyToReturn} unit(s) of "${item.toolName}". Only ${remainingQty} remaining out.`,
        );
      }
      const lineAmount = calculateLineAmount(
        duration.billedDays,
        qtyToReturn,
        item.dailyRate,
      );
      validatedUpdates.push({ itemIndex, qtyToReturn, lineAmount });
    }

    const addedFinalizedAmount = validatedUpdates.reduce(
      (sum, entry) => sum + entry.lineAmount,
      0,
    );
    const projectedFinalizedAmount = Number(
      (bill.finalizedAmount + addedFinalizedAmount).toFixed(2),
    );

    // Estimate remaining unreturned tools amount as of returnedAt
    let projectedOngoingAmount = 0;
    for (let i = 0; i < bill.items.length; i++) {
      const item = bill.items[i];
      const returningNow =
        validatedUpdates.find((u) => u.itemIndex === i)?.qtyToReturn ?? 0;
      const remainingAfter = item.quantity - item.returnedQuantity - returningNow;
      if (remainingAfter > 0) {
        projectedOngoingAmount += calculateLineAmount(
          duration.billedDays,
          remainingAfter,
          item.dailyRate,
        );
      }
    }

    const allReturnedAfter = bill.items.every((item, index) => {
      const returningNow =
        validatedUpdates.find((u) => u.itemIndex === index)?.qtyToReturn ?? 0;
      return item.returnedQuantity + returningNow >= item.quantity;
    });

    const maxAllowedPayment = allReturnedAfter
      ? Math.max(0, Number((projectedFinalizedAmount - bill.paidAmount).toFixed(2)))
      : Math.max(
          0,
          Number(
            (
              projectedFinalizedAmount +
              projectedOngoingAmount -
              bill.paidAmount
            ).toFixed(2),
          ),
        );

    if (amountCollected > maxAllowedPayment + 0.01) {
      throw new BadRequestException(
        `Collected amount (${amountCollected}) exceeds maximum payable balance (${maxAllowedPayment})`,
      );
    }

    // Apply item returns
    for (const update of validatedUpdates) {
      const item = bill.items[update.itemIndex];
      item.returnedQuantity += update.qtyToReturn;
      bill.returnEvents.push({
        _id: new Types.ObjectId(),
        itemId: item._id,
        toolId: item.toolId,
        toolName: item.toolName,
        quantityReturned: update.qtyToReturn,
        rentedAt: bill.rentedAt,
        returnedAt,
        elapsedHours: duration.elapsedHours,
        daysCharged: duration.billedDays,
        dailyRate: item.dailyRate,
        lineAmount: update.lineAmount,
      });
    }

    if (amountCollected > 0 && dto.paymentMethod) {
      bill.payments.push({
        _id: new Types.ObjectId(),
        amount: amountCollected,
        method: dto.paymentMethod,
        paidAt: returnedAt,
        note:
          dto.paymentNote?.trim() ||
          (validatedUpdates.length > 0
            ? 'Payment on tool return'
            : 'Balance settlement payment'),
      });
    }

    this.recomputeBillState(bill, returnedAt);
    await bill.save();

    return this.enrichBill(bill, new Date());
  }

  /**
   * Records a subsequent payment (Cash or UPI) on an OPEN or PARTIAL bill.
   */
  async addPayment(id: string, dto: AddPaymentDto) {
    const bill = await this.billModel.findById(id).exec();
    if (!bill) {
      throw new NotFoundException('Bill not found');
    }

    if (bill.status === BillStatus.CLOSED) {
      throw new BadRequestException('This bill is already closed');
    }

    const paidAt = dto.paidAt ? new Date(dto.paidAt) : new Date();
    if (Number.isNaN(paidAt.getTime())) {
      throw new BadRequestException('Invalid payment date/time');
    }

    const enriched = this.enrichBill(bill, paidAt);
    const maxPayable =
      bill.returnStatus === ReturnStatus.ALL_RETURNED
        ? enriched.summary.balanceDueOnFinalized
        : enriched.summary.estimatedTotalDue;

    if (dto.amount > maxPayable + 0.01) {
      throw new BadRequestException(
        `Payment amount (${dto.amount}) exceeds balance due (${maxPayable})`,
      );
    }

    bill.payments.push({
      _id: new Types.ObjectId(),
      amount: Number(dto.amount.toFixed(2)),
      method: dto.method as PaymentMethod,
      paidAt,
      note: dto.note?.trim() || 'Subsequent payment',
    });

    this.recomputeBillState(bill, paidAt);
    await bill.save();

    return this.enrichBill(bill, new Date());
  }

  /**
   * Updates an existing payment record (amount, method, date, or note) and recomputes bill status.
   */
  async updatePayment(id: string, paymentId: string, dto: UpdatePaymentDto) {
    const bill = await this.billModel.findById(id).exec();
    if (!bill) {
      throw new NotFoundException('Bill not found');
    }

    const payment = bill.payments.find((p) => p._id.toString() === paymentId);
    if (!payment) {
      throw new NotFoundException('Payment record not found');
    }

    const nextAmount =
      dto.amount !== undefined ? Number(dto.amount.toFixed(2)) : payment.amount;

    const otherPaid = bill.payments
      .filter((p) => p._id.toString() !== paymentId)
      .reduce((sum, p) => sum + p.amount, 0);
    const projectedTotalPaid = Number((otherPaid + nextAmount).toFixed(2));

    if (
      bill.returnStatus === ReturnStatus.ALL_RETURNED &&
      nextAmount > payment.amount &&
      projectedTotalPaid > bill.finalizedAmount + 0.01
    ) {
      throw new BadRequestException(
        `Updated total paid (${projectedTotalPaid}) exceeds finalized bill amount (${bill.finalizedAmount})`,
      );
    }

    if (dto.paidAt !== undefined) {
      const parsedPaidAt = new Date(dto.paidAt);
      if (Number.isNaN(parsedPaidAt.getTime())) {
        throw new BadRequestException('Invalid payment date/time');
      }
      payment.paidAt = parsedPaidAt;
    }

    payment.amount = nextAmount;
    if (dto.method !== undefined) {
      payment.method = dto.method;
    }
    if (dto.note !== undefined) {
      payment.note = dto.note.trim();
    }

    this.recomputeBillState(bill, payment.paidAt);
    await bill.save();

    return this.enrichBill(bill, new Date());
  }

  /**
   * Removes an existing payment record and recomputes bill status.
   */
  async deletePayment(id: string, paymentId: string) {
    const bill = await this.billModel.findById(id).exec();
    if (!bill) {
      throw new NotFoundException('Bill not found');
    }

    const originalLen = bill.payments.length;
    bill.payments = bill.payments.filter(
      (p) => p._id.toString() !== paymentId,
    );

    if (bill.payments.length === originalLen) {
      throw new NotFoundException('Payment record not found');
    }

    this.recomputeBillState(bill, new Date());
    await bill.save();

    return this.enrichBill(bill, new Date());
  }

  private recomputeBillState(bill: BillDocument, actionDate: Date): void {
    const finalizedAmount = bill.returnEvents.reduce(
      (sum, ev) => sum + ev.lineAmount,
      0,
    );
    const paidAmount = bill.payments.reduce((sum, p) => sum + p.amount, 0);

    bill.finalizedAmount = Number(finalizedAmount.toFixed(2));
    bill.paidAmount = Number(paidAmount.toFixed(2));
    bill.balanceDue = Number(
      Math.max(0, bill.finalizedAmount - bill.paidAmount).toFixed(2),
    );

    const totalQty = bill.items.reduce((sum, item) => sum + item.quantity, 0);
    const returnedQty = bill.items.reduce(
      (sum, item) => sum + item.returnedQuantity,
      0,
    );

    if (returnedQty === 0) {
      bill.returnStatus = ReturnStatus.PENDING;
    } else if (returnedQty < totalQty) {
      bill.returnStatus = ReturnStatus.PARTIALLY_RETURNED;
    } else {
      bill.returnStatus = ReturnStatus.ALL_RETURNED;
    }

    if (bill.returnStatus !== ReturnStatus.ALL_RETURNED) {
      bill.status = BillStatus.OPEN;
      bill.closedAt = null;
    } else if (bill.balanceDue <= 0.009) {
      bill.balanceDue = 0;
      bill.status = BillStatus.CLOSED;
      bill.closedAt = bill.closedAt ?? actionDate;
    } else {
      bill.status = BillStatus.PARTIAL;
      bill.closedAt = null;
    }
  }

  private enrichBill(bill: BillDocument, asOfDate: Date) {
    const effectiveAsOf =
      asOfDate.getTime() < bill.rentedAt.getTime() ? bill.rentedAt : asOfDate;
    const rules = this.getRentalRules();
    const duration = calculateRentalDuration(
      bill.rentedAt,
      effectiveAsOf,
      rules,
    );

    let totalRentedQty = 0;
    let totalReturnedQty = 0;
    let ongoingEstimatedAmount = 0;

    const enrichedItems = bill.items.map((item) => {
      const remainingQuantity = item.quantity - item.returnedQuantity;
      totalRentedQty += item.quantity;
      totalReturnedQty += item.returnedQuantity;

      const itemOngoingAmount =
        remainingQuantity > 0
          ? calculateLineAmount(
              duration.billedDays,
              remainingQuantity,
              item.dailyRate,
            )
          : 0;
      ongoingEstimatedAmount += itemOngoingAmount;

      const finalizedReturnedAmount = bill.returnEvents
        .filter((ev) => ev.itemId.toString() === item._id.toString())
        .reduce((sum, ev) => sum + ev.lineAmount, 0);

      return {
        _id: item._id,
        toolId: item.toolId,
        toolName: item.toolName,
        dailyRate: item.dailyRate,
        quantity: item.quantity,
        returnedQuantity: item.returnedQuantity,
        remainingQuantity,
        ongoingDays: remainingQuantity > 0 ? duration.billedDays : 0,
        ongoingEstimatedAmount: Number(itemOngoingAmount.toFixed(2)),
        finalizedReturnedAmount: Number(finalizedReturnedAmount.toFixed(2)),
      };
    });

    const totalRemainingQty = totalRentedQty - totalReturnedQty;
    const totalEstimatedBillAmount = Number(
      (bill.finalizedAmount + ongoingEstimatedAmount).toFixed(2),
    );
    const balanceDueOnFinalized = Number(
      Math.max(0, bill.finalizedAmount - bill.paidAmount).toFixed(2),
    );
    const estimatedTotalDue = Number(
      Math.max(0, totalEstimatedBillAmount - bill.paidAmount).toFixed(2),
    );

    const raw = bill.toObject();

    return {
      ...raw,
      items: enrichedItems,
      summary: {
        asOf: effectiveAsOf.toISOString(),
        elapsedMs: duration.elapsedMs,
        elapsedHours: duration.elapsedHours,
        currentBilledDays: duration.billedDays,
        humanDuration: duration.humanDuration,
        totalRentedQty,
        totalReturnedQty,
        totalRemainingQty,
        finalizedAmount: bill.finalizedAmount,
        ongoingEstimatedAmount: Number(ongoingEstimatedAmount.toFixed(2)),
        totalEstimatedBillAmount,
        paidAmount: bill.paidAmount,
        balanceDueOnFinalized,
        estimatedTotalDue,
      },
    };
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
