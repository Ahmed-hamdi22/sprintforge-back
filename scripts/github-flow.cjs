const assert = require('node:assert/strict');
const { createHmac, randomUUID } = require('node:crypto');

module.exports = async function githubFlow({ request, prisma, token, memberToken, otherToken, projectId }) {
  const path = `/projects/${projectId}/github`;
  assert.equal(await request(path, 'GET', undefined, token), null);
  await request(path, 'POST', { fullName: 'example/test-repository' }, memberToken, 403);
  await request(path, 'GET', undefined, otherToken, 403);
  const linked = await request(path, 'POST', { fullName: 'Example/Test-Repository' }, token, 201);
  assert.equal(linked.fullName, 'example/test-repository');
  assert.equal(linked.secret.length, 64);
  assert.equal('secret' in await request(path, 'GET', undefined, memberToken), false);
  await request(path, 'POST', { fullName: 'example/other-repository' }, token, 409);
  const stored = await prisma.gitHubRepository.findUnique({ where: { projectId } });
  assert.notEqual(stored.secretCiphertext, linked.secret);

  const base = process.env.API_URL || 'http://localhost:4000';
  async function deliver(payload, secret = linked.secret, delivery = randomUUID(), event = 'pull_request') {
    const body = JSON.stringify(payload);
    const signature = createHmac('sha256', secret).update(body).digest('hex');
    const response = await fetch(`${base}/github/webhook`, { method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'content-type': 'application/json', 'x-github-delivery': delivery, 'x-github-event': event, 'x-hub-signature-256': `sha256=${signature}` }, body });
    return { status: response.status, result: await response.json() };
  }
  const pull = { repository: { full_name: 'Example/Test-Repository' }, action: 'opened', number: 7, pull_request: { title: 'Fix login' } };
  assert.equal((await deliver(pull, 'wrong-secret')).status, 401);
  assert.equal((await deliver({ ...pull, repository: { full_name: 'example/other' } })).status, 401);
  const delivery = randomUUID();
  assert.deepEqual(await deliver(pull, linked.secret, delivery), { status: 200, result: { accepted: true, recorded: true } });
  assert.deepEqual(await deliver(pull, linked.secret, delivery), { status: 200, result: { accepted: true, recorded: false } });
  assert.equal((await deliver({ ...pull, action: 'closed', pull_request: { title: 'Fix login', merged: true } })).status, 200);
  assert.equal((await deliver({ repository: pull.repository, action: 'opened', number: 12, issue: { title: 'Bug' } }, linked.secret, randomUUID(), 'issues')).status, 200);
  assert.equal((await deliver({ repository: pull.repository, ref: 'refs/heads/main' }, linked.secret, randomUUID(), 'push')).status, 200);
  const events = await request(`${path}/events`, 'GET', undefined, memberToken);
  assert.equal(events.items.length, 4);
  assert.equal(events.items.filter(item => item.action === 'opened').length, 2);
  assert.ok(events.items.every(item => item.url.startsWith('https://github.com/example/test-repository/')));
  await request(`${path}/events`, 'GET', undefined, otherToken, 403);
  await request(path, 'DELETE', undefined, memberToken, 403);
  assert.deepEqual(await request(path, 'DELETE', undefined, token), { removed: true });
  assert.equal((await deliver(pull)).status, 401);
  assert.equal(await prisma.gitHubEvent.count({ where: { projectId } }), 0);
  console.log('PASS GitHub linking authorization, signature, replay, event visibility and unlink cascade');
};
