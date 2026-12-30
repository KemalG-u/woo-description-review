// Saves the plugin's real answers to site/recorded.json for the static page.
// Usage: npm run shop   (in one terminal), then: npm run record
import { writeFileSync } from 'node:fs';

const base = process.env.SHOP_URL || 'http://127.0.0.1:9400';
const REQUESTS = ['shorter', 'longer', 'bullet points', 'plainer'];
const jar = new Map();

async function http(path, options = {}) {
  const response = await fetch(new URL(path, base), {
    redirect: 'manual',
    ...options,
    headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...options.headers },
  });
  for (const line of response.headers.getSetCookie()) {
    const [, key, value] = line.match(/^([^=]+)=([^;]*)/);
    jar.set(key, value);
  }
  const next = response.headers.get('location');
  return next && response.status < 400 ? http(next) : response;
}

await http('/wp-login.php');
await http('/wp-login.php', {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ log: 'admin', pwd: 'password', testcookie: '1', redirect_to: `${base}/wp-admin/profile.php` }),
});
const nonce = (await (await http('/wp-admin/admin-ajax.php?action=rest-nonce')).text()).trim();
const api = async (method, path, body) => {
  const response = await http(path, {
    method,
    headers: { 'X-WP-Nonce': nonce, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const data = await response.json();
  return response.ok ? { data } : { error: { code: data.code, message: data.message, data: { status: data.data.status } } };
};

const recorded = { recorded_at: new Date().toISOString(), products: {} };
for (const slug of ['linen-apron', 'stoneware-mug', 'desk-tray']) {
  const [post] = (await api('GET', `/wp-json/wp/v2/product?slug=${slug}`)).data;
  const url = `/wp-json/wdr/v1/products/${post.id}`;
  await api('DELETE', `${url}/draft`);
  const start = (await api('GET', url)).data;
  if (start.mode !== 'demo') throw new Error('Record in demo mode only.');
  delete start.product_url;
  const entry = { name: post.title.rendered, start, revisions: {} };
  const first = await api('POST', `${url}/generate`);
  entry.generate = first.error ? first : { draft: first.data.draft };
  const queue = first.error ? [] : [first.data.draft.text];
  let revision = first.data?.draft.revision;
  while (queue.length) {
    const text = queue.shift();
    if (entry.revisions[text]) continue;
    if (Object.keys(entry.revisions).length > 60) throw new Error('Too many draft variants to record.');
    entry.revisions[text] = {};
    for (const instruction of REQUESTS) {
      const answer = await api('POST', `${url}/revise`, { text, instruction, revision });
      if (answer.error?.data.status === 409 && !answer.error.code.includes('short') && answer.error.code.includes('revision')) throw new Error(answer.error.message);
      if (answer.data) {
        revision = answer.data.draft.revision;
        queue.push(answer.data.draft.text);
      }
      entry.revisions[text][instruction] = answer.error ? answer : { draft: answer.data.draft };
    }
  }
  await api('DELETE', `${url}/draft`);
  recorded.products[slug] = entry;
  console.log(slug, 'variants:', Object.keys(entry.revisions).length);
}
writeFileSync('site/recorded.json', JSON.stringify(recorded, null, 1));
