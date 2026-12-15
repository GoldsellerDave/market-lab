// Student › Live lesson (#/live or #/live/<code>): join the class's live lesson and take part on this device.
// The teacher's console publishes the state; this page polls it (ec_live_get), shows the current activity and sends
// answers as events (ec_live_submit). Answers with a right answer are also logged to the step log (mode live).
import { rpc, errText, token, DEMO } from './api.js?v=6786a9be';
import { $, $$, esc, view, toast } from './ui.js?v=6786a9be';
import * as LV from './live.js?v=6786a9be';
import * as L from './log.js?v=6786a9be';
import { kcFor } from './kcmap.js?v=6786a9be';
import { markShort } from './engine.js?v=6786a9be';
import * as FX from './fx.js?v=6786a9be';
import { renderGame, stopGames } from './xgames.js?v=6786a9be';
import * as XMd from './xmedia.js?v=6786a9be';
import { readLines } from './xmas-lines.js?v=6786a9be';
import { badge } from './xmap.js?v=6786a9be';
import { play } from './sound.js?v=6786a9be';

const LETTERS = 'ABCDEF';
const MEDAL = ['🥇', '🥈', '🥉'];
const fmtT = s => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

export function liveStudent({ code, band, onLeave }) {
  let sid = null, ver = -1, st = null, me = null, recvAt = 0, timer = null, ended = false;
  const local = {};                      // what this device did in each activity (by activity id)
  const loc = () => (st && st.act ? local[st.act.id] || (local[st.act.id] = { t0: Date.now() }) : {});
  // Seconds left on a teacher-set end time, corrected for the gap between the teacher's clock and this device
  const rem = ends => (ends ? Math.round(((ends - (st.pubAt || ends)) - (Date.now() - recvAt)) / 1000) : null);
  const left = ends => (ends ? Math.max(0, rem(ends)) : null);
  // Sound effects follow the student's speaker button and the teacher's switch for the whole class
  const sfx = n => { if (!st || st.sfx !== false) play(n); };
  const told = {};
  const send = async (kind, item, payload) => {
    for (let i = 0; i < 2; i++) { try { return await rpc('ec_live_submit', { p_token: token.get(), p_id: sid, p_kind: kind, p_item: String(item), p_payload: payload }); } catch (e) { if (i || e.message !== 'offline') { toast(errText(e)); return null; } } }
  };
  const logRow = f => L.logStep({ mode: 'live', band, session_id: 'live-' + sid, ...f });

  async function join() {
    view('<div class="narrow"><p class="note">Finding your live lesson…</p></div>');
    try {
      let s = code ? await rpc('ec_live_join', { p_token: token.get(), p_code: code }) : null;
      if (!s) { const f = await rpc('ec_live_find', { p_token: token.get() }); if (f) s = await rpc('ec_live_join', { p_token: token.get(), p_code: f.code }); }
      if (!s) return codeForm();
      sid = s.id; await poll(); timer = setInterval(poll, 1500);
    } catch (e) { codeForm(errText(e)); }
  }
  function codeForm(msg = '') {
    view(`<div class="narrow"><div class="hero"><p class="eyebrow">Live lesson</p><h1>Join with a code</h1><p class="lede">Your teacher shows a 6-digit code on the board.</p></div>
      <div class="tcard"><form id="jf"><label for="jc">Code</label><input id="jc" inputmode="numeric" maxlength="6" autocomplete="off" style="font-size:1.6rem;letter-spacing:.3em;text-align:center">
      <button style="width:100%;margin-top:10px">Join</button></form><p class="note" aria-live="polite">${esc(msg)}</p></div></div>`);
    $('#jc').focus();
    $('#jf').onsubmit = e => { e.preventDefault(); code = $('#jc').value.replace(/\D/g, ''); if (code.length === 6) join(); };
  }
  // A right breakout answer is sent again until the teacher's console has counted it (an answer lost on bad Wi-Fi
  // would otherwise leave the team stuck). Repeats are harmless: the console ignores answers to stalls already solved.
  let pending = null;
  function resend() {
    const a = st && st.act; if (!pending) return;
    const g = a && a.id === pending.act && a.prog && a.prog[pending.t];
    if (!g || g.done || g.stage > pending.stage || a.phase === 'end') { pending = null; return; }
    if (Date.now() - pending.at > 6000) { pending.at = Date.now(); send(pending.kind, pending.stage, pending.payload); }
  }
  async function poll() {
    let r; try { r = await rpc('ec_live_get', { p_token: token.get(), p_id: sid, p_version: ver }); } catch (e) { if (e.message === 'no-such-session') { stop(); codeForm(errText(e)); } return; }
    me = r.me;
    if (r.ended) { stop(); ended = true; return view(`<div class="narrow"><div class="hero"><h1>The live lesson has ended</h1><p class="lede">Well done! Your answers are saved.</p></div><a class="btn" href="#/">Back home</a></div>`); }
    if (r.state) { const prevAct = st && st.act && st.act.id, prevPhase = sig(st);
      st = r.state; ver = r.version; recvAt = Date.now();
      if (DEMO) window.__live = { st, me };   // lets the automated tests read the state (demo mode only)
      const a = st.act, nowPhase = sig(st);
      // Redraw only when something this student sees has changed (not on every publish), keeping the scroll position
      if (!a || a.id !== prevAct || nowPhase !== prevPhase) { const y = a && a.id === prevAct ? window.scrollY : 0; draw(); if (y) window.scrollTo(0, y); }
    }
    tickTimers(); resend();
  }
  function stop() { clearInterval(timer); timer = null; }
  // What, in the state, changes this student's screen (so a redraw never wipes what they are typing for nothing)
  function sig(x) {
    const a = x && x.act; if (!a) return '';
    const t = x.teams && x.teams[me];
    return [a.phase, a.i, a.reveal, a.show, a.show ? JSON.stringify(a.res) : '', JSON.stringify(a.board || ''), a.endsAt, a.pick, a.thinkEnds, a.spot, t, a.prog && t != null ? JSON.stringify(a.prog[t]) : '', a.assign ? !!a.assign[me] : '', a.back ? JSON.stringify(a.back[me] || null) : '', a.phase === 'teams' ? JSON.stringify([a.who, a.moved && a.moved[me]]) : ''].join('|');
  }
  // The breakout's timer is soft: at 0 it counts the extra time and the race carries on until the teacher stops it
  function tickTimers() {
    $$('[data-left]').forEach(el => {
      const s = rem(+el.dataset.left), soft = !!el.dataset.soft, over = soft && s < 0, a = st.act;
      el.textContent = over ? `⏰ +${fmtT(-s)}` : fmtT(Math.max(0, s)); el.classList.toggle('low', s <= (soft ? 60 : 5)); el.classList.toggle('over', over);
      if (!soft) return;
      const run = a && a.phase === 'run', o = $('#nmover'); if (o) o.hidden = !(run && s <= 0);
      if (run && s <= 0 && !told[a.id + el.dataset.left]) { told[a.id + el.dataset.left] = 1; sfx('horn'); }
    });
  }
  setInterval(() => { if (!ended && st) tickTimers(); }, 500);

  function frame(inner, cls = '') {
    return view(`<div class="narrow lv-stu ${cls}"><div class="lv-stubar"><span class="chip">🔴 Live · ${esc(st.code)}</span><button class="linkbtn" id="leave">Leave</button></div>${inner}</div>`), $('#leave').onclick = () => { stop(); ended = true; onLeave(); };
  }
  function draw() {
    const a = st.act;
    if (!a) return frame(`<div class="hero"><h1>You're in! 🎉</h1><p class="lede">Wait for your teacher to start an activity.</p></div>`);
    const bo = a.kind === 'breakout', t = a.endsAt ? `<div class="lv-timer" data-left="${a.endsAt}"${bo ? ' data-soft="1"' : ''}></div>` : '';
    const D = { quiz: quiz, poll: poll2, write: write, ask: ask, chain: chain, peer: peer, breakout: breakout }[a.kind];
    const night = bo || (a.kind === 'quiz' && a.phase === 'board'), theme = bo ? LV.huntOf(a).theme : 'nm', [aic, anm] = LV.actLabel(a);
    stopGames();
    frame(`${night ? FX.deco(theme, 7) : ''}<p class="eyebrow">${aic} ${esc(anm)}</p>${t}${bo ? '<div id="nmover" class="nm-over" hidden>⏰ Time is up! Keep going until your teacher stops the race.</div>' : ''}<div id="lvb"></div>`, night ? `nm ${theme} nm-stu` : '');
    D(a, $('#lvb')); tickTimers();
  }

  // ---------- live quiz ----------
  function quiz(a, el) {
    const qid = a.qids[a.i], it = LV.quizItem(qid), order = LV.quizOrder(qid, a.seed), my = loc()[qid];
    if (a.phase === 'ready') { el.innerHTML = `<div class="hero"><h2>Question ${a.i + 1} of ${a.qids.length}</h2><p class="lede">Get ready…</p></div>`; return; }
    if (a.phase === 'board') {
      const last = a.i >= a.qids.length - 1;
      el.innerHTML = last ? FX.podiumHtml(a.board || [], { title: 'Quiz champions' }) : `<h2 class="nm-title">Leaderboard</h2>${FX.boardHtml(a.board)}`;
      if (!loc()['b' + a.i]) { loc()['b' + a.i] = 1; if (last) { if (!st || st.sfx !== false) FX.podiumShow(); } else sfx('drum'); }
      return;
    }
    if (a.phase === 'reveal' && my && !loc()['rv' + qid]) {
      loc()['rv' + qid] = 1;
      if (it.options[my.k].right) { sfx('ok'); setTimeout(() => FX.confetti({ n: 40 }), 50); } else sfx('bad');
    }
    if (a.phase === 'open' && !my) { loc()['t' + qid] ||= Date.now(); }
    el.innerHTML = `<h2 class="lv-q">${esc(it.stem)}</h2><div class="lv-opts big">${order.map((k, j) => { const o = it.options[k], mine = my && my.k === k;
      const cls = a.phase === 'reveal' ? (o.right ? 'right' : mine ? 'wrong' : 'dim') : mine ? 'sel' : '';
      return `<button class="lv-opt l${j} ${cls}" data-k="${k}" ${my || a.phase !== 'open' ? 'disabled' : ''}><b>${LETTERS[j]}</b><span>${esc(o.t)}</span></button>`; }).join('')}</div>
      <p class="lv-small" aria-live="polite">${a.phase === 'reveal' ? (my ? (it.options[my.k].right ? '✔ Right!' : '✘ Not this time.') : 'No answer sent.') + (it.explain ? ` ${esc(it.explain)}` : '') : my ? 'Answer sent ✔ Wait for the answer…' : ''}</p>`;
    $$('[data-k]', el).forEach(b => (b.onclick = async () => {
      const k = +b.dataset.k, ms = Date.now() - (loc()['t' + qid] || Date.now()), o = it.options[k];
      loc()[qid] = { k }; quiz(a, el);
      await send('answer', qid, { k, ms });
      logRow({ unit: it.unit, activity: 'live-quiz', item_id: qid, item: { s: it.stem, o: it.options.map(x => x.t) }, kc: kcFor(qid, { trap: o.trap }), outcome: o.right ? 'correct' : 'incorrect', response: o.t, diagnosis: o.right ? undefined : o.trap || undefined, duration_ms: ms });
    }));
  }
  // ---------- poll ----------
  function poll2(a, el) {
    const my = loc().vote, r = a.res || {};
    el.innerHTML = `<h2 class="lv-q">${esc(a.q)}</h2><div class="lv-opts big">${a.options.map((o, k) => { const c = (r.counts || [])[k] || 0;
      return `<button class="lv-opt l${k} ${my === k ? 'sel' : ''}" data-k="${k}"><b>${LETTERS[k]}</b><span>${esc(o)}</span>${a.show ? `<em>${c}</em><i style="width:${r.n ? Math.round(100 * c / r.n) : 0}%"></i>` : ''}</button>`; }).join('')}</div>
      <p class="lv-small">${my != null ? 'Vote sent ✔ You can change it.' : 'Tap your answer.'}</p>`;
    $$('[data-k]', el).forEach(b => (b.onclick = () => { loc().vote = +b.dataset.k; poll2(a, el); send('vote', a.id, { k: +b.dataset.k }); }));
  }
  // ---------- everyone writes ----------
  function write(a, el) {
    const my = loc();
    el.innerHTML = `<h2 class="lv-q">${esc(a.prompt)}</h2>${a.spot ? `<blockquote class="lv-spot">“${esc(a.spot)}”</blockquote>` : ''}
      <textarea id="wt" rows="4" maxlength="280" placeholder="Write your answer…">${esc(my.text || '')}</textarea><button id="ws" style="width:100%;margin-top:8px">${my.sent ? 'Send again' : 'Send'}</button>
      <p class="lv-small" aria-live="polite">${my.sent ? 'Sent ✔ Your teacher can see it.' : ''}</p>`;
    $('#ws').onclick = async () => { const t = $('#wt').value.trim(); if (!t) return; my.text = t; if (await send('write', a.id, { text: t })) { my.sent = true; write(a, el); } };
  }
  // ---------- cold call ----------
  function ask(a, el) {
    const think = a.thinkEnds && left(a.thinkEnds) > 0;
    el.innerHTML = `${a.prompt ? `<h2 class="lv-q">${esc(a.prompt)}</h2>` : ''}${think ? `<div class="lv-think">Everyone think…<div class="lv-timer big" data-left="${a.thinkEnds}"></div></div>` : ''}
      ${a.pick === me ? '<div class="lv-pick">🎯 You\'re up! Answer out loud.</div><p class="lv-small">Take your time. If you are not sure, say what you think so far.</p>' : '<div class="hero"><h2>Think of your answer</h2><p class="lede">Anyone could be picked next.</p></div>'}`;
  }
  // ---------- chain building ----------
  function chain(a, el) {
    const ch = LV.chainById(a.chainId), my = loc(); my.ord ||= LV.chainStart(ch, a.seed + ':' + me);
    const done = a.reveal;
    el.innerHTML = `<h2 class="lv-q">${esc(ch.title)}</h2><p class="lv-small">${done ? 'The right order:' : 'Put the links in order (first at the top). Use the arrows.'}</p>
      <ol class="lv-order">${(done ? ch.lines.map((_, i) => i) : my.ord).map((x, i) => `<li class="${done && my.sent ? (my.sent[i] === i ? 'ok' : '') : ''}"><span>${esc(ch.lines[x])}</span>${done ? '' : `<span class="lv-arrows"><button class="alt small" data-up="${i}" aria-label="Move up" ${i ? '' : 'disabled'}>▲</button><button class="alt small" data-dn="${i}" aria-label="Move down" ${i < my.ord.length - 1 ? '' : 'disabled'}>▼</button></span>`}</li>`).join('')}</ol>
      ${done ? (my.sent ? `<p class="lv-small">You had ${my.sent.filter((v, i) => v === i).length} of ${ch.lines.length} links in the right place.</p>` : '') : `<button id="cs" style="width:100%">${my.sent ? 'Send again' : 'Send my chain'}</button><p class="lv-small">${my.sent ? 'Sent ✔' : ''}</p>`}`;
    const mv = (i, j) => { [my.ord[i], my.ord[j]] = [my.ord[j], my.ord[i]]; chain(a, el); };
    $$('[data-up]', el).forEach(b => (b.onclick = () => mv(+b.dataset.up, +b.dataset.up - 1)));
    $$('[data-dn]', el).forEach(b => (b.onclick = () => mv(+b.dataset.dn, +b.dataset.dn + 1)));
    const cs = $('#cs'); if (cs) cs.onclick = async () => {
      const ord = my.ord.slice(); if (!(await send('order', ch.id, { ord }))) return;
      const right = ord.filter((v, i) => v === i).length; my.sent = ord; chain(a, el);
      logRow({ unit: ch.unit, activity: 'live-chain', item_id: ch.id, item: ch.lines, kc: kcFor(ch.kcItem), outcome: right === ord.length ? 'correct' : right ? 'partial' : 'incorrect', score: right, max_score: ord.length, response: ord.join(','), duration_ms: Date.now() - my.t0 });
    };
  }
  // ---------- peer marking ----------
  function peer(a, el) {
    const q = LV.peerQuestion(a.qid), my = loc();
    if (a.phase === 'write') {
      el.innerHTML = `<h2 class="lv-q">${esc(q.q)} <span class="chip">${q.marks} marks</span></h2>${band <= 1 && q.plain ? `<p class="lv-small">${esc(q.plain)}</p>` : ''}
        <textarea id="pa" rows="7" maxlength="1500" placeholder="Write your answer…">${esc(my.text || '')}</textarea><button id="ps" style="width:100%;margin-top:8px">${my.sent ? 'Send again' : 'Send my answer'}</button>
        <p class="lv-small">${my.sent ? 'Sent ✔ A classmate will mark it (they will not see your name).' : ''}</p>`;
      $('#ps').onclick = async () => { const t = $('#pa').value.trim(); if (!t) return; my.text = t; if (!(await send('peer-answer', q.id, { text: t }))) return; my.sent = true; peer(a, el);
        const m = markShort(t, q.groups, q.need), sc = Math.min(q.marks, m.score);
        logRow({ unit: q.unit, activity: 'live-peer', item_id: q.id, item: { q: q.q, g: q.groups.map(g => g.label) }, kc: kcFor(q.id), outcome: sc >= q.marks ? 'correct' : sc ? 'partial' : 'incorrect', score: sc, max_score: q.marks, response: t, duration_ms: Date.now() - my.t0 }); };
      return;
    }
    if (a.phase === 'mark') {
      const job = (a.assign || {})[me];
      if (!job) { el.innerHTML = '<div class="hero"><h2>No answer to mark</h2><p class="lede">You did not send an answer this time. Watch the board.</p></div>'; return; }
      my.ticks ||= [];
      el.innerHTML = `<h2 class="lv-q">${esc(q.q)} <span class="chip">${q.marks} marks</span></h2><p class="lv-small">A classmate's answer:</p><blockquote class="lv-spot">${esc(job.text)}</blockquote>
        <h3>Mark scheme: tick each point they made</h3><div class="lv-ticks">${q.groups.map((g, i) => `<label class="lv-tick"><input type="checkbox" data-t="${i}" ${my.ticks.includes(i) ? 'checked' : ''}> ${esc(g.ask || g.label)}</label>`).join('')}</div>
        <p class="lv-small">Up to ${q.marks} marks: one for each point made.</p><label>One thing they could add (optional)<br><input id="pc" maxlength="200" value="${esc(my.comment || '')}"></label>
        <button id="pm" style="width:100%;margin-top:8px">${my.marked ? 'Send again' : 'Send my marks'}</button><p class="lv-small">${my.marked ? 'Marks sent ✔' : ''}</p>`;
      $$('[data-t]', el).forEach(c => (c.onchange = () => { my.ticks = $$('[data-t]', el).filter(x => x.checked).map(x => +x.dataset.t); }));
      $('#pm').onclick = async () => { my.comment = $('#pc').value.trim(); if (await send('peer-mark', q.id, { author: job.author, ticks: my.ticks, comment: my.comment })) { my.marked = true; peer(a, el); } };
      return;
    }
    const got = (a.back || {})[me];
    el.innerHTML = `<h2 class="lv-q">${esc(q.q)}</h2>${got ? `<div class="fb ok"><b>A classmate gave you ${got.marks} of ${q.marks} marks</b>${got.ticks.length ? `Points they found: ${got.ticks.map(i => esc(q.groups[i].label)).join('; ')}.` : ''}${got.comment ? `<br>Tip: ${esc(got.comment)}` : ''}</div>` : '<p class="lv-small">No marks for you this time.</p>'}
      ${q.chain ? `<h3>A model answer</h3><ol class="lv-chain">${q.chain.map(l => `<li>${esc(l.replace(/[{}]/g, ''))}</li>`).join('')}</ol>` : ''}`;
  }
  // ---------- breakout: the night market ----------
  function breakout(a, el) {
    if (a.choose && a.phase === 'teams') return chooseTeam(a, el);
    const t = st.teams[me];
    if (t == null) { el.innerHTML = '<div class="nm-intro"><div class="nm-bigicon">🏮</div><h2>You are not in a team yet</h2><p>Ask your teacher to add you (they can add new arrivals).</p></div>'; return; }
    const [ic, nm] = LV.laneLabel(a, t), p = (a.prog || {})[t] || { stage: 0, digits: [], score: 0, hints: [] }, mates = a.solo ? '' : ((a.who || {})[t] || []).join(', ');
    const my = loc(), H = LV.huntOf(a), S = H.stations, cash = H.final, word = cash.kind === 'word', sym = word ? 'letter' : 'digit';
    const banner = `<div class="nm-teambar"><b>${a.solo ? `${esc(ic)} ${esc(nm)}` : `${esc(ic)} Team ${esc(nm)}`}</b><span>${esc(mates)}</span><em id="nmpts"><b>${p.score}</b> 🪙</em></div>`;
    if (a.phase === 'teams') {
      el.innerHTML = banner + `<div class="nm-intro"><div class="nm-bigicon">${H.icon}</div><h2>${esc(H.short)}</h2>
        <p>${esc(H.story)}</p>
        <div class="nm-path">${[...S, cash].map(s => `<span style="--c:${s.c}">${s.icon}</span>`).join('<i></i>')}</div>
        <p>${a.solo ? 'You race on your own, with your own numbers.' : 'Work together: anyone in your team can answer.'}</p><p class="nm-wait">Waiting for the start<span class="dots"></span></p></div>`;
      return;
    }
    if (a.phase === 'end' || p.done) {
      const order = LV.raceOrder(a), place = order.indexOf(t) + 1, top = place && place <= 3;
      el.innerHTML = banner + `<div class="nm-win ${p.done ? 'open' : ''}"><div class="nm-bigicon">${p.done ? cash.open : '🏁'}</div>
        <h2>${p.done ? `You ${esc(cash.verb)}!` : 'The race is over'}</h2>${a.phase === 'end' || p.rank ? `<div class="nm-medal">${top ? MEDAL[place - 1] : '🎉'}</div><p class="nm-place">${a.phase === 'end' ? `Place ${place} of ${a.teams}` : `Place ${p.rank}`}</p>` : ''}
        <p class="nm-score"><b>${p.score}</b> 🪙</p><p class="nm-wait">${a.phase === 'end' ? 'Look at the board for the podium!' : 'Watch the board while the others race'}<span class="dots"></span></p></div>`;
      // Celebrate once when the box opens, and once more at the end for a place on the podium
      if (p.done && !my.cD) { my.cD = 1; sfx(word ? 'bells' : 'unlock'); FX.confetti(); setTimeout(() => FX.rain(word ? '❄️' : '🪙', 24), 400); }
      if (a.phase === 'end' && !my.cE) { my.cE = 1; if (top) { sfx('podium'); FX.fireworks(4); } else sfx('gong'); }
      return;
    }
    const i = Math.min(p.stage, S.length), enter = my.lastStage !== i; my.lastStage = i;
    if (enter && i > 0) sfx('whoosh');
    const digitOf = k => ((p.digits || [])[k] != null ? p.digits[k] : my['s' + k] && my['s' + k].ok ? LVdigit(a, t, k) : null);
    const path = `<div class="nm-path">${[...S, cash].map((s, k) => `<span class="${k < i ? 'done' : k === i ? 'here' : ''}" style="--c:${s.c}">${k < i ? '✔' : s.icon}</span>`).join('<i></i>')}</div>`;
    // The digit slots of the cash-box code; a digit that has just been found pops in (once)
    const seen = my.seen || 0, found = S.filter((_, k) => digitOf(k) != null).length; my.seen = found;
    const slots = `<div class="nm-code ${word ? 'letters' : ''}" id="nmcode" aria-label="${word ? 'Letters' : 'Digits'} found">${S.map((_, k) => { const d = digitOf(k); return `<span class="${d != null ? `on${k >= seen ? ' new' : ''}` : ''}">${d != null ? esc(d) : '?'}</span>`; }).join('')}</div>`;
    if (i >= S.length) {
      my.vault ||= {};
      const need = S.length, letters = (p.digits || []).map(String);
      // The final lock: type the digits in order (Night Market), or tap the letters to spell the magic word (Christmas)
      const entry = word
        ? (() => { my.vault.pick ||= []; const used = my.vault.pick; return `<p>${esc(cash.prompt || 'Tap the letters to spell the magic word.')}</p>${H.clue ? `<p class="xg-small">Clue: ${esc(H.clue(a.seed, t))}</p>` : ''}
            <div class="xg-word big" id="vword">${Array.from({ length: need }, (_, k) => `<span class="${used[k] != null ? 'on' : ''}" data-un="${k}">${used[k] != null ? esc(letters[used[k]]) : ''}</span>`).join('')}</div>
            <div class="xg-tiles">${letters.map((c, k) => `<button class="xg-tile" data-tile="${k}" ${used.includes(k) || my.vault.ok ? 'disabled' : ''}>${esc(c)}</button>`).join('')}</div>`; })()
        : `<p>Type the ${need} digits in the order you found them.</p><input id="vc" class="nm-codein" inputmode="numeric" maxlength="${need}" autocomplete="off" aria-label="Cash box code" value="${esc(my.vault.c || '')}" ${my.vault.ok ? 'disabled' : ''}>`;
      el.innerHTML = banner + path + slots + `<div class="nm-stall nm-vault ${enter ? 'enter' : ''}" id="nmstall" style="--c:${cash.c}"><div class="nm-awning"></div><div class="nm-sign">${cash.icon} ${esc(cash.stall)}</div><div class="nm-body">
        <div class="nm-lock" id="nmlock">${my.vault.ok ? cash.open : cash.lock}</div>${entry}
        ${my.vault.ok ? `<p class="nm-wait">${word ? 'Starting the sleigh' : 'Opening the box'}<span class="dots"></span></p>` : `<button id="vs" style="width:100%;margin-top:8px">${word ? 'Start the sleigh 🛷' : 'Open the box'}</button>`}<p class="lv-small" id="vf" aria-live="polite">${my.vault.msg || ''}</p></div></div>`;
      if (word) {
        $$('[data-tile]', el).forEach(b => (b.onclick = () => { if (my.vault.pick.length < need) { my.vault.pick.push(+b.dataset.tile); sfx('tap'); breakout(a, el); } }));
        $$('[data-un]', el).forEach(b => (b.onclick = () => { const k = +b.dataset.un; if (my.vault.ok || my.vault.pick[k] == null) return; my.vault.pick.splice(k, 1); sfx('flip'); breakout(a, el); }));
      }
      const vs = $('#vs'); if (vs) vs.onclick = async () => {
        const c = word ? my.vault.pick.map(k => letters[k]).join('') : $('#vc').value.replace(/\D/g, '');
        if (c.length !== need) return; my.vault.c = c;
        const ok = H.finalOk(c, a.seed, t);
        if (ok) { pending = { act: a.id, t, stage: S.length, kind: 'bo-vault', payload: { code: c }, at: Date.now() }; my.vault.ok = true; my.vault.msg = ''; sfx(word ? 'bells' : 'unlock'); breakout(a, el); FX.confetti({ n: 60, at: '#nmlock' }); }
        else { my.vault.msg = `✘ ${word ? 'That word does not start the sleigh' : 'That code does not open it'} (−${LV.FEES.vaultWrong} 🪙). ${word ? 'Tap a letter in the word to take it out.' : 'Check the order of your digits.'}`; sfx('bad'); breakout(a, el); FX.shake('#nmstall'); }
        await send('bo-vault', S.length, { code: c });
      };
      return;
    }
    const st0 = S[i], q = H.q(i, LV.stationSeed(a.seed, t, i)), key = 's' + i, itemId = `bo-${H.id === 'ped' ? '' : H.id + '-'}${q.id}`;
    my[key] ||= { tries: 0, t0: Date.now() };
    const hint = (p.hints || []).includes(i) || my[key].hint, solved = my[key].ok;
    const art = H.id === 'xmas' && XMd.img(`stage-${q.id}`);
    const head = banner + path + slots + `<div class="nm-stall ${enter ? 'enter' : ''} ${art ? 'art' : ''}" id="nmstall" style="--c:${st0.c}">${art ? `<div class="xm-art" style="background-image:url('${art}')"></div>` : ''}<div class="nm-awning"></div>
      <div class="nm-sign">${st0.icon} ${esc(st0.stall)} <small>${H.place === 'stall' ? 'Stall' : 'Stage'} ${i + 1} of ${S.length}</small></div><div class="nm-body"><p class="nm-task">${esc(st0.task)}</p>`;
    // After a right answer the stall is closed: no more buttons, just the digit and a wait for the next stall to open
    if (solved) {
      el.innerHTML = head + `<div class="nm-solved"><div class="nm-stamp">✔ Solved!</div><p>Your ${a.solo ? '' : "team's "}${sym}: <b class="nm-digit">${esc(LVdigit(a, t, i))}</b></p>
        <p class="nm-wait">${word ? '🛷 Off to the next place' : '🚶 Walking to the next stall'}<span class="dots"></span></p></div></div></div>`;
      return;
    }
    const foot = `<div id="bf" aria-live="polite">${my[key].msg || ''}</div>
      ${hint ? `<div class="fb tip"><b>Hint</b>${esc(H.hint(q))}</div>` : `<button class="alt nm-hint" id="bh">💡 Hint (costs ${LV.FEES.hint} 🪙)</button>`}</div></div>`;
    const submit = async ans => {
      if (my[key].ok) return;
      const ok = H.check(q, ans); my[key].tries++;
      logRow({ unit: H.unit(q), activity: 'breakout', item_id: itemId, item: { st: q.id, hunt: H.id }, kc: q.kc, attempt: my[key].tries, outcome: ok ? 'correct' : 'incorrect', response: JSON.stringify(ans).slice(0, 400), duration_ms: Date.now() - my[key].t0, help: my[key].read ? ['read-aloud'] : [] });
      my[key].ok = ok; my[key].msg = ok ? '' : `<div class="fb no"><b>Not yet. Try again (−${LV.FEES.wrong} 🪙).</b></div>`;
      const from = $('#bs') ? $('#bs').getBoundingClientRect() : null;
      if (ok) pending = { act: a.id, t, stage: i, kind: 'bo-answer', payload: { a: ans }, at: Date.now() };
      breakout(a, el);
      if (ok) { sfx('coin'); setTimeout(() => sfx('ok'), 120); FX.coins(from ? { x: from.left + from.width / 2, y: from.top } : '#nmstall', '#nmcode', 7); FX.confetti({ n: 36, at: '.nm-stamp' }); }
      else { sfx('bad'); FX.shake('#nmstall'); }
      await send('bo-answer', i, { a: ans });
    };
    if (H.id !== 'ped') {
      // the Christmas games: a slip inside a game is not a wrong answer, so the box shows only checked answers' feedback
      el.innerHTML = head + `<button class="alt small xm-read" id="bread" aria-label="Read the task aloud">🔊 Read aloud</button><div id="xg" class="xg"></div>` + foot;
      // English support, not an economics hint: noted on the next answer's row (help: read-aloud), never as a hint row
      $('#bread').onclick = () => { my[key].read = true; XMd.speak(readLines(q, my[key])); };
      renderGame(q, $('#xg'), { st: my[key], sfx, submit: ans => { stopGames(); return submit(ans); } });
      if (DEMO) window.__huntQ = q;
    } else if (q.id === 'words') {
      my[key].place ||= {}; const pl = my[key].place;
      el.innerHTML = head + `<div class="vwords">${q.words.map(w => `<button class="vword ${my[key].sel === w ? 'sel' : ''} ${Object.values(pl).includes(w) ? 'placed' : ''}" data-w="${esc(w)}">${esc(w)}</button>`).join('')}</div>
        <div class="vmeans">${q.defs.map((d, k) => `<button class="vmean ${pl[k] ? 'filled' : ''}" data-m="${k}"><span class="vslot">${esc(pl[k] || '?')}</span><span class="vdef">${esc(d)}</span></button>`).join('')}</div>
        <button id="bs" style="width:100%;margin-top:10px" ${Object.keys(pl).length < q.words.length ? 'disabled' : ''}>Check</button>` + foot;
      $$('[data-w]', el).forEach(b => (b.onclick = () => { my[key].sel = my[key].sel === b.dataset.w ? null : b.dataset.w; sfx('tap'); breakout(a, el); }));
      $$('[data-m]', el).forEach(b => (b.onclick = () => { const m = b.dataset.m, w = my[key].sel; if (!w) { delete pl[m]; } else { Object.keys(pl).forEach(k => { if (pl[k] === w) delete pl[k]; }); pl[m] = w; my[key].sel = null; sfx('flip'); } breakout(a, el); }));
      $('#bs').onclick = () => submit(Object.fromEntries(Object.entries(pl).map(([k, w]) => [w, q.defs[k]])));
    } else if (q.id === 'calc') {
      el.innerHTML = head + `${q.lines.map(l => `<p class="event">${esc(l)}</p>`).join('')}<p class="lv-small">PED = % change in quantity demanded ÷ % change in price (to 1 or 2 decimal places)</p>
        <div class="numrow"><input id="bn" inputmode="decimal" aria-label="PED" value="${esc(my[key].v || '')}"></div><button id="bs" style="width:100%;margin-top:8px">Check</button>` + foot;
      $('#bn').oninput = e => { my[key].v = e.target.value; };
      $('#bs').onclick = () => { const v = $('#bn').value.replace(/[−–]/g, '-').trim(); if (v) submit(v); };
    } else if (q.id === 'curve' || q.id === 'revenue') {
      const text = q.id === 'curve' ? q.story : `The PED for ${q.good} is ${String(q.ped).replace('-', '−')}. The seller ${q.up ? 'raises' : 'cuts'} the price by ${q.pct}%. What happens to the seller's total revenue?`;
      el.innerHTML = head + `<p class="event">${esc(text)}</p><div class="choices">${q.options.map(([k, t]) => `<button class="choice" data-o="${k}">${esc(t)}</button>`).join('')}</div>` + foot;
      $$('[data-o]', el).forEach(b => (b.onclick = () => submit(b.dataset.o)));
    } else {
      my[key].ord ||= q.start.slice(); const o = my[key].ord;
      el.innerHTML = head + `<p class="lv-small">Top = most inelastic, bottom = most elastic.</p><ol class="lv-order">${o.map((x, k) => `<li data-fk="o${x}"><span>${esc(q.items[x])}</span><span class="lv-arrows"><button class="alt small" data-up="${k}" ${k ? '' : 'disabled'} aria-label="Move up">▲</button><button class="alt small" data-dn="${k}" ${k < o.length - 1 ? '' : 'disabled'} aria-label="Move down">▼</button></span></li>`).join('')}</ol>
        <button id="bs" style="width:100%">Check</button>` + foot;
      const mv = (x, y) => { [o[x], o[y]] = [o[y], o[x]]; sfx('tap'); FX.flip(el, () => { breakout(a, el); return true; }); };
      $$('[data-up]', el).forEach(b => (b.onclick = () => mv(+b.dataset.up, +b.dataset.up - 1)));
      $$('[data-dn]', el).forEach(b => (b.onclick = () => mv(+b.dataset.dn, +b.dataset.dn + 1)));
      $('#bs').onclick = () => submit(o.slice());
    }
    const bh = $('#bh'); if (bh) bh.onclick = async () => { my[key].hint = true; sfx('flip'); breakout(a, el); await send('bo-hint', i, {}); logRow({ unit: H.unit(q), activity: 'breakout', item_id: itemId, kc: q.kc, outcome: 'hint', help: ['hint'] }); };
  }
  // "Students choose": a card per team; tap your group's team (you can change until the race starts, unless the teacher
  // has moved you)
  function chooseTeam(a, el) {
    const my = loc(), byTeacher = a.moved && me in a.moved;
    const mine = !byTeacher && my.pick && Date.now() - my.pick.at < 6000 ? my.pick.t : st.teams[me];
    const who = a.who || {};
    el.innerHTML = `<div class="nm-intro"><div class="nm-bigicon">${LV.huntOf(a).icon}</div><h2>${mine == null ? 'Choose your team' : `You're in Team ${esc(LV.teamName(a, mine)[1])}`}</h2>
      <p>${byTeacher ? (mine == null ? 'Your teacher will put you in a team.' : 'Your teacher put you in this team.') : mine == null ? 'Sit with your group, then tap your group\'s team.' : 'You can change until the race starts.'}</p></div>
      <div class="nm-teams">${Array.from({ length: a.teams }, (_, t) => { const [ic, nm] = LV.teamName(a, t), m = (who[t] || []);
        return `<button class="nm-tcard ${t === mine ? 'sel' : ''}" data-team="${t}" ${byTeacher ? 'disabled' : ''}><span class="nm-tic">${a.hunt === 'xmas' ? badge(a, t) : ic}</span><b>Team ${esc(nm)}</b><span class="nm-tmem">${m.map(esc).join(', ') || 'Nobody yet'}</span>${t === mine ? '<em>✔ Your team</em>' : ''}</button>`; }).join('')}</div>
      <p class="nm-wait">Waiting for the start<span class="dots"></span></p>`;
    $$('[data-team]', el).forEach(b => (b.onclick = async () => {
      const t = +b.dataset.team; if (t === mine) return;
      my.pick = { t, at: Date.now() }; sfx('coin'); chooseTeam(a, el);
      if (!(await send('bo-team', t, { t }))) { my.pick = null; chooseTeam(a, el); }
    }));
  }
  const LVdigit = (a, t, i) => LV.huntOf(a).code(a.seed, t)[i];

  join();
  return { stop };
}
