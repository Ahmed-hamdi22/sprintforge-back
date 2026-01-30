const { test } = require('node:test');
const assert = require('node:assert/strict');
const { JwtService } = require('@nestjs/jwt');
const { ConfigService } = require('@nestjs/config');
const { NotificationTickets } = require('../dist/notification-tickets');
const jwt = new JwtService({ secret: 'test-only-session-signing-key', signOptions: { expiresIn: '15m' } });
const tickets = new NotificationTickets(new ConfigService({ JWT_SECRET: 'test-only-session-signing-key' }));

test('socket tickets are short-lived and cannot authorize REST sessions', async () => {
  const exp = Math.floor(Date.now() / 1000) + 900;
  const issued = await tickets.issue({ sub: 'recipient', exp });
  const claims = await tickets.verify(issued.ticket);
  assert.equal(claims.sub, 'recipient');
  assert.equal(claims.sessionExpiresAt, exp * 1000);
  assert.ok(issued.expiresAt <= Date.now() + 60000);
  await assert.rejects(jwt.verifyAsync(issued.ticket));
  await assert.rejects(tickets.verify(await jwt.signAsync({ sub: 'recipient' })));
  await assert.rejects(tickets.verify(`${issued.ticket.slice(0, -8)}tampered`));
  await assert.rejects(tickets.verify(null));
});

test('tickets cannot outlive the original session or mint from an expired session', async () => {
  const exp = Math.floor(Date.now() / 1000) + 20;
  assert.equal((await tickets.issue({ sub: 'recipient', exp })).expiresAt, exp * 1000);
  await assert.rejects(tickets.issue({ sub: 'recipient', exp: exp - 30 }));
  await assert.rejects(tickets.issue({ sub: 'recipient' }));
  await assert.rejects(tickets.issue({ sub: '', exp }));
});
