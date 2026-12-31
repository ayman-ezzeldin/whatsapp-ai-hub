import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly client: Redis;

  constructor() {
    const url = process.env.REDIS_URL ?? 'redis://localhost:6379';
    this.client = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 2 });
  }

  async onModuleInit() {
    try {
      await this.client.connect();
      console.log('[Redis] Connected successfully.');
    } catch (err) {
      console.error('[Redis] Connection failed:', err instanceof Error ? err.message : err);
    }
  }

  async onModuleDestroy() {
    await this.client.quit().catch(() => {});
  }

  async ping(): Promise<boolean> {
    try {
      return (await this.client.ping()) === 'PONG';
    } catch {
      return false;
    }
  }

  // Idempotency: يرجّع true أول مرة نشوف فيها messageId، وfalse لو Meta بعتت نفس الرسالة مرتين!
  async tryClaimMessage(externalMessageId: string, ttlSeconds = 86400): Promise<boolean> {
    try {
      const result = await this.client.set(`wa:seen:${externalMessageId}`, '1', 'EX', ttlSeconds, 'NX');
      return result === 'OK';
    } catch {
      // لو Redis واقع مؤقتاً منسمحش بضياع رسالة العميل
      return true;
    }
  }
}
