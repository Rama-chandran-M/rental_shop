import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { BillsService } from './bills.service';
import { AddPaymentDto } from './dto/add-payment.dto';
import { CreateBillDto } from './dto/create-bill.dto';
import { SearchBillsDto } from './dto/search-bills.dto';
import { UpdateBillReturnDto } from './dto/update-bill.dto';
import { UpdatePaymentDto } from './dto/update-payment.dto';

@UseGuards(JwtAuthGuard)
@Controller('bills')
export class BillsController {
  constructor(private readonly billsService: BillsService) {}

  @Get('next-bill-no')
  previewNextBillNo(@Query('date') date?: string) {
    const refDate = date ? new Date(date) : new Date();
    const validDate = Number.isNaN(refDate.getTime()) ? new Date() : refDate;
    return this.billsService.previewNextBillNo(validDate);
  }

  @Get('stats')
  getStats() {
    return this.billsService.getDashboardStats();
  }

  @Post()
  create(@Body() dto: CreateBillDto) {
    return this.billsService.create(dto);
  }

  @Get()
  findAll(@Query() query: SearchBillsDto) {
    return this.billsService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Query('asOf') asOf?: string) {
    return this.billsService.findOne(id, asOf);
  }

  @Post(':id/return')
  updateAndReturn(
    @Param('id') id: string,
    @Body() dto: UpdateBillReturnDto,
  ) {
    return this.billsService.updateAndReturn(id, dto);
  }

  @Post(':id/payments')
  addPayment(@Param('id') id: string, @Body() dto: AddPaymentDto) {
    return this.billsService.addPayment(id, dto);
  }

  @Patch(':id/payments/:paymentId')
  updatePayment(
    @Param('id') id: string,
    @Param('paymentId') paymentId: string,
    @Body() dto: UpdatePaymentDto,
  ) {
    return this.billsService.updatePayment(id, paymentId, dto);
  }

  @Delete(':id/payments/:paymentId')
  deletePayment(
    @Param('id') id: string,
    @Param('paymentId') paymentId: string,
  ) {
    return this.billsService.deletePayment(id, paymentId);
  }
}
