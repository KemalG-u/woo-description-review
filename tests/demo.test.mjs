import test from 'node:test';
import assert from 'node:assert/strict';
import { start } from './shop.mjs';

test('Demo shop', async t => {
  const { ids, ok, api, admin, probe, login, http, edit } = await start(t);
  const mug = ids['stoneware-mug'];
  const apron = ids['linen-apron'];
  await t.test('Editor loads the same state as the API', async () => {
    const initial = await ok(mug);
    const config = await edit(mug);
    assert.equal(config.productId, mug);
    assert.equal(config.isNew, false);
    assert.deepEqual(config.state, initial);
    assert.equal(initial.mode, 'demo');
    assert.equal(initial.model, null);
    assert.equal(initial.draft, null);
    assert.equal(initial.previous, null);
    assert.equal((await edit()).isNew, true);
  });
  const original = (await probe()).content;
  const payload = draft => ({ text: draft.text, revision: draft.revision });
  const store = async state => {
    const response = await http(state.product_url);
    assert.equal(response.status, 200);
    return response.text;
  };
  await t.test('Generation leaves the stored description and the public page untouched', async () => {
    assert.match(original, /İzmir ☕ 🧡 &amp; çay/);
    assert.ok(original.includes('C:\\shop\\mug'));
    const before = await ok(mug);
    assert.match(await store(before), /İzmir ☕ 🧡/);
    const result = await ok(mug, '/generate');
    assert.match(result.draft.text, /350 ml/);
    assert.equal(result.draft.source, 'demo');
    assert.deepEqual(result.draft.warnings, []);
    assert.equal(result.live.html, original);
    assert.equal((await probe()).content, original);
    const page = await store(result);
    assert.match(page, /İzmir ☕ 🧡/);
    assert.doesNotMatch(page, /holds 350 ml/i);
    assert.deepEqual((await ok(mug)).draft, result.draft);
  });
  await t.test('All demo revision styles, unsupported instructions and the shortest version', async () => {
    const initial = await ok(apron, '/generate');
    assert.equal(initial.facts.length, 8);
    assert.match(initial.draft.text, /100% washed linen/);
    assert.match(initial.draft.text, /30 C/);
    assert.match(initial.facts.find(row => row.label === 'Price').value, /48.*[A-Z]{3}/);
    let draft = initial.draft;
    const revise = instruction => api(apron, '/revise', { ...payload(draft), instruction });
    const bad = await revise('Invent a warranty');
    assert.equal(bad.status, 400);
    assert.equal(bad.data.code, 'wdr_demo_instruction');
    assert.equal(bad.data.message, 'Demo mode understands: shorter, longer, bullet points, plainer. Free-form requests need a connected AI model.');
    for (const instruction of ['longer', 'bullets', 'plain', 'shorter', 'shorter']) {
      const { status, data } = await revise(instruction);
      assert.equal(status, 200);
      assert.notEqual(data.draft.text, draft.text);
      assert.equal(data.draft.revision, draft.revision + 1);
      if (instruction === 'longer') assert.ok(data.draft.words > draft.words);
      if (instruction === 'bullets') {
        assert.match(data.draft.text, /^- Material: 100% washed linen$/m);
        assert.equal(data.draft.text.match(/^- /gm).length, 5);
      }
      if (instruction === 'plain') assert.doesNotMatch(data.draft.text, /^- /m);
      if (instruction === 'shorter') assert.ok(data.draft.text.length < draft.text.length);
      draft = data.draft;
    }
    const shortest = await revise('shorter');
    assert.equal(shortest.status, 409);
    assert.match(shortest.data.message, /shortest/);
    assert.deepEqual((await ok(apron)).live, initial.live);
    assert.equal((await ok(apron, '/draft', undefined, 'DELETE')).draft, null);
  });
  await t.test('Manual edits are bounded, cleaned, saved and checked against known units', async () => {
    const { draft } = await ok(mug);
    for (const path of ['/draft', '/accept', '/revise']) {
      const response = await api(mug, path, { ...payload(draft), text: 'ü'.repeat(5001), instruction: 'shorter' });
      assert.equal(response.status, 400);
    }
    const boundary = await ok(mug, '/draft', { ...payload(draft), text: '🧡'.repeat(5000) });
    assert.equal([...boundary.draft.text].length, 5000);
    const text = '<b>Morning cup</b><script>throw 42</script>\u0001\n\n- 350ml\n- 500 ml\n- Tea & coffee \\ north';
    const saved = await ok(mug, '/draft', { ...payload(boundary.draft), text });
    assert.equal(saved.draft.text, 'Morning cup\n\n- 350ml\n- 500 ml\n- Tea & coffee \\ north');
    assert.deepEqual(saved.draft.warnings[0].items, ['500 ml']);
    assert.deepEqual((await ok(mug)).draft, saved.draft);
    for (const path of ['/draft', '/accept', '/revise']) {
      assert.equal((await api(mug, path, { ...payload(draft), instruction: 'shorter' })).status, 409);
    }
    assert.equal((await probe()).content, original);
  });
  await t.test('Accept publishes the edited text, then two restores swap exact raw bytes', async () => {
    const { draft } = await ok(mug);
    const result = await ok(mug, '/accept', { ...payload(draft), text: draft.text.replace('500 ml', 'Sand') });
    const html = '<p>Morning cup</p>\n<ul><li>350ml</li><li>Sand</li><li>Tea &amp; coffee \\ north</li></ul>';
    assert.equal(result.live.html, html);
    assert.equal(result.live.text, 'Morning cup\n\n- 350ml\n- Sand\n- Tea & coffee \\ north');
    assert.equal(result.previous.html, original);
    assert.equal(result.draft, null);
    assert.match(await store(result), /Morning cup/);
    assert.equal((await probe()).content, html);
    const seen = { live_hash: result.live.hash };
    assert.match(seen.live_hash, /^[a-f0-9]{64}$/);
    assert.equal((await ok(mug, '/restore', seen)).previous.html, html);
    const duplicate = await api(mug, '/restore', seen);
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.data.code, 'wdr_live_changed');
    assert.deepEqual(Buffer.from((await probe()).content), Buffer.from(original));
    assert.equal((await ok(mug, '/restore')).previous.html, original);
    assert.equal((await probe()).content, html);
    const external = '<p>Another editor changed this.</p>';
    await probe({ edit: external });
    const restored = await ok(mug, '/restore', seen);
    assert.equal(restored.previous.html, external);
    assert.equal(restored.live.html, original);
    assert.equal((await ok(mug, '/restore')).live.html, external);
  });
  await t.test('A manual save does not reset the base hash after an external edit', async () => {
    const { draft } = await ok(mug, '/generate');
    const edit = 'External change after generation';
    await probe({ edit });
    const saved = await ok(mug, '/draft', { ...payload(draft), text: 'Manual draft' });
    const conflict = await api(mug, '/accept', payload(saved.draft));
    assert.equal(conflict.status, 409);
    assert.equal(conflict.data.code, 'wdr_live_changed');
    assert.equal((await probe()).content, edit);
    assert.deepEqual((await ok(mug)).draft, saved.draft);
  });
  await t.test('Default category is insufficient, global attribute uses term names and title is bounded', async () => {
    const empty = await api(ids['desk-tray'], '/generate');
    assert.equal(empty.status, 422);
    assert.equal(empty.data.code, 'wdr_not_enough_data');
    assert.match(empty.data.message, /category.*attribute/);
    const edge = await ok(ids.edge, '/generate');
    assert.ok(edge.facts.some(row => row.label === 'Finish' && row.value === 'Soft matte'));
    const name = edge.facts.find(row => row.label === 'Name').value;
    assert.match(name, /^Small & Ü/);
    assert.ok(name.length <= 180);
    assert.doesNotMatch(JSON.stringify(edge.facts), /<|neverCopy/);
  });
  await t.test('All routes require a product, editor access and an authenticated nonce', async () => {
    const roles = [{}, { cookie: admin.cookie }, { ...admin, 'X-WP-Nonce': 'wrong' }, await login('subscriber'), await login('contributor')];
    for (const [method, path] of [['GET', ''], ['POST', '/generate'], ['POST', '/revise'], ['POST', '/draft'], ['POST', '/accept'], ['POST', '/restore'], ['DELETE', '/draft']]) {
      for (const headers of roles) {
        const response = await api(mug, path, undefined, method, headers);
        assert.ok([401, 403].includes(response.status), method + ' ' + path + ': ' + response.status);
      }
      assert.equal((await api(ids.post, path, undefined, method)).status, 403);
    }
    const editor = await login('shop_manager');
    assert.equal((await api(mug, '', undefined, 'GET', editor)).status, 200);
    for (const path of ['/accept', '/restore']) {
      assert.equal((await api(mug, path, undefined, 'POST', editor)).status, 403);
    }
  });
  await t.test('WordPress uninstall removes review metadata only', async () => {
    const before = await probe();
    assert.ok(before.meta.includes('_wdr_draft'));
    assert.ok(before.meta.includes('_wdr_previous'));
    const after = await probe({ uninstall: true });
    assert.equal(after.content, before.content);
    assert.equal(after.price, '22');
    assert.deepEqual(after.meta, []);
  });
});
