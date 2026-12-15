import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaymentMethod } from '../../common/enums/payment-method.enum';

export class ReturnItemInputDto {
  @IsMongoId()
  itemId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;
}

export class UpdateBillReturnDto {
  @IsOptional()
  @IsDateString()
  returnedAt?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReturnItemInputDto)
  returns?: ReturnItemInputDto[];

  @IsNumber()
  @Min(0)
  amountCollected: number = 0;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @IsOptional()
  @IsString()
  paymentNote?: string;
}
