/* Fleet Royale rules engine: pure functions, no DOM. Shared by local and online play. */
(function (root) {
  let N = 16, Q = 8;
  const SIZES = { quick: 8, long: 10, epic: 12 };
  function setSize(q) { Q = q === 10 || q === 12 ? q : 8; N = Q * 2; }
  let ROCKS = new Set();
  const setRocks = (list) => { ROCKS = new Set((list || []).map(([x, y]) => x + ',' + y)); };
  const isRock = (x, y) => ROCKS.has(x + ',' + y);
  const useG = (G) => { setSize((G && G.q) || 8); setRocks((G && G.rocks) || []); };
  // Reefs and islets: a few blocked squares per zone, mirrored so every zone gets the same layout.
  function genRocks(q, rnd = Math.random) { const per = q >= 12 ? 4 : q >= 10 ? 3 : 2, out = [], base = [];
    while (base.length < per) { const x = 1 + Math.floor(rnd() * (q - 2)), y = 1 + Math.floor(rnd() * (q - 2)); if (!base.some(([a, b]) => Math.abs(a - x) < 2 && Math.abs(b - y) < 2)) base.push([x, y]); }
    for (let z = 0; z < 4; z++) { const ox = (z & 1) * q, oy = (z >> 1) * q; base.forEach(([x, y]) => out.push([ox + ((z & 1) ? q - 1 - x : x), oy + ((z >> 1) ? q - 1 - y : y)])); }
    return out; }
  // Ship classes: length = hit points. A fleet is 3–6 ships of any classes within a hull-point budget.
  const CLASSES = {
    carrier: { n: 'Carrier', len: 5, d: 'Launches airstrikes and all aircraft.' },
    battleship: { n: 'Battleship', len: 4, d: 'Fires thunder strikes and incendiary shells.' },
    cruiser: { n: 'Cruiser', len: 3, d: 'Carries cluster bombs and radar.' },
    destroyer: { n: 'Destroyer', len: 3, d: 'Carries radar and the jammer.' },
    submarine: { n: 'Submarine', len: 3, d: 'Fires torpedoes. Hidden from recon drones.' },
    patrol: { n: 'Patrol boat', len: 2, d: 'Flies recon drones and runs damage control.' },
  };
  const CLS = Object.keys(CLASSES);
  // Which ship class must be afloat to use each power-up. Aircraft all need a carrier.
  const REQ = { air: ['carrier'], thunder: ['battleship'], incendiary: ['battleship'], cluster: ['cruiser'], radar: ['cruiser', 'destroyer'], jammer: ['destroyer'], depth: ['destroyer', 'patrol'], torpedo: ['submarine'], drone: ['patrol'], repair: ['patrol'] };
  const reqFor = (w) => (String(w).startsWith('p:') ? ['carrier'] : REQ[w] || null);
  const capFor = (n) => 3 * n + 2;
  const CAPTAINS = {
    hale: { n: 'Admiral Hale', a: 'Second salvo', d: 'Once per battle: your next shell does not end your turn.' },
    vos: { n: 'Commander Vos', a: 'Emergency repair', d: 'Once per battle: patch one damaged square on your fleet.' },
    reyes: { n: 'Captain Reyes', a: 'Sonar ping', d: 'Once per battle: reveal one hidden ship square of an enemy.' },
    kade: { n: 'Rear Admiral Kade', a: 'Overcharge', d: 'Once per battle: gain +3 energy right away.' },
  };
  const DOCTRINES = {
    striker: { n: 'Gunline', d: 'Shell hits give +1 extra energy.' },
    ironclad: { n: 'Ironclad', d: 'Your biggest ship gets an extra armour plate.' },
    recon: { n: 'Recon', d: 'Radar and recon drones cost 1 less energy.' },
    raider: { n: 'Raider', d: 'Start with +2 energy; torpedoes cost 1 less.' },
  };
  const DEFAULT_COMP = { 3: ['std_carrier', 'std_cruiser', 'std_patrol'], 4: ['std_carrier', 'std_battleship', 'std_submarine', 'std_patrol'],
    5: ['std_carrier', 'std_battleship', 'std_cruiser', 'std_submarine', 'std_patrol'], 6: ['std_carrier', 'std_battleship', 'std_cruiser', 'std_destroyer', 'std_submarine', 'std_patrol'] };
  // Back-compat alias: the standard 4-ship fleet.
  const SHIPS = DEFAULT_COMP[4].map((sid) => ({ k: sid, n: '', len: 0 }));
  const COLORS = ['#ff5a4e', '#3fa9ff', '#ffc53d', '#45e08a'];

  // Hull catalogue. armor: hits absorbed from the factory; armorMax: cap including upgrades; stealth: 1 hides from drones, 2 also from radar.
  const HULLS = {
    std_carrier: { cls: 'carrier', n: 'Carrier', price: 0, style: 'carrier', armorMax: 1, d: 'Standard-issue fleet carrier.' },
    dreadnought: { cls: 'battleship', n: 'Dreadnought', price: 2500, style: 'battle', trait: 'bigguns', armorMax: 2, d: 'Heavy guns: your shell hits earn +2 energy instead of +1.' },
    vanguard: { cls: 'carrier', n: 'Vanguard supercarrier', price: 3000, style: 'carrier', trait: 'airwing', armorMax: 1, d: 'Air wing: your first airstrike each battle is free.' },
    overlord: { cls: 'battleship', n: 'Overlord command ship', price: 4000, style: 'command', trait: 'command', armorMax: 2, d: 'Command: +1 extra energy every turn while afloat, and you can store 2 more.' },
    phantom: { cls: 'carrier', n: 'Phantom stealth carrier', price: 6000, style: 'stealth', stealth: 2, armorMax: 1, d: 'Built stealthy: invisible to radar and recon drones.' },
    leviathan: { cls: 'battleship', n: 'Leviathan arsenal ship', price: 9000, style: 'arsenal', trait: 'bigguns', armor: 1, armorMax: 2, d: 'Heavy guns plus factory armour that absorbs one hit.' },
    std_destroyer: { cls: 'destroyer', n: 'Destroyer', price: 0, style: 'destroyer', armorMax: 1, d: 'Standard-issue destroyer.' },
    std_submarine: { cls: 'submarine', n: 'Submarine', price: 0, style: 'sub', stealth: 1, armorMax: 0, d: 'Standard-issue attack submarine. Hidden from recon drones.' },
    std_battleship: { cls: 'battleship', n: 'Battleship', price: 0, style: 'battle', armorMax: 1, d: 'Standard-issue battleship.' },
    bulwark: { cls: 'cruiser', n: 'Bulwark heavy cruiser', price: 1500, style: 'cruiser', armor: 1, armorMax: 2, d: 'Factory armour absorbs the first hit.' },
    sentinel: { cls: 'destroyer', n: 'Sentinel radar picket', price: 2000, style: 'picket', trait: 'spotter', armorMax: 1, d: 'Spotter: radar and recon drones cost 1 less energy while afloat.' },
    tempest: { cls: 'cruiser', n: 'Tempest missile cruiser', price: 2500, style: 'missile', trait: 'missiles', armorMax: 1, d: 'Missile cells: thunder strikes and cluster bombs cost 1 less energy.' },
    ironclad: { cls: 'battleship', n: 'Ironclad monitor', price: 4500, style: 'monitor', armor: 2, armorMax: 3, d: 'Thick belt armour absorbs the first two hits.' },
    std_cruiser: { cls: 'cruiser', n: 'Cruiser', price: 0, style: 'cruiser', armorMax: 1, d: 'Standard-issue cruiser.' },
    viper: { cls: 'destroyer', n: 'Viper destroyer', price: 1200, style: 'destroyer', trait: 'retal', armorMax: 1, d: "Retaliation: when hit, fires a shell back into the attacker's zone." },
    harbinger: { cls: 'destroyer', n: 'Harbinger minelayer', price: 1800, style: 'minelayer', trait: 'mines', armorMax: 1, d: 'Lays 2 mines in your waters. Shooting one drains 2 energy from the shooter.' },
    skyshield: { cls: 'cruiser', n: 'Skyshield AA cruiser', price: 2200, style: 'aa', trait: 'flak', armorMax: 1, d: 'Flak: airstrikes, cluster bombs and thunder strikes on your zone lose one square.' },
    ghost: { cls: 'destroyer', n: 'Ghost EW frigate', price: 2600, style: 'ew', trait: 'ew', stealth: 1, armorMax: 1, d: 'Hardened against jamming, hidden from drones, and your Jammer costs 1 less.' },
    std_patrol: { cls: 'patrol', n: 'Patrol boat', price: 0, style: 'patrol', armorMax: 0, d: 'Standard-issue patrol boat.' },
    barracuda: { cls: 'patrol', n: 'Barracuda torpedo boat', price: 900, style: 'patrol', trait: 'torp', armorMax: 1, d: 'Torpedoes cost 1 less energy while afloat.' },
    mirage: { cls: 'patrol', n: 'Mirage decoy tender', price: 1300, style: 'tender', trait: 'decoys', armorMax: 0, d: 'Drops 2 decoys that show up on enemy radar.' },
    nautilus: { cls: 'submarine', n: 'Nautilus submarine', price: 1500, style: 'sub', stealth: 2, armorMax: 0, d: 'Runs deep: invisible to radar and recon drones.' },
    dart: { cls: 'patrol', n: 'Dart hydrofoil', price: 2000, style: 'hydro', armor: 1, armorMax: 1, d: 'Evasive: dodges the first hit.' },
    medic: { cls: 'patrol', n: 'Medic hospital ship', price: 2400, style: 'hospital', trait: 'medic', armorMax: 0, d: 'At the start of your turn, repairs one damaged square anywhere in your fleet (twice per battle).' },
  };
  const STD = ['std_carrier', 'std_battleship', 'std_cruiser', 'std_destroyer', 'std_submarine', 'std_patrol'];
  const STD_OF = { carrier: 'std_carrier', battleship: 'std_battleship', cruiser: 'std_cruiser', destroyer: 'std_destroyer', submarine: 'std_submarine', patrol: 'std_patrol' };
  const MODULES = {
    fuel: { n: 'Extra fuel tanks', price: 800, d: 'Start each battle with 3 energy instead of 1.' },
    decoy: { n: 'Decoy pack', price: 900, d: 'Places 2 decoys in your waters that show up on enemy radar.' },
    hardened: { n: 'Hardened comms', price: 1000, d: 'Your fleet is immune to jamming.' },
    spares: { n: 'Spare parts', price: 1100, d: 'Damage control costs 2 less energy.' },
    minefield: { n: 'Minefield', price: 1200, d: 'Lays 2 mines in your waters. Shooting one drains 2 energy from the shooter.' },
    salvage: { n: 'Salvage crew', price: 1400, d: '+2 energy every time you sink a ship.' },
    reactor: { n: 'Fusion reactor', price: 1500, d: 'Store up to 10 energy instead of 8.' },
    lucky: { n: 'Lucky doubloon', price: 1500, meta: true, d: '+15% gold from every battle.' },
    academy: { n: 'Naval academy pass', price: 1500, meta: true, d: '+15% merit from every battle.' },
    flak: { n: 'Flak battery', price: 1600, d: 'Area attacks on your zone lose one square.' },
    sonar: { n: 'Sonar array', price: 2000, d: 'At the start of battle, marks one hidden ship square in every enemy zone.' },
    gunnery: { n: 'Gunnery computer', price: 2500, d: 'Shell hits earn +1 extra energy.' },
  };

  // Aircraft: no energy cost; recharge (cd turns) after each sortie. lvl 2 and 3 each cut 1 turn (min 2).
  const AIRCRAFT = {
    seahawk: { n: 'Seahawk spotter', price: 1500, cd: 4, kind: 'scan5', ends: false, style: 'prop', d: 'Flies a 5×5 radar sweep and counts hidden ship squares. You still get to fire.' },
    hornet: { n: 'Hornet fighters', price: 2000, cd: 3, kind: 'cap', passive: true, style: 'jet', d: 'Combat air patrol: shoots down one bomb of every enemy airstrike, cluster bomb or thunder strike on your waters, then refuels.' },
    dauntless: { n: 'Dauntless dive bomber', price: 2200, cd: 4, kind: 'dive', ends: true, dirs: ['h', 'v'], style: 'prop', d: 'Precision dive-bombing on 2 squares in a row.' },
    tanker: { n: 'Stratotanker', price: 2500, kind: 'tanker', passive: true, style: 'big', d: 'Aerial refuelling: your other aircraft recharge 1 turn faster and airstrikes cost 1 less energy.' },
    poseidon: { n: 'Poseidon patrol plane', price: 3000, cd: 7, kind: 'sonobuoy', ends: false, style: 'big', d: 'Long-range patrol: drops sonobuoys that mark one hidden ship square in every enemy zone. You still get to fire.' },
    spirit: { n: 'Spirit stealth bomber', price: 6000, cd: 9, kind: 'carpet', ends: true, style: 'stealth', d: 'Carpet-bombs a 3×3 area and slips past flak and fighters.' },
  };
  const planeCd = (P, id, lvl) => Math.max(2, (AIRCRAFT[id].cd || 0) - Math.max(0, (lvl | 0) - 1) - ((P.air || []).some((a) => a.id === 'tanker') ? 1 : 0));
  const cleanAir = (a) => (Array.isArray(a) ? a : []).filter((x, i, arr) => x && AIRCRAFT[x.id] && arr.findIndex((y) => y && y.id === x.id) === i).slice(0, 3).map((x) => ({ id: x.id, lvl: Math.max(1, Math.min(3, x.lvl | 0)), ready: 0 }));
  // ends: whether using it ends your turn. dirs: aim directions the player can rotate through.
  const WEAPONS = {
    fire: { n: 'Shell', cost: 0, ends: true, d: 'One square. Free.' },
    radar: { n: 'Radar', cost: 2, ends: false, price: 0, d: 'Counts hidden ship squares in a 3×3 area. You still get to fire.' },
    air: { n: 'Airstrike', cost: 3, ends: true, price: 0, dirs: ['h', 'v'], d: 'Bombs three squares in a row, even across two zones.' },
    drone: { n: 'Recon drone', cost: 2, ends: false, price: 1000, d: "Reveals the exact spot of one hidden ship square in a chosen enemy's zone. You still get to fire." },
    torpedo: { n: 'Torpedo', cost: 3, ends: true, price: 1200, dirs: ['e', 's', 'w', 'n'], d: 'Runs up to 4 squares in a line and strikes the first ship it meets. Clear water it crosses is marked.' },
    incendiary: { n: 'Incendiary', cost: 3, ends: true, price: 1400, d: 'One square. On a hit, fire spreads to another part of the same ship.' },
    cluster: { n: 'Cluster bomb', cost: 4, ends: true, price: 1500, d: 'Blankets a 2×2 block.' },
    jammer: { n: 'Jammer', cost: 3, ends: false, price: 1800, d: "Drains all of a chosen enemy's energy. You still get to fire." },
    repair: { n: 'Damage control', cost: 4, ends: true, price: 2000, d: 'Patches one damaged square on one of your ships that is still afloat.' },
    thunder: { n: 'Thunder strike', cost: 6, ends: true, price: 3500, d: 'Missile barrage on a 3×3 area.' },
    depth: { n: 'Depth charges', cost: 2, ends: true, price: 1600, d: 'Blankets a 3×3 area underwater and hits one submarine square in it. Ignores other ships and reveals nothing about them.' },
  };
  const SPECIALS = Object.keys(WEAPONS).filter((k) => k !== 'fire');
  const DEFAULT_KIT = ['radar', 'air'];
  const BASE_MAX = 8;

  const key = (x, y) => x + ',' + y;
  const zoneOf = (x, y) => (x >= Q ? 1 : 0) + (y >= Q ? 2 : 0);
  const origin = (z) => [(z & 1) * Q, (z >> 1) * Q];
  const inBoard = (x, y) => x >= 0 && y >= 0 && x < N && y < N;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const DV = { h: [1, 0], v: [0, 1], e: [1, 0], w: [-1, 0], s: [0, 1], n: [0, -1] };
  const afloat = (P, t) => P.fleet.some((s) => !s.down && s.trait === t);
  const hasMod = (P, m) => (P.mods || []).includes(m);
  const maxEnergy = (P) => BASE_MAX + (hasMod(P, 'reactor') ? 2 : 0) + (afloat(P, 'command') ? 2 : 0);
  function costOf(P, w) {
    if (w === 'fire') return 0;
    if (w === 'air' && P && !P.airUsed && afloat(P, 'airwing')) return 0;
    let c = WEAPONS[w].cost - ((P && P.mk && P.mk[w]) >= 2 ? 1 : 0);
    if (P) {
      if ((w === 'radar' || w === 'drone') && afloat(P, 'spotter')) c--;
      if ((w === 'thunder' || w === 'cluster') && afloat(P, 'missiles')) c--;
      if (w === 'torpedo' && afloat(P, 'torp')) c--;
      if (w === 'jammer' && afloat(P, 'ew')) c--;
      if ((w === 'radar' || w === 'drone') && P.doc === 'recon') c--;
      if (w === 'torpedo' && P.doc === 'raider') c--;
      if (w === 'repair' && hasMod(P, 'spares')) c -= 2;
      if (w === 'air' && (P.air || []).some((a) => a.id === 'tanker')) c--;
    }
    return Math.max(1, c);
  }
  const hardened = (P) => hasMod(P, 'hardened') || afloat(P, 'ew');
  const flak = (P) => hasMod(P, 'flak') || afloat(P, 'flak');

  function shipCells(x, y, len, dir) { const c = []; for (let i = 0; i < len; i++) c.push(dir === 'h' ? [x + i, y] : [x, y + i]); return c; }
  function canPlace(fleet, z, cells, ignore, touch) {
    const taken = new Set();
    fleet.forEach((s, i) => { if (i === ignore) return; s.cells.forEach(([a, b]) => { if (touch) taken.add(key(a, b)); else for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) taken.add(key(a + dx, b + dy)); }); });
    return cells.every(([x, y]) => inBoard(x, y) && zoneOf(x, y) === z && !taken.has(key(x, y)) && !isRock(x, y));
  }
  const lensOf = (comp) => (comp || DEFAULT_COMP[4]).map((u) => CLASSES[HULLS[typeof u === 'string' ? u : u.sid] ? HULLS[typeof u === 'string' ? u : u.sid].cls : 'patrol'].len);
  // lens: array of ship lengths (default the standard 4-ship fleet)
  function randomFleet(z, lens, rnd = Math.random) {
    if (typeof lens === 'function') { rnd = lens; lens = null; }
    lens = (lens || lensOf(null)).slice(); const order = lens.map((l, i) => i).sort((a, b) => lens[b] - lens[a]);
    for (let pass = 0; pass < 2; pass++) for (let attempt = 0; attempt < 300; attempt++) {
      const [ox, oy] = origin(z); const fleet = new Array(lens.length); const placedList = []; let ok = true;
      for (const i of order) { let placed = false;
        for (let t = 0; t < 120 && !placed; t++) { const dir = rnd() < 0.5 ? 'h' : 'v'; const cells = shipCells(ox + Math.floor(rnd() * Q), oy + Math.floor(rnd() * Q), lens[i], dir);
          if (canPlace(placedList, z, cells, -1, pass === 1)) { fleet[i] = { k: 's' + i, dir, cells }; placedList.push(fleet[i]); placed = true; } }
        if (!placed) { ok = false; break; } }
      if (ok) return fleet;
    }
    throw new Error('could not place fleet');
  }
  function validFleet(fleet, z, lens) {
    lens = lens || lensOf(null);
    if (!Array.isArray(fleet) || fleet.length !== lens.length) return false;
    for (let i = 0; i < lens.length; i++) { const s = fleet[i];
      if (!s || !Array.isArray(s.cells) || s.cells.length !== lens[i]) return false;
      const c = s.cells; const hz = c.every(([x, y]) => y === c[0][1]), vt = c.every(([x, y]) => x === c[0][0]); if (!hz && !vt) return false;
      if (!canPlace(fleet.slice(0, i), z, s.cells, -1, true)) return false; }
    return true;
  }
  function cleanKit(kit, max = 4) {
    return (Array.isArray(kit) ? kit : DEFAULT_KIT).filter((w, i, a) => SPECIALS.includes(w) && a.indexOf(w) === i).slice(0, max);
  }
  // Fleet composition: [{sid, armor, stealth, crew}] (or hull ids). Returns a legal comp for n ships within the hull-point cap.
  function cleanComp(comp, n) {
    n = Math.max(3, Math.min(6, n | 0 || 4)); let c = (Array.isArray(comp) ? comp : []).map((u) => (typeof u === 'string' ? { sid: u } : u || {})).filter((u) => HULLS[u.sid]).slice(0, n);
    const total = (cc) => cc.reduce((a, u) => a + CLASSES[HULLS[u.sid].cls].len, 0);
    if (c.length !== n || total(c) > capFor(n)) c = DEFAULT_COMP[n].map((sid) => ({ sid }));
    return c;
  }
  // u: {sid, armor, stealth, crew} (upgrade levels) → ship stats
  function shipStats(u) {
    if (typeof u === 'number') u = arguments[1];
    u = u || {}; const sid = HULLS[u.sid] ? u.sid : 'std_patrol'; const h = HULLS[sid];
    return { sid, cls: h.cls, n: h.n, style: h.style, trait: h.trait || null,
      def: Math.max(0, Math.min(h.armorMax, (h.armor || 0) + (u.armor | 0))), stealth: Math.max(0, Math.min(2, (h.stealth || 0) + (u.stealth | 0))), crew: u.crew ? 1 : 0 };
  }
  const cleanMods = (m) => (Array.isArray(m) ? m : []).filter((x, i, a) => MODULES[x] && a.indexOf(x) === i).slice(0, 3);
  function freeCells(P, z, rnd) {
    const [ox, oy] = origin(z); const bad = new Set();
    P.fleet.forEach((s) => s.cells.forEach(([a, b]) => { for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) bad.add(key(a + dx, b + dy)); }));
    (P.mines || []).concat(P.decoys || []).forEach(([a, b]) => bad.add(key(a, b)));
    const c = []; for (let x = ox; x < ox + Q; x++) for (let y = oy; y < oy + Q; y++) if (!bad.has(key(x, y)) && !isRock(x, y)) c.push([x, y]);
    for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; }
    return c;
  }

  // players: [{id,name,bot,fleet,kit,mk,skin,rank,lvl,ships,mods}] — index = seat = zone. opts.stock strips purchased gear.
  function newGame(players, rnd = Math.random, opts = {}) {
    setSize(opts.q || 8); setRocks(opts.rocks || []); const nShips = Math.max(3, Math.min(6, opts.n | 0 || 4)), pu = opts.pu === 0 ? 0 : Math.max(1, Math.min(4, opts.pu | 0 || 3));
    const ps = players.map((p, i) => {
      let comp = cleanComp(p.ships, nShips); if (opts.stock) comp = comp.map((u) => ({ sid: STD_OF[HULLS[u.sid].cls] }));
      const lens = lensOf(comp); const fleet0 = validFleet(p.fleet, i, lens) ? p.fleet : randomFleet(i, lens, rnd);
      const kit = cleanKit(p.kit, pu); const air = opts.stock ? [] : cleanAir(p.air).slice(0, Math.max(0, pu - kit.length));
      const P = {
        id: p.id, name: p.name, bot: !!p.bot, color: COLORS[i], skin: p.skin || 'standard', bomber: ['jet', 'prop', 'heli', 'classic'].includes(p.bomber) ? p.bomber : 'jet', rank: p.rank | 0, flag: String(p.flag || '').slice(0, 18),
        kit, mk: p.mk && typeof p.mk === 'object' ? p.mk : {}, lvl: p.lvl == null ? 1 : p.lvl, heat: p.bot && p.heat && typeof p.heat === 'object' ? p.heat : null,
        mods: opts.stock ? [] : cleanMods(p.mods), air, energy: 1, alive: true, hits: 0, shots: 0, airUsed: false, medic: 0, mines: [], decoys: [],
        st: { use: {}, hitw: {}, sinks: 0, kills: 0, carriers: 0, lost: 0 },
      };
      P.fleet = fleet0.map((s, j) => ({ k: 's' + j, dir: s.dir, cells: s.cells, ...shipStats(comp[j]) }));
      P.doc = DOCTRINES[p.doctrine] && !opts.stock ? p.doctrine : ''; P.cap = CAPTAINS[p.captain] ? p.captain : ''; P.abil = P.cap ? 1 : 0;
      if (hasMod(P, 'fuel')) P.energy = 3;
      if (P.doc === 'raider') P.energy += 2;
      if (P.doc === 'ironclad') { const big = P.fleet.slice().sort((a, b) => b.cells.length - a.cells.length)[0]; if (big) big.def = (big.def | 0) + 1; }
      const nm = (afloat(P, 'mines') ? 2 : 0) + (hasMod(P, 'minefield') ? 2 : 0), nd = (afloat(P, 'decoys') ? 2 : 0) + (hasMod(P, 'decoy') ? 2 : 0);
      const fc = freeCells(P, i, rnd); P.mines = fc.slice(0, nm); P.decoys = fc.slice(nm, nm + nd);
      return P;
    });
    const G = {
      v: 4, q: Q, n: nShips, pu, gid: Math.floor(rnd() * 1e9).toString(36) + Date.now().toString(36), status: 'playing', players: ps, stock: !!opts.stock,
      turn: Math.floor(rnd() * ps.length), round: 1, shots: {}, radar: [], intel: [], sunk: [], out: [],
      winner: null, seq: 0, last: [], log: [], turnAt: Date.now(), teams: opts.teams && ps.length === 4 ? [0, 0, 1, 1] : null, hitAgain: opts.hitAgain !== false, pacts: [], offers: [], rocks: (opts.rocks || []).slice(), crates: [], bounty: -1,
    };
    ps.forEach((P, i) => { if (!hasMod(P, 'sonar')) return;
      ps.forEach((Q2, z) => { if (z === i) return; const c = []; Q2.fleet.forEach((s) => { if (s.stealth < 1) s.cells.forEach((xy) => c.push(xy)); });
        if (c.length) { const [x, y] = c[Math.floor(rnd() * c.length)]; G.intel.push({ by: i, x, y }); } }); });
    return G;
  }

  const isHit = (G, x, y) => G.shots[key(x, y)] && G.shots[key(x, y)].r === 'h';
  const shipHit = (G, cells) => cells.every(([x, y]) => isHit(G, x, y));
  const isSunk = (G, p, i) => G.sunk.some((s) => s.p === p && s.i === i);
  const sameTeam = (G, a, b) => !!(G.teams && G.teams[a] != null && G.teams[a] === G.teams[b]);
  const allied = (G, a, b) => !!(G.pacts && G.pacts.some(([x, y]) => (x === a && y === b) || (x === b && y === a)));
  const enemyZone = (G, me, z) => z !== me && z < G.players.length && G.players[z].alive && !sameTeam(G, me, z) && !allied(G, me, z);
  const targetable = (G, me, x, y) => inBoard(x, y) && enemyZone(G, me, zoneOf(x, y)) && !G.shots[key(x, y)] && !isRock(x, y);
  function shipAt(G, x, y) {
    const z = zoneOf(x, y); const p = G.players[z]; if (!p) return null;
    for (let i = 0; i < p.fleet.length; i++) if (p.fleet[i].cells.some(([a, b]) => a === x && b === y)) return { p: z, i };
    return null;
  }
  function nextTurn(G, ev) {
    const n = G.players.length; let t = G.turn;
    for (let i = 0; i < n; i++) { t = (t + 1) % n; if (G.players[t].alive) break; }
    if (t <= G.turn) { G.round++;
      if (G.crates && G.round % 3 === 0 && G.crates.length < 2) { const zs = G.players.map((p, i) => i).filter((i) => G.players[i].alive); const z = zs[Math.floor(Math.random() * zs.length)], [ox, oy] = origin(z), open = [];
        for (let x = ox; x < ox + Q; x++) for (let y = oy; y < oy + Q; y++) if (!G.shots[key(x, y)] && !isRock(x, y) && !shipAt(G, x, y) && !G.crates.some(([a, b]) => a === x && b === y)) open.push([x, y]);
        if (open.length) { const c = open[Math.floor(Math.random() * open.length)]; G.crates.push(c); ev.push({ t: 'crate', x: c[0], y: c[1], p: z }); } }
      if (G.crates && G.round % 4 === 2 && G.round > 2) { const k = ['fog', 'squall', 'whirlpool', 'supply'][Math.floor(Math.random() * 4)]; G.event = { k, until: G.round + 1 };
        if (k === 'supply') G.players.forEach((Q2) => { if (Q2.alive) Q2.energy = Math.min(maxEnergy(Q2), Q2.energy + 2); });
        if (k === 'whirlpool') G.players.forEach((Q2, z) => { if (!Q2.alive) return; const c = []; Q2.fleet.forEach((sh) => { if (!sh.down) sh.cells.forEach(([x, y]) => { if (!G.shots[key(x, y)]) c.push([x, y]); }); });
          if (!c.length) return; const [x, y] = c[Math.floor(Math.random() * c.length)]; G.players.forEach((O, by) => { if (by !== z && O.alive) G.intel.push({ by, x, y }); }); });
        ev.push({ t: 'event', k }); } }
    G.turn = t;
    const P = G.players[t];
    P.energy = Math.min(maxEnergy(P), P.energy + 1 + (afloat(P, 'command') ? 1 : 0));
    (P.air || []).forEach((a) => { if (a.ready > 0) a.ready--; });
    // Automatic repairs: Medic tender (twice per battle) or a ship's own damage crew (once).
    const damaged = []; P.fleet.forEach((s, i) => { if (s.down) return; s.cells.forEach(([x, y]) => { if (isHit(G, x, y)) damaged.push({ s, i, x, y }); }); });
    if (damaged.length) {
      let fix = null;
      if (afloat(P, 'medic') && P.medic < 2) { fix = damaged[0]; P.medic++; }
      else { fix = damaged.find((d) => d.s.crew > 0); if (fix) fix.s.crew--; }
      if (fix) { delete G.shots[key(fix.x, fix.y)]; ev.push({ t: 'autorepair', p: t, x: fix.x, y: fix.y }); }
    }
    G.turnAt = Date.now();
  }
  // Resolve one shot. Returns {hit, deflect} or null for a miss.
  function strike(G, me, x, y, ev, w, noRetal) {
    const res = shipAt(G, x, y); const P = G.players[me];
    P.shots++;
    const k = key(x, y), z = zoneOf(x, y), owner = G.players[z];
    if (!res) {
      G.shots[k] = { r: 'm', by: me }; ev.push({ t: 'miss', x, y, by: me });
      const ci = (G.crates || []).findIndex(([a, b]) => a === x && b === y);
      if (ci >= 0) { G.crates.splice(ci, 1); P.energy = Math.min(maxEnergy(P) + 2, P.energy + 3); P.st.crates = (P.st.crates || 0) + 1; ev.push({ t: 'salvage', x, y, by: me }); }
      const mi = owner.mines.findIndex(([a, b]) => a === x && b === y);
      if (mi >= 0) { owner.mines.splice(mi, 1); const lost = Math.min(2, P.energy); P.energy -= lost; ev.push({ t: 'mine', x, y, by: me, p: z, lost }); }
      const di = owner.decoys.findIndex(([a, b]) => a === x && b === y);
      if (di >= 0) { owner.decoys.splice(di, 1); ev.push({ t: 'decoy', x, y, by: me, p: z }); }
      return null;
    }
    const victim = G.players[res.p]; const ship = victim.fleet[res.i];
    // Submarines crash-dive under air attack: bombs and missiles cannot reach them, but the attacker gets a sonar contact.
    if (ship.cls === 'submarine' && (w === 'air' || w === 'cluster' || w === 'thunder' || String(w).startsWith('p:'))) {
      G.contacts = G.contacts || []; if (!G.contacts.some(([a, b]) => a === x && b === y)) G.contacts.push([x, y, res.p]);
      ev.push({ t: 'dived', x, y, by: me, p: res.p }); return { dived: true }; }
    if (ship.def > 0) { ship.def--; ev.push({ t: 'deflect', x, y, by: me, p: res.p, left: ship.def }); return { deflect: true }; }
    G.shots[k] = { r: 'h', by: me }; if (G.contacts) G.contacts = G.contacts.filter(([a, b]) => a !== x || b !== y);
    P.hits++; P.st.hitw[w] = (P.st.hitw[w] || 0) + 1;
    const bonus = 1 + (w === 'fire' && afloat(P, 'bigguns') ? 1 : 0) + (w === 'fire' && hasMod(P, 'gunnery') ? 1 : 0) + (w === 'fire' && P.doc === 'striker' ? 1 : 0);
    P.energy = Math.min(maxEnergy(P), P.energy + bonus);
    ev.push({ t: 'hit', x, y, by: me, p: res.p });
    if (shipHit(G, ship.cells) && !isSunk(G, res.p, res.i)) {
      ship.down = true; G.sunk.push({ p: res.p, i: res.i }); P.st.sinks++; victim.st.lost++;
      if (ship.cls === 'carrier') P.st.carriers++;
      if (hasMod(P, 'salvage')) P.energy = Math.min(maxEnergy(P), P.energy + 2);
      ev.push({ t: 'sunk', p: res.p, i: res.i, by: me, k: ship.k, n: ship.n, cls: ship.cls });
      if (G.bounty === res.p && me !== res.p) { P.energy = Math.min(maxEnergy(P) + 2, P.energy + 3); P.st.bounties = (P.st.bounties || 0) + 1; ev.push({ t: 'bountyclaim', by: me, p: res.p }); }
      if (G.bounty != null) { const al = G.players.map((Q2, i) => ({ i, n: Q2.alive ? Q2.st.sinks : -1 })).sort((a, b) => b.n - a.n);
        if (al[0].n >= 2 && (al.length < 2 || al[0].n > al[1].n) && al[0].i !== G.bounty) { G.bounty = al[0].i; ev.push({ t: 'bounty', p: al[0].i, n: al[0].n }); } }
      const lostPU = [...victim.kit, ...(victim.air || []).map((a) => 'p:' + a.id)].filter((w) => { const r = reqFor(w); return r && r.includes(ship.cls) && !victim.fleet.some((s) => !s.down && r.includes(s.cls)); });
      if (lostPU.length && victim.fleet.some((s) => !s.down)) ev.push({ t: 'lostpu', p: res.p, cls: ship.cls, list: lostPU });
      G.log.push(P.name + ' sank ' + victim.name + "'s " + ship.n);
      if (victim.fleet.every((s) => shipHit(G, s.cells))) {
        victim.alive = false; P.st.kills++; G.out.push(res.p);
        ev.push({ t: 'elim', p: res.p, by: me }); G.log.push(victim.name + ' is out of the battle');
      }
    }
    if (!noRetal && ship.trait === 'retal' && !ship.down && victim.alive && me !== res.p) (G._retal = G._retal || []).push({ owner: res.p, at: me });
    return { hit: true };
  }
  function areaCells(w, x, y, dir) {
    if (w === 'air') return dir === 'v' ? [[x, y - 1], [x, y], [x, y + 1]] : [[x - 1, y], [x, y], [x + 1, y]];
    if (w === 'cluster') return [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];
    if (w === 'p:scan5') { const c = []; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) c.push([x + dx, y + dy]); return c; }
    if (w === 'p:dive') return dir === 'v' ? [[x, y], [x, y + 1]] : [[x, y], [x + 1, y]];
    if (w === 'p:carpet') w = 'thunder';
    if (w === 'p:sonobuoy') return [];
    if (w === 'thunder' || w === 'radar' || w === 'depth') { const c = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) c.push([x + dx, y + dy]); return c; }
    if (w === 'torpedo') {
      const [dx, dy] = DV[dir] || DV.e; const z = zoneOf(x, y); const c = [];
      for (let i = 0; i < 4; i++) { const a = x + dx * i, b = y + dy * i; if (!inBoard(a, b) || zoneOf(a, b) !== z) break; c.push([a, b]); }
      return c;
    }
    return [[x, y]];
  }
  const lineCells = (x, y, dir) => areaCells('air', x, y, dir);

  const hasReq = (P, w) => { const r = reqFor(w); return !r || P.fleet.some((s) => !s.down && r.includes(s.cls)); };
  const reqText = (w) => { const r = reqFor(w); return r ? r.map((c) => CLASSES[c].n).join(' or ') : ''; };
  function check(G, me, w, x, y, dir) {
    useG(G);
    const P = G.players[me];
    if (w !== 'fire' && !hasReq(P, w)) return 'You need a ' + reqText(w) + ' afloat for that';
    if ((w === 'radar' || w === 'drone') && G.event && G.event.k === 'fog' && G.round <= G.event.until) return 'Fog bank: radar and drones are blind until it lifts';
    if (String(w).startsWith('p:')) {
      const id = w.slice(2), A = AIRCRAFT[id], pl = (P.air || []).find((a) => a.id === id);
      if (!A || !pl || A.passive) return 'That aircraft is not in your air wing';
      if (pl.ready > 0) return A.n + ' is refuelling: ' + pl.ready + ' more turn' + (pl.ready > 1 ? 's' : '');
      if (A.kind === 'sonobuoy') return '';
      if (!inBoard(x, y)) return 'Off the map';
      if (A.kind === 'scan5') return '';
      const k = 'p:' + A.kind;
      return areaCells(k, x, y, dir).some(([a, b]) => targetable(G, me, a, b)) ? '' : 'No open enemy squares under that run';
    }
    if (w !== 'fire' && !P.kit.includes(w)) return 'That weapon is not in your loadout';
    if (P.energy < costOf(P, w)) return WEAPONS[w].n + ' needs ' + costOf(P, w) + ' energy';
    if (!inBoard(x, y)) return 'Off the map';
    const z = zoneOf(x, y);
    if (w === 'fire' || w === 'incendiary') return targetable(G, me, x, y) ? '' : z === me ? 'That is your own fleet' : 'Pick an open square in an enemy zone';
    if (w === 'air' || w === 'cluster' || w === 'thunder') return areaCells(w, x, y, dir).some(([a, b]) => targetable(G, me, a, b)) ? '' : 'No open enemy squares under that strike';
    if (w === 'depth') return enemyZone(G, me, z) && areaCells(w, x, y).some(([a, b]) => targetable(G, me, a, b)) ? '' : 'Drop depth charges on open water in an enemy zone';
    if (w === 'torpedo') return enemyZone(G, me, z) && areaCells(w, x, y, dir).some(([a, b]) => !G.shots[key(a, b)]) ? '' : 'Launch the torpedo into open water in an enemy zone';
    if (w === 'radar') return '';
    if (w === 'drone') return enemyZone(G, me, z) ? '' : 'Tap any square in a living enemy zone';
    if (w === 'jammer') return !enemyZone(G, me, z) ? 'Tap any square in a living enemy zone' : hardened(G.players[z]) ? G.players[z].name + "'s comms are hardened against jamming" : '';
    if (w === 'repair') { const s = shipAt(G, x, y); return z === me && isHit(G, x, y) && s && !isSunk(G, s.p, s.i) ? '' : 'Tap a damaged square on one of your ships still afloat'; }
    return 'Unknown weapon';
  }

  function sortie(G, me, a, ev) {
    const id = a.plane, A = AIRCRAFT[id]; const P = G.players[me];
    const err = check(G, me, 'p:' + id, a.x, a.y, a.dir); if (err) return { ok: false, err };
    const pl = P.air.find((p) => p.id === id); pl.ready = planeCd(P, id, pl.lvl);
    P.st.use['p:' + id] = (P.st.use['p:' + id] || 0) + 1;
    if (A.kind === 'scan5') {
      let n = 0; areaCells('p:scan5', a.x, a.y).forEach(([x, y]) => {
        if (!inBoard(x, y) || !enemyZone(G, me, zoneOf(x, y)) || G.shots[key(x, y)]) return;
        const s = shipAt(G, x, y), O = G.players[zoneOf(x, y)]; if ((s && O.fleet[s.i].stealth < 2) || O.decoys.some(([dx, dy]) => dx === x && dy === y)) n++; });
      G.radar.push({ by: me, x: a.x, y: a.y, n, round: G.round, big: true }); ev.push({ t: 'sortie', plane: id, by: me, x: a.x, y: a.y }); ev.push({ t: 'radar', by: me, x: a.x, y: a.y, n, big: true });
    } else if (A.kind === 'sonobuoy') {
      ev.push({ t: 'sortie', plane: id, by: me, x: -1, y: -1 }); let found = 0;
      G.players.forEach((O, z) => { if (z === me || !O.alive) return; const c = []; O.fleet.forEach((s) => { if (s.stealth < 1) s.cells.forEach(([x, y]) => { if (!G.shots[key(x, y)]) c.push([x, y]); }); });
        if (c.length) { const [x, y] = c[Math.floor(Math.random() * c.length)]; G.intel.push({ by: me, x, y }); found++; } });
      ev.push({ t: 'sonobuoy', by: me, n: found });
    } else {
      const cells = areaCells('p:' + A.kind, a.x, a.y, a.dir).filter(([x, y]) => targetable(G, me, x, y));
      ev.push({ t: 'sortie', plane: id, by: me, x: a.x, y: a.y, dir: a.dir, cells });
      cells.forEach(([x, y]) => strike(G, me, x, y, ev, 'p:' + id));
    }
    G.intel = G.intel.filter((c) => !G.shots[key(c.x, c.y)]);
    return finish(G, ev, me, A.ends);
  }
  function act(G0, a) {
    if (G0.status !== 'playing') return { ok: false, err: 'Game is not running' };
    useG(G0);
    const me = a.by;
    if (a.type !== 'skip' && me !== G0.turn) return { ok: false, err: 'Not your turn' };
    const G = clone(G0); const ev = []; delete G._retal;
    if (a.type === 'skip') { ev.push({ t: 'skip', p: G.turn }); G.log.push(G.players[G.turn].name + ' ran out of time'); return finish(G, ev, me, true); }
    if (a.type === 'sortie') return sortie(G, me, a, ev);
    if (a.type === 'offer' || a.type === 'accept' || a.type === 'decline' || a.type === 'betray') return diplo(G, me, a, ev);
    if (a.type === 'ability') return ability(G, me, a, ev);
    const w = a.type; if (!WEAPONS[w]) return { ok: false, err: 'Unknown action' };
    const err = check(G, me, w, a.x, a.y, a.dir); if (err) return { ok: false, err };
    const P = G.players[me]; const { x, y, dir } = a;
    const cost = costOf(P, w); P.energy -= cost; if (w === 'air' && cost === 0) P.airUsed = true; else if (w === 'air') P.airUsed = true;
    P.st.use[w] = (P.st.use[w] || 0) + 1;
    if (w === 'fire') { let tx = x, ty = y;
      if (G.event && G.event.k === 'squall' && G.round <= G.event.until && Math.random() < 0.35) { const adj = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [x + dx, y + dy]).filter(([a2, b2]) => targetable(G, me, a2, b2) && zoneOf(a2, b2) === zoneOf(x, y));
        if (adj.length) { [tx, ty] = adj[Math.floor(Math.random() * adj.length)]; ev.push({ t: 'drift', by: me, x, y, tx, ty }); } }
      ev.push({ t: 'shell', by: me, x: tx, y: ty }); const sr = strike(G, me, tx, ty, ev, w); if (sr && sr.hit && G.hitAgain !== false) G._again = true; }
    else if (w === 'incendiary') {
      ev.push({ t: 'shell', by: me, x, y, inc: true }); const r = strike(G, me, x, y, ev, w); const s = shipAt(G, x, y);
      if (r && r.hit && s && !isSunk(G, s.p, s.i)) {
        const rest = G.players[s.p].fleet[s.i].cells.filter(([a2, b2]) => !isHit(G, a2, b2));
        if (rest.length) { const c = rest[Math.floor(Math.random() * rest.length)]; ev.push({ t: 'spread', x: c[0], y: c[1] }); strike(G, me, c[0], c[1], ev, w); }
      }
    } else if (w === 'air' || w === 'cluster' || w === 'thunder') {
      let cells = areaCells(w, x, y, dir).filter(([a2, b2]) => targetable(G, me, a2, b2));
      const byZone = {}; cells.forEach((c) => (byZone[zoneOf(c[0], c[1])] = byZone[zoneOf(c[0], c[1])] || []).push(c));
      const blocked = [];
      const capEv = [];
      for (const [z, cs] of Object.entries(byZone)) {
        let left = cs.slice(); const pick = () => left.splice(Math.floor(Math.random() * left.length), 1)[0];
        if (flak(G.players[z]) && left.length >= 2) blocked.push(pick());
        const hornet = hasReq(G.players[z], 'p:hornet') && (G.players[z].air || []).find((p) => p.id === 'hornet' && p.ready === 0);
        if (hornet && left.length >= 1 && cs.length >= 2) { const c = pick(); blocked.push(c); hornet.ready = planeCd(G.players[z], 'hornet', hornet.lvl); capEv.push({ t: 'cap', p: +z, x: c[0], y: c[1] }); }
      }
      cells = cells.filter((c) => !blocked.includes(c));
      ev.push({ t: w, by: me, x, y, dir, cells });
      blocked.forEach((c) => { const ce = capEv.find((e) => e.x === c[0] && e.y === c[1]); ev.push(ce || { t: 'flak', p: zoneOf(c[0], c[1]), x: c[0], y: c[1] }); });
      cells.forEach(([a2, b2]) => strike(G, me, a2, b2, ev, w));
    } else if (w === 'depth') {
      const cells = areaCells(w, x, y).filter(([a2, b2]) => targetable(G, me, a2, b2)); ev.push({ t: 'depth', by: me, x, y, cells }); let got = 0;
      const subC = cells.filter(([a2, b2]) => { const s2 = shipAt(G, a2, b2); return s2 && G.players[s2.p].fleet[s2.i].cls === 'submarine'; });
      if (subC.length) { const [a2, b2] = subC[Math.floor(Math.random() * subC.length)]; strike(G, me, a2, b2, ev, w); got++; }
      if (!got) ev.push({ t: 'depthmiss', by: me, x, y });
    } else if (w === 'torpedo') {
      const path = areaCells(w, x, y, dir); ev.push({ t: 'torpedo', by: me, x, y, dir, path });
      for (const [a2, b2] of path) { if (isRock(a2, b2)) { ev.push({ t: 'reef', x: a2, y: b2, by: me }); break; } if (G.shots[key(a2, b2)] || !enemyZone(G, me, zoneOf(a2, b2))) continue; if (strike(G, me, a2, b2, ev, w)) break; }
    } else if (w === 'radar') {
      let n = 0;
      areaCells('radar', x, y).forEach(([a2, b2]) => {
        if (!inBoard(a2, b2) || !enemyZone(G, me, zoneOf(a2, b2)) || G.shots[key(a2, b2)]) return;
        const s = shipAt(G, a2, b2); const O = G.players[zoneOf(a2, b2)];
        if ((s && O.fleet[s.i].stealth < 2) || O.decoys.some(([dx, dy]) => dx === a2 && dy === b2)) n++;
      });
      G.radar.push({ by: me, x, y, n, round: G.round }); ev.push({ t: 'radar', by: me, x, y, n });
      if (n) P.st.radarFinds = (P.st.radarFinds || 0) + 1;
    } else if (w === 'drone') {
      const p = zoneOf(x, y); const cells = [];
      G.players[p].fleet.forEach((s) => { if (s.stealth >= 1) return; s.cells.forEach(([a2, b2]) => { if (!G.shots[key(a2, b2)]) cells.push([a2, b2]); }); });
      if (cells.length) { const c = cells[Math.floor(Math.random() * cells.length)]; G.intel.push({ by: me, x: c[0], y: c[1] }); ev.push({ t: 'drone', by: me, p, x: c[0], y: c[1] }); }
      else ev.push({ t: 'drone', by: me, p, x: -1, y: -1 });
    } else if (w === 'jammer') {
      const p = zoneOf(x, y); const lost = G.players[p].energy; G.players[p].energy = 0;
      ev.push({ t: 'jam', by: me, p, lost }); G.log.push(P.name + ' jammed ' + G.players[p].name);
    } else if (w === 'repair') {
      delete G.shots[key(x, y)]; ev.push({ t: 'repair', by: me, x, y });
    }
    // Retaliation fire from Viper destroyers
    for (const r of G._retal || []) {
      const O = G.players[r.owner], T = G.players[r.at]; if (!O.alive || !T.alive) continue;
      const [ox, oy] = origin(r.at); const open = [];
      for (let a2 = ox; a2 < ox + Q; a2++) for (let b2 = oy; b2 < oy + Q; b2++) if (!G.shots[key(a2, b2)] && !isRock(a2, b2)) open.push([a2, b2]);
      if (!open.length) continue; const c = open[Math.floor(Math.random() * open.length)];
      ev.push({ t: 'shell', by: r.owner, x: c[0], y: c[1], retal: true }); strike(G, r.owner, c[0], c[1], ev, 'retal', true);
    }
    delete G._retal;
    if (G.radar.length > 40) G.radar = G.radar.slice(-40);
    G.intel = G.intel.filter((c) => !G.shots[key(c.x, c.y)]);
    let ends = WEAPONS[w].ends; if (w === 'fire' && G._again) { delete G._again; if (P.alive && G.players.filter((q) => q.alive).length > 1) { ends = false; ev.push({ t: 'again', by: me }); } }
    else if (w === 'fire' && P.salvo) { P.salvo = 0; ends = false; ev.push({ t: 'salvo', by: me }); }
    return finish(G, ev, me, ends);
  }
  // Captain abilities: one free use per battle, never ends the turn.
  function ability(G, me, a, ev) { const P = G.players[me]; if (!P.cap || !(P.abil > 0)) return { ok: false, err: 'Your captain ability is used up' };
    if (P.cap === 'hale') { P.salvo = 1; }
    else if (P.cap === 'kade') { P.energy = Math.min(maxEnergy(P) + 3, P.energy + 3); }
    else if (P.cap === 'vos') { const d = []; P.fleet.forEach((s) => { if (!s.down) s.cells.forEach(([x, y]) => { if (isHit(G, x, y)) d.push([x, y]); }); });
      if (!d.length) return { ok: false, err: 'Nothing to repair yet' }; const [x, y] = d[0]; delete G.shots[key(x, y)]; ev.push({ t: 'repair', by: me, x, y }); }
    else if (P.cap === 'reyes') { const z = a.to; const O = G.players[z]; if (!O || !enemyZone(G, me, z)) return { ok: false, err: 'Pick a living enemy' };
      const c = []; O.fleet.forEach((s) => { if (!s.down) s.cells.forEach(([x, y]) => { if (!G.shots[key(x, y)] && !G.intel.some((i) => i.by === me && i.x === x && i.y === y)) c.push([x, y]); }); });
      if (!c.length) return { ok: false, err: 'No hidden squares left there' }; const [x, y] = c[Math.floor(Math.random() * c.length)]; G.intel.push({ by: me, x, y }); }
    P.abil = 0; ev.push({ t: 'ability', by: me, cap: P.cap, to: a.to }); G.seq++; G.last = ev; return { ok: true, G }; }
  // Truces between two captains in free-for-all battles. They never end your turn.
  function diplo(G, me, a, ev) {
    G.pacts = G.pacts || []; G.offers = G.offers || []; const o = a.to != null ? a.to : a.from, O = G.players[o];
    if (G.teams) return { ok: false, err: 'Truces are only for free-for-all battles' };
    if (!O || o === me || !O.alive) return { ok: false, err: 'That captain is not in the battle' };
    if (a.type === 'offer') { if (allied(G, me, o)) return { ok: false, err: 'You already have a truce' }; if (G.players.filter((p) => p.alive).length < 3) return { ok: false, err: 'Truces need at least three fleets afloat' };
      if (G.offers.some((f) => f.from === me && f.to === o)) return { ok: false, err: 'Offer already sent' };
      G.offers.push({ from: me, to: o, round: G.round }); ev.push({ t: 'offer', from: me, to: o }); }
    else if (a.type === 'accept') { const i = G.offers.findIndex((f) => f.from === o && f.to === me); if (i < 0) return { ok: false, err: 'No offer from that captain' };
      G.offers.splice(i, 1); G.pacts.push([o, me, G.round]); ev.push({ t: 'pact', a: o, b: me }); G.log.push(G.players[o].name + ' and ' + G.players[me].name + ' signed a truce'); }
    else if (a.type === 'decline') { G.offers = G.offers.filter((f) => !(f.from === o && f.to === me)); ev.push({ t: 'decline', from: o, to: me }); }
    else if (a.type === 'betray') { if (!allied(G, me, o)) return { ok: false, err: 'You have no truce with that captain' };
      G.pacts = G.pacts.filter(([x, y]) => !((x === me && y === o) || (x === o && y === me))); const P = G.players[me]; P.energy = Math.min(maxEnergy(P) + 2, P.energy + 2);
      ev.push({ t: 'betray', by: me, p: o }); G.log.push(P.name + ' broke the truce with ' + O.name); }
    G.seq++; G.last = ev; return { ok: true, G };
  }
  function finish(G, ev, me, ends) {
    const alive = G.players.filter((p) => p.alive);
    if (G.pacts && G.pacts.length) { G.pacts = G.pacts.filter(([x, y]) => G.players[x].alive && G.players[y].alive);
      const ids = alive.map((p) => G.players.indexOf(p)); if (ids.length >= 2 && ids.every((x, i) => ids.every((y, j) => i === j || allied(G, x, y)))) { G.pacts = []; ev.push({ t: 'pactend' }); } }
    if (G.offers && G.offers.length) G.offers = G.offers.filter((f) => G.round - f.round <= 2 && G.players[f.from].alive && G.players[f.to].alive);
    const sides = new Set(alive.map((p) => (G.teams ? 't' + G.teams[G.players.indexOf(p)] : p.id + G.players.indexOf(p))));
    if (alive.length <= 1 || sides.size <= 1) {
      G.status = 'over'; G.winner = alive.length ? G.players.indexOf(alive[0]) : me; if (G.teams) G.winTeam = G.teams[G.winner];
      ev.push({ t: 'win', p: G.winner }); G.log.push(G.players[G.winner].name + ' rules the waves');
    } else if (ends || !G.players[G.turn].alive) nextTurn(G, ev);
    G.seq++; G.last = ev;
    if (G.log.length > 30) G.log = G.log.slice(-30);
    return { ok: true, G };
  }

  // ---------- Bot AI ----------
  function botMove(G, me, rnd = Math.random) {
    useG(G); const off = (G.offers || []).find((f) => f.to === me);
    if (off) return { type: rnd() < 0.55 ? 'accept' : 'decline', by: me, from: off.from };
    const pact = (G.pacts || []).find(([x, y]) => x === me || y === me);
    if (pact && G.round - (pact[2] || 0) >= 3 && rnd() < 0.2) return { type: 'betray', by: me, to: pact[0] === me ? pact[1] : pact[0] };
    { const P = G.players[me]; if (P.abil > 0 && rnd() < 0.25) { if (P.cap === 'kade' || P.cap === 'hale') return { type: 'ability', by: me };
      if (P.cap === 'vos' && P.fleet.some((s) => !s.down && s.cells.some(([x, y]) => isHit(G, x, y)))) return { type: 'ability', by: me };
      if (P.cap === 'reyes') { const en = G.players.map((q, i) => i).filter((i) => enemyZone(G, me, i)); if (en.length) return { type: 'ability', by: me, to: en[Math.floor(rnd() * en.length)] }; } } }
    // Skilled bots hunt submarines: depth-charge a sonar contact, or shell it.
    { const P = G.players[me]; const ct = (G.contacts || []).filter(([x, y, p]) => p !== me && G.players[p] && G.players[p].alive && enemyZone(G, me, p) && targetable(G, me, x, y));
      if ((P.lvl | 0) >= 1 && ct.length && rnd() < 0.8) { const [x, y] = ct[Math.floor(rnd() * ct.length)];
        if ((P.kit || []).includes('depth') && P.energy >= WEAPONS.depth.cost && !check(G, me, 'depth', x, y)) return { type: 'depth', by: me, x, y };
        if (!check(G, me, 'fire', x, y)) return { type: 'fire', by: me, x, y }; } }
    const a = botMove0(G, me, rnd); if (!a || a.type === 'skip' || a.type === 'sortie') return a;
    if (!check(G, me, a.type, a.x, a.y, a.dir)) return a;
    const open = []; for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) if (targetable(G, me, x, y)) open.push([x, y]);
    if (!open.length) return { type: 'skip', by: me }; const c = open[Math.floor(rnd() * open.length)]; return { type: 'fire', by: me, x: c[0], y: c[1] };
  }
  function botMove0(G, me, rnd = Math.random) {
    useG(G);
    const P = G.players[me];
    const can = (w) => (w === 'fire' || P.kit.includes(w)) && P.energy >= costOf(P, w) && hasReq(P, w);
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
    const intel0 = lvl > 0 && G.intel.find((c) => c.by === me && targetable(G, me, c.x, c.y));
    if (intel0) return { type: 'fire', by: me, x: intel0.x, y: intel0.y };
    if (lvl >= 2 && can('drone') && rnd() < 0.5) { const z = G.players.findIndex((q, i) => i !== me && q.alive); if (z >= 0) { const [ox, oy] = origin(z); return { type: 'drone', by: me, x: ox, y: oy }; } }
    if (lvl === 0) { const c = open[Math.floor(rnd() * open.length)]; return { type: 'fire', by: me, x: c[0], y: c[1] }; }
    if (lvl >= 2) {
      const dens = new Map(); let best = null, bv = -1;
      const heat = lvl >= 3 && P.heat ? P.heat : null, hmax = heat ? Math.max(1, ...Object.values(heat)) : 1;
      G.players.forEach((Q2, z) => { if (z === me || !Q2.alive) return; const [ox, oy] = origin(z);
        Q2.fleet.forEach((s, i) => { if (isSunk(G, z, i)) return; const len = s.cells.length;
          for (let x = ox; x < ox + Q; x++) for (let y = oy; y < oy + Q; y++) for (const d of ['h', 'v']) {
            const cs = shipCells(x, y, len, d); if (!cs.every(([a, b]) => inBoard(a, b) && zoneOf(a, b) === z && !(G.shots[key(a, b)] && (G.shots[key(a, b)].r === 'm' || sunkCells.has(key(a, b)))))) continue;
            cs.forEach(([a, b]) => { if (!G.shots[key(a, b)]) dens.set(key(a, b), (dens.get(key(a, b)) || 0) + 1); }); } }); });
      for (const [k, v] of dens) { let vv = v + rnd() * 0.5; if (heat) { const [x, y] = k.split(',').map(Number), z = zoneOf(x, y), [ox, oy] = origin(z); if (!G.players[z].bot) vv *= 1 + 1.2 * ((heat[Q + ':' + (x - ox) + ',' + (y - oy)] || 0) / hmax); } if (vv > bv) { bv = vv; best = k; } }
      if (best && rnd() < (lvl >= 3 ? 0.95 : 0.85)) { const [x, y] = best.split(',').map(Number); return { type: 'fire', by: me, x, y }; }
    }
    const readyP = (id) => hasReq(P, 'p:' + id) && (P.air || []).find((p) => p.id === id && p.ready === 0);
    if (lvl > 0 && readyP('poseidon') && rnd() < 0.7) return { type: 'sortie', plane: 'poseidon', by: me, x: 0, y: 0 };
    if (lvl > 0 && readyP('spirit')) { const l = open.filter(([x, y]) => areaCells('thunder', x, y).filter(([a, b]) => targetable(G, me, a, b)).length >= 7); if (l.length) { const c = l[Math.floor(rnd() * l.length)]; return { type: 'sortie', plane: 'spirit', by: me, x: c[0], y: c[1] }; } }
    if (lvl > 0 && readyP('dauntless') && rnd() < 0.7) { const l = []; open.forEach(([x, y]) => ['h', 'v'].forEach((d) => { if (areaCells('p:dive', x, y, d).every(([a, b]) => targetable(G, me, a, b))) l.push({ x, y, dir: d }); })); if (l.length) return { type: 'sortie', plane: 'dauntless', by: me, ...l[Math.floor(rnd() * l.length)] }; }
    const fullArea = (w, need) => { const l = []; open.forEach(([x, y]) => (WEAPONS[w].dirs || ['h']).forEach((dir) => {
      if (areaCells(w, x, y, dir).filter(([a, b]) => targetable(G, me, a, b)).length >= need) l.push({ x, y, dir }); })); return l; };
    for (const [w, need, chance] of [['thunder', 7, 0.8], ['cluster', 4, 0.6], ['air', 3, 0.5]]) {
      if (can(w) && P.energy >= costOf(P, w) + 1 && rnd() < chance) { const l = fullArea(w, need); if (l.length) return { type: w, by: me, ...l[Math.floor(rnd() * l.length)] }; }
    }
    const parity = open.filter(([x, y]) => (x + y) % 2 === 0); const pool = parity.length ? parity : open;
    const c = pool[Math.floor(rnd() * pool.length)];
    return { type: 'fire', by: me, x: c[0], y: c[1] };
  }

  const api = { CAPTAINS, allied, DOCTRINES, sameTeam, enemyZone, genRocks, setRocks, isRock, CLASSES, CLS, REQ, reqFor, reqText, hasReq, capFor, DEFAULT_COMP, STD_OF, cleanComp, lensOf, AIRCRAFT, planeCd, cleanAir, SIZES, setSize, useG, SHIPS, COLORS, WEAPONS, SPECIALS, DEFAULT_KIT, HULLS, STD, MODULES, key, zoneOf, origin, inBoard, shipCells, canPlace,
    randomFleet, validFleet, newGame, act, check, botMove, targetable, shipAt, lineCells, areaCells, shipHit, costOf, isSunk, cleanKit, shipStats, maxEnergy, cleanMods };
  Object.defineProperty(api, 'N', { get: () => N }); Object.defineProperty(api, 'Q', { get: () => Q });
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.FR = api;
})(typeof self !== 'undefined' ? self : this);
