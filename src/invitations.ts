import { Body, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { IsEmail, IsIn, IsString, Matches } from 'class-validator';
import { createHash, randomBytes } from 'node:crypto';
import { AuthGuard } from './auth';
import { AccessService } from './workspaces';
import { PrismaService } from './prisma.service';

class CreateInvitationDto {
  @IsEmail() email!: string;
  @IsIn(['ADMIN', 'MEMBER']) role!: 'ADMIN' | 'MEMBER';
}

class AcceptInvitationDto {
  @IsString() @Matches(/^[a-f0-9]{64}$/i) token!: string;
}

const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

@Controller('workspaces/:workspaceId/invitations')
@UseGuards(AuthGuard)
export class WorkspaceInvitationsController {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService) {}

  @Get()
  async list(@Req() req: { user: { sub: string } }, @Param('workspaceId') workspaceId: string) {
    await this.access.workspaceWriter(req.user.sub, workspaceId);
    return this.prisma.workspaceInvitation.findMany({
      where: { workspaceId },
      select: { id: true, email: true, role: true, expiresAt: true, acceptedAt: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Post()
  async create(@Req() req: { user: { sub: string } }, @Param('workspaceId') workspaceId: string, @Body() dto: CreateInvitationDto) {
    await this.access.workspaceWriter(req.user.sub, workspaceId);
    const existing = await this.prisma.membership.findFirst({ where: { workspaceId, user: { email: dto.email.trim().toLowerCase() } } });
    if (existing) throw new ConflictException('User already belongs to this workspace');
    const token = randomBytes(32).toString('hex');
    const invitation = await this.prisma.workspaceInvitation.create({
      data: {
        workspaceId,
        email: dto.email.trim().toLowerCase(),
        role: dto.role,
        tokenHash: tokenHash(token),
        invitedById: req.user.sub,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
      select: { id: true, email: true, role: true, expiresAt: true },
    });
    return { ...invitation, token };
  }
}

@Controller('invitations')
@UseGuards(AuthGuard)
export class InvitationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Post('accept')
  async accept(@Req() req: { user: { sub: string } }, @Body() dto: AcceptInvitationDto) {
    const user = await this.prisma.user.findUnique({ where: { id: req.user.sub }, select: { id: true, email: true } });
    if (!user) throw new UnauthorizedException();
    const invitation = await this.prisma.workspaceInvitation.findUnique({ where: { tokenHash: tokenHash(dto.token) } });
    if (!invitation) throw new NotFoundException('Invitation not found');
    if (invitation.email !== user.email) throw new ForbiddenException('Invitation belongs to another account');
    if (invitation.acceptedAt || invitation.expiresAt <= new Date()) throw new ConflictException('Invitation expired or already accepted');

    return this.prisma.$transaction(async tx => {
      const inviter = await tx.membership.findUnique({ where: { userId_workspaceId: { userId: invitation.invitedById, workspaceId: invitation.workspaceId } } });
      if (!inviter || inviter.role === 'MEMBER') throw new ForbiddenException('Inviter no longer has permission');
      const claimed = await tx.workspaceInvitation.updateMany({
        where: { id: invitation.id, acceptedAt: null, expiresAt: { gt: new Date() } },
        data: { acceptedAt: new Date() },
      });
      if (!claimed.count) throw new ConflictException('Invitation expired or already accepted');
      const membership = await tx.membership.upsert({
        where: { userId_workspaceId: { userId: user.id, workspaceId: invitation.workspaceId } },
        create: { userId: user.id, workspaceId: invitation.workspaceId, role: invitation.role },
        // An invitation must never change an existing member's role.
        update: {},
      });
      return { workspaceId: membership.workspaceId, role: membership.role };
    });
  }
}
