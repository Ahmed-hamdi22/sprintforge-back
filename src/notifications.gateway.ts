import { OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit, WebSocketGateway } from '@nestjs/websockets';
import { Namespace, Socket } from 'socket.io';
import { Subscription } from 'rxjs';
import { NotificationTickets } from './notification-tickets';
import { NotificationEvents } from './notification-events';
import { PrismaService } from './prisma.service';

type ConnectionError = Error & { data?: { code: string } };

@WebSocketGateway({ namespace: '/notifications', transports: ['websocket'], maxHttpBufferSize: 16384 })
export class NotificationsGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy {
  private subscription?: Subscription;
  private readonly expiryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  constructor(private readonly tickets: NotificationTickets, private readonly config: ConfigService, private readonly prisma: PrismaService, private readonly events: NotificationEvents) {}

  afterInit(server: Namespace) {
    server.use(async (socket, next) => {
      let code = 'AUTH_REQUIRED';
      try {
        const origin = socket.handshake.headers.origin;
        if (origin && origin !== this.config.get<string>('FRONTEND_ORIGIN', 'http://localhost:3000')) {
          code = 'ORIGIN_DENIED'; throw new Error();
        }
        const claims = await this.tickets.verify(socket.handshake.auth?.ticket);
        code = 'UNAVAILABLE';
        if (!await this.prisma.user.findUnique({ where: { id: claims.sub }, select: { id: true } })) { code = 'AUTH_REQUIRED'; throw new Error(); }
        socket.data.userId = claims.sub;
        socket.data.sessionExpiresAt = claims.sessionExpiresAt;
        await socket.join(`recipient:${claims.sub}`);
        next();
      } catch {
        const error: ConnectionError = new Error('Notification connection unavailable');
        error.data = { code }; next(error);
      }
    });
    this.subscription = this.events.changes.subscribe(userId => {
      // Never send notification content, room names or workspace identifiers.
      // The authenticated REST inbox remains the canonical, authorized source.
      server.to(`recipient:${userId}`).emit('notifications:changed', { version: 1 });
    });
  }

  handleConnection(socket: Socket) {
    const remaining = socket.data.sessionExpiresAt - Date.now();
    if (remaining <= 0) { socket.disconnect(true); return; }
    const timer = setTimeout(() => { socket.emit('notifications:session-expired'); socket.disconnect(true); }, remaining);
    timer.unref(); this.expiryTimers.set(socket.id, timer);
  }
  handleDisconnect(socket: Socket) {
    clearTimeout(this.expiryTimers.get(socket.id)); this.expiryTimers.delete(socket.id);
  }
  onModuleDestroy() {
    this.subscription?.unsubscribe();
    for (const timer of this.expiryTimers.values()) clearTimeout(timer);
    this.expiryTimers.clear();
  }
}
