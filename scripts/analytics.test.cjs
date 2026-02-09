const { test } = require('node:test');
const assert = require('node:assert/strict');
const { AnalyticsController } = require('../dist/analytics');

test('project overview aggregates only authorized project rows', async () => {
  const calls = [];
  const prisma = { task: {
    groupBy: async query => { calls.push(query.where.projectId); return query.by[0] === 'status' ? [{ status: 'DONE', _count: { _all: 2 }, _sum: { storyPoints: 5 } }] : [{ priority: 'HIGH', _count: { _all: 2 } }]; },
    count: async query => { calls.push(query.where.projectId); return 1; },
  } };
  const access = { project: async (user, project) => { if (user !== 'member' || project !== 'allowed') throw new Error('denied'); } };
  const controller = new AnalyticsController(prisma, access);
  const report = await controller.overview({ user: { sub: 'member' } }, 'allowed', '7d');
  assert.equal(report.total, 2);
  assert.equal(report.status.DONE, 2);
  assert.equal(report.status.TODO, 0);
  assert.equal(report.points.DONE, 5);
  assert.equal(report.priority.HIGH, 2);
  assert.equal(report.window, '7d');
  assert.deepEqual(calls, ['allowed', 'allowed', 'allowed', 'allowed', 'allowed']);
  await assert.rejects(controller.overview({ user: { sub: 'outsider' } }, 'allowed'));
  await assert.rejects(controller.overview({ user: { sub: 'member' } }, 'allowed', 'all'));
});

test('sprint report counts completed points without exposing task rows', async () => {
  const prisma = { sprint: { findMany: async query => {
    assert.equal(query.where.projectId, 'allowed');
    assert.equal(query.take, 12);
    return [{ id: 'sprint', name: 'Release', status: 'ACTIVE', startsAt: new Date(), endsAt: new Date(), completedAt: null, tasks: [{ status: 'DONE', storyPoints: 3 }, { status: 'TODO', storyPoints: 5 }] }];
  } } };
  const controller = new AnalyticsController(prisma, { project: async () => ({}) });
  const [report] = await controller.sprints({ user: { sub: 'member' } }, 'allowed');
  assert.equal(report.taskCount, 2);
  assert.equal(report.completedTasks, 1);
  assert.equal(report.plannedPoints, 8);
  assert.equal(report.completedPoints, 3);
  assert.equal('tasks' in report, false);
});
