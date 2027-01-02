import { Module } from '@nestjs/common';
import { DbModule } from './db/db.module';
import { RedisModule } from './redis/redis.module';
import { AuthModule } from './auth/auth.module';
import { KnowledgeModule } from './knowledge/knowledge.module';
import { ChatModule } from './chat/chat.module';
import { WhatsAppModule } from './whatsapp/whatsapp.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { HealthController } from './health.controller';

@Module({
  imports: [
    DbModule,
    RedisModule,
    AuthModule,
    KnowledgeModule,
    ChatModule,
    WhatsAppModule,
    AnalyticsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
