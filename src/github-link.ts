import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Header, Injectable, Param, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { IsString, Matches } from 'class-validator';
import { Prisma } from '@prisma/client';
import { AuthGuard } from './auth';
import { AccessService } from './workspaces';
import { PrismaService } from './prisma.service';
import { GitHubCrypto } from './github-crypto';
import { PageQuery, before, page } from './pagination';

class LinkRepositoryDto {
  @IsString() @Matches(/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/) fullName!: string;
}

@Injectable()
export class GitHubLinks {
  constructor(private readonly prisma: PrismaService, private readonly crypto: GitHubCrypto, private readonly access: AccessService) {}
  async link(userId: string, projectId: string, fullName: string) {
    const project = await this.access.project(userId, projectId);
    await this.access.workspaceWriter(userId, project.workspaceId);
    if (fullName.includes('..') || fullName.split('/').some(part => part.startsWith('.') || part.endsWith('.'))) throw new BadRequestException('Invalid repository name');
    fullName = fullName.toLowerCase();
    const secret = this.crypto.generate();
    try {
      const linked = await this.prisma.gitHubRepository.create({ data: { projectId, fullName, secretCiphertext: this.crypto.encrypt(secret) }, select: { projectId: true, fullName: true, createdAt: true } });
      return { ...linked, secret };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('Repository or project already linked');
      throw error;
    }
  }
  async unlink(userId: string, projectId: string) {
    const project = await this.access.project(userId, projectId);
    await this.access.workspaceWriter(userId, project.workspaceId);
    const result = await this.prisma.gitHubRepository.deleteMany({ where: { projectId } });
    return { removed: result.count > 0 };
  }
}

@Controller('projects/:projectId/github')
@UseGuards(AuthGuard)
export class GitHubLinksController {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService, private readonly links: GitHubLinks) {}
  @Get()
  async get(@Req() req: { user: { sub: string } }, @Param('projectId') projectId: string, @Res() res: Response) {
    await this.access.project(req.user.sub, projectId);
    const linked = await this.prisma.gitHubRepository.findUnique({ where: { projectId }, select: { projectId: true, fullName: true, createdAt: true } });
    res.status(200).json(linked);
  }
  @Post()
  @Header('Cache-Control', 'no-store')
  link(@Req() req: { user: { sub: string } }, @Param('projectId') projectId: string, @Body() dto: LinkRepositoryDto) {
    return this.links.link(req.user.sub, projectId, dto.fullName);
  }
  @Delete()
  unlink(@Req() req: { user: { sub: string } }, @Param('projectId') projectId: string) {
    return this.links.unlink(req.user.sub, projectId);
  }
  @Get('events')
  async events(@Req() req: { user: { sub: string } }, @Param('projectId') projectId: string, @Query() query: PageQuery) {
    await this.access.project(req.user.sub, projectId);
    const anchor = query.cursor ? await this.prisma.gitHubEvent.findFirst({ where: { id: query.cursor, projectId } }) : null;
    if (query.cursor && !anchor) throw new BadRequestException('Invalid GitHub event cursor');
    const entries = await this.prisma.gitHubEvent.findMany({ where: { projectId, ...before(anchor) }, take: query.limit + 1, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true, kind: true, action: true, title: true, url: true, createdAt: true } });
    return page(entries, query.limit);
  }
}
