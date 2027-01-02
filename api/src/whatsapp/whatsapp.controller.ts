import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Inject,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { WhatsAppService } from './whatsapp.service';
import { VoiceService } from './voice.service';
import { RedisService } from '../redis/redis.service';
import { ChatService } from '../chat/chat.service';

type MetaWebhookPayload = {
  object?: string;
  entry?: Array<{
    changes?: Array<{
      field?: string;
      value?: {
        contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
        messages?: Array<{
          id?: string;
          from?: string;
          type?: string;
          text?: { body?: string };
          audio?: { id?: string; mime_type?: string };
        }>;
      };
    }>;
  }>;
};

@Controller('webhooks/whatsapp')
export class WhatsAppController {
  constructor(
    @Inject(WhatsAppService) private readonly whatsapp: WhatsAppService,
    @Inject(VoiceService) private readonly voice: VoiceService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(ChatService) private readonly chat: ChatService
  ) {}

  // 1) تحقق Meta عند ربط Callback URL
  @Get()
  verifyWebhook(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string
  ) {
    const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN ?? 'my_verify_token_123';
    if (mode === 'subscribe' && token === verifyToken) {
      console.log('[WhatsApp] Webhook verified successfully!');
      return challenge;
    }
    throw new ForbiddenException('Invalid verify token');
  }

  // 2) استقبال رسائل العملاء من واتساب
  @Post()
  @HttpCode(200)
  receiveWebhook(
    @Req() req: { rawBody?: Buffer },
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Body() body: MetaWebhookPayload
  ) {
    if (!this.whatsapp.verifySignature(req.rawBody, signature)) {
      throw new ForbiddenException('Invalid webhook signature');
    }

    // نرد على Meta فوراً 200 OK عشان متعملش Timeout وتعيد الإرسال
    void this.processPayload(body);
    return 'EVENT_RECEIVED';
  }

  private async processPayload(body: MetaWebhookPayload) {
    if (body.object !== 'whatsapp_business_account') return;

    for (const entry of body.entry ?? []) {
      for (const change of entry.changes ?? []) {
        if (change.field !== 'messages') continue;
        const contacts = change.value?.contacts ?? [];
        const messages = change.value?.messages ?? [];

        for (const msg of messages) {
          const msgId = msg.id;
          const from = msg.from;
          if (!msgId || !from) continue;

          // حماية Idempotency عبر Redis
          const isFirstTime = await this.redis.tryClaimMessage(msgId);
          if (!isFirstTime) {
            console.log(`[WhatsApp] Ignored duplicate webhook message: ${msgId}`);
            continue;
          }

          const contact = contacts.find((c) => c.wa_id === from);
          const customerName = contact?.profile?.name ?? from;

          let messageText: string | null = null;
          let mediaType = 'text';

          if (msg.type === 'text' && msg.text?.body) {
            messageText = msg.text.body;
          } else if (msg.type === 'audio' && msg.audio?.id) {
            mediaType = 'audio';
            const transcript = await this.voice.transcribeWhatsAppAudio(msg.audio.id);
            messageText = transcript ?? '[رسالة صوتية — لم يتم تفعيل GROQ_API_KEY لتحويلها لنص]';
          }

          if (messageText) {
            try {
              const result = await this.chat.handleIncomingCustomerMessage({
                channel: 'whatsapp',
                externalId: from,
                customerName,
                body: messageText,
                mediaType,
                externalMessageId: msgId,
              });

              if (result.aiMessage?.body) {
                await this.whatsapp.sendTextMessage(from, result.aiMessage.body);
              }
            } catch (err) {
              console.error('[WhatsApp] Failed to process message:', err instanceof Error ? err.message : err);
            }
          }
        }
      }
    }
  }
}
