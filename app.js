'use strict';
// To add a translation: put its file in data/, then list it here and in sw.js.
const TRANSLATIONS = [
  { id: 'kjv', short: 'KJV', name: 'King James Version' },
  { id: 'asv', short: 'ASV', name: 'American Standard Version (1901)' },
  { id: 'nasb', short: 'NASB', name: 'New American Standard Bible' },
  { id: 'niv', short: 'NIV', name: 'New International Version' },
];
// Sent in front of every question, and never shown on screen.
const PROMPT = 'Use the bible alone, no outside text or references and explain these scriptures.  If background context is important, include that';
const BIBLE_ALONE = 'We are sticking to the Bible Alone as the source of the Truth';
const BIBLE_ALONE_REPLY = BIBLE_ALONE + '\n\n> “For God is not the author of confusion, but of peace, as in all churches of the saints.” (1 Corinthians 14:33, KJV)';
// Added to follow-up questions, so the AI turns away the ones the list below can't recognise.
const RULE = 'If the question below is about, or asks for, any writing or teaching of man outside the Bible (such as commentaries, books, sermons, creeds, theologians or the texts of other religions), do not answer any part of it. Reply with only this sentence: "' + BIBLE_ALONE + '". Questions about the Bible itself, including its people, places, history, words and meaning, are welcome.';
// Follow-ups that name one of these are answered here, without asking the AI at all.
const MANS_WRITING = /\b(comment(ary|aries)|catechisms?|talmud|mishnah?|midrash|qur['’]?an|koran|hadith|apocrypha|book of mormon|pearl of great price|doctrine and covenants|watchtower|josephus|matthew henry|spurgeon|john calvin|calvin['’]s|calvinism|martin luther|john wesley|augustine|aquinas|c\.? ?s\.? lewis|john macarthur|john piper|billy graham|scofield|bonhoeffer|tozer)\b/i;
const NT = 39; // index of Matthew
const PAGE = 60;
const ALIASES = { gn: 0, ex: 1, lv: 2, nm: 3, dt: 4, jdg: 6, ps: 18, psalm: 18, prv: 19, qoh: 20, sos: 21, songofsongs: 21, canticles: 21, ezk: 25, dn: 26, mt: 39, mk: 40, lk: 41, jn: 42, jhn: 42, rm: 44, php: 49, phlm: 56, phm: 56, jas: 58, jms: 58, '1jn': 61, '2jn': 62, '3jn': 63, '1pt': 59, '2pt': 60, rv: 65, revelations: 65 };

const $ = id => document.getElementById(id);
const store = {
  get: k => { try { return localStorage.getItem('duo-bible-' + k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem('duo-bible-' + k, v); } catch {} },
};
function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
}

// The NASB text marks words added by the translators with braces, shown here as italics.
const plain = t => t.replace(/[{}]/g, '');
const rich = t => t.split(/({[^{}]*})/).filter(Boolean).map(s => /^{.*}$/.test(s) ? el('i', {}, plain(s)) : plain(s));

const loaded = {};
let bible, place = { b: 42, c: 0, v: null };
let translation = TRANSLATIONS.find(t => t.id === store.get('translation')) || TRANSLATIONS[0];
let openBook = null, hits = [], shown = 0, highlight = null;

function load(id) {
  return loaded[id] ||= fetch(`data/${id}.json`)
    .then(r => { if (!r.ok) throw Error(r.status); return r.json(); })
    .catch(e => { delete loaded[id]; throw e; });
}

/* ---------- views ---------- */
function show(view) {
  document.body.dataset.view = view;
  if (view !== 'read') document.body.dataset.panel = view;
  else document.body.classList.remove('no-bible');
  markNav();
}
// The Duo's screens are about 1.4 times as tall as they are wide; other phones are 1.75 or more.
const isDuo = () => navigator.maxTouchPoints > 0 &&
  Math.max(screen.width, screen.height) / Math.min(screen.width, screen.height) < 1.7; // 1.62 when a turn leaves the band described at closeGap
// Asking the style engine is reliable while the phone is folding; innerWidth can lag behind.
const fits = q => matchMedia(q).matches;
// Safari 27.1's fold APIs, off by default: Settings > Apps > Safari > Advanced > Feature Flags.
const bookFold = matchMedia('(horizontal-viewport-segments:2)'), laptopFold = matchMedia('(vertical-viewport-segments:2)');
const partlyFolded = () => navigator.devicePosture?.type === 'folded' || bookFold.matches || laptopFold.matches;
let layout = '';
function setLayout() {
  const duo = isDuo();
  const narrow = fits('(max-width:559.9px)') || (!duo && fits('(max-width:719.9px) and (orientation:portrait)'));
  layout = laptopFold.matches ? 'split' : bookFold.matches || !narrow ? 'wide' : store.get('layout') === 'single' ? 'single' : 'split';
  for (const l of ['wide', 'split', 'single']) document.body.classList.toggle(l, l === layout);
  document.body.classList.toggle('duo', duo);
  markNav();
}
function markNav() {
  const { view, panel } = document.body.dataset;
  for (const b of document.querySelectorAll('nav button'))
    b.setAttribute('aria-current', b.dataset.go === (layout === 'single' ? view : panel));
}
// Folding, unfolding or coming back to the app can each miss a resize event, so listen for all of them.
for (const e of ['resize', 'orientationchange', 'pageshow']) addEventListener(e, setLayout);
document.addEventListener('visibilitychange', setLayout);
for (const q of ['(max-width:559.9px)', '(max-width:719.9px)', '(orientation:portrait)']) matchMedia(q).addEventListener('change', setLayout);
for (const q of [bookFold, laptopFold]) q.addEventListener('change', setLayout);
navigator.devicePosture?.addEventListener('change', setLayout);
new ResizeObserver(setLayout).observe(document.documentElement);

// An iOS 27 bug in Home Screen apps: turned sideways, the page can keep the upright status bar's height as an
// empty band on top (on an open Duo, 587 points tall instead of 669). CSS can't reach the band, but switching
// viewport-fit off and on makes iOS measure again. The timing is touchy, so try a few lengths, and only if there is a gap.
const sideways = matchMedia('(orientation:landscape)');
const viewportTag = document.querySelector('meta[name=viewport]'), viewportFit = viewportTag.content;
const homeScreen = () => navigator.standalone || fits('(display-mode:standalone)');
const typing = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName);
function hasGap() {
  const ruler = el('div');
  ruler.style.cssText = 'position:fixed;visibility:hidden;height:100lvh';
  document.body.append(ruler);
  const gap = ruler.offsetHeight - innerHeight;
  ruler.remove();
  return gap > 1;
}
let gapTimer, gapWaits = false;
function closeGap(tries = 0) {
  clearTimeout(gapTimer);
  gapTimer = setTimeout(() => {
    gapWaits = false;
    if (!homeScreen() || !sideways.matches || document.hidden || !hasGap()) return;
    if (typing()) { gapWaits = true; return; } // the keyboard is up: wait until it closes
    let frames = [2, 6, 20][tries];
    if (!frames) return;
    viewportTag.content = viewportFit.replace('=cover', '=auto');
    requestAnimationFrame(function hold() {
      if (--frames) return requestAnimationFrame(hold);
      viewportTag.content = viewportFit;
      closeGap(tries + 1);
    });
  }, 1000);
}
sideways.addEventListener('change', () => closeGap());
addEventListener('pageshow', () => closeGap());
document.addEventListener('visibilitychange', () => closeGap());
addEventListener('focusout', () => { if (gapWaits) closeGap(); });

/* ---------- reading ---------- */
const hashFor = p => `#/${bible.names[p.b].replace(/ /g, '-')}/${p.c + 1}${p.v ? '/' + p.v + (p.to > p.v ? '-' + p.to : '') : ''}`;
function fromHash(hash) {
  const [, name, c, v] = decodeURIComponent(hash).split('/');
  const b = bible.names.findIndex(n => n.replace(/ /g, '-') === name);
  const ch = Number(c) - 1;
  if (b < 0 || !bible.books[b][ch]) return null;
  const [from, to] = (v || '').split('-').map(Number);
  return bible.books[b][ch][from - 1] ? { b, c: ch, v: from, to: to || from } : { b, c: ch, v: null };
}
function go(p) {
  const h = hashFor(p);
  setPicker(false);
  show('read');
  if (location.hash === h) { place = p; renderPage(); } else location.hash = h;
}
function step(p, d) {
  let { b, c } = p;
  c += d;
  if (c < 0) { b--; if (b < 0) return null; c = bible.books[b].length - 1; }
  else if (c >= bible.books[b].length) { b++; c = 0; if (b > 65) return null; }
  return { b, c, v: null };
}
const label = p => `${bible.names[p.b]} ${p.c + 1}`;

function verseElement(v, t) {
  const n = el('p', { className: 'verse' + (place.v && v >= place.v && v <= (place.to || place.v) ? ' target' : ''), tabIndex: 0 }, el('sup', {}, String(v)), ...rich(t));
  n.dataset.v = v;
  n.setAttribute('role', 'button');
  n.setAttribute('aria-pressed', picks.has(pickKey(place.b, place.c, v)));
  return n;
}
function renderPage() {
  const page = $('page');
  $('place').textContent = label(place);
  $('place').setAttribute('aria-label', label(place) + '. Choose a book and chapter');
  const verses = bible.books[place.b][place.c].flatMap((t, i) => t === null ? [] :
    [verseElement(i + 1, t)]);
  const turn = el('div', { className: 'turn' });
  for (const d of [-1, 1]) {
    const p = step(place, d);
    if (p) turn.append(el('button', { onclick: () => go(p) }, d < 0 ? `‹ ${label(p)}` : `${label(p)} ›`));
  }
  page.replaceChildren(el('h1', {}, bible.names[place.b] + ' ', el('b', {}, String(place.c + 1))), ...verses, turn);
  page.scrollTop = 0;
  page.querySelector('.target')?.scrollIntoView({ block: 'center' });
  settledWidth = page.clientWidth;
  rememberSpot();
  store.set('place', hashFor(place));
  renderBooks();
}

// Folding, unfolding, rotating or changing text size reflows the page, so remember
// the verse at the top and how far into it the reader was, then put it back.
let anchor = null, settledWidth = 0;
function rememberSpot() {
  const page = $('page');
  // A scroll event can arrive after a reflow but before restoreSpot has run.
  if (!page.clientHeight || page.clientWidth !== settledWidth) return;
  const top = page.getBoundingClientRect().top;
  const verse = page.scrollTop > 0 && [...page.querySelectorAll('.verse')].find(v => v.getBoundingClientRect().bottom > top);
  if (!verse) { anchor = null; return; }
  const box = verse.getBoundingClientRect();
  anchor = { verse, part: Math.max(0, (top - box.top) / box.height), gap: Math.max(0, box.top - top) };
}
function restoreSpot() {
  const page = $('page');
  if (!page.clientHeight) return;
  settledWidth = page.clientWidth;
  if (!anchor?.verse.isConnected) { page.scrollTop = 0; return; }
  const box = anchor.verse.getBoundingClientRect();
  page.scrollTop += box.top + anchor.part * box.height - anchor.gap - page.getBoundingClientRect().top;
}
$('page').addEventListener('scroll', rememberSpot, { passive: true });
new ResizeObserver(restoreSpot).observe($('page'));

/* ---------- books ---------- */
// The panel that slides over the Bible from the right. Tapping a book opens its chapters below it.
function renderBooks() {
  const group = (title, from, to) => {
    const g = el('div', { className: 'books' });
    for (let i = from; i < to; i++) {
      const b = el('button', { onclick: () => { openBook = openBook === i ? null : i; renderBooks(); showOpenBook('nearest'); } }, bible.names[i]);
      b.setAttribute('aria-current', i === place.b);
      b.setAttribute('aria-expanded', i === openBook);
      g.append(b);
      if (i === openBook) g.append(chapterGrid(i));
    }
    return [el('h2', {}, title), g];
  };
  $('book-list').replaceChildren(...group('Old Testament', 0, NT), ...group('New Testament', NT, 66));
}
function chapterGrid(i) {
  const g = el('div', { className: 'chapters' });
  bible.books[i].forEach((_, c) => {
    const b = el('button', { onclick: () => go({ b: i, c, v: null }) }, String(c + 1));
    b.setAttribute('aria-label', `${bible.names[i]} ${c + 1}`);
    b.setAttribute('aria-current', i === place.b && c === place.c);
    g.append(b);
  });
  return g;
}
function showOpenBook(block) {
  const g = document.querySelector('.chapters'), b = document.querySelector('.books [aria-expanded=true]');
  g?.scrollIntoView({ block });
  // A long book's chapters can be taller than the panel, so keep its name in view.
  if (b && b.getBoundingClientRect().top < $('book-scroll').getBoundingClientRect().top) b.scrollIntoView({ block: 'start' });
}
function setPicker(on) {
  if (on && !bible) return;
  if (on) { show('read'); openBook = place.b; renderBooks(); }
  document.body.classList.toggle('picking', on);
  $('place').setAttribute('aria-expanded', on);
  $('books').inert = !on;
  $('page').inert = on;
  if (on) { showOpenBook('center'); $('close-books').focus({ preventScroll: true }); }
}

/* ---------- study ---------- */
const pickKey = (b, c, v) => b * 1e6 + c * 1e3 + v; // sorts in Bible order
let picks = new Set();
try { picks = new Set(JSON.parse(store.get('picks')) || []); } catch {}

function togglePick(verse) {
  const key = pickKey(place.b, place.c, Number(verse.dataset.v));
  if (!picks.delete(key)) picks.add(key);
  verse.setAttribute('aria-pressed', picks.has(key));
  savePicks();
}
// A finger's width of slack beside the words; the empty end of a short line counts as empty space.
function onText(verse, e) {
  const words = document.createRange();
  words.selectNodeContents(verse);
  return [...words.getClientRects()].some(r => e.clientX > r.left - 24 && e.clientX < r.right + 24 && e.clientY > r.top - 10 && e.clientY < r.bottom + 10);
}
// The thin gap between two verses is a near miss, not empty space.
const betweenVerses = e => [-12, 12].every(d => document.elementFromPoint(e.clientX, e.clientY + d)?.closest('.verse'));
// Clears the highlighting in the chapter on screen. Verses picked in other chapters stay in the study pane.
function clearChapter() {
  for (const key of picks) if (Math.floor(key / 1e3) === place.b * 1e3 + place.c) picks.delete(key);
  if (place.v) {
    place = { ...place, v: null, to: null };
    for (const v of document.querySelectorAll('.target')) v.classList.remove('target');
    history.replaceState(null, '', hashFor(place));
    store.set('place', hashFor(place));
  }
  savePicks();
  markPicks();
}
function savePicks() {
  store.set('picks', JSON.stringify([...picks]));
  renderStudy();
}
// Neighbouring verses become one passage, such as Romans 8:28-30.
function passages() {
  const out = [];
  for (const key of [...picks].sort((x, y) => x - y)) {
    const b = Math.floor(key / 1e6), c = Math.floor(key / 1e3) % 1e3, v = key % 1e3;
    const text = bible.books[b]?.[c]?.[v - 1];
    if (!text) continue; // this verse is not in the chosen translation
    const last = out.at(-1);
    if (last && last.b === b && last.c === c && last.to === v - 1) { last.to = v; last.verses.push([v, plain(text)]); last.keys.push(key); }
    else out.push({ b, c, from: v, to: v, verses: [[v, plain(text)]], keys: [key] });
  }
  return out;
}
const passageName = p => `${label(p)}:${p.from}${p.to > p.from ? '-' + p.to : ''}`;
function scriptureText() {
  return passages().map(p => `${passageName(p)} (${translation.short})\n` +
    p.verses.map(([v, t]) => p.verses.length > 1 ? `${v} ${t}` : t).join('\n')).join('\n\n');
}
function renderStudy() {
  const list = passages();
  $('study-empty').hidden = list.length > 0;
  $('study-ready').hidden = !list.length;
  const count = list.reduce((n, p) => n + p.verses.length, 0);
  $('question').placeholder = 'Ask about ' + (count ? passageNames() : 'a scripture');
  $('badge').hidden = !count;
  $('badge').textContent = count;
  $('ask-bar').disabled = !count || !!running;
  $('picked').replaceChildren(...list.map(p => {
    const remove = el('button', { className: 'remove', onclick: () => { p.keys.forEach(k => picks.delete(k)); savePicks(); markPicks(); } }, '×');
    remove.setAttribute('aria-label', 'Remove ' + passageName(p));
    return el('div', { className: 'pick' },
      el('button', { className: 'result', onclick: () => go({ b: p.b, c: p.c, v: p.from }) },
        el('strong', {}, `${passageName(p)} (${translation.short})`), el('span', {}, p.verses.map(x => x[1]).join(' '))), remove);
  }));
}
function markPicks() {
  for (const v of document.querySelectorAll('.verse'))
    v.setAttribute('aria-pressed', picks.has(pickKey(place.b, place.c, Number(v.dataset.v))));
}
/* ---------- AI ---------- */
const AIS = {
  // Google's Gemma, through an OpenRouter sign-in: https://openrouter.ai/docs/guides/overview/auth/oauth
  // Only ":free" models are listed, so asking never costs anything. The later ones stand in when the first is busy.
  // Both free Gemmas come from one supplier and get busy together, so the last is a different AI from another supplier.
  gemma: {
    name: 'Gemma', label: 'Gemma (free)', slot: 'key-openrouter',
    headers: key => ({ authorization: 'Bearer ' + key }),
    url: 'https://openrouter.ai/api/v1/chat/completions',
    body: messages => ({ models: ['google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free', 'z-ai/glm-5.3:free'], max_tokens: 16000, stream: true, reasoning: { effort: 'medium' }, messages }),
    read(e) {
      if (e.error) throw Object.assign(Error(e.error.message), { busy: e.error.code === 429 || e.error.code >= 500 });
      const c = e.choices?.[0];
      return { by: /glm/i.test(e.model) ? 'GLM (Gemma was busy)' : '', text: c?.delta?.content, stop: { content_filter: 'refused', length: 'cut' }[c?.finish_reason] };
    },
  },
  // Claude and ChatGPT are called directly with the reader's own API key.
  claude: {
    name: 'Claude', slot: 'key-claude', company: 'Anthropic',
    billing: 'https://platform.claude.com/spending/billing',
    price: { in: 4, out: 20 }, // dollars per million tokens for the model below, checked 2026-12-30
    // Each step is text, with links as [words, address]. Checked against platform.claude.com/docs/en/get-api-key.
    steps: [
      ['Open the ', ['Claude Console', 'https://platform.claude.com/'], ' and sign in or create an account. It’s separate from the Claude app.'],
      ['Open ', ['Billing', 'https://platform.claude.com/spending/billing'], ' and add credit ($5 is the least you can buy). On a Max, Ultra or Team plan? You can claim monthly API credit instead at claude.ai, under Settings, then Billing.'],
      ['Open ', ['Spend limits', 'https://platform.claude.com/spending/spend-limits'], ' and set a low monthly limit.'],
      ['Open ', ['API keys', 'https://platform.claude.com/keys/api-keys'], ' and tap Create key. If it first asks how to connect, tap Somewhere else. For Scope, pick a workspace, not Organization.'],
      ['Copy the key straight away, because it’s shown only once. Come back here, paste it above and tap Connect.'],
    ],
    headers: key => ({ 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' }),
    models: 'https://api.anthropic.com/v1/models',
    url: 'https://api.anthropic.com/v1/messages',
    extra: { 'anthropic-beta': 'server-side-fallback-2026-07-01' },
    body: messages => ({ model: 'claude-opus-5-6', max_tokens: 32000, stream: true, output_config: { effort: 'medium' }, fallbacks: 'default', messages }),
    read(e) {
      if (e.type === 'content_block_delta' && e.delta.type === 'text_delta') return { text: e.delta.text };
      if (e.type === 'message_start') return { use: { in: e.message?.usage?.input_tokens || 0 } };
      if (e.type === 'message_delta') return { use: { out: e.usage?.output_tokens || 0 }, stop: { refusal: 'refused', max_tokens: 'cut' }[e.delta.stop_reason] };
      if (e.type === 'message_stop') return { done: true };
      if (e.type === 'error') throw Error(e.error?.message);
    },
  },
  chatgpt: {
    name: 'ChatGPT', slot: 'key-chatgpt', company: 'OpenAI',
    billing: 'https://platform.openai.com/settings/organization/billing/overview',
    price: { in: 2, out: 10, cached: 0.1 }, // as above
    // Checked against developers.openai.com/api/docs/quickstart and /guides/spend-limits.
    steps: [
      ['Open the ', ['OpenAI Platform', 'https://platform.openai.com/'], ' and sign in or create an account. It may ask to verify your phone number.'],
      ['Open ', ['Billing', 'https://platform.openai.com/settings/organization/billing/overview'], ' and add credit ($5 is the least you can buy). On ChatGPT Pro or Business? Look there for monthly API credit you can claim instead.'],
      ['Open ', ['API keys', 'https://platform.openai.com/api-keys'], ' and create a key. Give it a low monthly spend limit, set as a hard limit so it stops there.'],
      ['Copy the key before you close that window. Come back here, paste it above and tap Connect.'],
    ],
    headers: key => ({ authorization: 'Bearer ' + key }),
    models: 'https://api.openai.com/v1/models',
    url: 'https://api.openai.com/v1/responses',
    body: input => ({ model: 'gpt-6.2-sol', max_output_tokens: 32000, stream: true, store: false, input }),
    read(e) {
      if (e.type === 'response.output_text.delta' || e.type === 'response.refusal.delta') return { text: e.delta };
      const u = e.response?.usage, use = u && { in: u.input_tokens, out: u.output_tokens, cached: u.input_tokens_details?.cached_tokens };
      if (e.type === 'response.completed') return { use, done: true };
      if (e.type === 'response.incomplete') return { use, stop: 'cut', done: true };
      if (e.type === 'response.failed') throw Error(e.response?.error?.message);
      if (e.type === 'error') throw Error(e.message);
    },
  },
};
let ai = AIS[store.get('ai')] ? store.get('ai') : 'gemma';
const connection = (id = ai) => store.get(AIS[id].slot);
const freeFirst = () => ai !== 'gemma' && store.get('free-first') !== 'no'; // Claude and ChatGPT step in only when the free AI can't answer
let chat = []; // { role, text, ai, note? }: the first entry is the prompt with its scriptures
try { chat = JSON.parse(store.get('chat')) || []; } catch {}
// What the reader's own key has used on this device. The counts arrive with each answer, so this makes no extra calls.
function tokenUse(id = ai) {
  try { return JSON.parse(store.get('use-' + id)); } catch { return null; }
}
function addUse(id, use) {
  const p = AIS[id].price, cached = use.cached || 0, last = { in: use.in || 0, out: use.out || 0 };
  last.cost = ((last.in - cached) * p.in + cached * (p.cached || 0) + last.out * p.out) / 1e6;
  const t = tokenUse(id) || { since: Date.now(), answers: 0, in: 0, out: 0, cost: 0 };
  store.set('use-' + id, JSON.stringify({ since: t.since, answers: t.answers + 1, in: t.in + last.in, out: t.out + last.out, cost: t.cost + last.cost, last }));
  renderUse();
}
const money = d => d < 0.01 ? 'under 1¢' : d < 0.995 ? Math.round(d * 100) + '¢' : '$' + d.toFixed(2);
function renderUse() {
  const a = AIS[ai], t = a.price && tokenUse();
  if (!a.price) return;
  $('billing').href = a.billing;
  $('billing').textContent = `${a.name} billing page`;
  $('use-title').textContent = `${a.name} tokens used on this device`;
  $('use-none').hidden = !!t;
  $('use-table').hidden = $('use-reset').hidden = !t;
  if (!t) return;
  const row = (name, u) => el('tr', {}, el('th', { scope: 'row' }, name), el('td', {}, u.in.toLocaleString()), el('td', {}, u.out.toLocaleString()), el('td', {}, money(u.cost)));
  const since = new Date(t.since).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  $('use-rows').replaceChildren(row('Last answer', t.last), row(`${t.answers} answer${t.answers === 1 ? '' : 's'} since ${since}`, t));
}
let running = null, wanted = false; // wanted: Ask AI (true) or a typed question ('question') is waiting for a connection

function renderAI() {
  const a = AIS[ai], connected = !!connection(), free = ai === 'gemma';
  $('ai').value = ai;
  $('ai-state').textContent = connected ? 'Connected' : 'Not connected';
  $('disconnect').hidden = !connected;
  $('disconnect').textContent = free ? 'Sign out' : 'Remove key';
  $('connect').hidden = connected;
  $('with-sign-in').hidden = !free;
  $('key-form').hidden = free;
  $('free-first').hidden = free || !connected;
  $('try-free').checked = freeFirst();
  $('free-needs-sign-in').hidden = !freeFirst() || !!connection('gemma');
  if (!free) {
    $('free-label').textContent = `Try the free AI first, then ${a.name}`;
    $('key-title').textContent = `Use your own ${a.name} key`;
    $('key-help').textContent = `How to get a ${a.name} key`;
    $('key-steps').replaceChildren(...a.steps.map(step => el('li', {}, ...step.map(part =>
      typeof part === 'string' ? part : el('a', { href: part[1], target: '_blank', rel: 'noopener' }, part[0])))));
    $('company').textContent = a.company;
  }
  $('connect-status').textContent = '';
  $('key').value = '';
  renderUse();
}
const base64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
const signInStatus = () => $(ai !== 'gemma' && connection() ? 'chat-status' : 'connect-status'); // the first is seen when a key is already connected
async function signIn() {
  const verifier = random(), state = random();
  // Kept until we come back; the code that comes back is useless without it.
  store.set('sign-in', JSON.stringify({ verifier, state, wanted, stay: ai !== 'gemma' }));
  if (!store.get('sign-in')) { signInStatus().textContent = 'This browser won’t save your sign-in. Turn off private browsing and try again.'; return; }
  const challenge = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  location.assign('https://openrouter.ai/auth?' + new URLSearchParams({
    callback_url: location.origin + location.pathname, code_challenge: challenge, code_challenge_method: 'S256',
    state, key_label: 'The Bible and Study', limit: '1' }));
}
async function finishSignIn() {
  if (!returned) return;
  const { code, state } = returned;
  returned = null;
  let saved = null;
  try { saved = JSON.parse(store.get('sign-in')); } catch {}
  store.set('sign-in', '');
  const status = signInStatus();
  if (!code) { status.textContent = 'Sign-in was cancelled.'; return; }
  if (!saved || saved.state !== state) { status.textContent = 'That sign-in didn’t match this device. Tap Sign in to try again.'; return; }
  status.textContent = 'Finishing sign-in…';
  try {
    const r = await fetch('https://openrouter.ai/api/v1/auth/keys', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, code_verifier: saved.verifier, code_challenge_method: 'S256' }),
    });
    const key = r.ok && (await r.json()).key;
    if (!key) { status.textContent = 'Sign-in didn’t finish. Tap Sign in to try again.'; return; }
    store.set('key-openrouter', key);
    if (!saved.stay) store.set('ai', ai = 'gemma');
    status.textContent = '';
    renderAI();
    resume(saved.wanted);
  } catch { status.textContent = noConnection; }
}
const DAILY = 'You’ve used today’s free questions. They start again tomorrow.';
const PER_MINUTE = 'That was a lot of questions in one minute. Wait a minute, then try again.';
async function problem(r, id = ai) {
  let m = '';
  try { m = (await r.json()).error || ''; } catch {}
  const name = AIS[id].name, text = `${m.code || ''} ${m.type || ''} ${m.message || ''}`;
  if (id === 'gemma') {
    if (r.status === 429 && /per-day|daily/i.test(text)) return DAILY;
    if (r.status === 404 && /polic|privacy/i.test(text)) return 'Your OpenRouter privacy settings are blocking Gemma. Allow free models at openrouter.ai/settings/privacy, then try again.';
    if (r.status === 429 && /per-min/i.test(text)) return PER_MINUTE;
    if (r.status === 429) return 'The free AIs are all crowded right now. This isn’t your daily limit. Try again in a few minutes, or choose Claude or ChatGPT above.';
    if (r.status >= 500) return `The free AI service is having trouble (error ${r.status}). Try again in a few minutes.`;
    if (r.status === 401) return 'Your sign-in has ended. Tap Sign out, then sign in again.';
  } else {
    if (/insufficient_quota|credit balance|billing/i.test(text)) return `Your ${name} API account is out of credit. Add some on its billing page, then try again.`;
    if (r.status === 401) return `${name} didn’t accept that key. Check that you copied all of it, or create a new one.`;
  }
  if (r.status === 429) return `${name} is busy right now. Wait a minute and try again.`;
  if (r.status >= 500) return `${name} is busy right now. Try again shortly.`;
  return m.message ? `${name} says: ${m.message}` : `${name} couldn’t answer (error ${r.status}).`;
}
const noConnection = 'Couldn’t reach the AI. Check your connection and try again.';

async function connect(e) {
  e.preventDefault();
  const id = ai, a = AIS[id], key = $('key').value.trim(), status = $('connect-status');
  if (!key) { status.textContent = 'Paste your API key first.'; return; }
  status.textContent = 'Checking the key…';
  $('connect-button').disabled = true;
  try {
    const r = await fetch(a.models, { headers: a.headers(key) }); // listing models costs nothing
    if (id !== ai) return;
    if (!r.ok) { status.textContent = await problem(r, id); return; }
    store.set(a.slot, key);
    if (!store.get(a.slot)) { status.textContent = 'This browser won’t save the key. Turn off private browsing and try again.'; return; }
    renderAI();
    resume(wanted);
  } catch { if (id === ai) status.textContent = noConnection; } finally { $('connect-button').disabled = false; }
}
function resume(what) {
  if (what === 'question') $('follow').requestSubmit();
  else if (what) ask();
}
function needConnection(what) {
  wanted = what;
  $('connect-status').textContent = ai === 'gemma' ? 'Sign in to get your answer.' : 'Add your key to get your answer.';
  $('study-scroll').scrollTop = 0;
}
const passageNames = () => passages().map(passageName).join('; ') + ` (${translation.short})`;
function ask() {
  if (!passages().length || running) return;
  show('study');
  if (!connection()) return needConnection(true);
  wanted = false;
  $('scriptures').open = false;
  const scripture = scriptureText();
  chat = [{ role: 'user', text: scripture, title: passageNames(), scripture }];
  answer();
}
// A typed question: q is what the reader typed. Highlighted verses go with it unless the conversation already has them.
function askQuestion(e) {
  e.preventDefault();
  const q = $('question').value.trim();
  if (!q || running || !bible) return;
  if (MANS_WRITING.test(q)) {
    chat.push({ role: 'user', text: q, kept: true }, { role: 'assistant', text: BIBLE_ALONE_REPLY, kept: true });
    setQuestion('');
    $('chat-status').textContent = '';
    store.set('chat', JSON.stringify(chat));
    renderChat();
    $('chat').lastElementChild.previousElementSibling.scrollIntoView({ block: 'start' });
    return;
  }
  if (!connection()) return needConnection('question');
  wanted = false;
  const scripture = scriptureText();
  if (scripture && !chat.some(m => m.scripture === scripture))
    chat.push({ role: 'user', text: scripture + '\n\n' + q, title: `${passageNames()}: ${q}`, scripture, q });
  else chat.push({ role: 'user', text: q, q });
  setQuestion('');
  $('scriptures').open = false;
  answer();
}
// Kept while typing, so signing in or reloading doesn't lose it.
function setQuestion(q) { $('question').value = q; store.set('question', q); }
async function answer() {
  // With Claude or ChatGPT chosen, the free AI gets three quick tries before the reader's own key is used.
  const trial = freeFirst() && !!connection('gemma');
  let using = trial ? 'gemma' : ai, a = AIS[using];
  // "kept" entries were answered here and are not sent. Conversations saved by older versions already start with the prompt.
  const messages = chat.filter(m => !m.kept).map((m, i) => ({ role: m.role, content: m.role === 'assistant' || m.text.startsWith(PROMPT) ? m.text
    : [PROMPT, ...(i || m.q ? [RULE] : []), m.text].join('\n\n') }));
  const reply = { role: 'assistant', text: '', ai: using };
  chat.push(reply);
  running = new AbortController();
  const status = $('chat-status');
  let failed = '', finished = false, use = null;
  renderChat();
  status.textContent = a.name + ' is studying…';
  $('chat').lastElementChild.previousElementSibling.scrollIntoView({ block: 'start' });
  // Free AIs are often busy for a moment, so try three times in a row, then after 3 seconds, then after 5, then stop.
  for (let tries = 1; ; tries++) {
    let busy = false, wait = [0, 0, 3, 5, 0][tries - 1];
    failed = ''; finished = false;
    const trying = trial && using === 'gemma', slow = new AbortController();
    const timer = trying && setTimeout(() => slow.abort(), 40000); // a free AI that never starts shouldn't hold up the paid one
    try {
      const r = await fetch(a.url, {
        method: 'POST', signal: AbortSignal.any([running.signal, slow.signal]),
        headers: { 'content-type': 'application/json', ...a.headers(connection(using)), ...a.extra },
        body: JSON.stringify(a.body(messages)),
      });
      if (!r.ok) {
        failed = await problem(r, using);
        if (trying && r.status === 401) { store.set(a.slot, ''); renderAI(); } // shows the free sign-in again
        busy = (r.status === 429 || r.status >= 500) && failed !== DAILY && failed !== PER_MINUTE;
        wait = Number(r.headers.get('retry-after')) || wait;
      }
      else {
        const reader = r.body.getReader(), decoder = new TextDecoder();
        let buffer = '';
        while (!finished) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true }).replace(/\r/g, '');
          const events = buffer.split('\n\n');
          buffer = events.pop();
          for (const event of events) {
            const data = event.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5)).join('');
            if (data.trim() === '[DONE]') finished = true;
            if (!data.trim() || finished) continue;
            const got = a.read(JSON.parse(data));
            if (got?.use) use = { ...use, ...got.use };
            if (got?.by) reply.by = got.by;
            if (got?.text) { reply.text += got.text; clearTimeout(timer); }
            if (got?.stop) reply.note = got.stop === 'cut' ? 'This answer reached its length limit.' : a.name + ' declined to finish this answer.';
            if (got?.done) finished = true;
          }
          drawAnswer($('chat').lastElementChild, reply);
        }
        if (!finished) failed = 'The connection dropped before the answer finished.';
      }
    } catch (e) {
      busy = e.busy;
      failed = e.name === 'AbortError' ? 'Stopped.' : e instanceof TypeError ? noConnection : `${a.name} says: ${e.message || 'something went wrong.'}`;
    } finally { clearTimeout(timer); }
    if (trying && !reply.text && !running.signal.aborted && !(busy && tries < 3 && wait <= 3)) {
      using = ai; a = AIS[ai];
      reply.ai = ai;
      reply.by = `${a.name} (${failed === DAILY ? 'today’s free questions are used up' : 'the free AI wasn’t available'})`;
      delete reply.note;
      status.textContent = `The free AI isn’t available. Asking ${a.name}…`;
      drawAnswer($('chat').lastElementChild, reply);
      continue;
    }
    if (!busy || using !== 'gemma' || reply.text || tries === 5 || wait > 30) break;
    if (wait) status.textContent = `The free AIs are busy. Trying again in ${wait} seconds…`;
    await new Promise(done => {
      const timer = setTimeout(done, wait ? (wait + Math.random()) * 1000 : 200);
      running.signal.addEventListener('abort', () => { clearTimeout(timer); done(); }, { once: true });
    });
    if (running.signal.aborted) { failed = 'Stopped.'; break; }
    status.textContent = a.name + ' is studying…';
  }
  // A stopped answer never sends its final count, so go by the length of what arrived.
  if (use) addUse(ai, { ...use, out: use.out || Math.ceil(reply.text.length / 4) });
  running = null;
  if (/sticking to the bible alone as the source/i.test(reply.text)) { reply.text = BIBLE_ALONE_REPLY; delete reply.note; }
  if (!reply.text) {
    // Nothing came back: take the question off the conversation so it can be sent again.
    if (reply.note) failed = reply.note;
    chat.pop();
    const question = chat.pop();
    if (question.q && !$('question').value) setQuestion(question.q);
  }
  status.textContent = failed;
  store.set('chat', JSON.stringify(chat));
  renderChat();
}
function renderChat() {
  $('chat').replaceChildren(...chat.map(m => {
    if (m.role === 'user') return el('p', { className: 'asked' }, ...linked(m.title || m.text));
    const n = el('div', { className: 'answer' });
    drawAnswer(n, m);
    return n;
  }));
  $('stop').hidden = !running;
  $('send').hidden = !!running;
  $('new-chat').hidden = !!running || !chat.length;
  $('ask').disabled = $('ai').disabled = $('disconnect').disabled = $('try-free').disabled = $('free-sign-in').disabled = !!running;
  $('ask-bar').disabled = !!running || !bible || !passages().length;
  $('ask').textContent = chat.length ? 'Ask AI again' : 'Ask AI';
}
function drawAnswer(n, m) {
  n.replaceChildren(el('strong', { className: 'who' }, m.by || AIS[m.ai]?.name || 'Answer'), ...formatted(m.text), ...(m.note ? [el('p', { className: 'fine' }, m.note)] : []));
}
// The simple formatting AIs use: headings, lists, quotes, bold and italic. Always built as text, never as HTML.
function inline(s) {
  return s.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/).filter(Boolean).flatMap(p =>
    /^\*\*.+\*\*$/.test(p) ? el('b', {}, ...linked(p.slice(2, -2))) : /^\*[^*]+\*$/.test(p) ? el('em', {}, ...linked(p.slice(1, -1))) : linked(p));
}
// Turns references such as John 3:16, 1 Cor. 13:4-7 or Jude 3 into links that move the Bible there.
// After one, "; 4:2" means the same book and ", 18" the same chapter.
const REFERENCE = /(?<![\p{L}\p{N}])((?:(?:[1-3]|I{1,3}|First|Second|Third)\s*)?(?:Song of (?:Solomon|Songs)|\p{L}{2,14}))\.?\s+(?:(\d{1,3})\s?:\s?)?(\d{1,3})(?:\s?[-–—]\s?(?:(\d{1,3}):)?(\d{1,3}))?(?![\d:])/giu;
const MORE = /^([;,]\s*(?:and\s+)?)(?:(\d{1,3}):)?(\d{1,3})(?:\s?[-–—]\s?(?:(\d{1,3}):)?(\d{1,3}))?(?![\d:])(?=\s*(?:[.,;)\]]|$))/;
const ORDINALS = { i: 1, ii: 2, iii: 3, first: 1, second: 2, third: 3 };
function findBook(name) {
  const key = squash(name.replace(/^(i{1,3}|first|second|third)\s+/i, (_, n) => ORDINALS[n.toLowerCase()] + ' '));
  const names = bible.names.map(squash);
  if (key === 'psalm') return 18;
  if (key === 'songofsongs') return 21;
  const b = names.indexOf(key);
  if (b >= 0) return b;
  return ALIASES[key] ?? (key.length > 2 ? names.findIndex(n => n.startsWith(key)) : -1);
}
function linked(text) {
  if (!bible) return [text];
  const out = [];
  let at = 0;
  const link = (words, b, c, v, toChapter, to) => {
    const verses = bible.books[b]?.[c - 1];
    if (!verses?.[v - 1]) return false;
    // A passage that runs into another chapter opens at its start and is marked to the end of that chapter.
    const last = toChapter && Number(toChapter) !== c ? verses.length : Math.min(Number(to) || v, verses.length);
    const p = { b, c: c - 1, v, to: last };
    out.push(el('a', { className: 'ref', href: hashFor(p), onclick: e => { e.preventDefault(); go(p); } }, words));
    return true;
  };
  REFERENCE.lastIndex = 0;
  for (let m; (m = REFERENCE.exec(text));) {
    // If this turns out not to be a reference, look again from the next word: 'Also 1 Cor. 13:4'.
    const end = REFERENCE.lastIndex;
    REFERENCE.lastIndex = m.index + m[1].match(/^\S+/)[0].length;
    const b = findBook(m[1]), single = bible.books[b]?.length === 1;
    if (b < 0 || (!m[2] && !single)) continue;
    let c = Number(m[2] || 1);
    out.push(text.slice(at, m.index));
    at = m.index;
    if (!link(m[0], b, c, Number(m[3]), m[4], m[5])) continue;
    at += m[0].length;
    for (let n; (n = text.slice(at).match(MORE));) {
      const chapter = Number(n[2] || c), size = out.length;
      out.push(n[1]);
      if (!link(n[0].slice(n[1].length), b, chapter, Number(n[3]), n[4], n[5])) { out.length = size; break; }
      c = Number(n[4] || chapter);
      at += n[0].length;
    }
    REFERENCE.lastIndex = Math.max(end, at);
  }
  out.push(text.slice(at));
  return out.filter(x => x !== '');
}
function formatted(text) {
  const out = [];
  let list = null, para = null;
  for (const line of text.split('\n')) {
    const l = line.trim(), item = l.match(/^(?:[-*•]|(\d+)[.)])\s+(.*)/), head = l.match(/^#{1,6}\s+(.*)/);
    if (!l) { para = null; continue; }
    if (/^([-*_]\s*){3,}$/.test(l)) { list = para = null; continue; }
    if (head) { list = para = null; out.push(el('h3', {}, ...inline(head[1].replace(/\*\*/g, '')))); continue; }
    if (item) {
      const tag = item[1] ? 'OL' : 'UL';
      if (list?.tagName !== tag) { list = el(tag); if (item[1]) list.start = Number(item[1]); out.push(list); }
      list.append(el('li', {}, ...inline(item[2])));
      para = null;
      continue;
    }
    if (list && /^\s/.test(line)) { list.lastChild.append(el('br'), ...inline(l)); continue; }
    list = null;
    const quote = l.startsWith('>'), tag = quote ? 'BLOCKQUOTE' : 'P', words = inline(quote ? l.replace(/^>\s*/, '') : l);
    if (para?.tagName === tag) para.append(el('br'), ...words);
    else { para = el(tag, {}, ...words); out.push(para); }
  }
  return out;
}

/* ---------- search ---------- */
const squash = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
function parseReference(q) {
  const m = q.trim().match(/^((?:[1-3]\s*)?[a-z][a-z .]*?)\s*(?:(\d+)(?:\s*[:.\s]\s*(\d+))?(?:\s*[-–]\s*\d+)?)?$/i);
  if (!m) return null;
  const key = squash(m[1]), names = bible.names.map(squash);
  let b = names.indexOf(key);
  if (b < 0) b = ALIASES[key] ?? -1;
  if (b < 0 && m[2] && key.length > 1) b = names.findIndex(n => n.startsWith(key));
  if (b < 0) return null;
  let c = Number(m[2] || 1), v = Number(m[3]) || null;
  if (bible.books[b].length === 1 && m[2] && !m[3] && c > 1) { v = c; c = 1; }
  const ch = bible.books[b][c - 1];
  if (!ch || (v && !ch[v - 1])) return null;
  return { b, c: c - 1, v };
}
// Words match from their start ("love" finds "loved"); quoted phrases match exactly.
function buildPatterns(q) {
  const words = s => s.match(/[\p{L}\p{N}'’]+/gu)?.map(w => w.replace(/['’]/g, '')).filter(Boolean) || [];
  const loose = w => [...w].join("['’]?");
  const before = "(?<![\\p{L}\\p{N}'’])";
  const out = [];
  const rest = q.replace(/["“”]([^"“”]+)["“”]/g, (_, p) => {
    const w = words(p);
    if (w.length) out.push(before + w.map(loose).join("[^\\p{L}\\p{N}]+") + '(?![\\p{L}\\p{N}])');
    return ' ';
  });
  for (const w of words(rest)) out.push(before + loose(w) + "[\\p{L}\\p{N}]*");
  return out;
}
function runSearch() {
  const q = $('q').value.trim(), out = $('results');
  out.replaceChildren(); hits = []; shown = 0; $('more').hidden = true;
  store.set('query', q);
  if (squash(q).length < 2) { $('summary').textContent = 'Use quotes to find an exact phrase, such as “born again”.'; return; }
  const ref = parseReference(q);
  if (ref) out.append(el('button', { className: 'result', onclick: () => go(ref) },
    el('strong', {}, `Go to ${label(ref)}${ref.v ? ':' + ref.v : ''}`)));
  if (ref && /\d\D*$/.test(q)) { $('summary').textContent = ''; return; }
  const patterns = buildPatterns(q);
  if (!patterns.length) { $('summary').textContent = 'Type a word to search for.'; return; }
  const verses = bible.books;
  const tests = patterns.map(p => new RegExp(p, 'iu'));
  highlight = new RegExp(patterns.join('|'), 'giu');
  const scope = $('scope').value;
  for (let b = scope === 'nt' ? NT : 0; b < (scope === 'ot' ? NT : 66); b++)
    verses[b].forEach((ch, c) => ch.forEach((raw, i) => {
      const t = raw && plain(raw);
      if (t && tests.every(r => r.test(t))) hits.push({ b, c, v: i + 1, t });
    }));
  $('summary').textContent = hits.length
    ? `${hits.length.toLocaleString()} ${hits.length === 1 ? 'verse' : 'verses'} in the ${translation.short}`
    : `No verses in the ${translation.short} match. Try fewer words or another spelling.`;
  showMore();
}
function showMore() {
  for (const h of hits.slice(shown, shown + PAGE)) {
    const text = el('span');
    let at = 0;
    for (const m of h.t.matchAll(highlight)) {
      text.append(h.t.slice(at, m.index), el('mark', {}, m[0]));
      at = m.index + m[0].length;
    }
    text.append(h.t.slice(at));
    $('results').append(el('button', { className: 'result', onclick: () => go({ b: h.b, c: h.c, v: h.v }) },
      el('strong', {}, `${label(h)}:${h.v}`), text));
  }
  shown += PAGE;
  $('more').hidden = shown >= hits.length;
}

/* ---------- settings ---------- */
let size = Math.min(30, Math.max(15, Number(store.get('size')) || 19));
function setSize(n) {
  size = Math.min(30, Math.max(15, n));
  document.documentElement.style.setProperty('--size', size + 'px');
  $('smaller').disabled = size <= 15; $('larger').disabled = size >= 30;
  store.set('size', size);
  restoreSpot();
}
async function setTranslation(t) {
  try {
    bible = await load(t.id);
    translation = t;
    store.set('translation', t.id);
    $('translation').title = t.name;
    return true;
  } catch {
    return false;
  } finally { $('translation').value = translation.id; }
}

/* ---------- offline ---------- */
async function offline() {
  const status = $('offline-status');
  if (matchMedia('(display-mode:standalone)').matches) $('install-tip').hidden = true;
  if (!('serviceWorker' in navigator)) { status.textContent = 'This browser can’t save the app for offline use.'; return; }
  status.textContent = 'Saving the Bible text to this device…';
  // When a new version arrives while the book is still closed, switch to it straight away.
  if (navigator.serviceWorker.controller)
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!cover.hidden) location.reload(); }, { once: true });
  try {
    const reg = await navigator.serviceWorker.register('sw.js');
    const worker = reg.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'redundant' && !reg.active) status.textContent = 'Couldn’t save for offline use. Reopen the app with a connection to try again.';
    });
    await navigator.serviceWorker.ready;
    status.textContent = 'Ready. The app and every translation are saved on this device.';
  } catch {
    status.textContent = 'Couldn’t save for offline use. Reopen the app with a connection to try again.';
  }
}

/* ---------- cover ---------- */
// Shown when the app opens and when the phone is folded shut; unfolding opens the book.
const cover = $('cover'), behind = ['nav', 'main', '.panel'].flatMap(s => [...document.querySelectorAll(s)]);
function setCover(on) {
  document.body.classList.toggle('covered', on);
  cover.hidden = !on;
  cover.classList.remove('is-opening');
  for (const n of behind) n.inert = on;
  // Safari tints its own bars from this colour.
  for (const m of document.querySelectorAll('meta[name=theme-color]'))
    m.content = on ? '#41251a' : m.media.includes('dark') ? '#121110' : '#ffffff';
}
function openCover() {
  if (cover.hidden || cover.classList.contains('is-opening')) return;
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return setCover(false);
  cover.classList.add('is-opening');
  setTimeout(() => setCover(false), 240);
}
let swipe = null;
cover.addEventListener('pointerdown', e => { swipe = { x: e.clientX, y: e.clientY }; });
cover.addEventListener('pointerup', e => {
  if (swipe && swipe.x - e.clientX > 42 && swipe.x - e.clientX > 1.4 * Math.abs(e.clientY - swipe.y)) openCover();
  swipe = null;
});
$('open-cover').onclick = openCover;
const unfolded = matchMedia('(min-width:560px) and (min-height:431px)');
unfolded.addEventListener('change', () => {
  if (unfolded.matches) setCover(false);
  // Folding shut leaves a narrow screen; turning or resizing a wide one does not.
  else if (fits('(max-width:559.9px)') && !partlyFolded()) setCover(true);
});
// A Duo that is already open goes straight to the open Bible, and so does coming back from signing in.
// Its closed screen is at most 678 points across, even held sideways.
let returned = null;
{
  const p = new URLSearchParams(location.search);
  if (store.get('sign-in') && (p.has('code') || p.has('error'))) returned = { code: p.get('code'), state: p.get('state') };
  if (location.search) history.replaceState(null, '', location.pathname + location.hash);
}
const openDuo = partlyFolded() || isDuo() && unfolded.matches && (fits('(min-width:720px)') || Math.min(screen.width, screen.height) >= 600);
setCover(!openDuo && !returned);
if (returned) show('study');

/* ---------- start ---------- */
for (const b of document.querySelectorAll('nav button')) b.onclick = () => {
  if (b.dataset.go === 'books') return setPicker(true);
  setPicker(false);
  show(b.dataset.go);
};
$('place').onclick = () => setPicker(!document.body.classList.contains('picking'));
$('close-books').onclick = $('scrim').onclick = () => { setPicker(false); $('place').focus({ preventScroll: true }); };
addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('picking')) $('close-books').click(); });

// Swipe left for the next chapter and right for the one before, like turning pages.
let drag = null;
$('page').addEventListener('pointerdown', e => {
  drag = e.isPrimary && e.pointerType !== 'mouse' ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null;
});
$('page').addEventListener('pointercancel', () => { drag = null; });
$('page').addEventListener('pointerup', e => {
  const from = drag;
  drag = null;
  if (!from || !bible || !getSelection().isCollapsed || e.timeStamp - from.t > 800) return;
  const dx = e.clientX - from.x, dy = e.clientY - from.y;
  if (Math.abs(dx) < 60 || Math.abs(dx) < 1.6 * Math.abs(dy)) return;
  const p = step(place, dx < 0 ? 1 : -1);
  if (!p) return;
  go(p);
  if (!matchMedia('(prefers-reduced-motion:reduce)').matches)
    $('page').animate([{ transform: `translateX(${dx < 0 ? 60 : -60}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out' });
});
// iOS keeps its scroll line out of the clock's column, which put it through the middle of the text on an open Duo.
// There, style.css hides it and shows this one at the edge of the screen instead.
for (const box of [$('page'), $('book-scroll')]) {
  const line = el('div', { className: 'scroll-line' });
  line.setAttribute('aria-hidden', 'true');
  box.after(line);
  let fade;
  box.addEventListener('scroll', () => {
    const { scrollTop, scrollHeight, clientHeight } = box, track = clientHeight - 8;
    const height = Math.max(36, track * clientHeight / scrollHeight);
    const at = Math.min(1, Math.max(0, scrollTop / (scrollHeight - clientHeight || 1)));
    const top = box.getBoundingClientRect().top - box.parentElement.getBoundingClientRect().top;
    line.style.height = height + 'px';
    line.style.transform = `translateY(${top + 4 + at * (track - height)}px)`;
    line.classList.toggle('on', scrollHeight > clientHeight + 1);
    clearTimeout(fade);
    fade = setTimeout(() => line.classList.remove('on'), 900);
  }, { passive: true });
}
$('smaller').onclick = () => setSize(size - 1);
$('larger').onclick = () => setSize(size + 1);
$('more').onclick = showMore;
let timer;
$('q').oninput = () => { clearTimeout(timer); timer = setTimeout(() => bible && runSearch(), 200); };
$('clear-q').onclick = () => { clearTimeout(timer); $('q').value = ''; if (bible) runSearch(); $('q').focus(); };
$('scope').onchange = () => bible && runSearch();
$('search-form').onsubmit = e => { e.preventDefault(); clearTimeout(timer); if (bible) runSearch(); $('q').blur(); };
$('page').addEventListener('click', e => {
  if (!getSelection().isCollapsed || e.target.closest('button')) return;
  const verse = e.target.closest('.verse');
  if (verse && (!e.detail || onText(verse, e))) togglePick(verse); // detail 0: a screen reader's tap, which has no position
  else if (verse || !betweenVerses(e)) clearChapter();
});
$('page').addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.verse')) { e.preventDefault(); togglePick(e.target); }
});
$('clear').onclick = () => { picks.clear(); savePicks(); markPicks(); };
$('ai').append(...Object.entries(AIS).map(([id, a]) => el('option', { value: id }, a.label || a.name)));
$('ai').onchange = () => { ai = $('ai').value; store.set('ai', ai); $('chat-status').textContent = ''; renderAI(); };
$('disconnect').onclick = () => { store.set(AIS[ai].slot, ''); renderAI(); };
$('try-free').onchange = () => { store.set('free-first', $('try-free').checked ? 'yes' : 'no'); renderAI(); };
$('show-use').onclick = () => { $('use').hidden = !$('use').hidden; $('show-use').setAttribute('aria-expanded', !$('use').hidden); };
$('use-reset').onclick = () => { store.set('use-' + ai, ''); renderUse(); };
$('key-form').onsubmit = connect;
$('sign-in').onclick = $('free-sign-in').onclick = signIn;
$('ask').onclick = $('ask-bar').onclick = ask;
$('follow').onsubmit = askQuestion;
$('question').value = store.get('question') || '';
$('question').oninput = () => store.set('question', $('question').value);
$('question').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('follow').requestSubmit(); } };
$('new-chat').onclick = () => { chat = []; store.set('chat', '[]'); $('chat-status').textContent = ''; renderChat(); };
$('stop').onclick = () => running?.abort();
renderAI();
renderChat();
$('translation').append(...TRANSLATIONS.map(t => el('option', { value: t.id }, t.short)));
$('translation').onchange = async e => {
  const ok = await setTranslation(TRANSLATIONS.find(t => t.id === e.target.value));
  if (!ok) { alert('That translation couldn’t be loaded. Check your connection and try again.'); return; }
  if (!bible.books[place.b][place.c]) place = { ...place, c: 0, v: null };
  renderPage(); runSearch(); renderStudy();
};
addEventListener('hashchange', () => {
  const p = bible && fromHash(location.hash);
  if (p) { setPicker(false); place = p; show('read'); renderPage(); }
});

async function start() {
  if (!await setTranslation(translation)) {
    $('page').replaceChildren(el('p', {}, 'The Bible text couldn’t be loaded. Check your connection.'),
      el('button', { className: 'wide-button', onclick: start }, 'Try again'));
    return;
  }
  place = fromHash(location.hash) || fromHash(store.get('place') || '') || place;
  renderPage();
  renderStudy();
  renderChat();
  $('q').value = store.get('query') || '';
  runSearch();
  offline();
  finishSignIn();
}
$('version').textContent = document.querySelector('.cover-version').textContent; // the same number as the cover
$('hide-bible').onclick = () => document.body.classList.add('no-bible');
$('layout').value = store.get('layout') === 'single' ? 'single' : 'split';
$('layout').onchange = () => { store.set('layout', $('layout').value); setLayout(); };
setSize(size);
setLayout();
start();
