import { Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';

@Injectable()
export class WhatsAppService {
  private readonly graphVersion = 'v22.0';

  isConfigured(): boolean {
    return Boolean(
      process.env.WHATSAPP_ACCESS_TOKEN?.trim() &&
        process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
    );
  }

  verifySignature(rawBody: Buffer | undefined, signatureHeader: string | undefined): boolean {
    const appSecret = process.env.WHATSAPP_APP_SECRET?.trim();
    if (!appSecret) return true; // في وضع التطوير المحلي لو مفيش App Secret
    if (!rawBody || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
      return false;
    }
    const expected = 'sha256=' + createHmac('sha256', appSecret).update(rawBody).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(signatureHeader);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  async sendTextMessage(toPhone: string, body: string): Promise<{ sent: boolean; id?: string }> {
    if (!this.isConfigured()) {
      console.log(`[WhatsApp] Not configured yet. Would send to ${toPhone}: ${body}`);
      return { sent: false };
    }

    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID!.trim();
    const token = process.env.WHATSAPP_ACCESS_TOKEN!.trim();

    const res = await fetch(`https://graph.facebook.com/${this.graphVersion}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: toPhone,
        type: 'text',
        text: { body },
      }),
    });

    const data = (await res.json()) as { messages?: Array<{ id: string }>; error?: { message: string } };
    if (!res.ok) {
      console.error('[WhatsApp] Send failed:', res.status, data.error?.message ?? data);
      return { sent: false };
    }

    const id = data.messages?.[0]?.id;
    console.log(`[WhatsApp] Sent reply to ${toPhone} (id=${id})`);
    return { sent: true, id };
  }
}
