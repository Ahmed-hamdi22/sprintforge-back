const assert = require('node:assert/strict');

module.exports = async function analyticsFlow({ request, token, memberToken, otherToken, projectId }) {
  const path = `/projects/${projectId}/analytics`;
  const overview = await request(path, 'GET', undefined, memberToken);
  assert.equal(overview.projectId, projectId);
  assert.equal(overview.total, Object.values(overview.status).reduce((sum, value) => sum + value, 0));
  assert.equal(overview.window, '30d');
  assert.equal((await request(`${path}?window=7d`, 'GET', undefined, token)).window, '7d');
  await request(`${path}?window=all`, 'GET', undefined, token, 400);
  await request(path, 'GET', undefined, otherToken, 403);
  const sprints = await request(`${path}/sprints`, 'GET', undefined, memberToken);
  assert.ok(Array.isArray(sprints));
  await request(`${path}/sprints`, 'GET', undefined, otherToken, 403);

  const base = process.env.API_URL || 'http://localhost:4000';
  const response = await fetch(`${base}${path}/export.csv`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/csv/);
  assert.match(response.headers.get('content-disposition'), /attachment/);
  assert.match(await response.text(), /^"id","title","status","priority","storyPoints","createdAt","updatedAt"/);
  assert.equal((await fetch(`${base}${path}/export.csv`)).status, 401);
  assert.equal((await fetch(`${base}${path}/export.csv`, { headers: { authorization: `Bearer ${otherToken}` } })).status, 403);
  console.log('PASS project analytics authorization, windows, sprint metrics, and CSV export');
};
