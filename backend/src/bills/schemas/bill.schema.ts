import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { IdCardType } from '../../common/enums/id-card-type.enum';
import { BillStatus, ReturnStatus } from '../../common/enums/bill-status.enum';
import { PaymentMethod } from '../../common/enums/payment-method.enum';

@Schema({ _id: true })
export class BillItem {
  _id!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Tool', required: true })
  toolId!: Types.ObjectId;

  @Prop({ required: true, trim: true })
  toolName!: string;

  @Prop({ required: true, min: 0 })
  dailyRate!: number;

  @Prop({ required: true, min: 1 })
  quantity!: number;

  @Prop({ required: true, min: 0, default: 0 })
  returnedQuantity!: number;
}

export const BillItemSchema = SchemaFactory.createForClass(BillItem);

@Schema({ _id: true })
export class ReturnEvent {
  _id!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  itemId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Tool', required: true })
  toolId!: Types.ObjectId;

  @Prop({ required: true, trim: true })
  toolName!: string;

  @Prop({ required: true, min: 1 })
  quantityReturned!: number;

  @Prop({ required: true })
  rentedAt!: Date;

  @Prop({ required: true })
  returnedAt!: Date;

  @Prop({ required: true, min: 0 })
  elapsedHours!: number;

  @Prop({ required: true, min: 1 })
  daysCharged!: number;

  @Prop({ required: true, min: 0 })
  dailyRate!: number;

  @Prop({ required: true, min: 0 })
  lineAmount!: number;

  @Prop({ type: Types.ObjectId, required: false })
  paymentId?: Types.ObjectId | null;
}

export const ReturnEventSchema = SchemaFactory.createForClass(ReturnEvent);

@Schema({ _id: true })
export class PaymentRecord {
  _id!: Types.ObjectId;

  @Prop({ required: true, min: 0 })
  amount!: number;

  @Prop({ required: true, enum: PaymentMethod })
  method!: PaymentMethod;

  @Prop({ required: true })
  paidAt!: Date;

  @Prop({ trim: true, default: '' })
  note!: string;
}

export const PaymentRecordSchema = SchemaFactory.createForClass(PaymentRecord);

export type BillDocument = HydratedDocument<Bill>;

@Schema({ timestamps: true })
export class Bill {
  @Prop({ required: true, unique: true, trim: true, uppercase: true })
  billNo!: string;

  @Prop({ required: true, trim: true, index: true })
  customerName!: string;

  @Prop({ required: true, trim: true })
  customerAddress!: string;

  @Prop({ required: true, trim: true, index: true })
  mobileNumber!: string;

  @Prop({ required: true, enum: IdCardType })
  idCardType!: IdCardType;

  @Prop({ trim: true, default: '' })
  idCardNumber!: string;

  @Prop({ required: true })
  rentedAt!: Date;

  @Prop({ type: [BillItemSchema], required: true })
  items!: BillItem[];

  @Prop({ type: [ReturnEventSchema], default: [] })
  returnEvents!: ReturnEvent[];

  @Prop({ type: [PaymentRecordSchema], default: [] })
  payments!: PaymentRecord[];

  @Prop({ required: true, min: 0, default: 0 })
  finalizedAmount!: number;

  @Prop({ required: true, min: 0, default: 0 })
  paidAmount!: number;

  @Prop({ required: true, min: 0, default: 0 })
  balanceDue!: number;

  @Prop({ required: true, enum: ReturnStatus, default: ReturnStatus.PENDING })
  returnStatus!: ReturnStatus;

  @Prop({ required: true, enum: BillStatus, default: BillStatus.OPEN, index: true })
  status!: BillStatus;

  @Prop({ type: Date, default: null })
  closedAt!: Date | null;

  @Prop({ trim: true, default: '' })
  notes!: string;
}

export const BillSchema = SchemaFactory.createForClass(Bill);
BillSchema.index({ billNo: 1, customerName: 1, mobileNumber: 1 });
