// The skill map (Q-matrix) for research: which knowledge components (concept-engine blocks) each item practises.
// Used for answers saved before the step log (ec_hist_steps rows carry item ids but no tags) and for the coarse
// baseline map. New steps are tagged when they are logged (student.js), with the same rules. DATA-SPEC.md.
// Raise KC_VERSION (js/eengine.js) whenever these rules change.
import * as EM from './eengine.js?v=0efe58d1';
import { ITEMS, P2_KC } from './content.js?v=0efe58d1';
import { PED_BLOCK } from './u26.js?v=0efe58d1';
export { KC_VERSION } from './eengine.js?v=0efe58d1';

// Items whose blocks cannot be read off their options: the PPC explorer, data response and the exam papers' written
// questions (by what each question asks).
export const EXTRA_KC = {
  'ppc-e': ['ppc-points'], 'ppc-b': ['ppc-points'], 'ppc-f': ['ppc-points'], 'ppc-bc': ['graph-read'], 'ppc-cd': ['ppc-oc'],
  'ppc-tech': ['ppc-shift'], 'ppc-flood': ['ppc-shift'], 'ppc-rice': ['ppc-shift'],
  'dr-rambutan-a': ['equilibrium'], 'dr-rambutan-b': ['shortage-surplus'], 'dr-rambutan-c': ['shortage-surplus'], 'dr-rambutan-d': ['shortage-surplus', 'equilibrium'],
  'dr-coffee-a': ['pct-change'], 'dr-coffee-b': ['supply-causes'], 'dr-coffee-c': ['price-chain'], 'dr-coffee-d': ['price-chain', 'supply-causes'],
  'y1a-1a': ['opp-cost'], 'y1a-1b': ['scarcity', 'choose-lose'], 'y1a-1c': ['opp-cost', 'oc-decide'], 'y1a-2a': ['factors'], 'y1a-2b': ['quan-qual'], 'y1a-2c': ['ppc-shift'],
  'y1b-1a': ['scarcity'], 'y1b-1b': ['factors'], 'y1b-1c': ['econ-free'], 'y1b-2a': ['opp-cost'], 'y1b-2b': ['ppc-points'], 'y1b-2c': ['ppc-points'],
  'y2a-1a': ['eff-demand'], 'y2a-1b': ['price-chain'], 'y2a-1c': ['price-signal'], 'y2a-2a': ['equilibrium'], 'y2a-2b': ['shortage-surplus'], 'y2a-2c': ['supply-causes', 'price-chain'],
  'y2b-1a': ['law-supply'], 'y2b-1b': ['demand-causes'], 'y2b-1c': ['supply-causes', 'price-chain'], 'y2b-2a': ['shortage-surplus'], 'y2b-2b': ['shortage-surplus', 'equilibrium'], 'y2b-2c': ['demand-causes', 'price-chain']
};
// The English reading baseline is a language skill, not an economics block
export const ENGLISH_KC = 'eng-reading';

const SCEN = /^(s\d\d-[a-z0-9]+)-(\d+|x)$/;
const scenKc = {};
// All blocks of one scenario: for its written step and any step without its own block
function scenarioKc(sid) {
  if (scenKc[sid]) return scenKc[sid];
  const s = new Set();
  for (const id of Object.keys(ITEMS)) if (id.startsWith(sid + '-')) EM.kcOf(id).forEach(k => s.add(k));
  return (scenKc[sid] = [...s].slice(0, 8));
}

/** Knowledge components of an item: its own tags, else the blocks of its scenario, else nothing (a gap to fill). */
export function kcFor(itemId, { trap = null, block = null } = {}) {
  const id = String(itemId || '');
  if (EXTRA_KC[id]) return EXTRA_KC[id];
  if (P2_KC[id]) return P2_KC[id];
  if (PED_BLOCK[id]) return [PED_BLOCK[id]];
  if (/^b\d-\d+$/.test(id)) return [ENGLISH_KC];
  const b = block || (id.match(/^b:([a-z0-9-]+):/) || [])[1];
  if (b && EM.EBLOCKS[b]) return [b];
  const own = new Set(EM.kcOf(id)), tb = EM.blockOfTrap(trap);
  if (tb) own.add(tb);
  if (own.size) return [...own];
  const m = id.match(SCEN);
  return m ? scenarioKc(m[1]) : [];
}

/** The syllabus unit of a component (its KC category in DataShop), or 'english'. */
export const unitOfKc = kc => (kc === ENGLISH_KC ? 'english' : EM.EBLOCKS[kc] ? EM.EBLOCKS[kc].unit : 'other');
/** The coarse baseline map: one component per syllabus unit. */
export const coarse = kcs => [...new Set((kcs || []).map(k => 'unit-' + unitOfKc(k)))];

/** A scenario step's name in the step log: its own id, or a few words of its question plus a short hash of it, so
 * names stay the same when steps are reordered and differ when two questions start with the same words. */
export function stepName(st) {
  if (st.id) return st.id;
  if (st.type === 'explain') return 'x';
  const q = String(st.q || ''), words = q.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').trim().split(/\s+/).slice(0, 3).join('-').slice(0, 14);
  let h = 0x811c9dc5; for (let i = 0; i < q.length; i++) { h ^= q.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `${words || 'step'}-${(h % 46656).toString(36).padStart(3, '0')}`;
}
