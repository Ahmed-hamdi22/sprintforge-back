import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { IsDateString, IsEnum, IsInt, IsOptional, IsString, Matches, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { Prisma, Priority, TaskStatus } from '@prisma/client';
import { AuthGuard } from './auth';
import { AccessService } from './workspaces';
import { PrismaService } from './prisma.service';
import { recordActivity } from './activity-record';
import { assertMutableStatus, lockProject, taskInclude, taskOrder } from './task-order';

class CreateTaskDto {
  @IsString() @MinLength(2) @MaxLength(200) @Matches(/\S/) title!: string;
  @IsOptional() @IsString() @MaxLength(10000) description?: string | null;
  @IsOptional() @IsEnum(Priority) priority?: Priority;
  @IsOptional() @IsString() assigneeId?: string | null;
  @IsOptional() @IsDateString({ strict: true }) dueAt?: string | null;
}
class UpdateTaskDto {
  @ValidateIf((_o, v) => v !== undefined) @IsString() @MinLength(2) @MaxLength(200) @Matches(/\S/) title?: string;
  @IsOptional() @IsString() @MaxLength(10000) description?: string | null;
  @ValidateIf((_o, v) => v !== undefined) @IsEnum(TaskStatus) status?: TaskStatus;
  @ValidateIf((_o, v) => v !== undefined) @IsEnum(Priority) priority?: Priority;
  @IsOptional() @IsString() assigneeId?: string | null;
  @IsOptional() @IsDateString({ strict: true }) dueAt?: string | null;
  @ValidateIf((_o, v) => v !== undefined) @IsInt() @Min(0) expectedRevision?: number;
}

@Controller('projects')
@UseGuards(AuthGuard)
export class ProjectsController {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService) {}
  private async assignee(tx: Prisma.TransactionClient, workspaceId: string, assigneeId?: string | null) {
    if (assigneeId && !await tx.membership.findUnique({ where: { userId_workspaceId: { userId: assigneeId, workspaceId } } })) {
      throw new BadRequestException('Choose a current workspace member as assignee');
    }
    if (assigneeId === '') throw new BadRequestException('Use null to clear the assignee');
  }
  @Get(':id/tasks')
  async tasks(@Req() req: { user: { sub: string } }, @Param('id') projectId: string) {
    await this.access.project(req.user.sub, projectId);
    return this.prisma.task.findMany({ where: { projectId }, orderBy: taskOrder, include: taskInclude });
  }
  @Post(':id/tasks')
  async createTask(@Req() req: { user: { sub: string } }, @Param('id') projectId: string, @Body() dto: CreateTaskDto) {
    const project = await this.access.project(req.user.sub, projectId);
    if (dto.title.trim().length < 2) throw new BadRequestException('Task title must contain at least two characters');
    return this.prisma.$transaction(async tx => {
      await lockProject(tx, projectId);
      await this.assignee(tx, project.workspaceId, dto.assigneeId);
      const last = await tx.task.aggregate({ where: { projectId, status: 'TODO' }, _max: { position: true } });
      const task = await tx.task.create({ data: { ...dto, title: dto.title.trim(), projectId, dueAt: dto.dueAt ? new Date(dto.dueAt) : null, position: (last._max.position ?? -1) + 1 }, include: taskInclude });
      await recordActivity(tx, { workspaceId: project.workspaceId, projectId, taskId: task.id, actorId: req.user.sub, kind: 'TASK_CREATED', summary: `Created task “${task.title}”` });
      return task;
    });
  }
  @Patch(':projectId/tasks/:taskId')
  async updateTask(@Req() req: { user: { sub: string } }, @Param('projectId') projectId: string, @Param('taskId') taskId: string, @Body() dto: UpdateTaskDto) {
    const project = await this.access.project(req.user.sub, projectId);
    return this.prisma.$transaction(async tx => {
      await lockProject(tx, projectId);
      const current = await tx.task.findFirst({ where: { id: taskId, projectId }, include: taskInclude });
      if (!current) throw new ForbiddenException('Task access denied');
      if (dto.expectedRevision !== undefined && dto.expectedRevision !== current.revision) throw new ConflictException('Task changed. Refresh and retry your edit.');
      if (dto.assigneeId !== undefined) await this.assignee(tx, project.workspaceId, dto.assigneeId);
      const data: Prisma.TaskUpdateInput = {};
      const changes: string[] = [];
      if (dto.title !== undefined && dto.title.trim().length < 2) throw new BadRequestException('Task title must contain at least two characters');
      if (dto.title !== undefined && dto.title.trim() !== current.title) { data.title = dto.title.trim(); changes.push('title'); }
      if (dto.description !== undefined && dto.description !== current.description) { data.description = dto.description; changes.push('description'); }
      if (dto.priority !== undefined && dto.priority !== current.priority) { data.priority = dto.priority; changes.push(`priority ${current.priority} → ${dto.priority}`); }
      if (dto.assigneeId !== undefined && dto.assigneeId !== current.assigneeId) { data.assignee = dto.assigneeId ? { connect: { id: dto.assigneeId } } : { disconnect: true }; changes.push('assignee'); }
      if (dto.dueAt !== undefined && (dto.dueAt ? new Date(dto.dueAt).getTime() : null) !== (current.dueAt?.getTime() ?? null)) { data.dueAt = dto.dueAt ? new Date(dto.dueAt) : null; changes.push('due date'); }
      if (dto.status !== undefined && dto.status !== current.status) {
        await assertMutableStatus(tx, current.sprintId);
        const last = await tx.task.aggregate({ where: { projectId, status: dto.status }, _max: { position: true } });
        data.status = dto.status; data.position = (last._max.position ?? -1) + 1;
        changes.push(`status ${current.status} → ${dto.status}`);
      }
      if (!changes.length) return current;
      data.revision = { increment: 1 };
      const updated = await tx.task.update({ where: { id: taskId }, data, include: taskInclude });
      await recordActivity(tx, { workspaceId: project.workspaceId, projectId, taskId, actorId: req.user.sub, kind: 'TASK_UPDATED', summary: `Updated task “${updated.title}” (${changes.join(', ')})` });
      return updated;
    });
  }
}
