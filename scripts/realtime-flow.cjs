const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { io } = require('socket.io-client');

module.exports = async function realtimeFlow({ request, prisma, token, memberToken, memberId, userId, workspaceId, projectId }) {
  const sockets = [];
  const counts = new Map();
  let outsiderId, taskId, revoked = false;
  const base = process.env.API_URL || 'http://localhost:4000';
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  function changed(socket) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { socket.off('notifications:changed', listener); reject(Error('Missing committed notification hint')); }, 15000);
      const listener = data => { clearTimeout(timer); resolve(data); };
      socket.once('notifications:changed', listener);
    });
  }
  async function connect(auth) {
    const { ticket } = await request('/notifications/connection', 'POST', {}, auth, 201);
    const socket = io(`${base}/notifications`, { auth: { ticket }, transports: ['websocket'], reconnection: false, forceNew: true, timeout: 10000, extraHeaders: { Origin: process.env.FRONTEND_ORIGIN || 'http://localhost:3000' } });
    sockets.push(socket); counts.set(socket, 0);
    socket.on('notifications:changed', data => { assert.deepEqual(data, { version: 1 }); counts.set(socket, counts.get(socket) + 1); });
    await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
    return socket;
  }
  async function mutateBoth(a, b, fn) {
    const pending = [changed(a), changed(b)];
    const [result] = await Promise.all([fn(), ...pending]); return result;
  }
  try {
    await request('/notifications/connection', 'POST', {}, undefined, 401);
    const outsider = await request('/auth/register', 'POST', { email: `realtime-${randomUUID()}@example.invalid`, name: 'Realtime outsider', password: 'safe-test-password' }, undefined, 201);
    outsiderId = outsider.user.id;
    const owner = await connect(token), memberA = await connect(memberToken), memberB = await connect(memberToken), outside = await connect(outsider.accessToken);
    const task = await request(`/projects/${projectId}/tasks`, 'POST', { title: 'Realtime isolated task' }, token, 201); taskId = task.id;
    const path = `/projects/${projectId}/tasks/${taskId}/comments`;
    const comment = await mutateBoth(memberA, memberB, () => request(path, 'POST', { body: 'Realtime mention', mentionUserIds: [userId, memberId] }, token, 201));
    const inbox = await request('/notifications', 'GET', undefined, memberToken);
    const notification = inbox.items.find(item => item.commentId === comment.id);
    assert.ok(notification, 'hint must follow a visible committed notification');
    assert.equal(counts.get(owner), 0, 'self mentions do not create notifications');
    assert.equal(counts.get(outside), 0, 'unrelated accounts receive no hints');
    await mutateBoth(memberA, memberB, () => request(`/notifications/${notification.id}/read`, 'PATCH', { read: true }, memberToken));
    assert.ok((await prisma.notification.findUnique({ where: { id: notification.id } })).readAt);
    await mutateBoth(memberA, memberB, () => request(`/notifications/${notification.id}/read`, 'PATCH', { read: false }, memberToken));
    await mutateBoth(memberA, memberB, () => request('/notifications/read-all', 'PATCH', {}, memberToken));
    const before = counts.get(memberB);
    await request(path, 'POST', { body: 'Invalid mention', mentionUserIds: [outsiderId] }, token, 400);
    await wait(150); assert.equal(counts.get(memberB), before);
    assert.equal(await prisma.comment.count({ where: { taskId } }), 1, 'failed mutation must not persist a comment');
    await mutateBoth(memberA, memberB, () => request(`${path}/${comment.id}`, 'PATCH', { body: 'Removed mention', mentionUserIds: [] }, token));
    assert.equal(await prisma.notification.count({ where: { commentId: comment.id } }), 0);
    memberA.disconnect();
    const pending = changed(memberB);
    await Promise.all([request(`${path}/${comment.id}`, 'PATCH', { body: 'Mention while offline', mentionUserIds: [memberId] }, token), pending]);
    const reconnected = await connect(memberToken);
    assert.ok((await request('/notifications', 'GET', undefined, memberToken)).items.some(item => item.commentId === comment.id), 'reconnect reconciliation must recover missed updates from REST');
    await mutateBoth(reconnected, memberB, () => request(`${path}/${comment.id}`, 'DELETE', undefined, token));
    const retained = await mutateBoth(reconnected, memberB, () => request(path, 'POST', { body: 'Revocation case', mentionUserIds: [memberId] }, token, 201));
    await prisma.membership.delete({ where: { userId_workspaceId: { userId: memberId, workspaceId } } }); revoked = true;
    const beforeRevoke = counts.get(memberB);
    await request(`${path}/${retained.id}`, 'DELETE', undefined, token);
    await wait(150); assert.equal(counts.get(memberB), beforeRevoke, 'revoked members receive no workspace hints');
    assert.equal((await request('/notifications', 'GET', undefined, memberToken)).unreadCount, 0);
    assert.equal(counts.get(outside), 0);
    console.log('PASS realtime committed mentions, removals/deletions, cross-tab read state, recipient isolation, failed writes, reconnect reconciliation, and revoked membership');
  } finally {
    for (const socket of sockets) socket.disconnect();
    if (revoked) await prisma.membership.create({ data: { userId: memberId, workspaceId, role: 'MEMBER' } });
    if (taskId) await prisma.task.deleteMany({ where: { id: taskId } });
    if (outsiderId) await prisma.user.deleteMany({ where: { id: outsiderId } });
  }
};
