// The Christmas hunt on the projector: a North Pole map with a winding trail through the eight places to Santa's sleigh.
// Each team's badge stands at the place it has reached and glides along the trail when it moves on (FLIP in
// tlive.js, keyed by data-fk). A scoreboard beside the map keeps the race order. The map picture is optional.
import { esc } from './ui.js?v=6786a9be';
import * as LV from './live.js?v=6786a9be';
import { img } from './xmedia.js?v=6786a9be';

// Where the places are on the map, in % of its width and height (the picture is painted with open snow there)
export const SPOTS = [[9, 80], [24, 62], [12, 40], [27, 20], [46, 34], [59, 14], [77, 24], [69, 55], [88, 78]];
const H = 56.25;   // the map is 16:9: 100 × 56.25 in SVG units
const sx = ([x, y]) => [x, (y / 100) * H];
function trail() {
  const p = SPOTS.map(sx); let d = `M${p[0][0]},${p[0][1]}`;
  for (let i = 0; i < p.length - 1; i++) {   // a smooth curve through every spot (Catmull-Rom as Bézier)
    const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c;
    d += ` C${(b[0] + (c[0] - a[0]) / 6).toFixed(2)},${(b[1] + (c[1] - a[1]) / 6).toFixed(2)} ${(c[0] - (e[0] - b[0]) / 6).toFixed(2)},${(c[1] - (e[1] - b[1]) / 6).toFixed(2)} ${c[0]},${c[1]}`;
  }
  return d;
}
const TRAIL = trail();
export const badge = (a, t, cls = '') => {
  const src = !a.solo && img(`badge-${t}`), [ic] = LV.laneLabel(a, t);
  return src ? `<img class="xm-bimg ${cls}" src="${src}" alt="">` : `<span class="xm-bemo ${cls}">${esc(ic)}</span>`;
};

/** The map and the scoreboard (race phase) */
export function mapHtml(a) {
  const Hh = LV.huntOf(a), P = a.prog || {}, n = Hh.stations.length, places = [...Hh.stations, Hh.final], lanes = LV.raceOrder(a), solo = a.solo, map = img('map');
  const at = t => { const p = P[t] || {}; return p.done ? n : Math.min(p.stage || 0, n); };
  const crowd = {};
  const token = t => {
    const s = at(t), k = (crowd[s] = (crowd[s] || 0) + 1) - 1, ring = Math.floor(k / 6), ang = (k % 6) / 6 * Math.PI * 2 + ring * 0.5, r = k ? 4.2 + ring * 3 : 0;
    const [x, y] = SPOTS[s], [, nm] = LV.laneLabel(a, t), p = P[t] || {};
    return `<div class="xm-tok ${p.done ? 'done' : ''}" data-fk="K${t}" style="left:${(x + Math.cos(ang) * r).toFixed(2)}%;top:${(y + Math.sin(ang) * r * 1.6).toFixed(2)}%">${badge(a, t)}${solo && lanes.length > 8 ? '' : `<b>${esc(nm)}</b>`}</div>`;
  };
  const found = t => ((P[t] || {}).digits || []).length;
  return `<div class="xm-mapwrap"><div class="xm-map ${map ? 'pic' : ''}" ${map ? `style="background-image:url('${map}')"` : ''}>
      <svg viewBox="0 0 100 ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${TRAIL}" class="xm-trail"/><path d="${TRAIL}" class="xm-trail2"/></svg>
      ${places.map((s, i) => `<div class="xm-spot ${i === n ? 'goal' : ''}" style="left:${SPOTS[i][0]}%;top:${SPOTS[i][1]}%;--c:${s.c}"><span>${s.icon}</span><small>${esc(s.stall)}</small></div>`).join('')}
      ${lanes.slice(0, 30).map(token).join('')}</div>
    <ol class="xm-score">${lanes.slice(0, 10).map((t, i) => { const p = P[t] || {}, [, nm] = LV.laneLabel(a, t);
      return `<li data-fk="S${t}" class="${p.done ? 'done' : ''}"><b class="xm-rank">${p.done ? ['🥇', '🥈', '🥉'][p.rank - 1] || '🛷' : i + 1}</b>${badge(a, t, 'sm')}<span class="xm-sn">${esc(nm)}</span>
        <span class="xm-let">${p.done ? '🛷' : `🔤 ${found(t)}/${n}`}</span><em>${p.score || 0} 🪙</em></li>`; }).join('')}</ol></div>`;
}
