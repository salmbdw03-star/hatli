import { Module } from '@nestjs/common';
import { MonthlyFeeService } from './monthly-fee.service';

@Module({ providers: [MonthlyFeeService] })
export class BillingModule {}
