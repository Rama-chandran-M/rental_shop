import { IsDateString, IsOptional, IsString } from 'class-validator';

export class SearchBillsDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsDateString()
  asOf?: string;
}
