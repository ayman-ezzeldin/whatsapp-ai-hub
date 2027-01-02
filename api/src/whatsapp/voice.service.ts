import { Injectable } from '@nestjs/common';

@Injectable()
export class VoiceService {
  private readonly graphVersion = 'v22.0';

  isGroqConfigured(): boolean {
    const key = process.env.GROQ_API_KEY?.trim();
    return Boolean(key && key !== 'your_groq_api_key');
  }

  // دالة مشتركة لتحويل أي ملف صوتي (WhatsApp أو Telegram) إلى نص عربي عبر Groq Whisper
  async transcribeAudioBuffer(
    audioBuffer: Buffer,
    mimeType = 'audio/ogg',
    ext = 'ogg'
  ): Promise<string | null> {
    if (!this.isGroqConfigured()) {
      console.log('[Voice] GROQ_API_KEY not configured yet. Cannot transcribe audio.');
      return null;
    }

    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(audioBuffer)], { type: mimeType }), `voice.${ext}`);
    form.append('model', 'whisper-large-v3-turbo');
    form.append('language', 'ar');

    const groqRes = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY!.trim()}` },
      body: form,
    });
    const groqJson = (await groqRes.json()) as { text?: string; error?: { message: string } };
    if (!groqRes.ok || !groqJson.text) {
      console.error('[Voice] Groq Whisper error:', groqJson.error?.message ?? groqJson);
      return null;
    }

    return groqJson.text.trim();
  }

  // تحميل الفويس نوت من Meta WhatsApp وتحويله لنص
  async transcribeWhatsAppAudio(mediaId: string): Promise<string | null> {
    if (!this.isGroqConfigured()) {
      console.log('[Voice] GROQ_API_KEY not configured yet.');
      return null;
    }

    const waToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
    if (!waToken) {
      console.log('[Voice] WHATSAPP_ACCESS_TOKEN not configured yet.');
      return null;
    }

    const metaRes = await fetch(`https://graph.facebook.com/${this.graphVersion}/${mediaId}`, {
      headers: { Authorization: `Bearer ${waToken}` },
    });
    const metaJson = (await metaRes.json()) as { url?: string; mime_type?: string };
    if (!metaRes.ok || !metaJson.url) {
      console.error('[Voice] Failed to fetch WhatsApp media URL:', metaJson);
      return null;
    }

    const audioRes = await fetch(metaJson.url, {
      headers: { Authorization: `Bearer ${waToken}` },
    });
    if (!audioRes.ok) {
      console.error('[Voice] Failed to download audio bytes:', audioRes.status);
      return null;
    }
    const audioBuffer = Buffer.from(await audioRes.arrayBuffer());
    const mimeType = metaJson.mime_type ?? 'audio/ogg';
    const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('mpeg') ? 'mp3' : 'ogg';

    const text = await this.transcribeAudioBuffer(audioBuffer, mimeType, ext);
    if (text) console.log(`[Voice] Transcribed WhatsApp audio (${mediaId}): "${text}"`);
    return text;
  }
}
