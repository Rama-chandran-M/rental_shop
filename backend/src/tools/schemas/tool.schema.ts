import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ToolDocument = HydratedDocument<Tool>;

@Schema({ timestamps: true })
export class Tool {
  @Prop({ required: true, trim: true, unique: true })
  name!: string;

  @Prop({ trim: true, default: 'General' })
  category!: string;

  @Prop({ required: true, min: 0 })
  dailyRate!: number;

  @Prop({ trim: true, default: '' })
  description!: string;

  @Prop({ default: true })
  isActive!: boolean;
}

export const ToolSchema = SchemaFactory.createForClass(Tool);
ToolSchema.index({ name: 'text', category: 'text' });
