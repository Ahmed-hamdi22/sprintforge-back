import { BadRequestException, Controller, Headers, HttpCode, Post, Req, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { RawBodyRequest } from '@nestjs/common';
import { Request } from 'express';
import { PrismaService } from './prisma.service';
import { GitHubCrypto } from './github-crypto';

type Payload = {
  action?: unknown;
  repository?: { full_name?: unknown };
  number?: unknown;
  pull_request?: { title?: unknown; merged?: unknown };
  issue?: { title?: unknown };
  ref?: unknown;
  head_commit?: { message?: unknown };
};

function entry(event: string, payload: Payload, fullName: string) {
  const action = typeof payload.action === 'string' ? payload.action : '';
  if (event === 'ping') return null;
  if (event === 'pull_request' && ['opened', 'reopened', 'closed'].includes(action) && Number.isSafeInteger(payload.number) && Number(payload.number) > 0) {
    const number = Number(payload.number);
    const title = typeof payload.pull_request?.title === 'string' ? payload.pull_request.title.slice(0, 300) : `Pull request #${number}`;
    return { kind: 'pull_request', action: action === 'closed' && payload.pull_request?.merged === true ? 'merged' : action, title, url: `https://github.com/${fullName}/pull/${number}` };
  }
  if (event === 'issues' && ['opened', 'reopened', 'closed'].includes(action) && Number.isSafeInteger(payload.number) && Number(payload.number) > 0) {
    const number = Number(payload.number);
    const title = typeof payload.issue?.title === 'string' ? payload.issue.title.slice(0, 300) : `Issue #${number}`;
    return { kind: 'issue', action, title, url: `https://github.com/${fullName}/issues/${number}` };
  }
  if (event === 'push' && typeof payload.ref === 'string' && /^refs\/heads\/[A-Za-z0-9._/-]{1,200}$/.test(payload.ref)) {
    return { kind: 'push', action: 'pushed', title: `Pushed to ${payload.ref.slice('refs/heads/'.length)}`, url: `https://github.com/${fullName}/commits/${encodeURIComponent(payload.ref.slice('refs/heads/'.length))}` };
  }
  return null;
}

@Controller('github/webhook')
export class GitHubWebhookController {
  constructor(private readonly prisma: PrismaService, private readonly crypto: GitHubCrypto) {}

  @Post()
  @HttpCode(200)
  async receive(@Req() req: RawBodyRequest<Request>, @Headers('x-hub-signature-256') signature: string | undefined, @Headers('x-github-delivery') deliveryId: string | undefined, @Headers('x-github-event') event: string | undefined) {
    if (!req.rawBody || !deliveryId || !/^[a-f0-9-]{36}$/i.test(deliveryId) || !event || !/^[a-z_]{1,40}$/.test(event)) throw new BadRequestException('Invalid GitHub delivery');
    const payload = req.body as Payload;
    const fullName = payload?.repository?.full_name;
    if (typeof fullName !== 'string' || !/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(fullName)) throw new BadRequestException('Invalid repository');
    const linked = await this.prisma.gitHubRepository.findUnique({ where: { fullName: fullName.toLowerCase() } });
    if (!linked || !this.crypto.verify(this.crypto.decrypt(linked.secretCiphertext), req.rawBody, signature)) throw new UnauthorizedException('Webhook signature rejected');
    const item = entry(event, payload, linked.fullName);
    if (!item) return { accepted: true, recorded: false };
    try {
      await this.prisma.gitHubEvent.create({ data: { projectId: linked.projectId, deliveryId, ...item } });
      return { accepted: true, recorded: true };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return { accepted: true, recorded: false };
      throw error;
    }
  }
}
