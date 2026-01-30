const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CommentsController } = require('../dist/comments');
const { NotificationsController } = require('../dist/feeds');

test('mention hints are emitted only after commit; a failed write emits nothing', async () => {
  for (const fail of [false, true]) {
    let committed = false;
    const delivered = [];
    const tx = {
      membership: { count: async () => 2 },
      comment: { create: async () => ({ id: 'comment', authorId: 'author' }) },
      notification: { createMany: async () => { if (fail) throw Error('Simulated transaction rollback'); } },
      activityLog: { create: async () => ({}) },
    };
    const prisma = {
      task: { findFirst: async () => ({ id: 'task', title: 'Task' }) },
      $transaction: async fn => { const result = await fn(tx); committed = true; return result; },
    };
    const access = { project: async () => ({ workspaceId: 'workspace' }), workspace: async () => ({ role: 'MEMBER' }) };
    const events = { workspaceChanged: async (...args) => { assert.equal(committed, true); delivered.push(args); } };
    const operation = new CommentsController(prisma, access, events).create({ user: { sub: 'author' } }, 'project', 'task', { body: 'Mention', mentionUserIds: ['author', 'recipient'] });
    if (fail) { await assert.rejects(operation); assert.equal(delivered.length, 0); }
    else { await operation; assert.deepEqual(delivered, [['workspace', ['recipient']]]); }
  }
});

test('read-state changes notify the recipient across tabs, never on denied writes', async () => {
  const delivered = [];
  let count = 1;
  const controller = new NotificationsController({ notification: { updateMany: async () => ({ count }) } }, { userChanged: id => delivered.push(id) });
  const req = { user: { sub: 'recipient' } };
  await controller.read(req, 'notification', { read: true });
  await controller.readAll(req);
  assert.deepEqual(delivered, ['recipient', 'recipient']);
  count = 0;
  await assert.rejects(controller.read(req, 'someone-elses-notification', { read: false }));
  await controller.readAll(req);
  assert.equal(delivered.length, 2);
});
