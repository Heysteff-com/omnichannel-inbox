const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createSessionToken, verifySessionToken, SESSION_TTL_SECONDS } = require('../.test-build/session.js');
const { mergeMessages } = require('../.test-build/thread.js');

test('la sesión vence en el límite y no se transfiere a otra configuración', async () => {
  const secrets = { password: 'test', apiKey: 'workspace-a' };
  const token = await createSessionToken(secrets, 0);
  const end = SESSION_TTL_SECONDS * 1000;
  assert.equal(await verifySessionToken(token, secrets, end - 1), true);
  assert.equal(await verifySessionToken(token, secrets, end), false);
  assert.equal(await verifySessionToken(token, { ...secrets, apiKey: 'workspace-b' }, 1), false);
  assert.equal(await verifySessionToken(token + '.extra', secrets, 1), false);
});
test('un refresco actualiza el mensaje sin duplicarlo ni perder el historial', () => {
  const older = { id: '1', created_at: '2026-01-01' };
  const sent = { id: '2', created_at: '2026-01-02', status: 'sent' };
  const read = { ...sent, status: 'read' };
  assert.deepEqual(mergeMessages([older, sent], [read, read]), [older, read]);
});
