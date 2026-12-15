// Every spoken line of the Christmas hunt, in one place: the narrator on the projector, Grumble's taunts, and the
// read-aloud text on students' devices. tools/make_xmas_media.py reads allLines() and makes one recording per line
// (Google Chirp 3 HD voices); the app finds a recording by the text's hash (js/xmedia.js). Pure: no DOM.
import { XMAS_STATIONS, XMAS_TEAMS, XMAS_STORY, RIDDLES, MISTAKES, SHIFT_STORIES, GLOSSARY, MAGIC, PRESENTS } from './hunt-xmas.js?v=a9d28b44';

/** The hash a recording is filed under: FNV-1a over the tidied text (the same in tools/make_xmas_media.py) */
export const tidy = t => String(t || '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
export function lineKey(t) {
  const s = tidy(t); let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

// ---------- the intro story (four pictures on the projector) ----------
export const INTRO = [
  { img: 'intro-1', text: 'It is Christmas Eve at the North Pole. The elves are busy, the reindeer are ready, and Santa’s sleigh is full of presents.' },
  { img: 'intro-2', text: 'But someone is watching. Grumble the Snow Goblin hates Christmas shopping, and tonight he has a plan.' },
  { img: 'intro-3', text: 'Grumble has stolen the key to Santa’s sleigh! He hid the eight letters of a magic word all around the North Pole.' },
  { img: 'intro-4', text: 'Only clever economists can find them. Solve a puzzle at each place, collect your letters, and start the sleigh before Grumble gets away!' }
];
// ---------- the narrator's calls during the hunt ----------
export const NARR = {
  start: 'Three, two, one, go! Find the letters before Grumble gets away!',
  found: (t, n) => `The ${XMAS_TEAMS[t][1]} found letter ${n}!`,
  done: t => `The ${XMAS_TEAMS[t][1]} started Santa’s sleigh!`,
  timeup: 'Time is up! Keep going. Your teacher will stop the hunt.',
  podium: 'And the North Pole champions are…'
};
// ---------- Grumble (a different, gravelly voice) ----------
export const GRUMBLE = {
  wrong: ['Ha ha! Wrong again!', 'Ho ho NO! Try again!', 'You will never find my letters!', 'Hee hee! Grumble wins!'],
  found: ['Grr! They found another one!', 'Bah! Lucky guess!', 'Not my letters! Not my lovely letters!'],
  done: 'Nooo! The sleigh is flying! Bah, humbug… I mean, Merry Christmas.'
};

/** Read-aloud text for a stage, as it appears on the student's screen (dynamic numbers fall back to the device's voice) */
export function readLines(q, st = {}) {
  const S = XMAS_STATIONS.find(s => s.id === q.id), out = [S.task];
  if (q.id === 'ppc') out.push(`Santa needs ${q.toys[q.want]} toys. Slide the elves to make exactly ${q.toys[q.want]} toys and as many sleighs as you can.`, 'Then Santa asks for 10 more toys. What is the opportunity cost of those 10 toys?');
  if (q.id === 'drop') { const i = (st.left || [])[0]; if (i != null && q.items[i]) out.push(q.items[i].t); }
  if (q.id === 'riddle') { const w = q.words[st.wi || 0]; if (w) out.push(w.clue, ...(st.easy ? [w.easy] : [])); }
  if (q.id === 'price') out.push(`Your stall sells ${q.good}. Choose a price, then open the stall to see what happens.`);
  if (q.id === 'shift') out.push(q.story, 'Which curve moves, and which way?');
  if (q.id === 'toyshop') out.push(`The toy shop ${q.P1 > q.P0 ? 'raises' : 'cuts'} the price of ${q.good} from ${q.P0},000 dong to ${q.P1},000 dong. Sales ${q.Q1 < q.Q0 ? 'fall' : 'rise'} from ${q.Q0} to ${q.Q1} a week.`);
  if (q.id === 'mistake') { out.push(...q.lines); if (st.bad != null) out.push(...q.fixes); }
  if (q.id === 'cross') { const w = q.words[st.cur || 0]; if (w) out.push(w.def); }
  return out;
}

/** Every fixed line, with the voice that says it, for the recording script */
export function allLines() {
  const L = [], add = (text, voice) => L.push({ text: tidy(text), voice, key: lineKey(text) });
  INTRO.forEach(x => add(x.text, 'narr')); add(XMAS_STORY, 'narr');
  add(NARR.start, 'narr'); add(NARR.timeup, 'narr'); add(NARR.podium, 'narr');
  XMAS_TEAMS.forEach((_, t) => { for (let n = 1; n <= 8; n++) add(NARR.found(t, n), 'narr'); add(NARR.done(t), 'narr'); });
  [...GRUMBLE.wrong, ...GRUMBLE.found, GRUMBLE.done].forEach(x => add(x, 'grumble'));
  XMAS_STATIONS.forEach(s => add(s.task, 'read'));
  add('Which curve moves, and which way?', 'read'); add('Then Santa asks for 10 more toys. What is the opportunity cost of those 10 toys?', 'read');
  RIDDLES.forEach(r => { add(r[1], 'read'); add(r[2], 'read'); });
  MISTAKES.forEach(m => [...m.lines, ...m.fixes].forEach(x => add(x, 'read')));
  SHIFT_STORIES.forEach(s => add(s[0], 'read'));
  GLOSSARY.forEach(g => add(g[1], 'read')); MAGIC.forEach(m => add(m[1], 'read'));
  PRESENTS.forEach(p => add(p[0], 'read'));
  return [...new Map(L.map(x => [x.key, x])).values()];
}
