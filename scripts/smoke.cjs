require('dotenv').config({ path: '.env.local' });
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const base = process.env.API_URL || 'http://localhost:4000';
const email = `smoke-${randomUUID()}@example.invalid`;
const otherEmail = `smoke-${randomUUID()}@example.invalid`;
let userId;
let otherUserId;
let workspaceId;

async function request(path, method, body, token, expected = 200) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(data)}`);
  return data;
}

async function main() {
  try {
    const registered = await request('/auth/register', 'POST', { email, name: 'Smoke User', password: 'safe-test-password' }, undefined, 201);
    userId = registered.user.id;
    const login = await request('/auth/login', 'POST', { email, password: 'safe-test-password' }, undefined, 201);
    assert.equal(login.user.id, userId);
    const token = login.accessToken;
    await request('/workspaces', 'GET', undefined, undefined, 401);
    const workspace = await request('/workspaces', 'POST', { name: 'Smoke Workspace' }, token, 201);
    workspaceId = workspace.id;
    const project = await request(`/workspaces/${workspace.id}/projects`, 'POST', { name: 'Smoke Project', key: 'SMOKE' }, token, 201);
    const task = await request(`/projects/${project.id}/tasks`, 'POST', { title: 'Smoke Task' }, token, 201);
    const updated = await request(`/projects/${project.id}/tasks/${task.id}`, 'PATCH', { status: 'DONE' }, token);
    assert.equal(updated.status, 'DONE');
    const tasks = await request(`/projects/${project.id}/tasks`, 'GET', undefined, token);
    assert.equal(tasks[0].id, task.id);
    const other = await request('/auth/register', 'POST', { email: otherEmail, name: 'Other User', password: 'safe-test-password' }, undefined, 201);
    otherUserId = other.user.id;
    await request(`/projects/${project.id}/tasks`, 'GET', undefined, other.accessToken, 403);
    const stored = await prisma.task.findUnique({ where: { id: task.id } });
    assert.equal(stored.status, 'DONE');
    console.log('PASS register, login, unauthenticated rejection, workspace, project, task create/update/read, cross-workspace rejection, Neon read/write');
  } finally {
    if (workspaceId) await prisma.workspace.delete({ where: { id: workspaceId } });
    if (userId) await prisma.user.delete({ where: { id: userId } });
    if (otherUserId) await prisma.user.delete({ where: { id: otherUserId } });
    await prisma.$disconnect();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
