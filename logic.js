// Pure game rules. No DOM, no three.js, so it can be tested with plain Node.
// Tweak the numbers in CONFIG and TYPES to playtest different balances.

export const CONFIG = {
  size: 7,          // board is size x size
  rounds: 12,       // game ends after this many rounds, or when the board is full
  startCoins: 2,    // coins each player starts with
  foundingFee: 1,   // coins to START a new cluster of a producer tile (joining is free)
  workCoins: 1,     // the always-available fallback action
  monumentCrowns: 2,// crowns a monument adds to every cluster it touches
  crownOdds: [1, 1, 1], // relative chance a producer tile hides 0, 1 or 2 crowns
};

// Producer tiles hold cubes. A drained tile flips to its crown side.
// Effect tiles do something when placed (market) or at scoring (monument).
export const TYPES = {
  clay: { name: 'Clay pit', produces: 'clay', stack: 2, cost: {}, blurb: 'Holds clay' },
  kiln: { name: 'Kiln', produces: 'brick', stack: 2, cost: { clay: 3 }, blurb: 'Holds brick' },
  market: { name: 'Market', effect: 'market', cost: { clay: 2 }, blurb: '+2 coins, +1 per neighbour' },
  monument: { name: 'Monument', effect: 'monument', cost: { brick: 3, coins: 2 }, blurb: '+2 crowns to each cluster it touches' },
};

export const RES_TILE = { clay: 'clay', brick: 'kiln' };   // which tile type holds which resource
export const ORDER = ['clay', 'kiln', 'market', 'monument'];

export function rollCrowns(rand = Math.random) {
  const w = CONFIG.crownOdds, total = w.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let k = 0; k < w.length; k++) if ((r -= w[k]) < 0) return k;
  return w.length - 1;
}
const nextTiles = () => ({ clay: rollCrowns(), kiln: rollCrowns() });

// copy: 'lowest' or 'highest', the stack a joining tile copies
// reveal: 'revealed' (crown count shows when a tile is drained) or 'hidden' (until the end)
export function newGame(n, copy = 'lowest', reveal = 'revealed') {
  const players = [];
  for (let p = 0; p < n; p++) players.push({ coins: CONFIG.startCoins, next: nextTiles() });
  return {
    n, players, copy, reveal,
    cells: Array(CONFIG.size * CONFIG.size).fill(null),
    turn: 0, round: 1, over: false,
    log: ['Game started. Player 1 goes first.'],
  };
}

export const xy = i => [i % CONFIG.size, Math.floor(i / CONFIG.size)];

export function neighbours(i) {
  const s = CONFIG.size, [x, y] = xy(i), out = [];
  if (x > 0) out.push(i - 1);
  if (x < s - 1) out.push(i + 1);
  if (y > 0) out.push(i - s);
  if (y < s - 1) out.push(i + s);
  return out;
}

// All tiles orthogonally connected to i with the same type (crowned tiles included)
export function clusterOf(st, i) {
  const c = st.cells[i];
  if (!c) return [];
  const seen = new Set([i]), stack = [i];
  while (stack.length) {
    const j = stack.pop();
    for (const k of neighbours(j)) {
      const d = st.cells[k];
      if (d && d.type === c.type && !seen.has(k)) { seen.add(k); stack.push(k); }
    }
  }
  return [...seen];
}

export const cubesIn = (st, cells) => cells.reduce((s, j) => s + (st.cells[j].cubes || 0), 0);

// Clusters holding `res` that touch empty cell i, merged into one list of tiles
export function touchingSupply(st, i, res) {
  const t = RES_TILE[res], set = new Set();
  for (const k of neighbours(i)) {
    const d = st.cells[k];
    if (d && d.type === t) clusterOf(st, k).forEach(j => set.add(j));
  }
  const cells = [...set];
  return { cells, cubes: cubesIn(st, cells) };
}

const cubeCosts = type => Object.entries(TYPES[type].cost).filter(([k]) => k !== 'coins');

// What happens if the current player puts `type` on cell i
export function preview(st, type, i) {
  const T = TYPES[type], p = st.players[st.turn];
  if (st.over) return { ok: false, reason: 'The game is over' };
  if (st.cells[i]) return { ok: false, reason: 'That space is taken' };
  for (const [res, amt] of cubeCosts(type)) {
    if (touchingSupply(st, i, res).cubes < amt)
      return { ok: false, reason: `Must touch ${res === 'clay' ? 'clay pits' : 'kilns'} holding ${amt} ${res}` };
  }
  let coinCost = T.cost.coins || 0, founding = false, cubes = 0, joined = [];
  if (T.produces) {
    const set = new Set();
    for (const k of neighbours(i)) {
      const d = st.cells[k];
      if (d && d.type === type) clusterOf(st, k).forEach(j => set.add(j));
    }
    joined = [...set];
    founding = joined.length === 0;
    if (founding) { coinCost += CONFIG.foundingFee; cubes = T.stack; }
    else cubes = (st.copy === 'highest' ? Math.max : Math.min)(...joined.map(j => st.cells[j].crown ? 0 : st.cells[j].cubes));
  }
  if (p.coins < coinCost) return { ok: false, reason: `Needs ${coinCost} coin${coinCost > 1 ? 's' : ''}` };
  const nb = neighbours(i).filter(k => st.cells[k]);
  return { ok: true, founding, cubes, joined, coinCost, neighbours: nb, cubeCosts: cubeCosts(type) };
}

// Can the current player place this type anywhere? (for enabling buttons)
export function anywhere(st, type) {
  let reason = 'No legal space';
  for (let i = 0; i < st.cells.length; i++) {
    if (st.cells[i]) continue;
    const pv = preview(st, type, i);
    if (pv.ok) return { ok: true };
    reason = pv.reason;
  }
  return { ok: false, reason };
}

// Pick cubes automatically from the supply touching cell i: own tiles first, then emptiest
export function autoPay(st, i, res, amt) {
  const { cells, cubes } = touchingSupply(st, i, res);
  if (cubes < amt) return null;
  const me = st.turn;
  const tiles = cells.filter(j => st.cells[j].cubes > 0).sort((a, b) => {
    const A = st.cells[a], B = st.cells[b];
    return (A.owner === me ? 0 : 1) - (B.owner === me ? 0 : 1) || A.cubes - B.cubes;
  });
  const pay = [];
  for (const j of tiles) for (let k = 0; k < st.cells[j].cubes && pay.length < amt; k++) pay.push(j);
  return pay;
}

// payment: { clay: [cellIdx, ...], brick: [...] } one entry per cube taken
export function validPayment(st, type, i, payment) {
  for (const [res, amt] of cubeCosts(type)) {
    const list = payment[res] || [];
    if (list.length !== amt) return false;
    const ok = new Set(touchingSupply(st, i, res).cells), count = {};
    for (const j of list) {
      if (!ok.has(j)) return false;
      count[j] = (count[j] || 0) + 1;
      if (count[j] > st.cells[j].cubes) return false;
    }
  }
  return true;
}

// Mutates st. Returns a list of events the renderer animates in order.
export function place(st, type, i, payment = {}) {
  const pv = preview(st, type, i);
  if (!pv.ok) throw new Error(pv.reason);
  if (!validPayment(st, type, i, payment)) throw new Error('Invalid payment');
  const T = TYPES[type], me = st.turn, P = st.players, ev = [];
  const name = p => `Player ${p + 1}`;

  // 1. take cubes; a drained tile flips to its crown side
  for (const [res] of pv.cubeCosts) {
    const per = {};
    for (const j of payment[res]) per[j] = (per[j] || 0) + 1;
    for (const [j, n] of Object.entries(per)) {
      const c = st.cells[j];
      c.cubes -= n;
      ev.push({ kind: 'take', i: +j, n, res });
      if (c.cubes === 0) { c.crown = true; ev.push({ kind: 'crown', i: +j, owner: c.owner }); }
    }
  }
  // 2. coins
  if (pv.coinCost) { P[me].coins -= pv.coinCost; ev.push({ kind: 'coins', p: me, n: -pv.coinCost, i }); }

  // 3. place tile (a tile placed with 0 cubes stays face up: crowns only come from use)
  const tile = { type, owner: me, cubes: 0, crown: false };
  if (T.produces) {                     // the crown side the owner peeked at
    P[me].next ||= nextTiles();
    tile.value = P[me].next[type];
    P[me].next[type] = rollCrowns();
  }
  st.cells[i] = tile;
  ev.push({ kind: 'place', i });

  // 4. production or effect
  if (T.produces) {
    st.cells[i].cubes = pv.cubes;
    if (pv.cubes > 0) ev.push({ kind: 'cubes', i, n: pv.cubes, res: T.produces });
    st.log.unshift(pv.founding
      ? `${name(me)} started a ${T.produces} cluster: ${pv.cubes} ${T.produces}`
      : `${name(me)} joined a ${T.produces} cluster: ${pv.cubes ? pv.cubes + ' ' + T.produces : 'no cubes, for the crowns'}`);
  } else if (T.effect === 'market') {
    const gain = 2 + pv.neighbours.length;
    P[me].coins += gain;
    ev.push({ kind: 'coins', p: me, n: gain, i });
    st.log.unshift(`${name(me)} built a market: +${gain} coins`);
  } else {
    st.log.unshift(`${name(me)} raised a monument: +${CONFIG.monumentCrowns} crowns next to it`);
  }
  endTurn(st, ev);
  return ev;
}

export function work(st) {
  const me = st.turn;
  st.players[me].coins += CONFIG.workCoins;
  st.log.unshift(`Player ${me + 1} worked: +${CONFIG.workCoins} coin`);
  const ev = [{ kind: 'coins', p: me, n: CONFIG.workCoins }];
  endTurn(st, ev);
  return ev;
}

function finish(st, ev) {
  st.over = true;
  if (st.reveal === 'hidden') { st.revealed = true; ev.push({ kind: 'reveal' }); }
  ev.push({ kind: 'over' });
}

function endTurn(st, ev) {
  if (!st.cells.includes(null)) return finish(st, ev);
  st.turn = (st.turn + 1) % st.n;
  if (st.turn === 0) {
    if (st.round >= CONFIG.rounds) return finish(st, ev);
    st.round++;
  }
  ev.push({ kind: 'next', p: st.turn });
}

const crownValue = c => (c.value ?? 1);

// Every producer cluster with its crowns: drained tiles + monuments touching it.
// known = crowns everyone can see; hidden = drained tiles whose count is still face down
export function clusters(st) {
  const seen = new Set(), out = [];
  st.cells.forEach((c, i) => {
    if (!c || !TYPES[c.type].produces || seen.has(i)) return;
    const cells = clusterOf(st, i);
    cells.forEach(j => seen.add(j));
    const mons = new Set();
    for (const j of cells) for (const k of neighbours(j)) if (st.cells[k]?.type === 'monument') mons.add(k);
    const drained = cells.filter(j => st.cells[j].crown);
    const fromTiles = drained.reduce((s, j) => s + crownValue(st.cells[j]), 0);
    const monCrowns = mons.size * CONFIG.monumentCrowns;
    const hiddenMode = st.reveal === 'hidden' && !st.revealed;
    const crowns = fromTiles + monCrowns;
    const known = hiddenMode ? monCrowns : crowns;
    const hidden = hiddenMode ? drained.length : 0;
    const owned = Array(st.n).fill(0);
    cells.forEach(j => owned[st.cells[j].owner]++);
    out.push({ type: c.type, cells, crowns, known, hidden, owned });
  });
  return out;
}

// Kingdomino-style: each cluster scores (your tiles in it) x (crowns in it) for every player
// knownOnly: count only crowns that are face up for everyone
export function score(st, knownOnly = false) {
  const total = Array(st.n).fill(0);
  for (const cl of clusters(st)) cl.owned.forEach((t, p) => { total[p] += t * (knownOnly ? cl.known : cl.crowns); });
  return total;
}

export function ranking(st) {
  const s = score(st);
  return st.players.map((p, i) => ({ i, coins: p.coins, score: s[i] }))
    .sort((a, b) => b.score - a.score || b.coins - a.coins);
}
