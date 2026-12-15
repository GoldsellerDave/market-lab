// Live-lesson effects: the night-market look of the breakout, fireworks, confetti, flying coins, banners, the
// 3-2-1 countdown, smooth movement when a screen is redrawn (FLIP), and the animated leaderboard and podium.
// No image or sound files: shapes are CSS and emoji, sounds are synthesised in sound.js. Motion is cut down for
// people who ask for reduced motion. Effects are decoration only: nothing here changes a score or an answer.
import { play } from './sound.js?v=873e22a5';
import { esc } from './ui.js?v=873e22a5';

export const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const COLOURS = ['#FFD54A', '#FF6B6B', '#4FC3F7', '#F06292', '#81C784', '#FFB74D', '#B388FF'];
const MEDAL = ['🥇', '🥈', '🥉'];

function layer() {
  let l = document.getElementById('nmfx');
  if (!l) { l = document.createElement('div'); l.id = 'nmfx'; l.setAttribute('aria-hidden', 'true'); document.body.appendChild(l); }
  return l;
}
function pt(at) {
  if (typeof at === 'string') at = document.querySelector(at);
  if (at && at.getBoundingClientRect) { const r = at.getBoundingClientRect(); if (r.width || r.height) return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  if (at && 'x' in at) return at;
  return { x: innerWidth / 2, y: innerHeight * 0.4 };
}

// ---------- particles on one shared canvas ----------
let cv = null, P = [], running = false;
function canvas() {
  if (cv && cv.isConnected) return cv;
  cv = document.createElement('canvas'); cv.className = 'nm-canvas'; layer().appendChild(cv); size(); addEventListener('resize', size);
  return cv;
}
function size() { if (!cv) return; const d = Math.min(2, devicePixelRatio || 1); cv.width = innerWidth * d; cv.height = innerHeight * d; cv.getContext('2d').setTransform(d, 0, 0, d, 0, 0); }
function run() {
  if (running) return; running = true;
  const g = canvas().getContext('2d');
  (function step() {
    g.clearRect(0, 0, innerWidth, innerHeight);
    P = P.filter(p => p.life > 0);
    for (const p of P) {
      p.vy += p.grav; p.vx *= p.drag; p.vy *= p.drag; p.x += p.vx; p.y += p.vy; p.a += p.va; p.life--;
      g.save(); g.globalAlpha = Math.min(1, p.life / 30); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c;
      if (p.kind === 'spark') { g.beginPath(); g.arc(0, 0, p.w, 0, 7); g.fill(); g.globalAlpha *= .35; g.beginPath(); g.arc(0, 0, p.w * 3, 0, 7); g.fill(); }
      else if (p.kind === 'text') { g.font = `${p.w}px serif`; g.fillText(p.t, -p.w / 2, p.w / 2); }
      else g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      g.restore();
    }
    if (P.length) requestAnimationFrame(step); else { running = false; g.clearRect(0, 0, innerWidth, innerHeight); }
  })();
}
const add = o => P.push({ a: 0, va: 0, grav: .18, drag: .99, w: 6, h: 4, life: 160, c: COLOURS[P.length % COLOURS.length], kind: 'paper', ...o });

/** Confetti from both bottom corners (or from a point) */
export function confetti({ n = 140, at = null } = {}) {
  if (reduced()) n = Math.min(n, 20);
  const W = innerWidth, H = innerHeight, o = at ? pt(at) : null;
  for (let i = 0; i < n; i++) {
    const left = i % 2 === 0, sp = 8 + Math.random() * 10, ang = o ? -Math.PI / 2 + (Math.random() - .5) * 2.2 : (left ? -62 : -118) * Math.PI / 180 + (Math.random() - .5) * .7;
    add({ x: o ? o.x : left ? 0 : W, y: o ? o.y : H, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp * (o ? .8 : 1), w: 6 + Math.random() * 7, h: 4 + Math.random() * 5, a: Math.random() * 6, va: (Math.random() - .5) * .4, life: 150 + Math.random() * 60 });
  }
  run();
}
/** One firework: a rising rocket that bursts into sparks */
export function firework(at, { sound = true, colour } = {}) {
  const o = at ? pt(at) : { x: innerWidth * (.2 + Math.random() * .6), y: innerHeight * (.15 + Math.random() * .3) };
  const c = colour || COLOURS[Math.floor(Math.random() * COLOURS.length)], n = reduced() ? 12 : 60;
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2, sp = 2.5 + Math.random() * 4.5;
    add({ kind: 'spark', x: o.x, y: o.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, grav: .06, drag: .975, w: 2 + Math.random() * 1.5, c: i % 5 ? c : '#fff', life: 60 + Math.random() * 40 });
  }
  if (sound) play('boom');
  run();
}
/** A show of fireworks over a few seconds */
export function fireworks(k = 6, every = 380) { for (let i = 0; i < k; i++) setTimeout(() => firework(null, { sound: i % 2 === 0 }), i * every + Math.random() * 120); }
/** Emoji raining down (🪙 coins, 🏮 lanterns…) */
export function rain(t = '🪙', n = 30) {
  if (reduced()) n = 6;
  for (let i = 0; i < n; i++) add({ kind: 'text', t, x: Math.random() * innerWidth, y: -40 - Math.random() * 300, vx: (Math.random() - .5) * 1.5, vy: 2 + Math.random() * 3, grav: .08, drag: .995, w: 22 + Math.random() * 16, va: (Math.random() - .5) * .1, life: 200 });
  run();
}

// ---------- DOM effects ----------
/** "+10" (or any text) floating up from an element */
export function float(text, at, cls = '') {
  const p = pt(at), el = document.createElement('div');
  el.className = 'nm-float ' + cls; el.textContent = text; el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
  layer().appendChild(el); setTimeout(() => el.remove(), 1500);
}
/** Gold coins flying from one element to another */
export function coins(from, to, n = 6) {
  if (reduced()) return;
  const a = pt(from), b = pt(to);
  for (let i = 0; i < n; i++) {
    const el = document.createElement('div'); el.className = 'nm-coin'; el.textContent = '🪙';
    el.style.left = a.x + 'px'; el.style.top = a.y + 'px'; layer().appendChild(el);
    const dx = b.x - a.x + (Math.random() - .5) * 24, dy = b.y - a.y, arc = -70 - Math.random() * 50;
    const an = el.animate([{ transform: 'translate(-50%,-50%) scale(.4)', opacity: 0 }, { transform: `translate(calc(-50% + ${dx * .45}px), calc(-50% + ${dy * .45 + arc}px)) scale(1.2)`, opacity: 1, offset: .45 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.6)`, opacity: .2 }], { duration: 650 + i * 60, delay: i * 50, easing: 'cubic-bezier(.3,.7,.4,1)', fill: 'forwards' });
    an.onfinish = () => el.remove(); setTimeout(() => el.remove(), 1800);
  }
}
/** Shake an element (a wrong answer) */
export function shake(el) { if (typeof el === 'string') el = document.querySelector(el); if (!el) return; el.classList.remove('nm-shake'); void el.offsetWidth; el.classList.add('nm-shake'); setTimeout(() => el.classList.remove('nm-shake'), 500); }
/** A banner that slides in at the top of the screen for a few seconds (queued, so two never overlap) */
const queue = []; let showing = false;
export function banner(html, { ms = 2600, big = false, sound = null } = {}) { queue.push({ html, ms, big, sound }); if (!showing) next(); }
function next() {
  const b = queue.shift(); if (!b) { showing = false; return; }
  showing = true; if (b.sound) play(b.sound);
  const el = document.createElement('div'); el.className = 'nm-banner' + (b.big ? ' big' : ''); el.innerHTML = b.html; layer().appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => { el.remove(); next(); }, 400); }, queue.length > 3 ? 900 : b.ms);
}
/** 3, 2, 1, GO! over the whole screen */
export function countdown(go = 'GO!') {
  const el = document.createElement('div'); el.className = 'nm-count'; layer().appendChild(el);
  const show = (t, cls, snd) => { el.innerHTML = `<span class="${cls}">${esc(t)}</span>`; play(snd); };
  show('3', 'n', 'beep'); setTimeout(() => show('2', 'n', 'beep'), 800); setTimeout(() => show('1', 'n', 'beep'), 1600);
  setTimeout(() => { show(go, 'go', 'go'); play('gong'); confetti({ n: 60 }); }, 2400); setTimeout(() => el.remove(), 3500);
}
/**
 * Smooth movement across a redraw (FLIP): elements with the same data-fk before and after `mutate` glide from their
 * old place to the new one. A keyed element inside another keyed element only moves by its own change.
 */
export function flip(root, mutate) {
  if (!root || reduced()) return mutate();
  const before = {}; root.querySelectorAll('[data-fk]').forEach(el => { before[el.dataset.fk] = el.getBoundingClientRect(); });
  const changed = mutate();
  if (!changed) return changed;
  const moved = new Map();
  root.querySelectorAll('[data-fk]').forEach(el => {
    const b = before[el.dataset.fk]; if (!b) return;
    const r = el.getBoundingClientRect(); let dx = b.left - r.left, dy = b.top - r.top;
    const par = el.parentElement && el.parentElement.closest('[data-fk]'); const pm = par && moved.get(par);
    if (pm) { dx -= pm[0]; dy -= pm[1]; }
    moved.set(el, [b.left - r.left, b.top - r.top]);
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 700, easing: 'cubic-bezier(.2,.8,.2,1)' });
  });
  return changed;
}

// ---------- leaderboard and podium (HTML; their animations are CSS and play once, when they appear) ----------
/** Leaderboard rows: [{ name, pts, icon?, move? }] best first. move = places gained since the last board. */
export function boardHtml(rows, { unit = 'pts' } = {}) {
  if (!rows || !rows.length) return '<p class="note">No answers yet.</p>';
  const max = Math.max(1, ...rows.map(r => +r.pts || 0));
  return `<ol class="nm-board">${rows.map((r, i) => `<li class="r${i + 1}" style="--d:${(rows.length - i) * 0.12}s;--w:${Math.round(100 * (+r.pts || 0) / max)}%">
    <b class="nm-rank">${MEDAL[i] || i + 1}</b><span class="nm-who">${r.icon ? `${esc(r.icon)} ` : ''}${esc(r.name)}${r.move > 0 ? `<i class="nm-up">▲${r.move}</i>` : r.move < 0 ? `<i class="nm-down">▼${-r.move}</i>` : ''}</span>
    <em>${esc(r.pts)} ${esc(unit)}</em><i class="nm-bar"></i></li>`).join('')}</ol>`;
}
/** The podium (2nd, 1st, 3rd), revealed 3rd → 2nd → 1st, then everyone else. rows: [{ name, pts, icon? }] best first. */
export function podiumHtml(rows, { title = 'Champions', unit = 'pts', note = '' } = {}) {
  const top = rows.slice(0, 3), rest = rows.slice(3);
  const col = i => top[i] ? `<div class="pod-col p${i + 1}"><div class="pod-who">${i === 0 ? '<span class="pod-crown">👑</span>' : ''}<span class="pod-av">${esc(top[i].icon || MEDAL[i])}</span><b>${esc(top[i].name)}</b><em>${esc(top[i].pts)} ${esc(unit)}</em></div>
    <div class="pod-step"><span>${MEDAL[i]}</span><i>${i + 1}</i></div></div>` : '<div class="pod-col empty"></div>';
  return `<div class="pod-wrap"><div class="pod-beams" aria-hidden="true"><i></i><i></i></div><h2 class="pod-title">🏆 ${esc(title)}</h2>${note ? `<p class="pod-note">${esc(note)}</p>` : ''}
    <div class="pod">${col(1)}${col(0)}${col(2)}</div>
    ${rest.length ? `<ol class="pod-rest" start="4">${rest.map((r, i) => `<li style="--d:${4.6 + i * 0.12}s"><b>${i + 4}</b><span>${r.icon ? `${esc(r.icon)} ` : ''}${esc(r.name)}</span><em>${esc(r.pts)} ${esc(unit)}</em></li>`).join('')}</ol>` : ''}</div>`;
}
/** The sounds and fireworks that go with the podium's reveal (its timings match the CSS) */
export function podiumShow() {
  queue.length = 0;                                        // older banners would cover the podium
  play('drum');
  setTimeout(() => play('coin'), 900);                     // 3rd
  setTimeout(() => { play('drum'); }, 1500);
  setTimeout(() => play('coin'), 2300);                    // 2nd
  setTimeout(() => play('drum'), 2700);
  setTimeout(() => { play('podium'); confetti(); fireworks(8, 300); rain('🪙', 24); }, 3600);   // 1st
}
/** A night-market string of lanterns for the top of a screen */
export const lanterns = (n = 9) => `<div class="nm-lanterns" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<span style="--i:${i}">🏮</span>`).join('')}</div>`;

/** Christmas fairy lights for the top of a screen */
export const lights = (n = 12) => `<div class="xm-lights" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<span style="--i:${i};--c:${['#ff4d4d', '#ffd36b', '#4ade80', '#4fc3f7', '#f06292'][i % 5]}"></span>`).join('')}</div><div class="xm-snow" aria-hidden="true"></div>`;
/** The decoration for a theme: lanterns (night market) or lights and snow (Christmas) */
export const deco = (theme = 'nm', n = 9) => (theme === 'xm' ? lights(Math.round(n * 1.4)) : lanterns(n));
/** Santa's sleigh with its reindeer flies across the screen, leaving a trail of sparkles */
export function sleighRide() {
  const el = document.createElement('div'); el.className = 'xm-ride'; el.innerHTML = '<span>🦌🦌🛷</span>'; layer().appendChild(el);
  if (!reduced()) { let k = 0; const iv = setInterval(() => { const r = el.getBoundingClientRect(); if (r.width) add({ kind: 'spark', x: r.left + r.width * 0.85, y: r.top + r.height / 2, vx: (Math.random() - .5) * 1.5, vy: Math.random() * 1.5, grav: .03, w: 2 + Math.random() * 2, c: ['#FFD54A', '#fff', '#4FC3F7'][k % 3], life: 50 }); run(); if (++k > 70) clearInterval(iv); }, 45); }
  setTimeout(() => el.remove(), 3600);
}
