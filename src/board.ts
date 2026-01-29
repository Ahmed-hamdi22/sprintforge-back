import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Param, Patch, Req, UseGuards } from '@nestjs/common';
import { IsEnum, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { Prisma, TaskStatus } from '@prisma/client';
import { AuthGuard } from './auth';
import { AccessService } from './workspaces';
import { PrismaService } from './prisma.service';
import { assertMutableStatus, lockProject, taskInclude, taskOrder } from './task-order';
import { recordActivity } from './activity-record';

class MoveTaskDto {
  @IsEnum(TaskStatus) status!: TaskStatus;
  @IsInt() @Min(0) expectedRevision!: number;
  @IsOptional() @IsString() beforeTaskId?: string | null;
}

@Controller('projects/:projectId/tasks/:taskId/move')
@UseGuards(AuthGuard)
export class BoardController {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService) {}
  @Patch()
  async move(@Req() req: { user: { sub: string } }, @Param('projectId') projectId: string, @Param('taskId') taskId: string, @Body() dto: MoveTaskDto) {
    const project = await this.access.project(req.user.sub, projectId);
    return this.prisma.$transaction(async tx => {
      await lockProject(tx, projectId);
      const tasks = await tx.task.findMany({ where: { projectId }, orderBy: taskOrder, include: taskInclude });
      const current = tasks.find(task => task.id === taskId);
      if (!current) throw new ForbiddenException('Task access denied');
      if (current.revision !== dto.expectedRevision) throw new ConflictException('Task changed. Refresh and retry your move.');
      await assertMutableStatus(tx, current.sprintId);
      const target = tasks.filter(task => task.status === dto.status && task.id !== taskId);
      const index = dto.beforeTaskId == null ? target.length : target.findIndex(task => task.id === dto.beforeTaskId);
      if (index < 0) throw new BadRequestException('Choose a different task in the destination column of this project');
      target.splice(index, 0, current);
      const source = current.status === dto.status ? [] : tasks.filter(task => task.status === current.status && task.id !== taskId);
      const changes = [...target.map((task, position) => ({ task, position, status: dto.status })), ...source.map((task, position) => ({ task, position, status: current.status }))]
        .filter(entry => entry.task.position !== entry.position || entry.task.status !== entry.status);
      if (!changes.length) return { tasks };
      // One update avoids a network round trip for every shifted card.
      const rows = changes.map(({ task, position, status }) => Prisma.sql`(${task.id}, ${position}::int, ${status}::"TaskStatus")`);
      await tx.$executeRaw`UPDATE "Task" AS task SET "position" = moved.position, "status" = moved.status, "revision" = task."revision" + 1, "updatedAt" = CURRENT_TIMESTAMP FROM (VALUES ${Prisma.join(rows)}) AS moved(id, position, status) WHERE task.id = moved.id`;
      await recordActivity(tx, { workspaceId: project.workspaceId, projectId, taskId, actorId: req.user.sub, kind: 'TASK_UPDATED', summary: `Moved task “${current.title}” to ${dto.status} at position ${index + 1}` });
      return { tasks: await tx.task.findMany({ where: { projectId }, orderBy: taskOrder, include: taskInclude }) };
    });
  }
}
