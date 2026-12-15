import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';
import { IdCardType } from '../../common/enums/id-card-type.enum';

export class CreateBillItemDto {
  @IsMongoId()
  toolId!: string;

  @IsInt()
  @Min(1)
  quantity: number = 1;
}

export class CreateBillDto {
  @IsOptional()
  @IsString()
  billNo?: string;

  @IsString()
  @IsNotEmpty()
  customerName!: string;

  @IsString()
  @IsNotEmpty()
  customerAddress!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{10}$/, {
    message: 'Mobile number must be exactly 10 digits',
  })
  mobileNumber!: string;

  @IsEnum(IdCardType)
  idCardType!: IdCardType;

  @IsOptional()
  @IsString()
  idCardNumber?: string;

  @IsOptional()
  @IsDateString()
  rentedAt?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateBillItemDto)
  items!: CreateBillItemDto[];

  @IsOptional()
  @IsString()
  notes?: string;
}
