import { Injectable, Logger } from '@nestjs/common';
import { Subject } from 'rxjs';
import { PrismaService } from './prisma.service';

@Injectable()
export class NotificationEvents {
  private readonly logger = new Logger(NotificationEvents.name);
  private readonly recipients = new Subject<string>();
  readonly changes = this.recipients.asObservable();
  constructor(private readonly prisma: PrismaService) {}

  userChanged(userId: string) { this.recipients.next(userId); }

  async workspaceChanged(workspaceId: string, userIds: string[]) {
    if (!userIds.length) return;
    try {
      const members = await this.prisma.membership.findMany({ where: { workspaceId, userId: { in: [...new Set(userIds)] } }, select: { userId: true } });
      for (const member of members) this.userChanged(member.userId);
    } catch {
      // The transaction is already committed. Hints must not turn a durable
      // successful write into an HTTP failure or encourage a duplicate retry.
      this.logger.warn('Notification refresh hint unavailable; inbox reconciliation remains available.');
    }
  }
}
