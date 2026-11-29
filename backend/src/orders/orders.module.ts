import { Module } from '@nestjs/common';
import { AdminOrdersController } from './admin-orders.controller';
import { CompanyController } from './company.controller';
import { DispatchService } from './dispatch.service';
import { DriverController } from './driver.controller';
import { DriverIdleService } from './driver-idle.service';
import { OrdersService } from './orders.service';

@Module({
  controllers: [CompanyController, DriverController, AdminOrdersController],
  providers: [OrdersService, DispatchService, DriverIdleService],
})
export class OrdersModule {}
