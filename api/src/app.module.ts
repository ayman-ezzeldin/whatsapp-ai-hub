import { Module } from '@nestjs/common';
import { DbModule } from './db/db.module';
import { RedisModule } from './redis/redis.module';
import { AuthModule } from './auth/auth.module';
import { KnowledgeModule } from './knowledge/knowledge.module';
import { OrdersModule } from './orders/orders.module';
import { ChatModule } from './chat/chat.module';
import { WhatsAppModule } from './whatsapp/whatsapp.module';
import { TelegramModule } from './telegram/telegram.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { HealthController } from './health.controller';

@Module({
  imports: [
    DbModule,
    RedisModule,
    AuthModule,
    KnowledgeModule,
    OrdersModule,
    ChatModule,
    WhatsAppModule,
    TelegramModule,
    AnalyticsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
