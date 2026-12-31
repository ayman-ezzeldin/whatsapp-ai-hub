import { Module } from '@nestjs/common';
import { DbModule } from './db/db.module';
import { RedisModule } from './redis/redis.module';
import { AuthModule } from './auth/auth.module';
import { ChatModule } from './chat/chat.module';
import { WhatsAppModule } from './whatsapp/whatsapp.module';
import { HealthController } from './health.controller';

@Module({
  imports: [DbModule, RedisModule, AuthModule, ChatModule, WhatsAppModule],
  controllers: [HealthController],
})
export class AppModule {}
