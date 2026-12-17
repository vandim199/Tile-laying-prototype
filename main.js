import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as L from './logic.js';

const S = L.CONFIG.size;
const PCOL = ['#3a7bd5', '#e0569b', '#3aa76d', '#9a62e0'];
const TCOL = { clay: '#c06a3b', kiln: '#57504b', market: '#d9a72a', monument: '#c2bba9' };
const RCOL = { clay: '#e08a4f', brick: '#a3302a' };
const TILE_W = 0.9, TILE_H = 0.18, CUBE = 0.24;
const $ = id => document.getElementById(id);

// ---------- state ----------
let st = null;                 // game state (plain JSON, from logic.js)
let mode = 'setup';            // setup | idle | place | pay | anim
let selType = null, pvCell = null, pvInfo = null, pay = null;

// ---------- three.js scene ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enablePan: false, enableDamping: true, minPolarAngle: 0.3, maxPolarAngle: 1.2, minDistance: 5, maxDistance: 26 });

scene.add(new THREE.HemisphereLight('#fff4e0', '#3a2c22', 1.4));
const sun = new THREE.DirectionalLight('#ffe9c9', 2.2);
sun.position.set(4, 10, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });
sun.shadow.bias = -0.0005;
scene.add(sun);

const cellPos = i => { const [x, y] = L.xy(i); return new THREE.Vector3(x - (S - 1) / 2, 0, y - (S - 1) / 2); };

// board
const slab = new THREE.Mesh(new THREE.BoxGeometry(S + 0.7, 0.4, S + 0.7), new THREE.MeshStandardMaterial({ color: '#8a5d3b', roughness: 0.8 }));
slab.position.y = -0.2; slab.receiveShadow = true; scene.add(slab);
const cellGeo = new THREE.PlaneGeometry(0.95, 0.95);
const cells = [];
for (let i = 0; i < S * S; i++) {
  const m = new THREE.Mesh(cellGeo, new THREE.MeshStandardMaterial({ color: '#e6d6b4', roughness: 0.95 }));
  m.rotation.x = -Math.PI / 2;
  m.position.copy(cellPos(i)).setY(0.002);
  m.receiveShadow = true;
  m.userData.cell = i;
  scene.add(m); cells.push(m);
}

// ---------- tile textures ----------
const texCache = {};
function shade(hex, f) {
  const c = new THREE.Color(hex);
  return '#' + (f < 0 ? c.multiplyScalar(1 + f) : c.lerp(new THREE.Color('#fff'), f)).getHexString();
}
// what a drained tile shows: its crown count, or '?' while hidden
const backOf = c => (st.reveal === 'hidden' && !st.revealed ? '?' : (c.value ?? 1));
function faceTex(type, owner, back = null) {
  const key = `${type}-${owner}-${back}`;
  if (texCache[key]) return texCache[key];
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d'), T = L.TYPES[type];
  const isBack = back !== null && back !== false;
  g.fillStyle = isBack ? shade(TCOL[type], -0.45) : TCOL[type];
  g.fillRect(0, 0, 256, 256);
  g.lineWidth = 22; g.strokeStyle = PCOL[owner]; g.strokeRect(11, 11, 234, 234);
  g.textAlign = 'center'; g.fillStyle = '#fff';
  if (isBack) {
    g.font = '500 22px Rubik, sans-serif'; g.fillStyle = 'rgba(255,255,255,.85)';
    if (back === '?') {
      g.globalAlpha = 0.35; crown(g, 128, 100, 1.4); g.globalAlpha = 1;
      g.font = 'bold 96px Rubik, sans-serif'; g.fillStyle = '#fff'; g.fillText('?', 128, 140);
      g.font = '500 22px Rubik, sans-serif'; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText('hidden', 128, 226);
    } else if (back === 0) {
      g.globalAlpha = 0.25; crown(g, 128, 108, 1.4); g.globalAlpha = 1;
      g.fillText('no crown', 128, 226);
    } else if (back === 1) {
      crown(g, 128, 112, 1.5); g.fillText('1 crown', 128, 226);
    } else {
      crown(g, 82, 112, 1.05); crown(g, 174, 112, 1.05); g.fillText(back + ' crowns', 128, 226);
    }
  } else {
    icon(g, type);
    g.font = '500 26px Rubik, sans-serif'; g.fillStyle = type === 'monument' || type === 'market' ? '#2a1d12' : '#fff';
    g.fillText(T.name, 128, 226);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (texCache[key] = t);
}
function star(g, x, y, r, col) {
  g.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.45 : r;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath(); g.fillStyle = col; g.fill();
}
function crown(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.fillStyle = '#f4c542'; g.strokeStyle = '#8a5a00'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(-36, 22); g.lineTo(-40, -18); g.lineTo(-18, 2); g.lineTo(0, -30); g.lineTo(18, 2); g.lineTo(40, -18); g.lineTo(36, 22); g.closePath();
  g.fill(); g.stroke();
  g.fillStyle = '#c0392b'; [-20, 0, 20].forEach(cx => { g.beginPath(); g.arc(cx, 12, 5, 0, 7); g.fill(); });
  g.restore();
}
function icon(g, type) {
  g.save(); g.translate(128, 108);
  if (type === 'clay') {
    g.fillStyle = '#7a3a1c';
    [[-40, -18, 30], [36, -24, 24], [0, 34, 34]].forEach(([x, y, r]) => { g.beginPath(); g.ellipse(x, y, r, r * 0.6, 0, 0, 7); g.fill(); });
    g.fillStyle = '#e8a06e';
    [[-40, -22, 16], [36, -27, 12], [0, 30, 18]].forEach(([x, y, r]) => { g.beginPath(); g.ellipse(x, y, r, r * 0.45, 0, 0, 7); g.fill(); });
  } else if (type === 'kiln') {
    g.fillStyle = '#a3302a'; g.fillRect(28, -70, 26, 60);
    g.fillStyle = '#8c7f76'; g.beginPath(); g.arc(0, 40, 64, Math.PI, 0); g.fill();
    g.fillStyle = '#ffb347'; g.beginPath(); g.arc(0, 40, 26, Math.PI, 0); g.fill();
  } else if (type === 'market') {
    g.fillStyle = '#fff6e0'; g.fillRect(-66, -10, 132, 62);
    for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? '#fff6e0' : '#b83b2b'; g.beginPath(); g.moveTo(-66 + k * 22, -10); g.lineTo(-55 + k * 22, -50); g.lineTo(-44 + k * 22, -10); g.fill(); }
    g.fillStyle = '#b83b2b'; g.fillRect(-72, -54, 144, 10);
    g.fillStyle = '#f4c542'; g.beginPath(); g.arc(0, 22, 20, 0, 7); g.fill();
    g.fillStyle = '#9a6b12'; g.font = 'bold 26px Rubik, sans-serif'; g.textAlign = 'center'; g.fillText('$', 0, 31);
  } else {
    g.fillStyle = '#6f6a5e'; g.fillRect(-56, 44, 112, 18);
    g.fillStyle = '#f3efe4'; g.beginPath(); g.moveTo(-22, 44); g.lineTo(-14, -60); g.lineTo(0, -78); g.lineTo(14, -60); g.lineTo(22, 44); g.fill();
    crown(g, 0, -22, 0.6);
    g.fillStyle = '#2a1d12'; g.font = 'bold 30px Rubik, sans-serif'; g.textAlign = 'center'; g.fillText('+' + L.CONFIG.monumentCrowns, 0, 34);
  }
  g.restore();
}

// ---------- tiles and cubes ----------
const tiles = {};               // cell index -> { group, mesh, cubes: [] }
const tileGeo = new THREE.BoxGeometry(TILE_W, TILE_H, TILE_W);
const cubeGeo = new THREE.BoxGeometry(CUBE, CUBE, CUBE);
const cubeMat = Object.fromEntries(Object.entries(RCOL).map(([k, c]) => [k, new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 })]));
const pickMat = new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#ffd27a', emissiveIntensity: 0.8 });
const SLOTS = [[-0.19, 0.06], [0.19, -0.06], [0, 0.24], [0, -0.24]];

function makeTile(i) {
  const c = st.cells[i];
  const side = new THREE.MeshStandardMaterial({ color: PCOL[c.owner], roughness: 0.6 });
  const top = new THREE.MeshStandardMaterial({ map: faceTex(c.type, c.owner, c.crown ? backOf(c) : null), roughness: 0.7 });
  const mesh = new THREE.Mesh(tileGeo, [side, side, top, side, side, side]);
  mesh.position.y = TILE_H / 2;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.tile = i;
  const group = new THREE.Group();
  group.position.copy(cellPos(i));
  group.add(mesh);
  scene.add(group);
  return (tiles[i] = { group, mesh, top, cubes: [] });
}
function makeCube(t, res, k) {
  const m = new THREE.Mesh(cubeGeo, cubeMat[res]);
  const [x, z] = SLOTS[k % SLOTS.length];
  m.position.set(x, TILE_H + CUBE / 2 + Math.floor(k / SLOTS.length) * CUBE, z);
  m.castShadow = true;
  m.userData.tile = +Object.keys(tiles).find(key => tiles[key] === t);
  m.userData.res = res;
  t.group.add(m); t.cubes.push(m);
  return m;
}
function rebuild() {
  for (const k in tiles) { scene.remove(tiles[k].group); delete tiles[k]; }
  st.cells.forEach((c, i) => {
    if (!c) return;
    const t = makeTile(i), res = L.TYPES[c.type].produces;
    for (let k = 0; k < c.cubes; k++) makeCube(t, res, k);
  });
  refreshLabels();
}

// crown counts floating over scoring clusters
let labels = [];
const labelTex = {};
function labelFor(n) {
  n = String(n);
  if (labelTex[n]) return labelTex[n];
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = 'rgba(28,22,18,.85)'; g.beginPath(); g.roundRect(8, 20, 240, 88, 44); g.fill();
  crown(g, 80, 66, 0.9);
  g.fillStyle = '#fff'; g.font = `bold ${n.length > 3 ? 40 : 54}px Rubik, sans-serif`; g.textAlign = 'center'; g.fillText('\u00d7' + n, 170, 82);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return (labelTex[n] = t);
}
function refreshLabels() {
  labels.forEach(l => scene.remove(l)); labels = [];
  for (const cl of L.clusters(st)) {
    if (!cl.known && !cl.hidden) continue;
    const c = new THREE.Vector3();
    cl.cells.forEach(j => c.add(cellPos(j)));
    c.divideScalar(cl.cells.length);
    // put the label over the tile nearest the centre
    const near = cl.cells.reduce((a, j) => cellPos(j).distanceTo(c) < cellPos(a).distanceTo(c) ? j : a, cl.cells[0]);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelFor(cl.hidden ? `${cl.known}+${cl.hidden}?` : cl.known), depthTest: false }));
    sp.position.copy(cellPos(near)).setY(0.95); sp.scale.set(0.9, 0.45, 1); sp.renderOrder = 10;
    scene.add(sp); labels.push(sp);
  }
}

// ---------- animation helpers ----------
const tweens = [], falling = [];
const tween = (dur, fn) => new Promise(res => tweens.push({ t: 0, dur, fn, res }));
const wait = s => tween(s, () => {});
const easeOut = k => 1 - (1 - k) ** 3;
const bounce = k => {
  const n = 7.5625, d = 2.75;
  if (k < 1 / d) return n * k * k;
  if (k < 2 / d) return n * (k -= 1.5 / d) * k + 0.75;
  if (k < 2.5 / d) return n * (k -= 2.25 / d) * k + 0.9375;
  return n * (k -= 2.625 / d) * k + 0.984375;
};

async function dropTile(i) {
  const t = makeTile(i);
  t.group.position.y = 2.2;
  await tween(0.5, k => { t.group.position.y = 2.2 * (1 - bounce(k)); });
  t.group.position.y = 0;
}
function dropCubes(i, n, res) {
  const t = tiles[i], start = t.cubes.length, ps = [];
  for (let k = 0; k < n; k++) {
    const m = makeCube(t, res, start + k);
    const target = m.position.y;
    m.position.y = target + 3.2 + k * 0.7;
    m.rotation.set(Math.random() * 2, Math.random() * 2, Math.random() * 2);
    ps.push(new Promise(done => falling.push({ m, target, vy: 0, delay: k * 0.12, rot: m.rotation.clone(), done, bounces: 0 })));
  }
  return Promise.all(ps);
}
async function takeCubes(i, n) {
  const t = tiles[i], gone = t.cubes.splice(t.cubes.length - n, n);
  gone.forEach(m => { m.material = m.userData.base || m.material; });
  const y0 = gone.map(m => m.position.y);
  await tween(0.4, k => gone.forEach((m, j) => {
    m.position.y = y0[j] + easeOut(k) * 1.4;
    m.scale.setScalar(Math.max(0.01, 1 - k));
  }));
  gone.forEach(m => t.group.remove(m));
}
async function flipTile(i) {
  const t = tiles[i], c = st.cells[i];
  let swapped = false;
  await tween(0.55, k => {
    t.group.position.y = Math.sin(k * Math.PI) * 0.6;
    if (k < 0.5) t.mesh.rotation.z = k * Math.PI;
    else {
      if (!swapped) { swapped = true; t.top.map = faceTex(c.type, c.owner, backOf(c)); t.top.needsUpdate = true; }
      t.mesh.rotation.z = -(1 - k) * Math.PI;
    }
  });
  t.mesh.rotation.z = 0; t.group.position.y = 0;
}

async function revealAll() {
  const ids = Object.keys(tiles).filter(k => st.cells[k]?.crown);
  for (const k of ids) {
    const t = tiles[k], c = st.cells[k];
    let swapped = false;
    tween(0.35, p => {
      t.group.position.y = Math.sin(p * Math.PI) * 0.4;
      if (!swapped && p > 0.5) { swapped = true; t.top.map = faceTex(c.type, c.owner, backOf(c)); t.top.needsUpdate = true; }
    }).then(() => { t.group.position.y = 0; float(+k, c.value ? '+' + c.value + ' crown' + (c.value > 1 ? 's' : '') : 'none', '#f4c542'); });
    await wait(0.12);
  }
  await wait(0.8);
  refreshLabels();
}

// floating "+2" labels
const tmp = new THREE.Vector3();
function float(i, text, color) {
  const el = document.createElement('div');
  el.className = 'fx'; el.textContent = text; el.style.color = color;
  if (i == null) { el.style.left = '50%'; el.style.top = '55%'; }
  else {
    tmp.copy(cellPos(i)).setY(0.6).project(camera);
    el.style.left = ((tmp.x + 1) / 2 * innerWidth) + 'px';
    el.style.top = ((1 - tmp.y) / 2 * innerHeight) + 'px';
  }
  $('fxLayer').appendChild(el);
  setTimeout(() => el.remove(), 1300);
}

// ---------- camera fit ----------
function fit() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const elev = 0.95, vf = THREE.MathUtils.degToRad(camera.fov) / 2;
  const hf = Math.atan(Math.tan(vf) * camera.aspect);
  const half = (S + 0.9) / 2;
  const usable = Math.max(0.45, (h - 230) / h);       // room taken by HUD and tray
  const dH = half / Math.tan(hf) + half * Math.cos(elev);
  const dV = (half * Math.sin(elev) + 0.4) / (Math.tan(vf) * usable);
  const dist = Math.max(dH, dV) * 1.04;
  controls.target.set(0, 0, 0.35 + (1 - usable) * 1.2);
  camera.position.copy(controls.target).add(new THREE.Vector3(0, Math.sin(elev), Math.cos(elev)).multiplyScalar(dist));
  camera.updateProjectionMatrix();
  controls.update();
}
addEventListener('resize', fit);

// ---------- render loop ----------
let last = performance.now(), clock = 0, ghost = null;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt;
  for (let k = tweens.length - 1; k >= 0; k--) {
    const tw = tweens[k]; tw.t += dt;
    const p = Math.min(1, tw.t / tw.dur); tw.fn(p);
    if (p >= 1) { tweens.splice(k, 1); tw.res(); }
  }
  for (let k = falling.length - 1; k >= 0; k--) {
    const f = falling[k];
    if ((f.delay -= dt) > 0) continue;
    f.vy -= 28 * dt;
    f.m.position.y += f.vy * dt;
    const r = Math.max(0, (f.m.position.y - f.target) / 3.5);
    f.m.rotation.set(f.rot.x * r, f.rot.y * r, f.rot.z * r);
    if (f.m.position.y <= f.target) {
      f.m.position.y = f.target;
      if (Math.abs(f.vy) < 1.6 || ++f.bounces > 3) { f.m.rotation.set(0, 0, 0); falling.splice(k, 1); f.done(); }
      else f.vy = -f.vy * 0.32;
    }
  }
  if (ghost) ghost.position.y = TILE_H / 2 + 0.12 + Math.sin(clock * 4) * 0.04;
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// ---------- HUD ----------
const costText = type => {
  const c = L.TYPES[type].cost, parts = Object.entries(c).map(([k, v]) => `${v} ${k === 'coins' ? (v > 1 ? 'coins' : 'coin') : k}`);
  if (L.TYPES[type].produces) parts.push(`start: +${L.CONFIG.foundingFee} coin`);
  return parts.length ? parts.join(' · ') : 'Free';
};
function renderHud() {
  const sc = L.score(st, true), cls = L.clusters(st);
  const unsure = p => cls.some(c => c.hidden && c.owned[p]);
  $('players').innerHTML = st.players.map((p, i) =>
    `<div class="chip${i === st.turn && !st.over ? ' on' : ''}" style="--pc:${PCOL[i]}" title="Player ${i + 1}: ${p.coins} coins, ${sc[i]} known points"><i>${i + 1}</i><b></b>${p.coins}<s>\u2605</s>${sc[i]}${unsure(i) ? '+?' : ''}</div>`).join('');
  const peek = t => {
    if (!L.TYPES[t].produces || st.over) return '';
    const v = st.players[st.turn].next?.[t] ?? 1;
    return `<small class="peek">Next one hides ${v ? v + ' crown' + (v > 1 ? 's' : '') : 'no crown'}</small>`;
  };
  $('tray').innerHTML = L.ORDER.map(t => {
    const a = L.anywhere(st, t);
    return `<button class="card${selType === t ? ' sel' : ''}" data-t="${t}" style="--tc:${TCOL[t]}" ${a.ok && mode !== 'anim' ? '' : 'disabled'} title="${a.ok ? '' : a.reason}">
      <span class="sw"></span><strong>${L.TYPES[t].name}</strong><em>${costText(t)}</em><small>${a.ok ? L.TYPES[t].blurb : a.reason}</small>${peek(t)}</button>`;
  }).join('') + `<button class="card work" id="workBtn" ${mode === 'anim' ? 'disabled' : ''}><strong>Work</strong><small>+${L.CONFIG.workCoins} coin</small></button><button class="card work" id="rulesBtn"><strong>Rules</strong><small>and tips</small></button>`;
  document.documentElement.style.setProperty('--tray', $('tray').offsetHeight + 'px');
}
function say(html) { $('msg').innerHTML = html; }
function idleMsg() {
  say(`Round ${st.round}/${L.CONFIG.rounds} · <strong style="color:${PCOL[st.turn]}">Player ${st.turn + 1}</strong>: pick a tile below, or Work.<br>${st.log[0] || ''}`);
}
function banner(p) {
  const b = $('banner');
  b.textContent = `Player ${p + 1}\u2019s turn`; b.style.background = PCOL[p];
  b.classList.add('show');
  clearTimeout(banner.t); banner.t = setTimeout(() => b.classList.remove('show'), 1000);
}

function paintCells() {
  cells.forEach((m, i) => {
    let col = '#e6d6b4';
    if (mode === 'place' && !st.cells[i]) col = L.preview(st, selType, i).ok ? '#f3ecd2' : '#c9b893';
    if (i === pvCell && (mode === 'place' || mode === 'pay')) col = '#ffe7a8';
    m.material.color.set(col);
  });
}
function paintTiles() {
  const glow = new Set();
  if (mode === 'pay') {
    for (const j of L.touchingSupply(st, pvCell, pay.res).cells)
      if (st.cells[j].cubes > pay.picks.filter(x => x === j).length) glow.add(j);
  }
  for (const k in tiles) {
    tiles[k].top.emissive.set(glow.has(+k) ? '#ffcf6a' : '#000');
    tiles[k].top.emissiveIntensity = glow.has(+k) ? 0.35 : 0;
  }
}

// ---------- placement flow ----------
function setGhost(i) {
  if (!ghost) {
    const mat = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.6 });
    ghost = new THREE.Mesh(tileGeo, mat);
    scene.add(ghost);
  }
  ghost.material.map = faceTex(selType, st.turn); ghost.material.needsUpdate = true;
  ghost.position.copy(cellPos(i));
}
function clearGhost() { if (ghost) { scene.remove(ghost); ghost = null; } }

function describe(type, pv) {
  const T = L.TYPES[type], bits = [];
  if (T.produces) {
    const v = st.players[st.turn].next?.[type] ?? 1;
    bits.push(`Its crown side hides <strong>${v ? v + ' crown' + (v > 1 ? 's' : '') : 'no crown'}</strong> (only you peek).`);
    bits.push(pv.founding
      ? `Starts a new ${T.produces} cluster: <strong>pay ${pv.coinCost} coin</strong>, gets <strong>${pv.cubes} ${T.produces}</strong>.`
      : `Joins a cluster of ${pv.joined.length}: copies the ${st.copy === 'highest' ? 'highest' : 'lowest'} stack (crowns count as 0), gets <strong>${pv.cubes} ${T.produces}</strong>.${scoreDelta(type, pv)}`);
  } else if (T.effect === 'market') {
    bits.push(`You get <strong>+${2 + pv.neighbours.length} coins</strong>.`);
  } else {
    bits.push(`Adds <strong>${L.CONFIG.monumentCrowns} crowns</strong> to every cluster it touches.${scoreDelta(type, pv)}`);
  }
  for (const [res, amt] of pv.cubeCosts) bits.push(`Pay ${amt} ${res} from the ${res === 'clay' ? 'clay pits' : 'kilns'} it touches.`);
  if ((T.cost.coins || 0) && !pv.founding) bits.push(`Pay ${T.cost.coins} coins.`);
  return bits.join(' ');
}

// score change for everyone if this tile were placed now (ignores payment flips)
function scoreDelta(type, pv) {
  const before = L.score(st, true), copy = JSON.parse(JSON.stringify(st));
  copy.cells[pvCellTmp] = { type, owner: st.turn, cubes: pv.cubes, crown: false };
  const after = L.score(copy, true);
  const parts = after.map((v, p) => v - before[p]).map((d, p) => d ? `P${p + 1} ${d > 0 ? '+' : ''}${d}` : '').filter(Boolean);
  return parts.length ? ` Score now: ${parts.join(', ')}.` : '';
}
let pvCellTmp = null;

function selectType(t) {
  if (mode === 'anim') return;
  cancelPay();
  if (selType === t) { selType = null; mode = 'idle'; pvCell = null; clearGhost(); $('act').hidden = true; idleMsg(); }
  else { selType = t; mode = 'place'; pvCell = null; clearGhost(); $('act').hidden = true; say(`Tap a space for your <strong>${L.TYPES[t].name}</strong>. Bright spaces are legal.`); }
  paintCells(); renderHud();
}

function previewAt(i) {
  const pv = L.preview(st, selType, i);
  if (!pv.ok) { say(pv.reason); return false; }
  pvCell = i; pvInfo = pv; pvCellTmp = i;
  setGhost(i);
  $('actText').innerHTML = describe(selType, pv);
  $('actGo').hidden = false; $('actAuto').hidden = true;
  $('actGo').textContent = pv.cubeCosts.length ? 'Place and pay' : 'Place';
  $('act').hidden = false;
  say(`<strong>${L.TYPES[selType].name}</strong>: tap again or press Place.`);
  paintCells();
  return true;
}

function startPlace() {
  if (pvCell == null) return;
  if (!pvInfo.cubeCosts.length) return commit({});
  const [res, amt] = pvInfo.cubeCosts[0];
  mode = 'pay';
  pay = { res, amt, picks: [] };
  $('actGo').hidden = true; $('actAuto').hidden = false;
  payText();
  paintTiles(); paintCells();
}
function payText() {
  $('actText').innerHTML = `Pay <strong>${pay.amt} ${pay.res}</strong>: tap glowing tiles next to your new tile (${pay.picks.length}/${pay.amt}). A drained tile flips to a crown.`;
  say(`Choose whose ${pay.res} to take.`);
}
function pickCube(i) {
  const c = st.cells[i];
  if (!c || c.type !== L.RES_TILE[pay.res]) return;
  if (!L.touchingSupply(st, pvCell, pay.res).cells.includes(i)) return say('You can only take from clusters your new tile touches.');
  const used = pay.picks.filter(x => x === i).length;
  if (used >= c.cubes) return;
  pay.picks.push(i);
  const m = tiles[i].cubes[tiles[i].cubes.length - 1 - used];
  m.userData.base = m.material; m.material = pickMat; m.position.y += 0.2;
  payText(); paintTiles();
  if (pay.picks.length === pay.amt) setTimeout(() => commit({ [pay.res]: pay.picks }), 200);
}
function cancelPay() {
  if (!pay) return;
  for (const k in tiles) for (const m of tiles[k].cubes) if (m.userData.base) { m.material = m.userData.base; m.position.y -= 0.2; delete m.userData.base; }
  pay = null;
  paintTiles();
}

async function commit(payment) {
  const type = selType, i = pvCell;
  for (const k in tiles) for (const m of tiles[k].cubes) if (m.userData.base) { m.position.y -= 0.2; m.material = m.userData.base; delete m.userData.base; }
  pay = null; mode = 'anim'; say('&nbsp;'); selType = null; pvCell = null;
  clearGhost(); $('act').hidden = true; paintTiles(); paintCells(); renderHud();
  let ev;
  try { ev = L.place(st, type, i, payment); }
  catch (e) { say(e.message); mode = 'idle'; renderHud(); return; }
  await play(ev);
}
async function doWork() {
  if (mode === 'anim' || st.over) return;
  cancelPay(); selType = null; pvCell = null; clearGhost(); $('act').hidden = true;
  mode = 'anim'; renderHud();
  await play(L.work(st));
}

async function play(ev) {
  for (const e of ev) {
    if (e.kind === 'take') await takeCubes(e.i, e.n);
    else if (e.kind === 'crown') { await flipTile(e.i); float(e.i, 'crown', '#f4c542'); }
    else if (e.kind === 'place') await dropTile(e.i);
    else if (e.kind === 'cubes') await dropCubes(e.i, e.n, e.res);
    else if (e.kind === 'coins') { float(e.i, `${e.n > 0 ? '+' : ''}${e.n} coin${Math.abs(e.n) > 1 ? 's' : ''}`, e.n > 0 ? '#f4c542' : '#ff9a8a'); await wait(0.25); }
    else if (e.kind === 'next') { mode = 'idle'; renderHud(); paintCells(); idleMsg(); await wait(0.15); banner(e.p); }
    else if (e.kind === 'reveal') { say('Revealing every hidden crown\u2026'); await revealAll(); }
    else if (e.kind === 'over') { mode = 'idle'; refreshLabels(); renderHud(); showEnd(); }
    if (e.kind === 'crown' || e.kind === 'place') refreshLabels();
  }
  save();
}

// ---------- input ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let down = null;
function hit(e) {
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const targets = [...cells];
  for (const k in tiles) targets.push(tiles[k].mesh, ...tiles[k].cubes);
  const h = ray.intersectObjects(targets, false)[0];
  return h ? h.object.userData : null;
}
canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
canvas.addEventListener('pointerup', e => {
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t;
  down = null;
  if (moved < 10 && dt < 700) tap(e);
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || mode !== 'place' || down) return;
  const h = hit(e);
  if (h && h.cell != null && !st.cells[h.cell] && h.cell !== pvCell && L.preview(st, selType, h.cell).ok) previewAt(h.cell);
});
function tap(e) {
  if (mode === 'anim' || mode === 'setup' || st.over) return;
  const h = hit(e);
  if (!h) return;
  if (mode === 'pay') { if (h.tile != null) pickCube(h.tile); return; }
  if (mode === 'place' && h.cell != null && !st.cells[h.cell]) {
    if (h.cell === pvCell) startPlace(); else previewAt(h.cell);
  }
}
addEventListener('keydown', e => {
  if (e.key === 'Escape' && (mode === 'place' || mode === 'pay')) { if (mode === 'pay') { cancelPay(); mode = 'place'; previewAt(pvCell); } else selectType(selType); }
});
$('tray').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.id === 'workBtn') doWork();
  else if (b.id === 'rulesBtn') $('rules').hidden = false;
  else selectType(b.dataset.t);
});
$('actGo').onclick = startPlace;
$('actAuto').onclick = () => {
  const picks = L.autoPay(st, pvCell, pay.res, pay.amt);
  if (picks) commit({ [pay.res]: picks });
};
$('actCancel').onclick = () => {
  if (mode === 'pay') { cancelPay(); mode = 'place'; previewAt(pvCell); }
  else selectType(selType);
};

// ---------- overlays ----------
let count = 2;
$('count').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  count = +b.dataset.n;
  [...$('count').children].forEach(x => x.classList.toggle('sel', x === b));
});
let copyMode = 'highest';
$('copy').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  copyMode = b.dataset.c;
  [...$('copy').children].forEach(x => x.classList.toggle('sel', x === b));
});
let revealMode = 'revealed';
$('reveal').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  revealMode = b.dataset.r;
  [...$('reveal').children].forEach(x => x.classList.toggle('sel', x === b));
});
$('startBtn').onclick = () => { $('setup').hidden = true; newGame(count, copyMode, revealMode); };
$('rulesClose').onclick = () => { $('rules').hidden = true; };
$('againBtn').onclick = () => { $('end').hidden = true; $('setup').hidden = false; mode = 'setup'; };
function showEnd() {
  $('ranks').innerHTML = L.ranking(st).map((r, k) =>
    `<div class="rank" style="--pc:${PCOL[r.i]}"><i></i><span>${k === 0 ? 'Winner: ' : ''}Player ${r.i + 1}</span>${r.score} pts · ${r.coins} coins</div>`).join('')
    + '<p>Each cluster scored your tiles in it \u00d7 its crowns:</p>'
    + L.clusters(st).filter(c => c.crowns).map(c => `<div class="rank"><span>${L.TYPES[c.type].name} cluster of ${c.cells.length}, ${c.crowns} crown${c.crowns > 1 ? 's' : ''}</span>${c.owned.map((t, p) => t ? `<b style="color:${PCOL[p]}">P${p + 1} ${t * c.crowns}</b>` : '').join(' ')}</div>`).join('');
  $('end').hidden = false;
}

const C = L.CONFIG, T = L.TYPES;
$('rulesList').innerHTML = [
  ['One action a turn', `place one tile, or Work for +${C.workCoins} coin. Work is always available, so you can never get stuck.`],
  ['Clusters', 'same-type tiles touching edge to edge, whoever owns them.' + (C.clusterCap ? ` At most ${C.clusterCap} tiles each.` : '')],
  ['Start a cluster', `pay ${C.foundingFee} coin. The tile gets ${T.clay.stack} cubes.`],
  ['Join a cluster', 'free. The tile copies the lowest stack in the cluster (or the highest, if you picked that in the menu). Crowns count as 0, so with lowest a crowned cluster gives no cubes, only scoring.'],
  ['Paying cubes', 'only from clusters the new tile touches, from anyone\u2019s tiles.'],
  ['Crown sides', 'every clay pit and kiln hides 0, 1 or 2 crowns underneath. You peek at your next one before placing it (shown on the tile card).'],
  ['Drained tiles', 'flip to their crown side. Depending on the menu setting, the count shows right away or stays hidden until the end. A tile placed with 0 cubes never flips: crowns only come from use.'],
  ['Market', `costs ${T.market.cost.clay} clay. +2 coins and +1 per neighbouring tile.`],
  ['Monument', `costs ${T.monument.cost.brick} brick and ${T.monument.cost.coins} coins. Adds ${C.monumentCrowns} crowns to every cluster it touches.`],
  ['Scoring', 'at the end, every cluster scores each player: your tiles in it \u00d7 its crowns, like Kingdomino. The \u2605 in the top bar counts crowns everyone can see; +? means hidden crowns still to come.'],
  ['Walls', 'any tile blocks a space. Box a cluster in and nobody else can join it.'],
  ['End', `after ${C.rounds} rounds, or when the board is full.`],
].map(([a, b]) => `<li><strong>${a}:</strong> ${b}</li>`).join('');

function newGame(n, copy, reveal) {
  st = L.newGame(n, copy, reveal);
  selType = null; pvCell = null; pay = null; clearGhost();
  rebuild(); mode = 'idle'; renderHud(); paintCells(); idleMsg(); banner(0); save();
}

// keep the game through page reloads in the Claude viewer
function save() { try { window.claude?.hot?.snapshot?.(() => ({ st })); } catch {} }

function start(data) {
  fit();
  requestAnimationFrame(frame);
  if (data && data.st && data.st.cells.some(c => c && 'flipped' in c)) data = {};
  if (data && data.st) {
    st = data.st; $('setup').hidden = true;
    rebuild(); mode = 'idle'; renderHud(); paintCells(); idleMsg();
    if (st.over) showEnd();
  } else {
    st = L.newGame(2); rebuild(); renderHud(); paintCells();
    say('Choose how many players.');
  }
}
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
window.__game = { get st() { return st; }, L, tiles, camera };   // for testing in the console
