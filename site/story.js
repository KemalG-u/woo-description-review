import { createGuide, goTo } from './guide.js';

const $ = (id) => document.getElementById(id);
const node = (tag, text, className) => Object.assign(document.createElement(tag), { textContent: text, ...(className && { className }) });
const SHOP = $('live').href;

/* 1. The opening: the rope is in your hand. */
const press = document.querySelector('.opening .press');
$('let-go').addEventListener('click', () => {
  press.classList.add('down');
  $('before').hidden = true;
  $('after').hidden = false;
  $('after-title').focus({ preventScroll: true });
});
$('pull').addEventListener('click', () => {
  press.classList.remove('down');
  $('before').hidden = false;
  $('after').hidden = true;
  $('let-go').focus({ preventScroll: true });
});

/* 2. Shoppers with questions. A plain word check on the text shoppers can see. */
const SHOPPERS = {
  'linen-apron': [['What is it made of?', /linen/i], ['Does it have pockets?', /pocket/i], ['What size is it?', /\d+ x \d+ cm/i], ['Can I put it in the wash?', /wash at/i], ['Which colours are there?', /oat|moss/i]],
  'stoneware-mug': [['How much does it hold?', /\d+ ?ml/i], ['What is it made of?', /stoneware(?! mug)/i], ['Which colours are there?', /sand|slate/i], ['Is it dishwasher safe?', /dishwasher/i]],
  'desk-tray': [['What is it made of?', /wood|oak|steel|material/i], ['What size is it?', /\d+ ?(cm|mm|in)/i], ['Does it fit A4 paper?', /\ba4\b/i]],
};
const tool = await import('./replay.js');
const answers = (text) => SHOPPERS[tool.now().slug].filter(([, test]) => test.test(text)).length;

function drawShoppers() {
  const { slug, state } = tool.now();
  const draft = state.draft && (tool.draftField()?.value ?? state.draft.text);
  $('shoppers').replaceChildren(...SHOPPERS[slug].map(([question, test]) => {
    const served = test.test(state.live.text);
    const soon = !served && draft && test.test(draft);
    const item = node('li', '', served ? 'served' : soon ? 'soon' : 'gone');
    item.append(node('q', question), node('span', served ? 'Answered' : soon ? 'Your draft answers this' : 'No answer. Left the shop.'));
    return item;
  }));
  $('score').textContent = `The shop answers ${answers(state.live.text)} of ${SHOPPERS[slug].length} questions` + (draft ? `, your draft ${answers(draft)}` : '');
}

/* 3. The guided run on the real review box. */
const guide = createGuide($('guide'), 4, $('try'));
const small = document.querySelector('.guide .press');
const button = (name) => () => document.querySelector(`.wdr-${name}`);
let step = 0;
let mode = 'tour';
const again = { name: 'Start the tour again', run: () => { begin(); guide.open(); } };
const trouble = { name: 'Give it trouble', main: true, run: () => goTo($('trouble')) };
const realShop = { name: 'Open the real shop', href: SHOP };

function begin() {
  mode = 'tour';
  tool.open('linen-apron');
  step = 1;
  const { state } = tool.now();
  guide.show({
    step, title: `Five shoppers look at your apron. ${SHOPPERS['linen-apron'].length - answers(state.live.text)} leave without an answer.`,
    text: 'The answers exist. They sit in your product data, where no shopper can see them. Press Generate description to put them on the page.',
    target: button('generate'),
    look: () => $('score'),
    actions: [{ name: 'Take me to the button', main: true, narrow: true, run: () => guide.reveal() }],
  });
}
function drafted() {
  step = 2;
  guide.show({
    step, title: 'Here is the draft. Your shop has not changed.',
    text: 'You see the old text and the new one. Shoppers still see only the old one. Now be a tired person on a Friday and let a mistake slip in: a 90-degree wash.',
    target: tool.draftField,
    actions: [{ name: 'Change 30 C to 90 C', main: true, run: () => tool.type(tool.now().product.mistake.text) }],
  });
}
function caught() {
  step = 3;
  guide.show({
    step, title: 'Caught. That apron would now fit a doll.',
    text: '90 C is not in your product data, so the box says so. It warns you, it does not overrule you.',
    target: () => document.querySelector('.wdr-warnings'),
    actions: [{ name: 'Put 30 C back', main: true, run: () => tool.type(tool.now().product.generate.draft.text) }],
  });
}
function clean() {
  step = 4;
  guide.show({
    step, title: 'You have read it. Now let go of the rope.',
    text: 'Press Accept and publish. Then watch the shop page, and the shoppers who left.',
    target: button('accept'),
  });
}
function published(state) {
  const all = SHOPPERS['linen-apron'].length;
  const wrong = state.live.text.includes('90 C');
  guide.show({
    step: 4, title: wrong ? 'Published, with the 90-degree wash. It did warn you.' : `Published. ${answers(state.live.text)} of ${all} shoppers have their answer.`,
    text: wrong ? 'You are the boss, so it did what you said. Restore previous description brings the old text back.' : 'Changed your mind? The old description is kept. Restore previous description brings it back.',
    look: () => (matchMedia('(max-width: 960px)').matches ? $('product-text') : button('restore')()),
    actions: [trouble, realShop],
  });
}

tool.onChange((what, state) => {
  small.classList.toggle('down', what === 'accept');
  queueMicrotask(drawShoppers);
  setTimeout(drawShoppers, 50); // review.js redraws its text field just after this.
  if (mode === 'colleague') {
    if (what === 'generate') {
      tool.colleagueEdits();
      guide.show({ step: 4, label: 'Trouble', title: 'While you were reading, a colleague changed the text in the shop.', text: 'You do not know that yet. Press Accept and publish.', target: button('accept') });
    } else if (what === 'conflict') {
      guide.show({ step: 4, label: 'Trouble', title: 'It stopped, and nobody lost their work.', text: 'Your draft is still here, and so is the text your colleague wrote. You decide which one stays.', target: () => document.querySelector('.wdr-status'), actions: [trouble, again] });
    }
    return;
  }
  if (mode === 'mug') {
    if (what === 'generate') setTimeout(() => tool.type(tool.now().product.mistake.text), 400);
    if (what === 'draft' && state.draft.warnings.length) guide.show({ step: 4, label: 'Trouble', title: 'The mug grew by 150 ml. It noticed.', text: 'We changed 350 ml to 500 ml in the draft. The box compares every number with the product data.', target: () => document.querySelector('.wdr-warnings'), actions: [trouble, again] });
    return;
  }
  if (mode !== 'tour' || tool.now().slug !== 'linen-apron') return;
  if (what === 'generate') drafted();
  else if (what === 'draft' && state.draft.text === tool.now().product.mistake.text) caught();
  else if (what === 'draft' && step === 3 && state.draft.text === tool.now().product.generate.draft.text) clean();
  else if (what === 'accept') published(state);
  else if (what === 'restore') guide.show({ step: 4, title: 'The other version is back in the shop.', text: 'Both are kept, so you can switch as often as you like.', target: button('restore'), actions: [trouble, again] });
  else if (what === 'discard') begin();
});
document.addEventListener('input', (event) => event.target.matches('.wdr-draft') && drawShoppers());
document.querySelectorAll('[data-start]').forEach((b) => b.addEventListener('click', () => { begin(); guide.open(); }));
document.querySelector('.picker').addEventListener('click', (event) => {
  const slug = event.target.closest('button')?.dataset.slug;
  if (!slug) return;
  if (slug === 'linen-apron') begin();
  else if (slug === 'desk-tray') empty();
  else {
    mode = 'free';
    guide.show({ step: 4, label: 'Your turn', title: 'A mug, described in two words.', text: 'No instructions this time. Generate, change the text, publish, take it back.', target: button('generate'), actions: [again] });
  }
});

/* 4. Trouble. The messages are the plugin's own. */
function empty() {
  mode = 'empty';
  tool.open('desk-tray');
  guide.show({ step: 4, label: 'Trouble', title: 'Nobody typed in any data for this one.', text: 'Press Generate and see whether it invents a nice story.', target: button('generate'), actions: [trouble, again] });
}
const CASES = [
  ['Nobody filled in the data', 'Add a category or an attribute such as material or size, then update the product and try again.', 'It refuses to write from nothing. An invented description is a return waiting to happen.', empty],
  ['A number changed on the way', 'Not in the product data, please check: 500 ml.', 'We swap the size of the mug in the draft. The box compares numbers with your data.', () => {
    mode = 'mug';
    tool.open('stoneware-mug');
    guide.show({ step: 4, label: 'Trouble', title: 'Press Generate. We will tamper with the size.', text: 'The mug holds 350 ml. The draft is about to say something else.', target: button('generate') });
  }],
  ['A colleague edits the same product', 'The live description changed. Someone else may have edited it. Reload the product to see the current text.', 'Your draft was based on a text that no longer exists. It stops instead of writing over your colleague.', () => {
    mode = 'colleague';
    tool.open('linen-apron');
    guide.show({ step: 4, label: 'Trouble', title: 'Two people, one product.', text: 'Press Generate. While you read the draft, a colleague will change the shop.', target: button('generate') });
  }],
  ['The AI service is down', 'OpenAI took too long to respond. Try again in a moment. Your live description was not changed.', 'Not playable here, because no AI model is connected. We tested it against a fake server that refuses, limits and stalls.', null],
];
$('trouble-list').replaceChildren(...CASES.map(([title, message, text, run]) => {
  const item = document.createElement('li');
  const card = node(run ? 'button' : 'div', '', 'case');
  if (run) {
    card.type = 'button';
    card.addEventListener('click', () => { run(); guide.open(); });
  }
  card.append(node('q', message), node('b', title), node('span', text));
  if (run) card.append(node('em', 'Try it'));
  item.append(card);
  return item;
}));

/* 5. Follow one fact. */
function follow(key) {
  const { product } = tool.first;
  const fact = product.start.facts.find((f) => f.label === 'Care').value;
  const good = key === 'right';
  const warning = product.mistake.warnings[0];
  const line = (good ? product.generate.draft.text : product.mistake.text).split('\n').pop();
  const stops = [
    ['In your product data', fact, 'Typed once, by someone who had the label in hand.'],
    ['In the draft', line, good ? 'The draft may use your product data and nothing else.' : 'Someone, or some model, got it wrong.'],
    ['Number check', good ? 'No remark' : 'Please check: ' + warning.items[0], good ? 'Every number in the draft exists in the data.' : 'Your data has no such number.', good ? 'fine' : 'stop'],
    ['Your eyes', good ? 'You let go' : 'You hold the rope', good ? 'Nothing is published without this press.' : 'The check reads numbers only. Wrong words are still yours to catch.'],
    ['In the shop', good ? line : 'The old text', good ? 'The shopper knows, and the apron survives.' : 'Shoppers never saw the mistake.'],
  ];
  $('follow-list').replaceChildren(...stops.map(([name, value, why, kind]) => {
    const item = node('li', '', kind || '');
    item.append(node('span', name), node('strong', value.replace(/ C\b/, '\u00a0C')), node('p', why));
    return item;
  }));
  document.querySelectorAll('[data-follow]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.follow === key)));
}
document.querySelectorAll('[data-follow]').forEach((b) => b.addEventListener('click', () => follow(b.dataset.follow)));

/* 6. The visitor's own description. Word lists only, and it says so. */
const OWN = [
  ['What is it made of?', /\b(cotton|linen|wool|silk|polyester|nylon|leather|wood|wooden|oak|walnut|pine|bamboo|steel|iron|brass|alumini?um|glass|ceramic|porcelain|stoneware|clay|plastic|silicone|rubber|gold|silver|paper|made (of|from))\b/i],
  ['How big is it, or how much is in it?', /\d+([.,]\d+)?\s*(x\s*\d|cm|mm|m\b|in\b|inch|ft|ml|cl|l\b|kg|g\b|oz|lb|pcs|pieces|")|\bsize\b/i],
  ['How do I look after it?', /\b(wash|washable|dishwasher|wipe|clean|dry|iron at|hand.?wash|care|rinse|oil it)\b/i],
  ['Which colours are there?', /\b(colou?rs?|black|white|red|blue|green|yellow|grey|gray|brown|beige|pink|purple|orange|navy|cream|natural|oat|sand|slate)\b/i],
  ['Who or what is it for?', /\b(for|ideal|perfect for|suits|suitable|fits|designed)\b/i],
];
function own() {
  const text = $('own').value;
  const empty = !text.trim();
  $('own-list').replaceChildren(...OWN.map(([question, test]) => {
    const served = test.test(text);
    const item = node('li', '', empty ? '' : served ? 'served' : 'gone');
    item.append(node('q', question), node('span', empty ? 'Waiting' : served ? 'Finds an answer' : 'No answer. Left the shop.'));
    return item;
  }));
  const n = OWN.filter(([, test]) => test.test(text)).length;
  $('own-score').textContent = empty ? '' : n === OWN.length ? 'All five stay. You may not need me for this one.' : `${n} of 5 stay.`;
}
$('own').addEventListener('input', own);

begin();
drawShoppers();
follow('right');
own();
