import { Global, Module } from '@nestjs/common';
import { WhatsAppService } from './whatsapp.service';
import { VoiceService } from './voice.service';
import { WhatsAppController } from './whatsapp.controller';
import { ChatModule } from '../chat/chat.module';

@Global()
@Module({
  imports: [ChatModule],
  controllers: [WhatsAppController],
  providers: [WhatsAppService, VoiceService],
  exports: [WhatsAppService, VoiceService],
})
export class WhatsAppModule {}
