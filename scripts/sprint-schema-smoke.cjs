require('dotenv').config({ path: '.env.test.local', quiet: true });
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
let workspaceId;
async function main() {
  try {
    const workspace = await prisma.workspace.create({ data: { name: 'Sprint schema test', slug: `schema-${randomUUID()}` } });
    workspaceId = workspace.id;
    const project = await prisma.project.create({ data: { workspaceId, name: 'Sprint test', key: 'TEST' } });
    const sprint = await prisma.sprint.create({ data: { projectId: project.id, name: 'Iteration 1', startsAt: new Date('2026-11-02'), endsAt: new Date('2026-11-16') } });
    assert.equal(sprint.status, 'PLANNED');
    const task = await prisma.task.create({ data: { projectId: project.id, sprintId: sprint.id, title: 'Plan iteration' } });
    assert.equal(task.storyPoints, 0);
    const estimated = await prisma.task.update({ where: { id: task.id }, data: { storyPoints: 5 } });
    assert.equal(estimated.storyPoints, 5);
    await prisma.sprint.delete({ where: { id: sprint.id } });
    assert.equal((await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).sprintId, null);
    console.log('PASS sprint persistence, planned default, task estimates, and task preservation when sprint deleted');
  } finally {
    if (workspaceId) await prisma.workspace.delete({ where: { id: workspaceId } });
    await prisma.$disconnect();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
