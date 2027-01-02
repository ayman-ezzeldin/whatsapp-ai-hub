import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { GoogleGenAI, Type, type Content, type FunctionDeclaration } from '@google/genai';
import { DbService } from '../db/db.service';
import { EventsGateway } from './events.gateway';
import { WhatsAppService } from '../whatsapp/whatsapp.service';
import { KnowledgeService } from '../knowledge/knowledge.service';
import { OrdersService } from '../orders/orders.service';
import type { TelegramService } from '../telegram/telegram.service';

export type Channel = 'whatsapp' | 'web' | 'telegram';
export type ConversationMode = 'AI_ACTIVE' | 'HUMAN_HANDOFF';
export type MessageSender = 'customer' | 'ai' | 'agent' | 'system';

export type ConversationRow = {
  id: string;
  channel: Channel;
  external_id: string;
  customer_name: string;
  mode: ConversationMode;
  assigned_agent_id: number | null;
  unread_count: number;
  last_message_at: string;
  created_at: string;
  last_message_body?: string | null;
  last_message_sender?: MessageSender | null;
};

export type MessageRow = {
  id: number;
  conversation_id: string;
  sender: MessageSender;
  body: string;
  media_type: string;
  external_message_id: string | null;
  created_at: string;
};

const HANDOFF_TOOL: FunctionDeclaration = {
  name: 'requestHumanHandoff',
  description:
    'Transfers the conversation to a human support agent. Call this ONLY when: (1) the customer explicitly asks to talk to a human/agent/employee, OR (2) the customer is angry or asking for a refund/complaint approval. Do NOT call this when the customer wants to place or continue an order — use createOrder after collecting their details!',
  parameters: {
    type: Type.OBJECT,
    properties: {
      reason: {
        type: Type.STRING,
        description: 'Short reason for transferring to a human agent',
      },
    },
    required: ['reason'],
  },
};

const CREATE_ORDER_TOOL: FunctionDeclaration = {
  name: 'createOrder',
  description:
    'Saves a real customer order into PostgreSQL and alerts the store admin. Call this ONLY after the customer has explicitly provided ALL four items: (1) productName & quantity, (2) real customerName, (3) real phone number, and (4) delivery address/city.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      productName: {
        type: Type.STRING,
        description: 'Product name from the knowledge base',
      },
      quantity: {
        type: Type.NUMBER,
        description: 'Quantity requested (integer >= 1)',
      },
      customerName: {
        type: Type.STRING,
        description: 'Real customer name typed by the customer',
      },
      phone: {
        type: Type.STRING,
        description: 'Real phone number typed by the customer',
      },
      address: {
        type: Type.STRING,
        description: 'Delivery city/address typed by the customer',
      },
    },
    required: ['productName', 'quantity', 'customerName', 'phone', 'address'],
  },
};

const SEARCH_KB_TOOL: FunctionDeclaration = {
  name: 'searchKnowledgeBase',
  description:
    'Searches the company knowledge base (products, prices, shipping, warranty, returns, payment methods, branches, working hours, FAQs) using semantic pgvector RAG. Always call this before answering any factual company or product question.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description: 'The customer question in Arabic or English',
      },
    },
    required: ['query'],
  },
};

const SYSTEM_INSTRUCTION = `
You are a friendly bilingual customer support & sales assistant for our company (connected via WhatsApp, Telegram & Web Chat).
- Reply in the same language the customer uses (Egyptian Arabic if Arabic/Franco, English if English).
- Keep replies concise, helpful, and plain text (do NOT use **markdown** asterisks).
- Whenever the customer asks about products, prices, shipping, warranty, returns, payment methods, branches, working hours, or policies, call searchKnowledgeBase FIRST and answer strictly from the returned matches!
- If the customer wants to place or continue an order (e.g. "تمام هكمل الطلب", "هكمل معاك", "عاوز أطلب"), DO NOT transfer to a human agent! Stay with them warmly and collect these 4 details: (1) product & quantity, (2) customer name, (3) phone number, (4) delivery address/city.
- Once the customer has explicitly given all 4 details, call createOrder to save the real order in the database. NEVER guess or invent customer name, phone, or address!
- When createOrder returns success: true, share the returned order id (e.g. ORD-12345) and let the customer know their order is recorded and awaiting quick confirmation from the team.
- If createOrder returns success: false, politely ask the customer for the missing detail mentioned in the error.
- If the customer explicitly asks to speak with a human/employee/manager (e.g. "عاوز أكلم موظف", "حولني لحد", "talk to a human", "agent") or asks for a refund/complaint approval, call requestHumanHandoff immediately!
- Note: Earlier messages may show a previous handoff — if you are now replying (AI mode was resumed), keep helping the customer normally instead of transferring again unless they ask again!
`.trim();

@Injectable()
export class ChatService {
  private readonly model = 'gemini-3.5-flash-lite';

  constructor(
    @Inject(DbService) private readonly db: DbService,
    @Inject(EventsGateway) private readonly events: EventsGateway,
    @Inject(WhatsAppService) private readonly whatsapp: WhatsAppService,
    @Inject(KnowledgeService) private readonly knowledge: KnowledgeService,
    @Inject(OrdersService) private readonly orders: OrdersService,
    @Inject(ModuleRef) private readonly moduleRef: ModuleRef
  ) {}

  private getAiClient(): GoogleGenAI | null {
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key || key === 'your_gemini_api_key') return null;
    return new GoogleGenAI({ apiKey: key });
  }

  async getOrCreateConversation(
    channel: Channel,
    externalId: string,
    customerName?: string
  ): Promise<ConversationRow> {
    const name = customerName?.trim() || (channel === 'whatsapp' ? externalId : 'زائر الموقع');
    const res = await this.db.query<ConversationRow>(
      `INSERT INTO conversations (channel, external_id, customer_name)
       VALUES ($1, $2, $3)
       ON CONFLICT (channel, external_id) DO UPDATE
         SET customer_name = CASE
           WHEN conversations.customer_name IN ('عميل جديد', 'زائر الموقع') AND EXCLUDED.customer_name <> 'زائر الموقع'
           THEN EXCLUDED.customer_name
           ELSE conversations.customer_name
         END
       RETURNING *;`,
      [channel, externalId, name]
    );
    return res.rows[0];
  }

  async listConversations(): Promise<ConversationRow[]> {
    const res = await this.db.query<ConversationRow>(`
      SELECT
        c.*,
        m.body AS last_message_body,
        m.sender AS last_message_sender
      FROM conversations c
      LEFT JOIN LATERAL (
        SELECT body, sender
        FROM messages
        WHERE conversation_id = c.id
        ORDER BY id DESC
        LIMIT 1
      ) m ON TRUE
      ORDER BY c.last_message_at DESC;
    `);
    return res.rows;
  }

  async getConversationById(id: string): Promise<ConversationRow> {
    const res = await this.db.query<ConversationRow>(
      'SELECT * FROM conversations WHERE id = $1 LIMIT 1;',
      [id]
    );
    if (!res.rows[0]) throw new NotFoundException('المحادثة غير موجودة');
    return res.rows[0];
  }

  async getMessages(conversationId: string): Promise<MessageRow[]> {
    const res = await this.db.query<MessageRow>(
      'SELECT * FROM messages WHERE conversation_id = $1 ORDER BY id ASC;',
      [conversationId]
    );
    return res.rows;
  }

  async getWebConversation(externalId: string) {
    const convRes = await this.db.query<ConversationRow>(
      `SELECT * FROM conversations WHERE channel = 'web' AND external_id = $1 LIMIT 1;`,
      [externalId]
    );
    const conversation = convRes.rows[0];
    if (!conversation) return { conversation: null, messages: [] };
    const messages = await this.getMessages(conversation.id);
    return { conversation, messages };
  }

  private async insertMessage(
    conversationId: string,
    sender: MessageSender,
    body: string,
    mediaType = 'text',
    externalMessageId?: string
  ): Promise<MessageRow> {
    const res = await this.db.query<MessageRow>(
      `INSERT INTO messages (conversation_id, sender, body, media_type, external_message_id)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *;`,
      [conversationId, sender, body, mediaType, externalMessageId ?? null]
    );
    const msg = res.rows[0];

    await this.db.query(
      `UPDATE conversations
       SET last_message_at = NOW(),
           unread_count = CASE WHEN $2 = 'customer' THEN unread_count + 1 ELSE unread_count END
       WHERE id = $1;`,
      [conversationId, sender]
    );

    this.events.emitMessage(conversationId, msg);
    const updatedConv = await this.getConversationWithPreview(conversationId);
    if (updatedConv) this.events.emitConversationUpdated(updatedConv);
    return msg;
  }

  private async getConversationWithPreview(id: string): Promise<ConversationRow | null> {
    const res = await this.db.query<ConversationRow>(
      `SELECT c.*, m.body AS last_message_body, m.sender AS last_message_sender
       FROM conversations c
       LEFT JOIN LATERAL (
         SELECT body, sender FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1
       ) m ON TRUE
       WHERE c.id = $1 LIMIT 1;`,
      [id]
    );
    return res.rows[0] ?? null;
  }

  async setConversationMode(
    conversationId: string,
    mode: ConversationMode,
    agentUserId?: number,
    systemNote?: string
  ) {
    const conv = await this.getConversationById(conversationId);
    await this.db.query(
      `UPDATE conversations
       SET mode = $2,
           assigned_agent_id = CASE WHEN $2 = 'HUMAN_HANDOFF' THEN $3::integer ELSE NULL END,
           unread_count = CASE WHEN $2 = 'HUMAN_HANDOFF' THEN 0 ELSE unread_count END
       WHERE id = $1;`,
      [conversationId, mode, agentUserId ?? null]
    );

    this.events.emitModeChanged(conversationId, mode);

    const note =
      systemNote ??
      (mode === 'HUMAN_HANDOFF'
        ? 'تم تحويل المحادثة إلى موظف خدمة العملاء (تم إيقاف البوت).'
        : 'تم إعادة تفعيل المساعد الذكي (AI Active).');
    await this.insertMessage(conversationId, 'system', note);

    const updated = await this.getConversationWithPreview(conv.id);
    return { conversation: updated };
  }

  async deleteConversation(conversationId: string) {
    await this.getConversationById(conversationId);
    await this.db.query('DELETE FROM conversations WHERE id = $1;', [conversationId]);
    this.events.emitConversationDeleted(conversationId);
    return { deleted: true, conversationId };
  }

  async sendAgentReply(conversationId: string, agentUserId: number, body: string) {
    const conv = await this.getConversationById(conversationId);

    // لو الموظف رد مباشرة والمحادثة كانت AI_ACTIVE -> تتحول تلقائي HUMAN_HANDOFF
    if (conv.mode === 'AI_ACTIVE') {
      await this.setConversationMode(
        conversationId,
        'HUMAN_HANDOFF',
        agentUserId,
        'انضم موظف خدمة العملاء إلى المحادثة.'
      );
    } else {
      await this.db.query(
        'UPDATE conversations SET unread_count = 0, assigned_agent_id = $2 WHERE id = $1;',
        [conversationId, agentUserId]
      );
    }

    const message = await this.insertMessage(conversationId, 'agent', body.trim());

    // لو المحادثة جاية من واتساب أو تليجرام -> ابعت رد الموظف فوراً للعميل!
    if (conv.channel === 'whatsapp') {
      await this.whatsapp.sendTextMessage(conv.external_id, body.trim());
    } else if (conv.channel === 'telegram') {
      const { TelegramService: TgService } = await import('../telegram/telegram.service');
      const tg = this.moduleRef.get<TelegramService>(TgService, { strict: false });
      await tg?.sendMessage(conv.external_id, body.trim());
    }

    return { message };
  }

  async handleIncomingCustomerMessage(input: {
    channel: Channel;
    externalId: string;
    customerName?: string;
    body: string;
    mediaType?: string;
    externalMessageId?: string;
  }) {
    const conv = await this.getOrCreateConversation(
      input.channel,
      input.externalId,
      input.customerName
    );

    const customerMsg = await this.insertMessage(
      conv.id,
      'customer',
      input.body.trim(),
      input.mediaType ?? 'text',
      input.externalMessageId
    );

    // لو الموظف ماسك المحادثة -> البوت يسكت تماماً!
    if (conv.mode === 'HUMAN_HANDOFF') {
      return { conversation: conv, customerMessage: customerMsg, aiMessage: null };
    }

    // نولّد رد AI من Gemini (مع ذاكرة آخر 12 رسالة)
    const aiMessage = await this.runAiReply(conv);
    const updatedConv = await this.getConversationById(conv.id);
    return { conversation: updatedConv, customerMessage: customerMsg, aiMessage };
  }

  private async runAiReply(conv: ConversationRow): Promise<MessageRow | null> {
    const ai = this.getAiClient();
    if (!ai) {
      return this.insertMessage(
        conv.id,
        'ai',
        'تنبيه: GEMINI_API_KEY غير مضبوط في ملف .env. أضف المفتاح لتفعيل ردود الذكاء الاصطناعي.'
      );
    }

    const allMsgs = await this.getMessages(conv.id);
    const recent = allMsgs.slice(-12).filter((m) => m.sender === 'customer' || m.sender === 'ai');

    const contents: Content[] = recent.map((m) => ({
      role: m.sender === 'customer' ? 'user' : 'model',
      parts: [{ text: m.body }],
    }));

    const startTime = Date.now();
    const response = await ai.models.generateContent({
      model: this.model,
      contents,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        tools: [{ functionDeclarations: [SEARCH_KB_TOOL, CREATE_ORDER_TOOL, HANDOFF_TOOL] }],
      },
    });
    const latencyMs = Date.now() - startTime;

    await this.db.query(
      `INSERT INTO ai_usage_logs (conversation_id, provider, model, prompt_tokens, completion_tokens, latency_ms)
       VALUES ($1, 'gemini', $2, $3, $4, $5);`,
      [
        conv.id,
        this.model,
        response.usageMetadata?.promptTokenCount ?? 0,
        response.usageMetadata?.candidatesTokenCount ?? 0,
        latencyMs,
      ]
    );

    const call = response.functionCalls?.[0];
    if (call?.name === 'searchKnowledgeBase') {
      const query = String(call.args?.query ?? '');
      const kbResult = await this.knowledge.search(query, 2);
      const modelContent = response.candidates?.[0]?.content;
      const followContents: Content[] = [
        ...contents,
        ...(modelContent ? [modelContent] : []),
        {
          role: 'user',
          parts: [
            {
              functionResponse: {
                name: 'searchKnowledgeBase',
                response: { result: kbResult },
              },
            },
          ],
        },
      ];

      const finalRes = await ai.models.generateContent({
        model: this.model,
        contents: followContents,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
        },
      });
      const finalText = (finalRes.text ?? '').trim();
      if (!finalText) return null;
      return this.insertMessage(conv.id, 'ai', finalText);
    }

    if (call?.name === 'createOrder') {
      const userMessagesText = allMsgs
        .filter((m) => m.sender === 'customer')
        .map((m) => m.body)
        .join('\n');

      const orderResult = await this.orders.createOrder({
        conversationId: conv.id,
        productName: String(call.args?.productName ?? ''),
        quantity: Number(call.args?.quantity ?? 1),
        customerName: String(call.args?.customerName ?? ''),
        phone: String(call.args?.phone ?? ''),
        address: String(call.args?.address ?? ''),
        userMessagesText,
      });

      const modelContent = response.candidates?.[0]?.content;
      const followContents: Content[] = [
        ...contents,
        ...(modelContent ? [modelContent] : []),
        {
          role: 'user',
          parts: [
            {
              functionResponse: {
                name: 'createOrder',
                response: { result: orderResult },
              },
            },
          ],
        },
      ];

      const finalRes = await ai.models.generateContent({
        model: this.model,
        contents: followContents,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
        },
      });
      const finalText = (finalRes.text ?? '').trim();
      if (!finalText) return null;
      return this.insertMessage(conv.id, 'ai', finalText);
    }

    if (call?.name === 'requestHumanHandoff') {
      const reason = String(call.args?.reason ?? 'Customer requested human agent');
      await this.setConversationMode(
        conv.id,
        'HUMAN_HANDOFF',
        undefined,
        `طلب العميل التحدث مع موظف (${reason}). تم إيقاف البوت وإرسال تنبيه للفريق.`
      );
      this.events.emitHandoffAlert({
        conversationId: conv.id,
        customerName: conv.customer_name,
        reason,
      });
      return this.insertMessage(
        conv.id,
        'ai',
        'حاضر يا فندم! حوّلت محادثتك فوراً لأحد موظفي خدمة العملاء وهيرد عليك خلال لحظات.'
      );
    }

    const replyText = (response.text ?? '').trim();
    if (!replyText) return null;
    return this.insertMessage(conv.id, 'ai', replyText);
  }
}
