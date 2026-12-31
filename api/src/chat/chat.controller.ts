import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { ChatService } from './chat.service';
import { JwtAuthGuard, type JwtPayload } from '../auth/jwt-auth.guard';

const WebMessageSchema = z.object({
  externalId: z.string().min(3),
  customerName: z.string().optional(),
  body: z.string().min(1),
});

const ReplySchema = z.object({
  body: z.string().min(1),
});

const ModeSchema = z.object({
  mode: z.enum(['AI_ACTIVE', 'HUMAN_HANDOFF']),
});

@Controller()
export class ChatController {
  constructor(@Inject(ChatService) private readonly chat: ChatService) {}

  // ==================== Public Customer Web Chat ====================
  @Get('chat/web/:externalId')
  async getWebChat(@Param('externalId') externalId: string) {
    return this.chat.getWebConversation(externalId);
  }

  @Post('chat/web/message')
  async postWebMessage(@Body() body: unknown) {
    const parsed = WebMessageSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('externalId and body are required');
    }
    return this.chat.handleIncomingCustomerMessage({
      channel: 'web',
      externalId: parsed.data.externalId,
      customerName: parsed.data.customerName,
      body: parsed.data.body,
    });
  }

  // ==================== Protected Staff Live Inbox ====================
  @UseGuards(JwtAuthGuard)
  @Get('inbox/conversations')
  async listConversations() {
    return { conversations: await this.chat.listConversations() };
  }

  @UseGuards(JwtAuthGuard)
  @Get('inbox/conversations/:id/messages')
  async getMessages(@Param('id') id: string) {
    const conversation = await this.chat.getConversationById(id);
    const messages = await this.chat.getMessages(id);
    return { conversation, messages };
  }

  @UseGuards(JwtAuthGuard)
  @Post('inbox/conversations/:id/reply')
  async reply(
    @Param('id') id: string,
    @Req() req: { user: JwtPayload },
    @Body() body: unknown
  ) {
    const parsed = ReplySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('الرسالة مطلوبة');
    }
    return this.chat.sendAgentReply(id, req.user.sub, parsed.data.body);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('inbox/conversations/:id/mode')
  async setMode(
    @Param('id') id: string,
    @Req() req: { user: JwtPayload },
    @Body() body: unknown
  ) {
    const parsed = ModeSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('mode must be AI_ACTIVE or HUMAN_HANDOFF');
    }
    return this.chat.setConversationMode(id, parsed.data.mode, req.user.sub);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('inbox/conversations/:id')
  async deleteConversation(@Param('id') id: string) {
    return this.chat.deleteConversation(id);
  }
}
