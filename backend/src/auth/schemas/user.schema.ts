import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type UserDocument = HydratedDocument<User>;

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, trim: true })
  fullName!: string;

  @Prop({ required: true, trim: true, lowercase: true, unique: true, index: true })
  username!: string;

  @Prop({ required: true })
  pinHash!: string;
}

export const UserSchema = SchemaFactory.createForClass(User);
