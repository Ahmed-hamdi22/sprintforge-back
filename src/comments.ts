import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ArrayMaxSize, ArrayUnique, IsArray, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { Prisma } from '@prisma/client';
import { AuthGuard } from './auth';
import { AccessService } from './workspaces';
import { PrismaService } from './prisma.service';
import { PageQuery, before, page } from './pagination';
import { recordActivity } from './activity-record';
import { NotificationEvents } from './notification-events';

class CommentDto {
  @IsString() @MinLength(1) @MaxLength(5000) @Matches(/\S/) body!: string;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ArrayUnique() @IsString({ each: true }) mentionUserIds?: string[];
}

const commentInclude = { author: { select: { id: true, name: true } }, mentions: { select: { user: { select: { id: true, name: true } } } } } satisfies Prisma.CommentInclude;

@Controller('projects/:projectId/tasks/:taskId/comments')
@UseGuards(AuthGuard)
export class CommentsController {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService, private readonly events: NotificationEvents) {}
  private async scope(userId: string, projectId: string, taskId: string) {
    const project = await this.access.project(userId, projectId);
    const task = await this.prisma.task.findFirst({ where: { id: taskId, projectId } });
    if (!task) throw new ForbiddenException('Task access denied');
    const membership = await this.access.workspace(userId, project.workspaceId);
    return { project, task, membership };
  }
  private async validateMentions(tx: Prisma.TransactionClient, workspaceId: string, ids: string[]) {
    if (!ids.length) return;
    const count = await tx.membership.count({ where: { workspaceId, userId: { in: ids } } });
    if (count !== ids.length) throw new BadRequestException('Mentions must refer to current workspace members');
  }
  private permissions<T extends { authorId: string | null }>(comment: T, userId: string, role: string) {
    return { ...comment, canEdit: comment.authorId === userId, canDelete: comment.authorId === userId || role !== 'MEMBER' };
  }
  @Get()
  async list(@Req() req: { user: { sub: string } }, @Param('projectId') projectId: string, @Param('taskId') taskId: string, @Query() query: PageQuery) {
    const { membership } = await this.scope(req.user.sub, projectId, taskId);
    const anchor = query.cursor ? await this.prisma.comment.findFirst({ where: { id: query.cursor, taskId } }) : null;
    if (query.cursor && !anchor) throw new BadRequestException('Invalid comment cursor');
    const comments = await this.prisma.comment.findMany({ where: { taskId, ...before(anchor) }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: query.limit + 1, include: commentInclude });
    return { ...page(comments.map(comment => this.permissions(comment, req.user.sub, membership.role)), query.limit), viewerId: req.user.sub };
  }
  @Post()
  async create(@Req() req: { user: { sub: string } }, @Param('projectId') projectId: string, @Param('taskId') taskId: string, @Body() dto: CommentDto) {
    const { project, task, membership } = await this.scope(req.user.sub, projectId, taskId);
    const ids = dto.mentionUserIds ?? [];
    const comment = await this.prisma.$transaction(async tx => {
      await this.validateMentions(tx, project.workspaceId, ids);
      const created = await tx.comment.create({ data: { taskId, authorId: req.user.sub, body: dto.body.trim(), mentions: { create: ids.map(userId => ({ userId })) } }, include: commentInclude });
      const recipients = ids.filter(id => id !== req.user.sub);
      if (recipients.length) await tx.notification.createMany({ data: recipients.map(recipientId => ({ recipientId, workspaceId: project.workspaceId, taskId, commentId: created.id, summary: `You were mentioned on “${task.title.slice(0, 200)}”` })) });
      await recordActivity(tx, { workspaceId: project.workspaceId, projectId, taskId, actorId: req.user.sub, kind: 'COMMENT_CREATED', summary: `Added a comment on “${task.title.slice(0, 200)}”` });
      return created;
    });
    await this.events.workspaceChanged(project.workspaceId, ids.filter(id => id !== req.user.sub));
    return this.permissions(comment, req.user.sub, membership.role);
  }
  @Patch(':commentId')
  async update(@Req() req: { user: { sub: string } }, @Param('projectId') projectId: string, @Param('taskId') taskId: string, @Param('commentId') commentId: string, @Body() dto: CommentDto) {
    const { project, task, membership } = await this.scope(req.user.sub, projectId, taskId);
    let affected: string[] = [];
    const comment = await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Comment" WHERE id = ${commentId} FOR UPDATE`;
      const current = await tx.comment.findFirst({ where: { id: commentId, taskId }, include: { mentions: true } });
      if (!current || current.authorId !== req.user.sub) throw new ForbiddenException('Only the comment author can edit it');
      const ids = dto.mentionUserIds ?? current.mentions.map(mention => mention.userId);
      await this.validateMentions(tx, project.workspaceId, ids);
      const changed = current.body !== dto.body.trim() || ids.length !== current.mentions.length || ids.some(id => !current.mentions.some(mention => mention.userId === id));
      if (!changed) return tx.comment.findUniqueOrThrow({ where: { id: commentId }, include: commentInclude });
      affected = [...ids, ...current.mentions.map(mention => mention.userId)].filter(id => id !== req.user.sub);
      const added = ids.filter(id => id !== req.user.sub && !current.mentions.some(mention => mention.userId === id));
      await tx.commentMention.deleteMany({ where: { commentId } });
      await tx.notification.deleteMany({ where: { commentId, recipientId: { notIn: ids } } });
      const updated = await tx.comment.update({ where: { id: commentId }, data: { body: dto.body.trim(), mentions: { create: ids.map(userId => ({ userId })) } }, include: commentInclude });
      if (added.length) await tx.notification.createMany({ data: added.map(recipientId => ({ recipientId, workspaceId: project.workspaceId, taskId, commentId, summary: `You were mentioned on “${task.title.slice(0, 200)}”` })), skipDuplicates: true });
      await recordActivity(tx, { workspaceId: project.workspaceId, projectId, taskId, actorId: req.user.sub, kind: 'COMMENT_UPDATED', summary: `Edited a comment on “${task.title.slice(0, 200)}”` });
      return updated;
    });
    await this.events.workspaceChanged(project.workspaceId, affected);
    return this.permissions(comment, req.user.sub, membership.role);
  }
  @Delete(':commentId')
  async remove(@Req() req: { user: { sub: string } }, @Param('projectId') projectId: string, @Param('taskId') taskId: string, @Param('commentId') commentId: string) {
    const { project, task, membership } = await this.scope(req.user.sub, projectId, taskId);
    let recipients: string[] = [];
    const result = await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Comment" WHERE id = ${commentId} FOR UPDATE`;
      const comment = await tx.comment.findFirst({ where: { id: commentId, taskId } });
      if (!comment || (comment.authorId !== req.user.sub && membership.role === 'MEMBER')) throw new ForbiddenException('Comment deletion denied');
      recipients = (await tx.notification.findMany({ where: { commentId }, select: { recipientId: true } })).map(item => item.recipientId);
      await tx.comment.delete({ where: { id: commentId } });
      await recordActivity(tx, { workspaceId: project.workspaceId, projectId, taskId, actorId: req.user.sub, kind: 'COMMENT_DELETED', summary: `Deleted a comment on “${task.title.slice(0, 200)}”` });
      return { deleted: true };
    });
    await this.events.workspaceChanged(project.workspaceId, recipients);
    return result;
  }
}
