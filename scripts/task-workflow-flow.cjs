const assert = require('node:assert/strict');
module.exports = async function taskWorkflow({ request, prisma, token, memberToken, projectId, workspaceId, memberId }) {
  const path = `/projects/${projectId}/tasks`;
  const a = await request(path, 'POST', { title: 'Workflow first', description: 'Initial description', assigneeId: memberId, dueAt: '2026-11-10T00:00:00Z' }, token, 201);
  const b = await request(path, 'POST', { title: 'Workflow second' }, memberToken, 201);
  const c = await request(path, 'POST', { title: 'Workflow third' }, token, 201);
  const outsider = await prisma.user.create({ data: { name: 'Workflow outsider', email: `workflow-${crypto.randomUUID()}@example.invalid`, passwordHash: 'unused' } });
  try {
    assert.equal(a.assignee.id, memberId); assert.equal('passwordHash' in a.assignee, false);
    for (const body of [{ title: '  ' }, { title: null }, { dueAt: 'invalid' }, { dueAt: '2026-02-30' }, { assigneeId: outsider.id }, { priority: null }]) {
      await request(`${path}/${a.id}`, 'PATCH', body, token, 400);
    }
    const updated = await request(`${path}/${a.id}`, 'PATCH', { title: 'Workflow edited', description: 'New description', priority: 'URGENT', assigneeId: null, dueAt: null, expectedRevision: a.revision }, memberToken);
    assert.equal(updated.description, 'New description'); assert.equal(updated.assigneeId, null); assert.equal(updated.dueAt, null);
    assert.equal(updated.revision, a.revision + 1);
    await request(`${path}/${a.id}`, 'PATCH', { title: 'Stale edit', expectedRevision: a.revision }, token, 409);
    const auditBefore = await prisma.activityLog.count({ where: { workspaceId } });
    const noOp = await request(`${path}/${a.id}`, 'PATCH', { priority: updated.priority, expectedRevision: updated.revision }, token);
    assert.equal(noOp.revision, updated.revision);
    assert.equal(await prisma.activityLog.count({ where: { workspaceId } }), auditBefore);
    const reordered = await request(`${path}/${c.id}/move`, 'PATCH', { status: 'TODO', beforeTaskId: a.id, expectedRevision: c.revision }, memberToken);
    const column = reordered.tasks.filter(task => task.status === 'TODO');
    assert.deepEqual(column.map(task => task.id), [c.id, a.id, b.id]);
    assert.deepEqual(column.map(task => task.position), [0, 1, 2]);
    const freshA = reordered.tasks.find(task => task.id === a.id);
    await request(`${path}/${a.id}/move`, 'PATCH', { status: 'IN_PROGRESS', expectedRevision: updated.revision }, token, 409);
    const results = await Promise.all([
      request(`${path}/${a.id}/move`, 'PATCH', { status: 'IN_PROGRESS', expectedRevision: freshA.revision }, token, [200, 409]),
      request(`${path}/${a.id}/move`, 'PATCH', { status: 'DONE', expectedRevision: freshA.revision }, memberToken, [200, 409]),
    ]);
    assert.equal(results.filter(result => result.tasks).length, 1, 'Exactly one concurrent move must win');
    const persisted = await prisma.task.findUnique({ where: { id: a.id } });
    assert.equal(persisted.revision, freshA.revision + 1);
    const foreignProject = await request(`/workspaces/${workspaceId}/projects`, 'POST', { name: 'Workflow boundary', key: 'WF' }, token, 201);
    const foreign = await request(`/projects/${foreignProject.id}/tasks`, 'POST', { title: 'Foreign board task' }, token, 201);
    const freshC = await prisma.task.findUnique({ where: { id: c.id } });
    await request(`${path}/${c.id}/move`, 'PATCH', { status: 'TODO', beforeTaskId: foreign.id, expectedRevision: freshC.revision }, token, 400);
    await request(`/projects/${foreignProject.id}/tasks/${c.id}/move`, 'PATCH', { status: 'TODO', expectedRevision: freshC.revision }, token, 403);
    await request(`${path}/${c.id}/move`, 'PATCH', { status: 'TODO', expectedRevision: freshC.revision }, undefined, 401);
    await prisma.membership.delete({ where: { userId_workspaceId: { userId: memberId, workspaceId } } });
    try {
      await request(`${path}/${c.id}/move`, 'PATCH', { status: 'TODO', expectedRevision: freshC.revision }, memberToken, 403);
      await request(`${path}/${c.id}`, 'PATCH', { description: 'Denied' }, memberToken, 403);
      await request(`${path}/${c.id}`, 'PATCH', { assigneeId: memberId }, token, 400);
    } finally { await prisma.membership.create({ data: { workspaceId, userId: memberId, role: 'MEMBER' } }); }
    const dates = { startsAt: '2026-11-03T00:00:00Z', endsAt: '2026-11-10T00:00:00Z' };
    const sprint = await request(`/projects/${projectId}/sprints`, 'POST', { ...dates, name: 'Workflow history' }, token, 201);
    await request(`/projects/${projectId}/planning/${b.id}`, 'PATCH', { sprintId: sprint.id }, token);
    await request(`${path}/${b.id}`, 'PATCH', { status: 'DONE' }, token);
    await request(`/projects/${projectId}/sprints/${sprint.id}`, 'PATCH', { status: 'ACTIVE' }, token);
    await request(`/projects/${projectId}/sprints/${sprint.id}`, 'PATCH', { status: 'COMPLETED' }, token);
    const locked = await prisma.task.findUnique({ where: { id: b.id } });
    await request(`${path}/${b.id}`, 'PATCH', { status: 'TODO', expectedRevision: locked.revision }, token, 409);
    await request(`${path}/${b.id}/move`, 'PATCH', { status: 'DONE', expectedRevision: locked.revision }, token, 409);
    const readBack = await request(path, 'GET', undefined, token);
    assert.equal(readBack.find(task => task.id === b.id).sprintId, sprint.id);
    console.log('PASS advanced task fields, assignee validation, persisted board ordering, concurrent move exclusion, stale revisions, completed sprint protection, and authorization boundaries');
  } finally {
    await prisma.task.deleteMany({ where: { id: { in: [a.id, b.id, c.id] } } });
    await prisma.user.delete({ where: { id: outsider.id } });
  }
};
