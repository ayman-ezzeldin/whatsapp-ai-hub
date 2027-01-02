import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ChatService } from '../chat/chat.service';
import { RedisService } from '../redis/redis.service';
import { VoiceService } from '../whatsapp/voice.service';

type TelegramUpdate = {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number; first_name?: string; last_name?: string; username?: string };
    text?: string;
    voice?: { file_id: string; mime_type?: string };
  };
};

@Injectable()
export class TelegramService implements OnModuleInit, OnModuleDestroy {
  private running = false;
  private offset = 0;

  constructor(
    @Inject(ChatService) private readonly chat: ChatService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(VoiceService) private readonly voice: VoiceService
  ) {}

  private get token(): string | null {
    const t = process.env.TELEGRAM_BOT_TOKEN?.trim();
    return t && t !== 'your_telegram_bot_token' ? t : null;
  }

  isConfigured(): boolean {
    return Boolean(this.token);
  }

  onModuleInit() {
    if (!this.token) {
      console.log('[Telegram] TELEGRAM_BOT_TOKEN not set yet (Long Polling disabled).');
      return;
    }
    this.running = true;
    console.log('[Telegram] Starting Long Polling (no cloudflared needed!)...');
    void this.pollLoop();
  }

  onModuleDestroy() {
    this.running = false;
  }

  async sendMessage(chatId: string | number, text: string): Promise<boolean> {
    if (!this.token) return false;
    try {
      const res = await fetch(`https://api.telegram.org/bot${this.token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text }),
      });
      if (!res.ok) {
        const err = await res.text();
        console.error('[Telegram] sendMessage failed:', res.status, err);
        return false;
      }
      return true;
    } catch (err) {
      console.error('[Telegram] sendMessage error:', err instanceof Error ? err.message : err);
      return false;
    }
  }

  private async downloadVoice(fileId: string): Promise<Buffer | null> {
    if (!this.token) return null;
    const infoRes = await fetch(`https://api.telegram.org/bot${this.token}/getFile?file_id=${fileId}`);
    const infoJson = (await infoRes.json()) as { ok?: boolean; result?: { file_path?: string } };
    const filePath = infoJson.result?.file_path;
    if (!infoRes.ok || !filePath) return null;

    const fileRes = await fetch(`https://api.telegram.org/file/bot${this.token}/${filePath}`);
    if (!fileRes.ok) return null;
    return Buffer.from(await fileRes.arrayBuffer());
  }

  private async pollLoop() {
    while (this.running && this.token) {
      try {
        const res = await fetch(
          `https://api.telegram.org/bot${this.token}/getUpdates?timeout=25&offset=${this.offset}`
        );
        const data = (await res.json()) as { ok?: boolean; result?: TelegramUpdate[] };
        if (!res.ok || !data.ok || !Array.isArray(data.result)) {
          await new Promise((r) => setTimeout(r, 3000));
          continue;
        }

        for (const update of data.result) {
          this.offset = update.update_id + 1;
          await this.handleUpdate(update);
        }
      } catch (err) {
        if (!this.running) break;
        console.error('[Telegram] Polling error:', err instanceof Error ? err.message : err);
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  }

  private async handleUpdate(update: TelegramUpdate) {
    const msg = update.message;
    if (!msg) return;

    const externalMsgId = `tg:${msg.chat.id}:${msg.message_id}`;
    const isNew = await this.redis.tryClaimMessage(externalMsgId);
    if (!isNew) return;

    const chatId = String(msg.chat.id);
    const fullName = [msg.chat.first_name, msg.chat.last_name].filter(Boolean).join(' ').trim();
    const customerName = fullName || msg.chat.username || `TG-${chatId}`;

    let body: string | null = null;
    let mediaType = 'text';

    if (msg.text) {
      const trimmed = msg.text.trim();
      if (trimmed === '/start') {
        await this.sendMessage(
          chatId,
          'أهلاً بيك! أنا المساعد الذكي لخدمة العملاء. ابعتلي سؤالك نص أو فويس نوت، ولو حابب تكلم موظف قولي "عاوز أكلم موظف".'
        );
        return;
      }
      if (trimmed === '/myid') {
        await this.sendMessage(
          chatId,
          `Your Telegram Chat ID is: ${chatId}\nحطه في .env باسم ADMIN_TELEGRAM_CHAT_ID عشان توصلك إشعارات الطلبات فوراً!`
        );
        return;
      }
      body = trimmed;
    } else if (msg.voice?.file_id) {
      mediaType = 'audio';
      const audioBuffer = await this.downloadVoice(msg.voice.file_id);
      if (audioBuffer) {
        const transcript = await this.voice.transcribeAudioBuffer(
          audioBuffer,
          msg.voice.mime_type ?? 'audio/ogg',
          'ogg'
        );
        body = transcript ?? '[رسالة صوتية — أضف GROQ_API_KEY في .env لتحويلها لنص]';
      }
    }

    if (!body) return;

    try {
      const result = await this.chat.handleIncomingCustomerMessage({
        channel: 'telegram',
        externalId: chatId,
        customerName,
        body,
        mediaType,
        externalMessageId: externalMsgId,
      });

      if (result.aiMessage?.body) {
        await this.sendMessage(chatId, result.aiMessage.body);
      }
    } catch (err) {
      console.error('[Telegram] Failed to handle message:', err instanceof Error ? err.message : err);
    }
  }
}
