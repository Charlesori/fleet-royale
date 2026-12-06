/* Fleet Royale meta-game: ranks, merit, challenges, camo, profiles. No THREE dependency. */
(function (root) {
  const RANKS = [
    ['Seaman Recruit', 0, { chev: 1 }], ['Seaman Apprentice', 360, { chev: 2 }], ['Seaman', 900, { chev: 3 }],
    ['Petty Officer 3rd Class', 1650, { chev: 1, rock: 1 }], ['Petty Officer 2nd Class', 2550, { chev: 2, rock: 1 }], ['Petty Officer 1st Class', 3600, { chev: 3, rock: 1 }],
    ['Chief Petty Officer', 4950, { chev: 3, rock: 2 }], ['Senior Chief Petty Officer', 6600, { chev: 3, rock: 2, star: 1 }], ['Master Chief Petty Officer', 8550, { chev: 3, rock: 3, star: 2 }],
    ['Ensign', 10800, { bar: 1, gold: 1 }], ['Lieutenant Junior Grade', 13500, { bar: 1 }], ['Lieutenant', 16500, { bar: 2 }],
    ['Lieutenant Commander', 20100, { leaf: 1, gold: 1 }], ['Commander', 24300, { leaf: 1 }], ['Captain', 29100, { eagle: 1 }],
    ['Rear Admiral (Lower Half)', 34500, { star: 1 }], ['Rear Admiral', 40800, { star: 2 }], ['Vice Admiral', 48000, { star: 3 }],
    ['Admiral', 57000, { star: 4 }], ['Fleet Admiral', 69000, { star: 5 }],
  ].map(([n, xp, ins], i) => ({ i, n, xp, ins }));
  const rankOf = (xp) => { let r = 0; RANKS.forEach((k, i) => { if (xp >= k.xp) r = i; }); return r; };

  function insignia(i, size = 40) {
    const r = RANKS[Math.max(0, Math.min(RANKS.length - 1, i | 0))].ins; const gold = '#f3c64a', silver = '#d9e2ea';
    let s = '';
    const star = (cx, cy, R, c) => { let p = ''; for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? R * 0.42 : R; p += (k ? 'L' : 'M') + (cx + Math.cos(a) * rr).toFixed(1) + ' ' + (cy + Math.sin(a) * rr).toFixed(1); } return `<path d="${p}Z" fill="${c}"/>`; };
    if (r.chev) {
      const top = r.star ? 15 : 9;
      if (r.star) for (let k = 0; k < r.star; k++) s += star(20 + (k - (r.star - 1) / 2) * 9, 7, 4.5, gold);
      for (let k = 0; k < r.chev; k++) { const y = top + k * 6; s += `<path d="M7 ${y + 6} L20 ${y} L33 ${y + 6}" fill="none" stroke="${gold}" stroke-width="3.6" stroke-linejoin="round"/>`; }
      for (let k = 0; k < (r.rock || 0); k++) { const y = top + r.chev * 6 + 4 + k * 5; s += `<path d="M7 ${y} Q20 ${y + 7} 33 ${y}" fill="none" stroke="#ff7a2f" stroke-width="3"/>`; }
    } else if (r.bar) {
      for (let k = 0; k < r.bar; k++) s += `<rect x="${r.bar === 2 ? 9 + k * 13 : 15}" y="8" width="9" height="24" rx="1.5" fill="${r.gold ? gold : silver}"/>`;
    } else if (r.leaf) {
      s += `<path d="M20 5 C30 12 31 24 20 34 C9 24 10 12 20 5Z" fill="${r.gold ? gold : silver}"/><path d="M20 9 V33 M20 16 L14 12 M20 16 L26 12 M20 23 L13 19 M20 23 L27 19" stroke="#0008" stroke-width="1.4"/>`;
    } else if (r.eagle) {
      s += `<path d="M2 14 C10 12 15 16 18 22 L20 18 L22 22 C25 16 30 12 38 14 C32 18 28 24 24 26 L24 34 L20 31 L16 34 L16 26 C12 24 8 18 2 14Z" fill="${silver}"/><circle cx="20" cy="15" r="3" fill="${silver}"/>`;
    } else if (r.star) {
      const n = r.star, R = n >= 4 ? 4.6 : 6;
      for (let k = 0; k < n; k++) { const cx = n <= 3 ? 20 + (k - (n - 1) / 2) * 12 : 20 + ((k % 3) - (Math.min(3, n - (k >= 3 ? 3 : 0)) - 1) / 2) * 11, cy = n <= 3 ? 20 : k < 3 ? 14 : 27;
        s += star(cx, cy, R, silver); }
    }
    return `<svg viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true"><rect x="1" y="1" width="38" height="38" rx="9" fill="#0c2138" stroke="#2b4c70"/>${s}</svg>`;
  }

  // Camo schemes
  const SKINS = [
    { id: 'standard', n: 'Navy grey', base: '#55606c', cols: ['#4b5560'], pat: 'solid' },
    { id: 'harbor', n: 'Harbour blue', base: '#2f5f8f', cols: ['#244b73', '#3a74ab'], pat: 'camo' },
    { id: 'desert', n: 'Desert storm', base: '#b89a6a', cols: ['#8f7448', '#d4bb8a', '#6e5a3a'], pat: 'camo' },
    { id: 'arctic', n: 'Arctic camo', base: '#d9e2ea', cols: ['#9fb0bf', '#ffffff', '#6f8293'], pat: 'camo' },
    { id: 'jungle', n: 'Jungle camo', base: '#4d6b3a', cols: ['#2f4526', '#7a8c4a', '#1f2a1a'], pat: 'camo' },
    { id: 'dazzle', n: 'Dazzle', base: '#e9eef2', cols: ['#151a20', '#6d7f8f'], pat: 'dazzle' },
    { id: 'midnight', n: 'Midnight ops', base: '#151b26', cols: ['#0b0f16', '#26344a'], pat: 'digital' },
    { id: 'crimson', n: 'Crimson fury', base: '#7a1712', cols: ['#4a0c09', '#b5281e', '#22110f'], pat: 'tiger' },
    { id: 'digital', n: 'Digital camo', base: '#6f7a84', cols: ['#3e4750', '#97a3ad', '#2a3138'], pat: 'digital' },
    { id: 'tiger', n: 'Tiger shark', base: '#d58a2c', cols: ['#1a1410'], pat: 'tiger' },
    { id: 'lava', n: 'Molten core', base: '#1a1310', cols: ['#ff5a14', '#ffb02e'], pat: 'lava', emis: true },
    { id: 'gold', n: 'Gold command', base: '#d6a63a', cols: ['#f5d27a', '#a67a1e'], pat: 'gold', metal: 1 },
    { id: 'ocean', n: 'Ocean wave', base: '#1d6f8f', cols: ['#0f4a63', '#5fb4d0', '#e8f6fb'], pat: 'camo', price: 600 },
    { id: 'sakura', n: 'Sakura', base: '#f2c4d0', cols: ['#d98aa0', '#ffffff', '#b55a75'], pat: 'camo', price: 900 },
    { id: 'carbon', n: 'Carbon fibre', base: '#1c1f24', cols: ['#2c3038', '#111316'], pat: 'digital', price: 1200 },
    { id: 'royal', n: 'Royal navy', base: '#2a1d5c', cols: ['#d9b44a', '#150e33'], pat: 'dazzle', price: 1600 },
    { id: 'neon', n: 'Neon strike', base: '#0b0f1a', cols: ['#29f0ff', '#ff3df2'], pat: 'lava', emis: true, glow: '#29f0ff', price: 2200 },
    { id: 'steelwolf', n: 'Steel wolf', base: '#4a5866', cols: ['#2c3640', '#7d8c99', '#1b2128'], pat: 'digital', pass: 1 },
    { id: 'warpaint', n: 'War paint', base: '#2a0f0c', cols: ['#c8361c', '#0d0605'], pat: 'tiger', pass: 1 },
    { id: 'aurora', n: 'Aurora', base: '#081a1c', cols: ['#29f0b4', '#3d7bff'], pat: 'lava', emis: true, glow: '#29f0b4', pass: 1 },
    { id: 'admiralty', n: 'Admiralty ensign', base: '#0e2a4a', cols: ['#c9a13b', '#e9eef2'], pat: 'dazzle', metal: 1, camp: 1 },
    { id: 'leviathan', n: 'Leviathan slayer', base: '#2a0d0d', cols: ['#8a1c12', '#d8a23a', '#140606'], pat: 'dazzle', metal: 1, camp: 1 },
    { id: 'chrome', n: 'Polished chrome', base: '#c9d1d9', cols: ['#ffffff', '#7d8a96'], pat: 'gold', metal: 1, price: 3000 },
  ];
  const skinById = (id) => SKINS.find((s) => s.id === id) || SKINS[0];
  function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // Draws a tileable pattern; returns nothing. emissive=true draws the glow layer for lava.
  function drawSkin(x, W, H, id, emissive) {
    const s = skinById(id); const r = mulberry(id.length * 977 + 13);
    x.fillStyle = emissive ? '#000' : s.base; x.fillRect(0, 0, W, H);
    const wrap = (fn) => { for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) { x.save(); x.translate(dx, dy); fn(); x.restore(); } };
    if (s.pat === 'camo') {
      for (let i = 0; i < 46; i++) { const c = s.cols[i % s.cols.length], cx = r() * W, cy = r() * H, rr = (0.06 + r() * 0.1) * W;
        wrap(() => { x.fillStyle = c; x.beginPath(); for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2, d = rr * (0.6 + r() * 0.6); k ? x.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.7) : x.moveTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.7); } x.closePath(); x.fill(); }); }
    } else if (s.pat === 'dazzle') {
      for (let i = 0; i < 9; i++) { const c = s.cols[i % 2]; wrap(() => { x.fillStyle = c; x.beginPath(); const a = r() * W, b = r() * H, w = 18 + r() * 40, ang = r() * 3;
        x.translate(a, b); x.rotate(ang); x.fillRect(-W, -w / 2, W * 2, w); }); }
    } else if (s.pat === 'digital') {
      const g = W / 16; for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { const v = r(); if (v < 0.55) continue; x.fillStyle = s.cols[Math.floor(r() * s.cols.length)]; x.fillRect(i * g, j * g, g, g); }
    } else if (s.pat === 'tiger') {
      x.strokeStyle = s.cols[0]; x.lineCap = 'round';
      for (let i = 0; i < 14; i++) { const cx = (i / 14) * W + r() * 10; x.lineWidth = 6 + r() * 8; wrap(() => { x.beginPath(); x.moveTo(cx, 0); x.quadraticCurveTo(cx + 20 * (r() - 0.5), H / 2, cx + 30 * (r() - 0.5), H * (0.4 + r() * 0.5)); x.stroke(); }); }
    } else if (s.pat === 'lava') {
      x.strokeStyle = emissive ? '#ffffff' : s.cols[0]; x.lineWidth = 3;
      for (let i = 0; i < 26; i++) { let px = r() * W, py = r() * H; wrap(() => { x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 4; k++) { px += (r() - 0.5) * 50; py += (r() - 0.5) * 50; x.lineTo(px, py); } x.stroke(); }); }
    } else if (s.pat === 'gold') {
      const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, s.cols[0]); g.addColorStop(0.5, s.base); g.addColorStop(1, s.cols[1]); x.fillStyle = g; x.fillRect(0, 0, W, H);
      x.strokeStyle = '#fff3'; for (let i = 0; i < 30; i++) { x.beginPath(); x.moveTo(0, i * 9); x.lineTo(W, i * 9 + 4); x.stroke(); }
    } else {
      x.fillStyle = '#ffffff10'; for (let i = 0; i < 8; i++) x.fillRect(0, i * (H / 8), W, 1);
    }
  }

  const W = (k) => (typeof FR !== 'undefined' ? FR.WEAPONS[k].n : k);
  // Challenges: val(stats, profile) → progress number. reward: {skin} | {weapon} | {mk}
  const CH = [
    { id: 'c_first_win', n: 'First victory', d: 'Win a battle', goal: 1, val: (s) => s.wins, reward: { skin: 'harbor' } },
    { id: 'c_games5', n: 'Sea legs', d: 'Play 5 battles', goal: 5, val: (s) => s.games, reward: { skin: 'desert' } },
    { id: 'c_sink10', n: 'Ship breaker', d: 'Sink 10 ships', goal: 10, val: (s) => s.sinks, reward: { skin: 'arctic' } },
    { id: 'c_hits75', n: 'Gunnery expert', d: 'Land 75 hits', goal: 75, val: (s) => s.hits, reward: { skin: 'jungle' } },
    { id: 'c_accwin', n: 'Sharpshooter', d: 'Win with at least 50% accuracy', goal: 1, val: (s) => s.accWins, reward: { skin: 'dazzle' } },
    { id: 'c_online', n: 'Proven in battle', d: 'Win an online battle', goal: 1, val: (s) => s.onlineWins, reward: { skin: 'midnight' } },
    { id: 'c_double', n: 'Double knockout', d: 'Knock out 2 fleets in one battle', goal: 2, val: (s) => s.maxKills, reward: { skin: 'crimson' } },
    { id: 'c_arsenal', n: 'Full arsenal', d: 'Use 6 different weapon types', goal: 6, val: (s) => Object.keys(s.use || {}).filter((k) => k !== 'fire').length + (s.use && s.use.fire ? 1 : 0), reward: { skin: 'digital' } },
    { id: 'c_carriers', n: 'Carrier killer', d: 'Sink 5 carriers', goal: 5, val: (s) => s.carriers, reward: { skin: 'tiger' } },
    { id: 'c_flawless', n: 'Untouchable', d: 'Win without losing a ship', goal: 1, val: (s) => s.flawless, reward: { skin: 'lava' } },
    { id: 'c_captain', n: 'Command rank', d: 'Reach the rank of Captain', goal: 14, val: (s, p) => rankOf(p.xp), reward: { skin: 'gold' } },
    { id: 'c_w_cluster', n: 'Area denial', d: 'Win 2 battles', goal: 2, val: (s) => s.wins, reward: { weapon: 'cluster' } },
    { id: 'c_w_torpedo', n: 'Hunter', d: 'Sink 5 ships', goal: 5, val: (s) => s.sinks, reward: { weapon: 'torpedo' } },
    { id: 'c_w_drone', n: 'Eyes in the sky', d: 'Use radar 5 times', goal: 5, val: (s) => (s.use || {}).radar || 0, reward: { weapon: 'drone' } },
    { id: 'c_w_inc', n: 'Firestarter', d: 'Land 40 hits', goal: 40, val: (s) => s.hits, reward: { weapon: 'incendiary' } },
    { id: 'c_w_jam', n: 'Electronic warfare', d: 'Play 8 battles', goal: 8, val: (s) => s.games, reward: { weapon: 'jammer' } },
    { id: 'c_w_repair', n: 'Damage control school', d: 'Reach Petty Officer 1st Class', goal: 5, val: (s, p) => rankOf(p.xp), reward: { weapon: 'repair' } },
    { id: 'c_w_thunder', n: 'Strategic command', d: 'Reach Lieutenant Commander', goal: 12, val: (s, p) => rankOf(p.xp), reward: { weapon: 'thunder' } },
  ];
  const MKGOAL = { radar: ['use', 10], drone: ['use', 8], jammer: ['use', 6], repair: ['use', 5] };
  ['radar', 'air', 'torpedo', 'cluster', 'incendiary', 'drone', 'jammer', 'repair', 'thunder'].forEach((w) => {
    const [kind, goal] = MKGOAL[w] || ['hitw', 12];
    CH.push({ id: 'mk_' + w, n: W(w) + ' Mk II', d: (kind === 'use' ? 'Use ' + W(w) + ' ' + goal + ' times' : 'Score ' + goal + ' hits with ' + W(w)) + ' (costs 1 less energy)', goal, mk: w,
      val: (s) => ((kind === 'use' ? s.use : s.hitw) || {})[w] || 0, reward: { mk: w } });
  });

  function blankProfile(name) {
    return { v: 1, name: name || 'Captain', created: Date.now(), xp: 0, skin: 'standard', kit: ['radar', 'air'],
      unlocked: { skins: ['standard'], weapons: ['radar', 'air'] }, claimed: [], lastGid: '',
      stats: { games: 0, wins: 0, onlineWins: 0, hits: 0, shots: 0, sinks: 0, kills: 0, carriers: 0, flawless: 0, maxKills: 0, accWins: 0, bigWins: 0, streak: 0, bestStreak: 0, radarFinds: 0, use: {}, hitw: {} } };
  }
  function fixProfile(p) {
    const b = blankProfile(p && p.name);
    if (!p || typeof p !== 'object') return b;
    const o = { ...b, ...p, stats: { ...b.stats, ...(p.stats || {}) }, unlocked: { skins: [...new Set(['standard', ...((p.unlocked || {}).skins || [])])], weapons: [...new Set(['radar', 'air', ...((p.unlocked || {}).weapons || [])])] } };
    o.claimed = Array.isArray(p.claimed) ? p.claimed : [];
    o.kit = (Array.isArray(o.kit) ? o.kit : b.kit).filter((w) => o.unlocked.weapons.includes(w)).slice(0, 3); if (!o.kit.length) o.kit = ['radar', 'air'];
    if (!o.unlocked.skins.includes(o.skin)) o.skin = 'standard';
    o.xp = Math.max(0, +o.xp || 0); o.name = String(o.name || 'Captain').slice(0, 14);
    if (typeof FR !== 'undefined') ensureEco(o);
    return o;
  }
  const mkOf = (p) => { const m = {}; (p.claimed || []).forEach((c) => { if (c.startsWith('mk_')) m[c.slice(3)] = 2; }); return m; };
  function challengeState(p) { return CH.map((c) => ({ ...c, cur: Math.min(c.goal, c.val(p.stats, p) || 0), done: p.claimed.includes(c.id) })); }
  function claimNew(p) {
    const got = [];
    for (let pass = 0; pass < 3; pass++) CH.forEach((c) => {
      if (p.claimed.includes(c.id) || (c.val(p.stats, p) || 0) < c.goal) return;
      if (c.mk && !p.unlocked.weapons.includes(c.mk)) return; // Mk II only once the weapon is unlocked
      p.claimed.push(c.id); p.xp += 60; p.gold = (p.gold || 0) + 100;
      if (c.reward.skin && !p.unlocked.skins.includes(c.reward.skin)) p.unlocked.skins.push(c.reward.skin);
      if (c.reward.weapon && !p.unlocked.weapons.includes(c.reward.weapon)) p.unlocked.weapons.push(c.reward.weapon);
      got.push(c);
    });
    return got;
  }

  // Merit for one finished battle. G: final engine state; me: seat; online: bool.
  function recordGame(p0, G, me, online, diffMult = 1) {
    const p = fixProfile(JSON.parse(JSON.stringify(p0)));
    if (p.lastGid === G.gid) return { p, dup: true };
    const P = G.players[me], st = P.st || { use: {}, hitw: {} }, s = p.stats;
    const won = G.winner === me || (G.teams && G.winTeam != null && G.teams[me] === G.winTeam), opp = G.teams ? 2 : G.players.length - 1;
    const humans = G.players.filter((q) => !q.bot).length;
    const acc = P.shots ? P.hits / P.shots : 0;
    const place = won ? 0 : G.out.length - G.out.indexOf(me); // how many outlasted you
    const outlasted = won ? opp : Math.max(0, G.players.length - 1 - place);
    const lines = [];
    const add = (n, v) => { if (v > 0) lines.push([n, Math.round(v)]); };
    add('Served in battle', 25);
    add(P.hits + ' hits', P.hits * 8);
    add(st.sinks + ' ships sunk', st.sinks * 35);
    add(st.kills + ' fleets knocked out', st.kills * 90);
    add('Outlasted ' + outlasted + ' fleet' + (outlasted === 1 ? '' : 's'), outlasted * 30);
    if (won) add('Victory', 150 + 50 * opp);
    if (P.shots >= 5) add('Accuracy ' + Math.round(acc * 100) + '%', acc * 60);
    if (won && st.lost === 0) add('Flawless victory', 100);
    let total = lines.reduce((a, l) => a + l[1], 0);
    const mult = online && humans > 1 ? 1.5 : diffMult;
    if (mult !== 1) { const extra = Math.round(total * (mult - 1)); lines.push([mult > 1 ? (online ? 'Online battle bonus' : 'Admiral bots bonus') + ' ×' + mult : 'Easy bots ×' + mult, extra]); total += extra; }
    const has = (m) => (p.modsEq || []).includes(m);
    if (has('academy')) { const extra = Math.round(total * 0.15); lines.push(['Naval academy pass +15%', extra]); total += extra; }
    const before = rankOf(p.xp);
    p.xp += total; p.lastGid = G.gid;
    // Gold
    const gl = [];
    let gold = 60 + P.hits * 6 + st.sinks * 20 + st.kills * 60 + outlasted * 25 + (won ? 150 + 50 * opp : 0);
    gold += (st.bounties | 0) * 75 + (st.crates | 0) * 20;
    gl.push(['Battle pay', gold]);
    if (mult !== 1) { const e = Math.round(gold * (mult - 1)); gold += e; gl.push([mult > 1 ? 'Bonus ×' + mult : 'Easy bots ×' + mult, e]); }
    if (has('lucky')) { const e = Math.round(gold * 0.15); gold += e; gl.push(['Lucky doubloon +15%', e]); }
    s.games++; s.hits += P.hits; s.shots += P.shots; s.sinks += st.sinks; s.kills += st.kills; s.carriers += st.carriers;
    s.maxKills = Math.max(s.maxKills, st.kills); s.radarFinds += st.radarFinds || 0;
    for (const [k, v] of Object.entries(st.use || {})) s.use[k] = (s.use[k] || 0) + v;
    for (const [k, v] of Object.entries(st.hitw || {})) s.hitw[k] = (s.hitw[k] || 0) + v;
    if (won) { s.wins++; s.streak++; s.bestStreak = Math.max(s.bestStreak, s.streak); if (online && humans > 1) s.onlineWins++; if (acc >= 0.5) s.accWins++; if (st.lost === 0) s.flawless++; if (opp >= 3) s.bigWins++; }
    else s.streak = 0;
    const daily = dailyRecord(p, P, st, won);
    daily.forEach((m) => { lines.push(['Daily mission: ' + m.n, DAILY_XP]); total += DAILY_XP; gl.push(['Daily mission', 50]); gold += 50; });
    const unlocks = claimNew(p);
    unlocks.forEach((c) => { gl.push(['Challenge: ' + c.n, 100]); gold += 100; });
    const after = rankOf(p.xp);
    for (let r = before + 1; r <= after; r++) { gl.push(['Promotion to ' + RANKS[r].n, 100 + 25 * r]); gold += 100 + 25 * r; }
    p.gold = (p.gold || 0) + gold - unlocks.length * 100; // claimNew already paid challenge gold
    return { p, lines, total, before, after, unlocks, daily, won, gold, goldLines: gl };
  }


  // ---------- Daily missions and login streak ----------
  const pad = (n) => String(n).padStart(2, '0');
  const fmtDate = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = () => fmtDate(new Date());
  const specials = (st) => Object.entries(st.use || {}).filter(([k]) => k !== 'fire').reduce((a, [, v]) => a + v, 0);
  const DAILY_POOL = [
    { id: 'd_hits', n: 'Land 8 hits', goal: 8, f: (P) => P.hits },
    { id: 'd_sink', n: 'Sink 3 ships', goal: 3, f: (P, st) => st.sinks },
    { id: 'd_win', n: 'Win a battle', goal: 1, f: (P, st, won) => (won ? 1 : 0) },
    { id: 'd_play', n: 'Play 2 battles', goal: 2, f: () => 1 },
    { id: 'd_carrier', n: 'Sink a carrier', goal: 1, f: (P, st) => st.carriers },
    { id: 'd_ko', n: 'Knock out a fleet', goal: 1, f: (P, st) => st.kills },
    { id: 'd_special', n: 'Use special weapons 3 times', goal: 3, f: (P, st) => specials(st) },
    { id: 'd_acc', n: 'Finish a battle with 40%+ accuracy', goal: 1, f: (P) => (P.shots >= 5 && P.hits / P.shots >= 0.4 ? 1 : 0) },
    { id: 'd_radar', n: 'Use radar twice', goal: 2, f: (P, st) => (st.use || {}).radar || 0 },
  ];
  const DAILY_XP = 120;
  function dailyFor(date) {
    let h = 7; for (const c of date) h = (h * 31 + c.charCodeAt(0)) | 0;
    const r = mulberry(h); const pool = DAILY_POOL.slice(); const out = [];
    while (out.length < 3) out.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
    return out;
  }
  function dailyState(p) {
    const t = today(); if (!p.daily || p.daily.date !== t) p.daily = { date: t, prog: {}, done: [] };
    return dailyFor(t).map((m) => ({ ...m, cur: Math.min(m.goal, p.daily.prog[m.id] || 0), done: p.daily.done.includes(m.id) }));
  }
  function dailyRecord(p, P, st, won) {
    const got = [];
    dailyState(p).forEach((m) => {
      if (m.done) return;
      const v = (p.daily.prog[m.id] || 0) + (m.f(P, st, won) || 0); p.daily.prog[m.id] = v;
      if (v >= m.goal) { p.daily.done.push(m.id); p.xp += DAILY_XP; got.push(m); }
    });
    return got;
  }
  function login(p) {
    const t = today(); const L = p.login || { last: '', streak: 0 }; if (L.last === t) return null;
    const y = new Date(); y.setDate(y.getDate() - 1);
    L.streak = L.last === fmtDate(y) ? L.streak + 1 : 1; L.last = t; p.login = L;
    const xp = 20 * Math.min(L.streak, 7); p.xp += xp; return { streak: L.streak, xp };
  }


  // ---------- Gold economy: shipyard, armory, modules, paint shop ----------
  const CLS_MULT = { carrier: 1.5, battleship: 1.4, cruiser: 1.2, destroyer: 1.1, submarine: 1.2, patrol: 1 };
  const START_GOLD = 500;
  function ensureEco(p) {
    if (typeof p.gold !== 'number' || !isFinite(p.gold)) p.gold = START_GOLD;
    p.ships = p.ships && typeof p.ships === 'object' ? p.ships : {};
    FR.STD.forEach((sid) => { if (!p.ships[sid]) p.ships[sid] = { armor: 0, stealth: 0, crew: 0 }; });
    // Saved fleet compositions per fleet size (3–6), hull ids the player owns.
    p.comps = p.comps && typeof p.comps === 'object' ? p.comps : {};
    if (Array.isArray(p.fleet) && !p.comps[4]) { const old = p.fleet.filter((sid) => FR.HULLS[sid] && p.ships[sid]); if (old.length === 4) p.comps[4] = old; }
    delete p.fleet;
    for (let n = 3; n <= 6; n++) { const c = (p.comps[n] || []).filter((sid) => FR.HULLS[sid] && p.ships[sid]);
      p.comps[n] = c.length === n && c.reduce((a, sid) => a + FR.CLASSES[FR.HULLS[sid].cls].len, 0) <= FR.capFor(n) ? c : FR.DEFAULT_COMP[n].slice(); }
    // Saved power-up picks (weapons and 'p:plane'), most-wanted first.
    p.loadout = (Array.isArray(p.loadout) ? p.loadout : [...(p.kit || ['radar', 'air']), ...((p.airEq || []).map((k) => 'p:' + k))])
      .filter((w, i, a) => a.indexOf(w) === i && (String(w).startsWith('p:') ? p.planes && p.planes[w.slice(2)] : p.unlocked && p.unlocked.weapons.includes(w))).slice(0, 4);
    p.mods = (Array.isArray(p.mods) ? p.mods : []).filter((m) => FR.MODULES[m]);
    p.planes = p.planes && typeof p.planes === 'object' ? p.planes : {};
    Object.keys(p.planes).forEach((k) => { if (!FR.AIRCRAFT[k]) delete p.planes[k]; });
    p.airEq = (Array.isArray(p.airEq) ? p.airEq : []).filter((k, i, a) => p.planes[k] && a.indexOf(k) === i);
    p.modsEq = (Array.isArray(p.modsEq) ? p.modsEq : []).filter((m) => p.mods.includes(m)).slice(0, modSlots(p));
    return p;
  }
  const airSlots = (p) => { const r = rankOf(p.xp || 0); return r >= 12 ? 3 : r >= 6 ? 2 : 1; };
  const planePrice = (id, lvl) => (lvl <= 1 ? FR.AIRCRAFT[id].price : Math.round(FR.AIRCRAFT[id].price * 0.6 * (lvl - 1) / 50) * 50);
  const modSlots = (p) => (rankOf(p.xp || 0) >= 9 ? 3 : 2);
  const upCap = (sid, track) => { const h = FR.HULLS[sid]; return track === 'armor' ? h.armorMax - (h.armor || 0) : track === 'stealth' ? 2 - (h.stealth || 0) : 1; };
  const upPrice = (sid, track, lvl) => { const m = CLS_MULT[FR.HULLS[sid].cls]; return Math.round((track === 'armor' ? 700 * lvl : track === 'stealth' ? 600 * lvl : 1200) * m / 50) * 50; };
  function priceOf(kind, id, extra) {
    if (kind === 'ship') return FR.HULLS[id].price;
    if (kind === 'weapon') return FR.WEAPONS[id].price || 0;
    if (kind === 'module') return FR.MODULES[id].price;
    if (kind === 'skin') return skinById(id).price || 0;
    if (kind === 'upgrade') return upPrice(id, extra.track, extra.lvl);
    return 0;
  }
  // Returns '' on success, or a reason.
  function buy(p, kind, id, track) {
    ensureEco(p); let price = 0;
    if (kind === 'ship') { if (p.ships[id]) return 'Already in your hangar'; price = priceOf(kind, id); }
    else if (kind === 'weapon') { if (p.unlocked.weapons.includes(id)) return 'Already unlocked'; price = priceOf(kind, id); }
    else if (kind === 'module') { if (p.mods.includes(id)) return 'Already owned'; price = priceOf(kind, id); }
    else if (kind === 'plane') { if (p.planes[id]) return 'Already in your air wing'; price = planePrice(id, 1); }
    else if (kind === 'planeup') { const pl = p.planes[id]; if (!pl) return 'Buy the aircraft first'; if (pl.lvl >= 3) return 'Fully upgraded'; price = planePrice(id, pl.lvl + 1); }
    else if (kind === 'skin') { const k = skinById(id); if (!k.price) return 'This camo is a challenge prize'; if (p.unlocked.skins.includes(id)) return 'Already owned'; price = k.price; }
    else if (kind === 'upgrade') { const u = p.ships[id]; if (!u) return 'Buy the ship first'; const lvl = (u[track] | 0) + 1; if (lvl > upCap(id, track)) return 'Fully upgraded'; price = upPrice(id, track, lvl); }
    else return 'Unknown item';
    if (p.gold < price) return 'You need ' + (price - p.gold) + ' more gold';
    p.gold -= price;
    if (kind === 'ship') p.ships[id] = { armor: 0, stealth: 0, crew: 0 };
    else if (kind === 'weapon') p.unlocked.weapons.push(id);
    else if (kind === 'module') p.mods.push(id);
    else if (kind === 'plane') { p.planes[id] = { lvl: 1 }; if (p.loadout.length < 4) p.loadout.push('p:' + id); }
    else if (kind === 'planeup') p.planes[id].lvl++;
    else if (kind === 'skin') p.unlocked.skins.push(id);
    else if (kind === 'upgrade') p.ships[id][track] = (p.ships[id][track] | 0) + 1;
    return '';
  }
  // Gear taken into a battle with n ships and pu power-ups.
  function seatGear(p, n = 4, pu = 3) { ensureEco(p); const lo = p.loadout.slice(0, pu);
    return { ships: p.comps[n].map((sid) => ({ sid, ...p.ships[sid] })), mods: p.modsEq.slice(), kit: lo.filter((w) => !String(w).startsWith('p:')), air: lo.filter((w) => String(w).startsWith('p:')).map((w) => ({ id: w.slice(2), lvl: p.planes[w.slice(2)].lvl })) }; }

  const api = { RANKS, rankOf, insignia, SKINS, skinById, drawSkin, CH, blankProfile, fixProfile, mkOf, challengeState, claimNew, recordGame, dailyState, dailyRecord, login, DAILY_XP, today, ensureEco, modSlots, airSlots, planePrice, upCap, upPrice, priceOf, buy, seatGear, START_GOLD };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.META = api;
})(typeof self !== 'undefined' ? self : this);
