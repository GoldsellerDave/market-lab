// Teacher console › Research (admins only; the database checks again on every call). Loads the step log through
// ec_admin_steps a page of students at a time, then shows it the way CMU DataShop would: overview, learning curves,
// item statistics, mastery (BKT), skill-map comparison (AFM) and a DataShop export file. Students appear only as
// anonymous ids. Everything is computed in the browser; nothing is sent anywhere.
import { rpc, errText } from './api.js?v=3c123bfc';
import { $, $$, esc, view, busy } from './ui.js?v=3c123bfc';
import * as R from './research.js?v=3c123bfc';
import { kcFor, coarse, unitOfKc } from './kcmap.js?v=3c123bfc';
import * as EM from './eengine.js?v=3c123bfc';

const kcName = k => (EM.EBLOCKS[k] ? EM.EBLOCKS[k].name : k === 'eng-reading' ? 'English reading (baseline)' : k);
const pc = x => (x == null ? '–' : Math.round(100 * x) + '%');
const n2 = x => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(2));
const CAT = { good: 'mint', 'still high': 'gold', 'no learning': 'rose', 'low and flat': '', 'too little data': '' };

// Small learning curve: error rate (0 to 100%) by opportunity
function spark(curve) {
  if (!curve.length) return '<span class="note">fewer than 10 students per point</span>';
  const W = 160, H = 48, mx = Math.max(...curve.map(p => p.opp)), X = o => 6 + ((o - 1) / Math.max(1, mx - 1)) * (W - 12), Y = e => H - 6 - e * (H - 12);
  const d = curve.map((p, i) => `${i ? 'L' : 'M'}${X(p.opp).toFixed(1)} ${Y(p.err).toFixed(1)}`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Error rate from ${pc(curve[0].err)} to ${pc(curve[curve.length - 1].err)}">
    <line x1="6" y1="${H - 6}" x2="${W - 6}" y2="${H - 6}" stroke="currentColor" stroke-opacity=".25"/><path d="${d}" fill="none" stroke="var(--teal)" stroke-width="2"/>
    ${curve.map(p => `<circle cx="${X(p.opp).toFixed(1)}" cy="${Y(p.err).toFixed(1)}" r="2.2" fill="var(--teal)"><title>Opportunity ${p.opp}: ${pc(p.err)} wrong (${p.n} students)</title></circle>`).join('')}</svg>`;
}

export function researchPage({ token, onBack }) {
  let steps = [], models = [], tab = 'overview', compare = 'coarse', mapsDb = [];
  const page = () => view(`<div class="narrow" style="max-width:1100px"><nav class="crumbs"><a href="#" id="back">← Class dashboard</a></nav>
    <div class="hero"><p class="eyebrow">Admin · research data</p><h1>Research</h1>
    <p class="lede">The step log as CMU DataShop reads it: learning curves, item statistics, mastery and skill-map comparison. Students appear only as anonymous ids.</p></div>
    <div class="tcard" id="load"><div class="row" style="flex-wrap:wrap;gap:12px;align-items:end">
      <label>From<br><input type="date" id="rf"></label><label>To<br><input type="date" id="rt"></label>
      <label>Compare with skill map<br><select id="rm"></select></label>
      <label style="display:flex;gap:6px;align-items:center;white-space:nowrap"><input type="checkbox" id="rx" style="width:auto"> Include test accounts</label>
      <button id="rl">Load data</button></div><p class="note" id="rs" aria-live="polite"></p></div><div id="rbody"></div></div>`);
  page();
  $('#back').onclick = e => { e.preventDefault(); onBack(); };
  rpc('ec_admin_kc_models', { p_token: token() }).then(list => {
    mapsDb = (list || []).filter(m => m.id !== 'coarse' && m.map && m.map.length);
    $('#rm').innerHTML = `<option value="">None</option><option value="coarse" selected>One skill per unit (coarse)</option>${mapsDb.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}`;
  }).catch(e => { $('#rs').textContent = errText(e); });

  $('#rl').onclick = e => busy(e.target, async () => {
    compare = $('#rm').value;
    const mdl = {}; if (compare === 'coarse') mdl.coarse = kcs => coarse(kcs); else if (compare) mdl[compare] = mapsDb.find(m => m.id === compare);
    models = [R.DEFAULT, ...Object.keys(mdl)];
    const state = { opp: {}, views: {}, lastSession: {}, open: {} }, from = $('#rf').value, to = $('#rt').value;
    steps = []; let after = '', pages = 0;
    try {
      do {
        const r = await rpc('ec_admin_steps', { p_token: token(), p_from: from ? from + 'T00:00:00Z' : null, p_to: to ? to + 'T23:59:59Z' : null,
          p_test: $('#rx').checked, p_after: after, p_students: 25 });
        steps.push(...R.prepare(r.rows || [], state, { tag: kcFor, models: mdl }));
        after = r.next; pages++;
        $('#rs').textContent = `Loading… ${steps.length} steps so far`;
      } while (after && pages < 200);
      const tx = steps.reduce((n, s) => n + s.tx.length, 0);
      $('#rs').textContent = `${steps.length} steps (${tx} transactions) from ${new Set(steps.map(s => s.anon)).size} students.`;
      draw();
    } catch (er) { $('#rs').textContent = errText(er); }
  });

  const TABS = [['overview', 'Overview'], ['curves', 'Learning curves'], ['items', 'Items'], ['bkt', 'Mastery (BKT)'], ['afm', 'Skill maps (AFM)'], ['export', 'Export']];
  function draw() {
    $('#rbody').innerHTML = `<div class="tabs" role="tablist" style="margin:14px 0">${TABS.map(([k, t]) => `<button role="tab" data-rt="${k}" aria-selected="${tab === k}">${t}</button>`).join('')}</div><div id="rpane" class="tcard"></div>`;
    $$('[data-rt]').forEach(b => (b.onclick = () => { tab = b.dataset.rt; draw(); }));
    const p = $('#rpane'), ans = steps.filter(s => s.answered);
    if (tab === 'overview') {
      const kcs = new Set(ans.flatMap(s => s.kcs[R.DEFAULT])), hist = ans.filter(s => s.src === 'hist').length, untagged = ans.filter(s => !s.kcs[R.DEFAULT].length).length;
      const byAct = {}; ans.forEach(s => { const a = byAct[s.activity] || (byAct[s.activity] = { n: 0, ok: 0 }); a.n++; a.ok += s.first; });
      p.innerHTML = `<div class="stats"><div class="stat"><b>${ans.length}</b><span>answered steps</span></div><div class="stat"><b>${new Set(ans.map(s => s.anon)).size}</b><span>students</span></div>
        <div class="stat"><b>${kcs.size}</b><span>skills (KCs)</span></div><div class="stat gold"><b>${pc(ans.filter(s => s.first).length / (ans.length || 1))}</b><span>right first time</span></div></div>
        <p class="note">${hist} steps come from answers saved before the step log (first tries only, tagged from their item ids). ${untagged ? `<b>${untagged} steps have no skill tag</b>: extend js/kcmap.js.` : 'Every step has a skill tag.'}</p>
        <div class="scroll"><table class="grid"><tr><th>Activity</th><th class="num">Steps</th><th class="num">Right first time</th></tr>
        ${Object.entries(byAct).sort((a, b) => b[1].n - a[1].n).map(([a, x]) => `<tr><td>${esc(a)}</td><td class="num">${x.n}</td><td class="num">${pc(x.ok / x.n)}</td></tr>`).join('')}</table></div>`;
    } else if (tab === 'curves') {
      const c = R.curves(steps);
      p.innerHTML = `<p class="note">Error rate on the first try at each practice opportunity (1 = first time the student met the skill). Points need at least 10 students.
        Categories as in DataShop: <b>good</b> (falls to a low level), <b>still high</b>, <b>no learning</b> (the skill map or the teaching may be wrong), <b>low and flat</b> (already known).</p>
        <div class="scroll"><table class="grid"><tr><th>Skill (KC)</th><th>Unit</th><th class="num">Students</th><th class="num">Steps</th><th>Curve</th><th>Category</th></tr>
        ${c.map(k => `<tr><td>${esc(kcName(k.kc))}<br><span class="note">${esc(k.kc)}</span></td><td>${esc(unitOfKc(k.kc))}</td><td class="num">${k.students}</td><td class="num">${k.steps}</td>
          <td>${spark(k.curve)}</td><td><span class="chip ${CAT[k.category] || ''}">${esc(k.category)}</span></td></tr>`).join('')}</table></div>`;
    } else if (tab === 'items') {
      const it = R.itemStats(steps), flagged = it.filter(x => x.flag);
      p.innerHTML = `<p class="note">Facility = share right first time. Discrimination = how well the item separates stronger from weaker students (below 0.2 weak; negative: check the key).
        Items need at least 10 students. ${flagged.length} flagged.</p><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="fo"> Flagged only</label>
        <div class="scroll"><table class="grid" id="itab"></table></div>`;
      const fill = only => { $('#itab').innerHTML = `<tr><th>Item</th><th>Step</th><th>Skill</th><th class="num">Students</th><th class="num">Facility</th><th class="num">Discrimination</th><th>Top wrong answer</th><th>Flag</th></tr>
        ${(only ? flagged : it).slice(0, 400).map(x => `<tr><td>${esc(x.problem)}<br><span class="note">${esc(x.activity)}${x.versions > 1 ? ` · ${x.versions} versions` : ''}</span></td><td>${esc(x.step)}</td><td class="note">${esc(x.kc)}</td>
          <td class="num">${x.n}</td><td class="num">${pc(x.facility)}</td><td class="num">${n2(x.disc)}</td><td>${x.topWrong ? `${esc(String(x.topWrong.input).slice(0, 60))} (${pc(x.topWrong.share)})` : ''}</td>
          <td>${x.flag ? `<span class="chip gold">${esc(x.flag)}</span>` : ''}</td></tr>`).join('')}`; };
      fill(false); $('#fo').onchange = e => fill(e.target.checked);
    } else if (tab === 'bkt') {
      const b = R.bkt(steps);
      p.innerHTML = `<p class="note">Bayesian Knowledge Tracing per skill: known before (L0), learning per opportunity (T), guess (G), slip (S), and the share of students now above 95% mastery. Skills need at least 5 students. These are estimates for research; they are never shown to students as grades.</p>
        <div class="scroll"><table class="grid"><tr><th>Skill</th><th class="num">Students</th><th class="num">Steps</th><th class="num">L0</th><th class="num">T</th><th class="num">G</th><th class="num">S</th><th class="num">Mastered</th></tr>
        ${b.map(k => `<tr><td>${esc(kcName(k.kc))}</td><td class="num">${k.students}</td><td class="num">${k.steps}</td><td class="num">${n2(k.params.L0)}</td><td class="num">${n2(k.params.T)}</td>
          <td class="num">${n2(k.params.G)}</td><td class="num">${n2(k.params.S)}</td><td class="num">${pc(k.mastered)}</td></tr>`).join('')}</table></div>`;
    } else if (tab === 'afm') {
      const fits = models.map(m => R.afm(steps, m)), base = fits[0];
      p.innerHTML = `<p class="note">Additive Factors Model: each student's ability plus, for each skill, its easiness (β) and learning rate (γ). Lower BIC and RMSE = the skill map fits the data better. Usable comparisons need far more data than one class.</p>
        <div class="scroll"><table class="grid"><tr><th>Skill map</th><th class="num">KCs</th><th class="num">Students</th><th class="num">Log-likelihood</th><th class="num">AIC</th><th class="num">BIC</th><th class="num">RMSE</th><th></th></tr>
        ${fits.map(f => `<tr><td>${esc(f.model)}</td><td class="num">${f.kcs}</td><td class="num">${f.students}</td><td class="num">${f.ll.toFixed(1)}</td><td class="num">${f.aic.toFixed(1)}</td><td class="num">${f.bic.toFixed(1)}</td><td class="num">${n2(f.rmse)}</td>
          <td>${f !== base && f.bic < base.bic - 1 ? '<span class="chip mint">better fit</span>' : ''}</td></tr>`).join('')}</table></div>
        <h3>Default map: each skill's easiness and learning rate</h3><div class="scroll"><table class="grid"><tr><th>Skill</th><th class="num">Easiness β</th><th class="num">Learning rate γ</th></tr>
        ${base.kc.map(k => `<tr><td>${esc(kcName(k.kc))}</td><td class="num">${n2(k.beta)}</td><td class="num">${n2(k.gamma)}</td></tr>`).join('')}</table></div>`;
    } else {
      p.innerHTML = `<p>A tab-delimited DataShop transaction file: one row per try, hint request and shown answer, with the skill maps loaded (${models.map(esc).join(', ')}).
        Import it at <a href="https://pslcdatashop.web.cmu.edu" target="_blank" rel="noopener">pslcdatashop.web.cmu.edu</a>. Student ids are anonymous; written answers are included as Input, so share the file only where consent covers it.</p>
        <button id="dl">Download DataShop file</button>`;
      $('#dl').onclick = () => {
        const tsv = R.toDataShop(steps, models, k => (String(k).startsWith('unit-') ? 'unit' : unitOfKc(k)));
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([tsv], { type: 'text/tab-separated-values' }));
        a.download = `ecologic-datashop-${new Date().toISOString().slice(0, 10)}.txt`; document.body.append(a); a.click(); a.remove();
      };
    }
  }
}
