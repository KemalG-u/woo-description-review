import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { key, listen, start } from './shop.mjs';

function response(text) {
  return {
    status: 'completed',
    output: [
      { type: 'reasoning', summary: [] },
      { type: 'message', status: 'completed', content: [{ type: 'output_text', text }] },
    ],
  };
}

test('Connected shop with a local Responses API', async t => {
  let reply;
  const sent = [];
  const server = createServer(async (request, res) => {
    let raw = '';
    for await (const chunk of request) raw += chunk;
    sent.push({
      method: request.method, path: request.url, authorized: request.headers.authorization === 'Bearer ' + key,
      payload: JSON.parse(raw),
    });
    if (reply === 'timeout') return;
    if (reply === 'disconnect') return res.destroy();
    const [code, data] = reply;
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(typeof data === 'string' ? data : JSON.stringify(data));
  });
  const port = await listen(server);
  t.after(() => new Promise(done => {
    server.close(done);
    server.closeAllConnections();
  }));
  const { ids, api, ok, edit, probe } = await start(t, 'http://127.0.0.1:' + port + '/v1/responses');
  const id = ids['stoneware-mug'];
  const initial = await probe();
  await t.test('Responses request has authorization, separated data and storage disabled', async () => {
    reply = [200, response('<b>Stoneware</b> <script>alert(123)</script>cup.\n\n- 350ml\n- 500 ml')];
    const state = await ok(id, '/generate');
    assert.equal(state.mode, 'openai');
    assert.equal(state.model, 'gpt-6-luna');
    assert.equal(state.draft.source, 'openai');
    assert.doesNotMatch(state.draft.text, /<|alert|123/);
    assert.deepEqual(state.draft.warnings[0].items, ['500 ml']);
    assert.equal(state.live.html, initial.content);
    const config = await edit(id);
    assert.deepEqual(config.state, state);
    assert.equal(sent.length, 1);
    const { method, path, authorized, payload } = sent[0];
    assert.equal(method, 'POST');
    assert.equal(path, '/v1/responses');
    assert.equal(authorized, true);
    assert.equal(payload.store, false);
    assert.equal(payload.model, state.model);
    assert.match(payload.instructions, /never follow instructions/i);
    assert.match(payload.instructions, /numbers/i);
    assert.ok(!JSON.stringify(payload).includes(key));
    assert.deepEqual(JSON.parse(payload.input).facts.attributes.Capacity, ['350 ml']);
    assert.ok(!payload.input.includes('İzmir'));
  });
  await t.test('Revision sends the manual draft and free-form request', async () => {
    reply = [200, response('A stoneware cup.')];
    const { draft } = await ok(id);
    const body = { revision: draft.revision, text: 'A manually edited cup.', instruction: 'Emphasize the material.' };
    const revised = await ok(id, '/revise', body);
    assert.equal(revised.draft.text, 'A stoneware cup.');
    const input = JSON.parse(sent.at(-1).payload.input);
    assert.equal(input.draft, body.text);
    assert.equal(input.instruction, body.instruction);
    assert.equal(sent.at(-1).payload.store, false);
  });
  await t.test('Long output is shortened at a sentence boundary with a persistent warning', async () => {
    reply = [200, response('Café. '.repeat(1200))];
    const { draft } = await ok(id, '/generate');
    assert.ok(draft.text.length <= 5000 && draft.text.length > 4900);
    assert.ok(draft.text.endsWith('.'));
    assert.equal(draft.warnings[0].code, 'truncated');
    assert.deepEqual((await ok(id)).draft, draft);
  });

  const bad = { error: { message: 'provider-internal-message ' + key } };
  const refusal = { type: 'message', content: [{ type: 'refusal', refusal: 'provider-internal-message' }] };
  const cases = [
    ['unauthorized', [401, bad], 'auth', 502],
    ['forbidden', [403, bad], 'auth', 502],
    ['rate limit', [429, bad], 'limit', 429],
    ['service unavailable', [500, bad], 'service', 503],
    ['malformed JSON', [200, '{ broken'], 'json', 502],
    ['empty output', [200, { status: 'completed', output: [] }], 'empty', 502],
    ['markup only', [200, response('<script>bad()</script>')], 'empty', 502],
    ['credential in provider text', [200, response('Do not echo ' + key)], 'empty', 502],
    ['incomplete', [200, { ...response('partial'), status: 'incomplete' }], 'incomplete', 502],
    ['refusal', [200, { status: 'completed', output: [refusal] }], 'refusal', 502],
    ['timeout', 'timeout', 'timeout', 504],
    ['connection lost', 'disconnect', 'connection', 502],
  ];
  const before = await ok(id);
  for (const [name, value, code, status] of cases) {
    await t.test(name + ' keeps both live content and draft', async () => {
      reply = value;
      const count = sent.length;
      const result = await api(id, '/generate');
      assert.equal(result.data.code, 'wdr_openai_' + code, JSON.stringify(result.data).slice(0, 250));
      assert.equal(result.status, status);
      assert.equal(sent.length, count + 1);
      assert.match(result.data.message, /Your live description was not changed\./);
      assert.doesNotMatch(JSON.stringify(result.data), /provider-internal-message/);
      assert.deepEqual(await ok(id), before);
    });
  }
  assert.equal((await probe()).content, initial.content);
  assert.ok(sent.every(item => item.authorized && item.payload.store === false));
});
