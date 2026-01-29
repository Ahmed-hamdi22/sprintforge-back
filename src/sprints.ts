import { BadRequestException, Body, ConflictException, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { AuthGuard } from './auth';
import { AccessService } from './workspaces';
import { PrismaService } from './prisma.service';
import { recordActivity } from './activity-record';

class CreateSprintDto {
  @IsString() @MinLength(2) @MaxLength(100) name!: string;
  @IsOptional() @IsString() @MaxLength(2000) goal?: string;
  @IsDateString() startsAt!: string;
  @IsDateString() endsAt!: string;
}
class TransitionSprintDto { @IsIn(['ACTIVE', 'COMPLETED']) status!: 'ACTIVE' | 'COMPLETED'; }
class PlanTaskDto {
  @IsOptional() @IsString() sprintId?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(100) storyPoints?: number;
}

@Controller('projects/:projectId')
@UseGuards(AuthGuard)
export class SprintsController {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService) {}
  private async writer(userId: string, projectId: string) {
    const project = await this.access.project(userId, projectId);
    await this.access.workspaceWriter(userId, project.workspaceId);
    return project;
  }
  @Get('sprints')
  async list(@Req() req: { user: { sub: string } }, @Param('projectId') projectId: string) {
    await this.access.project(req.user.sub, projectId);
    const sprints = await this.prisma.sprint.findMany({ where: { projectId }, orderBy: { createdAt: 'desc' }, include: { tasks: { select: { status: true, storyPoints: true } } } });
    return sprints.map(({ tasks, ...sprint }) => ({ ...sprint, taskCount: tasks.length, totalPoints: tasks.reduce((sum, task) => sum + task.storyPoints, 0), completedPoints: tasks.filter(task => task.status === 'DONE').reduce((sum, task) => sum + task.storyPoints, 0) }));
  }
  @Post('sprints')
  async create(@Req() req: { user: { sub: string } }, @Param('projectId') projectId: string, @Body() dto: CreateSprintDto) {
    const project = await this.writer(req.user.sub, projectId);
    if (dto.name.trim().length < 2 || new Date(dto.endsAt) <= new Date(dto.startsAt)) throw new BadRequestException('Provide a name and an end date after the start date');
    return this.prisma.$transaction(async tx => {
      const sprint = await tx.sprint.create({ data: { projectId, name: dto.name.trim(), goal: dto.goal?.trim(), startsAt: new Date(dto.startsAt), endsAt: new Date(dto.endsAt) } });
      await recordActivity(tx, { workspaceId: project.workspaceId, projectId, actorId: req.user.sub, kind: 'SPRINT_CREATED', summary: `Created sprint “${sprint.name}”` });
      return sprint;
    });
  }
  @Patch('sprints/:sprintId')
  async transition(@Req() req: { user: { sub: string } }, @Param('projectId') projectId: string, @Param('sprintId') sprintId: string, @Body() dto: TransitionSprintDto) {
    const project = await this.writer(req.user.sub, projectId);
    return this.prisma.$transaction(async tx => {
      // Serialize lifecycle and planning writes per project, including concurrent starts.
      await tx.$queryRaw`SELECT id FROM "Project" WHERE id = ${projectId} FOR UPDATE`;
      const sprint = await tx.sprint.findFirst({ where: { id: sprintId, projectId } });
      if (!sprint) throw new BadRequestException('Sprint does not belong to this project');
      if (dto.status === 'ACTIVE') {
        if (sprint.status !== 'PLANNED') throw new ConflictException('Only a planned sprint can start');
        if (await tx.sprint.findFirst({ where: { projectId, status: 'ACTIVE' } })) throw new ConflictException('This project already has an active sprint');
      } else {
        if (sprint.status !== 'ACTIVE') throw new ConflictException('Only an active sprint can complete');
        await tx.task.updateMany({ where: { projectId, sprintId, status: { not: 'DONE' } }, data: { sprintId: null, revision: { increment: 1 } } });
      }
      const updated = await tx.sprint.update({ where: { id: sprintId }, data: { status: dto.status, completedAt: dto.status === 'COMPLETED' ? new Date() : null } });
      await recordActivity(tx, { workspaceId: project.workspaceId, projectId, actorId: req.user.sub, kind: dto.status === 'ACTIVE' ? 'SPRINT_STARTED' : 'SPRINT_COMPLETED', summary: `${dto.status === 'ACTIVE' ? 'Started' : 'Completed'} sprint “${sprint.name}”${dto.status === 'COMPLETED' ? '; unfinished tasks returned to backlog' : ''}` });
      return updated;
    });
  }
  @Patch('planning/:taskId')
  async plan(@Req() req: { user: { sub: string } }, @Param('projectId') projectId: string, @Param('taskId') taskId: string, @Body() dto: PlanTaskDto) {
    const project = await this.writer(req.user.sub, projectId);
    if (dto.storyPoints === null) throw new BadRequestException('Story points must be a number');
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Project" WHERE id = ${projectId} FOR UPDATE`;
      const task = await tx.task.findFirst({ where: { id: taskId, projectId } });
      if (!task) throw new BadRequestException('Task does not belong to this project');
      if (task.sprintId) {
        const previous = await tx.sprint.findUnique({ where: { id: task.sprintId } });
        if (previous?.status === 'COMPLETED') throw new ConflictException('Completed sprint history cannot be changed');
      }
      if (dto.sprintId) {
        const target = await tx.sprint.findFirst({ where: { id: dto.sprintId, projectId, status: { not: 'COMPLETED' } } });
        if (!target) throw new BadRequestException('Choose a planned or active sprint in this project');
      }
      if ((dto.sprintId === undefined || dto.sprintId === task.sprintId) && (dto.storyPoints === undefined || dto.storyPoints === task.storyPoints)) return task;
      const updated = await tx.task.update({ where: { id: taskId }, data: { sprintId: dto.sprintId, storyPoints: dto.storyPoints, revision: { increment: 1 } } });
      await recordActivity(tx, { workspaceId: project.workspaceId, projectId, taskId, actorId: req.user.sub, kind: 'TASK_PLANNED', summary: `Updated plan for “${task.title.slice(0, 200)}” (${updated.storyPoints} points; ${updated.sprintId ? 'assigned to sprint' : 'backlog'})` });
      return updated;
    });
  }
}
