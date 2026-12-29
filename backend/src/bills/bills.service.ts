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

    const paymentId =
      validatedUpdates.length > 0 || (amountCollected > 0 && dto.paymentMethod)
        ? new Types.ObjectId()
        : null;

    // Apply item returns
    for (const update of validatedUpdates) {
      const item = bill.items[update.itemIndex];
      item.returnedQuantity += update.qtyToReturn;
      bill.returnEvents.push({
        _id: new Types.ObjectId(),
        paymentId,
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

    if (paymentId) {
      bill.payments.push({
        _id: paymentId,
        amount: amountCollected,
        method: dto.paymentMethod ?? PaymentMethod.CASH,
        paidAt: returnedAt,
        note:
          dto.paymentNote?.trim() ||
          (validatedUpdates.length > 0
            ? amountCollected > 0
              ? 'Payment on tool return'
              : 'Tool returned (no payment)'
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
   * Updates an existing payment/return record (amount, method, date, note, and any tool returns marked in it)
   * and recomputes bill state. Also materializes legacy unlinked return groups (`unlinked_<ts>`).
   */
  async updatePayment(id: string, paymentId: string, dto: UpdatePaymentDto) {
    const bill = await this.billModel.findById(id).exec();
    if (!bill) {
      throw new NotFoundException('Bill not found');
    }

    const prevPaidAmount = bill.paidAmount;
    const prevFinalizedAmount = bill.finalizedAmount;
    const paymentReturnMap = this.resolvePaymentReturnMap(bill);

    let payment = bill.payments.find((p) => p._id.toString() === paymentId);
    let linkedReturnIdSet: Set<string>;

    if (!payment && paymentId.startsWith('unlinked_')) {
      const ts = Number(paymentId.slice('unlinked_'.length));
      if (Number.isNaN(ts)) {
        throw new NotFoundException('Return record not found');
      }
      const claimedIds = new Set<string>();
      for (const evIds of paymentReturnMap.values()) {
        for (const evId of evIds) {
          claimedIds.add(evId.toString());
        }
      }
      const unlinkedAtTs = bill.returnEvents.filter(
        (ev) =>
          !claimedIds.has(ev._id.toString()) && ev.returnedAt.getTime() === ts,
      );
      if (unlinkedAtTs.length === 0) {
        throw new NotFoundException('Return record not found');
      }

      bill.payments.push({
        _id: new Types.ObjectId(),
        amount: 0,
        method: dto.method ?? PaymentMethod.CASH,
        paidAt: new Date(ts),
        note: 'Tool returned (no payment)',
      });
      payment = bill.payments[bill.payments.length - 1];
      linkedReturnIdSet = new Set(unlinkedAtTs.map((ev) => ev._id.toString()));
    } else if (!payment) {
      throw new NotFoundException('Payment record not found');
    } else {
      linkedReturnIdSet = new Set(
        (paymentReturnMap.get(paymentId) ?? []).map((oid) => oid.toString()),
      );
    }

    let nextPaidAt = payment.paidAt;
    if (dto.paidAt !== undefined) {
      const parsedPaidAt = new Date(dto.paidAt);
      if (Number.isNaN(parsedPaidAt.getTime())) {
        throw new BadRequestException('Invalid payment date/time');
      }
      nextPaidAt = parsedPaidAt;
    }

    const nextAmount =
      dto.amount !== undefined ? Number(dto.amount.toFixed(2)) : payment.amount;

    const hasExplicitReturnsUpdate = dto.returns !== undefined;
    const hasLinkedReturns = linkedReturnIdSet.size > 0;
    let remainingReturnQtyAfterUpdate = 0;

    if (hasExplicitReturnsUpdate || hasLinkedReturns) {
      const existingLinkedEvents = bill.returnEvents.filter((ev) =>
        linkedReturnIdSet.has(ev._id.toString()),
      );
      const otherReturnEvents = bill.returnEvents.filter(
        (ev) => !linkedReturnIdSet.has(ev._id.toString()),
      );

      if (hasExplicitReturnsUpdate || dto.paidAt !== undefined) {
        const desiredQtyByItem = new Map<string, number>();

        if (hasExplicitReturnsUpdate && dto.returns) {
          for (const entry of dto.returns) {
            desiredQtyByItem.set(
              entry.itemId,
              (desiredQtyByItem.get(entry.itemId) ?? 0) + entry.quantity,
            );
          }
        } else {
          for (const ev of existingLinkedEvents) {
            const key = ev.itemId.toString();
            desiredQtyByItem.set(
              key,
              (desiredQtyByItem.get(key) ?? 0) + ev.quantityReturned,
            );
          }
        }

        const otherReturnedByItem = new Map<string, number>();
        for (const ev of otherReturnEvents) {
          const key = ev.itemId.toString();
          otherReturnedByItem.set(
            key,
            (otherReturnedByItem.get(key) ?? 0) + ev.quantityReturned,
          );
        }

        remainingReturnQtyAfterUpdate = Array.from(
          desiredQtyByItem.values(),
        ).reduce((sum, qty) => sum + qty, 0);

        if (
          remainingReturnQtyAfterUpdate > 0 &&
          nextPaidAt.getTime() < bill.rentedAt.getTime()
        ) {
          throw new BadRequestException(
            'Return date and time cannot be earlier than rented date and time',
          );
        }

        if (nextAmount <= 0 && remainingReturnQtyAfterUpdate === 0) {
          throw new BadRequestException(
            'Payment amount must be greater than 0 when no tool return is marked (use Delete to remove this record).',
          );
        }

        const rules = this.getRentalRules();
        const duration = calculateRentalDuration(
          bill.rentedAt,
          nextPaidAt.getTime() < bill.rentedAt.getTime()
            ? bill.rentedAt
            : nextPaidAt,
          rules,
        );

        const rebuiltLinkedEvents: typeof bill.returnEvents = [];
        for (const [itemId, desiredQty] of desiredQtyByItem.entries()) {
          const billItem = bill.items.find(
            (item) => item._id.toString() === itemId,
          );
          if (!billItem) {
            throw new NotFoundException(`Bill item ${itemId} not found`);
          }

          const otherQty = otherReturnedByItem.get(itemId) ?? 0;
          const maxEditable = billItem.quantity - otherQty;
          if (desiredQty > maxEditable) {
            throw new BadRequestException(
              `Cannot mark ${desiredQty} unit(s) of "${billItem.toolName}" returned. Only ${maxEditable} unit(s) available after other returns.`,
            );
          }

          if (desiredQty > 0) {
            const prevEvent = existingLinkedEvents.find(
              (ev) => ev.itemId.toString() === itemId,
            );
            rebuiltLinkedEvents.push({
              _id: prevEvent?._id ?? new Types.ObjectId(),
              paymentId: payment._id,
              itemId: billItem._id,
              toolId: billItem.toolId,
              toolName: billItem.toolName,
              quantityReturned: desiredQty,
              rentedAt: bill.rentedAt,
              returnedAt: nextPaidAt,
              elapsedHours: duration.elapsedHours,
              daysCharged: duration.billedDays,
              dailyRate: billItem.dailyRate,
              lineAmount: calculateLineAmount(
                duration.billedDays,
                desiredQty,
                billItem.dailyRate,
              ),
            });
          }
        }

        bill.returnEvents = [...otherReturnEvents, ...rebuiltLinkedEvents].sort(
          (a, b) => a.returnedAt.getTime() - b.returnedAt.getTime(),
        );

        for (const item of bill.items) {
          item.returnedQuantity = bill.returnEvents
            .filter((ev) => ev.itemId.toString() === item._id.toString())
            .reduce((sum, ev) => sum + ev.quantityReturned, 0);
        }
      } else {
        remainingReturnQtyAfterUpdate = existingLinkedEvents.reduce(
          (sum, ev) => sum + ev.quantityReturned,
          0,
        );
        if (nextAmount <= 0 && remainingReturnQtyAfterUpdate === 0) {
          throw new BadRequestException(
            'Payment amount must be greater than 0 when no tool return is marked (use Delete to remove this record).',
          );
        }
        // Persist explicit paymentId links on legacy return events when edited
        for (const ev of existingLinkedEvents) {
          ev.paymentId = payment._id;
        }
      }
    } else if (nextAmount <= 0) {
      throw new BadRequestException('Payment amount must be greater than 0.');
    }

    payment.amount = nextAmount;
    payment.paidAt = nextPaidAt;
    if (dto.method !== undefined) {
      payment.method = dto.method;
    }
    if (dto.note !== undefined) {
      payment.note = dto.note.trim();
    }

    this.recomputeBillState(bill, nextPaidAt);

    if (
      bill.returnStatus === ReturnStatus.ALL_RETURNED &&
      bill.paidAmount > bill.finalizedAmount + 0.009 &&
      (bill.paidAmount > prevPaidAmount + 0.009 ||
        bill.finalizedAmount < prevFinalizedAmount - 0.009 ||
        hasExplicitReturnsUpdate)
    ) {
      throw new BadRequestException(
        `Updated total paid (${bill.paidAmount}) exceeds finalized bill amount (${bill.finalizedAmount}). Please adjust the payment amount accordingly.`,
      );
    }

    await bill.save();

    return this.enrichBill(bill, new Date());
  }

  /**
   * Removes an existing payment/return record (and any tool returns linked to it)
   * and recomputes bill status.
   */
  async deletePayment(id: string, paymentId: string) {
    const bill = await this.billModel.findById(id).exec();
    if (!bill) {
      throw new NotFoundException('Bill not found');
    }

    const paymentReturnMap = this.resolvePaymentReturnMap(bill);

    if (paymentId.startsWith('unlinked_')) {
      const ts = Number(paymentId.slice('unlinked_'.length));
      if (Number.isNaN(ts)) {
        throw new NotFoundException('Return record not found');
      }
      const claimedIds = new Set<string>();
      for (const evIds of paymentReturnMap.values()) {
        for (const evId of evIds) {
          claimedIds.add(evId.toString());
        }
      }
      const toRemove = new Set(
        bill.returnEvents
          .filter(
            (ev) =>
              !claimedIds.has(ev._id.toString()) &&
              ev.returnedAt.getTime() === ts,
          )
          .map((ev) => ev._id.toString()),
      );
      if (toRemove.size === 0) {
        throw new NotFoundException('Return record not found');
      }
      bill.returnEvents = bill.returnEvents.filter(
        (ev) => !toRemove.has(ev._id.toString()),
      );
    } else {
      const originalLen = bill.payments.length;
      bill.payments = bill.payments.filter(
        (p) => p._id.toString() !== paymentId,
      );

      if (bill.payments.length === originalLen) {
        throw new NotFoundException('Payment record not found');
      }

      const linkedIds = new Set(
        (paymentReturnMap.get(paymentId) ?? []).map((oid) => oid.toString()),
      );
      if (linkedIds.size > 0) {
        bill.returnEvents = bill.returnEvents.filter(
          (ev) => !linkedIds.has(ev._id.toString()),
        );
      }
    }

    for (const item of bill.items) {
      item.returnedQuantity = bill.returnEvents
        .filter((ev) => ev.itemId.toString() === item._id.toString())
        .reduce((sum, ev) => sum + ev.quantityReturned, 0);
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

    const paymentReturnMap = this.resolvePaymentReturnMap(bill);
    const eventToPaymentMap = new Map<string, string>();
    for (const [pId, evIds] of paymentReturnMap.entries()) {
      for (const evId of evIds) {
        eventToPaymentMap.set(evId.toString(), pId);
      }
    }

    // Group any legacy unlinked return events (e.g. Rs.0 returns recorded earlier)
    const unlinkedByTs = new Map<number, typeof bill.returnEvents>();
    for (const ev of bill.returnEvents) {
      if (!eventToPaymentMap.has(ev._id.toString())) {
        const ts = ev.returnedAt.getTime();
        const group = unlinkedByTs.get(ts) ?? [];
        group.push(ev);
        unlinkedByTs.set(ts, group);
      }
    }

    const raw = bill.toObject();

    const syntheticReturnPayments = Array.from(unlinkedByTs.entries()).map(
      ([ts, events]) => {
        const syntheticId = `unlinked_${ts}`;
        for (const ev of events) {
          eventToPaymentMap.set(ev._id.toString(), syntheticId);
        }
        return {
          _id: syntheticId,
          amount: 0,
          method: PaymentMethod.CASH,
          paidAt: new Date(ts),
          note: 'Tool returned (no payment)',
          linkedReturnEventIds: events.map((ev) => ev._id.toString()),
        };
      },
    );

    const enrichedPayments = [
      ...raw.payments.map((p) => ({
        ...p,
        linkedReturnEventIds: (
          paymentReturnMap.get(p._id.toString()) ?? []
        ).map((oid) => oid.toString()),
      })),
      ...syntheticReturnPayments,
    ].sort(
      (a, b) => new Date(a.paidAt).getTime() - new Date(b.paidAt).getTime(),
    );

    return {
      ...raw,
      items: enrichedItems,
      returnEvents: raw.returnEvents.map((ev) => ({
        ...ev,
        paymentId:
          ev.paymentId?.toString() ??
          eventToPaymentMap.get(ev._id.toString()) ??
          null,
      })),
      payments: enrichedPayments,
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

  /**
   * Resolves which ReturnEvent documents belong to each PaymentRecord.
   * Uses explicit `ev.paymentId` first, and safely falls back to timestamp + note/amount
   * matching only for legacy return events created before `paymentId` existed (`ev.paymentId === undefined`).
   */
  private resolvePaymentReturnMap(
    bill: BillDocument,
  ): Map<string, Types.ObjectId[]> {
    const map = new Map<string, Types.ObjectId[]>();
    for (const p of bill.payments) {
      map.set(p._id.toString(), []);
    }

    const paymentIdSet = new Set(bill.payments.map((p) => p._id.toString()));
    const legacyUnlinkedByTs = new Map<number, typeof bill.returnEvents>();

    for (const ev of bill.returnEvents) {
      if (ev.paymentId) {
        const key = ev.paymentId.toString();
        if (paymentIdSet.has(key)) {
          map.get(key)!.push(ev._id);
        }
      } else if (ev.paymentId === undefined) {
        const ts = ev.returnedAt.getTime();
        const list = legacyUnlinkedByTs.get(ts) ?? [];
        list.push(ev);
        legacyUnlinkedByTs.set(ts, list);
      }
    }

    const nonReturnNotes = new Set([
      'Advance payment',
      'Subsequent payment',
      'Balance settlement payment',
      'Payment collected without tool return',
      'Partial bill settlement',
    ]);

    for (const [ts, eventsAtTs] of legacyUnlinkedByTs.entries()) {
      const candidates = bill.payments.filter(
        (p) =>
          p.paidAt.getTime() === ts &&
          (map.get(p._id.toString())?.length ?? 0) === 0 &&
          !nonReturnNotes.has((p.note || '').trim()),
      );

      if (candidates.length === 0) {
        continue;
      }

      if (candidates.length === 1) {
        map.get(candidates[0]._id.toString())!.push(...eventsAtTs.map((e) => e._id));
        continue;
      }

      let pool = [...eventsAtTs];
      const unmatchedCandidates: typeof candidates = [];

      for (const candidate of candidates) {
        const matched = this.findSubsetMatchingAmount(pool, candidate.amount);
        if (matched) {
          const matchedSet = new Set(matched.map((e) => e._id.toString()));
          map
            .get(candidate._id.toString())!
            .push(...matched.map((e) => e._id));
          pool = pool.filter((e) => !matchedSet.has(e._id.toString()));
        } else {
          unmatchedCandidates.push(candidate);
        }
      }

      if (unmatchedCandidates.length > 0 && pool.length > 0) {
        unmatchedCandidates.forEach((candidate, idx) => {
          if (idx === unmatchedCandidates.length - 1) {
            map.get(candidate._id.toString())!.push(...pool.map((e) => e._id));
            pool = [];
          } else if (pool.length > 0) {
            const first = pool.shift()!;
            map.get(candidate._id.toString())!.push(first._id);
          }
        });
      }
    }

    return map;
  }

  private findSubsetMatchingAmount<T extends { lineAmount: number }>(
    events: T[],
    targetAmount: number,
  ): T[] | null {
    if (events.length === 0 || events.length > 20) return null;

    const dfs = (index: number, sum: number, chosen: T[]): T[] | null => {
      if (chosen.length > 0 && Math.abs(sum - targetAmount) <= 0.01) {
        return chosen;
      }
      if (index >= events.length || sum > targetAmount + 0.01) {
        return null;
      }
      const take = dfs(
        index + 1,
        sum + events[index].lineAmount,
        [...chosen, events[index]],
      );
      if (take) return take;
      return dfs(index + 1, sum, chosen);
    };

    return dfs(0, 0, []);
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
