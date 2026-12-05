/* Fleet Royale rules engine: pure functions, no DOM. Shared by local and online play. */
(function (root) {
  const N = 16, Q = 8;
  const SHIPS = [
    { k: 'carrier', n: 'Carrier', len: 4 },
    { k: 'battleship', n: 'Battleship', len: 3 },
    { k: 'cruiser', n: 'Cruiser', len: 3 },
    { k: 'patrol', n: 'Patrol boat', len: 2 },
  ];
  const COLORS = ['#ff5a4e', '#3fa9ff', '#ffc53d', '#45e08a'];
  // ends: whether using it ends your turn. dirs: aim directions the player can rotate through.
  const WEAPONS = {
    fire: { n: 'Shell', cost: 0, ends: true, d: 'One square. Free.' },
    radar: { n: 'Radar', cost: 2, ends: false, d: 'Counts hidden ship squares in a 3×3 area. You still get to fire.' },
    air: { n: 'Airstrike', cost: 3, ends: true, dirs: ['h', 'v'], d: 'Bombs three squares in a row, even across two zones.' },
    torpedo: { n: 'Torpedo', cost: 3, ends: true, dirs: ['e', 's', 'w', 'n'], d: 'Runs up to 4 squares in a line and strikes the first ship it meets. Clear water it crosses is marked.' },
    cluster: { n: 'Cluster bomb', cost: 4, ends: true, d: 'Blankets a 2×2 block.' },
    incendiary: { n: 'Incendiary', cost: 3, ends: true, d: 'One square. On a hit, fire spreads to another part of the same ship.' },
    drone: { n: 'Recon drone', cost: 2, ends: false, d: "Reveals the exact spot of one hidden ship square in a chosen enemy's zone. You still get to fire." },
    jammer: { n: 'Jammer', cost: 3, ends: false, d: "Drains all of a chosen enemy's energy. You still get to fire." },
    repair: { n: 'Damage control', cost: 4, ends: true, d: 'Patches one damaged square on one of your ships that is still afloat.' },
    thunder: { n: 'Thunder strike', cost: 6, ends: true, d: 'Missile barrage on a 3×3 area.' },
  };
  const SPECIALS = Object.keys(WEAPONS).filter((k) => k !== 'fire');
  const DEFAULT_KIT = ['radar', 'air'];
  const MAX_ENERGY = 8;

  const key = (x, y) => x + ',' + y;
  const zoneOf = (x, y) => (x >= Q ? 1 : 0) + (y >= Q ? 2 : 0);
  const origin = (z) => [(z & 1) * Q, (z >> 1) * Q];
  const inBoard = (x, y) => x >= 0 && y >= 0 && x < N && y < N;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const costOf = (P, w) => (w === 'fire' ? 0 : Math.max(1, WEAPONS[w].cost - ((P && P.mk && P.mk[w]) >= 2 ? 1 : 0)));
  const DV = { h: [1, 0], v: [0, 1], e: [1, 0], w: [-1, 0], s: [0, 1], n: [0, -1] };

  function shipCells(x, y, len, dir) {
    const c = [];
    for (let i = 0; i < len; i++) c.push(dir === 'h' ? [x + i, y] : [x, y + i]);
    return c;
  }
  function canPlace(fleet, z, cells, ignore) {
    const taken = new Set();
    fleet.forEach((s, i) => {
      if (i === ignore) return;
      s.cells.forEach(([a, b]) => { for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) taken.add(key(a + dx, b + dy)); });
    });
    return cells.every(([x, y]) => inBoard(x, y) && zoneOf(x, y) === z && !taken.has(key(x, y)));
  }
  function randomFleet(z, rnd = Math.random) {
    for (let attempt = 0; attempt < 200; attempt++) {
      const [ox, oy] = origin(z); const fleet = []; let ok = true;
      for (const s of SHIPS) {
        let placed = false;
        for (let t = 0; t < 100 && !placed; t++) {
          const dir = rnd() < 0.5 ? 'h' : 'v';
          const cells = shipCells(ox + Math.floor(rnd() * Q), oy + Math.floor(rnd() * Q), s.len, dir);
          if (canPlace(fleet, z, cells)) { fleet.push({ k: s.k, dir, cells }); placed = true; }
        }
        if (!placed) { ok = false; break; }
      }
      if (ok) return fleet;
    }
    throw new Error('could not place fleet');
  }
  function validFleet(fleet, z) {
    if (!Array.isArray(fleet) || fleet.length !== SHIPS.length) return false;
    for (let i = 0; i < SHIPS.length; i++) {
      const s = fleet[i];
      if (!s || s.k !== SHIPS[i].k || !Array.isArray(s.cells) || s.cells.length !== SHIPS[i].len) return false;
      if (!canPlace(fleet.slice(0, i), z, s.cells)) return false;
    }
    return true;
  }
  function cleanKit(kit) {
    const k = (Array.isArray(kit) ? kit : DEFAULT_KIT).filter((w, i, a) => SPECIALS.includes(w) && a.indexOf(w) === i).slice(0, 3);
    return k.length ? k : DEFAULT_KIT.slice();
  }

  // players: [{id,name,bot,fleet,kit,mk,skin,rank}] — index = seat = zone
  function newGame(players, rnd = Math.random) {
    const ps = players.map((p, i) => ({
      id: p.id, name: p.name, bot: !!p.bot, color: COLORS[i], skin: p.skin || 'standard', rank: p.rank | 0,
      kit: cleanKit(p.kit), mk: p.mk && typeof p.mk === 'object' ? p.mk : {}, lvl: p.lvl == null ? 1 : p.lvl,
      fleet: p.fleet || randomFleet(i, rnd), energy: 1, alive: true, hits: 0, shots: 0,
      st: { use: {}, hitw: {}, sinks: 0, kills: 0, carriers: 0, lost: 0 },
    }));
    return {
      v: 2, gid: Math.floor(rnd() * 1e9).toString(36) + Date.now().toString(36), status: 'playing', players: ps,
      turn: Math.floor(rnd() * ps.length), round: 1, shots: {}, radar: [], intel: [], sunk: [], out: [],
      winner: null, seq: 0, last: [], log: [], turnAt: Date.now(),
    };
  }

  const isHit = (G, x, y) => G.shots[key(x, y)] && G.shots[key(x, y)].r === 'h';
  const shipHit = (G, cells) => cells.every(([x, y]) => isHit(G, x, y));
  const isSunk = (G, p, i) => G.sunk.some((s) => s.p === p && s.i === i);
  const enemyZone = (G, me, z) => z !== me && z < G.players.length && G.players[z].alive;
  function targetable(G, me, x, y) {
    return inBoard(x, y) && enemyZone(G, me, zoneOf(x, y)) && !G.shots[key(x, y)];
  }
  function shipAt(G, x, y) {
    const z = zoneOf(x, y); const p = G.players[z]; if (!p) return null;
    for (let i = 0; i < p.fleet.length; i++) if (p.fleet[i].cells.some(([a, b]) => a === x && b === y)) return { p: z, i };
    return null;
  }
  function nextTurn(G) {
    const n = G.players.length; let t = G.turn;
    for (let i = 0; i < n; i++) { t = (t + 1) % n; if (G.players[t].alive) break; }
    if (t <= G.turn) G.round++;
    G.turn = t;
    const p = G.players[t]; p.energy = Math.min(MAX_ENERGY, p.energy + 1);
    G.turnAt = Date.now();
  }
  function strike(G, me, x, y, ev, w) {
    const res = shipAt(G, x, y); const P = G.players[me];
    P.shots++;
    if (!res) { G.shots[key(x, y)] = { r: 'm', by: me }; ev.push({ t: 'miss', x, y, by: me }); return null; }
    G.shots[key(x, y)] = { r: 'h', by: me };
    P.hits++; P.st.hitw[w] = (P.st.hitw[w] || 0) + 1;
    P.energy = Math.min(MAX_ENERGY, P.energy + 1);
    ev.push({ t: 'hit', x, y, by: me, p: res.p });
    const victim = G.players[res.p]; const ship = victim.fleet[res.i];
    if (shipHit(G, ship.cells) && !isSunk(G, res.p, res.i)) {
      G.sunk.push({ p: res.p, i: res.i }); P.st.sinks++; victim.st.lost++;
      if (ship.k === 'carrier') P.st.carriers++;
      ev.push({ t: 'sunk', p: res.p, i: res.i, by: me, k: ship.k });
      G.log.push(P.name + ' sank ' + victim.name + "'s " + SHIPS[res.i].n);
      if (victim.fleet.every((s) => shipHit(G, s.cells))) {
        victim.alive = false; P.st.kills++; G.out.push(res.p);
        ev.push({ t: 'elim', p: res.p, by: me });
        G.log.push(victim.name + ' is out of the battle');
      }
    }
    return res;
  }
  // Cells a weapon covers, for aiming previews and resolution.
  function areaCells(w, x, y, dir) {
    if (w === 'air') return dir === 'v' ? [[x, y - 1], [x, y], [x, y + 1]] : [[x - 1, y], [x, y], [x + 1, y]];
    if (w === 'cluster') return [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];
    if (w === 'thunder' || w === 'radar') { const c = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) c.push([x + dx, y + dy]); return c; }
    if (w === 'torpedo') {
      const [dx, dy] = DV[dir] || DV.e; const z = zoneOf(x, y); const c = [];
      for (let i = 0; i < 4; i++) { const a = x + dx * i, b = y + dy * i; if (!inBoard(a, b) || zoneOf(a, b) !== z) break; c.push([a, b]); }
      return c;
    }
    return [[x, y]];
  }
  const lineCells = (x, y, dir) => areaCells('air', x, y, dir);

  // Why an action can't be taken, or '' if it can.
  function check(G, me, w, x, y, dir) {
    const P = G.players[me];
    if (w !== 'fire' && !P.kit.includes(w)) return 'That weapon is not in your loadout';
    if (P.energy < costOf(P, w)) return WEAPONS[w].n + ' needs ' + costOf(P, w) + ' energy';
    if (!inBoard(x, y)) return 'Off the map';
    const z = zoneOf(x, y);
    if (w === 'fire' || w === 'incendiary') return targetable(G, me, x, y) ? '' : z === me ? 'That is your own fleet' : 'Pick an open square in an enemy zone';
    if (w === 'air' || w === 'cluster' || w === 'thunder') return areaCells(w, x, y, dir).some(([a, b]) => targetable(G, me, a, b)) ? '' : 'No open enemy squares under that strike';
    if (w === 'torpedo') return enemyZone(G, me, z) && areaCells(w, x, y, dir).some(([a, b]) => !G.shots[key(a, b)]) ? '' : 'Launch the torpedo into open water in an enemy zone';
    if (w === 'radar') return '';
    if (w === 'drone' || w === 'jammer') return enemyZone(G, me, z) ? '' : 'Tap any square in a living enemy zone';
    if (w === 'repair') { const s = shipAt(G, x, y); return z === me && isHit(G, x, y) && s && !isSunk(G, s.p, s.i) ? '' : 'Tap a damaged square on one of your ships still afloat'; }
    return 'Unknown weapon';
  }

  // action: {type, by, x, y, dir}
  function act(G0, a) {
    if (G0.status !== 'playing') return { ok: false, err: 'Game is not running' };
    const me = a.by;
    if (a.type !== 'skip' && me !== G0.turn) return { ok: false, err: 'Not your turn' };
    const G = clone(G0); const ev = [];
    if (a.type === 'skip') { ev.push({ t: 'skip', p: G.turn }); G.log.push(G.players[G.turn].name + ' ran out of time'); return finish(G, ev, me, true); }
    const w = a.type; if (!WEAPONS[w]) return { ok: false, err: 'Unknown action' };
    const err = check(G, me, w, a.x, a.y, a.dir); if (err) return { ok: false, err };
    const P = G.players[me]; const { x, y, dir } = a;
    P.energy -= costOf(P, w); P.st.use[w] = (P.st.use[w] || 0) + 1;
    if (w === 'fire') { ev.push({ t: 'shell', by: me, x, y }); strike(G, me, x, y, ev, w); }
    else if (w === 'incendiary') {
      ev.push({ t: 'shell', by: me, x, y, inc: true }); const r = strike(G, me, x, y, ev, w);
      if (r && !isSunk(G, r.p, r.i)) {
        const rest = G.players[r.p].fleet[r.i].cells.filter(([a2, b2]) => !isHit(G, a2, b2));
        if (rest.length) { const c = rest[Math.floor(Math.random() * rest.length)]; ev.push({ t: 'spread', x: c[0], y: c[1] }); strike(G, me, c[0], c[1], ev, w); }
      }
    } else if (w === 'air' || w === 'cluster' || w === 'thunder') {
      const cells = areaCells(w, x, y, dir).filter(([a2, b2]) => targetable(G, me, a2, b2));
      ev.push({ t: w, by: me, x, y, dir, cells });
      cells.forEach(([a2, b2]) => strike(G, me, a2, b2, ev, w));
    } else if (w === 'torpedo') {
      const path = areaCells(w, x, y, dir); ev.push({ t: 'torpedo', by: me, x, y, dir, path });
      for (const [a2, b2] of path) { if (G.shots[key(a2, b2)]) continue; if (strike(G, me, a2, b2, ev, w)) break; }
    } else if (w === 'radar') {
      let n = 0;
      areaCells('radar', x, y).forEach(([a2, b2]) => { if (inBoard(a2, b2) && enemyZone(G, me, zoneOf(a2, b2)) && !G.shots[key(a2, b2)] && shipAt(G, a2, b2)) n++; });
      G.radar.push({ by: me, x, y, n, round: G.round }); ev.push({ t: 'radar', by: me, x, y, n });
      if (n) P.st.radarFinds = (P.st.radarFinds || 0) + 1;
    } else if (w === 'drone') {
      const p = zoneOf(x, y); const cells = [];
      G.players[p].fleet.forEach((s) => s.cells.forEach(([a2, b2]) => { if (!G.shots[key(a2, b2)]) cells.push([a2, b2]); }));
      const c = cells[Math.floor(Math.random() * cells.length)];
      G.intel.push({ by: me, x: c[0], y: c[1] }); ev.push({ t: 'drone', by: me, p, x: c[0], y: c[1], fx: x, fy: y });
    } else if (w === 'jammer') {
      const p = zoneOf(x, y); const lost = G.players[p].energy; G.players[p].energy = 0;
      ev.push({ t: 'jam', by: me, p, lost }); G.log.push(P.name + ' jammed ' + G.players[p].name);
    } else if (w === 'repair') {
      delete G.shots[key(x, y)]; ev.push({ t: 'repair', by: me, x, y });
    }
    if (G.radar.length > 40) G.radar = G.radar.slice(-40);
    G.intel = G.intel.filter((c) => !G.shots[key(c.x, c.y)]);
    return finish(G, ev, me, WEAPONS[w].ends);
  }
  function finish(G, ev, me, ends) {
    const alive = G.players.filter((p) => p.alive);
    if (alive.length <= 1) {
      G.status = 'over'; G.winner = alive.length ? G.players.indexOf(alive[0]) : me;
      ev.push({ t: 'win', p: G.winner }); G.log.push(G.players[G.winner].name + ' rules the waves');
    } else if (ends) nextTurn(G);
    G.seq++; G.last = ev;
    if (G.log.length > 30) G.log = G.log.slice(-30);
    return { ok: true, G };
  }

  // ---------- Bot AI ----------
  function botMove(G, me, rnd = Math.random) {
    const P = G.players[me];
    const can = (w) => (w === 'fire' || P.kit.includes(w)) && P.energy >= costOf(P, w);
    const sunkCells = new Set();
    G.sunk.forEach(({ p, i }) => G.players[p].fleet[i].cells.forEach(([x, y]) => sunkCells.add(key(x, y))));
    const open = [];
    for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) if (targetable(G, me, x, y)) open.push([x, y]);
    if (!open.length) return { type: 'skip', by: me };
    const lvl = P.lvl == null ? 1 : P.lvl;
    if (lvl === 0 && rnd() < 0.45) { const c = open[Math.floor(rnd() * open.length)]; return { type: 'fire', by: me, x: c[0], y: c[1] }; }
    const hits = Object.entries(G.shots).filter(([k, s]) => s.r === 'h' && !sunkCells.has(k)).map(([k]) => k.split(',').map(Number))
      .filter(([x, y]) => zoneOf(x, y) !== me && G.players[zoneOf(x, y)].alive);
    if (hits.length) {
      const cand = new Map(); const hitSet = new Set(hits.map(([x, y]) => key(x, y)));
      hits.forEach(([x, y]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
        const nx = x + dx, ny = y + dy;
        if (!targetable(G, me, nx, ny) || zoneOf(nx, ny) !== zoneOf(x, y)) return;
        const score = 1 + (hitSet.has(key(x - dx, y - dy)) ? 5 : 0) + rnd();
        cand.set(key(nx, ny), Math.max(cand.get(key(nx, ny)) || 0, score));
      }));
      if (cand.size) {
        const [bx, by] = [...cand.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
        return { type: can('incendiary') && rnd() < 0.5 ? 'incendiary' : 'fire', by: me, x: bx, y: by };
      }
    }
    const fullArea = (w, need) => { const l = []; open.forEach(([x, y]) => (WEAPONS[w].dirs || ['h']).forEach((dir) => {
      if (areaCells(w, x, y, dir).filter(([a, b]) => targetable(G, me, a, b)).length >= need) l.push({ x, y, dir }); })); return l; };
    const intel0 = lvl > 0 && G.intel.find((c) => c.by === me && targetable(G, me, c.x, c.y));
    if (intel0) return { type: 'fire', by: me, x: intel0.x, y: intel0.y };
    if (lvl === 2 && can('drone') && rnd() < 0.5) { const z = G.players.findIndex((q, i) => i !== me && q.alive); if (z >= 0) { const [ox, oy] = origin(z); return { type: 'drone', by: me, x: ox, y: oy }; } }
    if (lvl === 0) { const c = open[Math.floor(rnd() * open.length)]; return { type: 'fire', by: me, x: c[0], y: c[1] }; }
    if (lvl === 2) { // probability density: count ship placements consistent with known misses
      const dens = new Map(); let best = null, bv = -1;
      G.players.forEach((Q2, z) => { if (z === me || !Q2.alive) return; const [ox, oy] = origin(z);
        Q2.fleet.forEach((s, i) => { if (isSunk(G, z, i)) return; const len = s.cells.length;
          for (let x = ox; x < ox + Q; x++) for (let y = oy; y < oy + Q; y++) for (const d of ['h', 'v']) {
            const cs = shipCells(x, y, len, d); if (!cs.every(([a, b]) => inBoard(a, b) && zoneOf(a, b) === z && !(G.shots[key(a, b)] && (G.shots[key(a, b)].r === 'm' || sunkCells.has(key(a, b)))))) continue;
            cs.forEach(([a, b]) => { if (!G.shots[key(a, b)]) dens.set(key(a, b), (dens.get(key(a, b)) || 0) + 1); }); } }); });
      for (const [k, v] of dens) { const vv = v + rnd() * 0.5; if (vv > bv) { bv = vv; best = k; } }
      if (best && rnd() < 0.85) { const [x, y] = best.split(',').map(Number); return { type: 'fire', by: me, x, y }; }
    }
    for (const [w, need, chance] of [['thunder', 7, 0.8], ['cluster', 4, 0.6], ['air', 3, 0.5]]) {
      if (can(w) && P.energy >= costOf(P, w) + 1 && rnd() < chance) { const l = fullArea(w, need); if (l.length) return { type: w, by: me, ...l[Math.floor(rnd() * l.length)] }; }
    }
    const parity = open.filter(([x, y]) => (x + y) % 2 === 0); const pool = parity.length ? parity : open;
    const c = pool[Math.floor(rnd() * pool.length)];
    return { type: 'fire', by: me, x: c[0], y: c[1] };
  }

  const api = { N, Q, SHIPS, COLORS, WEAPONS, SPECIALS, DEFAULT_KIT, MAX_ENERGY, key, zoneOf, origin, inBoard, shipCells, canPlace,
    randomFleet, validFleet, newGame, act, check, botMove, targetable, shipAt, lineCells, areaCells, shipHit, costOf, isSunk, cleanKit };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.FR = api;
})(typeof self !== 'undefined' ? self : this);
