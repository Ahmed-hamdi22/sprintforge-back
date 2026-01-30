const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { JwtService } = require('@nestjs/jwt');
const { ConfigService } = require('@nestjs/config');
const { io } = require('socket.io-client');
const { NotificationTickets } = require('../dist/notification-tickets');
const { NotificationEvents } = require('../dist/notification-events');
const { NotificationsGateway } = require('../dist/notifications.gateway');
const { PrismaService } = require('../dist/prisma.service');
const origin = 'http://localhost:3100';
const users = new Set(['alice', 'bob']);
const members = new Set(['alice']);
let app, base, tickets, events;
const sockets = [];

before(async () => {
  class TestModule {}
  Module({ providers: [NotificationTickets, NotificationEvents, NotificationsGateway,
    { provide: ConfigService, useValue: new ConfigService({ JWT_SECRET: 'test-only-secret', FRONTEND_ORIGIN: origin }) },
    { provide: JwtService, useValue: new JwtService({ secret: 'test-only-secret' }) },
    { provide: PrismaService, useValue: {
      user: { findUnique: async ({ where }) => users.has(where.id) ? { id: where.id } : null },
      membership: { findMany: async ({ where }) => where.userId.in.filter(id => members.has(id)).map(userId => ({ userId })) },
    } },
  ] })(TestModule);
  app = await NestFactory.create(TestModule, { logger: false });
  await app.listen(0, '127.0.0.1'); base = await app.getUrl();
  tickets = app.get(NotificationTickets); events = app.get(NotificationEvents);
});
after(async () => { for (const socket of sockets) socket.disconnect(); await app?.close(); });

async function connect(ticket, requestOrigin = origin) {
  const socket = io(`${base}/notifications`, { transports: ['websocket'], auth: { ticket }, extraHeaders: { Origin: requestOrigin }, reconnection: false, forceNew: true, timeout: 3000 });
  sockets.push(socket);
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', error => { socket.disconnect(); reject(error); });
  });
}
const issue = async (sub, seconds = 60) => (await tickets.issue({ sub, exp: Math.floor(Date.now() / 1000) + seconds })).ticket;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function next(socket, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.off(event, listener); reject(Error(`Missing ${event}`)); }, 4000);
    const listener = data => { clearTimeout(timer); resolve(data); };
    socket.once(event, listener);
  });
}

test('real handshake rejects missing, forged, REST, deleted-user and wrong-origin credentials', async () => {
  await assert.rejects(connect(undefined), error => error.data.code === 'AUTH_REQUIRED');
  await assert.rejects(connect('forged'), error => error.data.code === 'AUTH_REQUIRED');
  const session = await app.get(JwtService).signAsync({ sub: 'alice' });
  await assert.rejects(connect(session), error => error.data.code === 'AUTH_REQUIRED');
  await assert.rejects(connect(await issue('deleted')), error => error.data.code === 'AUTH_REQUIRED');
  await assert.rejects(connect(await issue('alice'), 'https://untrusted.invalid'), error => error.data.code === 'ORIGIN_DENIED');
});

test('recipient rooms isolate content-free hints, ignore client room selection, and filter revoked membership', async () => {
  const alice = await connect(await issue('alice')), bob = await connect(await issue('bob'));
  let bobEvents = 0, aliceEvents = 0;
  bob.on('notifications:changed', () => bobEvents++); alice.on('notifications:changed', () => aliceEvents++);
  bob.emit('join', 'recipient:alice');
  const changed = next(alice, 'notifications:changed');
  await events.workspaceChanged('workspace', ['alice', 'alice', 'bob']);
  assert.deepEqual(await changed, { version: 1 });
  await delay(60); assert.equal(bobEvents, 0); assert.equal(aliceEvents, 1);
  members.delete('alice');
  await events.workspaceChanged('workspace', ['alice']); await delay(60);
  assert.equal(aliceEvents, 1, 'revoked membership cannot receive workspace hints');
  const readChanged = next(bob, 'notifications:changed'); events.userChanged('bob');
  assert.deepEqual(await readChanged, { version: 1 });
  alice.disconnect(); bob.disconnect(); members.add('alice');
});

test('socket session expires even when transport remains connected; expired tickets cannot reconnect', async () => {
  const ticket = await issue('alice', 2), socket = await connect(ticket);
  await next(socket, 'notifications:session-expired');
  await delay(50); assert.equal(socket.connected, false);
  await assert.rejects(connect(ticket), error => error.data.code === 'AUTH_REQUIRED');
});
