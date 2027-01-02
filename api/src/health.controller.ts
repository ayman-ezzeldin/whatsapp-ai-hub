import { Controller, Get, Inject } from '@nestjs/common';
import { DbService } from './db/db.service';
import { RedisService } from './redis/redis.service';
import { WhatsAppService } from './whatsapp/whatsapp.service';
import { TelegramService } from './telegram/telegram.service';

@Controller()
export class HealthController {
  constructor(
    @Inject(DbService) private readonly db: DbService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(WhatsAppService) private readonly whatsapp: WhatsAppService,
    @Inject(TelegramService) private readonly telegram: TelegramService
  ) {}

  @Get('health')
  async check() {
    const res = await this.db.query('SELECT 1 AS ok;');
    const redisConnected = await this.redis.ping();
    return {
      status: 'ok',
      service: 'whatsapp-ai-hub-api',
      step: 6,
      dbConnected: res.rows[0]?.ok === 1,
      redisConnected,
      whatsappConfigured: this.whatsapp.isConfigured(),
      telegramConfigured: this.telegram.isConfigured(),
      timestamp: new Date().toISOString(),
    };
  }
}
