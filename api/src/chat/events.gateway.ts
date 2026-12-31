import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';

@WebSocketGateway({
  cors: { origin: true, credentials: true },
})
export class EventsGateway {
  @WebSocketServer()
  server!: Server;

  // الموظف ينضم لغرفة الداشبورد عشان يستلم كل المحادثات والتنبيهات لايف
  @SubscribeMessage('join:inbox')
  handleJoinInbox(@ConnectedSocket() client: Socket) {
    client.join('inbox');
    return { joined: 'inbox' };
  }

  // العميل (أو الموظف) ينضم لغرفة محادثة محددة
  @SubscribeMessage('join:conversation')
  handleJoinConversation(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { conversationId?: string }
  ) {
    if (data?.conversationId) {
      client.join(`conv:${data.conversationId}`);
      return { joined: `conv:${data.conversationId}` };
    }
    return { joined: null };
  }

  emitMessage(conversationId: string, message: unknown) {
    this.server.to(`conv:${conversationId}`).emit('message:new', message);
    this.server.to('inbox').emit('message:new', message);
  }

  emitConversationUpdated(conversation: unknown) {
    this.server.to('inbox').emit('conversation:updated', conversation);
  }

  emitHandoffAlert(payload: { conversationId: string; customerName: string; reason: string }) {
    this.server.to('inbox').emit('handoff:alert', payload);
  }

  emitModeChanged(conversationId: string, mode: 'AI_ACTIVE' | 'HUMAN_HANDOFF') {
    this.server.to(`conv:${conversationId}`).emit('mode:changed', { conversationId, mode });
    this.server.to('inbox').emit('mode:changed', { conversationId, mode });
  }

  emitConversationDeleted(conversationId: string) {
    this.server.to('inbox').emit('conversation:deleted', { conversationId });
  }
}
