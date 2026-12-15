// Grumble's Christmas Treasure Hunt: a live breakout over Units 1–2 (Cambridge 0455) in eight North Pole stages.
// Grumble the Snow Goblin has stolen the key to Santa's sleigh and hidden the letters of a magic word (an economics term) around the
// North Pole. Each stage is a short game whose moves are the economics (a PPC slider, sorting factors, finding the
// equilibrium price…); solving it reveals one letter. The team unscrambles the letters to start the sleigh.
// Pure: no DOM. Questions are made from a seed, so every device in a team gets the same one and the teacher's console
// can check answers. The games are drawn by js/xgames.js. Every stage carries its syllabus unit and knowledge components.
import { markNumber } from './engine.js?v=a9d28b44';

const seedOf = s => { let h = 0x811c9dc5; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h; };
const rngOf = seed => { let x = (seed >>> 0) || 1; return () => ((x = Math.imul(x ^ (x >>> 15), 2246822507) ^ Math.imul(x ^ (x >>> 13), 3266489909), (x >>>= 0) / 4294967296)); };
const shuffle = (a, seed) => { const r = rngOf(seed), b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const pick = (a, r) => a[Math.floor(r() * a.length)];
const sameList = (x, y) => Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every((v, k) => v === y[k]);

export const XMAS_TEAMS = [['🦌', 'Reindeer'], ['⛄', 'Snowmen'], ['🧝', 'Elves'], ['🐧', 'Penguins'], ['🍪', 'Gingerbreads'], ['🐻‍❄️', 'Polar Bears']];
export const XMAS_STATIONS = [
  { id: 'ppc', icon: '🎁', stall: 'Elf Workshop', task: 'Move the elves between toys and sleighs.', c: '#e5484d', game: 'Elf slider' },
  { id: 'drop', icon: '🦌', stall: 'Reindeer Stables', task: 'Drop each present down the right chimney: which factor of production is it?', c: '#c27c0e', game: 'Present drop' },
  { id: 'riddle', icon: '✉️', stall: 'Post Office', task: 'Solve Grumble’s riddles, one letter at a time, before the snowman melts.', c: '#0090ff', game: 'Riddle snowman' },
  { id: 'price', icon: '☕', stall: 'Christmas Market', task: 'Find the price where no one queues and no cup goes cold.', c: '#8e4ec6', game: 'Set the price' },
  { id: 'shift', icon: '🌲', stall: 'Tree Farm', task: 'Shake the snow globe: which curve moves, and which way?', c: '#2b9a66', game: 'Snow globe' },
  { id: 'toyshop', icon: '🧸', stall: 'Toy Shop', task: 'Work out the price elasticity of demand and what happens to revenue.', c: '#d6409f', game: 'Toy shop' },
  { id: 'mistake', icon: '🍪', stall: 'Gingerbread Bakery', task: 'Grumble changed one line of the recipe. Find it and fix it.', c: '#f76b15', game: 'Spot the mistake' },
  { id: 'cross', icon: '📚', stall: 'Santa’s Library', task: 'Finish Grumble’s crossword of key words.', c: '#12a594', game: 'Crossword' }
];
export const XMAS_FINAL = { id: 'sleigh', icon: '🛷', stall: 'Santa’s sleigh', c: '#c9a227', lock: '🔒', open: '🛷', verb: 'started Santa’s sleigh', kind: 'word', prompt: 'Unscramble your letters into the magic word: tap them in order.' };
export const XMAS_STORY = 'Grumble the Snow Goblin hates Christmas shopping, so he has stolen the key to Santa’s sleigh! He hid the eight letters of a magic word around the North Pole. Solve a puzzle at each place to find a letter, then unscramble the word to start the sleigh.';

// ---------- the magic words (8 letters, one per stage) ----------
export const MAGIC = [
  ['SCARCITY', 'Not enough resources to satisfy all our wants', ['scarcity']],
  ['SHORTAGE', 'When demand is greater than supply at a price', ['shortage-surplus']],
  ['RESOURCE', 'Something used to make goods and services, such as land or labour', ['resources']],
  ['CONSUMER', 'A person who buys and uses goods and services', ['two-hats']],
  ['PRODUCER', 'A firm that makes goods and services', ['two-hats']],
  ['SUPPLIER', 'A firm that sells a good in a market', ['law-supply']]
];
export const magicOf = (seed, team) => MAGIC[seedOf(`${seed}:${team}:magic`) % MAGIC.length];
/** The letters each stage reveals: the magic word's letters in a scrambled order (never already in order) */
export function xmasLetters(seed, team) {
  const w = magicOf(seed, team)[0].split('');
  let s = shuffle(w, seedOf(`${seed}:${team}:letters`));
  if (s.join('') === w.join('')) s = s.slice(1).concat(s[0]);
  return s;
}
export const xmasFinalOk = (input, seed, team) => String(input || '').toUpperCase().replace(/[^A-Z]/g, '') === magicOf(seed, team)[0];

// ---------- 1 Elf Workshop: a PPC of toys and sleighs (1.4) ----------
const DROPS = [[2, 4, 6, 10, 14], [1, 3, 6, 9, 15], [2, 3, 5, 8, 12], [1, 2, 4, 8, 16], [3, 4, 6, 9, 13]];
function ppcQ(r) {
  const drops = pick(DROPS, r), start = drops.reduce((s, d) => s + d, 0) + 4 + Math.floor(r() * 3) * 2;
  const sleighs = [start]; drops.forEach(d => sleighs.push(sleighs[sleighs.length - 1] - d));
  const toys = [0, 10, 20, 30, 40, 50], want = 1 + Math.floor(r() * 3);
  return { id: 'ppc', toys, sleighs, want, oc: sleighs[want] - sleighs[want + 1], unit: '1.4', kc: ['ppc-points', 'ppc-oc', 'opp-cost'],
    hint: 'Read the graph: Santa’s number of toys is on the curve. The opportunity cost of more toys = the sleighs given up (the fall in sleighs).' };
}
// ---------- 2 Reindeer Stables: factors of production (1.2) ----------
export const FACTORS = [['land', '🌍 Land'], ['labour', '🧝 Labour'], ['capital', '🛠️ Capital'], ['enterprise', '💡 Enterprise']];
export const PRESENTS = [
  ['The snowy field under the workshop', 'land'], ['Trees in the forest used for wood', 'land'], ['Fresh water from a frozen lake', 'land'], ['Oil under the North Pole ice', 'land'],
  ['An elf’s hours of work', 'labour'], ['The skills of the toy painters', 'labour'], ['A delivery driver’s work', 'labour'], ['A teacher training new elves', 'labour'],
  ['A toy-making machine', 'capital'], ['The workshop building', 'capital'], ['Santa’s delivery sleigh', 'capital'], ['Hammers and paintbrushes', 'capital'],
  ['Mrs Claus taking a risk to start a cookie company', 'enterprise'], ['Santa organising the other factors to make toys', 'enterprise'], ['An elf who opens a new gift shop with her own savings', 'enterprise'], ['The person who decides what to make and takes the risk', 'enterprise']
];
function dropQ(seed) {
  const by = k => shuffle(PRESENTS.filter(p => p[1] === k), seed + k.length);
  const items = shuffle([...by('land').slice(0, 2), ...by('labour').slice(0, 2), ...by('capital').slice(0, 2), ...by('enterprise').slice(0, 2)], seed + 7).map(([t, k]) => ({ t, k }));
  return { id: 'drop', items, unit: '1.2', kc: ['factors', 'money-capital'],
    hint: 'Land = gifts of nature. Labour = human work and skill. Capital = man-made things used to make other goods. Enterprise = organising and taking the risk.' };
}
// ---------- 3 Post Office: riddles, guessed letter by letter (key terms, Units 1–2) ----------
export const RIDDLES = [
  ['SCARCITY', 'I am the reason Santa cannot make every toy in the world: wants never end, but I mean resources do.', 'Resources are limited and wants are unlimited.', 'scarcity'],
  ['DEMAND', 'I am not just wishing. I am wanting AND being able to pay.', 'How much buyers are willing and able to buy.', 'eff-demand'],
  ['SUPPLY', 'Elves make me, sleighs carry me, and I grow when the price goes up.', 'How much sellers are willing and able to sell.', 'law-supply'],
  ['CAPITAL', 'I am a machine, a tool or a building, made by people to make other things. I am not money!', 'Man-made goods used to make other goods.', 'factors'],
  ['LABOUR', 'I am every hour an elf works, and every skill she uses.', 'Human work and effort used to make goods.', 'factors'],
  ['SURPLUS', 'Too many cups of hot chocolate, too few drinkers: the price is too high and I am left over.', 'Supply is greater than demand at a price.', 'shortage-surplus'],
  ['SHORTAGE', 'A long queue, an empty shelf: the price is too low and there is not enough.', 'Demand is greater than supply at a price.', 'shortage-surplus'],
  ['EQUILIBRIUM', 'Where demand meets supply, I rest: no queue, no waste, no reason to move.', 'The price where demand equals supply.', 'equilibrium'],
  ['SUBSTITUTE', 'If real Christmas trees cost too much, buy me instead: I am a plastic tree.', 'A good that can be used instead of another.', 'demand-causes'],
  ['COMPLEMENT', 'I go together with another good, like lights with a Christmas tree.', 'A good used together with another good.', 'demand-causes'],
  ['ELASTIC', 'I stretch a lot: a small price change and buyers run away.', 'Demand that changes a lot when price changes.', 'ped-values'],
  ['ENTERPRISE', 'I take the risk and bring land, labour and capital together.', 'The factor that organises and takes risks.', 'factors'],
  ['WAGES', 'Elves earn me for their labour every week.', 'The reward for labour.', 'rewards'],
  ['PROFIT', 'Santa gets me when the business takes the risk and it works.', 'The reward for enterprise.', 'rewards']
];
export const RIDDLE_MAX = 6;
function riddleQ(seed) {
  const two = shuffle(RIDDLES, seed).slice(0, 2);
  return { id: 'riddle', words: two.map(([w, clue, easy, kc]) => ({ w, clue, easy })), unit: '1–2', kc: [...new Set(two.map(x => x[3]))],
    hint: `The first letters are ${two.map(x => x[0][0]).join(' and ')}.` };
}
// ---------- 4 Christmas Market: find the equilibrium price (2.4) ----------
const MARKET_GOODS = [['hot chocolate', 'cups', '☕'], ['gingerbread men', 'biscuits', '🍪'], ['mince pies', 'pies', '🥧'], ['candy canes', 'canes', '🍭']];
function priceQ(r) {
  const [good, unit, icon] = pick(MARKET_GOODS, r), prices = [10, 15, 20, 25, 30, 35, 40, 45, 50], e = 2 + Math.floor(r() * 5);
  const b = 2 + Math.floor(r() * 3), d = 2 + Math.floor(r() * 3), qe = 30 + Math.floor(r() * 5) * 5;
  // Straight-line schedules through the equilibrium: demand falls and supply rises as the price goes up
  const qd = prices.map((p, k) => Math.max(0, qe + 2 * b * (e - k))), qs = prices.map((p, k) => Math.max(0, qe - 2 * d * (e - k)));
  return { id: 'price', good, unit, icon, prices, qd, qs, eq: prices[e], unitS: '2.4', kc: ['equilibrium', 'shortage-surplus', 'price-signal'],
    hint: 'A queue (shortage) means the price is too LOW: raise it. Cold cups left over (surplus) means the price is too HIGH: lower it.' };
}
// ---------- 5 Tree Farm: shifts of demand or supply (2.2, 2.3, 2.5) ----------
export const SHIFT_STORIES = [
  ['It is 26 December. Nobody wants a Christmas tree any more.', 'D', 'L'],
  ['A very cold winter kills many young fir trees on the farms.', 'S', 'L'],
  ['A new machine plants and cuts trees twice as fast.', 'S', 'R'],
  ['A TV star puts real Christmas trees in every room, and real trees become the fashion.', 'D', 'R'],
  ['The price of plastic Christmas trees (a substitute) doubles.', 'D', 'R'],
  ['The wages of tree-farm workers rise sharply.', 'S', 'L'],
  ['The government gives tree farmers a subsidy for every tree they grow.', 'S', 'R'],
  ['Families have less income this year, and real trees are a luxury.', 'D', 'L'],
  ['Christmas lights (a complement) become much cheaper.', 'D', 'R'],
  ['A tax is put on every tree sold by the farms.', 'S', 'L']
];
function shiftQ(r) {
  const [story, curve, dir] = pick(SHIFT_STORIES, r);
  const price = curve === 'D' ? (dir === 'R' ? 'up' : 'down') : (dir === 'R' ? 'down' : 'up'), qty = dir === 'R' ? 'up' : 'down';
  return { id: 'shift', story, curve, dir, price, qty, unit: curve === 'D' ? '2.2' : '2.3', kc: [curve === 'D' ? 'demand-causes' : 'supply-causes', 'price-chain', 'inside-outside'],
    hint: 'Ask: does this change the BUYERS (demand) or the SELLERS and their costs (supply)? More = shift right, less = shift left.' };
}
// ---------- 6 Toy Shop: PED and total revenue (2.6) ----------
const TOYS = ['teddy bears', 'Christmas crackers', 'gingerbread houses', 'Christmas jumpers', 'advent calendars', 'toy trains'];
const PED_SETS = [[10, -2], [20, -0.5], [10, -0.4], [20, -1.5], [25, -0.4], [10, -3], [20, -0.25], [25, -2], [50, -0.2], [10, -1.5]];
function toyQ(r) {
  const good = pick(TOYS, r), [pct, ped] = pick(PED_SETS, r), up = r() < 0.5, P0 = pick([100, 200, 300, 400], r), Q0 = pick([100, 200, 400], r);
  const P1 = P0 * (1 + (up ? pct : -pct) / 100), qPct = ped * (up ? pct : -pct), Q1 = Math.round(Q0 * (1 + qPct / 100));
  const rev = P1 * Q1 > P0 * Q0 ? 'rise' : P1 * Q1 < P0 * Q0 ? 'fall' : 'same';
  return { id: 'toyshop', good, P0, P1, Q0, Q1, ped, rev, unit: '2.6', kc: ['pct-change', 'ped-calc', 'ped-revenue'],
    hint: '% change = (new − old) ÷ old × 100. PED = % change in quantity demanded ÷ % change in price. Inelastic (between 0 and −1): price and revenue move the same way.' };
}
// ---------- 7 Gingerbread Bakery: spot Grumble's mistake (Units 1–2) ----------
export const MISTAKES = [
  { kc: ['supply-causes', 'price-chain'], unit: '2.3', lines: ['Cocoa is used to make hot chocolate.', 'When cocoa costs more, hot chocolate costs more to make.', 'So the demand for hot chocolate falls: the demand curve shifts left.', 'The price of hot chocolate rises.'], bad: 2,
    fixes: ['So the supply of hot chocolate falls: the supply curve shifts left.', 'So the supply of hot chocolate rises: the supply curve shifts right.', 'So the quantity demanded of hot chocolate rises.'], fix: 0 },
  { kc: ['opp-cost', 'next-best'], unit: '1.3', lines: ['Mai has 200,000 VND to spend.', 'She can buy a Christmas jumper, a concert ticket or a book.', 'She likes the jumper best, then the ticket, then the book. She buys the jumper.', 'Her opportunity cost is the concert ticket AND the book.'], bad: 3,
    fixes: ['Her opportunity cost is the jumper.', 'Her opportunity cost is only the concert ticket: her next best choice.', 'She has no opportunity cost because she spent all her money.'], fix: 1 },
  { kc: ['factors', 'money-capital'], unit: '1.2', lines: ['The elves’ work is labour.', 'The snowy land under the workshop is land.', 'The money in Santa’s bank account is capital.', 'Santa, who organises the business and takes the risk, is enterprise.'], bad: 2,
    fixes: ['The money is land, because it comes from the bank.', 'The money is not a factor of production; capital is man-made goods like the toy machines.', 'The money is enterprise, because Santa owns it.'], fix: 1 },
  { kc: ['ppc-points', 'ppc-shift'], unit: '1.4', lines: ['A point inside the PPC means some elves have no work.', 'A point on the PPC means all resources are used.', 'A point outside the PPC can be made today if the elves work harder.', 'New machines could shift the PPC outwards.'], bad: 2,
    fixes: ['A point outside the PPC cannot be made with today’s resources and technology.', 'A point outside the PPC means resources are wasted.', 'A point outside the PPC is the most efficient point.'], fix: 0 },
  { kc: ['shortage-surplus', 'equilibrium'], unit: '2.4', lines: ['At 10,000 VND, 80 people want a gingerbread man.', 'The bakery has made only 30.', 'This is a surplus of 50 gingerbread men.', 'The bakery will raise the price until demand equals supply.'], bad: 2,
    fixes: ['This is a shortage of 50 gingerbread men.', 'This is a surplus of 80 gingerbread men.', 'This is the equilibrium.'], fix: 0 },
  { kc: ['inside-outside', 'ext-con'], unit: '2.2', lines: ['The price of Christmas cookies falls from 20,000 to 15,000 VND.', 'The demand curve for cookies shifts to the right.', 'People buy more cookies at the lower price.', 'A change in a good’s own price does not shift its demand curve.'], bad: 1,
    fixes: ['The supply curve for cookies shifts to the left.', 'There is a movement down along the demand curve: an extension in demand.', 'The demand curve for cookies shifts to the left.'], fix: 1 },
  { kc: ['ped-revenue', 'ped-values'], unit: '2.6', lines: ['Demand for turkeys at Christmas is price inelastic.', 'The shop raises the price of turkeys by 10%.', 'The quantity of turkeys sold falls by less than 10%.', 'So the shop’s total revenue falls.'], bad: 3,
    fixes: ['So the shop’s total revenue rises.', 'So the shop’s total revenue stays the same.', 'So the shop sells more turkeys.'], fix: 0 },
  { kc: ['eff-demand', 'market-demand'], unit: '2.2', lines: ['Tuan wants a new games console for Christmas.', 'He has no money, and nobody will buy it for him.', 'So he is part of the market demand for consoles.', 'Market demand adds up what all buyers are willing and able to buy.'], bad: 2,
    fixes: ['So he is part of the market supply of consoles.', 'So he is not part of the market demand: wanting is not enough, he must be able to pay.', 'So the demand curve for consoles shifts right.'], fix: 1 },
  { kc: ['scarcity', 'three-q'], unit: '1.1', lines: ['Children want more and more presents every year.', 'Santa has only so many elves, so much wood and so much time.', 'So scarcity is only a problem for poor countries.', 'Every economy must decide what to make, how to make it and who gets it.'], bad: 2,
    fixes: ['So Santa does not face scarcity.', 'So Santa faces scarcity and must choose what to make.', 'So Santa can make every present that is wanted.'], fix: 1 }
];
function mistakeQ(r) {
  const k = Math.floor(r() * MISTAKES.length), m = MISTAKES[k];
  return { id: 'mistake', set: k, lines: m.lines, bad: m.bad, fixes: m.fixes, fix: m.fix, unit: m.unit, kc: m.kc,
    hint: 'Read each line and ask: is this what the textbook says? Grumble changed exactly one line.' };
}
// ---------- 8 Santa's Library: a crossword of key words (Units 1–2) ----------
export const GLOSSARY = [
  ['SCARCITY', 'Limited resources, unlimited wants'], ['LAND', 'Gifts of nature, such as forests and fields'], ['LABOUR', 'Human work and effort'], ['CAPITAL', 'Man-made goods used to make other goods'],
  ['ENTERPRISE', 'Organising the other factors and taking risks'], ['DEMAND', 'Willing and able to buy'], ['SUPPLY', 'Willing and able to sell'], ['SHORTAGE', 'Demand is greater than supply'],
  ['SURPLUS', 'Supply is greater than demand'], ['EQUILIBRIUM', 'The price where demand equals supply'], ['MARKET', 'Where buyers and sellers meet'], ['WAGES', 'The reward for labour'],
  ['PROFIT', 'The reward for enterprise'], ['RENT', 'The reward for land'], ['INTEREST', 'The reward for capital'], ['CHOICE', 'Scarcity means we must make one'],
  ['ELASTIC', 'Demand that reacts a lot to a price change'], ['SUBSTITUTE', 'A good used instead of another'], ['PRICE', 'What a buyer pays for a good'], ['GOODS', 'Things you can touch, such as toys']
];
export const CROSS_WORDS = 6;
function crossQ(seed) {
  const pz = makeCrossword(GLOSSARY.map(([w, def]) => ({ w, def })), CROSS_WORDS, 11, seed);
  return { id: 'cross', w: pz.w, h: pz.h, grid: pz.grid, words: pz.words.map(p => ({ n: p.n, id: p.id, dir: p.dir, x: p.x, y: p.y, a: p.a, def: p.def })),
    unit: '1–2', kc: ['scarcity', 'factors', 'equilibrium'], hint: 'Start with the shortest words, then use their letters for the words that cross them.' };
}

// ---------- the crossword maker (from Checkpoint Quest's Word Crossword, js/crossword.js) ----------
function lcg(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const shuf = (a, r) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function attempt(words, want, max, r) {
  const cells = new Map(), key = (x, y) => x + ',' + y, placed = [];
  let box = { x0: 0, y0: 0, x1: -1, y1: -1 };
  const at = (x, y) => cells.get(key(x, y));
  const fits = (a, x, y, dx, dy) => {
    let cross = 0;
    if (at(x - dx, y - dy) || at(x + dx * a.length, y + dy * a.length)) return -1;
    for (let i = 0; i < a.length; i++) {
      const cx = x + dx * i, cy = y + dy * i, c = at(cx, cy);
      if (c) { if (c.ch !== a[i] || c[dx ? 'h' : 'v']) return -1; cross++; continue; }
      if (at(cx + dy, cy + dx) || at(cx - dy, cy - dx)) return -1;
    }
    const nx0 = Math.min(box.x0, x), ny0 = Math.min(box.y0, y), nx1 = Math.max(box.x1, x + dx * (a.length - 1)), ny1 = Math.max(box.y1, y + dy * (a.length - 1));
    if (nx1 - nx0 + 1 > max || ny1 - ny0 + 1 > max) return -1;
    return cross;
  };
  const put = (it, x, y, dx, dy) => {
    for (let i = 0; i < it.a.length; i++) { const k = key(x + dx * i, y + dy * i), c = cells.get(k) || { ch: it.a[i] }; c[dx ? 'h' : 'v'] = true; cells.set(k, c); }
    box = placed.length ? { x0: Math.min(box.x0, x), y0: Math.min(box.y0, y), x1: Math.max(box.x1, x + dx * (it.a.length - 1)), y1: Math.max(box.y1, y + dy * (it.a.length - 1)) }
      : { x0: x, y0: y, x1: x + dx * (it.a.length - 1), y1: y + dy * (it.a.length - 1) };
    placed.push({ ...it, x, y, dir: dx ? 'across' : 'down' });
  };
  const list = words.map(w => ({ ...w, a: w.w.toUpperCase().replace(/[^A-Z]/g, '') })).filter(w => w.a.length <= max);
  const order = shuf(list, r).sort((p, q) => Math.round(q.a.length / 3) - Math.round(p.a.length / 3));
  put(order[0], 0, 0, 1, 0);
  let rest = order.slice(1), crosses = 0;
  for (let pass = 0; pass < 2 && placed.length < want; pass++) {
    const left = [];
    for (const it of rest) {
      if (placed.length >= want) break;
      let best = null;
      for (const p of placed) for (let i = 0; i < p.a.length; i++) for (let j = 0; j < it.a.length; j++) {
        if (p.a[i] !== it.a[j]) continue;
        const across = p.dir === 'down', dx = across ? 1 : 0, dy = across ? 0 : 1;
        const x = (across ? p.x : p.x + i) - dx * j, y = (across ? p.y + i : p.y) - dy * j, c = fits(it.a, x, y, dx, dy);
        if (c > 0 && (!best || c + r() * 0.5 > best.c)) best = { x, y, dx, dy, c };
      }
      if (best) { put(it, best.x, best.y, best.dx, best.dy); crosses += best.c; } else left.push(it);
    }
    rest = left;
  }
  return { placed, box, cross: crosses };
}
export function makeCrossword(words, want = 6, max = 11, seed = 1) {
  const r = lcg(seed);
  let best = null;
  for (let t = 0; t < 120; t++) {
    const g = attempt(shuf(words, r).slice(0, want + 6), want, max, r), w = g.box.x1 - g.box.x0 + 1, h = g.box.y1 - g.box.y0 + 1;
    const score = g.placed.length * 1000 + g.cross * 40 - Math.abs(w - h) * 10 - w * h * 2;
    if (!best || score > best.score) best = { ...g, score, w, h };
    if (best.placed.length >= want && t > 60) break;
  }
  const W = best.placed.map(p => ({ ...p, x: p.x - best.box.x0, y: p.y - best.box.y0 }));
  const starts = [...new Set(W.map(p => p.y * 100 + p.x))].sort((a, b) => a - b);
  W.forEach(p => { p.n = starts.indexOf(p.y * 100 + p.x) + 1; p.id = p.n + (p.dir === 'across' ? 'a' : 'd'); });
  W.sort((a, b) => (a.dir === b.dir ? a.n - b.n : a.dir === 'across' ? -1 : 1));
  const grid = Array.from({ length: best.h }, () => Array(best.w).fill(null));
  W.forEach(p => { for (let i = 0; i < p.a.length; i++) grid[p.y + (p.dir === 'down' ? i : 0)][p.x + (p.dir === 'across' ? i : 0)] = p.a[i]; });
  return { w: best.w, h: best.h, grid, words: W };
}
export const cellsOf = p => Array.from({ length: p.a.length }, (_, i) => [p.x + (p.dir === 'across' ? i : 0), p.y + (p.dir === 'down' ? i : 0)]);

// ---------- one stage's question and its check ----------
const memo = new Map();
export function xmasQ(i, seed) {
  const k = i + ':' + seed;
  if (memo.has(k)) return memo.get(k);
  const id = XMAS_STATIONS[i].id, r = rngOf(seed);
  const q = id === 'ppc' ? ppcQ(r) : id === 'drop' ? dropQ(seed) : id === 'riddle' ? riddleQ(seed) : id === 'price' ? priceQ(r) : id === 'shift' ? shiftQ(r)
    : id === 'toyshop' ? toyQ(r) : id === 'mistake' ? mistakeQ(r) : crossQ(seed);
  if (q.unitS) { q.unit = q.unitS; delete q.unitS; }
  if (memo.size > 600) memo.clear();
  memo.set(k, q); return q;
}
/** Is a team's answer to stage q right? (The games only send an answer once the student has finished them.) */
export function xmasCheck(q, a) {
  if (!q || a == null || typeof a !== 'object') return false;
  if (q.id === 'ppc') return +a.k === q.want && +a.oc === q.oc;
  if (q.id === 'drop') return sameList(a.sorted, q.items.map(x => x.k));
  if (q.id === 'riddle') return sameList(a.words, q.words.map(x => x.w));
  if (q.id === 'price') return +a.p === q.eq;
  if (q.id === 'shift') return a.curve === q.curve && a.dir === q.dir && a.price === q.price && a.qty === q.qty;
  if (q.id === 'toyshop') return markNumber(String(a.ped), q.ped, 0.05).ok && a.rev === q.rev;
  if (q.id === 'mistake') return +a.bad === q.bad && +a.fix === q.fix;
  if (q.id === 'cross') return sameList([...(a.words || [])].sort(), q.words.map(w => w.a).sort());
  return false;
}
