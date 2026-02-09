import { Controller, Get, Param, Query, Req, UseGuards, BadRequestException, Res } from '@nestjs/common';
import { Response } from 'express';
import { AuthGuard } from './auth';
import { AccessService } from './workspaces';
import { PrismaService } from './prisma.service';

const statuses = ['TODO', 'IN_PROGRESS', 'DONE'] as const;
const priorities = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
type Window = '7d' | '30d' | '90d';

function windowStart(value: string | undefined) {
  if (value !== undefined && !['7d', '30d', '90d'].includes(value)) throw new BadRequestException('Invalid reporting window');
  const window = (value || '30d') as Window;
  return { window, start: new Date(Date.now() - ({ '7d': 7, '30d': 30, '90d': 90 }[window]) * 86400000) };
}

@Controller('projects/:projectId/analytics')
@UseGuards(AuthGuard)
export class AnalyticsController {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService) {}

  @Get()
  async overview(@Req() req: { user: { sub: string } }, @Param('projectId') projectId: string, @Query('window') period?: string) {
    await this.access.project(req.user.sub, projectId);
    const { window, start } = windowStart(period);
    const [statusGroups, priorityGroups, created, recentlyUpdatedDone, overdue] = await Promise.all([
      this.prisma.task.groupBy({ by: ['status'], where: { projectId }, _count: { _all: true }, _sum: { storyPoints: true } }),
      this.prisma.task.groupBy({ by: ['priority'], where: { projectId }, _count: { _all: true } }),
      this.prisma.task.count({ where: { projectId, createdAt: { gte: start } } }),
      this.prisma.task.count({ where: { projectId, status: 'DONE', updatedAt: { gte: start } } }),
      this.prisma.task.count({ where: { projectId, status: { not: 'DONE' }, dueAt: { lt: new Date() } } }),
    ]);
    const status = Object.fromEntries(statuses.map(key => [key, statusGroups.find(item => item.status === key)?._count._all || 0]));
    const priority = Object.fromEntries(priorities.map(key => [key, priorityGroups.find(item => item.priority === key)?._count._all || 0]));
    return { projectId, window, generatedAt: new Date().toISOString(), total: statusGroups.reduce((sum, item) => sum + item._count._all, 0), status, priority, points: Object.fromEntries(statuses.map(key => [key, statusGroups.find(item => item.status === key)?._sum.storyPoints || 0])), created, recentlyUpdatedDone, overdue };
  }

  @Get('sprints')
  async sprints(@Req() req: { user: { sub: string } }, @Param('projectId') projectId: string) {
    await this.access.project(req.user.sub, projectId);
    const sprints = await this.prisma.sprint.findMany({ where: { projectId }, orderBy: [{ startsAt: 'desc' }, { id: 'desc' }], take: 12, select: { id: true, name: true, status: true, startsAt: true, endsAt: true, completedAt: true, tasks: { select: { status: true, storyPoints: true } } } });
    return sprints.map(({ tasks, ...sprint }) => ({ ...sprint, taskCount: tasks.length, completedTasks: tasks.filter(task => task.status === 'DONE').length, plannedPoints: tasks.reduce((sum, task) => sum + task.storyPoints, 0), completedPoints: tasks.filter(task => task.status === 'DONE').reduce((sum, task) => sum + task.storyPoints, 0) }));
  }

  @Get('export.csv')
  async csv(@Req() req: { user: { sub: string } }, @Param('projectId') projectId: string, @Res() res: Response) {
    await this.access.project(req.user.sub, projectId);
    const tasks = await this.prisma.task.findMany({ where: { projectId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true, title: true, status: true, priority: true, storyPoints: true, createdAt: true, updatedAt: true } });
    const cell = (value: string | number) => `"${String(value).replace(/"/g, '""').replace(/^[=+@\-\t\r]/, "'$&")}"`;
    const rows = [['id', 'title', 'status', 'priority', 'storyPoints', 'createdAt', 'updatedAt'], ...tasks.map(task => [task.id, task.title, task.status, task.priority, task.storyPoints, task.createdAt.toISOString(), task.updatedAt.toISOString()])];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="sprintforge-tasks.csv"');
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(200).send(rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n');
  }
}
