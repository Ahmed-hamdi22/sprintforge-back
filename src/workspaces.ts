import { Body, Controller, ForbiddenException, Get, Injectable, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { IsEnum, IsOptional, IsString, MinLength } from 'class-validator';
import { Priority, TaskStatus } from '@prisma/client';
import { AuthGuard } from './auth';
import { PrismaService } from './prisma.service';
import { recordActivity } from './activity-record';

class CreateWorkspaceDto { @IsString() @MinLength(2) name!: string; }
class CreateProjectDto {
  @IsString() @MinLength(2) name!: string;
  @IsString() @MinLength(2) key!: string;
  @IsOptional() @IsString() description?: string;
}
class CreateTaskDto {
  @IsString() @MinLength(2) title!: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsEnum(Priority) priority?: Priority;
}
class UpdateTaskDto {
  @IsOptional() @IsString() @MinLength(2) title?: string;
  @IsOptional() @IsEnum(TaskStatus) status?: TaskStatus;
  @IsOptional() @IsEnum(Priority) priority?: Priority;
}

@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}
  async workspace(userId: string, workspaceId: string) {
    const membership = await this.prisma.membership.findUnique({ where: { userId_workspaceId: { userId, workspaceId } } });
    if (!membership) throw new ForbiddenException('Workspace access denied');
    return membership;
  }
  async workspaceWriter(userId: string, workspaceId: string) {
    const membership = await this.workspace(userId, workspaceId);
    if (membership.role === 'MEMBER') throw new ForbiddenException('Workspace write access denied');
    return membership;
  }
  async project(userId: string, projectId: string) {
    const project = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!project) throw new ForbiddenException('Project access denied');
    await this.workspace(userId, project.workspaceId);
    return project;
  }
}

@Controller('workspaces')
@UseGuards(AuthGuard)
export class WorkspacesController {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService) {}
  @Get()
  list(@Req() req: { user: { sub: string } }) {
    return this.prisma.workspace.findMany({ where: { memberships: { some: { userId: req.user.sub } } }, include: { projects: true }, orderBy: { createdAt: 'desc' } });
  }
  @Post()
  create(@Req() req: { user: { sub: string } }, @Body() dto: CreateWorkspaceDto) {
    const slug = `${dto.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${crypto.randomUUID().slice(0, 8)}`;
    return this.prisma.workspace.create({ data: { name: dto.name.trim(), slug, memberships: { create: { userId: req.user.sub, role: 'OWNER' } } } });
  }
  @Get(':id/projects')
  async projects(@Req() req: { user: { sub: string } }, @Param('id') id: string) {
    await this.access.workspace(req.user.sub, id);
    return this.prisma.project.findMany({ where: { workspaceId: id, archived: false }, include: { _count: { select: { tasks: true } } } });
  }
  @Get(':id/members')
  async members(@Req() req: { user: { sub: string } }, @Param('id') id: string) {
    const membership = await this.access.workspace(req.user.sub, id);
    const members = await this.prisma.membership.findMany({ where: { workspaceId: id }, select: { id: true, role: true, user: { select: { id: true, name: true, email: true } } } });
    return { role: membership.role, members };
  }
  @Post(':id/projects')
  async createProject(@Req() req: { user: { sub: string } }, @Param('id') id: string, @Body() dto: CreateProjectDto) {
    await this.access.workspaceWriter(req.user.sub, id);
    return this.prisma.project.create({ data: { workspaceId: id, name: dto.name.trim(), key: dto.key.toUpperCase().trim(), description: dto.description } });
  }
}

@Controller('projects')
@UseGuards(AuthGuard)
export class ProjectsController {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService) {}
  @Get(':id/tasks')
  async tasks(@Req() req: { user: { sub: string } }, @Param('id') id: string) {
    await this.access.project(req.user.sub, id);
    return this.prisma.task.findMany({ where: { projectId: id }, orderBy: { createdAt: 'desc' } });
  }
  @Post(':id/tasks')
  async createTask(@Req() req: { user: { sub: string } }, @Param('id') id: string, @Body() dto: CreateTaskDto) {
    const project = await this.access.project(req.user.sub, id);
    return this.prisma.$transaction(async tx => {
      const task = await tx.task.create({ data: { projectId: id, title: dto.title.trim(), description: dto.description, priority: dto.priority } });
      await recordActivity(tx, { workspaceId: project.workspaceId, projectId: id, taskId: task.id, actorId: req.user.sub, kind: 'TASK_CREATED', summary: `Created task “${task.title.slice(0, 200)}”` });
      return task;
    });
  }
  @Patch(':projectId/tasks/:taskId')
  async updateTask(@Req() req: { user: { sub: string } }, @Param('projectId') projectId: string, @Param('taskId') taskId: string, @Body() dto: UpdateTaskDto) {
    const project = await this.access.project(req.user.sub, projectId);
    return this.prisma.$transaction(async tx => {
      const current = await tx.task.findFirst({ where: { id: taskId, projectId } });
      if (!current) throw new ForbiddenException('Task access denied');
      const changes: string[] = [];
      if (dto.title !== undefined && dto.title !== current.title) changes.push('title');
      if (dto.status !== undefined && dto.status !== current.status) changes.push(`status ${current.status} → ${dto.status}`);
      if (dto.priority !== undefined && dto.priority !== current.priority) changes.push(`priority ${current.priority} → ${dto.priority}`);
      if (!changes.length) return current;
      const updated = await tx.task.update({ where: { id: taskId }, data: dto });
      await recordActivity(tx, { workspaceId: project.workspaceId, projectId, taskId, actorId: req.user.sub, kind: 'TASK_UPDATED', summary: `Updated task “${updated.title.slice(0, 200)}” (${changes.join(', ')})` });
      return updated;
    });
  }
}
