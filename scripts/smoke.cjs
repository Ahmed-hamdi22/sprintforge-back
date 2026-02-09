require('dotenv').config({ path: '.env.local' });
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const base = process.env.API_URL || 'http://localhost:4000';
const frontend = process.env.FRONTEND_URL;
const email = `smoke-${randomUUID()}@example.invalid`;
const otherEmail = `smoke-${randomUUID()}@example.invalid`;
let userId;
let otherUserId;
let githubOutsiderId;
let workspaceId;

async function request(path, method, body, token, expected = 200) {
  const url = frontend ? `${frontend}${path.startsWith('/auth/') ? '/api' : '/api/data'}${path}` : `${base}${path}`;
  const response = await fetch(url, {
    method,
    signal: AbortSignal.timeout(30000),
    headers: { 'content-type': 'application/json', ...(token ? frontend ? { cookie: token } : { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  const wanted = frontend && path.startsWith('/auth/') && expected === 201 ? 200 : expected;
  if (Array.isArray(wanted)) assert.ok(wanted.includes(response.status), `${method} ${path}: unexpected ${response.status}`);
  else assert.equal(response.status, wanted, `${method} ${path}: ${JSON.stringify(data)}`);
  if (frontend && path.startsWith('/auth/') && response.ok) {
    const cookie = response.headers.get('set-cookie');
    assert.ok(cookie?.includes('HttpOnly'), 'Session cookie must be HTTP only');
    data.accessToken = cookie.split(';')[0];
  }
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
    await request(`/workspaces/${workspace.id}/invitations`, 'GET', undefined, other.accessToken, 403);
    await request(`/workspaces/${workspace.id}/members`, 'GET', undefined, other.accessToken, 403);
    const invitation = await request(`/workspaces/${workspace.id}/invitations`, 'POST', { email: otherEmail, role: 'MEMBER' }, token, 201);
    await request('/invitations/accept', 'POST', { token: invitation.token }, token, 403);
    const listed = await request(`/workspaces/${workspace.id}/invitations`, 'GET', undefined, token);
    assert.equal('tokenHash' in listed[0], false);
    const storedInvitation = await prisma.workspaceInvitation.findUnique({ where: { id: invitation.id } });
    assert.notEqual(storedInvitation.tokenHash, invitation.token);
    await request('/invitations/accept', 'POST', { token: invitation.token }, other.accessToken, 201);
    await request('/invitations/accept', 'POST', { token: invitation.token }, other.accessToken, 409);
    await request(`/workspaces/${workspace.id}/invitations`, 'POST', { email: otherEmail, role: 'ADMIN' }, token, 409);
    await request(`/workspaces/${workspace.id}/invitations`, 'POST', { email: 'denied@example.invalid', role: 'MEMBER' }, other.accessToken, 403);
    const team = await request(`/workspaces/${workspace.id}/members`, 'GET', undefined, other.accessToken);
    assert.equal(team.role, 'MEMBER');
    assert.equal(team.members.length, 2);
    console.log('PASS authentication, task setup, invitation acceptance, and team membership; testing collaboration');
    await require('./collaboration-flow.cjs')({ request, prisma, token, memberToken: other.accessToken, userId, memberId: otherUserId, projectId: project.id, workspaceId, taskId: task.id });
    await require('./task-workflow-flow.cjs')({ request, prisma, token, memberToken: other.accessToken, memberId: otherUserId, projectId: project.id, workspaceId });
    await require('./realtime-flow.cjs')({ request, prisma, token, memberToken: other.accessToken, userId, memberId: otherUserId, projectId: project.id, workspaceId });
    const githubOutsider = await request('/auth/register', 'POST', { email: `github-${randomUUID()}@example.invalid`, name: 'GitHub Outsider', password: 'safe-test-password' }, undefined, 201);
    githubOutsiderId = githubOutsider.user.id;
    await require('./github-flow.cjs')({ request, prisma, token, memberToken: other.accessToken, otherToken: githubOutsider.accessToken, projectId: project.id });
    await require('./analytics-flow.cjs')({ request, token, memberToken: other.accessToken, otherToken: githubOutsider.accessToken, projectId: project.id });
    if (process.env.FRONTEND_E2E_ROOT) {
      const path = require('node:path');
      await new Promise((resolve, reject) => {
        const child = require('node:child_process').spawn(process.execPath, [path.join(process.env.FRONTEND_E2E_ROOT, 'node_modules/@playwright/test/cli.js'), 'test'], {
          cwd: process.env.FRONTEND_E2E_ROOT,
          stdio: 'inherit',
          env: { ...process.env, E2E_EMAIL: email, E2E_MEMBER_EMAIL: otherEmail, E2E_MEMBER_ID: otherUserId },
        });
        child.once('error', reject);
        child.once('exit', code => code === 0 ? resolve() : reject(new Error(`Browser tests exited with code ${code}`)));
      });
    }
    await require('./sprint-flow.cjs')({ request, prisma, token, memberToken: other.accessToken, projectId: project.id, workspaceId, taskId: task.id });
    await request(`/workspaces/${workspace.id}/projects`, 'POST', { name: 'Denied Project', key: 'DENIED' }, other.accessToken, 403);
    await request(`/projects/${project.id}/tasks`, 'GET', undefined, other.accessToken);
    const memberTask = await request(`/projects/${project.id}/tasks`, 'POST', { title: 'Member Task' }, other.accessToken, 201);
    await request(`/projects/${project.id}/tasks/${memberTask.id}`, 'PATCH', { status: 'IN_PROGRESS' }, other.accessToken);
    await prisma.membership.update({ where: { userId_workspaceId: { userId: otherUserId, workspaceId: workspace.id } }, data: { role: 'ADMIN' } });
    await request(`/workspaces/${workspace.id}/projects`, 'POST', { name: 'Admin Project', key: 'ADMIN' }, other.accessToken, 201);
    const stored = await prisma.task.findUnique({ where: { id: task.id } });
    assert.equal(stored.status, 'DONE');
    console.log(`PASS ${frontend ? 'frontend cookie proxy' : 'backend API'}: auth, invitations, token replay rejection, team membership, role permissions, isolation, Neon persistence`);
  } catch (error) {
    console.error('Smoke test failed before cleanup:', error);
    throw error;
  } finally {
    const failures = [];
    async function clean(label, operation) {
      try { await operation(); }
      catch (cause) { failures.push(new Error(`Failed to clean ${label}`, { cause })); }
    }
    if (workspaceId) await clean(`workspace ${workspaceId}`, () => prisma.workspace.delete({ where: { id: workspaceId } }));
    if (userId) await clean(`user ${userId}`, () => prisma.user.delete({ where: { id: userId } }));
    if (otherUserId) await clean(`user ${otherUserId}`, () => prisma.user.delete({ where: { id: otherUserId } }));
    if (githubOutsiderId) await clean(`user ${githubOutsiderId}`, () => prisma.user.delete({ where: { id: githubOutsiderId } }));
    await prisma.$disconnect();
    if (failures.length) throw new AggregateError(failures, 'Smoke fixture cleanup failed');
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
