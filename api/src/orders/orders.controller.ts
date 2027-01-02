import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { OrdersService } from './orders.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

const UpdateStatusSchema = z.object({
  status: z.enum(['new', 'confirmed', 'cancelled']),
});

@UseGuards(JwtAuthGuard)
@Controller('orders')
export class OrdersController {
  constructor(@Inject(OrdersService) private readonly orders: OrdersService) {}

  @Get()
  async list() {
    return { orders: await this.orders.listOrders() };
  }

  @Patch(':id/status')
  async updateStatus(@Param('id') id: string, @Body() body: unknown) {
    const parsed = UpdateStatusSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Invalid status');
    return this.orders.updateStatus(id, parsed.data.status);
  }
}
