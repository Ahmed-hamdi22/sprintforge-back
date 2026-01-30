require('dotenv').config({ path: '.env.local', quiet: true });
const { PrismaClient } = require('@prisma/client');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const prisma = new PrismaClient();
const base = process.env.API_URL || 'http://localhost:4000';
async function request(path, method, body, token, expected = 200) {
  const response = await fetch(`${base}${path}`, { method, signal: AbortSignal.timeout(30000), headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await response.json(); assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(data)}`); return data;
}
async function main() {
  const users = []; let workspaceId;
  try {
    for (const name of ['Realtime owner', 'Realtime member']) {
      const result = await request('/auth/register', 'POST', { email: `realtime-${randomUUID()}@example.invalid`, name, password: 'safe-test-password' }, undefined, 201);
      users.push(result);
    }
    const workspace = await request('/workspaces', 'POST', { name: 'Realtime isolated workspace' }, users[0].accessToken, 201); workspaceId = workspace.id;
    await prisma.membership.create({ data: { userId: users[1].user.id, workspaceId, role: 'MEMBER' } });
    const project = await request(`/workspaces/${workspaceId}/projects`, 'POST', { name: 'Realtime project', key: 'LIVE' }, users[0].accessToken, 201);
    await require('./realtime-flow.cjs')({ request, prisma, token: users[0].accessToken, memberToken: users[1].accessToken, userId: users[0].user.id, memberId: users[1].user.id, workspaceId, projectId: project.id });
  } finally {
    try { if (workspaceId) await prisma.workspace.delete({ where: { id: workspaceId } }); }
    finally { try { for (const item of users) await prisma.user.deleteMany({ where: { id: item.user.id } }); } finally { await prisma.$disconnect(); } }
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
