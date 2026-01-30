import { Controller, Header, Injectable, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHmac } from 'node:crypto';
import { AuthGuard } from './auth';

type TicketClaims = { sub: string; sessionExpiresAt: number; exp: number };

@Injectable()
export class NotificationTickets {
  private readonly secret: string;
  private readonly jwt: JwtService;
  constructor(config: ConfigService) {
    // Domain-separated signing prevents a socket ticket from authorizing REST.
    this.secret = createHmac('sha256', config.getOrThrow<string>('JWT_SECRET')).update('sprintforge:notification-ticket:v1').digest('hex');
    // Do not inherit JwtModule's session expiresIn defaults: ticket expiry is
    // explicitly bounded by the original session, not a new session lifetime.
    this.jwt = new JwtService({ secret: this.secret });
  }

  async issue(session: { sub: string; exp?: number }) {
    const now = Math.floor(Date.now() / 1000);
    if (!session.sub || !Number.isInteger(session.exp) || session.exp! <= now) throw new UnauthorizedException();
    const exp = Math.min(now + 60, session.exp!);
    const ticket = await this.jwt.signAsync({ sub: session.sub, exp, sessionExpiresAt: session.exp! * 1000 }, { audience: 'notifications', issuer: 'sprintforge', algorithm: 'HS256' });
    return { ticket, expiresAt: exp * 1000 };
  }

  async verify(ticket: unknown) {
    if (typeof ticket !== 'string' || ticket.length > 2048) throw new UnauthorizedException();
    const claims = await this.jwt.verifyAsync<TicketClaims>(ticket, { secret: this.secret, audience: 'notifications', issuer: 'sprintforge', algorithms: ['HS256'] });
    if (typeof claims.sub !== 'string' || !claims.sub || !Number.isSafeInteger(claims.sessionExpiresAt) || claims.sessionExpiresAt <= Date.now() || claims.sessionExpiresAt > Date.now() + 15 * 60 * 1000) throw new UnauthorizedException();
    return claims;
  }
}

@Controller('notifications/connection')
@UseGuards(AuthGuard)
export class NotificationConnectionController {
  constructor(private readonly tickets: NotificationTickets) {}
  @Post()
  @Header('Cache-Control', 'no-store')
  create(@Req() req: { user: { sub: string; exp?: number } }) { return this.tickets.issue(req.user); }
}
