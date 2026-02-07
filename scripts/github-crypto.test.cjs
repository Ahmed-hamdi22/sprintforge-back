const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { ConfigService } = require('@nestjs/config');
const { GitHubCrypto } = require('../dist/github-crypto');

const crypto = new GitHubCrypto(new ConfigService({ JWT_SECRET: 'disposable-github-test-key' }));

test('encrypted webhook secrets round-trip and are randomized', () => {
  const secret = crypto.generate();
  const first = crypto.encrypt(secret);
  const second = crypto.encrypt(secret);
  assert.equal(secret.length, 64);
  assert.notEqual(first, second);
  assert.equal(crypto.decrypt(first), secret);
  assert.equal(crypto.decrypt(second), secret);
  assert.throws(() => crypto.decrypt(`${first.slice(0, -4)}AAAA`));
});

test('GitHub SHA-256 signature uses the exact raw body', () => {
  const secret = "It's a Secret to Everybody";
  const body = Buffer.from('Hello, World!');
  const signature = 'sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17';
  assert.equal(crypto.verify(secret, body, signature), true);
  assert.equal(crypto.verify(secret, Buffer.from('Hello, World?'), signature), false);
  assert.equal(crypto.verify(secret, body, 'sha256=invalid'), false);
  assert.equal(crypto.verify(secret, body, undefined), false);
  assert.equal(crypto.verify(secret, body, `sha256=${createHmac('sha256', 'wrong').update(body).digest('hex')}`), false);
});
