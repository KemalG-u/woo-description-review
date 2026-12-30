/*
 * Replays recorded.json (saved from the real plugin by scripts/record.mjs) to the plugin's own
 * review.js. Only the answers that were recorded are shown; nothing is written here.
 */
const app = document.getElementById('wdr-app');
const byId = (id) => document.getElementById(id);
const pictures = {
  'linen-apron': '<svg viewBox="0 0 120 150"><path d="M44 12c0 22 32 22 32 0" fill="none" stroke="#17352f" stroke-width="4"/><path d="M42 14h36l6 40c4 6 14 8 18 8v74H18V62c4 0 14-2 18-8z" fill="#cbbf9f"/><path d="M34 86h24v26H34zM62 86h24v26H62z" fill="#b8aa85"/></svg>',
  'stoneware-mug': '<svg viewBox="0 0 150 120"><path d="M104 38h14c26 0 26 44 0 44h-14" fill="none" stroke="#8fa39d" stroke-width="10"/><path d="M26 22h82v66c0 12-8 18-18 18H44c-10 0-18-6-18-18z" fill="#a9bab5"/><g fill="#4c5b57"><circle cx="44" cy="44" r="2"/><circle cx="66" cy="60" r="2.5"/><circle cx="88" cy="40" r="2"/><circle cx="52" cy="80" r="2"/><circle cx="84" cy="84" r="2.5"/><circle cx="72" cy="34" r="1.5"/></g></svg>',
  'desk-tray': '<svg viewBox="0 0 170 100"><path d="M20 40h130l12 40H8z" fill="#b98f63"/><path d="M8 80h154v10H8z" fill="#96704a"/><path d="M34 48h102l7 24H27z" fill="#a57d53"/></svg>',
};
let recorded;
try {
  const response = await fetch('recorded.json');
  if (!response.ok) throw new Error();
  recorded = await response.json();
} catch {
  app.innerHTML = '<p class="loading">The recording did not load. Reload the page, or open the live shop instead.</p>';
  throw new Error('recorded.json did not load');
}

const realFetch = window.fetch;
let product;
let state;
let conflict = false;
const listeners = [];
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const count = (text) => (text.match(/[\p{L}\p{N}]+(?:[.,'’-][\p{L}\p{N}]+)*/gu) || []).length;
const notRecorded = (what) => reply(400, { code: 'replay', message: `${what} is not part of this recording. Open the real shop to try it.` });

// Same layout rules as the plugin: blank line = paragraph, "- " = list item.
function showInStore(text, changed) {
  const box = byId('product-text');
  const nodes = [];
  text.split(/\n\s*\n/).forEach((block) => {
    const lines = block.split('\n');
    let list = null;
    lines.forEach((line) => {
      const item = line.startsWith('- ');
      if (item && !list) nodes.push(list = document.createElement('ul'));
      if (!item) list = null;
      const node = document.createElement(item ? 'li' : 'p');
      node.textContent = item ? line.slice(2) : line;
      if (item) list.append(node); else nodes.push(node);
    });
  });
  box.replaceChildren(...nodes);
  box.classList.remove('changed');
  if (changed) { void box.offsetWidth; box.classList.add('changed'); }
}

window.fetch = async (url, options = {}) => {
  const path = String(url).match(/\/products\/replay(\/\w+)?$/);
  if (!path) return realFetch(url, options);
  const body = options.body ? JSON.parse(options.body) : {};
  const next = structuredClone(state);
  const draft = (saved) => ({ ...structuredClone(saved), revision: (state.draft?.revision || 0) + 1 });
  if (options.method === 'DELETE') {
    next.draft = null;
  } else if (path[1] === '/generate') {
    if (product.generate.error) return reply(product.generate.error.data.status, product.generate.error);
    next.draft = draft(product.generate.draft);
  } else if (path[1] === '/revise') {
    const known = product.revisions[body.text];
    if (!known) return notRecorded('Revising text you typed yourself');
    const saved = known[body.instruction];
    if (!saved) return notRecorded('That request');
    if (saved.error) return reply(saved.error.data.status, saved.error);
    next.draft = draft(saved.draft);
  } else if (path[1] === '/draft') {
    const known = body.text === product.mistake?.text ? product.mistake.warnings : product.revisions[body.text] ? [] : null;
    next.draft = {
      ...draft(state.draft), text: body.text, words: count(body.text),
      warnings: known || [{ code: 'replay', message: 'Your own text is not checked on this page. The real shop checks its numbers against the product data.' }],
    };
  } else if (path[1] === '/accept') {
    if (!body.text.trim()) return reply(400, { code: 'replay', message: 'Enter a description before continuing.' });
    if (conflict) {
      tell('conflict');
      return reply(409, product.conflict.error);
    }
    next.previous = state.live;
    next.live = { html: body.text, text: body.text, words: count(body.text) };
    next.draft = null;
    showInStore(body.text, true);
  } else if (path[1] === '/restore') {
    [next.live, next.previous] = [state.previous, state.live];
    showInStore(next.live.text, true);
  }
  state = next;
  tell({ DELETE: 'discard' }[options.method] || path[1].slice(1));
  return reply(200, state);
};

const tell = (what) => listeners.forEach((listen) => listen(what, state));

// review.js reads its config once, so each product gets a fresh box.
export function open(slug) {
  conflict = false;
  product = recorded.products[slug];
  state = structuredClone(product.start);
  state.product_url = '';
  document.querySelectorAll('.picker button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.slug === slug)));
  byId('product-name').textContent = product.name;
  byId('product-price').textContent = state.facts.find((f) => f.label === 'Price')?.value || '';
  byId('picture').innerHTML = pictures[slug];
  showInStore(state.live.text, false);
  const fresh = document.createElement('div');
  fresh.id = 'wdr-app';
  byId('wdr-app').replaceWith(fresh);
  window.wdrConfig = { root: '/', nonce: '', productId: 'replay', isNew: false, state };
  const script = document.createElement('script');
  script.src = 'review.js';
  script.onload = () => script.remove();
  document.body.append(script);
  tell('open');
}

/* What the guided tour (story.js) may do with the page. */
export const onChange = (listen) => listeners.push(listen);
export const now = () => ({ slug: Object.keys(recorded.products).find((k) => recorded.products[k] === product), state, product });
export const first = { product: recorded.products['linen-apron'] };
export const draftField = () => document.querySelector('.wdr-draft');
export function type(text) {
  const field = draftField();
  field.value = text;
  field.dispatchEvent(new Event('input', { bubbles: true })); // The plugin saves and checks it as if a person had typed it.
}
export function colleagueEdits() {
  conflict = true;
  showInStore('Edited by a colleague.', true);
}

document.querySelector('.picker').addEventListener('click', (event) => {
  const slug = event.target.closest('button')?.dataset.slug;
  if (slug) open(slug);
});
