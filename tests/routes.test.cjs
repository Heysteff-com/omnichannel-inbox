const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

// Ejecuta el handler real con entorno y SDK privados de esta prueba.
function load(path, imports, env) {
  const { outputText } = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  runInNewContext(outputText, {
    exports, process: { env }, Response, File, console,
    require(name) { assert.ok(name in imports, name); return imports[name]; },
  });
  return exports;
}

test('dos operadores, canal ajeno, cambio de bot y revocación inmediata', async () => {
  const env = { HEYSTEFF_CUSTOMER_ID: 'a' };
  const allowed = { a: [{ id: 'a' }], b: [{ id: 'b' }] };
  const sent = new Map();
  let paused = false;
  let attempts = 0;
  class Heysteff {
    customers = { listChannels: async id => allowed[id] };
    conversations = {
      get: async id => ({ channel_connection_id: id, channel: 'sms', external_user_id: 'fixture' }),
      pauseBot: async () => ({ paused: paused = true }),
      resumeBot: async () => ({ paused: paused = false }),
    };
    messages = { send: async (message, { idempotencyKey }) => {
      attempts++;
      if (!sent.has(idempotencyKey)) sent.set(idempotencyKey, message);
      return sent.get(idempotencyKey);
    } };
  }
  const imports = {
    '@/lib/heysteff': load('lib/heysteff.ts', { 'server-only': {}, '@heysteff/sdk': { Heysteff } }, env),
    '@/lib/channels': load('lib/channels.ts', {}, env),
  };
  const route = name => load('app/api/conversations/[id]/' + name + '/route.ts', imports, env).POST;
  const post = route('messages');
  const bot = route('bot');
  const params = id => ({ params: Promise.resolve({ id }) });
  const send = id => {
    const form = new FormData();
    form.set('client_id', 'request-1');
    form.set('text', 'Prueba');
    return post(new Request('https://example.invalid', { method: 'POST', body: form }), params(id));
  };
  const toggle = (id, state) => bot(new Request('https://example.invalid', {
    method: 'POST', body: JSON.stringify({ paused: state }),
  }), params(id));
  assert.equal((await send('b')).status, 404);
  assert.equal(attempts, 0);
  const results = await Promise.all([send('a'), send('a')]);
  assert.deepEqual(results.map(r => r.status), [200, 200]);
  assert.deepEqual([...sent.keys()], ['inbox-request-1']);
  assert.equal((await toggle('a', true)).status, 200);
  assert.ok(paused);
  allowed.a = [];
  assert.equal((await toggle('a', false)).status, 404);
  assert.ok(paused);
  env.HEYSTEFF_CUSTOMER_ID = 'b';
  assert.equal((await send('a')).status, 404);
  assert.equal((await toggle('b', false)).status, 200);
  assert.equal(paused, false);
});
