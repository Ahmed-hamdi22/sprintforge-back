import { Body, Controller, ForbiddenException, Get, Injectable, Param, Post, Req, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, MinLength } from 'class-validator';
import { AuthGuard } from './auth';
import { PrismaService } from './prisma.service';
export { ProjectsController } from './tasks';

class CreateWorkspaceDto { @IsString() @MinLength(2) name!: string; }
class CreateProjectDto {
  @IsString() @MinLength(2) name!: string;
  @IsString() @MinLength(2) key!: string;
  @IsOptional() @IsString() description?: string;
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
