// Teacher console › Live lesson, and the projector view (teacher.html?present=<session id>).
// The console owns the lesson: it reads students' events (ec_live_feed), folds them into results with js/live.js and
// publishes the shared state (ec_live_set). The projector window and students' devices only render that state.
// A reload rebuilds everything from the session's events (resume).
import { rpc, errText, DEMO } from './api.js?v=873e22a5';
import { $, $$, esc, view, toast, busy } from './ui.js?v=873e22a5';
import * as LV from './live.js?v=873e22a5';
import { UNITS } from './units.js?v=873e22a5';
import { CONTENT } from './content.js?v=873e22a5';
import * as FX from './fx.js?v=873e22a5';
import * as SND from './sound.js?v=873e22a5';
import * as XMd from './xmedia.js?v=873e22a5';
import { mapHtml, badge } from './xmap.js?v=873e22a5';
import { INTRO, NARR, GRUMBLE } from './xmas-lines.js?v=873e22a5';

const T_TICK = 1500;
const PRESENT_S = 40;   // seen in the last 40 s = here
const fmtT = s => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;
const leftOf = a => (a && a.endsAt ? Math.max(0, Math.round((a.endsAt - Date.now()) / 1000)) : null);
const pctx = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const LETTERS = 'ABCDEF';
const MEDAL = ['🥇', '🥈', '🥉'];
const joinUrl = code => { const u = new URL('index.html', location.href); if (DEMO) u.searchParams.set('demo', '1'); u.hash = '#/live/' + code; return u.href; };

// QR code for the join link (qrcode-generator from a CDN; the code alone still works if it cannot load)
let qrLib = null;
function qrSvg(text, px = 200) {
  if (!window.qrcode) {
    if (!qrLib) qrLib = new Promise(res => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js'; s.onload = res; s.onerror = res; document.head.append(s); });
    return '';
  }
  try { const q = window.qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: Math.max(2, Math.floor(px / (q.getModuleCount() + 8))), margin: 4, scalable: true }); } catch { return ''; }
}

// ---------- what the projector (and the console's preview) shows ----------
export function publicView(st, now = Date.now()) {
  const a = st.act;
  if (!a) return `<div class="lv-join"><p class="eyebrow">Join the live lesson</p><div class="lv-code">${esc(st.code)}</div>
    <p>Open <b>EcoLogic Learn</b>, sign in, and tap <b>Join live lesson</b> (or enter the code).</p><div class="lv-qr" data-qr="${esc(joinUrl(st.code))}"></div>
    <p class="note">${st.here || 0} joined</p></div>`;
  const timer = a.endsAt ? `<div class="lv-timer" data-ends="${a.endsAt}"${a.kind === 'breakout' ? ' data-soft="1"' : ''}></div>` : '';
  const [aic, anm] = LV.actLabel(a);
  const head = `<div class="lv-top"><span class="chip">${aic} ${esc(anm)}</span><span class="lv-small">Code ${esc(st.code)}</span>${timer}</div>`;
  if (a.kind === 'quiz') {
    const it = LV.quizItem(a.qids[a.i]), order = LV.quizOrder(it.id, a.seed), r = a.res || {};
    if (a.phase === 'board') return a.i >= a.qids.length - 1
      ? `<div class="nm nm-show">${head}${FX.lanterns()}${FX.podiumHtml(a.board || [], { title: 'Quiz champions' })}</div>`
      : `<div class="nm">${head}<h2 class="nm-title">Leaderboard after question ${a.i + 1} of ${a.qids.length}</h2>${FX.boardHtml(a.board)}</div>`;
    const reveal = a.phase === 'reveal';
    return head + `<p class="lv-small">Question ${a.i + 1} of ${a.qids.length}${a.phase === 'open' ? ` · ${r.n || 0} answered` : ''}</p><h2 class="lv-q">${esc(it.stem)}</h2>
      <div class="lv-opts">${order.map((k, j) => { const o = it.options[k], c = reveal ? (r.counts || [])[k] || 0 : 0;
        return `<div class="lv-opt l${j} ${reveal ? (o.right ? 'right' : 'dim') : ''}"><b>${LETTERS[j]}</b><span>${esc(o.t)}</span>${reveal ? `<em>${c}</em><i style="width:${pctx(c, r.n)}%"></i>` : ''}</div>`; }).join('')}</div>
      ${reveal ? `<p class="lv-small">${pctx(r.right, r.n)}% right.${r.trapText ? ` Most chosen wrong answer: <b>${esc(r.trapText)}</b>` : ''}</p>` : ''}`;
  }
  if (a.kind === 'poll') {
    const r = a.res || {};
    return head + `<h2 class="lv-q">${esc(a.q)}</h2><div class="lv-opts">${a.options.map((o, k) => { const c = (r.counts || [])[k] || 0;
      return `<div class="lv-opt l${k}"><b>${LETTERS[k]}</b><span>${esc(o)}</span>${a.show ? `<em>${c}</em><i style="width:${pctx(c, r.n)}%"></i>` : ''}</div>`; }).join('')}</div>
      <p class="lv-small">${r.n || 0} voted${a.show ? '' : ' · results hidden'}</p>`;
  }
  if (a.kind === 'write') return head + `<h2 class="lv-q">${esc(a.prompt)}</h2><p class="lv-small">${(a.res || {}).n || 0} answers in</p>
    ${a.spot ? `<blockquote class="lv-spot">“${esc(a.spot)}”</blockquote>` : '<p class="note">Everyone writes an answer on their device.</p>'}`;
  if (a.kind === 'ask') return head + `${a.prompt ? `<h2 class="lv-q">${esc(a.prompt)}</h2>` : ''}
    ${a.thinkEnds && a.thinkEnds > now ? `<div class="lv-think">Everyone think…<div class="lv-timer big" data-ends="${a.thinkEnds}"></div></div>` : ''}
    ${a.pickName ? `<div class="lv-pick">🎯 ${esc(a.pickName)}</div>` : '<p class="note">Anyone could be picked. Think of your answer.</p>'}`;
  if (a.kind === 'chain') {
    const ch = LV.chainById(a.chainId), r = a.res || {};
    return head + `<h2 class="lv-q">${esc(ch.title)}</h2><p class="lv-small">${r.n || 0} sent · ${pctx(r.full, r.n)}% fully right</p>
      ${a.reveal ? `<ol class="lv-chain">${ch.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ol>${r.hardest ? `<p class="lv-small">Most often in the wrong place: <b>${esc(r.hardest.text)}</b></p>` : ''}`
      : '<p class="note">Put the links in order on your device.</p>'}`;
  }
  if (a.kind === 'peer') {
    const q = LV.peerQuestion(a.qid), r = a.res || {};
    const ph = { write: 'Write your answer', mark: 'Mark the answer you were given, using the mark scheme', back: 'Read the marks you got' }[a.phase];
    return head + `<h2 class="lv-q">${esc(q.q)} <span class="chip">${q.marks} marks</span></h2><p class="lv-step">${esc(ph)}</p>
      <p class="lv-small">${r.answers || 0} answers · ${r.marked || 0} marked</p>${a.phase === 'back' && q.chain ? `<ol class="lv-chain">${q.chain.map(l => `<li>${esc(l.replace(/[{}]/g, ''))}</li>`).join('')}</ol>` : ''}`;
  }
  if (a.kind === 'breakout') return breakoutBoard(a, head, now);
  return head;
}
// The breakout on the projector: a street (night market) or a snowy trail (Christmas) per team, each runner moving
// from place to place
function breakoutBoard(a, head, now) {
  const H = LV.huntOf(a), P = a.prog || {}, S = H.stations, n = S.length, MAXL = 12, out = Object.values(P).filter(p => p.done).length;
  const deco = FX.deco(H.theme), wrap = (cls, html) => `<div class="nm ${H.theme} ${cls}">${head}${deco}${html}</div>`, cash = H.final;
  if (a.phase === 'end') {
    return wrap('nm-show', FX.podiumHtml(LV.standings(a).slice(0, 10), { title: H.champions, unit: '🪙',
      note: `${out} of ${a.teams} ${a.solo ? 'students' : 'teams'} ${cash.verb}` }));
  }
  const lanes = a.solo ? LV.raceOrder(a) : Array.from({ length: a.teams }, (_, t) => t);
  if (a.phase === 'teams' && !a.solo) {
    const who = a.who || {}, none = (a.waiting || 0);
    return wrap('', `<h2 class="nm-title">${H.icon} ${esc(H.short)}</h2>
      <p class="nm-sub">${a.choose ? 'Sit with your group, then tap your group\'s team on your device.' : 'Find your team. The race starts soon!'}${a.choose && none ? ` · ${none} still to choose` : ''}</p>
      ${H.id !== 'ped' ? `<p class="nm-story">${esc(H.story)}</p>` : ''}
      <div class="nm-teams">${lanes.map(t => { const [ic, nm] = LV.teamName(a, t), m = who[t] || [];
        return `<div class="nm-tcard" data-fk="T${t}"><span class="nm-tic">${H.id === 'xmas' ? badge(a, t) : ic}</span><b>Team ${esc(nm)}</b><span class="nm-tmem">${m.map(esc).join(', ') || '…'}</span><em>${m.length}</em></div>`; }).join('')}</div>`);
  }
  const over = a.phase === 'run' && a.endsAt && now > a.endsAt;
  const booths = [...S, cash];
  const lane = t => {
    const p = P[t] || { stage: 0, score: 0 }, [ic, nm] = LV.laneLabel(a, t), at = p.done ? n : Math.min(p.stage || 0, n);
    return `<div class="nm-lane ${p.done ? 'out' : ''}" data-fk="L${t}"><span class="nm-team">${esc(nm)}</span>
      <div class="nm-road" style="--n:${n + 1}">${booths.map((s, i) => `<span class="nm-booth ${p.done || i < at ? 'done' : i === at ? 'here' : ''}" style="--c:${s.c};grid-column:${i + 1}">${i === n && p.done ? cash.open : s.icon}</span>`).join('')}
        <span class="nm-runner" data-fk="R${t}" style="grid-column:${at + 1}"><i>${esc(ic)}</i></span></div>
      <em class="nm-pts">${p.done ? `${MEDAL[p.rank - 1] || cash.open} ` : ''}<b>${p.score || 0}</b> 🪙</em></div>`;
  };
  if (H.theme === 'xm' && a.phase === 'run') return wrap('xm-run', `<div class="xm-headline"><h2 class="nm-title">${H.icon} ${esc(H.short)}${a.solo ? ' · solo' : ''}</h2>
    <p class="nm-sub">${over ? '⏰ Time is up! Keep going until your teacher stops the hunt.' : `${n} places, ${n} letters: unscramble the magic word to start Santa's sleigh!`}${out ? ` · 🛷 ${out} finished` : ''}</p></div>${mapHtml(a)}`);
  const goal = H.id === 'ped' ? 'Five stalls, five digits: open the cash box first!' : `${n} places, ${n} letters: unscramble the magic word to start Santa's sleigh!`;
  return wrap('', `<h2 class="nm-title">${H.icon} ${esc(H.short)}${a.solo ? ' · solo race' : ''}</h2>
    <p class="nm-sub">${a.phase === 'teams' ? (a.solo ? 'Everyone races alone. Get ready…' : 'Find your team. The race starts soon!') : over ? '⏰ Time is up! Keep going until your teacher stops the race.' : goal}${a.solo && a.phase !== 'teams' ? ` · ${out} of ${a.teams} finished` : ''}</p>
    <div class="nm-lane nm-head"><span></span><div class="nm-road" style="--n:${n + 1}">${booths.map(s => `<span style="--c:${s.c}">${s.icon}<small>${esc(s.stall)}</small></span>`).join('')}</div><span></span></div>
    <div class="nm-street ${a.solo ? 'solo' : ''}">${lanes.slice(0, a.solo ? MAXL : lanes.length).map(lane).join('')}</div>
    ${a.solo && lanes.length > MAXL ? `<p class="nm-sub">…and ${lanes.length - MAXL} more racing</p>` : ''}`);
}
// Replace an element's content only when it really changed, so screens do not flicker or jump every second
function put(el, html) { if (!el || el._h === html) return false; el.innerHTML = html; el._h = html; return true; }
function tickTimers(root) {
  $$('[data-ends]', root).forEach(el => {
    const s = Math.round((+el.dataset.ends - Date.now()) / 1000), soft = el.dataset.soft && s < 0;
    el.textContent = soft ? `⏰ +${fmtT(-s)}` : fmtT(Math.max(0, s)); el.classList.toggle('low', s <= (el.dataset.soft ? 60 : 5)); el.classList.toggle('over', !!soft);
  });
  $$('[data-qr]', root).forEach(el => { if (!el.innerHTML) el.innerHTML = qrSvg(el.dataset.qr); });
}

// ---------- the projector window ----------
// The projector plays the sounds and the big effects (students' devices play their own, quieter ones). Browsers only
// allow sound after a tap, so the teacher taps the sound button once.
export function livePresent(id, token) {
  document.body.classList.add('present');
  view(`<div class="lv-present" id="pv"><p class="note">Connecting…</p></div><div class="nm-sndbar"><span id="pmus" hidden><button class="nm-sndbtn" id="pmon">🎵</button><input type="range" id="pvol" min="0" max="1" step="0.05" aria-label="Music volume"></span><button class="nm-sndbtn" id="psnd">🔇 Tap for sound</button></div>`);
  let ver = -1, st = null, prev = null, armed = false, lastS = null, lastTaunt = 0;
  const told = {};
  const loud = () => armed && SND.soundOn();
  const sbtn = () => { $('#psnd').textContent = loud() ? '🔊 Sound on' : '🔇 Sound off'; $('#pmus').hidden = !XMd.hasMusic(); $('#pmon').textContent = XMd.musicOn() ? '🎵' : '🎵̸'; $('#pmon').classList.toggle('off', !XMd.musicOn()); };
  $('#psnd').onclick = () => { SND.setSound(armed ? !SND.soundOn() : true); armed = true; SND.play('coin'); if (!loud()) { XMd.stopSpeaking(); XMd.music(null); } sbtn(); };
  $('#pvol').value = XMd.musicVol(); $('#pvol').oninput = e => XMd.setMusic({ volume: +e.target.value });
  $('#pmon').onclick = () => { XMd.setMusic({ enabled: !XMd.musicOn() }); sbtn(); };
  sbtn();
  // The narrator (and Grumble) speak only once the teacher has tapped for sound; calls queue rather than cut each other off
  const said = [];
  const say = (line, force = false) => { if (!loud()) return; if (force) { said.length = 0; return XMd.speak(line); } said.push(line); if (said.length === 1) sayNext(); };
  const sayNext = () => { const l = said[0]; if (!l) return; XMd.speak([].concat(l)); const wait = setInterval(() => { if (!XMd.busy()) { clearInterval(wait); said.shift(); sayNext(); } }, 400); };
  const draw = () => {
    if (!st) return;
    const pv = $('#pv');
    if (FX.flip(pv, () => put(pv, publicView(st)))) tickTimers(pv);
    try { cues(prev, st); } catch { }
    prev = JSON.parse(JSON.stringify(st));
  };
  const poll = async () => {
    try {
      const s = ((await rpc('ec_live_mine', { p_token: token() })) || []).find(x => x.id === id);
      if (!s) { $('#pv').innerHTML = '<div class="lv-join"><h2>The live lesson has ended.</h2></div>'; return; }
      if (s.version !== ver) { ver = s.version; st = s.state; draw(); }
    } catch { }
  };
  // Sounds and effects for what changed since the last state
  function cues(p, s) {
    const a = s.act, b = p && p.act, same = b && a && b.id === a.id;
    if (!a) return;
    if (a.kind === 'breakout') {
      const xm = LV.huntOf(a).id === 'xmas';
      if (xm && a.story && (!same || a.story !== b.story) && Date.now() - a.story < 60000) cutscene();
      if (same && b.phase === 'teams' && a.phase === 'run') { FX.countdown(); if (xm) setTimeout(() => say(NARR.start, true), 2600); }
      if (a.phase === 'end' && !(same && b.phase === 'end')) { FX.podiumShow(); if (xm) say(NARR.podium, true); }
      if (same && a.phase === 'run') for (const [t, q] of Object.entries(a.prog || {})) {
        const o = (b.prog || {})[t]; if (!o) continue;
        const ln = document.querySelector(`[data-fk="L${t}"]`), rn = ln && ln.querySelector('.nm-runner'), [ic, nm] = LV.laneLabel(a, +t);
        if (q.done && !o.done) {
          FX.firework(rn || ln); FX.confetti({ n: 50, at: rn || ln }); if (ln) FX.float(`+${q.score - o.score} 🪙`, rn || ln);
          const H = LV.huntOf(a); FX.banner(`${esc(ic)} <b>${esc(nm)}</b> ${esc(H.final.verb)}! ${MEDAL[q.rank - 1] || H.final.open}`, { big: true, sound: H.id === 'ped' ? 'unlock' : 'bells', ms: 3200 });
          if (H.id === 'xmas') { FX.sleighRide(); if (!a.solo) say(NARR.done(+t)); if (q.rank === 1) say(GRUMBLE.done); }
        } else if (q.stage > o.stage) {
          SND.play(LV.huntOf(a).id === 'ped' ? 'coin' : 'jingle'); if (ln) FX.float(`+${q.score - o.score} 🪙`, rn || ln);
          if (!a.solo) { const stl = LV.huntOf(a).stations[q.stage - 1]; FX.banner(`${esc(ic)} <b>${esc(nm)}</b> solved the ${stl.icon} ${esc(stl.stall)}!`, { ms: 1800 }); }
          if (xm && !a.solo) { say(NARR.found(+t, q.stage)); if (Math.random() < 0.3 && Date.now() - lastTaunt > 25000) { lastTaunt = Date.now(); say(GRUMBLE.found[Math.floor(Math.random() * GRUMBLE.found.length)]); } }
        } else if (xm && Object.values(q.wrong || {}).reduce((x, y) => x + y, 0) > Object.values(o.wrong || {}).reduce((x, y) => x + y, 0) && Date.now() - lastTaunt > 30000 && Math.random() < 0.5) {
          lastTaunt = Date.now(); say(GRUMBLE.wrong[Math.floor(Math.random() * GRUMBLE.wrong.length)]);
        }
      }
    }
    if (a.kind === 'quiz') {
      if (same && b.phase !== 'reveal' && a.phase === 'reveal') SND.play('gong');
      if (a.phase === 'board' && !(same && b.phase === 'board')) { if (a.i >= a.qids.length - 1) FX.podiumShow(); else { SND.play('drum'); setTimeout(() => SND.play('coin'), 1500); } }
    }
  }
  // Countdown ticks, and the horn when the breakout's time is up (the race carries on until the teacher stops it)
  function clock() {
    tickTimers($('#pv'));
    const a = st && st.act;
    // music: the festive loop while teams form and race, the fast one in the last two minutes, the fanfare at the end
    const xm = a && a.kind === 'breakout' && LV.huntOf(a).id === 'xmas';
    XMd.music(!loud() || !xm || $('.xm-cut') ? null : a.phase === 'end' ? 'podium' : a.phase === 'run' && a.endsAt && a.endsAt - Date.now() < 120000 ? 'hurry' : 'play');
    if (!a || !a.endsAt) return;
    const live = a.kind === 'breakout' ? a.phase === 'run' : a.kind === 'quiz' && a.phase === 'open'; if (!live) return;
    const s = Math.ceil((a.endsAt - Date.now()) / 1000);
    if (s !== lastS) { lastS = s; if (s > 0 && s <= (a.kind === 'quiz' ? 5 : 10)) SND.play('tick'); }
    if (a.kind === 'breakout' && s <= 0 && !told[a.id + a.endsAt]) {
      told[a.id + a.endsAt] = 1; SND.play('horn');
      FX.banner('⏰ Time is up! Keep going: your teacher will stop the race.', { big: true, ms: 4000 });
      if (LV.huntOf(a).id === 'xmas') say(NARR.timeup);
    }
  }
  // The story: four pictures with the narrator, slowly zooming (a tap or 12 s moves on); emoji scenes if no pictures
  function cutscene() {
    if ($('.xm-cut')) return;
    const EMO = ['🎄🦌🛷', '👀 👺', '🔑💨 🔤', '🧠 🔤 🛷'];
    const box = document.createElement('div'); box.className = 'xm-cut'; document.body.appendChild(box);
    let i = -1, t = 0;
    const close = () => { clearTimeout(t); XMd.stopSpeaking(); box.classList.add('out'); setTimeout(() => box.remove(), 600); };
    const go = () => {
      clearTimeout(t); i++;
      if (i >= INTRO.length) return close();
      const x = INTRO[i], pic = XMd.img(x.img);
      box.innerHTML = `${pic ? `<div class="xm-cutpic" style="background-image:url('${pic}')"></div>` : `<div class="xm-cutemo">${EMO[i]}</div>`}<p class="xm-cutcap">${esc(x.text)}</p><button class="xm-cutskip" id="xmskip">Skip ⏭</button>`;
      box.querySelector('#xmskip').onclick = e => { e.stopPropagation(); close(); };
      if (loud()) XMd.speak(x.text);
      const wait = () => { t = setTimeout(() => (XMd.busy() ? wait() : go()), 1200); };
      t = setTimeout(wait, 4000);
    };
    box.onclick = go; go();
  }
  poll(); setInterval(poll, 1000); setInterval(clock, 250);
}

// ---------- the console ----------
export function liveConsole({ cls, token, onBack }) {
  let S = null, st = null, events = [], after = 0, members = [], loop = null, pubTimer = null, lastPub = '', lastPubOk = 0;
  const notes = {};              // cold-call notes, this device only
  const T = token;
  const whoOf = n => Object.fromEntries(Array.from({ length: n }, (_, t) => [t, Object.entries(st.teams).filter(([, x]) => x === t).map(([u]) => nameOf(u).split(' ')[0])]));
  const here = () => members.filter(m => Date.now() - Date.parse(m.last_seen) < PRESENT_S * 1000);
  const nameOf = uid => (members.find(m => m.user_id === uid) || {}).name || 'A student';

  async function resumeOrStart() {
    const open = ((await rpc('ec_live_mine', { p_token: T() })) || []).find(x => x.class_code === cls.code);
    if (open) { S = { id: open.id, code: open.code }; st = open.state; }
    else {
      st = { v: 1, title: `${cls.name || cls.code} live lesson`, code: '', act: null, teams: {}, log: [] };
      const r = await rpc('ec_live_start', { p_token: T(), p_code: cls.code, p_title: st.title, p_state: st });
      S = { id: r.id, code: r.code }; st.code = r.code;
    }
    await pull(true); publish(true);
  }
  async function pull(all) {
    const f = await rpc('ec_live_feed', { p_token: T(), p_id: S.id, p_after: all ? 0 : after });
    members = f.members || [];
    if (all) events = [];
    for (const e of f.events || []) { events.push(e); after = Math.max(after, e.id); }
    fold();
  }
  // Recompute the current activity's results from its events (everything after the event id it started at)
  function fold() {
    st.here = here().length;
    const a = st.act; if (!a) return;
    const ev = events.filter(e => e.id > (a.from || 0) && (!a.cutoff || e.id <= a.cutoff));
    if (a.kind === 'quiz') {
      const r = LV.foldQuiz(a.qids[a.i], a.secs, ev);
      a.res = { n: r.n, right: r.right, counts: a.phase === 'reveal' ? r.counts : undefined, trapText: a.phase === 'reveal' ? r.trapText : undefined };
      if (a.phase === 'open' && ((a.endsAt && Date.now() > a.endsAt) || (r.n && r.n >= here().length))) setPhase('reveal');
    } else if (a.kind === 'poll') { const r = LV.foldPoll(a.id, a.options.length, ev); a.res = { n: r.n, counts: r.counts }; }
    else if (a.kind === 'write') { a.res = { n: LV.foldWrite(a.id, ev).n }; }
    else if (a.kind === 'chain') { const r = LV.foldChain(LV.chainById(a.chainId), ev); a.res = { n: r.n, full: r.full, avg: r.avg, hardest: r.hardest }; }
    else if (a.kind === 'peer') {
      const r = LV.foldPeer(LV.peerQuestion(a.qid), ev); a.res = { answers: Object.keys(r.ans).length, marked: Object.keys(r.marks).length };
      if (a.phase === 'back') a.back = Object.fromEntries(Object.entries(r.marks).map(([au, m]) => [au, { marks: m.marks, ticks: m.ticks, comment: m.comment }]));
    } else if (a.kind === 'breakout') {
      // "Students choose": while teams form, each student's card tap (with the teacher's moves on top) sets the teams
      if (a.choose && a.phase === 'teams') { st.teams = LV.chosenTeams(ev, a.teams, a.moved); a.who = whoOf(a.teams); a.waiting = here().filter(m => !(m.user_id in st.teams)).length; }
      const prog = LV.foldBreakout(a, ev, (uid, id) => LV.teamAt(a, st.teams, uid, id));
      a.prog = Object.fromEntries(Object.entries(prog).map(([t, p]) => [t, { stage: p.stage, digits: p.digits, score: p.score, hints: p.hints, done: !!p.done, rank: p.rank || null, wrong: p.wrong }]));
      const allOut = Object.values(prog).every(p => p.done);
      // The timer does not end the race: when time is up, teams keep going until the teacher stops it (or all escape)
      if (a.phase === 'run' && allOut) { a.phase = 'end'; a.endsAt = null; a.cutoff = after; }
    }
  }
  function publish(now) {
    clearTimeout(pubTimer);
    const go = async () => {
      st.pubAt = Date.now();
      const body = JSON.stringify({ ...st, pubAt: 0 });
      if (body === lastPub && Date.now() - lastPubOk < 8000) return; lastPub = body;   // unchanged: re-sent every 8 s anyway, in case a write was lost
      try { await rpc('ec_live_set', { p_token: T(), p_id: S.id, p_state: st }); lastPubOk = Date.now(); } catch (e) { toast(errText(e)); }
    };
    if (now) go(); else pubTimer = setTimeout(go, 250);
  }
  const tick = async () => { try { await pull(false); } catch { return; } publish(); refresh(); };
  // Each tick: people, preview, results and (during an activity) its controls; the launcher and its form are left alone
  function refresh() {
    if (!$('#lvprev')) return;
    const live = here();
    put($('#ppl'), people(live)); put($('#nhere'), String(live.length));
    if (put($('#lvprev'), publicView(st))) tickTimers($('#lvprev'));
    if (st.act) { const typing = document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName); if (!typing && put($('#ctl'), controls(st.act))) bind(); }
    results();
  }
  const people = live => members.map(m => `<span class="chip ${live.includes(m) ? 'mint' : ''}" title="${live.includes(m) ? 'here' : 'not seen for a while'}">${esc(m.name)}</span>`).join('') || '<span class="note">Nobody yet. Students tap Join live lesson on their home page, or enter the code.</span>';

  // ---------- starting and steering activities ----------
  const newAct = (kind, extra) => { st.act = { kind, id: kind + '-' + Date.now().toString(36), from: after, seed: Math.floor(Math.random() * 1e9), ...extra }; fold(); publish(true); draw(); };
  function setPhase(p) {
    const a = st.act;
    if (a.kind === 'quiz') {
      a.phase = p;
      if (p === 'open') { a.endsAt = Date.now() + a.secs * 1000; a.cutoff = null; a.from = after; }
      if (p === 'reveal') { a.endsAt = null; a.cutoff = after; (a.windows || (a.windows = []))[a.i] = [a.from, after]; }
      if (p === 'board') {
        const was = (a.board || []).map(r => r.name), last = a.i >= a.qids.length - 1;
        a.board = LV.quizTotals(quizResults(a)).slice(0, last ? 10 : 5).map((x, k) => { const name = nameOf(x.uid), j = was.indexOf(name); return { name, pts: x.pts, move: j < 0 ? 0 : j - k }; });
      }
    }
    fold(); publish(true); draw();
  }
  // Every revealed question's results, rebuilt from its window of events (so a reloaded console keeps the leaderboard)
  const quizResults = a => (a.windows || []).map((w, j) => w && LV.foldQuiz(a.qids[j], a.secs, events.filter(e => e.id > w[0] && e.id <= w[1]))).filter(Boolean);
  function endAct() {
    const a = st.act; if (!a) return;
    st.log = [...(st.log || []).slice(-19), { kind: a.kind, at: Date.now(), n: (a.res && (a.res.n ?? a.res.answers)) || 0 }];
    st.act = null; st.teams = {}; publish(true); draw();
  }

  // ---------- drawing the console ----------
  function draw() {
    if (!S) return;
    const a = st.act, live = here(), y = $('#lvprev') ? window.scrollY : 0;   // keep the teacher's place on the page
    setTimeout(() => y && window.scrollTo(0, y), 0);
    view(`<div class="narrow" style="max-width:1150px"><nav class="crumbs"><a href="#" id="back">← Class dashboard</a></nav>
      <div class="hero"><p class="eyebrow">Live lesson · ${esc(cls.name || cls.code)}</p><h1>Code <span class="lv-codeinline">${esc(S.code)}</span></h1>
      <div class="row" style="gap:8px;flex-wrap:wrap"><button id="proj">📽️ Open projector view</button><button class="alt" id="sfx" aria-pressed="${st.sfx !== false}">${st.sfx !== false ? '🔊 Sounds on students\' devices: on' : '🔇 Sounds on students\' devices: off'}</button><button class="alt" id="endl">End lesson</button></div></div>
      <div class="lv-cols"><div>
        <div class="tcard"><h3>Here now (<span id="nhere">${live.length}</span>)</h3><div class="lv-people" id="ppl">${people(live)}</div></div>
        <div class="tcard" id="ctl">${a ? controls(a) : launcher()}</div>
        <div class="tcard" id="res"></div>
      </div><div><div class="tcard"><p class="eyebrow">What the class sees</p><div class="lv-preview" id="lvprev">${publicView(st)}</div></div></div></div></div>`);
    tickTimers($('#lvprev'));
    $('#back').onclick = e => { e.preventDefault(); stop(); onBack(); };
    $('#sfx').onclick = () => { st.sfx = st.sfx === false; publish(true); draw(); };
    $('#proj').onclick = () => { const u = new URL(location.href); u.hash = ''; u.searchParams.set('present', S.id); window.open(u.href, 'ecl-projector'); };
    confirm2($('#endl'), 'Tap again to end for everyone', async () => { try { await rpc('ec_live_end', { p_token: T(), p_id: S.id }); } catch { } stop(); onBack(); });
    bind(); results();
  }
  function launcher() {
    return `<h3>Start an activity</h3><div class="lv-kinds">${Object.entries(LV.KINDS).map(([k, x]) => `<button class="lv-kind" data-k="${k}"><b>${x.icon} ${esc(x.name)}</b><span>${esc(x.note)}</span></button>`).join('')}</div>
      <p class="note">Market Town (the trading game) runs in its own page: <a href="../index.html" target="_blank" rel="noopener">open Market Town</a>.</p><div id="cfg"></div>`;
  }
  const units = (key) => UNITS.filter(u => CONTENT[u.id] && (CONTENT[u.id][key] || []).length);
  function config(k) {
    const hunt = LV.KINDS[k].hunt || 'ped'; if (LV.KINDS[k].as) k = LV.KINDS[k].as;
    const kk = hunt === 'ped' ? k : 'xmas';
    const box = $('#cfg'), unitSel = key => `<label>Unit<br><select id="cu">${units(key).map(u => `<option value="${u.id}" ${u.id === '2.6' ? 'selected' : ''}>${u.id} ${esc(u.title || '')}</option>`).join('')}</select></label>`;
    const form = {
      quiz: `${unitSel('MCQ')}<label>Questions<br><select id="cn"><option>5</option><option selected>8</option><option>10</option></select></label><label>Seconds each<br><select id="cs"><option>15</option><option selected>20</option><option>30</option></select></label>`,
      poll: `<label>Question<br><select id="pp">${LV.POLL_PRESETS.map((p, i) => `<option value="${i}">${esc(p.q)}</option>`).join('')}<option value="c">My own question…</option></select></label>
        <div id="pcust" hidden><label>Question<br><input id="pq" maxlength="140"></label><label>Options (one per line)<br><textarea id="po" rows="3"></textarea></label></div>`,
      write: `<label>Prompt<br><input id="wp" maxlength="160" value="Explain why demand for petrol is price inelastic."></label>`,
      ask: `<label>Question to ask (optional, shown on the projector)<br><input id="ap" maxlength="160" placeholder="e.g. Why is demand for one brand of bubble tea elastic?"></label>`,
      chain: `<label>Chain<br><select id="cc">${LV.CHAINS.map(c => `<option value="${esc(c.id)}">${esc(c.unit)} · ${esc(c.title.slice(0, 70))}</option>`).join('')}</select></label>`,
      peer: `<label>Paper 2 question<br><select id="pq2">${units('P2').flatMap(u => CONTENT[u.id].P2.map(q => `<option value="${q.id}" ${q.id === 'p26-analyse' ? 'selected' : ''}>${u.id} · ${q.marks} marks · ${esc(q.q.slice(0, 60))}</option>`)).join('')}</select></label>`,
      breakout: `<label>Teams made by<br><select id="bmode"><option value="choose">Students choose (e.g. one team per desk group)</option><option value="auto">The app (mixed English levels)</option></select></label>
        <label>Teams<br><select id="bt"><option value="s">Solo: everyone races alone</option>${[2, 3, 4, 5, 6].map(n => `<option value="${n}" ${n === Math.min(6, Math.max(2, Math.ceil(here().length / 4))) ? 'selected' : ''}>${n} teams</option>`).join('')}</select></label>
        <label>Minutes<br><select id="bm"><option>15</option><option ${hunt === 'ped' ? 'selected' : ''}>20</option><option>25</option><option ${hunt === 'ped' ? '' : 'selected'}>30</option><option>40</option></select></label><p class="note">Each student uses their own device; any team member can answer for the team. You can move students between teams by dragging their names.</p>`
    }[k];
    box.innerHTML = `<div class="lv-form"><h3>${LV.KINDS[kk].icon} ${esc(LV.KINDS[kk].name)}</h3>${hunt === 'xmas' ? `<p class="note">${esc(LV.HUNTS.xmas.story)} Eight games: ${LV.HUNTS.xmas.stations.map(s => `${s.icon} ${s.game}`).join(', ')}.</p>` : ''}${form}<button id="go">Start</button></div>`;
    if (k === 'breakout') { const sync = () => { $('#bmode').closest('label').hidden = $('#bt').value === 's'; }; $('#bt').onchange = sync; sync(); }
    if (k === 'poll') $('#pp').onchange = e => { $('#pcust').hidden = e.target.value !== 'c'; };
    $('#go').onclick = () => {
      if (k === 'quiz') { const seed = Date.now(); newAct('quiz', { unit: $('#cu').value, qids: LV.quizPick($('#cu').value, +$('#cn').value, seed), secs: +$('#cs').value, i: 0, phase: 'ready', windows: [] }); }
      if (k === 'poll') { const v = $('#pp').value, p = v === 'c' ? { q: $('#pq').value.trim(), options: $('#po').value.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 6) } : LV.POLL_PRESETS[+v];
        if (!p.q || p.options.length < 2) return toast('Write a question and at least two options.'); newAct('poll', { q: p.q, options: p.options, show: false }); }
      if (k === 'write') { const p = $('#wp').value.trim(); if (!p) return toast('Write a prompt.'); newAct('write', { prompt: p, spot: null }); }
      if (k === 'ask') newAct('ask', { prompt: $('#ap').value.trim(), pick: null, pickName: null, history: [], back: [] });
      if (k === 'chain') newAct('chain', { chainId: $('#cc').value, reveal: false });
      if (k === 'peer') newAct('peer', { qid: $('#pq2').value, phase: 'write' });
      if (k === 'breakout') {
        const solo = $('#bt').value === 's', choose = !solo && $('#bmode').value === 'choose', n = solo ? here().length : +$('#bt').value, seed = Math.floor(Math.random() * 1e9);
        if (!here().length || (!choose && here().length < n)) return toast(solo ? 'Nobody is here yet.' : `${n} teams need at least ${n} students here.`);
        st.teams = solo ? LV.soloTeams(here(), seed) : choose ? {} : LV.makeTeams(here(), n, seed);
        newAct('breakout', { hunt, seed, teams: n, solo, choose, moved: {}, minutes: +$('#bm').value, phase: 'teams', who: whoOf(n) });
      }
    };
  }
  function controls(a) {
    const end = '<button class="alt" data-c="end">End activity</button>';
    if (a.kind === 'quiz') {
      const last = a.i >= a.qids.length - 1;
      const b = { ready: '<button data-c="open">Open question</button>', open: '<button data-c="reveal">Reveal answer now</button>',
        reveal: '<button data-c="board">Show leaderboard</button>' + (last ? '' : '<button class="alt" data-c="next">Next question</button>'),
        board: last ? '' : '<button data-c="next">Next question</button>' }[a.phase];
      return `<h3>⚡ Live quiz · ${a.unit} · question ${a.i + 1} of ${a.qids.length}</h3><div class="row" style="gap:8px;flex-wrap:wrap">${b}${end}</div>`;
    }
    if (a.kind === 'poll') return `<h3>📊 Poll</h3><div class="row" style="gap:8px">${a.show ? '<button data-c="hide">Hide results</button>' : '<button data-c="show">Show results</button>'}${end}</div>`;
    if (a.kind === 'write') return `<h3>✍️ Everyone writes</h3><div class="row" style="gap:8px">${a.spot ? '<button data-c="unspot">Clear spotlight</button>' : ''}${end}</div><p class="note">Tap an answer below to spotlight it on the projector (without the name).</p>`;
    if (a.kind === 'ask') return `<h3>🎯 Cold call</h3><div class="row" style="gap:8px;flex-wrap:wrap"><button data-c="pick">Pick a student</button>
      <button class="alt" data-c="w3">Think 3 s</button><button class="alt" data-c="w5">Think 5 s</button><button class="alt" data-c="w10">Think 10 s</button>${end}</div>
      ${a.pick ? `<p>Picked: <b>${esc(a.pickName)}</b></p><div class="row" style="gap:8px;flex-wrap:wrap"><button class="alt" data-c="well">✔ Good answer</button><button class="alt" data-c="back">↩ Come back to them</button><button class="alt" data-c="help">Needs support</button></div>` : ''}
      <p class="note">Fair picking: everyone here is picked once before anyone twice. “Come back to them” picks them again after the next student (no opting out).</p>`;
    if (a.kind === 'chain') return `<h3>🔗 Chain building</h3><div class="row" style="gap:8px">${a.reveal ? '' : '<button data-c="revealc">Reveal the chain</button>'}${end}</div>`;
    if (a.kind === 'peer') return `<h3>🤝 Peer marking</h3><div class="row" style="gap:8px;flex-wrap:wrap">${a.phase === 'write' ? '<button data-c="swap">Swap answers for marking</button>' : a.phase === 'mark' ? '<button data-c="return">Return the marks</button>' : ''}${end}</div>
      <p class="note">Nobody marks their own answer. Names are hidden from the marker.</p>`;
    if (a.kind === 'breakout') { const late = here().filter(m => !(m.user_id in st.teams)).length;
      return `<h3>${LV.huntOf(a).icon} ${LV.huntOf(a).id === 'ped' ? 'Breakout' : esc(LV.huntOf(a).short)} · ${a.solo ? `solo race, ${a.teams} students` : `${a.teams} teams`}</h3><div class="row" style="gap:8px;flex-wrap:wrap">${a.phase === 'teams' && a.hunt === 'xmas' ? '<button class="alt" data-c="bstory">▶ Play the story on the projector</button>' : ''}${a.phase === 'teams' ? `<button data-c="bgo">Start the race</button>${a.solo || a.choose ? '' : '<button class="alt" data-c="bshuffle">New teams</button>'}` : ''}
      ${late && a.phase !== 'end' ? `<button class="alt" data-c="badd">Add ${late} new arrival${late > 1 ? 's' : ''}</button>` : ''}
      ${a.phase === 'run' ? '<button class="alt" data-c="bplus">+2 minutes</button><button data-c="bstop">Stop and show the podium</button>' : ''}${end}</div>
      ${a.phase === 'run' && a.endsAt && Date.now() > a.endsAt ? '<p class="note">⏰ Time is up. Teams can keep going: press <b>Stop and show the podium</b> when you are ready.</p>' : ''}
      ${a.phase !== 'teams' ? '' : '<p class="note">The timer does not stop the race: when time is up, teams keep going until you stop it.</p>'}`; }
    return end;
  }
  // The results card is built off-screen and swapped in only when it changed (buttons keep working, nothing jumps)
  function results() {
    const box = $('#res'); if (!box) return;
    if (dragging) return;    // never swap the board out from under a drag
    const tmp = document.createElement('div'); renderResults(tmp); bindBoard(tmp);
    if (box._h !== tmp.innerHTML) { box._h = tmp.innerHTML; box.replaceChildren(...tmp.childNodes); }
  }
  function renderResults(box) {
    const a = st.act;
    if (!a) { box.innerHTML = (st.log || []).length ? `<h3>Earlier in this lesson</h3><ul>${st.log.slice().reverse().map(l => `<li>${(LV.KINDS[l.kind] || LV.KINDS.breakout).icon} ${esc((LV.KINDS[l.kind] || LV.KINDS.breakout).name)}: ${l.n} responses</li>`).join('')}</ul>` : ''; return; }
    const ev = events.filter(e => e.id > (a.from || 0) && (!a.cutoff || e.id <= a.cutoff));
    if (a.kind === 'quiz') { const r = LV.foldQuiz(a.qids[a.i], a.secs, ev); const missing = here().filter(m => !(r && r.by[m.user_id]));
      box.innerHTML = `<h3>Answers</h3><p>${r ? r.n : 0} of ${here().length} answered · ${r ? pctx(r.right, r.n) : 0}% right</p>${missing.length && a.phase === 'open' ? `<p class="note">Still to answer: ${missing.map(m => esc(m.name)).join(', ')}</p>` : ''}`; }
    else if (a.kind === 'write') { const r = LV.foldWrite(a.id, ev);
      box.innerHTML = `<h3>Answers (${r.n})</h3><div class="lv-wall">${Object.entries(r.by).map(([u, x]) => `<button class="lv-card" data-spot="${esc(x.text)}"><span>${esc(x.text)}</span><em>${esc(nameOf(u))}</em></button>`).join('')}</div>`;
      $$('[data-spot]', box).forEach(b => (b.onclick = () => { st.act.spot = b.dataset.spot; publish(true); draw(); })); }
    else if (a.kind === 'ask') box.innerHTML = Object.keys(notes).length ? `<h3>Notes (this device only)</h3><ul>${Object.entries(notes).map(([u, n]) => `<li>${esc(nameOf(u))}: ${esc(n)}</li>`).join('')}</ul>` : '';
    else if (a.kind === 'peer') { const q = LV.peerQuestion(a.qid), r = LV.foldPeer(q, ev);
      box.innerHTML = `<h3>Answers and marks</h3><div class="scroll"><table class="grid"><tr><th>Student</th><th class="num">Peer mark</th><th class="num">Keyword check</th><th>Answer</th></tr>
        ${Object.entries(r.ans).map(([u, x]) => { const m = r.marks[u]; const off = m && Math.abs(m.marks - x.auto) >= 2;
          return `<tr><td>${esc(nameOf(u))}</td><td class="num">${m ? `${m.marks}/${q.marks}` : '–'}</td><td class="num">${x.auto}/${q.marks}${off ? ' <span class="chip gold">check</span>' : ''}</td><td>${esc(x.text.slice(0, 160))}</td></tr>`; }).join('')}</table></div>`; }
    else if (a.kind === 'breakout') {
      box.innerHTML = (a.solo ? '' : teamBoard(a)) + `<h3>${a.solo ? 'Students' : 'Progress'}</h3><div class="scroll"><table class="grid"><tr><th>${a.solo ? 'Student' : 'Team'}</th>${a.solo ? '' : '<th>Members</th>'}<th>Stall</th><th class="num">Wrong tries</th><th class="num">Hints</th><th class="num">Points</th></tr>
        ${(a.solo ? LV.raceOrder(a) : Array.from({ length: a.teams }, (_, t) => t)).map(t => { const p = (a.prog || {})[t] || {}; const mem = Object.entries(st.teams).filter(([, x]) => x === t).map(([u]) => nameOf(u));
          return `<tr><td>${a.solo ? esc(mem[0] || '') : LV.teamName(a, t).join(' ')}</td>${a.solo ? '' : `<td>${mem.map(esc).join(', ')}</td>`}<td>${p.done ? `finished (${p.rank})` : p.stage >= LV.huntOf(a).stations.length ? esc(LV.huntOf(a).final.stall) : esc((LV.huntOf(a).stations[p.stage || 0] || {}).stall || '')}</td>
            <td class="num">${Object.values(p.wrong || {}).reduce((x, y) => x + y, 0)}</td><td class="num">${(p.hints || []).length}</td><td class="num">${p.score || 0}</td></tr>`; }).join('')}</table></div>`;
    } else box.innerHTML = '';
  }
  // ---------- moving students between teams: drag a name, or tap a name and then a team ----------
  let selU = null, dragging = false;
  function teamBoard(a) {
    const live = here(), names = u => nameOf(u), byTeam = t => Object.keys(st.teams).filter(u => st.teams[u] === t).sort((x, y) => names(x).localeCompare(names(y)));
    const none = a.phase === 'teams' ? live.map(m => m.user_id).filter(u => !(u in st.teams)) : [];
    const chip = u => `<button class="tb-chip ${selU === u ? 'sel' : ''} ${live.some(m => m.user_id === u) ? '' : 'away'}" draggable="true" data-u="${esc(u)}" title="Drag to another team">${esc(names(u))}${a.moved && u in a.moved ? ' 📌' : ''}</button>`;
    const col = (t, title, list) => `<div class="tb-col" data-team="${t}"><div class="tb-head">${title}<em>${list.length}</em></div>${list.map(chip).join('') || '<span class="note">Drop names here</span>'}</div>`;
    return `<h3>Teams</h3><p class="note">${a.choose && a.phase === 'teams' ? 'Students tap their team on their device. ' : ''}Drag a name to another team, or tap a name and then a team. 📌 = moved by you${a.phase === 'run' ? ' (answers they already gave stay with their old team)' : ''}.</p>
      <div class="tb-cols">${Array.from({ length: a.teams }, (_, t) => col(t, LV.teamName(a, t).join(' '), byTeam(t))).join('')}${a.phase === 'teams' && (a.choose || none.length) ? col(-1, 'Not in a team yet', none) : ''}</div>`;
  }
  function moveTo(u, t) {
    const a = st.act; if (!a || a.kind !== 'breakout' || a.phase === 'end' || !u || st.teams[u] === t || (t < 0 && a.phase !== 'teams')) return;
    if (a.phase === 'teams') { a.moved = { ...(a.moved || {}), [u]: t }; if (!a.choose) { if (t < 0) delete st.teams[u]; else st.teams[u] = t; } }
    else { if (!(u in (a.base || {}))) (a.base ||= {})[u] = st.teams[u]; a.moves = [...(a.moves || []), { u, t, at: after }]; st.teams[u] = t; }
    selU = null; fold(); a.who = whoOf(a.teams); publish(true); results();
  }
  function bindBoard(box) {
    $$('.tb-chip', box).forEach(c => {
      c.onclick = e => { e.stopPropagation(); selU = selU === c.dataset.u ? null : c.dataset.u; results(); };
      c.ondragstart = e => { dragging = true; e.dataTransfer.setData('text/plain', c.dataset.u); e.dataTransfer.effectAllowed = 'move'; };
      c.ondragend = () => { dragging = false; };
    });
    $$('.tb-col', box).forEach(col => {
      col.ondragover = e => { e.preventDefault(); col.classList.add('over'); };
      col.ondragleave = () => col.classList.remove('over');
      col.ondrop = e => { e.preventDefault(); dragging = false; moveTo(e.dataTransfer.getData('text/plain'), +col.dataset.team); };
      col.onclick = () => { if (selU) moveTo(selU, +col.dataset.team); };
    });
  }
  function bind() {
    $$('.lv-kind').forEach(b => (b.onclick = () => { $$('.lv-kind').forEach(x => x.classList.toggle('sel', x === b)); config(b.dataset.k); }));
    $$('[data-c]').forEach(b => (b.onclick = () => {
      const c = b.dataset.c, a = st.act;
      if (c === 'end') return endAct();
      if (c === 'open' || c === 'reveal' || c === 'board') return setPhase(c);
      if (c === 'next') { a.i++; a.res = null; a.phase = 'ready'; a.from = after; a.cutoff = null; return setPhase('ready'); }
      if (c === 'show' || c === 'hide') { a.show = c === 'show'; publish(true); return draw(); }
      if (c === 'unspot') { a.spot = null; publish(true); return draw(); }
      if (c === 'pick') { const u = LV.nextPick(here().map(m => m.user_id), a.history, a.back); if (!u) return toast('Nobody is here yet.');
        a.back = a.back.filter(x => x !== u); a.history = a.history.length >= here().length ? [u] : [...a.history, u]; a.pick = u; a.pickName = nameOf(u); publish(true); return draw(); }
      if (/^w\d+$/.test(c)) { a.thinkEnds = Date.now() + +c.slice(1) * 1000; publish(true); return draw(); }
      if (c === 'well' || c === 'help') { notes[a.pick] = c === 'well' ? 'good answer' : 'needs support'; return draw(); }
      if (c === 'back') { if (!a.back.includes(a.pick)) a.back.push(a.pick); toast(`${a.pickName} will be asked again after the next student.`); return draw(); }
      if (c === 'revealc') { a.reveal = true; fold(); publish(true); return draw(); }
      if (c === 'swap') { const q = LV.peerQuestion(a.qid), r = LV.foldPeer(q, events.filter(e => e.id > a.from)); const authors = Object.keys(r.ans);
        if (authors.length < 2) return toast('At least two answers are needed to swap.');
        const map = LV.assignPeers(authors, a.seed); a.assign = Object.fromEntries(Object.entries(map).map(([m, au]) => [m, { author: au, text: r.ans[au].text }])); a.phase = 'mark'; publish(true); return draw(); }
      if (c === 'return') { a.phase = 'back'; fold(); publish(true); return draw(); }
      if (c === 'bshuffle') { a.moved = {}; a.seed = Math.floor(Math.random() * 1e9); st.teams = LV.makeTeams(here(), a.teams, a.seed); a.who = whoOf(a.teams); publish(true); return draw(); }
      if (c === 'bgo') {
        if (a.choose) { st.teams = LV.addArrivals(st.teams, a.teams, here().map(m => m.user_id), false).teams; a.who = whoOf(a.teams); a.waiting = 0; }
        a.base = { ...st.teams }; a.moves = []; a.phase = 'run'; a.from = after; a.endsAt = Date.now() + a.minutes * 60000; fold(); publish(true); return draw(); }
      if (c === 'badd') { const r = LV.addArrivals(st.teams, a.teams, here().map(m => m.user_id), a.solo); st.teams = r.teams; a.teams = r.n; a.who = whoOf(a.teams); fold(); publish(true); return draw(); }
      if (c === 'bstory') { a.story = Date.now(); publish(true); return draw(); }
      if (c === 'bplus') { a.endsAt = Math.max(a.endsAt || 0, Date.now()) + 120000; publish(true); return draw(); }
      if (c === 'bstop') { a.phase = 'end'; a.endsAt = null; a.cutoff = after; fold(); publish(true); return draw(); }
    }));
  }
  function confirm2(btn, label, fn) { let armed = false; btn.onclick = () => { if (armed) return fn(); armed = true; const t = btn.textContent; btn.textContent = label; setTimeout(() => { armed = false; btn.textContent = t; }, 3000); }; }
  function stop() { clearInterval(loop); loop = null; }

  if (DEMO) window.__console = { st: () => st, publish };   // lets the automated tests move the clock (demo mode only)
  view('<div class="narrow"><p class="note">Starting the live lesson…</p></div>');
  resumeOrStart().then(() => { draw(); loop = setInterval(tick, T_TICK); setInterval(() => tickTimers($('#lvprev') || document.body), 500); })
    .catch(e => view(`<div class="narrow"><p>${esc(errText(e))}</p><button id="b2">Back</button></div>`) && ($('#b2').onclick = onBack));
  return { stop };
}
