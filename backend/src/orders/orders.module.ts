import { Module } from '@nestjs/common';
import { AdminOrdersController } from './admin-orders.controller';
import { CompanyController } from './company.controller';
import { DispatchService } from './dispatch.service';
import { DriverController } from './driver.controller';
import { OrdersService } from './orders.service';

@Module({
  controllers: [CompanyController, DriverController, AdminOrdersController],
  providers: [OrdersService, DispatchService],
})
export class OrdersModule {}
