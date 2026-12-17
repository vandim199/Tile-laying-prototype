// Pure game rules. No DOM, no three.js — so it can be tested with plain Node.
// Tweak the numbers in CONFIG and TYPES to playtest different balances.

export const CONFIG = {
  size: 7,          // board is size x size
  startCoins: 2,    // coins each player starts with
  foundingFee: 1,   // extra coins to START a new cluster of a producer tile (joining is free)
  workCoins: 1,     // the always-available fallback action
  vpTarget: 15,     // reaching this triggers the last round
  clusterCap: 0,    // max tiles per cluster; 0 = no cap
};

// Producer tiles carry cubes. Spent from one cluster; empty tiles flip and score for their owner.
// Effect tiles do something once when placed.
export const TYPES = {
  clay: {
    name: 'Clay pit', produces: 'clay', stack: 2, flipVP: 1, cost: {},
    blurb: 'Makes 2 clay',
  },
  kiln: {
    name: 'Kiln', produces: 'brick', stack: 2, flipVP: 2, cost: { clay: 3 },
    blurb: 'Makes 2 brick',
  },
  market: {
    name: 'Market', effect: 'market', cost: { clay: 2 },
    blurb: '+2 coins, +1 per neighbour. Their owners +1 coin',
  },
  monument: {
    name: 'Monument', effect: 'monument', vp: 5, cost: { brick: 3, coins: 2 },
    blurb: '+5 points. Neighbours\u2019 owners +1 point',
  },
};

// Which tile type stores which resource
export const RES_TILE = { clay: 'clay', brick: 'kiln' };
export const ORDER = ['clay', 'kiln', 'market', 'monument'];

export function newGame(n) {
  const players = [];
  for (let p = 0; p < n; p++) players.push({ coins: CONFIG.startCoins, vp: 0 });
  return {
    n, players,
    cells: Array(CONFIG.size * CONFIG.size).fill(null),
    turn: 0, round: 1, lastRound: false, over: false,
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

// All tiles orthogonally connected to i with the same type (flipped tiles included)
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

// Stack value used by "copy the lowest stack": flipped tiles count as their printed stack
const stackValue = c => (c.flipped ? TYPES[c.type].stack : c.cubes);

export const cubesIn = (st, cluster) => cluster.reduce((s, j) => s + (st.cells[j].cubes || 0), 0);

// Distinct clusters of the tile type that stores `res`, each with how many cubes it holds
export function clustersFor(st, res) {
  const t = RES_TILE[res], seen = new Set(), out = [];
  st.cells.forEach((c, i) => {
    if (!c || c.type !== t || seen.has(i)) return;
    const cl = clusterOf(st, i);
    cl.forEach(j => seen.add(j));
    out.push({ cells: cl, cubes: cubesIn(st, cl) });
  });
  return out;
}

const cubeCosts = type => Object.entries(TYPES[type].cost).filter(([k]) => k !== 'coins');

// Can the current player buy this tile type at all (ignoring where it goes)?
export function affordability(st, type) {
  const T = TYPES[type], p = st.players[st.turn];
  const coins = T.cost.coins || 0;
  if (p.coins < coins) return { ok: false, reason: `Needs ${coins} coins` };
  for (const [res, amt] of cubeCosts(type)) {
    if (!clustersFor(st, res).some(c => c.cubes >= amt))
      return { ok: false, reason: `Needs ${amt} ${res} in one cluster` };
  }
  if (!st.cells.includes(null)) return { ok: false, reason: 'Board is full' };
  return { ok: true };
}

// What happens if the current player puts `type` on cell i
export function preview(st, type, i) {
  const T = TYPES[type], p = st.players[st.turn];
  if (st.cells[i]) return { ok: false, reason: 'That space is taken' };
  const a = affordability(st, type);
  if (!a.ok) return a;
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
    else cubes = Math.min(...joined.map(j => stackValue(st.cells[j])));
    if (CONFIG.clusterCap && joined.length + 1 > CONFIG.clusterCap)
      return { ok: false, reason: `Clusters are capped at ${CONFIG.clusterCap}` };
  }
  if (p.coins < coinCost)
    return { ok: false, reason: `Starting a cluster costs ${coinCost} coin${coinCost > 1 ? 's' : ''}` };
  const nb = neighbours(i).filter(k => st.cells[k]);
  return { ok: true, founding, cubes, joined, coinCost, neighbours: nb, cubeCosts: cubeCosts(type) };
}

// Pick cubes automatically: smallest cluster that can pay, own tiles first, then emptiest tiles
export function autoPay(st, res, amt) {
  const options = clustersFor(st, res).filter(c => c.cubes >= amt).sort((a, b) => a.cubes - b.cubes);
  if (!options.length) return null;
  const me = st.turn;
  const tiles = options[0].cells.filter(j => st.cells[j].cubes > 0).sort((a, b) => {
    const A = st.cells[a], B = st.cells[b];
    return (A.owner === me ? 0 : 1) - (B.owner === me ? 0 : 1) || A.cubes - B.cubes;
  });
  const pay = [];
  for (const j of tiles) {
    for (let k = 0; k < st.cells[j].cubes && pay.length < amt; k++) pay.push(j);
    if (pay.length === amt) break;
  }
  return pay;
}

// payment: { clay: [cellIdx, cellIdx, ...], brick: [...] } one entry per cube taken
export function validPayment(st, type, payment) {
  for (const [res, amt] of cubeCosts(type)) {
    const list = payment[res] || [];
    if (list.length !== amt) return false;
    const t = RES_TILE[res], cl = new Set(clusterOf(st, list[0]));
    const count = {};
    for (const j of list) {
      const c = st.cells[j];
      if (!c || c.type !== t || !cl.has(j)) return false;
      count[j] = (count[j] || 0) + 1;
      if (count[j] > c.cubes) return false;
    }
  }
  return true;
}

// Mutates st. Returns a list of events the renderer animates in order.
export function place(st, type, i, payment = {}) {
  const pv = preview(st, type, i);
  if (!pv.ok) throw new Error(pv.reason);
  if (!validPayment(st, type, payment)) throw new Error('Invalid payment');
  const T = TYPES[type], me = st.turn, P = st.players, ev = [];
  const name = p => `Player ${p + 1}`;

  // 1. take cubes, flip emptied tiles
  for (const [res] of pv.cubeCosts) {
    const per = {};
    for (const j of payment[res]) per[j] = (per[j] || 0) + 1;
    for (const [j, n] of Object.entries(per)) {
      const c = st.cells[j];
      c.cubes -= n;
      ev.push({ kind: 'take', i: +j, n, res });
      if (c.cubes === 0) {
        c.flipped = true;
        const vp = TYPES[c.type].flipVP;
        P[c.owner].vp += vp;
        ev.push({ kind: 'flip', i: +j, owner: c.owner, vp });
        if (c.owner !== me) st.log.unshift(`${name(c.owner)}\u2019s ${TYPES[c.type].name.toLowerCase()} emptied: +${vp} point${vp > 1 ? 's' : ''}`);
      }
    }
  }
  // 2. coins
  if (pv.coinCost) { P[me].coins -= pv.coinCost; ev.push({ kind: 'coins', p: me, n: -pv.coinCost, i }); }

  // 3. place tile
  st.cells[i] = { type, owner: me, cubes: 0, flipped: false };
  ev.push({ kind: 'place', i });

  // 4. production or effect
  if (T.produces) {
    st.cells[i].cubes = pv.cubes;
    if (pv.cubes > 0) ev.push({ kind: 'cubes', i, n: pv.cubes, res: T.produces });
    if (pv.cubes === 0) {             // copied an empty stack: it is spent on arrival
      st.cells[i].flipped = true;
      P[me].vp += T.flipVP;
      ev.push({ kind: 'flip', i, owner: me, vp: T.flipVP });
    }
    st.log.unshift(pv.founding
      ? `${name(me)} started a ${T.produces} cluster: ${pv.cubes} ${T.produces}`
      : `${name(me)} joined a ${T.produces} cluster: ${pv.cubes} ${T.produces}`);
  } else if (T.effect === 'market') {
    const gain = 2 + pv.neighbours.length;
    P[me].coins += gain;
    ev.push({ kind: 'coins', p: me, n: gain, i });
    for (const k of pv.neighbours) {
      const o = st.cells[k].owner;
      if (o !== me) { P[o].coins += 1; ev.push({ kind: 'coins', p: o, n: 1, i: k }); }
    }
    st.log.unshift(`${name(me)} built a market: +${gain} coins`);
  } else if (T.effect === 'monument') {
    P[me].vp += T.vp;
    ev.push({ kind: 'vp', p: me, n: T.vp, i });
    for (const k of pv.neighbours) {
      const o = st.cells[k].owner;
      if (o !== me) { P[o].vp += 1; ev.push({ kind: 'vp', p: o, n: 1, i: k }); }
    }
    st.log.unshift(`${name(me)} raised a monument: +${T.vp} points`);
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

function endTurn(st, ev) {
  if (!st.lastRound && st.players.some(p => p.vp >= CONFIG.vpTarget)) {
    st.lastRound = true;
    st.log.unshift(`Someone reached ${CONFIG.vpTarget} points: this is the last round`);
  }
  if (!st.cells.includes(null)) { st.over = true; ev.push({ kind: 'over' }); return; }
  st.turn = (st.turn + 1) % st.n;
  if (st.turn === 0) {
    if (st.lastRound) { st.over = true; ev.push({ kind: 'over' }); return; }
    st.round++;
  }
  ev.push({ kind: 'next', p: st.turn });
}

export function ranking(st) {
  return st.players.map((p, i) => ({ i, ...p }))
    .sort((a, b) => b.vp - a.vp || b.coins - a.coins);
}
