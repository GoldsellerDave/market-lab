// Student › Live lesson (#/live or #/live/<code>): join the class's live lesson and take part on this device.
// The teacher's console publishes the state; this page polls it (ec_live_get), shows the current activity and sends
// answers as events (ec_live_submit). Answers with a right answer are also logged to the step log (mode live).
import { rpc, errText, token, DEMO } from './api.js?v=9b65a8ea';
import { $, $$, esc, view, toast } from './ui.js?v=9b65a8ea';
import * as LV from './live.js?v=9b65a8ea';
import * as L from './log.js?v=9b65a8ea';
import { kcFor } from './kcmap.js?v=9b65a8ea';
import { markShort } from './engine.js?v=9b65a8ea';

const LETTERS = 'ABCDEF';
const fmtT = s => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

export function liveStudent({ code, band, onLeave }) {
  let sid = null, ver = -1, st = null, me = null, recvAt = 0, timer = null, ended = false;
  const local = {};                      // what this device did in each activity (by activity id)
  const loc = () => (st && st.act ? local[st.act.id] || (local[st.act.id] = { t0: Date.now() }) : {});
  // Seconds left on a teacher-set end time, corrected for the gap between the teacher's clock and this device
  const left = ends => (ends ? Math.max(0, Math.round(((ends - (st.pubAt || ends)) - (Date.now() - recvAt)) / 1000)) : null);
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
    return [a.phase, a.i, a.reveal, a.show, a.show ? JSON.stringify(a.res) : '', JSON.stringify(a.board || ''), a.endsAt, a.pick, a.thinkEnds, a.spot, t, a.prog && t != null ? JSON.stringify(a.prog[t]) : '', a.assign ? !!a.assign[me] : '', a.back ? JSON.stringify(a.back[me] || null) : ''].join('|');
  }
  function tickTimers() { $$('[data-left]').forEach(el => { const s = left(+el.dataset.left); el.textContent = fmtT(s); el.classList.toggle('low', s <= 5); }); }
  setInterval(() => { if (!ended && st) tickTimers(); }, 500);

  function frame(inner) {
    return view(`<div class="narrow lv-stu"><div class="lv-stubar"><span class="chip">🔴 Live · ${esc(st.code)}</span><button class="linkbtn" id="leave">Leave</button></div>${inner}</div>`), $('#leave').onclick = () => { stop(); ended = true; onLeave(); };
  }
  function draw() {
    const a = st.act;
    if (!a) return frame(`<div class="hero"><h1>You're in! 🎉</h1><p class="lede">Wait for your teacher to start an activity.</p></div>`);
    const t = a.endsAt ? `<div class="lv-timer" data-left="${a.endsAt}"></div>` : '';
    const D = { quiz: quiz, poll: poll2, write: write, ask: ask, chain: chain, peer: peer, breakout: breakout }[a.kind];
    frame(`<p class="eyebrow">${LV.KINDS[a.kind].icon} ${esc(LV.KINDS[a.kind].name)}</p>${t}<div id="lvb"></div>`);
    D(a, $('#lvb')); tickTimers();
  }

  // ---------- live quiz ----------
  function quiz(a, el) {
    const qid = a.qids[a.i], it = LV.quizItem(qid), order = LV.quizOrder(qid, a.seed), my = loc()[qid];
    if (a.phase === 'ready') { el.innerHTML = `<div class="hero"><h2>Question ${a.i + 1} of ${a.qids.length}</h2><p class="lede">Get ready…</p></div>`; return; }
    if (a.phase === 'board') { el.innerHTML = `<h2>Leaderboard</h2><ol class="lv-board">${(a.board || []).map((r, i) => `<li><b>${['🥇', '🥈', '🥉'][i] || i + 1}</b><span>${esc(r.name)}</span><em>${r.pts}</em></li>`).join('')}</ol>`; return; }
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
  // ---------- breakout ----------
  function breakout(a, el) {
    const t = st.teams[me];
    if (t == null) { el.innerHTML = '<div class="hero"><h2>You are not in a team</h2><p class="lede">Ask your teacher to add you (they can make new teams).</p></div>'; return; }
    const [ic, nm] = LV.laneLabel(a, t), p = (a.prog || {})[t] || { stage: 0, digits: [], score: 0, hints: [] }, mates = a.solo ? '' : ((a.who || {})[t] || []).join(', ');
    const banner = `<div class="lv-teambar"><b>${a.solo ? '🏃 Solo race' : `${ic} Team ${esc(nm)}`}</b><span>${esc(mates)}</span><em>${p.score} pts</em></div>`;
    if (a.phase === 'teams') { el.innerHTML = banner + `<div class="hero"><h2>🔐 Night Market Elasticity Escape</h2><p class="lede">The market manager locked the cash box! Solve a puzzle at each of five stalls to collect the five digits of the code. ${a.solo ? 'You race on your own, with your own numbers.' : 'Work together: anyone in your team can answer.'} Wait for the start…</p></div>`; return; }
    if (a.phase === 'end' || p.done) {
      el.innerHTML = banner + `<div class="hero"><h2>${p.done ? `🎉 You opened the cash box!${p.rank ? ` Place ${p.rank}` : ''}` : '⏱️ Time is up'}</h2><p class="lede">Your team scored ${p.score} points.</p></div>`; return; }
    const my = loc(), S = LV.STATIONS;
    const path = `<div class="lv-track small">${S.map((s, i) => `<span class="${i < p.stage ? 'done' : i === p.stage ? 'here' : ''}">${s.icon}</span>`).join('')}<span class="${p.stage >= S.length ? 'here' : ''}">🔐</span></div>
      <p class="lv-small">Digits found: <b class="lv-digits">${(p.digits || []).join(' ') || '–'}</b></p>`;
    if (p.stage >= S.length) {
      el.innerHTML = banner + path + `<h2 class="lv-q">🔐 The cash box</h2><p>Type the five digits in the order you found them.</p><input id="vc" inputmode="numeric" maxlength="5" style="font-size:1.6rem;letter-spacing:.3em;text-align:center"><button id="vs" style="width:100%;margin-top:8px">Open the box</button><p class="lv-small" id="vf" aria-live="polite"></p>`;
      $('#vs').onclick = async () => { const c = $('#vc').value.replace(/\D/g, ''); if (c.length !== 5) return;
        if (c === (p.digits || []).join('')) pending = { act: a.id, t, stage: S.length, kind: 'bo-vault', payload: { code: c }, at: Date.now() };
        await send('bo-vault', S.length, { code: c }); $('#vf').textContent = c === (p.digits || []).join('') ? '✔ Opening…' : '✘ That code does not open it. Check the order of your digits.'; };
      return;
    }
    const i = p.stage, st0 = S[i], q = LV.stationQ(i, LV.stationSeed(a.seed, t, i)), key = 's' + i;
    my[key] ||= { tries: 0, t0: Date.now() };
    const hint = (p.hints || []).includes(i) || my[key].hint;
    const head = banner + path + `<h2 class="lv-q">${st0.icon} ${esc(st0.stall)}</h2><p>${esc(st0.task)}</p>`;
    const foot = `<div id="bf" aria-live="polite">${my[key].ok ? `<div class="fb ok"><b>✔ Right! Your team's digit: ${esc(LVdigit(a, t, i))}</b>Opening the next stall…</div>` : my[key].msg || ''}</div>
      ${hint ? `<div class="fb tip"><b>Hint</b>${esc(LV.HINTS[q.id])}</div>` : `<button class="alt" id="bh">Hint (costs ${LV.FEES.hint} points)</button>`}`;
    const submit = async ans => {
      if (my[key].ok) return;
      const ok = LV.checkStation(q, ans); my[key].tries++;
      logRow({ unit: '2.6', activity: 'breakout', item_id: 'bo-' + q.id, item: { st: q.id }, kc: q.kc, attempt: my[key].tries, outcome: ok ? 'correct' : 'incorrect', response: JSON.stringify(ans).slice(0, 400), duration_ms: Date.now() - my[key].t0 });
      my[key].ok = ok; my[key].msg = ok ? '' : `<div class="fb no"><b>Not yet. Try again (−${LV.FEES.wrong} points).</b></div>`;
      if (ok) pending = { act: a.id, t, stage: i, kind: 'bo-answer', payload: { a: ans }, at: Date.now() };
      breakout(a, el); await send('bo-answer', i, { a: ans });
    };
    if (q.id === 'words') {
      my[key].place ||= {}; const pl = my[key].place;
      el.innerHTML = head + `<div class="vwords">${q.words.map(w => `<button class="vword ${my[key].sel === w ? 'sel' : ''} ${Object.values(pl).includes(w) ? 'placed' : ''}" data-w="${esc(w)}">${esc(w)}</button>`).join('')}</div>
        <div class="vmeans">${q.defs.map((d, k) => `<button class="vmean ${pl[k] ? 'filled' : ''}" data-m="${k}"><span class="vslot">${esc(pl[k] || '?')}</span><span class="vdef">${esc(d)}</span></button>`).join('')}</div>
        <button id="bs" style="width:100%;margin-top:10px" ${Object.keys(pl).length < q.words.length ? 'disabled' : ''}>Check</button>` + foot;
      $$('[data-w]', el).forEach(b => (b.onclick = () => { my[key].sel = my[key].sel === b.dataset.w ? null : b.dataset.w; breakout(a, el); }));
      $$('[data-m]', el).forEach(b => (b.onclick = () => { const m = b.dataset.m, w = my[key].sel; if (!w) { delete pl[m]; } else { Object.keys(pl).forEach(k => { if (pl[k] === w) delete pl[k]; }); pl[m] = w; my[key].sel = null; } breakout(a, el); }));
      $('#bs').onclick = () => submit(Object.fromEntries(Object.entries(pl).map(([k, w]) => [w, q.defs[k]])));
    } else if (q.id === 'calc') {
      el.innerHTML = head + `${q.lines.map(l => `<p class="event">${esc(l)}</p>`).join('')}<p class="lv-small">PED = % change in quantity demanded ÷ % change in price (to 1 or 2 decimal places)</p>
        <div class="numrow"><input id="bn" inputmode="decimal" aria-label="PED"></div><button id="bs" style="width:100%;margin-top:8px">Check</button>` + foot;
      $('#bs').onclick = () => { const v = $('#bn').value.replace(/[−–]/g, '-').trim(); if (v) submit(v); };
    } else if (q.id === 'curve' || q.id === 'revenue') {
      const text = q.id === 'curve' ? q.story : `The PED for ${q.good} is ${String(q.ped).replace('-', '−')}. The seller ${q.up ? 'raises' : 'cuts'} the price by ${q.pct}%. What happens to the seller's total revenue?`;
      el.innerHTML = head + `<p class="event">${esc(text)}</p><div class="choices">${q.options.map(([k, t]) => `<button class="choice" data-o="${k}">${esc(t)}</button>`).join('')}</div>` + foot;
      $$('[data-o]', el).forEach(b => (b.onclick = () => submit(b.dataset.o)));
    } else {
      my[key].ord ||= q.start.slice(); const o = my[key].ord;
      el.innerHTML = head + `<p class="lv-small">Top = most inelastic, bottom = most elastic.</p><ol class="lv-order">${o.map((x, k) => `<li><span>${esc(q.items[x])}</span><span class="lv-arrows"><button class="alt small" data-up="${k}" ${k ? '' : 'disabled'} aria-label="Move up">▲</button><button class="alt small" data-dn="${k}" ${k < o.length - 1 ? '' : 'disabled'} aria-label="Move down">▼</button></span></li>`).join('')}</ol>
        <button id="bs" style="width:100%">Check</button>` + foot;
      const mv = (x, y) => { [o[x], o[y]] = [o[y], o[x]]; breakout(a, el); };
      $$('[data-up]', el).forEach(b => (b.onclick = () => mv(+b.dataset.up, +b.dataset.up - 1)));
      $$('[data-dn]', el).forEach(b => (b.onclick = () => mv(+b.dataset.dn, +b.dataset.dn + 1)));
      $('#bs').onclick = () => submit(o.slice());
    }
    const bh = $('#bh'); if (bh) bh.onclick = async () => { my[key].hint = true; breakout(a, el); await send('bo-hint', i, {}); logRow({ unit: '2.6', activity: 'breakout', item_id: 'bo-' + q.id, kc: q.kc, outcome: 'hint', help: ['hint'] }); };
  }
  const LVdigit = (a, t, i) => LV.vaultCode(a.seed, t)[i];

  join();
  return { stop };
}
