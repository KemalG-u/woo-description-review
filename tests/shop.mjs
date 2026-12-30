import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import tls from 'node:tls';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile, unlink, stat, link, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export const key = 'test-key-not-real';
const tmp = resolve('tests/.tmp');
const zip = 'woocommerce.11.4.2.zip';
const read = file => readFile(file, 'utf8');

// Include the host's trust store on Node releases that support it.
if (tls.setDefaultCACertificates) {
  tls.setDefaultCACertificates([...tls.getCACertificates(), ...tls.getCACertificates('system')]);
}

async function wooZip() {
  const directory = resolve(tmp, 'downloads');
  const file = resolve(directory, zip);
  await mkdir(directory, { recursive: true });
  if (await stat(file).catch(() => null)) return directory;
  const lock = file + '.lock';
  for (let attempt = 0; attempt < 600; attempt++) {
    try {
      await writeFile(lock, '', { flag: 'wx' });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (await stat(file).catch(() => null)) return directory;
      await delay(250);
      continue;
    }
    const part = file + '.' + process.pid;
    try {
      if (await stat(file).catch(() => null)) return directory;
      const response = await fetch('https://downloads.wordpress.org/plugin/' + zip, { signal: AbortSignal.timeout(120000) });
      assert.equal(response.status, 200);
      const data = Buffer.from(await response.arrayBuffer());
      assert.equal(data.readUInt32LE(), 0x04034b50);
      await writeFile(part, data);
      await link(part, file);
      return directory;
    } finally {
      await unlink(part).catch(() => {});
      await unlink(lock);
    }
  }
  throw new Error('Timed out waiting for the WooCommerce download');
}

export async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}

export async function start(t, endpoint) {
  const download = await wooZip();
  const allocator = createServer();
  const port = await listen(allocator);
  const origin = 'http://127.0.0.1:' + port;
  const plan = resolve(tmp, 'blueprint-' + process.pid + '.json');
  // Copy a consistent set of sources into the disposable WordPress site.
  // Edits on the host must not change the running API halfway through a test.
  const plugin = resolve('plugin/woo-description-review');
  const files = await readdir(plugin, { recursive: true, withFileTypes: true });
  const destination = '/wordpress/wp-content/plugins/woo-description-review';
  const sources = await Promise.all(files.filter(entry => entry.isFile()).map(async entry => {
    const path = resolve(entry.parentPath, entry.name);
    return {
      step: 'writeFile',
      path: destination + '/' + path.slice(plugin.length + 1).replaceAll('\\', '/'),
      data: await read(path),
    };
  }));
  const steps = [
    { step: 'installPlugin', pluginData: { resource: 'vfs', path: '/wdr-download/' + zip }, options: { activate: true } },
    ...['', '/assets', '/includes'].map(dir => ({ step: 'mkdir', path: destination + dir })),
    ...sources,
    { step: 'activatePlugin', pluginPath: 'woo-description-review/woo-description-review.php' },
    { step: 'runPHP', code: await read('scripts/seed.php') },
    { step: 'runPHP', code: await read('tests/fixtures.php') },
    { step: 'writeFile', path: '/wordpress/wp-content/mu-plugins/wdr-probe.php', data: await read('tests/probe.php') },
  ];
  await writeFile(plan, JSON.stringify({ preferredVersions: { wp: '7.2', php: '8.3' }, features: { networking: true }, steps }));
  const args = [
    ...(process.allowedNodeEnvironmentFlags.has('--experimental-wasm-jspi') || Number(process.versions.node.split('.')[0]) >= 23 && !('Suspending' in WebAssembly) ? ['--experimental-wasm-jspi'] : []),
    resolve('tests/playground.mjs'), 'server', '--port', String(port),
    '--workers', '1', '--wp', '7.2', '--php', '8.3', '--blueprint', plan,
    '--mount-dir', download, '/wdr-download',
    '--define-bool', 'DISABLE_WP_CRON', 'true',
    '--php-ini', 'opcache.validate_timestamps', '0',
    '--php-ini', 'opcache.file_cache_consistency_checks', '0',
  ];
  if (endpoint) args.push('--define', 'WDR_OPENAI_API_KEY', key, '--define', 'WDR_OPENAI_ENDPOINT', endpoint, '--define', 'WDR_OPENAI_TIMEOUT', '2');
  await new Promise(done => allocator.close(done));
  const env = { ...process.env, NODE_USE_SYSTEM_CA: '1' };
  delete env.WDR_OPENAI_API_KEY;
  const child = spawn(process.execPath, args, {
    stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env,
  });
  const kill = () => { if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL'); };
  process.once('exit', kill);
  const closed = once(child, 'exit');
  let ready = false;
  t.after(async () => {
    if (ready && child.exitCode === null) child.stdin.end();
    else kill();
    const deadline = setTimeout(kill, 15000);
    const [code] = await closed;
    clearTimeout(deadline);
    process.off('exit', kill);
    await unlink(plan);
    if (ready) assert.equal(code, 0, 'Playground failed to shut down cleanly');
  });
  await new Promise((done, fail) => {
    let log = '';
    const reject = () => {
      clearTimeout(timer);
      fail(new Error('Playground failed to start: ' + log.replaceAll(key, '[redacted]').slice(-2200)));
    };
    const timer = setTimeout(reject, 150000);
    const output = chunk => {
      log = (log + chunk).slice(-8000);
      if (process.env.WDR_TEST_DEBUG) console.log(String(chunk).replaceAll(key, '[redacted]').slice(-900));
      if (log.includes('Unhandled rejection:')) reject();
      if (log.includes('WDR test server ready')) {
        ready = true;
        clearTimeout(timer);
        done();
      }
    };
    child.stdout.on('data', output);
    child.stderr.on('data', output);
    closed.then(reject, reject);
  });

  async function http(path, options = {}) {
    const url = new URL(path, origin);
    assert.equal(url.origin, origin);
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(30000), ...options });
    const text = await response.text();
    assert.ok(!text.includes(key), 'Credential appeared in an HTTP response');
    return { status: response.status, headers: response.headers, text };
  }
  async function login(user) {
    // The CLI redirects the first request to itself before PHP runs.
    // Follow that GET, then post the test cookie from the actual login form.
    let form = await http('/wp-login.php');
    if (form.status === 302) {
      assert.equal(new URL(form.headers.get('location'), origin).href, origin + '/wp-login.php');
      form = await http('/wp-login.php');
    }
    assert.equal(form.status, 200);
    const cookieCheck = form.headers.getSetCookie().find(line => line.startsWith('wordpress_test_cookie='));
    assert.ok(cookieCheck, 'WordPress did not set its test cookie');
    const result = await http('/wp-login.php', {
      method: 'POST', headers: { Cookie: cookieCheck.split(';')[0], 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ log: user, pwd: 'password', testcookie: '1', 'wp-submit': 'Log In', redirect_to: origin + '/wp-admin/profile.php' }),
    });
    const loginError = result.text.match(/id="login_error"[^>]*>([\s\S]*?)<\/div>/)?.[1].replace(/<[^>]*>/g, '').trim();
    assert.equal(result.status, 302, 'Login for ' + user + ': ' + (loginError || 'unexpected status'));
    const cookie = result.headers.getSetCookie().map(v => v.split(';')[0]).join('; ');
    assert.ok(cookie.split('; ').some(item => item.startsWith('wordpress_logged_in_') &&
      decodeURIComponent(item.split('=')[1]).startsWith(user + '|')), 'Missing session cookie for ' + user);
    const nonce = await http('/wp-admin/admin-ajax.php?action=rest-nonce', { headers: { cookie } });
    assert.match(nonce.text, /^[a-z0-9]{10}$/);
    return { cookie, 'X-WP-Nonce': nonce.text };
  }
  const admin = await login('administrator');
  async function rest(route, method = 'GET', body, headers = admin) {
    const response = await http('/?rest_route=/' + route, {
      method, headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    assert.ok(response.text.startsWith('{'), route + ' HTTP ' + response.status + ': ' + response.text.slice(0, 350));
    const data = JSON.parse(response.text);
    if (response.status >= 400) assert.equal(data.data.status, response.status);
    return { status: response.status, data };
  }
  async function probe(body = {}) {
    const result = await rest('wdr-test/v1/probe', 'POST', body);
    assert.equal(result.status, 200, JSON.stringify(result.data));
    return result.data;
  }
  const { ids, wp, woo } = await probe();
  assert.equal(wp, '7.2');
  assert.equal(woo, '11.4.2');
  const api = (id, path = '', body, method = path ? 'POST' : 'GET', headers) =>
    rest('wdr/v1/products/' + id + path, method, body, headers);
  async function ok(...args) {
    const result = await api(...args);
    assert.equal(result.status, 200, JSON.stringify(result.data).slice(0, 300));
    return result.data;
  }
  async function edit(id) {
    const result = await http(id ? '/wp-admin/post.php?post=' + id + '&action=edit' : '/wp-admin/post-new.php?post_type=product', { headers: admin });
    assert.equal(result.status, 200);
    assert.match(result.text, /id="wdr-app"/);
    const match = result.text.match(/window\.wdrConfig\s*=\s*(\{.*\});/);
    assert.ok(match, 'Missing editor configuration');
    return JSON.parse(match[1]);
  }
  return { http, admin, api, ok, probe, login, ids, edit };
}
