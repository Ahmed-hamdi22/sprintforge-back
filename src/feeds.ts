import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Patch, Query, Req, UseGuards } from '@nestjs/common';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import { Prisma } from '@prisma/client';
import { AuthGuard } from './auth';
import { AccessService } from './workspaces';
import { PrismaService } from './prisma.service';
import { PageQuery, before, page } from './pagination';
import { NotificationEvents } from './notification-events';

class NotificationQuery extends PageQuery { @IsOptional() @IsIn(['true', 'false']) unread?: string; }
class ReadNotificationDto { @IsBoolean() read!: boolean; }

@Controller('workspaces/:workspaceId/activity')
@UseGuards(AuthGuard)
export class ActivityController {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService) {}
  @Get()
  async list(@Req() req: { user: { sub: string } }, @Param('workspaceId') workspaceId: string, @Query() query: PageQuery) {
    await this.access.workspace(req.user.sub, workspaceId);
    const anchor = query.cursor ? await this.prisma.activityLog.findFirst({ where: { id: query.cursor, workspaceId } }) : null;
    if (query.cursor && !anchor) throw new BadRequestException('Invalid activity cursor');
    const entries = await this.prisma.activityLog.findMany({ where: { workspaceId, ...before(anchor) }, take: query.limit + 1, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include: { actor: { select: { id: true, name: true } }, project: { select: { id: true, name: true } }, task: { select: { id: true, title: true, projectId: true } } } });
    return page(entries, query.limit);
  }
}

@Controller('notifications')
@UseGuards(AuthGuard)
export class NotificationsController {
  constructor(private readonly prisma: PrismaService, private readonly events: NotificationEvents) {}
  private visible(userId: string): Prisma.NotificationWhereInput {
    return { recipientId: userId, workspace: { memberships: { some: { userId } } } };
  }
  @Get()
  async list(@Req() req: { user: { sub: string } }, @Query() query: NotificationQuery) {
    const visible = this.visible(req.user.sub);
    const anchor = query.cursor ? await this.prisma.notification.findFirst({ where: { ...visible, id: query.cursor } }) : null;
    if (query.cursor && !anchor) throw new BadRequestException('Invalid notification cursor');
    const [entries, unreadCount] = await this.prisma.$transaction([
      this.prisma.notification.findMany({ where: { ...visible, ...before(anchor), ...(query.unread === 'true' ? { readAt: null } : {}) }, take: query.limit + 1, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include: { task: { select: { id: true, title: true, projectId: true } } } }),
      this.prisma.notification.count({ where: { ...visible, readAt: null } }),
    ]);
    return { ...page(entries, query.limit), unreadCount };
  }
  @Patch('read-all')
  async readAll(@Req() req: { user: { sub: string } }) {
    const result = await this.prisma.notification.updateMany({ where: { ...this.visible(req.user.sub), readAt: null }, data: { readAt: new Date() } });
    if (result.count) this.events.userChanged(req.user.sub);
    return { updated: result.count };
  }
  @Patch(':notificationId/read')
  async read(@Req() req: { user: { sub: string } }, @Param('notificationId') id: string, @Body() dto: ReadNotificationDto) {
    const result = await this.prisma.notification.updateMany({ where: { ...this.visible(req.user.sub), id }, data: { readAt: dto.read ? new Date() : null } });
    if (!result.count) throw new NotFoundException('Notification not found');
    this.events.userChanged(req.user.sub);
    return { updated: true };
  }
}
