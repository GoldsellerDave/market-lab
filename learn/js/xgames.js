// The mini-games of the Christmas Treasure Hunt (js/hunt-xmas.js) on a student's device.
// renderGame(q, box, ctx) draws stage q into box. ctx = { st, submit(answer), sfx(name), wrong }: st is this student's
// saved state for the stage (so a redraw carries on where they were), submit sends the finished answer (the console
// checks it), wrong is true after a checked answer was not right. Each game's moves are the economics; slips inside a
// game (wrong taps, extra tries, melted snowmen, letters shown) go in answer.miss and cost like wrong answers (max 3).
import { esc } from './ui.js?v=17bafd7d';
import * as FX from './fx.js?v=17bafd7d';
import { FACTORS, RIDDLE_MAX, cellsOf } from './hunt-xmas.js?v=17bafd7d';

let timers = [];
/** Stop a running game's timers (called before every redraw) */
export function stopGames() { timers.forEach(t => clearInterval(t)); timers = []; }
const $ = (s, el) => el.querySelector(s), $$ = (s, el) => [...el.querySelectorAll(s)];
const vnd = k => `${k},000 VND`;
const check = (label = 'Check') => `<button id="bs" class="xg-go">${label}</button>`;

export function renderGame(q, box, ctx) {
  stopGames();
  ({ ppc, drop, riddle, price, shift, toyshop, mistake, cross })[q.id](q, box, ctx);
}

// ---------- 🎁 Elf Workshop: slide the elves along the PPC ----------
function ppc(q, box, ctx) {
  const { st, submit, sfx } = ctx;
  st.k ??= 0;
  const W = 300, H = 190, L = 40, B = 28, maxS = q.sleighs[0];
  const X = t => L + (t / 50) * (W - L - 12), Y = s => H - B - (s / maxS) * (H - B - 14);
  const path = q.toys.map((t, k) => `${k ? 'L' : 'M'}${X(t).toFixed(1)},${Y(q.sleighs[k]).toFixed(1)}`).join(' ');
  box.innerHTML = `<p class="xg-q">Santa needs <b>${q.toys[q.want]} toys</b>. Slide the elves to make exactly ${q.toys[q.want]} toys and as many sleighs as you can.</p>
    <svg class="xg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Production possibility curve of toys and sleighs">
      <line x1="${L}" y1="${H - B}" x2="${W - 6}" y2="${H - B}" class="ax"/><line x1="${L}" y1="8" x2="${L}" y2="${H - B}" class="ax"/>
      <text x="${W - 8}" y="${H - 8}" text-anchor="end" class="lb">Toys 🎁</text><text x="6" y="14" class="lb">🛷</text>
      <path d="${path}" class="ppc"/>${q.toys.map((t, k) => `<circle cx="${X(t)}" cy="${Y(q.sleighs[k])}" r="3.5" class="pt"/>`).join('')}
      <g id="xgdot"></g></svg>
    <label class="xg-slide">🧝 Elves making toys: <b id="xgel"></b><input type="range" id="xk" min="0" max="5" step="1" value="${st.k}" aria-label="Elves making toys"></label>
    <p class="xg-read" id="xgread"></p>
    <p class="xg-q">Then Santa asks for <b>10 more toys</b> (${q.toys[q.want + 1]} toys). What is the <b>opportunity cost</b> of those 10 toys?</p>
    <div class="numrow"><input id="xoc" inputmode="numeric" aria-label="Opportunity cost in sleighs" value="${esc(st.oc || '')}"> <span>sleighs</span></div>${check()}`;
  const show = () => {
    const k = st.k, x = X(q.toys[k]), y = Y(q.sleighs[k]);
    $('#xgdot', box).innerHTML = `<line x1="${x}" y1="${y}" x2="${x}" y2="${H - B}" class="dash"/><line x1="${L}" y1="${y}" x2="${x}" y2="${y}" class="dash"/><circle cx="${x}" cy="${y}" r="8" class="now"/>`;
    $('#xgel', box).textContent = `${k * 10} of 50`;
    $('#xgread', box).innerHTML = `🎁 <b>${q.toys[k]}</b> toys · 🛷 <b>${q.sleighs[k]}</b> sleighs ${k === q.want ? '<span class="xg-ok">✔ the toys Santa needs</span>' : ''}`;
  };
  show();
  $('#xk', box).oninput = e => { st.k = +e.target.value; sfx('tap'); show(); };
  $('#xoc', box).oninput = e => { st.oc = e.target.value; };
  $('#bs', box).onclick = () => { const oc = $('#xoc', box).value.trim(); if (oc) submit({ k: st.k, oc: +oc }); };
}

// ---------- 🦌 Reindeer Stables: drop each present down the right chimney ----------
function drop(q, box, ctx) {
  const { st, submit, sfx } = ctx;
  st.left ??= q.items.map((_, k) => k); st.miss ??= 0;
  const N = q.items.length;
  box.innerHTML = `<p class="xg-q">Tap the chimney for each falling present. <span id="xgn"></span></p>
    <div class="xg-sky" id="xgsky" aria-live="polite"></div>
    <div class="xg-chims">${FACTORS.map(([k, t]) => `<button class="xg-chim" data-k="${k}"><span>🏠</span>${esc(t)}</button>`).join('')}</div>`;
  const count = () => { $('#xgn', box).textContent = `🎁 ${N - st.left.length} of ${N} delivered`; };
  const fall = () => {
    count();
    if (!st.left.length) { submit({ sorted: q.items.map(x => x.k), miss: st.miss }); return; }
    const i = st.left[0], sky = $('#xgsky', box);
    sky.innerHTML = `<div class="xg-present" data-i="${i}"><b>🎁</b><span>${esc(q.items[i].t)}</span></div>`;
    const p = sky.firstChild; p.onanimationend = () => { if (!p.isConnected) return; st.left.push(st.left.shift()); sfx('whoosh'); fall(); };
  };
  $$('.xg-chim', box).forEach(b => (b.onclick = () => {
    const p = $('.xg-present', box); if (!p) return;
    const i = +p.dataset.i;
    if (q.items[i].k === b.dataset.k) {
      st.left = st.left.filter(x => x !== i); sfx('coin'); FX.float('+1 🎁', b); p.remove(); b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); fall();
    } else { st.miss++; sfx('bad'); FX.shake(p); FX.float('✘', b, 'bad'); }
  }));
  fall();
}

// ---------- ✉️ Post Office: guess the riddle's word letter by letter before the snowman melts ----------
function riddle(q, box, ctx) {
  const { st, submit, sfx } = ctx;
  st.wi ??= 0; st.g ??= []; st.melt ??= 0; st.miss ??= 0;
  const w = q.words[st.wi], word = w.w, found = [...word].every(c => st.g.includes(c));
  const left = RIDDLE_MAX - st.melt;
  box.innerHTML = `<p class="xg-small">Riddle ${st.wi + 1} of ${q.words.length}</p><p class="xg-riddle">“${esc(w.clue)}”</p>
    ${st.easy ? `<p class="xg-easy">🔍 ${esc(w.easy)}</p>` : '<button class="alt small" id="xge">🔍 Simpler English</button>'}
    <div class="xg-snow" style="--m:${st.melt / RIDDLE_MAX}"><span class="xg-man">⛄</span><span class="xg-lives">${'❄️'.repeat(left)}</span></div>
    <div class="xg-word">${[...word].map(c => `<span class="${st.g.includes(c) ? 'on' : ''}">${st.g.includes(c) ? c : ''}</span>`).join('')}</div>
    <div class="xg-keys">${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(c => `<button class="xg-key ${st.g.includes(c) ? (word.includes(c) ? 'yes' : 'no') : ''}" data-c="${c}" ${st.g.includes(c) || found ? 'disabled' : ''}>${c}</button>`).join('')}</div>
    <p class="xg-small" id="xgmsg">${esc(st.msg || '')}</p>`;
  const e = $('#xge', box); if (e) e.onclick = () => { st.easy = true; sfx('flip'); riddle(q, box, ctx); };
  $$('.xg-key', box).forEach(b => (b.onclick = () => {
    const c = b.dataset.c; st.g.push(c); st.msg = '';
    if (word.includes(c)) {
      sfx('tap');
      if ([...word].every(x => st.g.includes(x))) {
        sfx('ok'); FX.confetti({ n: 30, at: '.xg-word' });
        if (st.wi + 1 >= q.words.length) { riddle(q, box, ctx); return submit({ words: q.words.map(x => x.w), miss: st.miss }); }
        setTimeout(() => { st.wi++; st.g = []; st.melt = 0; st.easy = false; riddle(q, box, ctx); }, 900);
      }
    } else {
      st.melt++; sfx('bad');
      if (st.melt >= RIDDLE_MAX) { st.miss++; st.g = []; st.melt = 0; st.msg = '💧 The snowman melted! A new snowman: try the word again.'; sfx('whoosh'); }
    }
    riddle(q, box, ctx);
  }));
}

// ---------- ☕ Christmas Market: find the equilibrium price ----------
function price(q, box, ctx) {
  const { st, submit, sfx } = ctx;
  st.k ??= 0; st.tried ??= [];
  const last = st.tried.length ? st.tried[st.tried.length - 1] : null;
  const res = k => { const d = q.qd[k], s = q.qs[k]; return d > s ? ['short', `🧍🧍🧍 A queue! ${d} people want ${q.unit} but only ${s} are made: a shortage of ${d - s}. The price is too low.`]
    : s > d ? ['sur', `🥶 ${s - d} ${q.unit} go cold: ${s} made but only ${d} wanted, a surplus. The price is too high.`] : ['eq', `🎉 ${d} wanted, ${s} made: everyone is served and nothing is wasted. Equilibrium!`]; };
  box.innerHTML = `<p class="xg-q">Your stall sells <b>${esc(q.good)}</b> ${q.icon}. Choose a price, then open the stall to see what happens. (3 tries are free.)</p>
    <label class="xg-slide">Price: <b id="xgp">${vnd(q.prices[st.k])}</b><input type="range" id="xk" min="0" max="${q.prices.length - 1}" step="1" value="${st.k}" aria-label="Price"></label>
    <button id="xgopen" class="xg-go">🔔 Open the stall</button>
    ${last != null ? `<div class="xg-stall ${res(last)[0]}"><div class="xg-crowd">${'🧍'.repeat(Math.min(14, Math.round(q.qd[last] / 5)))}</div><div class="xg-crowd">${q.icon.repeat(Math.min(14, Math.round(q.qs[last] / 5)))}</div><p>${esc(res(last)[1])}</p></div>` : ''}
    ${st.tried.length ? `<p class="xg-small">Tried: ${st.tried.map(k => `<span class="xg-tag ${res(k)[0]}">${q.prices[k]}k</span>`).join(' ')}</p>` : ''}`;
  $('#xk', box).oninput = e => { st.k = +e.target.value; $('#xgp', box).textContent = vnd(q.prices[st.k]); sfx('tap'); };
  $('#xgopen', box).onclick = () => {
    st.tried.push(st.k); const [r] = res(st.k);
    sfx(r === 'eq' ? 'ok' : r === 'short' ? 'drum' : 'whoosh'); price(q, box, ctx);
    if (r === 'eq') submit({ p: q.prices[st.k], miss: Math.max(0, st.tried.length - 3) });
  };
}

// ---------- 🌲 Tree Farm: shake the snow globe ----------
function shift(q, box, ctx) {
  const { st, submit, sfx } = ctx;
  const W = 260, H = 200, L = 30, B = 24, o = 34;
  const dx = st.curve ? (st.dir === 'R' ? o : -o) : 0;
  const D = (s = 0) => `M${L + 20 + s},30 L${W - 30 + s},${H - B - 10}`, S = (s = 0) => `M${L + 20 + s},${H - B - 10} L${W - 30 + s},30`;
  box.innerHTML = `<p class="xg-riddle">🌲 ${esc(q.story)}</p>
    <div class="xg-globe ${st.shake ? 'shake' : ''}"><svg class="xg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Demand and supply diagram for Christmas trees">
      <line x1="${L}" y1="${H - B}" x2="${W - 6}" y2="${H - B}" class="ax"/><line x1="${L}" y1="8" x2="${L}" y2="${H - B}" class="ax"/>
      <text x="${W - 8}" y="${H - 6}" text-anchor="end" class="lb">Quantity</text><text x="${L + 4}" y="16" class="lb">Price</text>
      <path d="${D()}" class="d ${st.curve === 'D' ? 'old' : ''}"/><path d="${S()}" class="s ${st.curve === 'S' ? 'old' : ''}"/>
      <text x="${W - 26}" y="${H - B - 12}" class="lb">D</text><text x="${W - 26}" y="34" class="lb">S</text>
      ${st.curve ? `<path d="${st.curve === 'D' ? D(dx) : S(dx)}" class="${st.curve === 'D' ? 'd' : 's'} new"/><text x="${W - 30 + dx + 4}" y="${st.curve === 'D' ? H - B - 12 : 34}" class="lb hi">${st.curve}₁</text>` : ''}
    </svg><span class="xg-flakes" aria-hidden="true">❄️ ❄️ ❄️</span></div>
    <p class="xg-small">Which curve moves, and which way?</p>
    <div class="xg-btns">${[['D', 'L', 'Demand ⬅'], ['D', 'R', 'Demand ➡'], ['S', 'L', 'Supply ⬅'], ['S', 'R', 'Supply ➡']].map(([c, d, t]) => `<button class="alt ${st.curve === c && st.dir === d ? 'sel' : ''}" data-c="${c}" data-d="${d}">${t}</button>`).join('')}</div>
    ${st.curve ? `<p class="xg-small">Then: what happens at the new equilibrium?</p>
      <div class="xg-btns two"><span>Price</span>${[['up', '⬆ rises'], ['down', '⬇ falls']].map(([v, t]) => `<button class="alt ${st.price === v ? 'sel' : ''}" data-p="${v}">${t}</button>`).join('')}</div>
      <div class="xg-btns two"><span>Quantity</span>${[['up', '⬆ rises'], ['down', '⬇ falls']].map(([v, t]) => `<button class="alt ${st.qty === v ? 'sel' : ''}" data-q="${v}">${t}</button>`).join('')}</div>${check()}` : ''}`;
  st.shake = false;
  const again = () => shift(q, box, ctx);
  $$('[data-c]', box).forEach(b => (b.onclick = () => { st.curve = b.dataset.c; st.dir = b.dataset.d; st.shake = true; sfx('whoosh'); again(); }));
  $$('[data-p]', box).forEach(b => (b.onclick = () => { st.price = b.dataset.p; sfx('tap'); again(); }));
  $$('[data-q]', box).forEach(b => (b.onclick = () => { st.qty = b.dataset.q; sfx('tap'); again(); }));
  const bs = $('#bs', box); if (bs) bs.onclick = () => { if (st.curve && st.price && st.qty) submit({ curve: st.curve, dir: st.dir, price: st.price, qty: st.qty }); };
}

// ---------- 🧸 Toy Shop: PED and total revenue ----------
function toyshop(q, box, ctx) {
  const { st, submit, sfx } = ctx;
  const up = q.P1 > q.P0;
  box.innerHTML = `<div class="xg-tag-card"><span class="xg-big">🧸</span><p>The toy shop ${up ? 'raises' : 'cuts'} the price of <b>${esc(q.good)}</b> from <b>${vnd(q.P0)}</b> to <b>${vnd(q.P1)}</b>.</p>
      <p>Sales ${q.Q1 < q.Q0 ? 'fall' : 'rise'} from <b>${q.Q0}</b> to <b>${q.Q1}</b> a week.</p></div>
    <p class="xg-small">PED = % change in quantity demanded ÷ % change in price</p>
    <label class="xg-slide">PED <div class="numrow"><input id="xped" inputmode="decimal" aria-label="PED" value="${esc(st.ped || '')}"></div></label>
    <p class="xg-q">So the shop’s total revenue…</p>
    <div class="xg-btns three">${[['rise', '⬆ rises'], ['fall', '⬇ falls'], ['same', '= stays the same']].map(([v, t]) => `<button class="alt ${st.rev === v ? 'sel' : ''}" data-r="${v}">${t}</button>`).join('')}</div>${check()}`;
  $('#xped', box).oninput = e => { st.ped = e.target.value; };
  $$('[data-r]', box).forEach(b => (b.onclick = () => { st.rev = b.dataset.r; sfx('tap'); toyshop(q, box, ctx); }));
  $('#bs', box).onclick = () => { const v = String(st.ped || '').replace(/[−–]/g, '-').trim(); if (v && st.rev) submit({ ped: v, rev: st.rev }); };
}

// ---------- 🍪 Gingerbread Bakery: spot the Grinch's mistake ----------
function mistake(q, box, ctx) {
  const { st, submit, sfx } = ctx;
  box.innerHTML = `<div class="xg-recipe"><p class="xg-small">📜 The Grinch’s recipe card: tap the wrong line.</p>${q.lines.map((l, k) => `<button class="xg-line ${st.bad === k ? 'sel' : ''}" data-l="${k}"><b>${k + 1}</b>${esc(l)}</button>`).join('')}</div>
    ${st.bad != null ? `<p class="xg-q">Replace line ${st.bad + 1} with:</p><div class="choices">${q.fixes.map((f, k) => `<button class="choice ${st.fix === k ? 'sel' : ''}" data-f="${k}">${esc(f)}</button>`).join('')}</div>${check()}` : ''}`;
  $$('[data-l]', box).forEach(b => (b.onclick = () => { st.bad = +b.dataset.l; st.fix = null; sfx('flip'); mistake(q, box, ctx); }));
  $$('[data-f]', box).forEach(b => (b.onclick = () => { st.fix = +b.dataset.f; sfx('tap'); mistake(q, box, ctx); }));
  const bs = $('#bs', box); if (bs) bs.onclick = () => { if (st.bad != null && st.fix != null) submit({ bad: st.bad, fix: st.fix }); };
}

// ---------- 📚 Santa's Library: the crossword (after Checkpoint Quest's Word Crossword) ----------
const KEYS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
function cross(q, box, ctx) {
  const { st, submit, sfx } = ctx;
  const W = q.words;
  st.fill ??= q.grid.map(r => r.map(c => (c ? '' : null))); st.cur ??= 0; st.pos ??= 0; st.letters ??= 0; st.done ??= [];
  const numAt = {}; W.forEach(p => (numAt[p.x + ',' + p.y] = p.n));
  const owners = {}; W.forEach((p, k) => cellsOf(p).forEach(([x, y]) => (owners[x + ',' + y] ||= []).push(k)));
  const locked = (x, y) => (owners[x + ',' + y] || []).some(k => st.done.includes(k));
  box.innerHTML = `<p class="xg-small" id="xgn"></p>
    <div class="xg-grid" style="--cols:${q.w}">${q.grid.map((row, y) => row.map((c, x) => c ? `<button class="xc" data-x="${x}" data-y="${y}" aria-label="Square">${numAt[x + ',' + y] ? `<i>${numAt[x + ',' + y]}</i>` : ''}<span></span></button>` : '<b></b>').join('')).join('')}</div>
    <div class="xg-clue"><button class="alt small" id="xgprev" aria-label="Previous clue">‹</button><p id="xgclue"></p><button class="alt small" id="xgnext" aria-label="Next clue">›</button></div>
    <div class="xg-kb">${KEYS.map((r, i) => `<div>${r.split('').map(k => `<button class="xk" data-k="${k}">${k}</button>`).join('')}${i === 2 ? '<button class="xk wide" data-k="DEL" aria-label="Delete">⌫</button>' : ''}</div>`).join('')}</div>
    <button class="alt small" id="xglet">🔍 Show a letter (costs a slip)</button>`;
  const cell = (x, y) => $(`.xc[data-x="${x}"][data-y="${y}"]`, box);
  const draw = () => {
    const p = W[st.cur], mine = cellsOf(p).map(([x, y]) => x + ',' + y), [px, py] = cellsOf(p)[st.pos] || cellsOf(p)[0];
    $$('.xc', box).forEach(b => { const x = +b.dataset.x, y = +b.dataset.y, k = x + ',' + y;
      b.querySelector('span').textContent = st.fill[y][x]; b.classList.toggle('on', mine.includes(k)); b.classList.toggle('cur', x === px && y === py); b.classList.toggle('ok', locked(x, y)); });
    $('#xgclue', box).innerHTML = `<b>${p.n} ${p.dir === 'across' ? 'Across' : 'Down'}</b> ${esc(p.def)} (${p.a.length})`;
    $('#xgn', box).textContent = `📚 ${st.done.length} of ${W.length} words`;
  };
  const nextOpen = (s = 1) => { for (let k = 1; k <= W.length; k++) { const j = (st.cur + s * k + W.length * 3) % W.length; if (!st.done.includes(j)) return j; } return st.cur; };
  const choose = (k, pos = null) => { st.cur = k; const cs = cellsOf(W[k]); st.pos = pos ?? Math.max(0, cs.findIndex(([x, y]) => !st.fill[y][x])); draw(); };
  const test = k => {
    const p = W[k], cs = cellsOf(p), word = cs.map(([x, y]) => st.fill[y][x]).join('');
    if (st.done.includes(k) || word.length < p.a.length || cs.some(([x, y]) => !st.fill[y][x])) return;
    if (word === p.a) {
      st.done.push(k); sfx('ok'); cs.forEach(([x, y], i) => { const b = cell(x, y); b.style.setProperty('--d', i * 50 + 'ms'); b.classList.add('win'); });
      if (st.done.length === W.length) { draw(); return submit({ words: W.map(w => w.a), miss: st.letters }); }
      if (k === st.cur) choose(nextOpen());
    } else { sfx('bad'); cs.forEach(([x, y]) => FX.shake(cell(x, y))); }
  };
  const type = c => {
    const p = W[st.cur], cs = cellsOf(p);
    if (st.done.includes(st.cur)) return choose(nextOpen());
    if (c === 'DEL') { let [x, y] = cs[st.pos]; if (!st.fill[y][x] || locked(x, y)) { st.pos = Math.max(0, st.pos - 1); [x, y] = cs[st.pos]; } if (!locked(x, y)) st.fill[y][x] = ''; sfx('tap'); return draw(); }
    // a letter typed on a square already locked by a solved crossing word goes into the next open square instead
    while (st.pos < cs.length - 1 && locked(...cs[st.pos])) st.pos++;
    const [x, y] = cs[st.pos]; if (!locked(x, y)) st.fill[y][x] = c; sfx('tap');
    const nx = cs.findIndex(([a, b], i) => i > st.pos && !st.fill[b][a]); st.pos = nx >= 0 ? nx : Math.min(st.pos + 1, cs.length - 1);
    draw(); (owners[x + ',' + y] || []).forEach(test); draw();
  };
  $$('.xc', box).forEach(b => (b.onclick = () => { const x = +b.dataset.x, y = +b.dataset.y, os = owners[x + ',' + y];
    // tapping the square the cursor is on switches to the crossing word; any other square keeps the current word
    const [cx, cy] = cellsOf(W[st.cur])[st.pos] || [], here = cx === x && cy === y;
    const k = os.includes(st.cur) && os.length > 1 && here ? os.find(o => o !== st.cur) : os.includes(st.cur) ? st.cur : os[0];
    sfx('flip'); choose(k, cellsOf(W[k]).findIndex(([a, c]) => a === x && c === y)); }));
  $$('.xk', box).forEach(b => (b.onclick = () => type(b.dataset.k)));
  $('#xgprev', box).onclick = () => choose(nextOpen(-1)); $('#xgnext', box).onclick = () => choose(nextOpen(1));
  $('#xglet', box).onclick = () => { const p = W[st.cur], cs = cellsOf(p), i = cs.findIndex(([x, y]) => st.fill[y][x] !== q.grid[y][x]); if (i < 0) return;
    const [x, y] = cs[i]; st.fill[y][x] = q.grid[y][x]; st.letters++; sfx('flip'); draw(); test(st.cur); draw(); };
  const onKey = e => { if (!box.isConnected) { document.removeEventListener('keydown', onKey); return; }
    if (/^[a-z]$/i.test(e.key)) { e.preventDefault(); type(e.key.toUpperCase()); } else if (e.key === 'Backspace') { e.preventDefault(); type('DEL'); } };
  document.addEventListener('keydown', onKey); timers.push(setInterval(() => { if (!box.isConnected) document.removeEventListener('keydown', onKey); }, 2000));
  draw();
}
