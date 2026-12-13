// Lanternfall Tactics — a deterministic turn-based tactics game.
// Perfect information: every enemy telegraphs its exact attack tile and damage,
// every player attack always lands, and displacement into the sea is lethal.
// No dependencies, no network, no assets: everything is drawn and synthesised.

const W = 10, H = 8, TILE = 100;
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const key = (x, y) => x + "," + y;
const inB = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// Seeded RNG (mulberry32) — skirmish generation and cosmetic variation only.
// Combat itself never rolls dice.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ terrain
// . meadow   f pinewood (def+1, move cost 2)   s stone cover (incoming -1)
// ^ high ground (outgoing +1)   ~ sea (pushed in = drowned)   # cliff
// B oil barrel (explodes)       L lantern (objective)         * beacon
const TERRAIN = {
  ".": { name: "Meadow", cost: 1 },
  f: { name: "Pinewood", cost: 2, def: 1 },
  s: { name: "Stone cover", cost: 1, cover: 1 },
  "^": { name: "High ground", cost: 1, high: 1 },
  "~": { name: "Sea", cost: 99, sea: true },
  "#": { name: "Cliff", cost: 99, block: true },
  B: { name: "Oil barrel", cost: 99, barrel: true },
  L: { name: "Lantern", cost: 99, lantern: true },
  "*": { name: "Beacon", cost: 1, beacon: true },
};

// ------------------------------------------------------------------- units
const CLASSES = {
  warden: { name: "Mara", cls: "Warden", hp: 9, move: 3, dmg: 2, minR: 1, maxR: 1, push: 1,
    color: "#ffb84d", dark: "#8a5410", glyph: "♜",
    ability: { name: "Breakwater Shove", cd: 2, desc: "1 dmg, push 2 tiles" },
    blurb: "Melee anchor. Every hit shoves the beast one tile." },
  archer: { name: "Fen", cls: "Archer", hp: 6, move: 3, dmg: 2, minR: 2, maxR: 3, push: 0,
    color: "#7ee08a", dark: "#2c6b3a", glyph: "⚑",
    ability: { name: "Pinning Shot", cd: 3, desc: "1 dmg, roots the beast (no move)" },
    blurb: "Longbow. Cannot fire point-blank; range 2–3." },
  tide: { name: "Sella", cls: "Tidecaller", hp: 7, move: 3, dmg: 1, minR: 1, maxR: 2, push: 0,
    color: "#39d0c4", dark: "#166b64", glyph: "⚓",
    ability: { name: "Undertow", cd: 2, desc: "Pull a beast 2 tiles toward Sella" },
    blurb: "Drags beasts into the sea. Mends adjacent allies +1 each turn." },
  spark: { name: "Ivo", cls: "Sparkwright", hp: 6, move: 4, dmg: 2, minR: 1, maxR: 2, push: 0,
    color: "#c792ff", dark: "#5e3791", glyph: "✦",
    ability: { name: "Chain Lightning", cd: 3, desc: "1 dmg to target + neighbours, stuns" },
    blurb: "Fast and fragile. Lightning arcs to everything adjacent." },
};
const ENEMIES = {
  brute: { name: "Brute", hp: 5, move: 2, dmg: 3, minR: 1, maxR: 1, color: "#ff7a45", dark: "#8a3410", glyph: "♟",
    blurb: "Slow, huge, hits for 3. Shove it, don't trade with it." },
  spitter: { name: "Spitter", hp: 3, move: 2, dmg: 2, minR: 2, maxR: 3, color: "#a8e063", dark: "#4a6b1e", glyph: "♞",
    blurb: "Spits from range 2–3. Corner it or pin it." },
  skitter: { name: "Skitter", hp: 2, move: 4, dmg: 1, minR: 1, maxR: 1, color: "#ffd166", dark: "#8a6a10", glyph: "♝",
    blurb: "Fast and weak; hunts lanterns first." },
  bulwark: { name: "Bulwark", hp: 10, move: 1, dmg: 4, minR: 1, maxR: 1, color: "#9db2c8", dark: "#42566b", glyph: "♜",
    blurb: "Armoured: takes −1 from every hit and cannot be pushed." },
};

// ---------------------------------------------------------------- missions
// rows: terrain strings. heroes/enemies: [kind, x, y]. spawns: [turn, kind, x, y]
// (telegraphed one turn ahead). objective kinds: guard | survive | beacon | slay
const MISSIONS = [
  { title: "First Light", obj: "guard", objText: "Defeat every storm-beast — keep the lantern lit",
    brief: "Two beasts, one lantern. Learn the telegraphs; you cannot lose the light here.",
    rows: ["..........","..ff......","....s.....",".~~..L....",".~~.......","....B.....","......ff..",".........."],
    heroes: [["warden",3,4],["archer",2,6]], enemies: [["skitter",7,3],["brute",8,5]],
    spawns: [], lanternHp: 99, par: 4 },
  { title: "Barrel Reef", obj: "guard", objText: "Defeat every beast — the lantern must survive",
    brief: "Oil barrels are weapons. One spark clears a whole reef.",
    rows: ["..~~......","..~~..f...","....B.....",".s....L...","......B...","..ff......",".....s..~~",".......~~~"],
    heroes: [["warden",2,3],["archer",1,5],["spark",3,6]],
    enemies: [["skitter",7,2],["skitter",8,4],["brute",7,5],["spitter",9,1]],
    spawns: [[3,"skitter",9,6]], lanternHp: 6, par: 5 },
  { title: "The Undertow", obj: "guard", objText: "Defeat every beast — drown what you cannot outfight",
    brief: "Sella joins. The sea does more damage than any sword.",
    rows: ["~~~.......","~~~..ff...","~~....s...","......L...","..B.......","....ff..~~","........~~","..s....~~~"],
    heroes: [["warden",4,4],["archer",3,6],["tide",4,2],["spark",5,6]],
    enemies: [["brute",7,3],["spitter",8,1],["skitter",8,5],["skitter",6,6]],
    spawns: [[3,"brute",9,4],[5,"skitter",9,0]], lanternHp: 6, par: 6 },
  { title: "Squall Watch", obj: "survive", turns: 5, objText: "Survive 5 turns — keep at least one lantern lit",
    brief: "The squall sends wave after wave. You don't need kills, only dawn.",
    rows: ["....ff....","..s....s..",".....L....",".B......B.","....^^....","..L....f..","....ss....",".........."],
    heroes: [["warden",4,4],["archer",3,6],["tide",5,6],["spark",6,4]],
    enemies: [["skitter",0,2],["skitter",9,2],["spitter",5,0]],
    spawns: [[2,"skitter",0,5],[2,"skitter",9,5],[3,"brute",0,0],[4,"brute",9,0],[4,"spitter",0,7]],
    lanternHp: 5, par: 5 },
  { title: "Beacon Run", obj: "beacon", objText: "Get any keeper to the beacon ★ — lanterns are decoys",
    brief: "Light the far beacon before the storm closes the causeway.",
    rows: [".........~~","..ff...s.~~","....#.....*",".B..##..s..","....#......","..s....ff..",".L.....B...","..........."],
    heroes: [["warden",1,4],["archer",0,6],["tide",2,5],["spark",1,2]],
    enemies: [["brute",6,3],["spitter",8,5],["skitter",7,1],["skitter",5,6]],
    spawns: [[3,"skitter",9,7],[5,"brute",9,3]], lanternHp: 99, par: 5 },
  { title: "Two Lights", obj: "guard", objText: "Defeat every beast — both lanterns must survive",
    brief: "Split the squad or lose a light. Pinning shots buy whole turns.",
    rows: [".L....~~..","...f..~~..","..s...B...",".....^^...","..B...s...","...f......","..~~....L.","..~~......"],
    heroes: [["warden",3,3],["archer",2,5],["tide",6,4],["spark",5,2]],
    enemies: [["skitter",0,3],["skitter",9,3],["brute",5,0],["spitter",9,6],["brute",4,7]],
    spawns: [[3,"skitter",0,7],[4,"spitter",0,0]], lanternHp: 5, par: 7 },
  { title: "The Bulwark", obj: "slay", objText: "Break the Bulwark — nothing else matters",
    brief: "Armoured, unpushable, and it hits like a falling mast. Chain everything.",
    rows: ["....~~....","..f.~~.f..","....B.....",".s..^^..s.",".....L....","..B....B..","....ff....",".........."],
    heroes: [["warden",3,5],["archer",2,7],["tide",6,5],["spark",5,7]],
    enemies: [["bulwark",5,2],["skitter",1,1],["skitter",8,1],["spitter",8,4]],
    spawns: [[3,"skitter",0,4],[5,"brute",9,0]], lanternHp: 99, par: 7 },
];

const UPGRADES = [
  { id: "hp", icon: "♥", name: "Sturdy Coats", desc: "Every keeper gains +2 max HP, healed in full between islands." },
  { id: "dmg", icon: "⚔", name: "Glass Edges", desc: "Every keeper's basic attack deals +1 damage." },
  { id: "move", icon: "➔", name: "Tide Boots", desc: "Every keeper gains +1 movement." },
  { id: "cd", icon: "◔", name: "Quick Wicks", desc: "All abilities cool down 1 turn faster (minimum 1)." },
  { id: "push", icon: "≈", name: "Heavy Shoves", desc: "Pushes and pulls move beasts +1 extra tile." },
  { id: "lantern", icon: "☀", name: "Thick Glass", desc: "Lanterns gain +3 HP in every mission." },
  { id: "rewind", icon: "↩", name: "Second Chance", desc: "Rewind twice per mission instead of once." },
  { id: "mend", icon: "✚", name: "Bright Mend", desc: "Sella's mend heals +2 instead of +1." },
];

// -------------------------------------------------------------------- save
const SAVE_KEY = "lanternfall-tactics-v1";
let save = { unlocked: 0, stars: {}, upgrades: [], muted: false };
try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && typeof s === "object") save = Object.assign(save, s); } catch (e) { /* fresh save */ }
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* private mode */ } }
const hasUp = (id) => save.upgrades.includes(id);

// ------------------------------------------------------------------- audio
// Synthesised WebAudio foley: no samples, every sound is an oscillator/noise
// envelope. Created lazily on first user gesture; mute persists in the save.
let AC = null;
function audio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; } }
  if (AC && AC.state === "suspended") AC.resume();
  return AC;
}
function tone(freq, dur, type, vol, slideTo, delay) {
  if (save.muted) return; const ac = audio(); if (!ac) return;
  const t0 = ac.currentTime + (delay || 0);
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type || "sine"; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  g.gain.setValueAtTime(vol || 0.12, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
function noiseBurst(dur, vol, lowpass, delay) {
  if (save.muted) return; const ac = audio(); if (!ac) return;
  const t0 = ac.currentTime + (delay || 0);
  const len = Math.max(1, (dur * ac.sampleRate) | 0);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource(); src.buffer = buf;
  const f = ac.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = lowpass || 900;
  const g = ac.createGain(); g.gain.setValueAtTime(vol || 0.2, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(ac.destination); src.start(t0);
}
const SFX = {
  select: () => tone(660, 0.07, "triangle", 0.07),
  move: () => { tone(300, 0.12, "sine", 0.06, 420); noiseBurst(0.08, 0.03, 500); },
  hit: () => { noiseBurst(0.14, 0.22, 1400); tone(160, 0.16, "square", 0.08, 70); },
  push: () => { noiseBurst(0.2, 0.14, 700); tone(220, 0.2, "sawtooth", 0.05, 110); },
  splash: () => { noiseBurst(0.45, 0.25, 1100); tone(500, 0.4, "sine", 0.06, 140); },
  boom: () => { noiseBurst(0.6, 0.4, 420); tone(90, 0.55, "sine", 0.3, 38); },
  zap: () => { tone(1400, 0.18, "sawtooth", 0.07, 240); noiseBurst(0.12, 0.1, 4000); },
  heal: () => { tone(523, 0.16, "sine", 0.09); tone(784, 0.22, "sine", 0.09, null, 0.1); },
  hurt: () => tone(200, 0.2, "square", 0.1, 90),
  die: () => { tone(320, 0.4, "triangle", 0.12, 60); noiseBurst(0.3, 0.12, 600); },
  turn: () => tone(440, 0.12, "triangle", 0.08),
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.32, "triangle", 0.12, null, i * 0.13)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.36, "triangle", 0.11, null, i * 0.16)),
  upgrade: () => [659, 880, 1318].forEach((f, i) => tone(f, 0.26, "sine", 0.1, null, i * 0.1)),
};

// ------------------------------------------------------------------- state
let G = null; // game state, rebuilt per mission
let uid = 1;
function makeUnit(side, kind, x, y) {
  const base = side === "hero" ? CLASSES[kind] : ENEMIES[kind];
  const u = { id: uid++, side, kind, x, y, px: x, py: y, name: base.name, cls: base.cls || base.name,
    maxHp: base.hp + (side === "hero" && hasUp("hp") ? 2 : 0),
    move: base.move + (side === "hero" && hasUp("move") ? 1 : 0),
    dmg: base.dmg + (side === "hero" && hasUp("dmg") ? 1 : 0),
    minR: base.minR, maxR: base.maxR, push: base.push || 0,
    cd: 0, acted: false, movedFrom: null, status: {}, intent: null, flash: 0, lunge: 0, dead: false };
  u.hp = u.maxHp;
  return u;
}
function startMission(idx, opts) {
  opts = opts || {};
  const m = opts.skirmish ? skirmishMission(opts.seed || 1) : MISSIONS[idx];
  uid = 1;
  G = { idx: opts.skirmish ? -1 : idx, m, turn: 1, phase: "player", over: false,
    terrain: m.rows.map((r) => r.split("")), heroes: [], enemies: [], lanterns: [],
    sel: null, mode: "move", hover: null, cursor: { x: 0, y: 0 },
    rewinds: hasUp("rewind") ? 2 : 1, snapshot: null, anim: [], particles: [], floaters: [],
    shake: 0, coachStep: 0, kills: 0, heroHurt: 0, startedAt: performance.now() };
  m.rows.forEach((row, y) => row.split("").forEach((c, x) => {
    if (c === "L") G.lanterns.push({ x, y, hp: m.lanternHp + (hasUp("lantern") ? 3 : 0),
      maxHp: m.lanternHp + (hasUp("lantern") ? 3 : 0) });
  }));
  G.heroes = m.heroes.map(([k, x, y]) => makeUnit("hero", k, x, y));
  G.enemies = m.enemies.map(([k, x, y]) => makeUnit("enemy", k, x, y));
  G.cursor = { x: G.heroes[0].x, y: G.heroes[0].y };
  $("log").innerHTML = "";
  log(`<b>${m.title}</b> — ${m.brief}`, "gold");
  planIntents();
  takeSnapshot();
  selectUnit(G.heroes[0]);
  updateHud(); coach();
  banner(m.title.toUpperCase(), "var(--gold)");
}
function skirmishMission(seed) {
  const rnd = mulberry32(seed * 2654435761);
  const rows = [];
  for (let y = 0; y < H; y++) {
    let r = "";
    for (let x = 0; x < W; x++) {
      const v = rnd();
      r += x < 2 ? "." : v < 0.08 ? "~" : v < 0.16 ? "f" : v < 0.21 ? "s" : v < 0.25 ? "^" : v < 0.28 ? "B" : ".";
    }
    rows.push(r);
  }
  const put = (x, y, c) => { rows[y] = rows[y].substring(0, x) + c + rows[y].substring(x + 1); };
  put(5, 3, "L"); put(1, 3, "."); put(1, 5, "."); put(2, 4, "."); put(1, 1, ".");
  const kinds = ["skitter", "brute", "spitter", "skitter", "brute", "spitter"];
  const enemies = kinds.map((k, i) => [k, 7 + (i % 3), (i * 2 + 1) % H]);
  return { title: "Skirmish #" + seed, obj: "guard", objText: "Defeat every beast — keep the lantern lit",
    brief: "A seeded storm. Same seed, same island, same beasts.",
    rows, heroes: [["warden",1,3],["archer",1,5],["tide",2,4],["spark",1,1]],
    enemies, spawns: [[3,"skitter",9,0],[4,"brute",9,7]], lanternHp: 6, par: 6 };
}

// ------------------------------------------------------------- board logic
const terrainAt = (x, y) => TERRAIN[G.terrain[y][x]];
const unitAt = (x, y) => G.heroes.concat(G.enemies).find((u) => !u.dead && u.x === x && u.y === y) || null;
const lanternAt = (x, y) => G.lanterns.find((l) => l.x === x && l.y === y && l.hp > 0) || null;
function passable(x, y, self) {
  if (!inB(x, y)) return false;
  const t = terrainAt(x, y);
  if (t.sea || t.block || t.barrel || t.lantern) return false;
  const u = unitAt(x, y);
  return !u || u === self;
}
// BFS movement with terrain costs; returns Map key -> {x,y,cost,path}
function reachable(u) {
  const out = new Map(); const q = [{ x: u.x, y: u.y, cost: 0, path: [] }];
  out.set(key(u.x, u.y), q[0]);
  while (q.length) {
    const cur = q.shift();
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!passable(nx, ny, u)) continue;
      const c = cur.cost + terrainAt(nx, ny).cost;
      if (c > u.move) continue;
      const k = key(nx, ny);
      if (!out.has(k) || out.get(k).cost > c) {
        const node = { x: nx, y: ny, cost: c, path: cur.path.concat([{ x: nx, y: ny }]) };
        out.set(k, node); q.push(node);
      }
    }
  }
  out.delete(key(u.x, u.y));
  return out;
}
// Damage a unit would deal from its tile to a target on (tx,ty), all modifiers in.
function damageFrom(attacker, tx, ty, baseDmg) {
  let d = baseDmg !== undefined ? baseDmg : attacker.dmg;
  if (terrainAt(attacker.x, attacker.y).high) d += 1;
  const tt = terrainAt(tx, ty);
  if (tt.def) d -= tt.def;
  if (tt.cover) d -= tt.cover;
  const target = unitAt(tx, ty);
  if (target && target.kind === "bulwark") d -= 1;
  return Math.max(0, d);
}
function targetsInRange(u, minR, maxR, sideWanted) {
  const list = sideWanted === "enemy" ? G.enemies : G.heroes;
  return list.filter((t) => !t.dead && dist(u, t) >= minR && dist(u, t) <= maxR);
}

// ------------------------------------------------------------ enemy intent
// At the start of the player turn every beast commits: where it will end its
// move and which tile it will strike, for how much. Execution honours the
// commitment exactly — if the tile is emptied, the blow hits empty ground;
// if another keeper steps in, they take it. That honesty is the whole game.
function planIntents() {
  for (const e of G.enemies) {
    if (e.dead) { e.intent = null; continue; }
    if (e.status.stun) { e.intent = { type: "stunned" }; continue; }
    // Target choice by behaviour: skitters hunt lanterns, others take the
    // nearest keeper (lantern only if no keeper is reachable this turn).
    const heroes = G.heroes.filter((h) => !h.dead);
    const lanterns = G.lanterns.filter((l) => l.hp > 0 && l.maxHp < 90);
    let target = null;
    const nearest = (list) => list.slice().sort((a, b) => dist(e, a) - dist(e, b))[0] || null;
    if (e.kind === "skitter" && lanterns.length) target = nearest(lanterns);
    else target = nearest(heroes) || nearest(lanterns);
    if (!target) { e.intent = { type: "wait" }; continue; }
    const rooted = !!e.status.root;
    const spots = rooted ? new Map() : reachable(e);
    spots.set(key(e.x, e.y), { x: e.x, y: e.y, cost: 0, path: [] });
    // Prefer a spot that can strike the target; among those, closest to it,
    // then cheapest. Otherwise move as close as possible and strike air.
    let best = null;
    for (const s of spots.values()) {
      const d = Math.abs(s.x - target.x) + Math.abs(s.y - target.y);
      const canHit = d >= e.minR && d <= e.maxR;
      const score = (canHit ? 0 : 100) + d * 2 + s.cost * 0.1;
      if (!best || score < best.score) best = { ...s, score, canHit };
    }
    if (best.canHit) {
      const ghost = { ...e, x: best.x, y: best.y };
      const dmg = Math.max(0, e.dmg + (terrainAt(best.x, best.y).high ? 1 : 0)
        - (terrainAt(target.x, target.y).def || 0) - (terrainAt(target.x, target.y).cover || 0));
      e.intent = { type: "attack", destX: best.x, destY: best.y, path: best.path,
        tx: target.x, ty: target.y, dmg, targetName: target.name || "the lantern" };
    } else {
      e.intent = { type: "move", destX: best.x, destY: best.y, path: best.path };
    }
  }
}
function spawnTelegraphs() {
  return G.m.spawns.filter(([t]) => t === G.turn + 1);
}
function doSpawns() {
  for (const [t, kind, x, y] of G.m.spawns) {
    if (t !== G.turn) continue;
    let sx = x, sy = y;
    if (!passable(sx, sy, null)) { // nudge to a free neighbour, deterministically
      outer: for (let r = 1; r < 4; r++)
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++)
          if (passable(x + dx, y + dy, null)) { sx = x + dx; sy = y + dy; break outer; }
    }
    if (!passable(sx, sy, null)) continue;
    const e = makeUnit("enemy", kind, sx, sy);
    G.enemies.push(e);
    burst(sx, sy, "#ff5470", 18); SFX.die();
    log(`A <b>${e.name}</b> rides the squall in!`, "bad");
  }
}

// ----------------------------------------------------------------- effects
function burst(x, y, color, n, speed) {
  for (let i = 0; i < (n || 14); i++) {
    const a = Math.random() * Math.PI * 2, s = (speed || 2.4) * (0.4 + Math.random());
    G.particles.push({ x: x * TILE + 50, y: y * TILE + 50, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 1.2,
      life: 1, decay: 0.02 + Math.random() * 0.025, color, r: 2 + Math.random() * 4 });
  }
}
function floater(x, y, text, color, big) {
  G.floaters.push({ x: x * TILE + 50, y: y * TILE + 34, text, color: color || "#fff", life: 1, big: !!big });
}
function log(html, cls) {
  const el = $("log");
  const d = document.createElement("div");
  if (cls) d.className = cls;
  d.innerHTML = html;
  el.appendChild(d);
  while (el.children.length > 60) el.removeChild(el.firstChild);
  el.scrollTop = el.scrollHeight;
}
function banner(text, color) {
  const b = $("banner"); $("bannerText").textContent = text;
  $("bannerText").style.color = color || "var(--ink)";
  b.style.display = "grid";
  clearTimeout(banner._t);
  banner._t = setTimeout(() => { b.style.display = "none"; }, 1150);
}

// ------------------------------------------------------------------ combat
function hurtUnit(u, dmg, cause) {
  if (u.dead || dmg <= 0) { if (dmg <= 0 && !u.dead) floater(u.x, u.y, "0", "#c9bfa4"); return; }
  u.hp -= dmg; u.flash = 1;
  floater(u.x, u.y, "-" + dmg, u.side === "hero" ? "#ff9db0" : "#ffd166", dmg >= 3);
  burst(u.x, u.y, u.side === "hero" ? "#ff5470" : "#ffc857", 10 + dmg * 3);
  if (u.side === "hero") { G.heroHurt += dmg; SFX.hurt(); }
  if (u.hp <= 0) killUnit(u, cause);
}
function killUnit(u, cause) {
  u.dead = true; u.hp = 0; u.intent = null;
  burst(u.x, u.y, "#ffffff", 26, 3.4); burst(u.x, u.y, "#ffc857", 18, 2.2);
  G.shake = Math.max(G.shake, 5); SFX.die();
  if (u.side === "enemy") { G.kills++; log(`<b>${u.name}</b> ${cause || "falls"}.`, "good"); }
  else log(`<b>${u.name}</b> is down! The light dims…`, "bad");
  if (G.sel === u) G.sel = null;
}
// Push/pull a unit `steps` tiles along (dx,dy). Sea drowns, cliffs/barrels/
// units stop the slide (collision = 1 extra damage to both). Returns outcome.
function displace(u, dx, dy, steps) {
  if (u.kind === "bulwark") { floater(u.x, u.y, "UNMOVABLE", "#9db2c8"); return "immune"; }
  let outcome = "moved";
  for (let i = 0; i < steps; i++) {
    const nx = u.x + dx, ny = u.y + dy;
    if (!inB(nx, ny)) { outcome = "edge"; break; }
    const t = terrainAt(nx, ny);
    if (t.sea) {
      u.x = nx; u.y = ny; SFX.splash(); burst(nx, ny, "#5db9ff", 30, 3);
      floater(nx, ny, "DROWNED!", "#5db9ff", true);
      u.hp = 0; killUnit(u, "drowns in the sea");
      return "drowned";
    }
    if (t.block || t.lantern) { outcome = "wall"; hurtUnit(u, 1, "is slammed into stone"); break; }
    if (t.barrel) { outcome = "barrel"; explodeBarrel(nx, ny); break; }
    const other = unitAt(nx, ny);
    if (other) {
      outcome = "collision";
      floater(nx, ny, "CRASH!", "#ffb38a", true); SFX.push();
      hurtUnit(other, 1, "is bowled over"); hurtUnit(u, 1, "crashes");
      break;
    }
    u.x = nx; u.y = ny;
  }
  return outcome;
}
function explodeBarrel(x, y) {
  if (G.terrain[y][x] !== "B") return;
  G.terrain[y][x] = ".";
  SFX.boom(); G.shake = Math.max(G.shake, 11);
  burst(x, y, "#ff7a45", 42, 4.2); burst(x, y, "#ffc857", 30, 3); burst(x, y, "#5a4a3a", 20, 2);
  floater(x, y, "BOOM 3", "#ff7a45", true);
  log("An oil barrel <b>explodes</b>!", "gold");
  for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    const nx = x + dx, ny = y + dy;
    if (!inB(nx, ny)) continue;
    if (G.terrain[ny][nx] === "B") { setTimeout(() => explodeBarrel(nx, ny), 160); continue; }
    const u = unitAt(nx, ny);
    if (u) hurtUnit(u, 3, "is caught in the blast");
    const l = lanternAt(nx, ny);
    if (l) hurtLantern(l, 3);
  }
}
function hurtLantern(l, dmg) {
  l.hp -= dmg; floater(l.x, l.y, "-" + dmg, "#ff9db0", true);
  burst(l.x, l.y, "#ffc857", 16, 2.6); SFX.hurt();
  if (l.hp <= 0) { log("A lantern <b>shatters</b> — the dark rushes in.", "bad"); G.shake = 12; }
  else log(`The lantern cracks (${l.hp} HP left).`, "bad");
  updateHud();
}
function healUnit(u, amt) {
  const real = Math.min(amt, u.maxHp - u.hp);
  if (real <= 0) return;
  u.hp += real; floater(u.x, u.y, "+" + real, "#7ee08a"); burst(u.x, u.y, "#7ee08a", 10, 1.6); SFX.heal();
}

// ------------------------------------------------------------- player acts
function heroAttack(u, target, ability) {
  const cls = CLASSES[u.kind];
  u.lunge = 1;
  if (ability && u.kind === "spark") {
    SFX.zap();
    const victims = G.enemies.filter((e) => !e.dead && dist(e, target) <= 1);
    for (const v of victims) {
      burst(v.x, v.y, "#c792ff", 16, 2.6);
      v.status.stun = 1;
      hurtUnit(v, damageFrom(u, v.x, v.y, 1), "is fried by chain lightning");
    }
    log(`<b>${u.name}</b> chains lightning through ${victims.length} beast(s) — stunned!`, "good");
  } else if (ability && u.kind === "archer") {
    SFX.hit(); target.status.root = 1;
    hurtUnit(target, damageFrom(u, target.x, target.y, 1), "is pinned through the wing");
    if (!target.dead) { floater(target.x, target.y, "ROOTED", "#7ee08a"); log(`<b>${target.name}</b> is pinned — it cannot move next turn.`); }
  } else if (ability && u.kind === "tide") {
    SFX.push();
    const dx = Math.sign(u.x - target.x), dy = Math.sign(u.y - target.y);
    const steps = 2 + (hasUp("push") ? 1 : 0);
    log(`<b>${u.name}</b> drags the ${target.name} with the undertow!`);
    if (Math.abs(u.x - target.x) >= Math.abs(u.y - target.y)) displace(target, dx, 0, steps);
    else displace(target, 0, dy, steps);
  } else if (ability && u.kind === "warden") {
    SFX.push();
    hurtUnit(target, damageFrom(u, target.x, target.y, 1), "is hurled back");
    if (!target.dead) {
      const dx = Math.sign(target.x - u.x), dy = Math.sign(target.y - u.y);
      displace(target, dx, dy, 2 + (hasUp("push") ? 1 : 0));
    }
    log(`<b>${u.name}</b> breaks the line with a shove!`);
  } else {
    SFX.hit();
    const dmg = damageFrom(u, target.x, target.y);
    log(`<b>${u.name}</b> hits <b>${target.name}</b> for ${dmg}.`);
    hurtUnit(target, dmg, "falls");
    if (!target.dead && u.push > 0) {
      const dx = Math.sign(target.x - u.x), dy = Math.sign(target.y - u.y);
      SFX.push();
      displace(target, dx, dy, u.push + (hasUp("push") ? 1 : 0));
    }
  }
  if (ability) u.cd = Math.max(1, cls.ability.cd - (hasUp("cd") ? 1 : 0));
  finishAction(u);
}
function finishAction(u) {
  u.acted = true; u.movedFrom = null;
  if (G.sel === u) { G.mode = "move"; }
  refreshSel(); updateHud(); checkEnd();
  if (!G.over && G.heroes.every((h) => h.dead || h.acted)) {
    log("All keepers have acted — end the turn when ready.", "gold");
  }
  coach();
}
function moveHero(u, node) {
  u.movedFrom = { x: u.x, y: u.y };
  u.x = node.x; u.y = node.y; SFX.move();
  burst(u.x, u.y, "#5db9ff", 6, 1.2);
  refreshSel(); checkEnd(); coach();
}

// ---------------------------------------------------------------- turn flow
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let busy = false;
async function endTurn() {
  if (!G || G.over || busy || G.phase !== "player") return;
  busy = true; G.phase = "enemy"; G.sel = null; refreshSel(); updateHud();
  banner("STORM TURN", "#ff9db0"); SFX.turn();
  await sleep(650);
  for (const e of G.enemies) {
    if (G.over) break;
    if (e.dead || !e.intent) continue;
    const it = e.intent;
    if (it.type === "stunned") {
      floater(e.x, e.y, "STUNNED", "#c792ff"); log(`<b>${e.name}</b> reels, stunned.`);
      await sleep(420); continue;
    }
    // Move to the committed destination if it is still free; otherwise stop
    // at the last free tile on the committed path.
    if (it.destX !== undefined && (it.destX !== e.x || it.destY !== e.y)) {
      let dest = null;
      for (const step of it.path) { if (passable(step.x, step.y, e)) dest = step; else break; }
      if (dest) { e.x = dest.x; e.y = dest.y; SFX.move(); await sleep(380); }
    }
    if (it.type === "attack") {
      e.lunge = 1; SFX.hit();
      const victim = unitAt(it.tx, it.ty);
      const lamp = lanternAt(it.tx, it.ty);
      if (victim && victim.side === "hero") {
        log(`<b>${e.name}</b> strikes <b>${victim.name}</b> for ${it.dmg} — as telegraphed.`, "bad");
        hurtUnit(victim, it.dmg, "falls");
      } else if (lamp) {
        log(`<b>${e.name}</b> batters the lantern for ${it.dmg}!`, "bad");
        hurtLantern(lamp, it.dmg);
      } else if (victim) {
        log(`<b>${e.name}</b>'s blow lands on its own kind — ${it.dmg} damage!`, "good");
        hurtUnit(victim, it.dmg, "is mauled by its own pack");
      } else {
        floater(it.tx, it.ty, "MISS — empty tile", "#c9bfa4");
        log(`<b>${e.name}</b> strikes empty ground. The telegraph never lied.`, "good");
      }
      await sleep(480);
    }
    checkEnd();
  }
  if (!G.over) {
    G.turn++;
    doSpawns();
    for (const e of G.enemies) { if (e.status.stun) delete e.status.stun; if (e.status.root) delete e.status.root; }
    for (const h of G.heroes) { h.acted = false; h.movedFrom = null; if (h.cd > 0) h.cd--; }
    // Sella's mend: adjacent allies at the start of the player turn.
    const sella = G.heroes.find((h) => h.kind === "tide" && !h.dead);
    if (sella) for (const h of G.heroes)
      if (!h.dead && h !== sella && dist(h, sella) === 1) healUnit(h, hasUp("mend") ? 2 : 1);
    G.phase = "player";
    planIntents(); takeSnapshot();
    const first = G.heroes.find((h) => !h.dead && !h.acted);
    if (first) selectUnit(first);
    banner("YOUR TURN", "var(--good)"); SFX.turn();
    log(`— Turn ${G.turn} — read the orange telegraphs.`, "gold");
  }
  busy = false; updateHud(); refreshSel(); coach();
}
function takeSnapshot() {
  G.snapshot = JSON.stringify({
    turn: G.turn, terrain: G.terrain, kills: G.kills, heroHurt: G.heroHurt,
    heroes: G.heroes, enemies: G.enemies, lanterns: G.lanterns,
  });
}
function rewind() {
  if (!G || busy || G.over || G.rewinds <= 0 || !G.snapshot) return;
  const s = JSON.parse(G.snapshot);
  G.turn = s.turn; G.terrain = s.terrain; G.kills = s.kills; G.heroHurt = s.heroHurt;
  G.heroes = s.heroes; G.enemies = s.enemies; G.lanterns = s.lanterns;
  G.rewinds--; G.phase = "player"; G.over = false;
  planIntents();
  const first = G.heroes.find((h) => !h.dead);
  if (first) selectUnit(first);
  log("↩ Time rewinds to the start of the turn.", "gold"); SFX.upgrade();
  updateHud(); refreshSel();
}
function checkEnd() {
  if (!G || G.over) return;
  const m = G.m;
  const heroesAlive = G.heroes.some((h) => !h.dead);
  const lanternsAlive = G.lanterns.some((l) => l.hp > 0);
  const enemiesAlive = G.enemies.some((e) => !e.dead);
  const futureSpawns = m.spawns.some(([t]) => t > G.turn);
  let win = null, why = "";
  if (!heroesAlive) { win = false; why = "Every keeper has fallen."; }
  else if ((m.obj === "guard" || m.obj === "survive") && !lanternsAlive) { win = false; why = "The last lantern shattered."; }
  else if (m.obj === "guard" && !enemiesAlive && !futureSpawns) { win = true; why = "The storm breaks. The light holds."; }
  else if (m.obj === "survive" && G.turn > m.turns) { win = true; why = "Dawn. The squall spends itself on the rocks."; }
  else if (m.obj === "beacon" && G.heroes.some((h) => !h.dead && terrainAt(h.x, h.y).beacon)) { win = true; why = "The beacon flares — ships will find the channel tonight."; }
  else if (m.obj === "slay" && !G.enemies.some((e) => e.kind === "bulwark" && !e.dead)) { win = true; why = "The Bulwark topples like a cut mast."; }
  if (win === null) return;
  G.over = true;
  if (win) {
    SFX.win(); banner("VICTORY ★", "var(--gold)");
    G.heroes.forEach((h) => { if (!h.dead) burst(h.x, h.y, "#ffc857", 24, 2.6); });
    let stars = 1;
    if (G.turn <= m.par) stars++;
    if (G.heroHurt === 0) stars++;
    G.stars = stars;
    if (G.idx >= 0) {
      save.stars[G.idx] = Math.max(save.stars[G.idx] || 0, stars);
      save.unlocked = Math.max(save.unlocked, Math.min(MISSIONS.length - 1, G.idx + 1));
      persist();
    }
    log(`<b>Victory!</b> ${why} (${stars}★)`, "gold");
    setTimeout(() => showUpgradeOrEnd(why, stars), 1400);
  } else {
    SFX.lose(); banner("THE LIGHT FALLS", "#ff9db0");
    log(`<b>Defeat.</b> ${why}`, "bad");
    setTimeout(() => showEnd(false, why), 1400);
  }
  updateHud();
}
function showUpgradeOrEnd(why, stars) {
  if (G.idx < 0 || G.idx >= MISSIONS.length - 1) { showEnd(true, why, stars); return; }
  $("upTitle").innerHTML = `${G.m.title} saved <span>${"★".repeat(stars)}${"☆".repeat(3 - stars)}</span>`;
  $("upLead").textContent = why + " Choose one blessing before the next crossing — it lasts the whole campaign.";
  const pool = UPGRADES.filter((u) => !hasUp(u.id));
  const rnd = mulberry32((G.idx + 1) * 7919 + save.upgrades.length * 131);
  const picks = [];
  while (picks.length < Math.min(3, pool.length)) {
    const u = pool[(rnd() * pool.length) | 0];
    if (!picks.includes(u)) picks.push(u);
  }
  $("upCards").innerHTML = "";
  for (const u of picks) {
    const b = document.createElement("button");
    b.className = "upcard";
    b.innerHTML = `<div class="ic">${u.icon}</div><div class="t">${u.name}</div><p>${u.desc}</p>`;
    b.onclick = () => {
      save.upgrades.push(u.id); persist(); SFX.upgrade();
      $("ovUpgrade").classList.remove("on");
      startMission(G.idx + 1);
    };
    $("upCards").appendChild(b);
  }
  $("ovUpgrade").classList.add("on");
}
function showEnd(win, why, stars) {
  $("endTitle").innerHTML = win ? `The light holds <span>${"★".repeat(stars || 1)}</span>` : "The light falls";
  $("endLead").textContent = why + (win && G.idx === MISSIONS.length - 1
    ? " Every island burns bright again — campaign complete. Replay for three stars everywhere, or try a seeded skirmish." : "");
  $("btnEndNext").style.display = win && G.idx >= 0 && G.idx < MISSIONS.length - 1 ? "" : "none";
  $("ovEnd").classList.add("on");
}

// -------------------------------------------------------------- selection
function selectUnit(u) {
  G.sel = u; G.mode = "move"; G.cursor = { x: u.x, y: u.y };
  SFX.select(); refreshSel(); coach();
}
function abilityRange(u) {
  if (u.kind === "warden") return [1, 1];
  if (u.kind === "archer") return [2, 3];
  if (u.kind === "tide") return [1, 3];
  return [1, 2]; // spark
}
function refreshSel() {
  const u = G && G.sel;
  const canAct = u && !u.acted && G.phase === "player" && !G.over && !busy;
  if (u) {
    const cls = CLASSES[u.kind];
    $("uName").textContent = `${cls.glyph} ${u.name}`;
    $("uCls").textContent = `${u.cls} — ${cls.blurb}`;
    $("uHpFill").style.width = clamp((u.hp / u.maxHp) * 100, 0, 100) + "%";
    $("uHpFill").className = u.hp <= u.maxHp / 3 ? "low" : "";
    $("uStats").innerHTML =
      `<span>HP <b>${u.hp}/${u.maxHp}</b></span><span>Move <b>${u.move}</b></span>` +
      `<span>Damage <b>${u.dmg}</b></span><span>Range <b>${u.minR}–${u.maxR}</b></span>` +
      `<span>✦ ${cls.ability.name} <b>${u.cd > 0 ? "ready in " + u.cd : "READY"}</b></span>` +
      (u.acted ? `<span><b>acted ✓</b></span>` : "");
    $("btnAbility").textContent = `✦ ${cls.ability.name}${u.cd > 0 ? " (" + u.cd + ")" : ""}`;
  } else {
    $("uName").textContent = G && G.phase === "enemy" ? "The storm moves…" : "Pick a keeper";
    $("uCls").textContent = "Blue tiles = move · red tiles = attack · orange = enemy telegraph";
    $("uHpFill").style.width = "100%"; $("uStats").innerHTML = "";
    $("btnAbility").textContent = "✦ Ability";
  }
  $("btnAttack").disabled = !canAct;
  $("btnAbility").disabled = !canAct || u.cd > 0;
  $("btnWait").disabled = !canAct;
  $("btnUndo").disabled = !(u && u.movedFrom && !u.acted && G.phase === "player" && !busy);
  $("btnRewind").disabled = !G || G.rewinds <= 0 || busy || G.phase !== "player";
  $("btnRewind").textContent = `↩ Rewind turn (${G ? G.rewinds : 0})`;
  $("btnEnd").disabled = !G || G.over || busy || G.phase !== "player";
  $("btnAttack").classList.toggle("armed", G && G.mode === "attack");
  $("btnAbility").classList.toggle("armed", G && G.mode === "ability");
  updateForecast();
}
function updateHud() {
  if (!G) return;
  $("pillMission").innerHTML = `Mission <b>${G.m.title}</b>`;
  $("pillTurn").innerHTML = `Turn <b>${G.turn}${G.m.obj === "survive" ? " / " + G.m.turns : ""}</b>`;
  const lamps = G.lanterns.map((l) => l.hp > 0 ? (l.maxHp > 90 ? "∞" : l.hp) : "✕").join(" · ");
  $("pillLantern").innerHTML = `☀ Lanterns <b>${lamps || "—"}</b>`;
  $("objText").textContent = "◆ " + G.m.objText;
  const left = G.enemies.filter((e) => !e.dead).length;
  $("objSub").textContent = `${left} beast${left === 1 ? "" : "s"} on the island · ${G.kills} defeated`;
  const badge = $("turnBadge");
  badge.textContent = G.over ? "MISSION OVER" : G.phase === "player" ? "YOUR TURN" : "STORM TURN";
  badge.classList.toggle("enemy", G.phase !== "player" || G.over);
}
function forecastFor(u, target, ability) {
  const cls = CLASSES[u.kind];
  if (ability) {
    if (u.kind === "spark") {
      const n = G.enemies.filter((e) => !e.dead && dist(e, target) <= 1).length;
      return [`Chain Lightning → ${target.name}`, `1 damage to ${n} beast(s) around the target and <b>stuns</b> them — their telegraphs vanish. Cooldown ${cls.ability.cd}.`];
    }
    if (u.kind === "archer") return [`Pinning Shot → ${target.name}`, `1 damage and <b>roots</b> it: next turn it cannot move, only strike its telegraphed tile.`];
    if (u.kind === "tide") return [`Undertow → ${target.name}`, `Pulls it ${2 + (hasUp("push") ? 1 : 0)} tiles toward Sella. Into the sea = drowned, no save.`];
    return [`Breakwater Shove → ${target.name}`, `1 damage, then push ${2 + (hasUp("push") ? 1 : 0)} tiles. Sea drowns; walls and beasts add crash damage.`];
  }
  const dmg = damageFrom(u, target.x, target.y);
  const kill = dmg >= target.hp;
  let extra = "";
  if (!kill && u.push > 0) {
    const dx = Math.sign(target.x - u.x), dy = Math.sign(target.y - u.y);
    const nx = target.x + dx, ny = target.y + dy;
    if (inB(nx, ny) && terrainAt(nx, ny).sea) extra = " Then the shove sends it <b>into the sea — drowned</b>.";
    else if (inB(nx, ny) && G.terrain[ny][nx] === "B") extra = " Then the shove slams it into a <b>barrel — BOOM</b>.";
    else extra = ` Then it is shoved ${u.push + (hasUp("push") ? 1 : 0)} tile(s) back.`;
  }
  const mods = [];
  if (terrainAt(u.x, u.y).high) mods.push("high ground +1");
  if (terrainAt(target.x, target.y).def) mods.push("pinewood −1");
  if (terrainAt(target.x, target.y).cover) mods.push("stone cover −1");
  if (target.kind === "bulwark") mods.push("armour −1");
  return [`${u.name} → ${target.name}: ${dmg} damage${kill ? " — KILL ☠" : ` (${target.hp} → ${target.hp - dmg} HP)`}`,
    `Always hits. ${mods.length ? "Modifiers: " + mods.join(", ") + "." : "No terrain modifiers."}${extra}`];
}
function updateForecast() {
  const box = $("forecast");
  const u = G && G.sel, h = G && G.hover;
  if (!u || !h || u.acted || G.phase !== "player") { box.style.display = "none"; return; }
  const target = unitAt(h.x, h.y);
  const [mn, mx] = G.mode === "ability" ? abilityRange(u) : [u.minR, u.maxR];
  if (!target || target.side !== "enemy" || dist(u, target) < mn || dist(u, target) > mx) {
    box.style.display = "none"; return;
  }
  const [big, text] = forecastFor(u, target, G.mode === "ability");
  $("fBig").textContent = big; $("fText").innerHTML = text;
  box.style.display = "block";
}
function coach() {
  const el = $("coach");
  if (!G || G.idx !== 0 || G.over) { el.style.display = "none"; return; }
  const steps = [
    "Click <b>Mara the Warden</b>, then a <b>blue tile</b> to move. Undo is free.",
    "Now click <b>Attack</b> (or just click a beast in the red tiles). The forecast is exact.",
    "Orange tiles are where beasts <b>will</b> strike. End the turn and watch them keep their word.",
    "Shove beasts <b>into the sea</b> — it drowns them outright. You have this, keeper.",
  ];
  const s = G.turn === 1 ? (G.sel && G.sel.movedFrom ? 1 : G.heroes.some((h) => h.acted) ? 2 : 0) : 3;
  el.innerHTML = steps[s]; el.style.display = "block";
}

// ---------------------------------------------------------------- rendering
const cv = $("board"), ctx = cv.getContext("2d");
let timeMs = 0;
function tileShade(x, y) { return ((x * 7 + y * 13) % 5) / 5; } // stable variation
function drawTerrain(x, y) {
  const c = G.terrain[y][x], px = x * TILE, py = y * TILE, v = tileShade(x, y);
  const base = { ".": ["#3f7a4a", "#478654"], f: ["#2c5c38", "#326845"], s: ["#8a7a5c", "#96855f"],
    "^": ["#b8a06a", "#c2ab72"], "~": ["#1d5f7a", "#226a86"], "#": ["#5a4a3a", "#63523f"],
    B: ["#7a5c3a", "#85663f"], L: ["#6b7a4a", "#758551"], "*": ["#b8a06a", "#c9b57c"] }[c];
  ctx.fillStyle = base[(x + y) % 2];
  ctx.fillRect(px, py, TILE, TILE);
  ctx.strokeStyle = "rgba(10,20,16,.35)"; ctx.lineWidth = 2;
  ctx.strokeRect(px + 1, py + 1, TILE - 2, TILE - 2);
  ctx.save(); ctx.translate(px, py);
  if (c === ".") { // grass tufts
    ctx.strokeStyle = "rgba(190,230,160,.5)"; ctx.lineWidth = 2.4;
    for (let i = 0; i < 3; i++) {
      const gx = 18 + ((x * 31 + y * 17 + i * 29) % 64), gy = 70 + ((x * 13 + i * 19) % 20);
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 4, gy - 11);
      ctx.moveTo(gx + 5, gy); ctx.lineTo(gx + 8, gy - 13); ctx.stroke();
    }
  } else if (c === "f") { // pines
    for (const [tx, ty, s] of [[30, 62, 1], [62, 52, 1.25], [46, 78, 0.85]]) {
      ctx.fillStyle = "#4a3520"; ctx.fillRect(tx - 3, ty, 6, 12);
      ctx.fillStyle = "#1e4a2a";
      for (let i = 0; i < 3; i++) {
        const wdt = (26 - i * 6) * s, yy = ty - i * 15 * s;
        ctx.beginPath(); ctx.moveTo(tx - wdt / 2, yy); ctx.lineTo(tx + wdt / 2, yy);
        ctx.lineTo(tx, yy - 22 * s); ctx.closePath(); ctx.fill();
      }
    }
    ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.font = "700 17px sans-serif";
    ctx.fillText("+1🛡", 6, 22);
  } else if (c === "s") { // stone cover block
    ctx.fillStyle = "#6e6250"; roundRect(16, 34, 68, 46, 8); ctx.fill();
    ctx.fillStyle = "#84755c"; roundRect(16, 34, 68, 16, 8); ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,.3)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(38, 36); ctx.lineTo(38, 78); ctx.moveTo(62, 36); ctx.lineTo(62, 78); ctx.stroke();
    ctx.fillStyle = "#fff"; ctx.font = "700 16px sans-serif"; ctx.fillText("cover", 26, 26);
  } else if (c === "^") { // high ground chevrons
    ctx.strokeStyle = "rgba(90,64,20,.65)"; ctx.lineWidth = 6; ctx.lineCap = "round";
    for (let i = 0; i < 2; i++) {
      ctx.beginPath(); ctx.moveTo(26, 66 - i * 20); ctx.lineTo(50, 46 - i * 20); ctx.lineTo(74, 66 - i * 20); ctx.stroke();
    }
    ctx.fillStyle = "#5a4014"; ctx.font = "800 17px sans-serif"; ctx.fillText("+1⚔", 34, 24);
  } else if (c === "~") { // animated sea
    ctx.strokeStyle = "rgba(160,225,255,.75)"; ctx.lineWidth = 3.4; ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const wy = 26 + i * 24, off = Math.sin(timeMs / 480 + x * 1.3 + y + i * 2) * 7;
      ctx.beginPath();
      ctx.moveTo(12 + off, wy); ctx.quadraticCurveTo(30 + off, wy - 8, 48 + off, wy);
      ctx.quadraticCurveTo(66 + off, wy + 8, 86 + off, wy); ctx.stroke();
    }
  } else if (c === "#") { // cliff
    ctx.fillStyle = "#46392c";
    ctx.beginPath(); ctx.moveTo(6, 92); ctx.lineTo(30, 26); ctx.lineTo(52, 52); ctx.lineTo(70, 18);
    ctx.lineTo(94, 92); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.16)";
    ctx.beginPath(); ctx.moveTo(70, 18); ctx.lineTo(94, 92); ctx.lineTo(74, 92); ctx.closePath(); ctx.fill();
  } else if (c === "B") { // oil barrel
    ctx.fillStyle = "#8a3a20"; roundRect(30, 22, 40, 58, 9); ctx.fill();
    ctx.fillStyle = "#c94f2e"; roundRect(30, 22, 40, 18, 9); ctx.fill();
    ctx.strokeStyle = "#5e2812"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(30, 48); ctx.lineTo(70, 48); ctx.moveTo(30, 66); ctx.lineTo(70, 66); ctx.stroke();
    ctx.fillStyle = "#ffd166"; ctx.font = "900 24px sans-serif"; ctx.textAlign = "center";
    ctx.fillText("!", 50, 46); ctx.textAlign = "left";
    const glow = 0.35 + 0.25 * Math.sin(timeMs / 260 + x);
    ctx.strokeStyle = `rgba(255,122,69,${glow})`; ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, TILE - 8, TILE - 8);
  } else if (c === "L") { // lantern objective
    const lamp = lanternAt(x, y);
    ctx.fillStyle = "#3a2c1a"; ctx.fillRect(46, 44, 8, 48);
    ctx.fillRect(30, 88, 40, 7);
    if (lamp) {
      const pulse = 0.75 + 0.25 * Math.sin(timeMs / 300 + x * 2);
      const g = ctx.createRadialGradient(50, 32, 4, 50, 32, 52 * pulse);
      g.addColorStop(0, "rgba(255,214,120,.95)"); g.addColorStop(0.4, "rgba(255,170,60,.45)");
      g.addColorStop(1, "rgba(255,150,40,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(50, 32, 52 * pulse, 0, 7); ctx.fill();
      ctx.fillStyle = "#2a1c0c"; roundRect(36, 14, 28, 36, 7); ctx.fill();
      ctx.fillStyle = "#ffd166"; roundRect(41, 19, 18, 26, 5); ctx.fill();
      ctx.fillStyle = "#fff3c4"; ctx.beginPath(); ctx.arc(50, 32, 6.5, 0, 7); ctx.fill();
      if (lamp.maxHp < 90) hpBar(14, 4, 72, lamp.hp, lamp.maxHp, "#ffc857");
    } else {
      ctx.fillStyle = "#222"; roundRect(36, 14, 28, 36, 7); ctx.fill();
      ctx.strokeStyle = "#888"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(40, 18); ctx.lineTo(60, 46); ctx.moveTo(60, 18); ctx.lineTo(40, 46); ctx.stroke();
    }
  } else if (c === "*") { // beacon
    ctx.fillStyle = "#6e6250"; ctx.beginPath();
    ctx.moveTo(30, 92); ctx.lineTo(42, 34); ctx.lineTo(58, 34); ctx.lineTo(70, 92); ctx.closePath(); ctx.fill();
    const pulse = 0.7 + 0.3 * Math.sin(timeMs / 240);
    ctx.fillStyle = `rgba(255,220,120,${pulse})`;
    ctx.beginPath(); ctx.arc(50, 26, 13, 0, 7); ctx.fill();
    ctx.fillStyle = "#7a5410"; ctx.font = "900 22px sans-serif"; ctx.textAlign = "center";
    ctx.fillText("★", 50, 34); ctx.textAlign = "left";
  }
  ctx.restore();
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function hpBar(x, y, w, hp, max, color) {
  ctx.fillStyle = "rgba(6,12,18,.8)"; roundRect(x - 1, y - 1, w + 2, 11, 5); ctx.fill();
  ctx.fillStyle = hp <= max / 3 ? "#ff5470" : color || "#7ee08a";
  if (hp > 0) { roundRect(x, y, Math.max(6, (w * hp) / max), 9, 4); ctx.fill(); }
  ctx.fillStyle = "#fff"; ctx.font = "800 11px sans-serif"; ctx.textAlign = "center";
  ctx.fillText(hp + "/" + max, x + w / 2, y + 9); ctx.textAlign = "left";
}
function drawUnit(u) {
  if (u.dead) return;
  // smooth glide toward logical tile
  u.px += (u.x - u.px) * 0.22; u.py += (u.y - u.py) * 0.22;
  if (Math.abs(u.x - u.px) < 0.01) u.px = u.x;
  if (Math.abs(u.y - u.py) < 0.01) u.py = u.y;
  const base = u.side === "hero" ? CLASSES[u.kind] : ENEMIES[u.kind];
  const bob = Math.sin(timeMs / 420 + u.id * 1.7) * 2.4;
  const cx = u.px * TILE + 50, cy = u.py * TILE + 56 + bob;
  const lunge = u.lunge > 0 ? Math.sin(u.lunge * Math.PI) * 12 : 0;
  if (u.lunge > 0) u.lunge = Math.max(0, u.lunge - 0.06);
  // shadow + team ring
  ctx.fillStyle = "rgba(0,0,0,.32)";
  ctx.beginPath(); ctx.ellipse(cx, u.py * TILE + 88, 30, 9, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = u.side === "hero" ? "#5db9ff" : "#ff5470";
  ctx.lineWidth = G.sel === u ? 5 : 3;
  ctx.beginPath(); ctx.ellipse(cx, u.py * TILE + 88, 34, 11, 0, 0, 7); ctx.stroke();
  if (G.sel === u) {
    ctx.strokeStyle = `rgba(255,200,87,${0.6 + 0.4 * Math.sin(timeMs / 180)})`;
    ctx.lineWidth = 3; ctx.setLineDash([8, 6]);
    ctx.strokeRect(u.x * TILE + 4, u.y * TILE + 4, TILE - 8, TILE - 8);
    ctx.setLineDash([]);
  }
  const dim = u.side === "hero" && u.acted;
  ctx.save();
  ctx.translate(cx + (u.side === "hero" ? lunge : -lunge), cy);
  if (dim) ctx.globalAlpha = 0.55;
  // body silhouette per kind — shape language differs, not just colour
  ctx.fillStyle = base.color; ctx.strokeStyle = base.dark; ctx.lineWidth = 3.4;
  const body = (path) => { ctx.beginPath(); path(); ctx.closePath(); ctx.fill(); ctx.stroke(); };
  if (u.kind === "warden") body(() => { ctx.moveTo(-24, 26); ctx.lineTo(-24, -8); ctx.quadraticCurveTo(0, -34, 24, -8); ctx.lineTo(24, 26); ctx.quadraticCurveTo(0, 36, -24, 26); });
  else if (u.kind === "archer") body(() => { ctx.moveTo(0, -36); ctx.lineTo(20, 28); ctx.lineTo(-20, 28); });
  else if (u.kind === "tide") body(() => { ctx.arc(0, 2, 27, 0, 7); });
  else if (u.kind === "spark") body(() => { ctx.moveTo(6, -38); ctx.lineTo(-16, 4); ctx.lineTo(-2, 4); ctx.lineTo(-8, 30); ctx.lineTo(18, -8); ctx.lineTo(3, -8); });
  else if (u.kind === "brute") body(() => { ctx.moveTo(-30, 28); ctx.lineTo(-32, -14); ctx.quadraticCurveTo(0, -38, 32, -14); ctx.lineTo(30, 28); });
  else if (u.kind === "spitter") body(() => { ctx.ellipse(0, 6, 30, 22, 0, 0, 7); });
  else if (u.kind === "skitter") body(() => { ctx.ellipse(0, 14, 32, 17, 0, 0, 7); });
  else if (u.kind === "bulwark") body(() => { ctx.moveTo(-34, 28); ctx.lineTo(-34, -20); ctx.lineTo(34, -20); ctx.lineTo(34, 28); });
  // face
  ctx.fillStyle = "#16222e";
  const eyeY = u.kind === "skitter" ? 8 : -8;
  ctx.beginPath(); ctx.arc(-9, eyeY, 3.6, 0, 7); ctx.arc(9, eyeY, 3.6, 0, 7); ctx.fill();
  if (u.side === "enemy") { // angry brows + fangs
    ctx.strokeStyle = "#16222e"; ctx.lineWidth = 3.4; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-15, eyeY - 9); ctx.lineTo(-4, eyeY - 4);
    ctx.moveTo(15, eyeY - 9); ctx.lineTo(4, eyeY - 4); ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.moveTo(-8, 8); ctx.lineTo(-4, 16); ctx.lineTo(0, 8);
    ctx.moveTo(2, 8); ctx.lineTo(6, 16); ctx.lineTo(10, 8); ctx.fill();
  } else { // keeper smile + class glyph badge
    ctx.strokeStyle = "#16222e"; ctx.lineWidth = 3; ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(0, 2, 8, 0.25, Math.PI - 0.25); ctx.stroke();
  }
  if (u.kind === "brute" || u.kind === "bulwark") { // horns
    ctx.fillStyle = "#f4ecd8";
    ctx.beginPath(); ctx.moveTo(-30, -18); ctx.lineTo(-44, -38); ctx.lineTo(-18, -28); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(30, -18); ctx.lineTo(44, -38); ctx.lineTo(18, -28); ctx.closePath(); ctx.fill();
  }
  if (u.flash > 0) {
    ctx.globalAlpha = u.flash * 0.75; ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(0, 0, 34, 0, 7); ctx.fill();
    u.flash = Math.max(0, u.flash - 0.07);
  }
  ctx.restore();
  // name + hp + status
  ctx.font = "800 15px sans-serif"; ctx.textAlign = "center";
  ctx.fillStyle = "rgba(6,12,18,.72)";
  const label = u.side === "hero" ? u.name : u.name;
  const tw = ctx.measureText(label).width + 14;
  roundRect(cx - tw / 2, u.py * TILE + 2, tw, 20, 9); ctx.fill();
  ctx.fillStyle = u.side === "hero" ? "#bfe3ff" : "#ffc4cd";
  ctx.fillText(label, cx, u.py * TILE + 17);
  ctx.textAlign = "left";
  hpBar(cx - 32, u.py * TILE + 90, 64, u.hp, u.maxHp, u.side === "hero" ? "#7ee08a" : "#ff8a5c");
  const st = [];
  if (u.status.stun) st.push("✦");
  if (u.status.root) st.push("⚓");
  if (u.side === "hero" && u.cd > 0) st.push("CD" + u.cd);
  if (u.side === "hero" && u.cd === 0 && !u.acted) st.push("✦");
  if (st.length) { ctx.font = "16px sans-serif"; ctx.fillText(st.join(" "), cx + 26, u.py * TILE + 30); }
}
function drawHighlights() {
  const u = G.sel;
  // enemy telegraphs first (under everything interactive)
  if (G.phase === "player") {
    for (const e of G.enemies) {
      if (e.dead || !e.intent || e.intent.type !== "attack") continue;
      const it = e.intent, px = it.tx * TILE, py = it.ty * TILE;
      const pulse = 0.34 + 0.16 * Math.sin(timeMs / 200);
      ctx.fillStyle = `rgba(255,90,40,${pulse})`; ctx.fillRect(px + 3, py + 3, TILE - 6, TILE - 6);
      ctx.strokeStyle = "#ff7a45"; ctx.lineWidth = 3.4;
      ctx.strokeRect(px + 4, py + 4, TILE - 8, TILE - 8);
      // arrow from beast to target tile
      ctx.strokeStyle = "rgba(255,122,69,.85)"; ctx.lineWidth = 4; ctx.setLineDash([7, 6]);
      ctx.beginPath(); ctx.moveTo(e.x * TILE + 50, e.y * TILE + 50);
      ctx.lineTo(px + 50, py + 50); ctx.stroke(); ctx.setLineDash([]);
      // damage badge
      ctx.fillStyle = "#c93a1e"; ctx.beginPath(); ctx.arc(px + 82, py + 20, 17, 0, 7); ctx.fill();
      ctx.strokeStyle = "#ffd9c9"; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.font = "900 19px sans-serif"; ctx.textAlign = "center";
      ctx.fillText(it.dmg, px + 82, py + 27); ctx.textAlign = "left";
    }
    // spawn telegraphs
    for (const [, kind, sx, sy] of spawnTelegraphs()) {
      ctx.strokeStyle = "#ff5470"; ctx.lineWidth = 3; ctx.setLineDash([6, 6]);
      ctx.strokeRect(sx * TILE + 6, sy * TILE + 6, TILE - 12, TILE - 12); ctx.setLineDash([]);
      ctx.fillStyle = "#ff9db0"; ctx.font = "800 15px sans-serif"; ctx.textAlign = "center";
      ctx.fillText("⚠ " + ENEMIES[kind].name, sx * TILE + 50, sy * TILE + 56); ctx.textAlign = "left";
    }
  }
  if (!u || u.acted || G.phase !== "player" || G.over) return;
  if (G.mode === "move" && !u.movedFrom) {
    for (const node of reachable(u).values()) {
      ctx.fillStyle = "rgba(93,185,255,.34)";
      ctx.fillRect(node.x * TILE + 3, node.y * TILE + 3, TILE - 6, TILE - 6);
      ctx.fillStyle = "rgba(220,240,255,.9)";
      ctx.beginPath(); ctx.arc(node.x * TILE + 50, node.y * TILE + 50, 6, 0, 7); ctx.fill();
    }
  }
  const [mn, mx] = G.mode === "ability" ? abilityRange(u) : [u.minR, u.maxR];
  for (const t of targetsInRange(u, mn, mx, "enemy")) {
    ctx.strokeStyle = G.mode === "ability" ? "#c792ff" : "#ff5470";
    ctx.lineWidth = 4;
    ctx.strokeRect(t.x * TILE + 3, t.y * TILE + 3, TILE - 6, TILE - 6);
    ctx.fillStyle = G.mode === "ability" ? "rgba(199,146,255,.18)" : "rgba(255,84,112,.16)";
    ctx.fillRect(t.x * TILE + 3, t.y * TILE + 3, TILE - 6, TILE - 6);
  }
  if (G.hover && inB(G.hover.x, G.hover.y)) {
    ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 2.6;
    ctx.strokeRect(G.hover.x * TILE + 2, G.hover.y * TILE + 2, TILE - 4, TILE - 4);
  }
  // keyboard cursor
  ctx.strokeStyle = "rgba(255,200,87,.9)"; ctx.lineWidth = 2.6; ctx.setLineDash([4, 5]);
  ctx.strokeRect(G.cursor.x * TILE + 7, G.cursor.y * TILE + 7, TILE - 14, TILE - 14);
  ctx.setLineDash([]);
}
function render(ts) {
  timeMs = ts || 0;
  requestAnimationFrame(render);
  if (!G) return;
  ctx.save();
  if (G.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
    G.shake *= 0.86;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) drawTerrain(x, y);
  drawHighlights();
  const units = G.heroes.concat(G.enemies).filter((u) => !u.dead).sort((a, b) => a.py - b.py);
  for (const u of units) drawUnit(u);
  // particles
  G.particles = G.particles.filter((p) => p.life > 0);
  for (const p of G.particles) {
    p.x += p.vx; p.y += p.vy; p.vy += 0.09; p.life -= p.decay;
    ctx.globalAlpha = clamp(p.life, 0, 1); ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * p.life + 0.6, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // floating damage numbers
  G.floaters = G.floaters.filter((f) => f.life > 0);
  for (const f of G.floaters) {
    f.y -= 0.85; f.life -= 0.014;
    ctx.globalAlpha = clamp(f.life * 1.4, 0, 1);
    ctx.font = `900 ${f.big ? 34 : 25}px sans-serif`; ctx.textAlign = "center";
    ctx.lineWidth = 5; ctx.strokeStyle = "rgba(8,14,20,.85)";
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
    ctx.textAlign = "left";
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

// -------------------------------------------------------------------- input
function tileFromEvent(ev) {
  const r = cv.getBoundingClientRect();
  const x = Math.floor(((ev.clientX - r.left) / r.width) * W);
  const y = Math.floor(((ev.clientY - r.top) / r.height) * H);
  return inB(x, y) ? { x, y } : null;
}
function clickTile(t) {
  if (!G || G.over || busy || G.phase !== "player") return;
  audio();
  G.cursor = { x: t.x, y: t.y };
  const clicked = unitAt(t.x, t.y);
  const u = G.sel;
  // Attack / ability on a highlighted beast
  if (u && !u.acted && clicked && clicked.side === "enemy") {
    const ability = G.mode === "ability";
    const [mn, mx] = ability ? abilityRange(u) : [u.minR, u.maxR];
    if (dist(u, clicked) >= mn && dist(u, clicked) <= mx && (!ability || u.cd === 0)) {
      heroAttack(u, clicked, ability);
      const next = G.heroes.find((h) => !h.dead && !h.acted);
      if (next && !G.over) selectUnit(next);
      return;
    }
    // out of range: explain instead of ignoring
    const e = clicked;
    log(`<b>${e.name}</b> (${ENEMIES[e.kind].blurb}) HP ${e.hp}/${e.maxHp}` +
      (e.intent && e.intent.type === "attack" ? ` — will strike the orange tile for ${e.intent.dmg}.` : "."), "bad");
    SFX.select(); return;
  }
  if (clicked && clicked.side === "hero") { selectUnit(clicked); return; }
  if (u && !u.acted && !u.movedFrom && G.mode === "move") {
    const node = reachable(u).get(key(t.x, t.y));
    if (node) { moveHero(u, node); return; }
  }
  // Barrel click with a keeper in range: shoot the barrel
  if (u && !u.acted && G.terrain[t.y][t.x] === "B" && dist(u, t) >= u.minR && dist(u, t) <= u.maxR) {
    log(`<b>${u.name}</b> shoots the oil barrel!`, "gold");
    explodeBarrel(t.x, t.y);
    finishAction(u);
    const next = G.heroes.find((h) => !h.dead && !h.acted);
    if (next && !G.over) selectUnit(next);
    return;
  }
  if (G.terrain[t.y][t.x] === "B") log("An <b>oil barrel</b>: 3 damage to every neighbour when it blows. Shoot it or shove a beast into it.");
}
cv.addEventListener("pointerdown", (ev) => { const t = tileFromEvent(ev); if (t) clickTile(t); });
cv.addEventListener("pointermove", (ev) => {
  const t = tileFromEvent(ev);
  G.hover = t; updateForecast();
});
cv.addEventListener("pointerleave", () => { if (G) { G.hover = null; updateForecast(); } });
document.addEventListener("keydown", (ev) => {
  if (!G) return;
  const k = ev.key.toLowerCase();
  if (k === "tab") {
    ev.preventDefault();
    const ready = G.heroes.filter((h) => !h.dead && !h.acted);
    if (ready.length) selectUnit(ready[(ready.indexOf(G.sel) + 1) % ready.length] || ready[0]);
  } else if (k.startsWith("arrow")) {
    ev.preventDefault();
    const d = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] }[k];
    G.cursor.x = clamp(G.cursor.x + d[0], 0, W - 1);
    G.cursor.y = clamp(G.cursor.y + d[1], 0, H - 1);
    G.hover = { ...G.cursor }; updateForecast();
  } else if (k === "enter" || k === " ") { ev.preventDefault(); clickTile({ ...G.cursor }); }
  else if (k === "e") endTurn();
  else if (k === "u") undoMove();
  else if (k === "r") rewind();
  else if (k === "m") toggleMute();
  else if (k === "escape") { G.mode = "move"; refreshSel(); }
  else if (k === "a" && G.sel && !G.sel.acted) { G.mode = G.mode === "attack" ? "move" : "attack"; refreshSel(); }
  else if (k === "q" && G.sel && !G.sel.acted && G.sel.cd === 0) { G.mode = G.mode === "ability" ? "move" : "ability"; refreshSel(); }
});
function undoMove() {
  const u = G && G.sel;
  if (!u || !u.movedFrom || u.acted || busy) return;
  u.x = u.movedFrom.x; u.y = u.movedFrom.y; u.movedFrom = null;
  SFX.select(); log(`<b>${u.name}</b> steps back. No harm done.`);
  refreshSel(); coach();
}
function toggleMute() {
  save.muted = !save.muted; persist();
  $("btnMute").textContent = save.muted ? "♪̶" : "♪";
  if (!save.muted) SFX.select();
}

// --------------------------------------------------------------- campaign UI
function missionGridHTML() {
  return `<div class="missions">` + MISSIONS.map((m, i) => {
    const locked = i > save.unlocked;
    const stars = save.stars[i] || 0;
    return `<button class="mission ${locked ? "locked" : ""} ${stars ? "done" : ""}" data-mission="${i}" ${locked ? "disabled" : ""}>
      <div class="n">Island ${i + 1}${locked ? " · locked" : ""}</div>
      <div class="t">${m.title}</div>
      <div class="o">${m.objText}</div>
      <div class="stars">${"★".repeat(stars)}${"☆".repeat(3 - stars)}</div>
    </button>`;
  }).join("") + `</div>`;
}
function wireMissionGrid(root) {
  root.querySelectorAll("[data-mission]").forEach((b) => {
    b.onclick = () => {
      $("ovTitle").classList.remove("on");
      startMission(Number(b.dataset.mission));
    };
  });
}
function showTitle() {
  $("titleMissions").innerHTML = missionGridHTML() +
    (save.upgrades.length ? `<p class="lead" style="font-size:14px">Blessings held: ${save.upgrades.map((id) => UPGRADES.find((u) => u.id === id).name).join(" · ")}</p>` : "");
  wireMissionGrid($("titleMissions"));
  $("ovTitle").classList.add("on");
}
$("btnPlay").onclick = () => { $("ovTitle").classList.remove("on"); startMission(clamp(save.unlocked, 0, MISSIONS.length - 1)); };
$("btnSkirmish").onclick = () => {
  $("ovTitle").classList.remove("on");
  const seed = 1 + ((Math.random() * 9999) | 0);
  startMission(-1, { skirmish: true, seed });
  log(`Skirmish seed <b>#${seed}</b> — share it, the island is identical for everyone.`, "gold");
};
$("btnHow").onclick = () => $("ovHelp").classList.add("on");
$("btnHelp").onclick = () => $("ovHelp").classList.add("on");
$("btnHelpClose").onclick = () => $("ovHelp").classList.remove("on");
$("btnMap").onclick = showTitle;
$("btnMute").onclick = toggleMute;
$("btnResetSave").onclick = () => {
  save = { unlocked: 0, stars: {}, upgrades: [], muted: save.muted };
  persist(); $("ovHelp").classList.remove("on"); showTitle();
  log("Saved campaign erased. Fresh light, fresh storm.", "gold");
};
$("btnAttack").onclick = () => { if (G.sel) { G.mode = G.mode === "attack" ? "move" : "attack"; SFX.select(); refreshSel(); } };
$("btnAbility").onclick = () => { if (G.sel && G.sel.cd === 0) { G.mode = G.mode === "ability" ? "move" : "ability"; SFX.select(); refreshSel(); } };
$("btnWait").onclick = () => {
  const u = G.sel; if (!u || u.acted) return;
  log(`<b>${u.name}</b> holds position, lantern high.`);
  finishAction(u);
  const next = G.heroes.find((h) => !h.dead && !h.acted);
  if (next && !G.over) selectUnit(next);
};
$("btnUndo").onclick = undoMove;
$("btnRewind").onclick = rewind;
$("btnRestart").onclick = () => { if (busy) return; startMission(G.idx < 0 ? -1 : G.idx, G.idx < 0 ? { skirmish: true, seed: 7 } : {}); };
$("btnEnd").onclick = endTurn;
$("btnUpSkip").onclick = () => { $("ovUpgrade").classList.remove("on"); startMission(G.idx + 1); };
$("btnEndNext").onclick = () => { $("ovEnd").classList.remove("on"); startMission(G.idx + 1); };
$("btnEndRetry").onclick = () => { $("ovEnd").classList.remove("on"); startMission(G.idx < 0 ? -1 : G.idx, G.idx < 0 ? { skirmish: true, seed: 7 } : {}); };
$("btnEndMap").onclick = () => { $("ovEnd").classList.remove("on"); showTitle(); };

// ------------------------------------------------------------ screenshot rig
// ?shot=battle|campaign|blast|upgrade stages a deterministic, readable state
// for the entry screenshots. Normal play never takes these branches.
const params = new URLSearchParams(location.search);
function stageShot(kind) {
  if (kind === "campaign") {
    save.unlocked = 4; save.stars = { 0: 3, 1: 3, 2: 2, 3: 2 };
    save.upgrades = ["push", "cd"];
    startMission(2); showTitle();
  } else if (kind === "battle") {
    startMission(2);
    // mid-battle: heroes advanced, one beast hurt, forecast open on the brute
    const [mara, fen, sella, ivo] = G.heroes;
    mara.x = mara.px = 7; mara.y = mara.py = 4;
    fen.x = fen.px = 4; fen.y = fen.py = 5;
    sella.x = sella.px = 5; sella.y = sella.py = 2;
    ivo.x = ivo.px = 5; ivo.y = ivo.py = 7;
    const brute = G.enemies[0]; brute.hp = 3;
    G.turn = 3; planIntents(); selectUnit(mara);
    G.mode = "move"; G.hover = { x: brute.x, y: brute.y };
    refreshSel(); updateHud();
    log("<b>Mara</b> hits <b>Brute</b> for 2 — shoved toward the sea.", "good");
    log("The Spitter will strike the orange tile for 2. Move Fen or pin it!", "bad");
  } else if (kind === "blast") {
    startMission(1);
    const [mara, fen, ivo] = G.heroes;
    mara.x = mara.px = 4; mara.y = mara.py = 4;
    ivo.x = ivo.px = 5; ivo.y = ivo.py = 3;
    const sk = G.enemies[0]; sk.x = sk.px = 5; sk.y = sk.py = 2;
    const sk2 = G.enemies[1]; sk2.x = sk2.px = 7; sk2.y = sk2.py = 3;
    G.turn = 2; planIntents(); selectUnit(ivo); updateHud();
    setTimeout(() => { explodeBarrel(4, 2); floater(5, 2, "-3", "#ffd166", true); }, 350);
  } else if (kind === "upgrade") {
    startMission(1);
    G.stars = 3;
    showUpgradeOrEnd("The storm breaks. The light holds.", 3);
  }
}
// --------------------------------------------------------------------- init
$("btnMute").textContent = save.muted ? "♪̶" : "♪";
const shot = params.get("shot");
if (shot) stageShot(shot);
else { startMission(clamp(save.unlocked, 0, MISSIONS.length - 1)); showTitle(); }
requestAnimationFrame(render);
// Test hooks (harmless in production): let an automated play-test drive the
// real game logic and read real state.
window.__lanternfall = { get G() { return G; }, startMission, clickTile, endTurn, rewind,
  selectUnit, reachable, planIntents, MISSIONS };
