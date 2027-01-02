import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { DbService } from '../db/db.service';
import type { TelegramService } from '../telegram/telegram.service';

export type OrderStatus = 'new' | 'confirmed' | 'cancelled';

export type OrderRow = {
  id: string;
  conversation_id: string | null;
  product_name: string;
  quantity: number;
  customer_name: string;
  phone: string;
  address: string;
  status: OrderStatus;
  created_at: string;
};

@Injectable()
export class OrdersService {
  constructor(
    @Inject(DbService) private readonly db: DbService,
    @Inject(ModuleRef) private readonly moduleRef: ModuleRef
  ) {}

  async listOrders(): Promise<OrderRow[]> {
    const res = await this.db.query<OrderRow>(
      'SELECT * FROM orders ORDER BY created_at DESC;'
    );
    return res.rows;
  }

  async createOrder(input: {
    conversationId: string;
    productName: string;
    quantity: number;
    customerName: string;
    phone: string;
    address: string;
    userMessagesText: string;
  }) {
    const cleanName = input.customerName.trim();
    const cleanPhone = input.phone.trim();
    const cleanAddress = input.address.trim();
    const normalizedUser = input.userMessagesText.toLowerCase();

    // Guardrail 1: الاسم لازم يكون مكتوب فعلاً من العميل
    const nameWords = cleanName.toLowerCase().split(/\s+/).filter((w) => w.length >= 2);
    const nameProvided =
      cleanName.length >= 2 &&
      nameWords.length > 0 &&
      nameWords.some((w) => normalizedUser.includes(w));
    if (!nameProvided) {
      return {
        success: false,
        error: 'Missing real customerName: the customer did NOT provide their name yet. Ask them for their name.',
      };
    }

    // Guardrail 2: رقم الموبايل لازم يكون مكتوب فعلاً من العميل
    const phoneDigits = cleanPhone.replace(/\D/g, '');
    const userDigits = input.userMessagesText.replace(/\D/g, '');
    if (phoneDigits.length < 8 || !userDigits.includes(phoneDigits)) {
      return {
        success: false,
        error: 'Missing real phone: the customer did NOT provide a valid phone number yet. Ask them for their phone.',
      };
    }

    if (cleanAddress.length < 3) {
      return {
        success: false,
        error: 'Missing delivery address: ask the customer for their city/address.',
      };
    }

    const id = `ORD-${Date.now().toString().slice(-5)}`;
    const qty = Math.max(1, Math.floor(Number(input.quantity) || 1));

    const res = await this.db.query<OrderRow>(
      `INSERT INTO orders (id, conversation_id, product_name, quantity, customer_name, phone, address, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'new')
       RETURNING *;`,
      [id, input.conversationId, input.productName.trim(), qty, cleanName, cleanPhone, cleanAddress]
    );
    const order = res.rows[0];

    // إرسال إشعار فوري للأدمن على Telegram (لو ADMIN_TELEGRAM_CHAT_ID متعرّف في .env)
    void this.notifyAdminTelegram(order, 'new');

    return { success: true, order };
  }

  async updateStatus(id: string, status: OrderStatus) {
    const res = await this.db.query<OrderRow>(
      'UPDATE orders SET status = $2 WHERE id = $1 RETURNING *;',
      [id, status]
    );
    if (!res.rows[0]) throw new NotFoundException('الطلب غير موجود');
    const order = res.rows[0];
    if (status === 'confirmed') {
      void this.notifyAdminTelegram(order, 'confirmed');
    }
    return { order };
  }

  private async notifyAdminTelegram(order: OrderRow, event: 'new' | 'confirmed') {
    const adminChatId = process.env.ADMIN_TELEGRAM_CHAT_ID?.trim();
    if (!adminChatId) {
      console.log(`[Orders] Order ${order.id} (${event}). Set ADMIN_TELEGRAM_CHAT_ID in .env for instant Telegram alerts.`);
      return;
    }

    try {
      const { TelegramService: TgService } = await import('../telegram/telegram.service');
      const tg = this.moduleRef.get<TelegramService>(TgService, { strict: false });
      const title =
        event === 'confirmed' ? '✅ تم تأكيد طلب!' : '🛒 طلب جديد تم تسجيله!';
      const text = [
        title,
        `رقم الطلب: ${order.id}`,
        `المنتج: ${order.product_name} × ${order.quantity}`,
        `العميل: ${order.customer_name}`,
        `الموبايل: ${order.phone}`,
        `العنوان: ${order.address}`,
      ].join('\n');
      await tg?.sendMessage(adminChatId, text);
      console.log(`[Orders] Sent Telegram alert for ${order.id} (${event}) to admin (${adminChatId}).`);
    } catch (err) {
      console.error('[Orders] Failed to send admin Telegram alert:', err instanceof Error ? err.message : err);
    }
  }
}
