import { Controller, Get, Inject } from '@nestjs/common';
import { DbService } from './db/db.service';

@Controller()
export class HealthController {
  constructor(@Inject(DbService) private readonly db: DbService) {}

  @Get('health')
  async check() {
    const res = await this.db.query('SELECT 1 AS ok;');
    return {
      status: 'ok',
      service: 'whatsapp-ai-hub-api',
      step: 3,
      dbConnected: res.rows[0]?.ok === 1,
      timestamp: new Date().toISOString(),
    };
  }
}
