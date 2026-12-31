import { Module } from '@nestjs/common';
import { EventsGateway } from './events.gateway';
import { ChatService } from './chat.service';
import { ChatController } from './chat.controller';

@Module({
  controllers: [ChatController],
  providers: [EventsGateway, ChatService],
  exports: [ChatService, EventsGateway],
})
export class ChatModule {}
