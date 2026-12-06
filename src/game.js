/* Fleet Royale — 3D scene, effects, sound, local + online play */
{
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (a, b) => a + Math.random() * (b - a);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};

/* ======================= SOUND ======================= */
const SFX = {
  ctx: null, on: store.get('fr-sound') !== 'off', panV: 0,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.on ? 0.9 : 0;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = 0.25;
    this.master.connect(comp); comp.connect(c.destination);
    // Outdoor reverb: early reflections off the water plus a long diffuse tail.
    const len = Math.floor(c.sampleRate * 3.2), imp = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = imp.getChannelData(ch);
      for (let i = 0; i < len; i++) { const t = i / c.sampleRate; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6) * (t < 0.08 ? 0.3 : 1) * 0.6; }
      [0.045, 0.11, 0.19].forEach((t, k) => { const i = Math.floor((t + ch * 0.007) * c.sampleRate); for (let j = 0; j < 400; j++) d[i + j] += (Math.random() * 2 - 1) * 0.5 / (k + 1) * (1 - j / 400); }); }
    this.verb = c.createConvolver(); this.verb.buffer = imp;
    const vlp = c.createBiquadFilter(); vlp.type = 'lowpass'; vlp.frequency.value = 3200;
    this.verbIn = c.createGain(); this.verbIn.gain.value = 0.45;
    this.verbIn.connect(vlp); vlp.connect(this.verb); this.verb.connect(this.master);
    // Noise beds: white, pink and brown
    const nl = c.sampleRate * 4; const mk = () => c.createBuffer(1, nl, c.sampleRate);
    this.white = mk(); this.pink = mk(); this.brown = mk();
    const w = this.white.getChannelData(0), p = this.pink.getChannelData(0), br = this.brown.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, lastB = 0;
    for (let i = 0; i < nl; i++) { const x = Math.random() * 2 - 1; w[i] = x;
      b0 = 0.99765 * b0 + x * 0.099046; b1 = 0.963 * b1 + x * 0.2965164; b2 = 0.57 * b2 + x * 1.0526913; p[i] = (b0 + b1 + b2 + x * 0.1848) * 0.11;
      lastB = (lastB + 0.02 * x) / 1.02; br[i] = lastB * 3.5; }
    this.noise = this.white;
    this.ambient(); this.loadSamples();
  },
  // Pan the next sounds by a world position (left/right on screen).
  at(v) { if (!v || !this.ctx) { this.panV = 0; return this; } const p = v.clone().project(camera); this.panV = Math.max(-0.85, Math.min(0.85, p.x * 0.8)); return this; },
  out(node, wet = 0.3) {
    const c = this.ctx; let n = node;
    if (this.panV && c.createStereoPanner) { const pn = c.createStereoPanner(); pn.pan.value = this.panV; node.connect(pn); n = pn; }
    n.connect(this.master); if (wet) { const g = c.createGain(); g.gain.value = wet; n.connect(g); g.connect(this.verbIn); }
  },
  env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); },
  src(loop, kind) { const s = this.ctx.createBufferSource(); s.buffer = this[kind || 'white']; s.loop = !!loop; return s; },
  // One filtered noise layer: kind, filter type, f0 → f1 over fd seconds, envelope.
  layer(t, kind, ft, f0, f1, fd, a, peak, d, q = 0.7, wet = 0.3) {
    const c = this.ctx, n = this.src(false, kind), f = c.createBiquadFilter(), g = c.createGain();
    f.type = ft; f.Q.value = q; f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + fd);
    this.env(g, t, a, peak, d); n.connect(f); f.connect(g); this.out(g, wet); n.start(t, Math.random() * 3); n.stop(t + a + d + 0.05);
  },
  tone(t, type, f0, f1, fd, a, peak, d, wet = 0.2) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + fd);
    this.env(g, t, a, peak, d); o.connect(g); this.out(g, wet); o.start(t); o.stop(t + a + d + 0.05);
  },
  ambient() {
    const c = this.ctx;
    const wave = (kind, f, vol, rate, off) => { const s = this.src(true, kind), fl = c.createBiquadFilter(), g = c.createGain(); fl.type = 'lowpass'; fl.frequency.value = f; g.gain.value = vol;
      const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = rate; lg.gain.value = vol * 0.8; lfo.connect(lg); lg.connect(g.gain);
      s.connect(fl); fl.connect(g); g.connect(this.master); s.start(0, off); lfo.start(); };
    wave('brown', 420, 0.1, 0.09, 0); wave('pink', 900, 0.025, 0.13, 1.7); wave('brown', 160, 0.08, 0.05, 2.9);
  },
  // Recorded ambience: sea and seabirds, below-deck engine hum, wind in storms. Fades in once the files are loaded.
  loops: {}, loop(k, vol) { const c = this.ctx; if (!c) return; let L = this.loops[k]; const b = (this.buf[k] || [])[0];
    if (!L && b) { const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(this.master); s.start(0, Math.random() * b.duration); L = this.loops[k] = { s, g }; }
    if (L) L.g.gain.setTargetAtTime(vol, c.currentTime, 1.2); },
  scene(k) { this.sceneK = k; const storm = WX && WX.cur === 'storm', night = WX && WX.cur === 'night';
    this.loop('seaAmb', k === 'home' ? 0.22 : 0.13); this.loop('engine', k === 'battle' ? 0.05 : 0); this.loop('wind', storm ? 0.22 : 0); this.loop('gulls', k === 'home' && !storm && !night ? 0.1 : 0); },
  ok() { return this.ctx && this.on; },
  // Real recorded effects (sfx/manifest.js lists them). Each effect falls back to synthesis when no file is present.
  buf: {}, async loadSamples() {
    const man = window.SFX_FILES || {}; const c = this.ctx; if (!c) return;
    const jobs = []; for (const [k, files] of Object.entries(man)) for (const f of files) jobs.push([k, f]);
    const one = async ([k, f]) => { try { const ab = await fetch('sfx/' + f).then((r) => { if (!r.ok) throw 0; return r.arrayBuffer(); });
        const b = await new Promise((res, rej) => c.decodeAudioData(ab, res, rej)); (this.buf[k] = this.buf[k] || []).push(b); } catch (e) {} };
    await Promise.all([0, 1, 2, 3, 4, 5].map(async () => { while (jobs.length) await one(jobs.shift()); }));
    try { this.scene(this.sceneK || (mode === 'home' ? 'home' : 'battle')); } catch (e) {}
  },
  sample(k, o = {}) {
    const arr = this.buf[k]; if (!arr || !arr.length) return false; if (!this.ok()) return true;
    const c = this.ctx, b = arr[Math.floor(Math.random() * arr.length)], s = c.createBufferSource(), g = c.createGain();
    s.buffer = b; s.playbackRate.value = (o.rate || 1) * (0.93 + Math.random() * 0.14); g.gain.value = (o.gain || 1) * (0.85 + Math.random() * 0.2);
    if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; s.connect(f); f.connect(g); } else s.connect(g);
    this.out(g, o.wet == null ? 0.3 : o.wet); const t = c.currentTime + (o.delay || 0); s.start(t, 0); if (o.dur) { g.gain.setValueAtTime(g.gain.value, t + o.dur - 0.3); g.gain.linearRampToValueAtTime(0.0001, t + o.dur); s.stop(t + o.dur); }
    return true;
  },
  click() { if (!this.ok()) return; const t = this.ctx.currentTime; this.panV = 0; this.layer(t, 'white', 'bandpass', 3200, 3200, 0, 0.001, 0.25, 0.03, 2, 0); this.tone(t, 'sine', 1400, 900, 0.03, 0.001, 0.05, 0.04, 0); },
  // Naval gun: sharp crack, chest-thump body, sub boom, and echoes rolling off the water.
  cannon(big) { if (big && this.sample('gunBig', { gain: 1.1, wet: 0.5 })) return; if (this.sample('cannon', { gain: 1, wet: 0.45 })) return; if (!this.ok()) return; const t = this.ctx.currentTime;
    this.layer(t, 'white', 'highpass', 1800, 1800, 0, 0.001, 1.0, 0.05, 0.7, 0.2);
    this.layer(t, 'brown', 'lowpass', 1400, 120, 0.5, 0.002, 1.4, 0.9, 0.9, 0.5);
    this.tone(t, 'sine', 62, 34, 0.35, 0.003, 0.9, 0.5, 0.2);
    [0.42, 0.9, 1.5].forEach((d, i) => this.layer(t + d, 'brown', 'lowpass', 600, 200, 0.6, 0.03, 0.35 / (i + 1), 0.9, 0.7, 0.6)); },
  // Incoming shell: rushing air that rises and Doppler-drops as it passes.
  whistle(d) { if (this.sample('incoming', { gain: 0.7, delay: Math.max(0, d - 1.4), wet: 0.2 })) return; if (!this.ok()) return; const c = this.ctx, t = c.currentTime + d * 0.25, dd = d * 0.75;
    const n = this.src(false, 'pink'), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'bandpass'; f.Q.value = 4;
    f.frequency.setValueAtTime(700, t); f.frequency.exponentialRampToValueAtTime(2600, t + dd * 0.8); f.frequency.exponentialRampToValueAtTime(900, t + dd);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + dd * 0.85); g.gain.exponentialRampToValueAtTime(0.0001, t + dd);
    n.connect(f); f.connect(g); this.out(g, 0.2); n.start(t, Math.random() * 3); n.stop(t + dd + 0.05); },
  // Hit: blast front, rolling fireball, crackling fire and debris falling into the sea.
  boom(big = 1) { if (this.sample('explosion', { gain: big, wet: 0.5 })) { if (big >= 1) this.sample('debris', { gain: 0.5, delay: 0.6 }); return; } if (!this.ok()) return; const t = this.ctx.currentTime;
    this.layer(t, 'white', 'highpass', 1200, 1200, 0, 0.001, 0.9 * big, 0.08, 0.7, 0.3);
    this.layer(t, 'brown', 'lowpass', 4000, 90, 1.8, 0.004, 1.6 * big, 2.2, 0.8, 0.7);
    this.tone(t, 'sine', 48, 24, 1.0, 0.004, 1.0 * big, 1.3, 0.2);
    for (let i = 0; i < 18; i++) { const tt = t + 0.05 + Math.random() * 1.6; this.layer(tt, 'white', 'bandpass', 900 + Math.random() * 4000, 900 + Math.random() * 4000, 0, 0.001, 0.12 + Math.random() * 0.2, 0.02 + Math.random() * 0.05, 3, 0.3); }
    for (let i = 0; i < 4; i++) { const tt = t + 0.7 + Math.random() * 1.2; this.layer(tt, 'pink', 'bandpass', 1500, 600, 0.4, 0.01, 0.12, 0.35, 0.8, 0.3); } },
  // Shell into water: thud, roaring column, rain of spray and bubbles.
  splash() { if (this.sample('splash', { gain: 0.9, wet: 0.35 })) return; if (!this.ok()) return; const c = this.ctx, t = c.currentTime;
    this.layer(t, 'brown', 'lowpass', 900, 200, 0.15, 0.002, 1.0, 0.25, 0.8, 0.2);
    const n = this.src(false, 'pink'), f = c.createBiquadFilter(), g = c.createGain(), am = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
    f.type = 'bandpass'; f.Q.value = 0.6; f.frequency.setValueAtTime(1600, t); f.frequency.exponentialRampToValueAtTime(700, t + 1.2);
    lfo.type = 'sawtooth'; lfo.frequency.value = 23; lg.gain.value = 0.35; am.gain.value = 0.65; lfo.connect(lg); lg.connect(am.gain);
    this.env(g, t, 0.04, 0.9, 1.3); n.connect(f); f.connect(am); am.connect(g); this.out(g, 0.35); n.start(t, Math.random() * 3); n.stop(t + 1.5); lfo.start(t); lfo.stop(t + 1.5);
    this.layer(t + 0.45, 'white', 'bandpass', 5000, 3000, 1, 0.1, 0.22, 1.0, 0.5, 0.3);
    for (let i = 0; i < 8; i++) { const tt = t + 0.3 + Math.random() * 1.1, fr = 250 + Math.random() * 700; this.tone(tt, 'sine', fr, fr * 2.4, 0.05, 0.003, 0.04, 0.05, 0.1); } },
  // Armour deflection: heavy metallic ring.
  clang() { if (this.sample('clang', { gain: 0.9, wet: 0.4 })) return; if (!this.ok()) return; const t = this.ctx.currentTime;
    this.layer(t, 'white', 'highpass', 2500, 2500, 0, 0.001, 0.8, 0.05, 0.7, 0.2);
    [[311, 1.6], [737, 1.1], [1287, 0.8], [2003, 0.5]].forEach(([f, d], i) => this.tone(t, 'sine', f, f * 0.995, d, 0.002, 0.22 / (i + 1), d, 0.4)); },
  ping() { if (this.sample('sonar', { gain: 0.8, wet: 0.5 })) return; if (!this.ok()) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    const dl = c.createDelay(), fb = c.createGain(), lp = c.createBiquadFilter(); dl.delayTime.value = 0.38; fb.gain.value = 0.42; lp.type = 'lowpass'; lp.frequency.value = 1800;
    o.type = 'sine'; o.frequency.setValueAtTime(1180, t); o.frequency.exponentialRampToValueAtTime(1100, t + 1); this.env(g, t, 0.004, 0.28, 1.4);
    o.connect(g); g.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(this.master); this.out(g, 0.6); o.start(t); o.stop(t + 1.5); },
  jet(d) { if (this.sample('jet', { gain: 1, wet: 0.3, dur: Math.max(d, 2.2) })) return; if (!this.ok()) return; const c = this.ctx, t = c.currentTime;
    const n = this.src(false, 'brown'), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'bandpass'; f.Q.value = 0.9;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(1500, t + d * 0.45); f.frequency.exponentialRampToValueAtTime(260, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1.2, t + d * 0.45); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    n.connect(f); f.connect(g); this.out(g, 0.35); n.start(t, Math.random() * 3); n.stop(t + d + 0.1);
    this.layer(t, 'pink', 'highpass', 3000, 3000, 0, d * 0.45, 0.15, d * 0.55, 0.7, 0.2); },
  // Ship going down: hull groaning, bulkheads bursting, steam venting, air bubbling up.
  groan() { this.sample('horn', { gain: 0.6, wet: 0.6 }); if (this.sample('sinking', { gain: 1, wet: 0.5, delay: 0.3 })) return; if (!this.ok()) return; const c = this.ctx, t = c.currentTime;
    for (let k = 0; k < 3; k++) { const tt = t + k * 0.9 + Math.random() * 0.3, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), w = c.createOscillator(), wg = c.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(55 + Math.random() * 30, tt); o.frequency.linearRampToValueAtTime(38 + Math.random() * 20, tt + 1.4);
      w.frequency.value = 3 + Math.random() * 4; wg.gain.value = 6; w.connect(wg); wg.connect(o.frequency);
      f.type = 'bandpass'; f.Q.value = 6; f.frequency.value = 180 + Math.random() * 160; this.env(g, tt, 0.25, 0.5, 1.3);
      o.connect(f); f.connect(g); this.out(g, 0.6); o.start(tt); w.start(tt); o.stop(tt + 1.7); w.stop(tt + 1.7); }
    this.layer(t, 'brown', 'lowpass', 220, 120, 3, 0.4, 0.9, 3.2, 0.7, 0.4);
    this.layer(t + 0.6, 'white', 'highpass', 4000, 2500, 2, 0.2, 0.18, 2.0, 0.5, 0.3);
    [0.5, 1.6].forEach((d) => this.boom(0.45));
    for (let i = 0; i < 22; i++) { const tt = t + 1 + Math.random() * 3, fr = 120 + Math.random() * 400; this.tone(tt, 'sine', fr, fr * 2.6, 0.08, 0.004, 0.07, 0.09, 0.2); } },
  missile() { if (this.sample('missile', { gain: 0.9, wet: 0.35 })) return; this.jet(1.2); },
  splashSmall() { if (this.sample('splashSmall', { gain: 0.5, wet: 0.2 })) return; if (!this.ok()) return; const t = this.ctx.currentTime; this.layer(t, 'pink', 'bandpass', 1400, 600, 0.4, 0.01, 0.25, 0.45, 0.8, 0.2); },
  notes(seq, type = 'triangle', gap = 0.14, vol = 0.22) { if (!this.ok()) return; const c = this.ctx, t = c.currentTime;
    seq.forEach((fr, i) => { const tt = t + i * gap, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = fr;
      this.env(g, tt, 0.01, vol, i === seq.length - 1 ? 1.4 : 0.35); o.connect(g); this.out(g, 0.5); o.start(tt); o.stop(tt + 1.6); }); },
  win() { this.notes([392, 523, 659, 784, 1046]); setTimeout(() => this.notes([523, 659, 784], 'triangle', 0, 0.12), 750); },
  lose() { this.notes([392, 330, 262, 196], 'sawtooth', 0.22, 0.1); },
  turn() { this.notes([660, 990], 'sine', 0.09, 0.12); },
  radio() { if (this.sample('crackle', { gain: 0.7, wet: 0 })) return; if (!this.ok()) return; const c = this.ctx, t = c.currentTime;
    const n = this.src(), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.6;
    this.env(g, t, 0.01, 0.25, 0.32); n.connect(f); f.connect(g); this.out(g, 0); n.start(t, Math.random()); n.stop(t + 0.4);
    const o = c.createOscillator(), g2 = c.createGain(); o.type = 'square'; o.frequency.value = 1250; this.env(g2, t + 0.33, 0.005, 0.05, 0.08); o.connect(g2); this.out(g2, 0); o.start(t + 0.33); o.stop(t + 0.45); },
  zap() { if (!this.ok()) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(2400, t + 0.6); l.frequency.value = 38; lg.gain.value = 300; l.connect(lg); lg.connect(o.frequency);
    this.env(g, t, 0.01, 0.18, 0.8); o.connect(g); this.out(g, 0.4); o.start(t); l.start(t); o.stop(t + 0.9); l.stop(t + 0.9); },
  // Typed messages are read by the most natural male English voice on the device, framed by radio squelch.
  voiceIdx: null, async pickVoice() {
    const pref = ['en-gb-x-rjs', 'en-gb-x-gbd', 'en-us-x-iom', 'en-us-x-tpd', 'en-us-x-iol', 'en-au-x-aub', 'en-gb-x-gbb', 'en-in-x-ene', 'male', 'daniel', 'george', 'guy', 'ryan', 'david', 'mark'];
    const T = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TextToSpeech;
    let list = [];
    try { if (T) list = ((await T.getSupportedVoices()) || {}).voices || []; else if (window.speechSynthesis) list = speechSynthesis.getVoices(); } catch (e) {}
    const score = (v) => { const n = ((v.voiceURI || '') + ' ' + (v.name || '')).toLowerCase(), l = (v.lang || '').toLowerCase(); if (!l.startsWith('en')) return -1;
      const i = pref.findIndex((p) => n.includes(p)); return (i >= 0 ? 100 - i : 0) + (n.includes('network') ? 5 : 0) + (l === 'en-gb' || l === 'en_gb' ? 2 : 0); };
    let best = -1, bi = null; list.forEach((v, i) => { const s = score(v); if (s > best) { best = s; bi = i; } });
    this.voiceIdx = bi; this.voiceList = list; return bi;
  },
  async speak(text) {
    if (!this.on) return; if (this.voiceIdx === null) await this.pickVoice();
    this.sample('crackle', { gain: 0.6, wet: 0 }) || this.radio(); await wait(280);
    try { const T = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TextToSpeech;
      if (T) { await T.speak({ text, lang: 'en-GB', rate: 0.95, pitch: 0.82, volume: 1.0, category: 'playback', ...(this.voiceIdx != null ? { voice: this.voiceIdx } : {}) }); }
      else if (window.speechSynthesis) { await new Promise((r) => { const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; u.pitch = 0.8; const v = this.voiceList && this.voiceList[this.voiceIdx]; if (v) u.voice = v; u.onend = r; u.onerror = r; speechSynthesis.cancel(); speechSynthesis.speak(u); setTimeout(r, 12000); }); }
    } catch (e) {}
    if (this.ctx) { const e = this.ctx.currentTime; this.tone(e, 'sine', 1200, 1200, 0, 0.003, 0.1, 0.07, 0); this.tone(e + 0.1, 'sine', 900, 900, 0, 0.003, 0.1, 0.08, 0); }
  },
  setOn(v) { this.on = v; store.set('fr-sound', v ? 'on' : 'off'); if (this.master) this.master.gain.value = v ? 0.9 : 0; },
};
const MUSIC = {
  on: store.get('fr-music') !== 'off', level: 0, timer: null, step: 0, next: 0,
  start() { const c = SFX.ctx; if (!c || this.timer) return; this.g = c.createGain(); this.g.gain.value = this.on ? 0.2 : 0; this.g.connect(SFX.master);
    const vs = c.createGain(); vs.gain.value = 0.25; this.g.connect(vs); vs.connect(SFX.verbIn);
    this.next = c.currentTime + 0.15; this.timer = setInterval(() => this.tick(), 90); },
  setOn(v) { this.on = v; store.set('fr-music', v ? 'on' : 'off'); if (this.g) this.g.gain.setTargetAtTime(v ? 0.2 : 0, SFX.ctx.currentTime, 0.3); },
  setLevel(l) { this.level = l; },
  beat() { return 60 / [66, 84, 104][this.level] / 2; },
  tick() { const c = SFX.ctx; if (!c) return; while (this.next < c.currentTime + 0.35) { this.play(this.step, this.next); this.step++; this.next += this.beat(); } },
  hz: (m) => 440 * Math.pow(2, (m - 69) / 12),
  theme: store.get('fr-mtheme') || 'classic',
  setTheme(v) { this.theme = v; store.set('fr-mtheme', v); },
  play(step, t) {
    if (!this.on) return; if (this.theme !== 'classic') return this.alt(step, t); const c = SFX.ctx, L = this.level, b = this.beat();
    const CH = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; const ch = CH[Math.floor(step / 16) % 4];
    const tone = (m, t0, dur, type, vol, cut) => { const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); o.type = type; o.frequency.value = this.hz(m);
      f.type = 'lowpass'; f.frequency.value = cut; g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.6, dur * 0.3)); g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
      o.connect(f); f.connect(g); g.connect(this.g); o.start(t0); o.stop(t0 + dur + 0.05); };
    if (step % 16 === 0) ch.forEach((m) => { tone(m - 12, t, b * 16, 'sawtooth', 0.05, 700); tone(m, t, b * 16, 'triangle', 0.04, 1200); });
    if (L === 0 && step % 4 === 2) tone(ch[(step >> 2) % 3] + 12, t, b * 3, 'sine', 0.06, 3000);
    if (L >= 1 && [0, 6, 8, 14].includes(step % 16)) tone(ch[0] - 24, t, b * 1.6, 'sawtooth', 0.12, 400);
    const drum = (t0, f0, vol, len) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f0 * 0.45, t0 + len);
      g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len); o.connect(g); g.connect(this.g); o.start(t0); o.stop(t0 + len + 0.02); };
    if (L >= 1 && step % 8 === 0) drum(t, 75, 0.9, 0.5);
    if (L >= 2 && step % 4 === 2) drum(t, 120, 0.4, 0.2);
    if (L >= 2 && step % 2 === 1) { const n = SFX.src(), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'highpass'; f.frequency.value = 7000;
      g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05); n.connect(f); f.connect(g); g.connect(this.g); n.start(t, Math.random()); n.stop(t + 0.06); }
    if (L >= 2 && step % 16 === 12) tone(ch[2] + 12, t, b * 3, 'square', 0.03, 1800);
  },
  // Other music themes: military march, deep-sea drone, retro 8-bit.
  alt(step, t) { const c = SFX.ctx, L = this.level, b = this.beat(), th = this.theme;
    const tone = (m, t0, dur, type, vol, cut, att = 0.02) => { const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); o.type = type; o.frequency.value = this.hz(m);
      f.type = 'lowpass'; f.frequency.value = cut; g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + Math.min(dur * 0.5, att)); g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
      o.connect(f); f.connect(g); g.connect(this.g); o.start(t0); o.stop(t0 + dur + 0.05); };
    const hiss = (t0, vol, len, hp) => { const n = SFX.src(), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'highpass'; f.frequency.value = hp; g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len); n.connect(f); f.connect(g); g.connect(this.g); n.start(t0, Math.random()); n.stop(t0 + len + 0.02); };
    const kick = (t0, f0, vol, len) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f0 * 0.45, t0 + len); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len); o.connect(g); g.connect(this.g); o.start(t0); o.stop(t0 + len + 0.02); };
    const s16 = step % 16, bar = Math.floor(step / 16) % 4;
    if (th === 'march') { const CH = [[50, 54, 57], [55, 59, 62], [57, 61, 64], [50, 54, 57]], ch = CH[bar];
      const MEL = [0, -1, 2, -1, 1, -1, 2, 1, 0, -1, -1, -1, 2, -1, 1, -1];
      if (s16 % 4 === 0) tone(ch[0] - 24, t, b * 1.8, 'sawtooth', 0.09, 500);
      if (MEL[s16] >= 0 && L >= 0) tone(ch[MEL[s16]] + 12, t, b * (s16 === 8 ? 3.5 : 1.7), 'sawtooth', 0.045, 1600, 0.03);
      if (s16 === 0) ch.forEach((m) => tone(m, t, b * 15, 'triangle', 0.03, 1100, 0.2));
      if (s16 % 2 === 0 || (L >= 1 && s16 % 4 === 3)) hiss(t, s16 % 4 === 0 ? 0.12 : 0.06, 0.09, 1800);
      if (L >= 1 && s16 % 8 === 0) kick(t, 70, 0.8, 0.4);
      if (L >= 2 && s16 % 4 === 2) hiss(t, 0.14, 0.14, 1200); }
    else if (th === 'deep') { const R = [45, 41, 43, 40][bar];
      if (s16 === 0) { tone(R - 12, t, b * 17, 'sine', 0.09, 300, 1.2); tone(R + 7, t, b * 17, 'triangle', 0.025, 700, 2); }
      if (s16 % 8 === 4) tone(R + 24 + [0, 3, 7, 10][(step >> 3) % 4], t, b * 6, 'sine', 0.035, 2500, 0.4);
      if (s16 === 10 && (step >> 4) % 2) tone(R + 36, t, b * 4, 'sine', 0.02, 4000, 0.05);
      if (L >= 1 && s16 % 8 === 0) kick(t, 55, 0.6, 0.7);
      if (L >= 2 && s16 % 4 === 2) hiss(t, 0.04, 0.3, 3000); }
    else if (th === 'retro') { const CH = [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 56, 59]], ch = CH[bar];
      tone(ch[s16 % 3] + 12 + (s16 % 6 > 2 ? 12 : 0), t, b * 0.9, 'square', 0.035, 5000, 0.005);
      if (s16 % 2 === 0) tone(ch[0] - 12, t, b * 1.8, 'triangle', 0.08, 3000, 0.005);
      if (L >= 1 && s16 % 4 === 0) kick(t, 140, 0.5, 0.12);
      if (L >= 1 && s16 % 4 === 2) hiss(t, 0.07, 0.06, 4000);
      if (L >= 2 && s16 % 8 === 6) tone(ch[2] + 24, t, b * 2, 'square', 0.025, 6000, 0.005); }
  },
};
/* Retro 8-bit sound effect pack: swaps the realistic effects for arcade chirps when chosen in Settings. */
SFX.pack = store.get('fr-sfxpack') || 'real';
(() => { const R = {
    boom() { const t = SFX.ctx.currentTime; SFX.tone(t, 'square', 220, 40, 0.5, 0.005, 0.35, 0.5, 0.1); SFX.layer(t, 'white', 'lowpass', 3000, 300, 0.4, 0.005, 0.5, 0.45, 0.7, 0.1); },
    splash() { const t = SFX.ctx.currentTime; SFX.layer(t, 'white', 'bandpass', 4000, 1200, 0.25, 0.005, 0.25, 0.25, 1, 0.05); },
    cannon() { const t = SFX.ctx.currentTime; SFX.tone(t, 'square', 600, 120, 0.15, 0.003, 0.25, 0.15, 0.05); },
    missile() { const t = SFX.ctx.currentTime; SFX.tone(t, 'square', 200, 1400, 0.6, 0.01, 0.15, 0.6, 0.05); },
    jet() { const t = SFX.ctx.currentTime; SFX.tone(t, 'sawtooth', 900, 300, 1.2, 0.05, 0.12, 1.2, 0.05); },
    click() { const t = SFX.ctx.currentTime; SFX.tone(t, 'square', 1200, 1200, 0, 0.002, 0.08, 0.04, 0); },
    ok() { const t = SFX.ctx.currentTime; [0, 0.07].forEach((d, i) => SFX.tone(t + d, 'square', [880, 1320][i], [880, 1320][i], 0, 0.003, 0.12, 0.08, 0)); },
    ping() { const t = SFX.ctx.currentTime; SFX.tone(t, 'square', 1600, 1600, 0, 0.002, 0.12, 0.15, 0.1); },
    whistle() { const t = SFX.ctx.currentTime; SFX.tone(t, 'square', 1800, 500, 0.7, 0.01, 0.1, 0.7, 0.05); },
    zap() { const t = SFX.ctx.currentTime; SFX.tone(t, 'square', 1500, 100, 0.3, 0.003, 0.18, 0.3, 0.05); },
    clang() { const t = SFX.ctx.currentTime; SFX.tone(t, 'square', 700, 650, 0.1, 0.002, 0.2, 0.12, 0.1); },
    win() { const t = SFX.ctx.currentTime; [60, 64, 67, 72, 67, 72].forEach((m, i) => SFX.tone(t + i * 0.12, 'square', MUSIC.hz(m + 12), MUSIC.hz(m + 12), 0, 0.003, 0.15, i === 5 ? 0.5 : 0.1, 0.1)); },
    lose() { const t = SFX.ctx.currentTime; [67, 63, 60, 55].forEach((m, i) => SFX.tone(t + i * 0.2, 'square', MUSIC.hz(m), MUSIC.hz(m), 0, 0.003, 0.15, i === 3 ? 0.6 : 0.17, 0.1)); },
  };
  Object.keys(R).forEach((k) => { const orig = SFX[k]; if (typeof orig !== 'function') return; SFX[k] = function (...a) { if (SFX.pack === 'retro' && SFX.ctx && SFX.on) { try { return R[k](...a); } catch (e) {} } return orig.apply(SFX, a); }; });
})();
// Haptics: native engine on Android (crisp impacts), vibrate() fallback elsewhere. Switch in Settings.
const HAP = { on: store.get('fr-hap') !== 'off',
  P() { return window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.Haptics; },
  hit(style) { if (!this.on) return; const H = this.P(); try { if (H) { H.impact({ style }); return; } } catch (e) {} try { navigator.vibrate && navigator.vibrate(style === 'HEAVY' ? 60 : style === 'MEDIUM' ? 30 : 12); } catch (e) {} },
  pat(p) { if (!this.on) return; const H = this.P(); if (H && Array.isArray(p)) { let t = 0; p.forEach((d, i) => { if (i % 2 === 0) { setTimeout(() => { try { H.vibrate({ duration: d }); } catch (e) {} }, t); } t += d; }); return; }
    if (H && typeof p === 'number') { try { H.vibrate({ duration: p }); } catch (e) {} return; } try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} },
};
const buzz = (p) => HAP.pat(p);

/* ======================= SCENE ======================= */
const stage = $('#stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); renderer.localClippingEnabled = true;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
stage.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const HORIZON = new THREE.Color('#d9825a'), SKYTOP = new THREE.Color('#0a1735'), SKYMID = new THREE.Color('#3b3f78');
scene.fog = new THREE.Fog(0x6a4a5a, 38, 95);
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500);
const SUN = new THREE.Vector3(-0.55, 0.16, -0.82).normalize();
const clouds = [];

const hemi = new THREE.HemisphereLight(0x9bb8ff, 0x1a2030, 0.75); scene.add(hemi);
const QUALITY = { hi: (store.get('fr-gfx') || (Math.min(screen.width, screen.height) < 360 ? 'lo' : 'hi')) === 'hi' };
const sunLight = new THREE.DirectionalLight(0xffc89a, 1.35); sunLight.position.copy(SUN).multiplyScalar(40); scene.add(sunLight); scene.add(sunLight.target);
renderer.shadowMap.enabled = QUALITY.hi; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
sunLight.castShadow = true; sunLight.shadow.mapSize.set(2048, 2048); sunLight.shadow.bias = -0.0008;
Object.assign(sunLight.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 90 });
const shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.38, depthWrite: false }));
shadowCatcher.rotation.x = -Math.PI / 2; shadowCatcher.position.y = 0.09; shadowCatcher.receiveShadow = true; shadowCatcher.renderOrder = 1; scene.add(shadowCatcher);
let composer = null, bloom = null;
function setupComposer() {
  composer = null; if (!QUALITY.hi || !THREE.EffectComposer || !THREE.UnrealBloomPass) return;
  try { const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, encoding: THREE.sRGBEncoding });
    composer = new THREE.EffectComposer(renderer, rt); composer.addPass(new THREE.RenderPass(scene, camera));
    bloom = new THREE.UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.5, 0.5, 0.85); composer.addPass(bloom);
  } catch (e) { composer = null; }
}
const rim = new THREE.DirectionalLight(0x6a8cff, 0.45); rim.position.set(20, 15, 25); scene.add(rim);

// Sky dome
const sky = new THREE.Mesh(new THREE.SphereGeometry(220, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { uTop: { value: SKYTOP }, uMid: { value: SKYMID }, uHor: { value: HORIZON }, uSun: { value: SUN }, uSunK: { value: 1 }, uStar: { value: 0.8 } },
  vertexShader: 'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform vec3 uTop,uMid,uHor,uSun;uniform float uSunK,uStar;varying vec3 vP;
    float h(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}
    void main(){vec3 d=normalize(vP);float y=d.y;
      vec3 c=mix(uHor,uMid,smoothstep(0.,.22,y));c=mix(c,uTop,smoothstep(.18,.75,y));
      if(y<0.)c=mix(uHor*.55,vec3(.02,.05,.09),smoothstep(0.,-.25,y));
      float s=max(dot(d,uSun),0.);c+=(vec3(1.,.55,.25)*pow(s,10.)*.6+vec3(1.,.8,.55)*pow(s,300.)*3.)*uSunK;
      vec3 q=floor(d*180.);float st=step(.997,h(q))*smoothstep(.25,.7,y);c+=vec3(st)*uStar;
      gl_FragColor=vec4(c,1.);}`,
}));
scene.add(sky);
// Horizon: distant islands and drifting clouds
(function horizon() {
  const rockM = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 1, flatShading: true });
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3, r = 85 + Math.random() * 40;
    const m = new THREE.Mesh(new THREE.ConeGeometry(4 + Math.random() * 9, 3 + Math.random() * 9, 7), rockM); m.position.set(Math.cos(a) * r, 0, Math.sin(a) * r); m.scale.z = 0.6 + Math.random(); scene.add(m); }
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
  for (let i = 0; i < 18; i++) { const gr = x.createRadialGradient(64 + (Math.random() - 0.5) * 60, 70 + (Math.random() - 0.5) * 20, 0, 64, 70, 40 + Math.random() * 20); gr.addColorStop(0, 'rgba(255,255,255,.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); }
  const tex = new THREE.CanvasTexture(cv);
  for (let i = 0; i < 26; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: new THREE.Color().setHSL(0.05, 0.4, 0.55 + Math.random() * 0.2), transparent: true, opacity: 0.55, depthWrite: false, fog: false }));
    const a = Math.random() * Math.PI * 2, r = 60 + Math.random() * 90; s.position.set(Math.cos(a) * r, 18 + Math.random() * 26, Math.sin(a) * r); s.scale.set(40 + Math.random() * 40, 14 + Math.random() * 10, 1); s.userData.drift = 0.3 + Math.random() * 0.6; scene.add(s); clouds.push(s); }
})();

// Water with grid and zone tints
const zoneU = [0, 1, 2, 3].map(() => ({ value: new THREE.Vector4(0.3, 0.3, 0.3, 0) }));
const water = new THREE.Mesh((() => { const g = new THREE.PlaneGeometry(200, 200, 200, 200); g.rotateX(-Math.PI / 2); return g; })(), new THREE.ShaderMaterial({
  extensions: { derivatives: true },
  uniforms: { uTime: { value: 0 }, uB: { value: 8 }, uCam: { value: camera.position }, uSun: { value: SUN }, uSky: { value: SKYMID }, uHor: { value: HORIZON },
    uZ0: zoneU[0], uZ1: zoneU[1], uZ2: zoneU[2], uZ3: zoneU[3], uSplitX: { value: 1 }, uFog: { value: new THREE.Color(0x6a4a5a) }, uAmp: { value: 1 }, uSpec: { value: 1 } },
  vertexShader: `uniform float uTime,uB,uAmp;varying vec3 vW;varying vec3 vN;
    float h(vec2 p){float b=smoothstep(uB-1.,uB+12.,max(abs(p.x),abs(p.y)));float a=(.55+b*1.6)*uAmp;
      return a*(.06*sin(p.x*.9+uTime*1.3)+.05*sin(p.y*1.1-uTime*1.1)+.035*sin((p.x+p.y)*1.7+uTime*1.9)+.02*sin((p.x-p.y)*2.6-uTime*2.4));}
    void main(){vec4 w=modelMatrix*vec4(position,1.);float e=.06;float y=h(w.xz);
      vN=normalize(vec3(-(h(w.xz+vec2(e,0.))-y)/e,1.,-(h(w.xz+vec2(0.,e))-y)/e));w.y+=y;vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader: `uniform float uTime,uB,uSpec,uAmp;uniform vec3 uCam,uSun,uSky,uHor,uFog;uniform vec4 uZ0,uZ1,uZ2,uZ3;uniform float uSplitX;varying vec3 vW;varying vec3 vN;
    void main(){vec3 n=normalize(vN+vec3(.05*sin(vW.x*7.+uTime*3.)+.03*sin(vW.z*9.-uTime*2.1),0.,.05*sin(vW.z*8.+uTime*2.6)+.03*sin(vW.x*11.+uTime*3.3)));
      vec3 v=normalize(uCam-vW);float fr=pow(1.-max(dot(n,v),0.),4.);
      vec3 deep=vec3(.01,.07,.12),shal=vec3(.03,.22,.3);vec3 base=mix(deep,shal,clamp(.45+vW.y*3.,0.,1.));
      vec3 r=reflect(-v,n);vec3 refl=mix(uHor,uSky,clamp(r.y*3.,0.,1.));
      vec3 col=mix(base,refl,.12+.8*fr);
      float sp=pow(max(dot(r,uSun),0.),220.);col+=vec3(1.,.75,.5)*sp*3.*uSpec;
      float foam=smoothstep(.09*uAmp,.16*uAmp,vW.y);col=mix(col,vec3(.75,.85,.9),foam*.25);
      vec2 b=vW.xz;float inB=step(abs(b.x),uB)*step(abs(b.y),uB);
      if(inB>0.){vec4 zc=b.y<0.?(b.x<0.?uZ0:uZ1):(b.x<0.?uZ2:uZ3);
        col=mix(col,zc.rgb*.5,zc.a*.05);
        vec2 d=abs(fract(b+.5)-.5);vec2 fw=fwidth(b);
        float g=1.-min(smoothstep(0.,fw.x*1.2,d.x-.006),smoothstep(0.,fw.y*1.2,d.y-.006));
        col=mix(col,col*.62+zc.rgb*.03*zc.a,g*.55);
        vec2 db=min(abs(b)+vec2((1.-uSplitX)*99.,0.),abs(uB-abs(b)));float bd=1.-smoothstep(0.,fw.x*2.,min(db.x,db.y)-.02);
        col=mix(col,col*.45,bd*.5);}
      float dist=length(vW-uCam);col=mix(col,uFog,smoothstep(40.,110.,dist));
      gl_FragColor=vec4(col,1.);}`,
}));
scene.add(water);

/* ---------- Weather and time of day ---------- */
const WX_LIST = ['dusk', 'day', 'night', 'storm'];
const WXP = {
  dusk: { hor: '#d9825a', mid: '#3b3f78', top: '#0a1735', sun: [-0.55, 0.16, -0.82], fog: 0x6a4a5a, near: 38, far: 95, sc: 0xffc89a, si: 1.35, hi: 0.75, hs: 0x9bb8ff, rim: 0.45, sk: 1, star: 0.8, amp: 1, spec: 1, cl: [0.05, 0.4, 0.6], co: 0.55, exp: 1 },
  day: { hor: '#cfe3f2', mid: '#7fb2de', top: '#2f6fb8', sun: [-0.35, 0.62, -0.7], fog: 0xa9c8e0, near: 50, far: 130, sc: 0xfff2dc, si: 1.7, hi: 1.0, hs: 0xd6ecff, rim: 0.35, sk: 0.55, star: 0, amp: 0.9, spec: 0.12, cl: [0.58, 0.1, 0.95], co: 0.8, exp: 1 },
  night: { hor: '#141e36', mid: '#08102a', top: '#02040c', sun: [0.45, 0.42, -0.78], fog: 0x080f1e, near: 26, far: 80, sc: 0x9fb6ff, si: 0.42, hi: 0.27, hs: 0x6f8fd8, rim: 0.3, sk: 0.25, star: 1.3, amp: 0.85, spec: 0.5, cl: [0.62, 0.25, 0.25], co: 0.35, exp: 1 },
  storm: { hor: '#55606b', mid: '#333c47', top: '#161b23', sun: [-0.2, 0.7, -0.6], fog: 0x3f4852, near: 22, far: 70, sc: 0xcbd6e2, si: 0.7, hi: 0.62, hs: 0xa8b8c8, rim: 0.25, sk: 0, star: 0, amp: 1.9, spec: 0.0, cl: [0.6, 0.05, 0.3], co: 0.85, exp: 1 },
};
const WX = { cur: null, rain: null, nextBolt: 0,
  pref() { const v = store.get('fr-wx') || 'dusk'; return v === 'random' ? WX_LIST[Math.floor(Math.random() * 4)] : WX_LIST.includes(v) ? v : 'dusk'; },
  set(k) { k = WXP[k] ? k : 'dusk'; if (k === this.cur) return; this.cur = k; const P = WXP[k];
    HORIZON.set(P.hor); SKYMID.set(P.mid); SKYTOP.set(P.top); SUN.set(...P.sun).normalize();
    scene.fog.color.setHex(P.fog); scene.fog.near = P.near; scene.fog.far = P.far; water.material.uniforms.uFog.value.setHex(P.fog);
    water.material.uniforms.uAmp.value = P.amp; water.material.uniforms.uSpec.value = P.spec; sky.material.uniforms.uSunK.value = P.sk; sky.material.uniforms.uStar.value = P.star;
    sunLight.color.setHex(P.sc); sunLight.intensity = P.si; sunLight.position.copy(SUN).multiplyScalar(40); hemi.intensity = P.hi; hemi.color.setHex(P.hs); rim.intensity = P.rim; this.baseHemi = P.hi;
    clouds.forEach((c) => { c.material.color.setHSL(P.cl[0], P.cl[1], P.cl[2] + Math.random() * 0.1); c.material.opacity = P.co; });
    if (k === 'storm') this.makeRain(); if (this.rain) this.rain.visible = k === 'storm'; },
  makeRain() { if (this.rain) return; const N = QUALITY.hi ? 2600 : 1100, pos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) { const x = rand(-30, 30), y = rand(0, 26), z = rand(-30, 30); pos.set([x, y, z, x + 0.12, y - 0.9, z], i * 6); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xaab8c8, transparent: true, opacity: 0.35, depthWrite: false })); this.rain.frustumCulled = false; scene.add(this.rain); },
  tick(dt) { if (this.cur !== 'storm' || !this.rain) return; const a = this.rain.geometry.attributes.position, p = a.array;
    for (let i = 0; i < p.length; i += 6) { p[i + 1] -= dt * 30; p[i + 4] -= dt * 30; if (p[i + 4] < 0) { p[i + 1] += 26; p[i + 4] += 26; } } a.needsUpdate = true;
    this.rain.position.set(camS.tx, 0, camS.tz);
    if (T > this.nextBolt) { this.nextBolt = T + rand(7, 16); const k = rand(0.6, 1); hemi.intensity = this.baseHemi + 2.5 * k;
      setTimeout(() => { hemi.intensity = this.baseHemi + 1.2; }, 70); setTimeout(() => { hemi.intensity = this.baseHemi; }, 170);
      if (SFX.ok && SFX.ok()) setTimeout(() => { if (!SFX.sample('explosion', { gain: 0.45 * k, rate: 0.5, wet: 0.9, lp: 700 })) SFX.boom(0.4); }, rand(400, 1800)); }
    else if (hemi.intensity > this.baseHemi + 1.3 && T % 1 > 0.5) hemi.intensity = this.baseHemi; },
};

let B = 8;
const cell = (x, y) => new THREE.Vector3(x - B + 0.5, 0, y - B + 0.5);
function setBoard(q) { q = q || 8; FR.setSize(q); if (q === B) return; B = q; water.material.uniforms.uB.value = q; islandsFor = -1;
  shadowCatcher.scale.setScalar((2 * q + 8) / 40); Object.assign(sunLight.shadow.camera, { left: -q - 4, right: q + 4, top: q + 4, bottom: -q - 4 }); sunLight.shadow.camera.updateProjectionMatrix(); }
const zoneCenter = (z) => { const [ox, oy] = FR.origin(z); return cell(ox + 3.5, oy + 3.5); };

// Waves height on CPU (match shader roughly) for bobbing
function waveH(x, z, t) { const b = Math.min(1, Math.max(0, (Math.max(Math.abs(x), Math.abs(z)) - B + 1) / 13)); const a = 0.55 + b * 1.6;
  return a * (0.06 * Math.sin(x * 0.9 + t * 1.3) + 0.05 * Math.sin(z * 1.1 - t * 1.1) + 0.035 * Math.sin((x + z) * 1.7 + t * 1.9) + 0.02 * Math.sin((x - z) * 2.6 - t * 2.4)); }

/* ---------- Materials & ships ---------- */
const M = {
  hull: new THREE.MeshStandardMaterial({ color: 0x55606c, metalness: 0.55, roughness: 0.45 }),
  deck: new THREE.MeshStandardMaterial({ color: 0x8b8f84, metalness: 0.2, roughness: 0.8 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x2b3138, metalness: 0.6, roughness: 0.4 }),
  white: new THREE.MeshStandardMaterial({ color: 0xe8eef2, roughness: 0.5 }),
  wreck: new THREE.MeshStandardMaterial({ color: 0x1b1714, metalness: 0.3, roughness: 0.9 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x9fd8ff, emissive: 0x3aa0ff, emissiveIntensity: 0.6 }),
};
function hullGeo(L, W, H) {
  const s = new THREE.Shape(); const b = Math.min(0.55, L * 0.22);
  s.moveTo(-L / 2, -W / 2 * 0.85); s.lineTo(L / 2 - b, -W / 2); s.quadraticCurveTo(L / 2 - b * 0.2, -W * 0.25, L / 2, 0);
  s.quadraticCurveTo(L / 2 - b * 0.2, W * 0.25, L / 2 - b, W / 2); s.lineTo(-L / 2, W / 2 * 0.85); s.lineTo(-L / 2, -W / 2 * 0.85);
  const g = new THREE.ExtrudeGeometry(s, { depth: H, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 });
  g.rotateX(-Math.PI / 2); return g;
}
// Lofted warship hull: flared bow, sheer line, rounded bilge. UV u = stern→bow, v = keel→deck.
function loftHull(L, W, H, D) {
  const N = 28, prof = [[0, -D, 0.0], [0.55, -D * 0.85, 0.12], [0.9, -D * 0.35, 0.3], [1, 0, 0.5], [1.06, H, 1]];
  const pos = [], uv = [], idx = [];
  const half = (t) => (t > 0.72 ? Math.pow(Math.cos(((t - 0.72) / 0.28) * Math.PI / 2), 0.75) : t < 0.06 ? 0.86 + t * 2.3 : 1) * W / 2;
  const sheer = (t) => (t > 0.6 ? (t - 0.6) * 0.35 * H : 0);
  for (let i = 0; i <= N; i++) { const t = i / N, x = -L / 2 + t * L, w = half(t), s = sheer(t);
    for (let side = -1; side <= 1; side += 2) prof.forEach(([fw, y, v]) => { pos.push(x, y + (y > 0 ? s : 0), side * Math.max(0.002, w * fw)); uv.push(side > 0 ? t : 1 - t, v); }); }
  const P = prof.length, ring = P * 2;
  for (let i = 0; i < N; i++) for (let side = 0; side < 2; side++) for (let k = 0; k < P - 1; k++) {
    const a = i * ring + side * P + k, b = a + 1, c = a + ring, d = c + 1; if (side) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); }
  // keel seam and transom
  for (let i = 0; i < N; i++) { const a = i * ring, b = a + P, c = a + ring, d = b + ring; idx.push(a, c, b, b, c, d); }
  for (let k = 0; k < P - 1; k++) { const a = k, b = k + 1, c = P + k, d = P + k + 1; idx.push(a, c, b, b, c, d); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  return geo;
}
function deckGeo(L, W, H) { // flat deck following the hull outline at deck height
  const N = 28, s = new THREE.Shape(); const half = (t) => (t > 0.72 ? Math.pow(Math.cos(((t - 0.72) / 0.28) * Math.PI / 2), 0.75) : t < 0.06 ? 0.86 + t * 2.3 : 1) * W / 2 * 1.04;
  for (let i = 0; i <= N; i++) { const t = i / N; i ? s.lineTo(-L / 2 + t * L, half(t)) : s.moveTo(-L / 2, half(0)); }
  for (let i = N; i >= 0; i--) { const t = i / N; s.lineTo(-L / 2 + t * L, -half(t)); }
  const gg = new THREE.ShapeGeometry(s); gg.rotateX(-Math.PI / 2); const uv = gg.attributes.uv, p = gg.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + L / 2) / L, (p.getZ(i) + W / 2) / W);
  return gg;
}
const hullMats = {};
function hullMat(skin) { // painted hull: camo topsides, black boot-top, red anti-fouling, panel seams and rust weathering
  if (hullMats[skin]) return hullMats[skin]; const S = META.skinById(skin);
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 256; const x = cv.getContext('2d');
  x.save(); META.drawSkin(x, 1024, 256, S.id, false); x.restore();
  const wl = 256 * (1 - 0.5); // v=0.5 is the waterline
  x.fillStyle = '#7a1f1a'; x.fillRect(0, wl + 6, 1024, 256 - wl); x.fillStyle = '#141414'; x.fillRect(0, wl - 4, 1024, 12);
  x.strokeStyle = 'rgba(0,0,0,.22)'; x.lineWidth = 1; for (let i = 0; i < 1024; i += 37) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, wl - 4); x.stroke(); }
  for (let j = 18; j < wl - 4; j += 22) { x.beginPath(); x.moveTo(0, j); x.lineTo(1024, j); x.stroke(); }
  for (let i = 0; i < 60; i++) { const px = Math.random() * 1024, py = Math.random() * 30, len = 20 + Math.random() * 70; const gr = x.createLinearGradient(0, py, 0, py + len); gr.addColorStop(0, 'rgba(110,55,20,.45)'); gr.addColorStop(1, 'rgba(110,55,20,0)'); x.fillStyle = gr; x.fillRect(px, py, 1 + Math.random() * 3, len); }
  x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(0, 0, 1024, 3);
  const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map: t, metalness: S.metal ? 0.9 : 0.35, roughness: S.metal ? 0.3 : 0.62 });
  if (S.emis) { m.emissive = new THREE.Color(S.glow || 0xff6a1a); const e = document.createElement('canvas'); e.width = 1024; e.height = 256; META.drawSkin(e.getContext('2d'), 1024, 256, S.id, true); const ex = e.getContext('2d'); ex.fillStyle = '#000'; ex.fillRect(0, 128, 1024, 128); m.emissiveMap = new THREE.CanvasTexture(e); m.emissiveIntensity = 1.4; }
  return (hullMats[skin] = m);
}
const deckMats = {};
function deckMat(kind) {
  if (deckMats[kind]) return deckMats[kind]; const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const x = cv.getContext('2d');
  if (kind === 'teak') { for (let j = 0; j < 128; j += 6) { x.fillStyle = 'hsl(30,' + (28 + Math.random() * 10) + '%,' + (38 + Math.random() * 10) + '%)'; x.fillRect(0, j, 512, 6); x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(0, j, 512, 1); }
    for (let i = 0; i < 80; i++) { x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(Math.random() * 512, Math.floor(Math.random() * 21) * 6, 1, 6); } }
  else { x.fillStyle = '#4a5058'; x.fillRect(0, 0, 512, 128); for (let i = 0; i < 4000; i++) { x.fillStyle = 'rgba(' + (Math.random() < 0.5 ? '0,0,0' : '255,255,255') + ',.06)'; x.fillRect(Math.random() * 512, Math.random() * 128, 2, 2); }
    x.strokeStyle = 'rgba(255,255,255,.6)'; x.setLineDash([18, 12]); x.lineWidth = 2; x.beginPath(); x.moveTo(20, 64); x.lineTo(500, 64); x.stroke(); x.setLineDash([]); x.strokeStyle = 'rgba(255,220,0,.5)'; x.strokeRect(380, 40, 60, 48); }
  const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
  return (deckMats[kind] = new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, metalness: 0.1 }));
}
const railMat = new THREE.LineBasicMaterial({ color: 0xd8dee6, transparent: true, opacity: 0.7 });
function rails(L, W, y) { const pts = []; const half = (t) => (t > 0.72 ? Math.pow(Math.cos(((t - 0.72) / 0.28) * Math.PI / 2), 0.75) : 1) * W / 2 * 1.02;
  for (let s = -1; s <= 1; s += 2) for (let i = 0; i < 20; i++) { const t0 = i / 20, t1 = (i + 1) / 20; pts.push(-L / 2 + t0 * L, y, s * half(t0), -L / 2 + t1 * L, y, s * half(t1)); }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); return new THREE.LineSegments(gg, railMat); }
const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
const cyl = (r1, r2, h, m, s = 12) => new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, s), m);
const foamMat = (() => { const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const x = cv.getContext('2d');
  const gr = x.createRadialGradient(64, 32, 8, 64, 32, 60); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(230,245,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.save(); x.scale(1, 0.5); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); x.restore();
  for (let i = 0; i < 160; i++) { x.fillStyle = 'rgba(255,255,255,' + Math.random() * 0.35 + ')'; const a = Math.random() * 6.28, r = 40 + Math.random() * 20; x.fillRect(64 + Math.cos(a) * r, 32 + Math.sin(a) * r * 0.5, 2, 2); }
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, opacity: 0.7 }); })();
function turret(m) { const g = new THREE.Group(); const b = cyl(0.12, 0.14, 0.09, M.dark); g.add(b);
  const bar = box(0.28, 0.035, 0.035, M.dark); bar.position.set(0.15, 0.02, 0.04); g.add(bar); const b2 = bar.clone(); b2.position.z = -0.04; g.add(b2); return g; }
const skinCache = {};
function skinMat(id) {
  if (skinCache[id]) return skinCache[id]; const S = META.skinById(id);
  const mk = (em) => { const cv = document.createElement('canvas'); cv.width = cv.height = 256; META.drawSkin(cv.getContext('2d'), 256, 256, S.id, em); const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.55, 0.55); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t; };
  const m = new THREE.MeshStandardMaterial({ map: mk(false), metalness: S.metal ? 0.95 : 0.45, roughness: S.metal ? 0.25 : 0.55 });
  if (S.emis) { m.emissive = new THREE.Color(S.glow || 0xff6a1a); m.emissiveMap = mk(true); m.emissiveIntensity = 1.5; }
  return (skinCache[id] = m);
}
// Camo on 3D models: the models have no texture coordinates, so the paint pattern is projected from above and the sides
// in the ship's own space. The model's own light and dark parts still shade through, so details stay readable.
function camoMat(skin, om) { const base = skinMat(skin); const m = base.clone(); const c = om && om.color ? om.color : new THREE.Color(0.7, 0.7, 0.7);
  const lum = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b; m.color = new THREE.Color().setScalar(Math.min(1.15, Math.max(0.68, 0.6 + lum * 0.7)));
  if (om && om.transparent) { m.transparent = true; m.opacity = om.opacity; }
  m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;varying vec3 vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP=(modelMatrix*vec4(position,1.)).xyz-(modelMatrix*vec4(0.,0.,0.,1.)).xyz;vON=normalize(mat3(modelMatrix)*normal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;varying vec3 vON;').replace('#include <map_fragment>', 'vec3 an=abs(normalize(vON));vec2 cuv=an.y>.55?vOP.xz:(an.x>an.z?vOP.zy:vOP.xy);vec4 texelColor=texture2D(map,cuv*1.6);texelColor=mapTexelToLinear(texelColor);diffuseColor*=texelColor;')
      .replace('#include <emissivemap_fragment>', '#ifdef USE_EMISSIVEMAP\nvec4 emissiveColor=texture2D(emissiveMap,cuv*1.6);emissiveColor.rgb=emissiveMapTexelToLinear(emissiveColor).rgb;totalEmissiveRadiance*=emissiveColor.rgb;\n#endif'); };
  m.customProgramCacheKey = () => 'camo-' + skin; return m; }
/* ======================= DETAILED 3D SHIP MODELS (Poly Pizza, CC BY; see models/CREDITS.txt) ======================= */
const MODELS = { on: store.get('fr-models') !== 'classic', lib: {}, ready: false,
  FOR: { battle: 'simple_battleship', monitor: 'simple_battleship', arsenal: 'simple_battleship', command: 'simple_battleship',
    cruiser: 'lowpoly_battleship', missile: 'lowpoly_battleship', aa: 'lowpoly_battleship', destroyer: 'lowpoly_battleship', picket: 'lowpoly_battleship', ew: 'lowpoly_battleship', minelayer: 'lowpoly_battleship',
    patrol: 'military_boat', tender: 'military_boat', hydro: 'military_boat', sub: 'submarine_b' },
  PLANES: { prop: 'aeroplane', jet: 'jet_a', heli: 'helicopter' },
  // Planes: glTF models face +z, so turn them to fly along +x like the game's own planes; wingspan about 1.2.
  normP(o) { const piv = new THREE.Group(); o.rotation.y = Math.PI / 2; piv.add(o); piv.updateMatrixWorld(true); let b = new THREE.Box3().setFromObject(piv), sz = b.getSize(new THREE.Vector3());
    o.scale.multiplyScalar(1.25 / Math.max(sz.x, sz.z)); piv.updateMatrixWorld(true); b = new THREE.Box3().setFromObject(piv); const c = b.getCenter(new THREE.Vector3()); o.position.sub(c); return piv; },
  plane(style) { const n = this.PLANES[style]; if (!this.on || !n || !this.lib[n]) return null; const g = new THREE.Group(); g.add(this.lib[n].clone(true)); return g; },
  load() { if (!THREE.GLTFLoader) return; const L = new THREE.GLTFLoader(), names = [...new Set(Object.values(this.FOR))]; let left = names.length + 3;
    Object.values(this.PLANES).forEach((n) => L.load('models/' + n + '.glb', (g) => { this.lib[n] = this.normP(g.scene); if (--left === 0) this.done(); }, undefined, () => { if (--left === 0) this.done(); }));
    names.forEach((n) => L.load('models/' + n + '.glb', (g) => { this.lib[n] = this.norm(g.scene, n); if (--left === 0) this.done(); }, undefined, () => { if (--left === 0) this.done(); })); },
  // Turn every model to face +x, unit length, centred, keel at y=0.
  norm(o, n) { const piv = new THREE.Group(); piv.add(o); o.updateMatrixWorld(true); let b = new THREE.Box3().setFromObject(o), sz = b.getSize(new THREE.Vector3());
    if (sz.z > sz.x) { o.rotation.y = Math.PI / 2; } if (this.FLIP[n]) o.rotation.y += Math.PI; piv.updateMatrixWorld(true); b = new THREE.Box3().setFromObject(piv); sz = b.getSize(new THREE.Vector3());
    const s = 1 / sz.x; o.scale.multiplyScalar(s); piv.updateMatrixWorld(true); b = new THREE.Box3().setFromObject(piv); const c = b.getCenter(new THREE.Vector3()); o.position.x -= c.x; o.position.z -= c.z; o.position.y -= b.min.y;
    o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return piv; },
  FLIP: {},
  done() { this.ready = true; if (!this.on) return; try { shipMeshes.forEach((g) => shipGroup.remove(g)); shipMeshes.clear(); if (latest) syncShips(latest, false); if (typeof HV !== 'undefined' && HV.subj && !$('#hangar').classList.contains('hide')) renderHangar(); } catch (e) {} },
  ship(style, len, color, skin) { const src = this.lib[this.FOR[style]]; if (!this.on || !src) return null;
    const g = new THREE.Group(); g.userData.turrets = []; g.userData.model = true; const L = len * 0.94, sub = style === 'sub';
    const m = src.clone(true); const camo = !!skin;
    m.traverse((o) => { if (o.isMesh) { const om = Array.isArray(o.material) ? o.material[0] : o.material; o.material = camo ? camoMat(skin, om) : om.clone(); } });
    m.scale.setScalar(L); m.updateMatrixWorld(true); let b = new THREE.Box3().setFromObject(m), sz = b.getSize(new THREE.Vector3());
    const wMax = style === 'patrol' || style === 'tender' ? 0.62 : 0.7; if (sz.z > wMax) m.scale.z *= wMax / sz.z; const hMax = sub ? 0.34 : 0.95; if (sz.y > hMax) m.scale.y *= hMax / sz.y;
    m.position.y = sub ? -0.11 : -0.1; g.add(m); m.updateMatrixWorld(true); b = new THREE.Box3().setFromObject(m); sz = b.getSize(new THREE.Vector3());
    // Player-colour waterline so you can tell fleets apart, plus hidden gun mounts for the firing effects.
    const stripe = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.45, roughness: 0.5 });
    // (Side stripes removed: they floated beside the 3D hulls. The flag carries the player colour.)
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.012), stripe); const fy = Math.max(0.3, b.max.y * 0.6); flag.position.set(-L * 0.4 + 0.1, fy + 0.1, 0); g.add(flag); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, fy + 0.14, 5), new THREE.MeshStandardMaterial({ color: 0x2b2b2b })); pole.position.set(-L * 0.4, (fy + 0.14) / 2, 0); g.add(pole);
    if (!sub && style !== 'patrol' && style !== 'tender') { const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.16, 6), UPM.dark || new THREE.MeshStandardMaterial({ color: 0x222222 })); mast.position.set(-L * 0.04, b.max.y + 0.06, 0); g.add(mast); const rb = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.025, 0.24), new THREE.MeshStandardMaterial({ color: 0x2a2d30, metalness: 0.5, roughness: 0.5 })); rb.position.set(-L * 0.04, b.max.y + 0.15, 0); g.add(rb); g.userData.spin = [rb]; }
    g.userData.L = L; g.userData.deckY = Math.max(0.12, b.max.y * (sub ? 0.7 : 0.38)); [0.28, -0.22].forEach((x) => { const t = new THREE.Group(); t.position.set(x * L, b.max.y * 0.55, 0); g.add(t); g.userData.turrets.push(t); });
    return g; },
};
$$('#modelSel button').forEach((b) => { b.classList.toggle('on', b.dataset.n === (MODELS.on ? 'real' : 'classic')); b.addEventListener('click', () => { MODELS.on = b.dataset.n === 'real'; store.set('fr-models', b.dataset.n); $$('#modelSel button').forEach((q) => q.classList.toggle('on', q === b)); MODELS.ready = true; MODELS.done(); if (!MODELS.on) { shipMeshes.forEach((g) => shipGroup.remove(g)); shipMeshes.clear(); if (latest) syncShips(latest, false); } }); });
setTimeout(() => MODELS.load(), 300);
function buildShip(k, len, color, skin, style) {
  style = style || { carrier: 'carrier', battleship: 'battle', cruiser: 'cruiser', patrol: 'patrol' }[k] || 'cruiser';
  { const mg = MODELS.ship(style, len, color, skin); if (mg) return mg; }
  const HM = skinMat(skin || 'standard'); const DK = skin && skin !== 'standard' ? HM : M.deck;
  const flat = style === 'carrier' || style === 'stealth', sub = style === 'sub';
  const g = new THREE.Group(); g.userData.turrets = []; const L = len * 0.94, W = flat ? 0.62 : style === 'monitor' ? 0.6 : style === 'hydro' ? 0.4 : 0.5, H = sub ? 0.16 : 0.22;
  const stripe = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.5 });
  const hull = new THREE.Mesh(loftHull(L, W, sub ? 0.08 : H * 0.75, sub ? 0.2 : 0.16), hullMat(skin || 'standard')); hull.position.y = sub ? -0.06 : 0.0; g.add(hull);
  const band = new THREE.Mesh(new THREE.BoxGeometry(L * 0.18, 0.05, W * 0.5), stripe); band.position.set(-L * 0.3, sub ? 0.04 : H * 0.75 + 0.02, 0); g.add(band);
  const add = (m, x, y, z) => { m.position.set(x, y, z); g.add(m); return m; };
  const dome = (x, y, r) => add(new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), M.white), x, y, 0);
  if (flat) {
    add(box(L * 0.98, 0.05, W * 1.15, style === 'stealth' ? M.dark : deckMat('flight')), -0.03, 0.17, 0);
    if (style === 'stealth') { const t = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 4), M.dark); t.rotation.y = Math.PI / 4; add(t, 0.2, 0.38, W * 0.38); }
    else { add(box(0.5, 0.32, 0.16, HM), 0.2, 0.33, W * 0.42); add(box(0.3, 0.1, 0.17, M.glass), 0.2, 0.47, W * 0.42); add(cyl(0.02, 0.02, 0.4, M.dark), 0.25, 0.7, W * 0.42); }
    for (let i = 0; i < 3; i++) { const p = add(box(0.24, 0.05, 0.2, M.dark), -L * 0.35 + i * 0.4, 0.2, -0.1); const w = box(0.06, 0.02, 0.32, M.dark); w.position.copy(p.position); w.position.y += 0.03; g.add(w); }
    add(box(L * 0.85, 0.005, 0.02, M.white), 0, 0.178, -0.05);
  } else if (sub) { g.userData.sub = true;
    add(box(0.42, 0.26, 0.16, HM), -0.05, 0.12, 0); add(cyl(0.015, 0.015, 0.3, M.dark), -0.05, 0.38, 0); add(box(0.12, 0.02, 0.36, HM), -0.05, 0.2, 0);
  } else {
    add(new THREE.Mesh(deckGeo(L, W, H), style === 'battle' || style === 'monitor' || style === 'cruiser' ? deckMat('teak') : deckMat('steel')), 0, H * 0.75 + 0.005, 0); g.add(rails(L * 0.96, W, H * 0.75 + 0.06));
    if (len >= 3) { [-1, 1].forEach((sd) => { const lb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.6 })); lb.scale.set(2.4, 0.9, 0.9); lb.position.set(-L * 0.18, 0.3, sd * W * 0.36); g.add(lb); }); }
    if (style !== 'monitor') {
      add(box(L * 0.28, 0.22, W * 0.6, HM), -L * 0.08, 0.26, 0); add(box(L * 0.16, 0.13, W * 0.55, HM), -L * 0.03, 0.43, 0);
      add(box(L * 0.162, 0.04, W * 0.56, M.glass), -L * 0.03, 0.46, 0); add(cyl(0.025, 0.03, 0.45, M.dark), -L * 0.1, 0.7, 0);
      { const rb = add(box(0.03, 0.03, 0.3, M.dark), -L * 0.1, 0.8, 0); (g.userData.spin = g.userData.spin || []).push(rb); } add(cyl(0.08, 0.1, 0.22, M.dark), -L * 0.24, 0.4, 0);
    }
    const tur = (x, y, s2, rot) => { const t = turret(); t.position.set(x, y, 0); t.scale.setScalar(s2 || 1); if (rot) t.rotation.y = Math.PI; g.add(t); g.userData.turrets.push(t); return t; };
    if (style === 'monitor') { tur(L * 0.12, 0.22, 1.8); add(box(L * 0.2, 0.18, W * 0.5, HM), -L * 0.25, 0.24, 0); add(cyl(0.025, 0.03, 0.4, M.dark), -L * 0.25, 0.5, 0); }
    else if (style === 'aa') { for (let i = 0; i < 4; i++) tur(L * (0.38 - i * 0.12) * (i % 2 ? -1 : 1), 0.2, 0.55, i % 2); }
    else if (style === 'missile' || style === 'arsenal') { for (let i = 0; i < (style === 'arsenal' ? 8 : 4); i++) add(box(0.12, 0.06, 0.12, M.dark), L * 0.36 - (i % 4) * 0.16, 0.18, i < 4 ? -0.08 : 0.08); if (style === 'arsenal') tur(-L * 0.38, 0.2, 1, true); }
    else if (style === 'minelayer') { add(box(L * 0.3, 0.02, 0.04, M.dark), -L * 0.32, 0.17, 0.12); add(box(L * 0.3, 0.02, 0.04, M.dark), -L * 0.32, 0.17, -0.12); tur(L * 0.3, 0.2);
      const mineM = new THREE.MeshStandardMaterial({ color: 0x1c1f1a, metalness: 0.6, roughness: 0.5 }); [0.12, -0.12].forEach((z) => { for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), mineM); m.position.set(-L * 0.18 - i * L * 0.08, 0.24, z); g.add(m);
        for (let k = 0; k < 4; k++) { const sp = cyl(0.006, 0.006, 0.03, M.dark, 4); sp.position.set(m.position.x + Math.cos(k * 1.57) * 0.045, 0.22 + Math.sin(k * 1.57) * 0.045, z); sp.rotation.z = k * 1.57 + 1.57; g.add(sp); } } }); }
    else if (style === 'hospital') { const white = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.6 }), red = new THREE.MeshBasicMaterial({ color: 0xd0201a });
      hull.material = white; add(box(L * 0.45, 0.2, W * 0.7, white), 0, 0.27, 0); add(box(L * 0.25, 0.12, W * 0.6, white), -L * 0.05, 0.42, 0);
      const cross = (x, y, z, ry, rx, sc) => { const c = new THREE.Group(); const a = new THREE.Mesh(new THREE.PlaneGeometry(0.16 * sc, 0.05 * sc), red), b = new THREE.Mesh(new THREE.PlaneGeometry(0.05 * sc, 0.16 * sc), red); c.add(a); c.add(b); c.position.set(x, y, z); c.rotation.set(rx || 0, ry || 0, 0); g.add(c); };
      cross(0, 0.27, W * 0.36, 0, 0, 1.1); cross(0, 0.27, -W * 0.36, Math.PI, 0, 1.1); cross(-L * 0.05, 0.485, 0, 0, -Math.PI / 2, 1.4);
      const band = new THREE.Mesh(new THREE.BoxGeometry(L * 0.9, 0.03, W * 1.02), new THREE.MeshBasicMaterial({ color: 0x2a8a3a })); band.position.y = 0.1; g.add(band); }
    else if (style === 'tender') { add(cyl(0.02, 0.02, 0.5, M.dark), L * 0.2, 0.4, 0).rotation.z = -0.6; add(box(0.2, 0.12, 0.2, M.white), L * 0.32, 0.2, 0); }
    else if (style === 'hydro') { add(box(0.08, 0.02, W * 1.8, M.dark), L * 0.25, -0.12, 0); add(box(0.08, 0.02, W * 1.8, M.dark), -L * 0.25, -0.12, 0); tur(L * 0.3, 0.2, 0.7); }
    else {
      tur(L * 0.3, 0.2);
      if (len >= 3) tur(-L * 0.38, 0.2, 1, true);
      if (len >= 4 || style === 'battle') tur(L * 0.14, 0.26, 0.8);
    }
    if (style === 'command' || style === 'picket' || style === 'ew') dome(-L * 0.03, 0.62, style === 'picket' ? 0.14 : 0.1);
    if (style === 'ew' || style === 'command') { add(cyl(0.01, 0.01, 0.4, M.dark), L * 0.05, 0.7, 0.08); add(cyl(0.01, 0.01, 0.35, M.dark), L * 0.05, 0.68, -0.08); }
  }
  const navL = (c, x, z) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 4), new THREE.MeshBasicMaterial({ color: c })); m.position.set(x, 0.28, z); g.add(m); };
  navL(0xff2a2a, 0, -W * 0.48); navL(0x2aff6a, 0, W * 0.48); navL(0xffffff, -L * 0.45, 0);
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(L * 1.25, W * 2.4), foamMat); foam.rotation.x = -Math.PI / 2; foam.position.y = 0.06; g.add(foam); g.userData.foam = foam;
  g.userData.L = L; g.userData.W = W;
  g.traverse((o) => { if (o.isMesh) { o.userData.baseMat = o.material; if (o !== foam && !(o.material && o.material.isMeshBasicMaterial)) o.castShadow = true; } });
  return g;
}
const FLAMEG = new THREE.ConeGeometry(0.075, 0.26, 7, 1, true); FLAMEG.translate(0, 0.13, 0);
const FLAMEM = [0xd8580c, 0xe8901e, 0xb8300a].map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.8, blending: THREE.NormalBlending, depthWrite: false, side: THREE.DoubleSide }));
const OILM = new THREE.MeshBasicMaterial({ color: 0x08070a, transparent: true, opacity: 0.5, depthWrite: false });
const DMGM = { char: new THREE.MeshBasicMaterial({ color: 0x0b0a08, transparent: true, opacity: 0.85, depthWrite: false }), shard: new THREE.MeshStandardMaterial({ color: 0x23201c, roughness: 1, flatShading: true }), ember: new THREE.MeshBasicMaterial({ color: 0xff6a1a }) };
function applyDamage(g, G, s) {
  const n = s.cells.length, hits = []; s.cells.forEach(([x, y], j) => { const sh = G.shots[FR.key(x, y)]; if (sh && sh.r === 'h') hits.push(j); });
  const sig = hits.join(','); if (g.userData.dmgSig === sig) return; g.userData.dmgSig = sig;
  if (g.userData.dmgG) g.remove(g.userData.dmgG); const d = new THREE.Group(); g.userData.dmgG = d; g.add(d); g.userData.smokes = []; g.userData.dmg = hits.length / n;
  const dm = g.userData.dmg; g.userData.flames = [];
  // Soot: the whole hull darkens as damage builds (models and classic hulls alike).
  if (!g.userData.base0) { g.userData.base0 = new Map(); g.traverse((o) => { if (o.isMesh && o.material && o.material.color && !o.material.isMeshBasicMaterial && !o.material.emissiveIntensity) { o.material = o.material.clone(); g.userData.base0.set(o, o.material.color.clone()); } }); }
  g.userData.base0.forEach((c, o) => { o.material.color.copy(c).lerp(new THREE.Color(0x1a1614), dm * 0.45); });
  if (dm > 0) { const oil = new THREE.Mesh(new THREE.CircleGeometry(0.4 + n * 0.25 * dm, 18), OILM); oil.rotation.x = -Math.PI / 2; oil.scale.set(1.6, 1, 1); oil.position.set(0, 0.012, 0); d.add(oil); }
  hits.forEach((j) => { const lx = (n - 1) / 2 - j, top = g.userData.deckY != null ? g.userData.deckY : 0.2;
    const nf = 2 + Math.round(dm * 2); for (let k = 0; k < nf; k++) { const f = new THREE.Mesh(FLAMEG, FLAMEM[k % 3]); f.position.set(lx + rand(-0.14, 0.14), top + 0.02, rand(-0.12, 0.12)); f.userData.ph = Math.random() * 9; f.userData.sz = (0.5 + dm * 0.55) * rand(0.7, 1.15); d.add(f); g.userData.flames.push(f); }
    const ch = new THREE.Mesh(new THREE.CircleGeometry(0.26, 10), DMGM.char); ch.rotation.x = -Math.PI / 2; ch.position.set(lx, top + 0.01, 0); d.add(ch);
    for (let k = 0; k < 4; k++) { const sh = new THREE.Mesh(new THREE.TetrahedronGeometry(0.05 + Math.random() * 0.04, 0), DMGM.shard); sh.position.set(lx + rand(-0.15, 0.15), top + 0.03, rand(-0.15, 0.15)); sh.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3)); d.add(sh); }
    const em = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 4), DMGM.ember); em.position.set(lx, top + 0.04, 0); d.add(em);
    g.userData.smokes.push(V(lx, top + 0.08, 0)); });
}
function placeShip(g, s) {
  const n = s.cells.length; let cx = 0, cy = 0; s.cells.forEach(([x, y]) => { cx += x; cy += y; });
  const c = cell(cx / n, cy / n); g.position.set(c.x, 0, c.z);
  const [x0, y0] = s.cells[0], [x1, y1] = s.cells[n - 1];
  g.rotation.y = Math.atan2(-(y1 - y0), x1 - x0) + Math.PI; // bow points toward cells[0]
  g.userData.base = { x: c.x, z: c.z, ry: g.rotation.y };
}

/* ---------- Island for empty zones ---------- */
const islands = new THREE.Group(); scene.add(islands);
let lighthouseLights = [];
function buildIsland(z) {
  const g = new THREE.Group(); const c = zoneCenter(z); g.position.copy(c); g.scale.setScalar((B / 8) * 0.8);
  const sand = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.8, 0.4, 28), new THREE.MeshStandardMaterial({ color: 0x8a7350, roughness: 1 }));
  sand.position.y = 0.05; g.add(sand);
  const rockM = new THREE.MeshStandardMaterial({ color: 0x4b5a4e, roughness: 1, flatShading: true });
  [[0, 0, 2.2, 1.6], [1.4, 0.8, 1.2, 1.1], [-1.2, -0.9, 1.3, 0.9], [-0.6, 1.5, 0.9, 0.7]].forEach(([x, zz, r, h]) => {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), rockM); m.scale.y = h / r; m.position.set(x, 0.1, zz); m.rotation.y = x * 3; g.add(m); });
  const grass = new THREE.Mesh(new THREE.DodecahedronGeometry(1.6, 1), new THREE.MeshStandardMaterial({ color: 0x3f7a3a, roughness: 1, flatShading: true }));
  grass.scale.set(1, 0.35, 1); grass.position.set(0.2, 1.35, 0.1); g.add(grass);
  const lh = new THREE.Group(); lh.position.set(1.6, 0.6, -1.2);
  for (let i = 0; i < 4; i++) { const s = cyl(0.32 - i * 0.04, 0.36 - i * 0.04, 0.5, i % 2 ? M.white : new THREE.MeshStandardMaterial({ color: 0xc23b2e }), 16); s.position.y = 0.25 + i * 0.5; lh.add(s); }
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff1b0 })); lamp.position.y = 2.15; lh.add(lamp);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.3, 12), M.dark); cap.position.y = 2.45; lh.add(cap);
  const beam = new THREE.Mesh(new THREE.ConeGeometry(0.9, 7, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff1b0, transparent: true, opacity: 0.025, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  beam.rotation.z = Math.PI / 2; beam.position.set(3.5, 0, 0); const piv = new THREE.Group(); piv.position.y = 2.15; piv.add(beam); lh.add(piv);
  const pl = new THREE.PointLight(0xffe2a0, 1.2, 9); pl.position.y = 2.2; lh.add(pl);
  lighthouseLights.push(piv); g.add(lh);
  islands.add(g);
}

/* ---------- Particles ---------- */
class PS {
  constructor(max, additive) {
    this.max = max; this.i = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.life = new Float32Array(max).fill(1); this.maxl = new Float32Array(max).fill(1);
    this.type = new Uint8Array(max); this.s0 = new Float32Array(max); this.col = new Float32Array(max * 4); this.size = new Float32Array(max);
    const g = this.g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4)); g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 600 } },
      vertexShader: 'attribute vec4 aCol;attribute float aSize;varying vec4 vC;uniform float uScale;void main(){vC=aCol;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=aSize*uScale/-mv.z;gl_Position=projectionMatrix*mv;}',
      fragmentShader: 'varying vec4 vC;void main(){float d=length(gl_PointCoord-.5);float a=smoothstep(.5,.05,d);if(a<.01)discard;gl_FragColor=vec4(vC.rgb,vC.a*a);}' });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; scene.add(this.pts);
  }
  spawn(t, pos, vel, life, s0) {
    const i = this.i; this.i = (this.i + 1) % this.max;
    this.p.set([pos.x, pos.y, pos.z], i * 3); this.v.set([vel.x, vel.y, vel.z], i * 3);
    this.life[i] = 0; this.maxl[i] = life; this.type[i] = t; this.s0[i] = s0;
  }
  update(dt) {
    const p = this.p, v = this.v, c = this.col;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] >= this.maxl[i]) { if (this.size[i]) { this.size[i] = 0; c[i * 4 + 3] = 0; } continue; }
      this.life[i] += dt; const t = Math.min(1, this.life[i] / this.maxl[i]), ty = this.type[i], j = i * 3, k = i * 4;
      let gr = 0, drag = 1, r = 1, gg = 1, b = 1, a = 1, s = this.s0[i];
      if (ty === 0) { drag = 0.96; r = 1; gg = 0.85 - 0.6 * t; b = 0.4 - 0.38 * t; a = Math.pow(1 - t, 1.3); s *= 1 + t; v[j + 1] += dt * 0.8; }
      else if (ty === 1) { gr = -9; r = 1; gg = 0.8 - 0.4 * t; b = 0.3; a = 1 - t; }
      else if (ty === 2) { drag = 0.97; v[j] += dt * 0.25; r = gg = b = 0.13 + 0.1 * t; a = 0.5 * (1 - t) * Math.min(1, t * 8); s *= 1 + 2.6 * t; }
      else if (ty === 3) { gr = -7.5; r = 0.85; gg = 0.94; b = 1; a = 0.85 * (1 - t); s *= 1 + 0.6 * t; }
      else if (ty === 4) { drag = 0; r = 1; gg = 0.9; b = 0.7; a = Math.pow(1 - t, 2); s *= 1 + 2 * t; }
      else if (ty === 5) { drag = 0.9; r = 0.3; gg = 1; b = 0.6; a = 1 - t; }
      else if (ty === 6) { drag = 0.9; r = 1; gg = 0.6; b = 0.25; a = 1 - t; s *= 1 - t * 0.7; }
      v[j + 1] += gr * dt; if (drag !== 1) { v[j] *= drag; v[j + 1] *= drag; v[j + 2] *= drag; }
      p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt;
      if ((ty === 1 || ty === 3) && p[j + 1] < 0) { this.life[i] = this.maxl[i]; }
      c[k] = r; c[k + 1] = gg; c[k + 2] = b; c[k + 3] = a; this.size[i] = s;
    }
    this.g.attributes.position.needsUpdate = true; this.g.attributes.aCol.needsUpdate = true; this.g.attributes.aSize.needsUpdate = true;
  }
}
const FX = new PS(2600, true), SMOKE = new PS(1400, false);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const flashLights = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffa050, 0, 14, 2); scene.add(l); return l; });
let flashI = 0, shake = 0;
function flash(pos, power) { const l = flashLights[flashI++ % 3]; l.position.copy(pos).setY(1.2); l.intensity = power; l.userData.decay = power; }

/* ---------- Night battles: star shells that drift down on parachutes, and searchlights sweeping from your ships ---------- */
const NIGHT = { flares: [], beams: [], last: 0,
  on() { return WX.cur === 'night'; },
  mat: new THREE.MeshBasicMaterial({ color: 0xfff4d0 }),
  flare(pos) { if (!this.on() || !pos) return; const now = performance.now(); if (now - this.last < 700) return; this.last = now;
    let f = this.flares.find((q) => q.t >= q.dur); if (!f) { if (this.flares.length >= 3) f = this.flares.reduce((a, b) => (a.t > b.t ? a : b)); else {
      const g = new THREE.Group(); const core = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), this.mat); g.add(core);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffe8b0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); halo.scale.setScalar(2.4); g.add(halo);
      const chute = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd8d2c0, roughness: 1 })); chute.position.y = 0.55; g.add(chute);
      const L = new THREE.PointLight(0xffe7b8, 0, 13, 1.6); g.add(L); scene.add(g); f = { g, L, halo, t: 99, dur: 7 }; this.flares.push(f); } }
    f.t = 0; f.x0 = pos.x + rand(-0.6, 0.6); f.z0 = pos.z + rand(-0.6, 0.6); f.g.visible = true; SFX.at(pos).tone && SFX.ctx && SFX.at(pos).tone(SFX.ctx.currentTime, 'sine', 900, 300, 0.25, 0.005, 0.06, 0.25, 0.3); },
  tick(dt, T) { for (const f of this.flares) { if (f.t >= f.dur) { f.g.visible = false; f.L.intensity = 0; continue; } f.t += dt; const k = f.t / f.dur;
      f.g.position.set(f.x0 + Math.sin(T * 0.9 + f.x0) * 0.35, 4.6 - k * 3.6, f.z0 + Math.cos(T * 0.7) * 0.25); const fl = 0.85 + Math.random() * 0.3;
      f.L.intensity = (k < 0.06 ? k / 0.06 : k > 0.85 ? (1 - k) / 0.15 : 1) * 3.2 * fl; f.halo.material.opacity = Math.min(1, f.L.intensity / 3); }
    const on = this.on() && mode !== 'home'; this.syncBeams(on); if (on) this.beams.forEach((b, i) => { b.rotation.y = b.userData.base + Math.sin(T * 0.35 + i * 1.7) * 0.9; }); },
  // Searchlight cones on your own ships only, so they never give away hidden enemies.
  syncBeams(on) { const mine = on ? [...shipMeshes.entries()].filter(([k, g]) => k.startsWith(me + '-') && !g.userData.sunk).map(([, g]) => g) : [];
    const key = mine.map((g) => g.uuid).join(); if (key === this.bkey) return; this.bkey = key; this.beams.forEach((b) => b.parent && b.parent.remove(b)); this.beams = [];
    mine.slice(0, 3).forEach((g, i) => { const piv = new THREE.Group(); piv.position.set(0, 0.45, 0); piv.userData.base = i * 2.1;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.5, 5, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xcfe2ff, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      cone.rotation.z = Math.PI / 2 + 0.18; cone.position.set(2.5, -0.45, 0); piv.add(cone); if (i === 0) { const sl = new THREE.SpotLight(0xdbe8ff, 2.2, 12, 0.22, 0.6, 1.2); sl.position.set(0, 0, 0); sl.target.position.set(5, -1.4, 0); piv.add(sl); piv.add(sl.target); }
      g.add(piv); this.beams.push(piv); }); },
};
let _glowTex = null; function glowTex() { if (_glowTex) return _glowTex; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,230,170,0.6)'); gr.addColorStop(1, 'rgba(255,200,120,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); _glowTex = new THREE.CanvasTexture(c); return _glowTex; }
const fireballMat = new THREE.MeshBasicMaterial({ color: 0xffb050, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
const debrisMat = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.9 });
function fireball(pos, big) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 12), fireballMat.clone()); m.position.set(pos.x, 0.4, pos.z); scene.add(m);
  tween(0.55, (k) => { const s = 0.4 + k * 2.2 * big; m.scale.set(s, s * 0.8, s); m.material.opacity = (1 - k) * 0.9; m.material.color.setHSL(0.08 - k * 0.06, 1, 0.6 - k * 0.3); }, () => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); });
  for (let i = 0; i < 7 * big; i++) { const d = new THREE.Mesh(new THREE.BoxGeometry(rand(0.05, 0.14), rand(0.03, 0.08), rand(0.05, 0.16)), debrisMat); d.position.set(pos.x, 0.4, pos.z); d.castShadow = QUALITY.hi; scene.add(d);
    const v = V(rand(-3, 3), rand(3, 7), rand(-3, 3)), sp = V(rand(-9, 9), rand(-9, 9), rand(-9, 9)); let done = false;
    tween(2, (k, dt) => { if (done) return; v.y -= 9.8 * (dt || 0.016); d.position.addScaledVector(v, dt || 0.016); d.rotation.x += sp.x * (dt || 0.016); d.rotation.y += sp.y * (dt || 0.016);
      if (d.position.y < 0) { done = true; for (let j = 0; j < 6; j++) SMOKE.spawn(3, d.position.clone().setY(0.05), V(rand(-.5, .5), rand(1, 2.5), rand(-.5, .5)), 0.6, 0.1); d.visible = false; } }, () => scene.remove(d)); }
  ring(pos, 0xffd0a0, 3.2 * big, 0.6, 0.6, 0.18);
}
function explode(pos, big = 1) {
  fireball(pos, big);
  for (let i = 0; i < 26 * big; i++) FX.spawn(0, V(pos.x + rand(-.2, .2), rand(0.1, .4), pos.z + rand(-.2, .2)), V(rand(-1.6, 1.6), rand(1.2, 4), rand(-1.6, 1.6)), rand(0.5, 1.1), rand(0.35, 0.7));
  for (let i = 0; i < 30 * big; i++) FX.spawn(1, V(pos.x, 0.3, pos.z), V(rand(-4, 4), rand(3, 8), rand(-4, 4)), rand(0.6, 1.4), rand(0.05, 0.1));
  for (let i = 0; i < 14 * big; i++) SMOKE.spawn(2, V(pos.x + rand(-.3, .3), rand(.4, 1), pos.z + rand(-.3, .3)), V(rand(-.6, .6), rand(.6, 1.6), rand(-.6, .6)), rand(2, 3.5), rand(0.5, 0.9));
  FX.spawn(4, V(pos.x, 0.6, pos.z), V(0, 0, 0), 0.35, 2.6 * big);
  for (let i = 0; i < 10; i++) SMOKE.spawn(3, V(pos.x, 0.1, pos.z), V(rand(-1.5, 1.5), rand(2, 4), rand(-1.5, 1.5)), 1.2, 0.18);
  flash(pos, 6 * big); shake = Math.max(shake, 0.35 * big);
}
function splashFx(pos) {
  for (let i = 0; i < 70; i++) { const a = rand(0, Math.PI * 2), r = rand(0, 0.5), up = rand(3, 7) * (1 - r);
    SMOKE.spawn(3, V(pos.x + Math.cos(a) * r * 0.3, 0.05, pos.z + Math.sin(a) * r * 0.3), V(Math.cos(a) * rand(0.3, 1.4), up, Math.sin(a) * rand(0.3, 1.4)), rand(0.9, 1.6), rand(0.12, 0.28)); }
  for (let i = 0; i < 20; i++) { const a = rand(0, Math.PI * 2); SMOKE.spawn(3, V(pos.x, 0.05, pos.z), V(Math.cos(a) * 2.2, rand(0.6, 1.2), Math.sin(a) * 2.2), 0.8, 0.2); }
  ring(pos, 0xffffff, 1.6, 0.9, 0.5);
  shake = Math.max(shake, 0.06);
}

/* ---------- Transient meshes (rings, projectiles, planes) ---------- */
const anims = [];
function tween(dur, fn, done) { anims.push({ t: 0, dur, fn, done }); }
function ring(pos, color, maxR, dur, op = 0.8, y = 0.12) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  m.rotation.x = -Math.PI / 2; m.position.set(pos.x, y, pos.z); scene.add(m);
  tween(dur, (k) => { const s = 0.1 + maxR * k; m.scale.set(s, s, s); m.material.opacity = op * (1 - k); }, () => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); });
}
const shellGeo = new THREE.SphereGeometry(0.11, 10, 8);
const shellMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
function fly(from, to, dur, arc) {
  return new Promise((res) => {
    const m = new THREE.Mesh(shellGeo, shellMat); scene.add(m); const p = new THREE.Vector3();
    tween(dur, (k) => { p.lerpVectors(from, to, k); p.y = from.y + (to.y - from.y) * k + Math.sin(Math.PI * k) * arc; m.position.copy(p);
      FX.spawn(6, p.clone(), V(rand(-.2, .2), rand(-.2, .2), rand(-.2, .2)), 0.45, 0.32); if (Math.random() < 0.4) SMOKE.spawn(2, p.clone(), V(0, .2, 0), 1.2, 0.18); },
    () => { scene.remove(m); res(); });
  });
}
function launchPoint(G, by) {
  if (by !== me && G.status !== 'over') {  // never reveal a hidden fleet: enemy fire comes from offshore, beyond their sea
    const [ox, oy] = FR.origin(by), q = FR.Q, c = cell(ox + q / 2 - 0.5, oy + q / 2 - 0.5);
    const out = c.clone().setY(0); if (out.lengthSq() < 0.01) out.set(0, 0, -1); out.normalize();
    const side = V(-out.z, 0, out.x).multiplyScalar(rand(-q / 2, q / 2));
    return c.add(out.multiplyScalar(q * 0.75 + 1.5)).add(side).setY(0.45);
  }
  const P = G.players[by]; const alive = P.fleet.filter((s, i) => !G.sunk.some((q) => q.p === by && q.i === i));
  const s = (alive[0] || P.fleet[0]); const c = s.cells[0]; const v = cell(c[0], c[1]); v.y = 0.45; return v;
}
function bomberGroup(kind) { if (kind === 'classic') return jetGroup(true); const mp = MODELS.plane(kind); if (mp) { mp.scale.setScalar(kind === 'heli' ? 1.1 : 1.3); if (kind === 'heli') { mp.userData.heli = true; } return mp; } return jetGroup(true); }
const jetGroup = (classic) => { if (!classic) { const mp = MODELS.plane('jet'); if (mp) { mp.scale.setScalar(1.3); return mp; } } const g = new THREE.Group(); const body = cyl(0.06, 0.12, 1.1, M.dark, 8); body.rotation.z = Math.PI / 2; g.add(body);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 8), M.dark); nose.rotation.z = -Math.PI / 2; nose.position.x = 0.7; g.add(nose);
  const w = box(0.35, 0.02, 1.1, M.hull); g.add(w); const t = box(0.18, 0.02, 0.45, M.hull); t.position.x = -0.45; g.add(t);
  const f = box(0.18, 0.25, 0.02, M.hull); f.position.set(-0.47, 0.12, 0); g.add(f); return g; };
/* ---------- Visible upgrades: armour belts, stealth panels, damage crews, plane hardpoints ---------- */
const UPM = { armor: new THREE.MeshStandardMaterial({ color: 0x3a4048, metalness: 0.75, roughness: 0.4 }), ram: new THREE.MeshStandardMaterial({ color: 0x1c1f24, metalness: 0.1, roughness: 0.95, flatShading: true }),
  boat: new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.6 }), crew: new THREE.MeshStandardMaterial({ color: 0xe8edf2, roughness: 0.8 }), gold: new THREE.MeshStandardMaterial({ color: 0xd6a63a, metalness: 0.9, roughness: 0.3 }) };
function decorateShip(g, u) {
  const def = u.def | 0, st = u.stealth | 0, cr = u.crew | 0; if (!def && !st && !cr) return g;
  g.updateMatrixWorld(true); const hull = g.children.find((c) => c.isMesh && c.geometry && c.geometry.type === 'BufferGeometry') || g.children[0]; const bb = new THREE.Box3().setFromObject(hull), sz = bb.getSize(new THREE.Vector3()), L = sz.x, hz = sz.z / 2, top = bb.max.y + 0.04;
  for (let lv = 1; lv <= Math.min(def, 3); lv++) [-1, 1].forEach((sd) => { const pl = new THREE.Mesh(new THREE.BoxGeometry(L * (0.78 - lv * 0.08), 0.06, 0.025), UPM.armor);
    pl.position.set(0, bb.min.y * 0.3 + 0.02 + (lv - 1) * 0.055, sd * (hz * 0.9 + 0.012 * lv)); pl.castShadow = true; g.add(pl);
    for (let r = 0; r < 6; r++) { const rv = new THREE.Mesh(new THREE.SphereGeometry(0.012, 4, 3), UPM.armor); rv.position.set((r / 5 - 0.5) * L * 0.6, pl.position.y + 0.02, pl.position.z + sd * 0.014); g.add(rv); } });
  for (let k = 0; k < Math.min(st, 3) * 2; k++) { const w = new THREE.Mesh(new THREE.BoxGeometry(L * 0.12, 0.09, hz * 0.9), UPM.ram);
    w.position.set((k / Math.max(1, st * 2 - 1) - 0.5) * L * 0.45, top + 0.02, 0); w.scale.y = 0.6; w.rotation.z = (k % 2 ? 1 : -1) * 0.35; w.castShadow = true; g.add(w); }
  if (cr) { [-1, 1].forEach((sd) => [0.18, -0.12].forEach((x) => { const b = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), UPM.boat);
      b.scale.set(1.8, 0.7, 0.7); b.position.set(x * L, top, sd * (hz * 0.85)); g.add(b); }));
    for (let c = 0; c < 4 * cr; c++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.05, 6), UPM.crew); m.position.set(rand(-0.35, 0.35) * L, top + 0.02, rand(-0.5, 0.5) * hz); g.add(m); } }
  return g;
}
function decoratePlane(g, lvl, style) {
  if (lvl < 2 || style === 'stealth') { if (lvl >= 3) { const s = box(0.5, 0.065, 0.06, UPM.gold); s.position.set(0, 0.04, 0); g.add(s); } return g; }
  [-0.38, 0.38].forEach((z) => { const m = cyl(0.025, 0.025, 0.32, UPM.armor, 8); m.rotation.z = Math.PI / 2; m.position.set(0.12, -0.06, z); g.add(m);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.07, 8), UPM.gold); tip.rotation.z = -Math.PI / 2; tip.position.set(0.31, -0.06, z); g.add(tip); });
  if (lvl >= 3) { [-0.2, 0.2].forEach((z) => { const t = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), UPM.armor); t.scale.set(3, 1, 1); t.position.set(0.05, -0.07, z); g.add(t); });
    const s = box(0.6, 0.02, 0.05, UPM.gold); s.position.set(-0.05, 0.075, 0); g.add(s); }
  return g;
}

function planeMesh(style) {
  { const mp = MODELS.plane(style); if (mp) return mp; }
  const g = new THREE.Group(), dark = M.dark, body = new THREE.MeshStandardMaterial({ color: style === 'stealth' ? 0x1b1e24 : 0x6d7883, metalness: 0.5, roughness: 0.5 });
  if (style === 'stealth') { const sh = new THREE.Shape(); sh.moveTo(0.8, 0); sh.lineTo(-0.5, 1.1); sh.lineTo(-0.35, 0.4); sh.lineTo(-0.55, 0.2); sh.lineTo(-0.4, 0); sh.lineTo(-0.55, -0.2); sh.lineTo(-0.35, -0.4); sh.lineTo(-0.5, -1.1); sh.lineTo(0.8, 0);
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: false }), body); m.rotation.x = -Math.PI / 2; g.add(m); return g; }
  const big = style === 'big'; const L = big ? 1.5 : 1.0, span = big ? 2.0 : 1.2;
  const f = cyl(big ? 0.1 : 0.07, big ? 0.12 : 0.09, L, body, 10); f.rotation.z = Math.PI / 2; g.add(f);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(big ? 0.1 : 0.07, 0.25, 10), body); nose.rotation.z = -Math.PI / 2; nose.position.x = L / 2 + 0.12; g.add(nose);
  const w = box(big ? 0.3 : 0.25, 0.02, span, body); w.position.x = big ? 0.05 : 0.1; g.add(w);
  const t = box(0.15, 0.02, span * 0.4, body); t.position.x = -L / 2 + 0.05; g.add(t); const fin = box(0.15, 0.22, 0.02, body); fin.position.set(-L / 2 + 0.05, 0.11, 0); g.add(fin);
  if (style === 'prop') { const pr = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), new THREE.MeshBasicMaterial({ color: 0xcccccc, transparent: true, opacity: 0.35, side: THREE.DoubleSide })); pr.rotation.y = Math.PI / 2; pr.position.x = L / 2 + 0.25; g.add(pr); }
  if (big) [-0.55, -0.3, 0.3, 0.55].forEach((z) => { const e = cyl(0.05, 0.05, 0.22, dark, 8); e.rotation.z = Math.PI / 2; e.position.set(0.15, -0.06, z * span / 1.2); g.add(e); });
  return g;
}
function planeRun(prev, ev, A) {
  return new Promise((res) => {
    const j = planeMesh(A.style); j.scale.setScalar(A.style === 'big' ? 1.1 : 1); scene.add(j);
    const tgt = ev.x >= 0 ? cell(ev.x + (A.kind === 'dive' && ev.dir !== 'v' ? 0.5 : 0), ev.y + (A.kind === 'dive' && ev.dir === 'v' ? 0.5 : 0)) : V(0, 0, 0);
    const start = launchPoint(prev, ev.by).setY(0.6), dirV = tgt.clone().sub(start).setY(0).normalize(); if (!isFinite(dirV.x)) dirV.set(1, 0, 0);
    const from = start.clone(), to = tgt.clone().addScaledVector(dirV, 18).setY(A.kind === 'dive' ? 3 : 5);
    const dur = 2.6; let fired = false; if (!SFX.at(tgt).sample(A.style === 'prop' ? 'prop' : 'jet', { gain: 0.9, dur: 3.2 })) SFX.jet(dur);
    const p = new THREE.Vector3();
    tween(dur, (k) => {
      if (A.kind === 'dive') { const kk = Math.min(1, k / 0.45); p.lerpVectors(from, tgt, kk); p.y = k < 0.45 ? 0.6 + Math.sin(kk * Math.PI) * 4 + (1 - kk) * 0 : 0.8 + (k - 0.45) * 9; if (k >= 0.45) p.copy(tgt).addScaledVector(dirV, (k - 0.45) * 18).setY(0.8 + (k - 0.45) * 9); }
      else { p.lerpVectors(from, to, k); p.y = 0.6 + Math.sin(Math.min(1, k * 2.2) * Math.PI / 2) * (A.style === 'big' ? 5 : 4); }
      const look = p.clone().add(dirV); j.position.copy(p); j.lookAt(look); j.rotateY(-Math.PI / 2);
      FX.spawn(6, p.clone().addScaledVector(dirV, -0.5), V(0, 0, 0), 0.3, A.style === 'stealth' ? 0.1 : 0.22);
      if (!fired && k > (A.kind === 'dive' ? 0.42 : 0.38)) { fired = true; res(); }
    }, () => scene.remove(j));
  });
}
function airFly(ev) {
  return new Promise((res) => {
    const bm = (latest && latest.players[ev.by] && latest.players[ev.by].bomber) || 'jet'; const j = bomberGroup(bm); scene.add(j); const c = cell(ev.x, ev.y); const dirV = ev.dir === 'h' ? V(1, 0, 0) : V(0, 0, 1);
    const from = c.clone().addScaledVector(dirV, -16).setY(3.2), to = c.clone().addScaledVector(dirV, 16).setY(3.6);
    j.lookAt(to); j.rotateY(-Math.PI / 2); j.position.copy(from); SFX.jet(2.2); let fired = false;
    tween(2.2, (k) => { j.position.lerpVectors(from, to, k); j.rotation.x = Math.sin(k * 6) * 0.08;
      FX.spawn(6, j.position.clone().addScaledVector(dirV, -0.6), V(0, 0, 0), 0.3, 0.25);
      if (!fired && k > 0.42) { fired = true; res(); } }, () => { scene.remove(j); });
  });
}

/* ---------- Board markers ---------- */
const markers = new THREE.Group(); scene.add(markers);
const markerMap = new Map(); let burning = [];
const buoyMat = new THREE.MeshStandardMaterial({ color: 0xf3f6fa, roughness: 0.4 });
const pegMat = new THREE.MeshStandardMaterial({ color: 0xff3b2e, emissive: 0xff2a10, emissiveIntensity: 1.2 });
const scorchMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false });
function addMarker(x, y, r) {
  const k = FR.key(x, y); if (markerMap.has(k)) return; const c = cell(x, y); const g = new THREE.Group(); g.position.copy(c);
  if (r === 'm') { const b = cyl(0.09, 0.12, 0.22, buoyMat, 10); b.position.y = 0.08; g.add(b);
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 6, 20), buoyMat); t.rotation.x = Math.PI / 2; t.position.y = 0.02; g.add(t); }
  else { const s = new THREE.Mesh(new THREE.CircleGeometry(0.46, 20), scorchMat); s.rotation.x = -Math.PI / 2; s.position.y = 0.11; g.add(s);
    const p = cyl(0.06, 0.06, 0.4, pegMat, 8); p.position.y = 0.2; g.add(p); burning.push({ x: c.x, z: c.z, k }); }
  g.userData = { x: c.x, z: c.z, r }; markers.add(g); markerMap.set(k, g);
}
function clearMarkers() { markers.clear(); markerMap.clear(); burning = []; }

/* ---------- Reticle ---------- */
const reticleMat = new THREE.MeshBasicMaterial({ color: 0xff7a2f, transparent: true, opacity: 0.95, depthTest: false, side: THREE.DoubleSide });
function reticleMesh() { const g = new THREE.Group(); const r = new THREE.Mesh(new THREE.RingGeometry(0.33, 0.42, 32), reticleMat); r.rotation.x = -Math.PI / 2; g.add(r);
  for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.2), reticleMat); b.rotation.x = -Math.PI / 2; b.rotation.z = i * Math.PI / 2; b.position.set(Math.sin(i * Math.PI / 2) * 0.36, 0, Math.cos(i * Math.PI / 2) * 0.36); g.add(b); }
  g.renderOrder = 10; g.traverse((o) => { o.renderOrder = 10; }); g.visible = false; scene.add(g); return g; }
const reticles = [reticleMesh(), reticleMesh(), reticleMesh()];
const radarBox = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshBasicMaterial({ color: 0x45e08a, transparent: true, opacity: 0.18, depthTest: false }));
radarBox.rotation.x = -Math.PI / 2; radarBox.renderOrder = 9; radarBox.visible = false; scene.add(radarBox);

/* ---------- Text sprites (radar counts) ---------- */
function textSprite(txt, color) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const x = cv.getContext('2d');
  x.fillStyle = 'rgba(5,20,15,.8)'; x.strokeStyle = color; x.lineWidth = 6; x.beginPath(); x.roundRect ? x.roundRect(8, 8, 240, 112, 24) : x.rect(8, 8, 240, 112); x.fill(); x.stroke();
  x.fillStyle = color; x.font = 'bold 64px Rajdhani, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, 128, 68);
  const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.scale.set(1.4, 0.7, 1); s.renderOrder = 11; return s;
}
const radarMarks = new THREE.Group(); scene.add(radarMarks);

/* ======================= CAMERA CONTROL ======================= */
const camS = { theta: 0.0, phi: 0.95, r: 26, tx: 0, tz: 0 }, camGoal = { ...camS };
function fitRadius(span) { const a = camera.aspect; const vf = camera.fov * Math.PI / 180; const need = span / (2 * Math.tan(vf / 2)) / Math.min(1, a * 1.05); return need * 1.15 + 2; }
// Kill-cam: a short cinematic close-up when you sink a ship or lose one. Any touch ends it. Switch in Settings.
const KILLCAM = { on: store.get('fr-killcam') !== 'off', t: null, saved: null, touched: 0,
  show(ctr, len = 3) { if (!this.on || !ctr) return; if (!this.saved) this.saved = { ...camGoal }; const t0 = this.touched;
    this.goal = { tx: ctr.x, tz: ctr.z, r: 6.5 + len * 1.3, phi: 0.62, theta: camGoal.theta + 0.6 }; document.body.classList.add('cine');
    clearTimeout(this.t); this.t = setTimeout(() => this.end(t0), 3400); },
  end(t0) { this.goal = null; document.body.classList.remove('cine'); if (this.saved && (t0 == null || t0 === this.touched)) Object.assign(camGoal, this.saved); this.saved = null; },
};
renderer.domElement.addEventListener('pointerdown', () => { KILLCAM.touched++; if (KILLCAM.saved) { clearTimeout(KILLCAM.t); KILLCAM.saved = null; KILLCAM.goal = null; document.body.classList.remove('cine'); } });
function viewAll() { const port = camera.aspect < 0.8;
  if (LAYOUT === 'duo' && port) { Object.assign(camGoal, { tx: 0, tz: -B / 2, theta: me === 1 ? Math.PI / 2 : -Math.PI / 2, r: fitRadius(B + 1.2) * 1.08, phi: 0.6 }); return; }
  Object.assign(camGoal, { tx: 0, tz: 0, theta: 0, r: fitRadius(2 * B + 1) * (port ? 0.92 : 1), phi: port ? 0.62 : 0.9 }); }
function viewZone(z) { const c = zoneCenter(z); Object.assign(camGoal, { tx: c.x, tz: c.z, r: fitRadius(B + 1.5) }); }
// Drag-and-drop ship placement: press on one of your ships and slide it; it follows your finger square by square.
const DRAG = { on: false, idx: -1, grab: 0, last: null, moved: false,
  start(e) { const c = pickCell(e.clientX, e.clientY); if (!c) return; const [x, y] = c; const idx = placing.fleet.findIndex((sh) => sh.cells.some(([a, b]) => a === x && b === y)); if (idx < 0) return;
    this.on = true; this.idx = idx; this.moved = false; const sh = placing.fleet[idx]; this.grab = sh.cells.findIndex(([a, b]) => a === x && b === y); this.last = x + ',' + y;
    if (placing.sel !== idx) { placing.sel = idx; drawPlacement(); } buzz(12); },
  move(e) { const c = pickCell(e.clientX, e.clientY); if (!c) return; const k = c[0] + ',' + c[1]; if (k === this.last) return; this.last = k; const sh = placing.fleet[this.idx]; const n = sh.cells.length;
    const ax = sh.dir === 'h' ? c[0] - this.grab : c[0], ay = sh.dir === 'v' ? c[1] - this.grab : c[1]; const cells = fitCells(ax, ay, n, sh.dir); if (!cells || !FR.canPlace(placing.fleet, me, cells, this.idx, true)) return;
    placing.fleet = placing.fleet.map((q, i) => (i === this.idx ? { ...q, cells } : q)); this.moved = true; drawPlacement(); SFX.click(); },
  end() { const m = this.moved; if (m) { SFX.splash(); buzz(20); } this.on = false; this.idx = -1; return m; },
  cancel() { this.on = false; this.idx = -1; },
};
// Nudge a ship so it sits inside your own board instead of refusing it.
function fitCells(x, y, n, dir) { const [ox, oy] = FR.origin(me), Q = FR.Q; const mx = dir === 'h' ? Q - n : Q - 1, my = dir === 'v' ? Q - n : Q - 1;
  const cx = Math.min(ox + mx, Math.max(ox, x)), cy = Math.min(oy + my, Math.max(oy, y)); return FR.shipCells(cx, cy, n, dir); }
const ptrs = new Map(); let pinch0 = 0, r0 = 0, tap = null;
const cv = renderer.domElement;
cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 1) tap = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
  if (ptrs.size === 1 && placing && !placing.locked) { try { DRAG.start(e); } catch (er) {} } else DRAG.cancel();
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); r0 = camGoal.r; tap = null; } });
cv.addEventListener('pointermove', (e) => { const p = ptrs.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (ptrs.size === 1 && DRAG.on) { DRAG.move(e); if (tap) tap.moved += Math.abs(dx) + Math.abs(dy); return; }
  if (ptrs.size === 1) { camGoal.theta -= dx * 0.0065; camGoal.phi = Math.min(1.38, Math.max(0.03, camGoal.phi - dy * 0.005)); if (tap) tap.moved += Math.abs(dx) + Math.abs(dy); }
  else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0) camGoal.r = Math.min(48, Math.max(7, r0 * pinch0 / d)); } });
const up = (e) => { if (DRAG.on) { const moved = DRAG.end(); ptrs.delete(e.pointerId); if (moved) { tap = null; return; } }
  ptrs.delete(e.pointerId); if (tap && ptrs.size === 0 && tap.moved < 10 && performance.now() - tap.t < 500) onTap(e.clientX, e.clientY); if (ptrs.size === 0) tap = null; };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', (e) => { ptrs.delete(e.pointerId); tap = null; });
cv.addEventListener('wheel', (e) => { e.preventDefault(); camGoal.r = Math.min(48, Math.max(7, camGoal.r * (1 + Math.sign(e.deltaY) * 0.1))); }, { passive: false });
const ray = new THREE.Raycaster(), plane = new THREE.Plane(V(0, 1, 0), 0), hitP = new THREE.Vector3();
function pickCell(cx, cy) { const r = cv.getBoundingClientRect(); const m = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(m, camera); if (!ray.ray.intersectPlane(plane, hitP)) return null; const x = Math.floor(hitP.x + B), y = Math.floor(hitP.z + B); return FR.inBoard(x, y) ? [x, y] : null; }

/* ======================= RENDER LOOP ======================= */
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY.hi ? 2 : 1.25)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
  const sc = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360)); FX.mat.uniforms.uScale.value = sc; SMOKE.mat.uniforms.uScale.value = sc; }
addEventListener('resize', () => { resize(); if (mode !== 'home') (UI.view === 'mine' ? viewZone(me) : viewAll()); }); resize();
let timeScale = 1, cine = false;
const clock = new THREE.Clock(); let T = 0, emitAcc = 0;
let frameErrs = 0;
function frame() {
  requestAnimationFrame(frame);
  try { frameBody(); } catch (e) { if (frameErrs++ < 3) { console.error('frame', e); if (typeof CRASH !== 'undefined') CRASH.send('frame: ' + e.message, e.stack); } }
}
function frameBody() {
  const rdt = Math.min(0.05, clock.getDelta()); const dt = rdt * timeScale; T += dt;
  if (KILLCAM.goal) Object.assign(camGoal, KILLCAM.goal);
  for (const k of ['theta', 'phi', 'r', 'tx', 'tz']) camS[k] += (camGoal[k] - camS[k]) * Math.min(1, rdt * (cine ? 2.2 : 4));
  if (mode === 'home') camGoal.theta += rdt * 0.06;
  if (cine) camGoal.theta += rdt * 0.25;
  intelGroup.children.forEach((m) => { m.rotation.y = T * 2; m.position.y = 0.9 + Math.sin(T * 3) * 0.12; });
  const sp = Math.sin(camS.phi), tgt = V(camS.tx, 0, camS.tz);
  camera.position.set(tgt.x + camS.r * sp * Math.sin(camS.theta), camS.r * Math.cos(camS.phi), tgt.z + camS.r * sp * Math.cos(camS.theta));
  if (shake > 0.001) { camera.position.x += rand(-shake, shake); camera.position.y += rand(-shake, shake) * 0.5; shake *= Math.pow(0.02, dt); }
  camera.lookAt(tgt);
  water.material.uniforms.uTime.value = T;
  for (let i = anims.length - 1; i >= 0; i--) { const a = anims[i]; a.t += dt; const k = Math.min(1, a.t / a.dur); a.fn(k, dt); if (k >= 1) { anims.splice(i, 1); a.done && a.done(); } }
  shipGroup.children.forEach((g) => { const b = g.userData.base; if (!b) return; const h = waveH(b.x, b.z, T);
    if (g.userData.sunk) { const u = g.userData; u.sinkK = Math.min(1, (u.sinkK || 0) + dt * (u.split ? 0.14 : 0.22)); const k = u.sinkK, e = k * k;
      if (u.split && !u.halves && k < 0.9) splitShip(g);
      if (u.halves) { const [A, B, pA, pB] = u.halves, rise = Math.min(1, k * 2.2), L2 = (u.L || 3) / 2;
        g.position.y = h - 0.1 * rise - 1.7 * Math.max(0, k - 0.35) * Math.max(0, k - 0.35) * 2.4; g.rotation.x = 0.12 * rise; g.rotation.z = 0;
        A.rotation.z = 0.55 * rise; B.rotation.z = -0.62 * rise; A.position.set(0.12 * rise, -0.05 * rise, 0); B.position.set(-0.12 * rise, -0.05 * rise, 0);
        g.updateMatrixWorld(true); pA.copy(u.lpA).applyMatrix4(A.matrixWorld); pB.copy(u.lpB).applyMatrix4(B.matrixWorld);
        if (Math.random() < 0.4 && k < 0.85) { const p = g.localToWorld(V(rand(-0.12, 0.12), 0.1, rand(-0.15, 0.15))); SMOKE.spawn(2, p, V(rand(-.15, .15), rand(.8, 1.3), rand(-.15, .15)), 3.2, rand(.6, .9)); if (Math.random() < 0.4) FX.spawn(0, p.clone(), V(rand(-.3, .3), rand(.8, 1.4), rand(-.3, .3)), rand(.4, .7), 0.4); }
        if (Math.random() < 0.15 && k < 0.8) SMOKE.spawn(3, g.localToWorld(V(rand(-L2, L2), 0, rand(-0.3, 0.3))).setY(0.05), V(rand(-.3, .3), rand(.4, .9), rand(-.3, .3)), 0.8, 0.15);
        if (u.foam) u.foam.visible = k < 0.6; }
      else { g.position.y = h - 0.05 - 1.4 * e; g.rotation.x = (u.roll || 0.4) * Math.min(1, k * 1.6); g.rotation.z = 0.32 * e; } if (u.foam) u.foam.visible = k < 0.6;
      if (k > 0.35 && !u.scorched) { u.scorched = true; g.traverse((o) => { if (o.isMesh && o !== u.foam && o.material && o.material.color && !o.material.isMeshBasicMaterial) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.55); } }); }
      if (k < 1 && Math.random() < 0.5) { const p = g.localToWorld(V(rand(-0.5, 0.5) * (u.L || 1), 0.3, 0)); if (p.y > -0.1) { FX.spawn(0, p, V(rand(-.2, .2), rand(.8, 1.5), rand(-.2, .2)), rand(.5, .9), rand(.4, .7)); SMOKE.spawn(2, p.clone(), V(rand(-.2, .2), rand(.7, 1.3), rand(-.2, .2)), 3, rand(.5, .8)); } else SMOKE.spawn(3, p.setY(0.05), V(rand(-.3, .3), rand(.5, 1.2), rand(-.3, .3)), 0.7, 0.12); } }
    else { const dm = g.userData.dmg || 0; const dive = g.userData.sub && !dm ? -0.16 * Math.max(0, Math.min(1, (Math.sin(T * 0.3 + b.x * 1.7) - 0.1) * 2.5)) : 0; g.position.y = h + 0.02 - dm * 0.12 + dive; g.rotation.z = Math.sin(T * 1.3 + b.x) * 0.04 + dm * 0.08; g.rotation.x = Math.sin(T * 1.1 + b.z) * 0.03 + dm * 0.17;
      const sp = g.userData.spin; if (sp && !g.userData.sunk) for (let i = 0; i < sp.length; i++) sp[i].rotation.y += dt * 2.2;
      const fl = g.userData.flames; if (fl) for (const f of fl) { const q = f.userData.ph + T * 13; const sz = f.userData.sz; f.scale.set(sz * (0.8 + 0.25 * Math.sin(q * 1.7)), sz * (0.75 + 0.45 * Math.abs(Math.sin(q))), sz * (0.8 + 0.25 * Math.cos(q * 1.3))); f.rotation.y = q * 0.3; }
      { const sk = g.userData.smokes; if (dm > 0.3 && Math.random() < dm * 0.04 && sk && sk.length) { const p = g.localToWorld(sk[Math.floor(Math.random() * sk.length)].clone()); FX.spawn(0, p, V(rand(-.6, .6), rand(.8, 1.6), rand(-.6, .6)), rand(.08, .14), 0.5); } }
      const sm = g.userData.smokes; if (sm && sm.length && Math.random() < 0.18 * sm.length * (1 + dm)) { const p = g.localToWorld(sm[Math.floor(Math.random() * sm.length)].clone()); SMOKE.spawn(2, p, V(rand(-.1, .1), rand(.5, .9), rand(-.1, .1)), 2.2 + dm * 1.5, 0.28 + dm * 0.25); if (Math.random() < 0.3) FX.spawn(0, p.clone(), V(rand(-.1, .1), rand(.3, .6), rand(-.1, .1)), rand(.2, .35), 0.3); } if (g.userData.foam) g.userData.foam.material.opacity = 0.5 + Math.sin(T * 2 + b.x) * 0.15; } });
  markers.children.forEach((g) => { const u = g.userData; g.position.y = waveH(u.x, u.z, T) * (u.r === 'm' ? 1 : 0.4); });
  try { NIGHT.tick(dt, T); } catch (e) {}
  contactG.children.forEach((g, i) => { const k = (T * 0.8 + i * 0.3) % 1; g.children[0].scale.setScalar(0.6 + k * 1.2); g.children[1].scale.setScalar(0.5 + ((k + 0.5) % 1) * 1.4); g.children[2].position.y = 0.35 + Math.sin(T * 3 + i) * 0.06; }); CONTM.opacity = 0.55 + Math.sin(T * 4) * 0.25;
  emitAcc += dt; if (emitAcc > 0.06) { emitAcc = 0; burning.forEach((b) => { const sunk = b.sunk;
    if (!sunk) { FX.spawn(0, V(b.x + rand(-.18, .18), 0.25, b.z + rand(-.18, .18)), V(rand(-.25, .25), rand(.7, 1.4), rand(-.25, .25)), rand(.5, .9), rand(.4, .7)); FX.spawn(0, V(b.x, 0.2, b.z), V(0, rand(.3, .6), 0), .4, .8); }
    if (Math.random() < (sunk ? 0.25 : 0.5)) SMOKE.spawn(2, V(b.x, 0.6, b.z), V(rand(-.15, .15), rand(.5, 1), rand(-.15, .15)), rand(2.5, 4), rand(.35, .6)); }); }
  FX.update(dt); SMOKE.update(dt);
  flashLights.forEach((l) => { if (l.intensity > 0) l.intensity = Math.max(0, l.intensity - dt * (l.userData.decay || 5) * 2.2); });
  lighthouseLights.forEach((p) => { p.rotation.y = T * 0.8; });
  const pulse = 1 + Math.sin(T * 6) * 0.08; reticles.forEach((r) => { if (r.visible) { r.scale.setScalar(pulse); r.rotation.y = T * 0.8; } });
  clouds.forEach((s) => { s.position.x += s.userData.drift * rdt; if (s.position.x > 160) s.position.x = -160; });
  updateCrew(dt); WX.tick(rdt); buoys.children.forEach((g) => { const b = g.userData.base; if (b) { g.position.y = waveH(b.x, b.z, T) - 0.02; g.rotation.z = Math.sin(T * 1.7 + b.x) * 0.12; } }); crateG.children.forEach((g, i) => { const b = g.userData.base; g.position.y = waveH(b.x, b.z, T) + 0.06; g.rotation.y = T * 0.4 + i; g.rotation.x = Math.sin(T * 1.3 + i) * 0.15; if (g.userData.beacon) g.userData.beacon.visible = Math.sin(T * 6) > 0; }); terrain.children.forEach((g, i) => { if (g.userData.surf) { const k = 1 + 0.12 * Math.sin(T * 1.8 + i); g.userData.surf.scale.set(k, k, 1); } });
  flags.children.forEach((g, i) => { const f = g.userData.flag; if (f) { f.rotation.y = Math.sin(T * 2.2 + i) * 0.35; f.position.z = Math.sin(T * 2.2 + i) * 0.08; } });
  if (composer) composer.render(); else renderer.render(scene, camera);
}

/* ======================= GAME STATE ======================= */
let mode = 'home';         // home | local | online
let me = 0;                // my seat
let shown = null;          // G currently drawn
let latest = null;         // newest known G
const queue = []; let busy = false;
const shipGroup = new THREE.Group(); scene.add(shipGroup);
const intelGroup = new THREE.Group(); scene.add(intelGroup);
const shipMeshes = new Map();
const UI = { weapon: 'fire', aim: null, dir: 'h', view: 'all' };
while (reticles.length < 9) reticles.push(reticleMesh());
const diamondGeo = new THREE.OctahedronGeometry(0.22), diamondMat = new THREE.MeshBasicMaterial({ color: 0xffd23f });
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let islandsFor = -1;
const buoys = new THREE.Group(); scene.add(buoys); let buoySig = '';
const BUOYM = { white: new THREE.MeshStandardMaterial({ color: 0xe6e1d3, roughness: 0.7 }), red: new THREE.MeshStandardMaterial({ color: 0xb3261e, roughness: 0.6 }), rope: new THREE.MeshStandardMaterial({ color: 0x8a7a55, roughness: 1 }) };
function buildBuoys(ps) {
  const sig = B + ':' + LAYOUT + ':' + ps.map((p) => (p ? 1 : 0)).join(''); if (sig === buoySig) return; buoySig = sig; buoys.clear();
  const mk = (x, z, col) => { const g = new THREE.Group(); const b = cyl(0.07, 0.1, 0.16, col, 8); b.position.y = 0.06; g.add(b); const top = cyl(0.06, 0.07, 0.06, BUOYM.white, 8); top.position.y = 0.17; g.add(top);
    const pole = cyl(0.008, 0.008, 0.22, BUOYM.rope, 4); pole.position.y = 0.3; g.add(pole); g.position.set(x, 0, z); g.userData.base = { x, z }; buoys.add(g); };
  const zEnd = LAYOUT === 'duo' ? 0 : B; const step = 2;
  for (let t = -B; t <= B + 0.001; t += step) { mk(t, 0, BUOYM.red); mk(t, -B, BUOYM.white); if (LAYOUT !== 'duo') mk(t, B, BUOYM.white); }
  for (let t = -B; t <= zEnd + 0.001; t += step) { if (LAYOUT !== 'teams' || Math.round(t / step) % 2 === 0) mk(0, t, LAYOUT === 'teams' ? BUOYM.white : BUOYM.red); mk(-B, t, BUOYM.white); mk(B, t, BUOYM.white); }
    const rope = (x1, z1, x2, z2) => { const len = Math.hypot(x2 - x1, z2 - z1); const r = cyl(0.012, 0.012, len, BUOYM.rope, 4); r.rotation.z = Math.PI / 2; r.rotation.y = -Math.atan2(z2 - z1, x2 - x1); r.position.set((x1 + x2) / 2, 0.05, (z1 + z2) / 2); r.userData.rope = 1; buoys.add(r); };
  if (LAYOUT === 'duo') { rope(-B, 0, B, 0); rope(0, -B, 0, 0); rope(-B, -B, B, -B); rope(-B, -B, -B, 0); rope(B, -B, B, 0); }
  else { rope(-B, 0, B, 0); if (LAYOUT !== 'teams') rope(0, -B, 0, B); rope(-B, -B, B, -B); rope(-B, B, B, B); rope(-B, -B, -B, B); rope(B, -B, B, B); }
}
const flags = new THREE.Group(); scene.add(flags); let flagSig = '';
function buildFlags(ps, G) { const sig = B + ':' + ps.map((p, z) => (p ? z + (G && p.alive === false ? 'x' : '') : '-')).join(''); if (sig === flagSig) return; flagSig = sig; flags.clear();
  ps.forEach((p, z) => { if (!p) return; const [ox, oy] = FR.origin(z), x = ox === 0 ? -B : B, zz = oy === 0 ? -B : B; const g = new THREE.Group(); g.position.set(x, 0, zz);
    const pole = cyl(0.025, 0.03, 1.5, BUOYM.rope, 6); pole.position.y = 0.75; g.add(pole); const base = cyl(0.18, 0.22, 0.2, BUOYM.red, 10); base.position.y = 0.05; g.add(base);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.36, 6, 1), new THREE.MeshStandardMaterial({ color: G && p.alive === false ? 0x333333 : FR.COLORS[z], side: THREE.DoubleSide, roughness: 0.8 }));
    fl.position.set(0.32, 1.3, 0); g.add(fl); g.userData.flag = fl; g.rotation.y = Math.atan2(-zz, x) + Math.PI; g.scale.setScalar(1.7); flags.add(g); }); }
// Board layouts: a 1 v 1 uses only the top two boards, turned so they stack on the phone and fill the screen;
// 2 v 2 teammates share a row, so each team gets one big board with no line between the teammates.
let LAYOUT = 'four';
function setZones(G, players) {
  const ps = players || (G && G.players) || []; LAYOUT = ps.length === 2 ? 'duo' : G && G.teams || (!G && ps.length === 4 && store.get('fr-teams') === 'on' && mode === 'local') ? 'teams' : 'four'; try { water.material.uniforms.uSplitX.value = LAYOUT === 'teams' ? 0 : 1; } catch (e) {} buildBuoys([0, 1, 2, 3].map((z) => ps[z])); buildFlags([0, 1, 2, 3].map((z) => ps[z]), G);
  for (let z = 0; z < 4; z++) { const p = ps[z]; const c = new THREE.Color(p ? FR.COLORS[z] : '#334');
    zoneU[z].value.set(c.r, c.g, c.b, p ? (G && p.alive === false ? 0.15 : 1) : 0); }
  if (islandsFor !== ps.length) { islandsFor = ps.length; islands.clear(); lighthouseLights = []; for (let z = ps.length; z < 4; z++) buildIsland(z); }
}
function shipVisible(G, p, i) { return (p === me && !WATCH.on) || REPLAY.on || G.status === 'over' || G.sunk.some((s) => s.p === p && s.i === i); }
function syncShips(G, animate) {
  const want = new Set();
  G.players.forEach((P, p) => P.fleet.forEach((s, i) => { if (!shipVisible(G, p, i)) return; const k = p + '-' + i; want.add(k);
    let g = shipMeshes.get(k); const sig = JSON.stringify(s.cells) + (P.skin || '') + (s.style || '') + (s.def | 0) + (s.stealth | 0) + (s.crew | 0);
    if (!g || g.userData.sig !== sig) { if (g) shipGroup.remove(g); g = buildShip(s.k, s.cells.length, FR.COLORS[p], P.skin, s.style); decorateShip(g, s); if (p === me && !P.bot && CREW.lvl(s.cls) >= 5) { const ch = new THREE.Group(); [0, 0.07].forEach((dy) => { [-1, 1].forEach((sd) => { const b = box(0.14, 0.025, 0.03, UPM.gold); b.position.set(sd * 0.05, dy, 0); b.rotation.z = sd * 0.55; ch.add(b); }); }); ch.position.set(-s.cells.length * 0.3, (g.userData.deckY || 0.2) + 0.35, 0); g.add(ch); } g.userData.sig = sig; placeShip(g, s); shipGroup.add(g); shipMeshes.set(k, g); }
    applyDamage(g, G, s);
    const sunk = G.sunk.some((q) => q.p === p && q.i === i);
    if (sunk && !g.userData.sunk) { g.userData.sunk = true; g.userData.roll = (Math.random() < 0.5 ? -1 : 1) * rand(0.3, 0.5); if (!animate) g.userData.sinkK = 1; else if (s.cells.length >= 3 && s.k !== 'submarine' && Math.random() < 0.75) g.userData.split = true; } }));
  for (const [k, g] of shipMeshes) if (!want.has(k)) { shipGroup.remove(g); shipMeshes.delete(k); }
}
// Sonar contacts: where a submarine crash-dived under a bomb. Pulsing rings until someone shells that square.
const contactG = new THREE.Group(); scene.add(contactG); const CONTM = new THREE.MeshBasicMaterial({ color: 0x3df2c4, transparent: true, opacity: 0.8, depthWrite: false });
function syncContacts(G) { const want = (G.contacts || []).filter(([x, y]) => !G.shots[FR.key(x, y)]); const sig = JSON.stringify(want); if (contactG.userData.sig === sig) return; contactG.userData.sig = sig; contactG.clear();
  want.forEach(([x, y]) => { const c = cell(x, y), g = new THREE.Group(); g.position.set(c.x, 0.06, c.z); for (let i = 0; i < 2; i++) { const r = new THREE.Mesh(new THREE.RingGeometry(0.22 + i * 0.12, 0.26 + i * 0.12, 28), CONTM); r.rotation.x = -Math.PI / 2; g.add(r); }
    const pin = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 4), CONTM); pin.position.y = 0.35; pin.rotation.x = Math.PI; g.add(pin); contactG.add(g); }); }
function syncMarkers(G) { try { syncContacts(G); } catch (e) {}
  for (const [k, g] of [...markerMap]) if (!G.shots[k]) { markers.remove(g); markerMap.delete(k); burning = burning.filter((b) => b.k !== k); }
  for (const [k, s] of Object.entries(G.shots)) { const [x, y] = k.split(',').map(Number); addMarker(x, y, s.r); }
  const sunkCells = new Set(); G.sunk.forEach(({ p, i }) => G.players[p].fleet[i].cells.forEach(([x, y]) => sunkCells.add(FR.key(x, y))));
  burning.forEach((b) => { b.sunk = sunkCells.has(b.k); });
  radarMarks.clear();
  G.radar.filter((r) => r.by === me && r.round >= G.round - 1).slice(-3).forEach((r) => { const c = cell(r.x, r.y);
    const s = textSprite(r.n ? r.n + ' contact' + (r.n > 1 ? 's' : '') : 'clear', r.n ? '#45e08a' : '#9fb3c8'); s.position.set(c.x, 1.3, c.z); radarMarks.add(s);
    const sq = new THREE.Mesh(new THREE.PlaneGeometry(r.big ? 5 : 3, r.big ? 5 : 3), new THREE.MeshBasicMaterial({ color: 0x45e08a, transparent: true, opacity: 0.1, depthWrite: false })); sq.rotation.x = -Math.PI / 2; sq.position.set(c.x, 0.14, c.z); radarMarks.add(sq); });
  intelGroup.clear();
  (G.intel || []).filter((c) => c.by === me && !G.shots[FR.key(c.x, c.y)]).forEach((c) => { const m = new THREE.Mesh(diamondGeo, diamondMat); const p = cell(c.x, c.y); m.position.set(p.x, 0.9, p.z); intelGroup.add(m); });
}
/* ---------- Reefs, salvage crates and bounties ---------- */
const terrain = new THREE.Group(); scene.add(terrain); let rockSig = '';
const ROCKM = new THREE.MeshStandardMaterial({ color: 0x5b5a52, roughness: 1, flatShading: true }), SANDM = new THREE.MeshStandardMaterial({ color: 0x8f7d52, roughness: 1 }),
  PALMM = new THREE.MeshStandardMaterial({ color: 0x3f6b2a, roughness: 0.9, flatShading: true }), SURFM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false });
function renderRocks(list) { const sig = B + ':' + JSON.stringify(list || []); if (sig === rockSig) return; rockSig = sig; terrain.clear(); FR.setRocks(list || []);
  (list || []).forEach(([x, y], i) => { const c = cell(x, y), g = new THREE.Group(); g.position.set(c.x, 0, c.z); const isle = (x * 7 + y * 3) % 3 === 0;
    if (isle) { const sand = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.12, 12), SANDM); sand.position.y = 0.05; g.add(sand);
      const tr = cyl(0.025, 0.035, 0.5, BUOYM.rope, 5); tr.position.set(0.05, 0.35, 0); tr.rotation.z = 0.2; g.add(tr);
      for (let k = 0; k < 5; k++) { const lf = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.32, 4), PALMM); lf.position.set(0.1, 0.58, 0); lf.rotation.set(0, (k / 5) * Math.PI * 2, 1.9); g.add(lf); } }
    else for (let k = 0; k < 3; k++) { const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16 + Math.random() * 0.12, 0), ROCKM); r.position.set(rand(-0.2, 0.2), 0.05, rand(-0.2, 0.2)); r.scale.y = 0.7 + Math.random() * 0.5; r.castShadow = true; g.add(r); }
    const surf = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 20), SURFM); surf.rotation.x = -Math.PI / 2; surf.position.y = 0.04; g.add(surf); g.userData.surf = surf; terrain.add(g); }); }
const crateG = new THREE.Group(); scene.add(crateG); let crateSig = '';
const CRATEM = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.9 }), CRATEB = new THREE.MeshStandardMaterial({ color: 0x3a2c18, roughness: 0.9 });
function renderCrates(G) { const list = (G && G.crates) || [], sig = JSON.stringify(list); if (sig === crateSig) return; crateSig = sig; crateG.clear();
  list.forEach(([x, y]) => { const c = cell(x, y), g = new THREE.Group(); const b = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.34), CRATEM); b.castShadow = true; g.add(b);
    [-1, 1].forEach((s) => { const band = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.05), CRATEB); band.position.set(0, 0, s * 0.12); g.add(band); });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffc53d })); beacon.position.y = 0.2; g.add(beacon); g.userData.beacon = beacon;
    g.position.set(c.x, 0.1, c.z); g.userData.base = { x: c.x, z: c.z }; crateG.add(g); }); }
function musicLevel(G) { if (!G || G.status !== 'playing') return 0; const alive = G.players.filter((p) => p.alive).length; return G.out.length || alive <= 2 || G.round > 12 ? 2 : 1; }
function fullSync(G) { setBoard(G.q); renderRocks(G.rocks); renderCrates(G); syncShips(G); syncMarkers(G); setZones(G); renderHUD(G); MUSIC.setLevel(musicLevel(G)); }

/* ---------- Match replays: every state of the last battle, replayed with all fleets visible ---------- */
const REPLAY = { states: [], gid: null, on: false, timer: null, i: 0,
  rec(G) { if (this.on || !G || !G.players) return; if (G.gid !== this.gid) { this.gid = G.gid; this.states = []; } const last = this.states[this.states.length - 1];
    if (last && last.seq === G.seq && last.status === G.status) return; if (this.states.length < 600) this.states.push(JSON.parse(JSON.stringify(G))); },
  can() { return this.states.length > 2; },
  start() { if (!this.can()) return; audioOn(); const s = this.states; this.on = true; this.saved = { mode, me }; resetBoard(); mode = 'replay'; me = this.saved.me; show(null); $('#bottom').classList.add('hide');
    $('#replayBar').classList.remove('hide'); this.i = 0; viewAll(); UI.view = 'all'; this.feed(); },
  feed() { if (!this.on) return; const s = this.states; if (this.i >= s.length) { $('#rpInfo').textContent = 'Replay finished'; return; }
    const G = s[this.i++]; latest = G; queue.push(G); pump(); $('#rpInfo').textContent = 'Replay · turn ' + this.i + ' of ' + s.length; this.timer = setTimeout(() => this.feed(), (G.last && G.last.length ? 2400 : 900) / (this.fast ? 3 : 1)); },
  stop() { clearTimeout(this.timer); this.on = false; $('#replayBar').classList.add('hide'); const sv = this.saved || { mode: 'home', me: 0 }; me = sv.me; leaveGame(); },
};
let evFx = null;
function applyEventFx(k, on) { if (evFx === (on ? k : null)) return; if (evFx === 'fog' || evFx === 'squall') { WX.cur = null; WX.set((latest && latest.wx) || WX.pref()); } evFx = on ? k : null;
  if (!on) return; if (k === 'fog') { SFX.sample('foghorn', { gain: 0.6, wet: 0.7 }); scene.fog.near = 6; scene.fog.far = 34; water.material.uniforms.uFog.value.copy(scene.fog.color); }
  if (k === 'squall') { WX.makeRain(); WX.rain.visible = true; WX.cur = 'storm'; water.material.uniforms.uAmp.value = 1.7; } }
/* ---------- Live spectating: watch a friend's online battle (fog of war stays on) ---------- */
const WATCH = { unsub: null, on: false, code: '',
  async start(code, name) { if (!BK.db) return; audioOn(); this.stop(true); resetBoard(); mode = 'watch'; me = -1; this.on = true; this.code = code; show(null); $('#bottom').classList.add('hide'); $('#btnChat').classList.add('hide'); $('#btnPTT').classList.add('hide');
    $('#replayBar').classList.remove('hide'); $('#rpInfo').textContent = 'Watching ' + String(name || 'a friend').slice(0, 14); $('#rpFast').classList.add('hide'); viewAll(); UI.view = 'all';
    this.unsub = BK.db.doc('games/' + code).onSnapshot((snap) => { const d = snap.data(); if (!d) return; if (d.G) receive(d.G);
      if (d.G && d.G.status === 'over') $('#rpInfo').textContent = d.G.players[d.G.winner].name + ' won the battle'; else if (!d.G) $('#rpInfo').textContent = 'Waiting for the battle to start…'; }, () => toast('Could not watch that battle')); },
  stop(silent) { if (this.unsub) { this.unsub(); this.unsub = null; } if (!this.on) return; this.on = false; $('#rpFast').classList.remove('hide'); $('#replayBar').classList.add('hide'); me = 0; if (!silent) leaveGame(); },
};
/* ---------- Turn notifications (phone notification when it is your turn and the app is in the background) ---------- */
const NOTIF = { asked: false, lastKey: '',
  plug() { return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications; },
  async ask() { const L = this.plug(); if (!L || this.asked) return; this.asked = true; try { const s = await L.checkPermissions(); if (s.display !== 'granted') await L.requestPermissions(); } catch (e) {} },
  async send(title, body, key) { if (key === this.lastKey) return; this.lastKey = key; const L = this.plug(); if (!L || store.get('fr-notif') === 'off') return;
    try { await L.schedule({ notifications: [{ id: Math.floor(Math.random() * 2e9), title, body, schedule: { at: new Date(Date.now() + 300) } }] }); } catch (e) {} },
  check(G) { if (mode !== 'online' || !G || G.status !== 'playing') return; this.ask(); const mine = G.turn === me && G.players[me] && G.players[me].alive;
    if (mine && document.hidden) this.send('Your turn, Captain!', 'Round ' + G.round + ': the fleet awaits your orders.', G.gid + ':' + G.seq);
    if (mine && !document.hidden && this.lastTurnKey !== G.gid + ':' + G.round) { this.lastTurnKey = G.gid + ':' + G.round; buzz([80, 60, 80]); } },
};
function receive(G) { if (!G) return; REPLAY.rec(G); NOTIF.check(G); try { MEDAL.note(G); } catch (e) {} { const e = G.event, act = e && G.status === 'playing' && G.round <= e.until && (e.k === 'fog' || e.k === 'squall'); if (!act && evFx) applyEventFx(null, false); else if (act && evFx !== e.k) applyEventFx(e.k, true); } if (G.wx) WX.set(G.wx); latest = G; queue.push(G); pump(); }
async function pump() {
  if (busy) return; busy = true;
  try {
    while (queue.length) {
      const G = queue.shift();
      if (shown && shown.gid === G.gid && G.seq < shown.seq) continue;
      if (shown && shown.gid === G.gid && G.seq === shown.seq && G.status === shown.status) continue;
      const animate = shown && shown.gid === G.gid && G.seq > shown.seq;
      if (!shown || shown.gid !== G.gid) { clearMarkers(); }
      if (animate) await playEvents(G.last || [], G, shown);
      shown = G; fullSync(G);
      if (animate) botBanter(G);
      if (G.status === 'over') { await wait(1400); finishGame(G); }
      else if (G.turn === me && G.players[me] && G.players[me].alive) { SFX.turn(); buzz(40); }
    }
  } catch (e) { console.error(e); }
  busy = false; afterPump();
}
function toast(msg, big, ms = 2200) { if (msg === 'Battle stations') { try { SFX.sample('liner', { gain: 0.5, wet: 0.7, delay: 0.2 }); CALL.klaxon(); } catch (e) {} } const d = document.createElement('div'); d.className = 't' + (big && (big === true || String(msg).length <= 26) ? ' big' : ''); d.textContent = msg; if (big && big !== true) { if (msg === 'Battle stations') { try { SFX.sample('liner', { gain: 0.5, wet: 0.7, delay: 0.2 }); SFX.klaxon(); } catch (e) {} } d.style.color = big; if (String(msg).length > 26) d.style.borderColor = big; }
  $('#toast').appendChild(d); setTimeout(() => d.remove(), ms); while ($('#toast').children.length > 3) $('#toast').firstChild.remove(); }

/* ---------- Cinematics ---------- */
let skipCine = false;
const waitSkip = (ms) => new Promise((r) => { const t0 = performance.now(); const iv = setInterval(() => { if (skipCine || performance.now() - t0 >= ms) { clearInterval(iv); r(); } }, 50); });
/* ---------- Highlight clips: the game films sinkings, knockouts and betrayals into one reel per battle ---------- */
const CLIP = { rec: null, chunks: [], blob: null, url: '', gid: null, n: 0, stopT: null,
  ok() { return !!(window.MediaRecorder && renderer.domElement.captureStream) && store.get('fr-clips') !== 'off'; },
  mark(G, secs, why) { if (!this.ok() || REPLAY.on || WATCH.on || !G) return; try {
      if (this.gid !== G.gid) this.reset(G.gid);
      if (!this.rec) { const st = renderer.domElement.captureStream(30); const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
        this.rec = new MediaRecorder(st, mime ? { mimeType: mime, videoBitsPerSecond: 2500000 } : { videoBitsPerSecond: 2500000 }); this.rec.ondataavailable = (e) => { if (e.data && e.data.size) this.chunks.push(e.data); }; this.rec.start(500); }
      else if (this.rec.state === 'paused') this.rec.resume();
      this.n++; clearTimeout(this.stopT); this.stopT = setTimeout(() => { if (this.rec && this.rec.state === 'recording') this.rec.pause(); }, (secs || 5) * 1000);
    } catch (e) {} },
  reset(gid) { try { if (this.rec && this.rec.state !== 'inactive') this.rec.stop(); } catch (e) {} this.rec = null; this.chunks = []; this.blob = null; if (this.url) URL.revokeObjectURL(this.url); this.url = ''; this.n = 0; this.gid = gid; },
  async finish() { if (!this.rec) return null; clearTimeout(this.stopT); const r = this.rec; this.rec = null;
    await new Promise((res) => { r.onstop = res; try { if (r.state === 'paused') r.resume(); r.stop(); } catch (e) { res(); } });
    if (!this.chunks.length) return null; this.blob = new Blob(this.chunks, { type: (r.mimeType || 'video/webm').split(';')[0] }); this.url = URL.createObjectURL(this.blob); return this.blob; },
  show() { if (!this.url) return; $('#clipVid').src = this.url; $('#clipBox').classList.remove('hide'); $('#clipVid').play().catch(() => {}); },
  async share() { if (!this.blob) return; const b64 = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]); fr.readAsDataURL(this.blob); });
    const P = window.Capacitor && window.Capacitor.Plugins, FS = P && P.Filesystem, SH = P && P.Share;
    try { if (FS && SH) { const w = await FS.writeFile({ path: 'fleet-royale-highlights.webm', data: b64, directory: 'CACHE' }); await SH.share({ title: 'Fleet Royale highlights', text: 'My Fleet Royale battle highlights!', files: [w.uri], dialogTitle: 'Share highlights' }); return; }
      const f = new File([this.blob], 'fleet-royale-highlights.webm', { type: this.blob.type }); if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: 'Fleet Royale highlights' }); return; }
      const a = document.createElement('a'); a.href = this.url; a.download = 'fleet-royale-highlights.webm'; a.click(); } catch (e) { if (!/cancel/i.test(String(e && e.message))) toast('Could not share the clip'); } },
};
async function cinematic(center, ms, slow, title, sub, color) { CLIP.mark(latest, Math.min(7, ms / 1000 + 1), 'cine');
  const save = { ...camGoal }; cine = true; skipCine = false;
  Object.assign(camGoal, { tx: center.x, tz: center.z, r: 5.2, phi: 1.12, theta: camGoal.theta + 0.5 });
  if (title) { $('#cineT').textContent = title; $('#cineT').style.color = color || '#fff'; $('#cineS').textContent = sub || ''; $('#cine').classList.add('on'); document.body.classList.add('cining'); }
  if (slow) timeScale = 0.35;
  await waitSkip(ms); cine = false; timeScale = 1; $('#cine').classList.remove('on'); document.body.classList.remove('cining');
  Object.assign(camGoal, { tx: save.tx, tz: save.tz, r: save.r, phi: save.phi, theta: save.theta });
}
$('#cine').addEventListener('click', () => { skipCine = true; });

/* ---------- Crew abandoning ship ---------- */
const crew = []; let lastCrewSplash = 0;
const sailorMats = [new THREE.MeshStandardMaterial({ color: 0xf2f4f7, roughness: 0.8 }), new THREE.MeshStandardMaterial({ color: 0x1d2b4a, roughness: 0.8 })];
const skinTones = [0xf1c8a5, 0xd9a47c, 0xa8724f, 0x6e4a32].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));
const ringMat = new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.6 });
// Break a sinking ship in two: duplicate it, clip each copy to one half, then tip the halves apart (bow and stern rise).
function splitShip(g) { const u = g.userData; const kids = [...g.children]; const A = new THREE.Group(), B = new THREE.Group(); kids.forEach((c) => A.add(c));
  const pA = new THREE.Plane(), pB = new THREE.Plane(); u.lpA = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0.02); u.lpB = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0.02);
  const Bc = A.clone(true); Bc.children.forEach((c) => B.add(c));
  [[A, pA], [B, pB]].forEach(([H, pl]) => H.traverse((o) => { if (o.isMesh && o.material) { o.material = Array.isArray(o.material) ? o.material.map((m) => { const q = m.clone(); q.clippingPlanes = [pl]; q.clipShadows = true; return q; }) : Object.assign(o.material.clone(), { clippingPlanes: [pl], clipShadows: true }); } }));
  g.add(A); g.add(B); u.halves = [A, B, pA, pB]; u.flames = null;
  const mid = g.localToWorld(V(0, 0.2, 0)); try { explode(mid, 1.6); } catch (e) {} SFX.at(mid).boom(1.4); shake = Math.max(shake, 0.25); setTimeout(() => SFX.at(null).groan && SFX.groan(), 700); }
function crewAbandon(mesh) {
  if (!mesh) return; const L = mesh.userData.L || 2;
  for (let i = 0; i < 10; i++) {
    const s = new THREE.Group(); const body = cyl(0.035, 0.042, 0.12, sailorMats[i % 2], 6); body.position.y = 0.06; s.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), skinTones[i % 4]); head.position.y = 0.15; s.add(head);
    const arm = box(0.16, 0.02, 0.02, sailorMats[i % 2]); arm.position.y = 0.1; s.add(arm);
    const side = Math.random() < 0.5 ? -1 : 1; const out = V(0, 0, side).applyQuaternion(mesh.quaternion).setY(0).normalize();
    crew.push({ m: s, mesh, lx: rand(-L / 2.4, L / 2.4), v: out.multiplyScalar(rand(0.8, 1.8)).add(V(0, rand(1.6, 2.8), 0)), state: 'wait', delay: 0.35 + i * rand(0.15, 0.35), life: 16, ring: Math.random() < 0.45, spin: rand(-6, 6) });
  }
}
function updateCrew(dt) {
  for (let i = crew.length - 1; i >= 0; i--) { const c = crew[i];
    if (c.state === 'wait') { c.delay -= dt; if (c.delay <= 0) { c.m.position.copy(c.mesh.localToWorld(V(c.lx, 0.3, 0))); scene.add(c.m); c.state = 'air'; } continue; }
    if (c.state === 'air') { c.v.y -= 9.8 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.z += c.spin * dt;
      if (c.m.position.y < 0) { c.state = 'swim'; c.m.rotation.set(0, Math.random() * 6, 0); for (let j = 0; j < 8; j++) SMOKE.spawn(3, c.m.position.clone().setY(0.05), V(rand(-.4, .4), rand(1, 2.2), rand(-.4, .4)), 0.6, 0.09);
        if (performance.now() - lastCrewSplash > 180) { lastCrewSplash = performance.now(); SFX.at(c.m.position).splashSmall(); }
        if (Math.random() < 0.18) SFX.at(c.m.position).sample('scream', { gain: 0.25, wet: 0.5 });
        if (c.ring) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.025, 6, 14), ringMat); r.rotation.x = Math.PI / 2; r.position.y = 0.06; c.m.add(r); }
        c.drift = V(rand(-0.15, 0.15), 0, rand(-0.15, 0.15)); }
      continue; }
    c.life -= dt; c.m.position.addScaledVector(c.drift, dt); c.m.position.y = waveH(c.m.position.x, c.m.position.z, T) - 0.07 + Math.sin(T * 3 + i) * 0.02;
    c.m.children[2].rotation.z = Math.sin(T * 6 + i) * 0.6;
    if (c.life < 0) { c.m.position.y -= 0.3; scene.remove(c.m); crew.splice(i, 1); }
  }
}
const slickMat = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'); const gr = x.createRadialGradient(64, 64, 4, 64, 64, 62);
  gr.addColorStop(0, 'rgba(10,8,6,.85)'); gr.addColorStop(0.6, 'rgba(40,30,50,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }); })();
function oilSlick(c) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), slickMat.clone()); m.rotation.x = -Math.PI / 2; m.position.set(c.x, 0.1, c.z); scene.add(m);
  tween(30, (k) => { const s = 0.5 + Math.min(1, k * 6) * 3.2; m.scale.set(s, s, 1); m.material.opacity = k < 0.7 ? 0.8 : 0.8 * (1 - (k - 0.7) / 0.3); }, () => scene.remove(m)); }

/* ---------- Turrets aim and fire from the real ship ---------- */
function angTo(a, b) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }
async function fireFrom(G, by, to) {
  const P = G.players[by]; const alive = P.fleet.map((s, i) => i).filter((i) => !G.sunk.some((q) => q.p === by && q.i === i));
  const order = alive.sort((a, b) => (shipMeshes.get(by + '-' + b) ? shipMeshes.get(by + '-' + b).userData.turrets.length : 0) - (shipMeshes.get(by + '-' + a) ? shipMeshes.get(by + '-' + a).userData.turrets.length : 0));
  const mesh = shipMeshes.get(by + '-' + order[0]);
  if (!mesh || !mesh.userData.turrets.length || mesh.userData.sunk) return launchPoint(G, by);
  const ts = mesh.userData.turrets; const st = ts.map((t) => t.rotation.y);
  const goal = ts.map((t) => { const lp = mesh.worldToLocal(to.clone()); return Math.atan2(-(lp.z - t.position.z), lp.x - t.position.x); });
  SFX.at(mesh.position); SFX.layer(SFX.ctx ? SFX.ctx.currentTime : 0, 'pink', 'bandpass', 300, 500, 0.4, 0.05, SFX.ok() ? 0.12 : 0.0001, 0.35, 2, 0);
  await new Promise((r) => tween(0.45, (k) => { const e = k * k * (3 - 2 * k); ts.forEach((t, i) => { t.rotation.y = st[i] + angTo(st[i], goal[i]) * e; }); }, r));
  const t0 = ts[Math.floor(Math.random() * ts.length)]; const tip = t0.localToWorld(V(0.34, 0.03, 0));
  t0.children.forEach((c, j) => { if (j) { const x0 = c.position.x; tween(0.3, (k) => { c.position.x = x0 - Math.sin(Math.PI * Math.min(1, k * 2)) * 0.08; }); } });
  for (let i = 0; i < 26; i++) FX.spawn(0, tip.clone(), V(rand(-.6, .6), rand(.2, 1), rand(-.6, .6)).add(to.clone().sub(tip).normalize().multiplyScalar(3)), 0.25, 0.35);
  for (let i = 0; i < 14; i++) SMOKE.spawn(2, tip.clone(), V(rand(-.4, .4), rand(.3, .9), rand(-.4, .4)), 2, 0.35);
  FX.spawn(4, tip.clone(), V(0, 0, 0), 0.15, 1.6); flash(tip, 5); shake = Math.max(shake, 0.08);
  return tip;
}
const shipCenter = (s) => { let x = 0, y = 0; s.cells.forEach(([a, b]) => { x += a; y += b; }); return cell(x / s.cells.length, y / s.cells.length); };

function droneMesh() { const g = new THREE.Group(); g.add(box(0.3, 0.06, 0.3, M.dark)); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => { const r = cyl(0.11, 0.11, 0.01, M.white, 12); r.position.set(a * 0.2, 0.05, b * 0.2); g.add(r); });
  const l = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd23f })); l.position.y = -0.05; g.add(l); return g; }
function torpedoRun(from, to, dur) {
  return new Promise((res) => { const m = cyl(0.06, 0.06, 0.5, M.dark, 8); m.rotation.z = Math.PI / 2; const g = new THREE.Group(); g.add(m); scene.add(g);
    g.lookAt(to); g.rotateY(-Math.PI / 2); const p = new THREE.Vector3();
    tween(dur, (k) => { p.lerpVectors(from, to, k); p.y = 0.02; g.position.copy(p); SMOKE.spawn(3, p.clone(), V(rand(-.3, .3), rand(.3, .9), rand(-.3, .3)), 0.6, 0.12); }, () => { scene.remove(g); res(); }); });
}

/* ---------- Battle callouts: attacker and target hear different alerts ---------- */
const CALL = {
  atk: { air: ['Bombs away!', 'Wings are hot. Bombs away!', 'Airstrike inbound. Weapons free!'], cluster: ['Cluster munitions away!', 'Fire for effect!'], thunder: ['Missiles away! Thunder strike inbound!', 'Fox three. Missiles away!'],
    torpedo: ['Torpedo away!', 'Fire one! Fish in the water!', 'Torpedo running hot and straight!'], sortie: ['Launching aircraft!', 'Wheels up. Good hunting!'] },
  def: { air: ['Air raid! Airstrike incoming!', 'Enemy aircraft overhead. Take cover!'], cluster: ['Incoming! Cluster bombs!', 'Take cover! Incoming fire!'], thunder: ['Missile alert! Brace, brace, brace!', 'Incoming missiles! All hands brace!'],
    torpedo: ['Torpedo in the water! Brace for impact!', 'Torpedo inbound! All hands, brace for impact!'], sortie: ['Enemy bombers inbound! Take cover!', 'Bandits overhead!'] },
  on() { return store.get('fr-callouts') !== 'off'; },
  pick(a) { return a[Math.floor(Math.random() * a.length)]; },
  siren() { if (SFX.sample('airraid', { gain: 0.55, wet: 0.5, dur: 4.5 })) return; if (!SFX.ok()) return; const c = SFX.ctx, t = c.currentTime, o = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 1800; [o, o2].forEach((x, i) => { const fr = x.frequency, m = i ? 1.005 : 1;
      fr.setValueAtTime(260 * m, t); fr.linearRampToValueAtTime(620 * m, t + 1.0); fr.linearRampToValueAtTime(420 * m, t + 1.6); fr.linearRampToValueAtTime(640 * m, t + 2.5); fr.linearRampToValueAtTime(250 * m, t + 3.4); x.connect(f); x.start(t); x.stop(t + 3.5); });
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.11, t + 0.4); g.gain.setValueAtTime(0.11, t + 2.8); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.45); f.connect(g); SFX.out(g, 0.5); },
  klaxon() { if (SFX.sample('klaxon', { gain: 0.6, wet: 0.35 })) { SFX.sample('klaxon', { gain: 0.6, wet: 0.35, delay: 1.75 }); return; } if (!SFX.ok()) return; const t = SFX.ctx.currentTime; for (let i = 0; i < 3; i++) { SFX.tone(t + i * 0.7, 'square', 180, 300, 0.45, 0.02, 0.09, 0.5, 0.35); SFX.tone(t + i * 0.7, 'sawtooth', 182, 302, 0.45, 0.02, 0.05, 0.5, 0.35); } },
  say(line) { if (store.get('fr-tts') === 'off') { return; } SFX.speak(line).catch(() => {}); },
  fire(ev, kind) { if (!this.on() || ev.by == null) return; const cells = ev.cells || ev.path || [[ev.x, ev.y]]; const target = cells.some(([x, y]) => FR.zoneOf(x, y) === me) && ev.by !== me;
    if (ev.by === me) { const line = this.pick(this.atk[kind]); toast(line, '#ffc53d', 1800); this.say(line); }
    else if (target) { const line = this.pick(this.def[kind]); if (kind === 'torpedo') this.klaxon(); else this.siren(); buzz([200, 100, 200, 100, 400]);
      toast(line.split('!')[0].toUpperCase() + '!', '#ff5a3d', 2600); this.say(line); } },
};
async function playEvents(evs, G, prev) {
  hideAim();
  const nm = (p) => G.players[p].name;
  for (let ei = 0; ei < evs.length; ei++) {
    const ev = evs[ei]; SFX.at(ev.x != null && ev.x >= 0 ? cell(ev.x, ev.y) : null);
    if (prev && prev.boss != null && ev.by === prev.boss && ['shell', 'air', 'cluster', 'thunder', 'torpedo', 'incendiary', 'sortie'].includes(ev.t)) BOSS.fire();
    if (ev.t !== 'skip' && ev.x != null && ['shell', 'air', 'cluster', 'thunder', 'depth', 'torpedo', 'incendiary', 'sortie'].includes(ev.t)) NIGHT.flare(cell(ev.x, ev.y));
    if (ev.t === 'shell') { if (ev.retal) toast(nm(ev.by) + "'s destroyer fires back", FR.COLORS[ev.by], 1500); const to = cell(ev.x, ev.y); to.y = 0.15;
      const vis = shipMeshes.has(ev.by + '-0') || shipMeshes.has(ev.by + '-1') || shipMeshes.has(ev.by + '-2') || shipMeshes.has(ev.by + '-3');
      const from = vis ? await fireFrom(prev, ev.by, to) : launchPoint(prev, ev.by); const d = from.distanceTo(to);
      if (!vis) { flash(from, 3); explodeMuzzle(from); } { const P = prev.players[ev.by], big = P && P.fleet.some((q, i) => q.k === 'battleship' && !prev.sunk.some((z) => z.p === ev.by && z.i === i)); SFX.at(from).cannon(big); } const dur = 0.75 + d * 0.045; SFX.at(to).whistle(dur); await fly(from, to, dur, 2 + d * 0.35); }
    else if (ev.t === 'air') { toast(nm(ev.by) + ' calls an airstrike'); CALL.fire(ev, 'air'); if (ev.by === me) CLIP.mark(G, 5); await airFly(ev); }
    else if (ev.t === 'cluster') { toast(nm(ev.by) + ' drops a cluster bomb'); CALL.fire(ev, 'cluster'); const from = launchPoint(prev, ev.by), c = cell(ev.x + 0.5, ev.y + 0.5); c.y = 1.2; SFX.cannon(); SFX.whistle(1.1); await fly(from, c, 1.1, 3);
      for (let i = 0; i < 30; i++) FX.spawn(1, c.clone(), V(rand(-2, 2), rand(-1, 1), rand(-2, 2)), 0.5, 0.12); }
    else if (ev.t === 'thunder') { toast(nm(ev.by) + ' unleashes a thunder strike', '#ff7a2f'); CALL.fire(ev, 'thunder'); CLIP.mark(G, 5); SFX.missile(); setTimeout(() => SFX.missile(), 250);
      const cs = ev.cells.length ? ev.cells : [[ev.x, ev.y]]; await Promise.all(cs.slice(0, 5).map(([x, y], i) => wait(i * 140).then(() => { const to = cell(x, y); to.y = 0.15; const from = to.clone().add(V(rand(-6, 6), 14, rand(-6, 6))); return fly(from, to, 0.9, 0.5); }))); }
    else if (ev.t === 'torpedo') { toast(nm(ev.by) + ' fires a torpedo'); CALL.fire(ev, 'torpedo'); const [dx, dy] = { e: [1, 0], w: [-1, 0], s: [0, 1], n: [0, -1] }[ev.dir] || [1, 0];
      let last = ev.path[0]; for (let j = ei + 1; j < evs.length && (evs[j].t === 'hit' || evs[j].t === 'miss' || evs[j].t === 'sunk' || evs[j].t === 'elim'); j++) if (evs[j].t === 'hit' || evs[j].t === 'miss') last = [evs[j].x, evs[j].y];
      const from = cell(ev.path[0][0] - dx * 1.5, ev.path[0][1] - dy * 1.5), to = cell(last[0], last[1]); if (!SFX.at(from).sample('torpedo', { gain: 0.9 })) SFX.splash(); await torpedoRun(from, to, 0.5 + from.distanceTo(to) * 0.18); }
    else if (ev.t === 'spread') { toast('Fire spreads across the hull', '#ff7a2f', 1400); }
    else if (ev.t === 'hit') { if (ev.by === me) { setTimeout(() => TUT.on('hit'), 900); setTimeout(() => HAP.hit('MEDIUM'), 300); } const c = cell(ev.x, ev.y); explode(c, 1); { const far = ev.by !== me && ev.p !== me && !WATCH.on, hs = (G.players[ev.p] && G.players[ev.p].fleet || []).find((q) => q.cells.some(([x, y]) => x === ev.x && y === ev.y)); SFX.at(c); if (far && SFX.sample('far', { gain: 0.9, wet: 0.6 })) {} else { SFX.boom(1); SFX.at(c).sample('metal', { gain: hs && hs.cells.length >= 4 ? 0.8 : 0.45, wet: 0.45, delay: 0.05 }); } } addMarker(ev.x, ev.y, 'h'); if (ev.p === me) buzz([60, 40, 120]); await wait(380); }
    else if (ev.t === 'miss') { if (ev.by === me || ev.p === me) setTimeout(() => HAP.hit('LIGHT'), 250); if (ev.by === me) setTimeout(() => TUT.on('miss'), 700); const c = cell(ev.x, ev.y); splashFx(c); if (!(Math.random() < 0.6 && SFX.at(c).sample('waterBlast', { gain: 0.75, wet: 0.4 }))) SFX.at(c).splash(); addMarker(ev.x, ev.y, 'm'); await wait(260); }
    else if (ev.t === 'sunk') { if (ev.p !== me) setTimeout(() => TUT.on('sunk'), 6000); const s = G.players[ev.p].fleet[ev.i], names = s.n || 'ship';
      const final = evs.some((e) => e.t === 'elim' && e.p === ev.p);
      syncShips({ ...G, status: 'playing' }, true); const mesh = shipMeshes.get(ev.p + '-' + ev.i); const ctr = shipCenter(s);
      SFX.at(null).groan(); crewAbandon(mesh); oilSlick(ctr); buzz(ev.p === me ? [200, 80, 300] : 60);
      if ((ev.by === me || ev.p === me) && !REPLAY.on) KILLCAM.show(ctr, s.cells.length);
      s.cells.forEach(([x, y], j) => setTimeout(() => explode(cell(x, y), 0.8), 200 + j * 260));
      const title = (ev.p === me ? 'Your ' : G.players[ev.p].name + "'s ") + names + ' is going down';
      const sub = final ? G.players[ev.p].name + "'s last ship. Fleet destroyed!" : 'Sunk by ' + (ev.by === me ? 'you' : G.players[ev.by].name) + '. Crew abandoning ship';
      await cinematic(ctr, final ? 5600 : 4300, final, title, sub, FR.COLORS[ev.p]); }
    else if (ev.t === 'elim') { toast(ev.p === me ? 'Your fleet is destroyed' : nm(ev.p) + "'s fleet is destroyed", FR.COLORS[ev.p], 3000); SFX.boom(1.4); shake = 0.6; await wait(1200); }
    else if (ev.t === 'ability') { const C = FR.CAPTAINS[ev.cap] || { n: 'Captain', a: 'ability' }; toast((ev.by === me ? 'You' : nm(ev.by)) + ': ' + C.a + '!', '#ffc53d', 2200);
      if (ev.by === me && ev.cap === 'reyes') toast('Sonar contact marked on ' + nm(ev.to) + "'s waters", '#8fd3e8', 2400); if (ev.by === me && ev.cap === 'hale') toast('Second salvo armed: your next shell keeps your turn', '#cfd8e3', 2600); await wait(400); }
    else if (ev.t === 'again') { if (ev.by === me) toast('Hit! Fire again', '#ffc53d', 1400); }
    else if (ev.t === 'salvo') { if (ev.by === me) toast('Second salvo: fire again!', '#ffc53d', 1800); }
    else if (ev.t === 'offer') { toast(nm(ev.from) + ' offers ' + (ev.to === me ? 'you' : nm(ev.to)) + ' a truce', '#8fd3e8', 2400); SFX.radio(); }
    else if (ev.t === 'pact') { toast(nm(ev.a) + ' and ' + nm(ev.b) + ' signed a truce', '#8fd3e8', 2600); SFX.notes([523, 659], 'triangle', 0.1, 0.12); }
    else if (ev.t === 'decline') { toast(nm(ev.to) + ' refused the truce', '#cfd8e3', 2000); }
    else if (ev.t === 'betray') { CLIP.mark(G, 4); toast('BETRAYAL! ' + nm(ev.by) + ' broke the truce with ' + (ev.p === me ? 'you' : nm(ev.p)), '#ff5a3d', 3200); SFX.boom(0.6); buzz([100, 60, 100]); }
    else if (ev.t === 'pactend') { toast('Only allies remain: all truces are off!', '#ff8a3d', 3000); }
    else if (ev.t === 'event') { const E = { fog: ['Fog bank rolls in', 'Radar and drones are blind for 2 rounds'], squall: ['Squall!', 'Rough seas: shells may drift one square for 2 rounds'], whirlpool: ['Whirlpool!', 'The current exposes one ship square of every fleet'], supply: ['Supply drop', 'Every fleet gets +2 energy'] }[ev.k] || ['Sea event', ''];
      SFX.notes([330, 262, 196], 'sawtooth', 0.1, 0.14); toast(E[0], '#8fd3e8', 2600); setTimeout(() => toast(E[1], '#cfd8e3', 3200), 600); applyEventFx(ev.k, true); await wait(900); }
    else if (ev.t === 'drift') { toast('Squall: the shell drifts off target', '#8fd3e8', 1600); }
    else if (ev.t === 'crate') { renderCrates({ crates: [...((prev && prev.crates) || []), [ev.x, ev.y]] }); toast('Salvage crate spotted in ' + nm(ev.p) + "'s waters: shoot it for +3 energy", '#ffc53d', 2600); SFX.notes([523, 659, 784], 'triangle', 0.07, 0.12); await wait(500); }
    else if (ev.t === 'salvage') { toast((ev.by === me ? 'You' : nm(ev.by)) + ' salvaged a crate: +3 energy', '#ffc53d', 2200); SFX.notes([784, 988, 1175], 'triangle', 0.08, 0.1); crateG.children.slice().forEach((g) => { const b = g.userData.base, c = cell(ev.x, ev.y); if (Math.abs(b.x - c.x) < 0.1 && Math.abs(b.z - c.z) < 0.1) crateG.remove(g); }); crateSig = ''; await wait(400); }
    else if (ev.t === 'bounty') { toast('Bounty on ' + nm(ev.p) + '! Sink their ships for +3 energy and 75 gold', '#ff8a3d', 3200); SFX.notes([392, 330, 262], 'sawtooth', 0.08, 0.16); await wait(600); }
    else if (ev.t === 'bountyclaim') { toast((ev.by === me ? 'You' : nm(ev.by)) + ' claimed the bounty on ' + nm(ev.p) + '!', '#ffc53d', 2600); await wait(400); }
    else if (ev.t === 'reef') { const c = cell(ev.x, ev.y); explode(c, 0.8); SFX.boom(0.7); toast('Torpedo hit a reef', '#cfd8e3', 1800); await wait(400); }
    else if (ev.t === 'dived') { const c = cell(ev.x, ev.y); for (let i = 0; i < 14; i++) setTimeout(() => SMOKE.spawn(3, c.clone().setY(0.05), V(rand(-.15, .15), rand(.3, .7), rand(-.15, .15)), 0.6, 0.12), i * 60); ring(c, 0x3df2c4, 1.4, 1.1, 0.9, 0.06); SFX.at(c).ping();
      toast(ev.p === me ? 'Your submarine crash-dived! The bombs missed it' : 'Sonar contact! A submarine dived under the bombs. Shells, torpedoes and depth charges can still hit it', ev.p === me ? FR.COLORS[me] : '#3df2c4', 3200); syncContacts(G); await wait(300); }
    else if (ev.t === 'depth') { toast(nm(ev.by) + ' drops depth charges', '#3df2c4', 1800); const from = launchPoint(prev, ev.by); SFX.at(from).cannon();
      for (const [i, [x, y]] of ev.cells.entries()) { const c = cell(x, y); setTimeout(() => { splashFx(c); if (!SFX.at(c).sample('waterBlast', { gain: 0.5, wet: 0.5, lp: 900, rate: 0.8 })) SFX.splash(); ring(c, 0x9fd8ff, 0.9, 0.9, 0.5, 0.04); }, 250 + i * 110); }
      shake = Math.max(shake, 0.12); buzz(ev.cells.some(([x, y]) => FR.zoneOf(x, y) === me) ? [80, 60, 80] : 30); await wait(900 + ev.cells.length * 110); }
    else if (ev.t === 'depthmiss') { if (ev.by === me) toast('No submarine under those depth charges', '#cfd8e3', 1800); }
    else if (ev.t === 'radar') { const c = cell(ev.x, ev.y); SFX.ping(); if (ev.by === me) SFX.sample('morse', { gain: 0.25, wet: 0.2, delay: 0.6, dur: 2.5 }); for (let i = 0; i < 3; i++) setTimeout(() => ring(c, 0x45e08a, 1.7, 1.2, 0.9, 0.16), i * 260);
      for (let i = 0; i < 40; i++) { const a = rand(0, 6.28); FX.spawn(5, V(c.x, 0.2, c.z), V(Math.cos(a) * 2.2 * (ev.big ? 1.7 : 1), 0.2, Math.sin(a) * 2.2 * (ev.big ? 1.7 : 1)), 0.7, 0.12); }
      if (ev.by === me) toast(ev.n ? 'Radar: ' + ev.n + ' ship square' + (ev.n > 1 ? 's' : '') + ' in range' : 'Radar: area is clear', true); else toast(nm(ev.by) + ' ran a radar sweep');
      await wait(900); }
    else if (ev.t === 'drone') { const from = launchPoint(prev, ev.by).setY(2.5), z = zoneCenter(ev.p).setY(2.5); const d = droneMesh(); scene.add(d); SFX.jet(1.4);
      await new Promise((r) => tween(1.2, (k) => { d.position.lerpVectors(from, z, k); d.rotation.y = k * 8; }, r));
      ring(z.clone().setY(0), 0xffd23f, 4, 1, 0.6); SFX.ping();
      toast(ev.x < 0 ? (ev.by === me ? 'Drone found nothing. Their ships are stealthy' : nm(ev.by) + "'s drone found nothing") : ev.by === me ? 'Drone marked a hidden ship square' : nm(ev.by) + ' sent a recon drone over ' + nm(ev.p) + "'s fleet", ev.by === me ? '#ffd23f' : false);
      tween(1.2, (k) => { d.position.lerpVectors(z, from, k); }, () => scene.remove(d)); await wait(500); }
    else if (ev.t === 'jam') { const z = zoneCenter(ev.p); SFX.zap(); ring(z, 0x5ab8ff, 5.5, 1.1, 0.9, 0.2); ring(z, 0x5ab8ff, 4, 0.8, 0.7, 0.4);
      for (let i = 0; i < 50; i++) FX.spawn(5, V(z.x + rand(-4, 4), rand(0.2, 1.5), z.z + rand(-4, 4)), V(0, rand(0.5, 2), 0), 0.6, 0.1);
      toast(ev.p === me ? nm(ev.by) + ' jammed you. Energy drained' : nm(ev.by) + ' jammed ' + nm(ev.p), FR.COLORS[ev.by]); await wait(900); }
    else if (ev.t === 'repair') { const c = cell(ev.x, ev.y); SFX.notes([523, 659, 784], 'sine', 0.08, 0.12); for (let i = 0; i < 30; i++) FX.spawn(5, V(c.x, 0.3, c.z), V(rand(-1, 1), rand(1, 2.5), rand(-1, 1)), 0.9, 0.12);
      toast(ev.by === me ? 'Damage control patched your hull' : nm(ev.by) + ' repaired a damaged ship'); await wait(600); }
    else if (ev.t === 'deflect') { const c = cell(ev.x, ev.y); for (let i = 0; i < 40; i++) FX.spawn(1, V(c.x, 0.35, c.z), V(rand(-3, 3), rand(2, 5), rand(-3, 3)), 0.5, 0.08);
      flash(c, 3); SFX.clang(); toast(ev.p === me ? 'Your armour absorbed a hit' + (ev.left ? ' (' + ev.left + ' left)' : '') : 'Armour plating! The hit glanced off', '#9fb3c8', 1600); await wait(420); }
    else if (ev.t === 'mine') { const c = cell(ev.x, ev.y); explode(c, 0.9); splashFx(c); SFX.boom(0.9); toast(ev.by === me ? 'You hit a mine! Lost ' + ev.lost + ' energy' : nm(ev.by) + ' hit ' + nm(ev.p) + "'s mine", '#ff7a2f', 1800); await wait(500); }
    else if (ev.t === 'decoy') { toast(ev.by === me ? 'That was a decoy' : nm(ev.p) + "'s decoy was destroyed", false, 1400); }
    else if (ev.t === 'flak') { const c = cell(ev.x, ev.y); for (let i = 0; i < 25; i++) FX.spawn(1, V(c.x + rand(-1, 1), rand(2, 4), c.z + rand(-1, 1)), V(rand(-2, 2), rand(-1, 2), rand(-2, 2)), 0.4, 0.1);
      SFX.cannon(); toast(nm(ev.p) + "'s flak shot down a bomb", FR.COLORS[ev.p], 1500); }
    else if (ev.t === 'autorepair') { const c = cell(ev.x, ev.y); SFX.notes([523, 659, 784], 'sine', 0.08, 0.1); for (let i = 0; i < 30; i++) FX.spawn(5, V(c.x, 0.3, c.z), V(rand(-1, 1), rand(1, 2.5), rand(-1, 1)), 0.9, 0.12);
      toast(ev.p === me ? 'Your damage crew patched the hull' : nm(ev.p) + "'s crew repaired a ship", false, 1500); await wait(400); }
    else if (ev.t === 'sortie') { const A = FR.AIRCRAFT[ev.plane]; if (['dive', 'carpet'].includes(A.kind)) CALL.fire(ev, 'sortie'); toast(nm(ev.by) + ' launches the ' + A.n, FR.COLORS[ev.by], 1800); await planeRun(prev, ev, A); }
    else if (ev.t === 'cap') { const c = cell(ev.x, ev.y); for (let i = 0; i < 30; i++) FX.spawn(1, V(c.x + rand(-1, 1), rand(2.5, 4), c.z + rand(-1, 1)), V(rand(-3, 3), rand(-1, 2), rand(-3, 3)), 0.5, 0.1);
      fireball(V(c.x, 3, c.z), 0.5); SFX.at(c).jet(1.2); toast(nm(ev.p) + "'s Hornets shot down a bomber", FR.COLORS[ev.p], 1600); }
    else if (ev.t === 'sonobuoy') { G.players.forEach((P, z) => { if (z !== ev.by && P.alive) { const c = zoneCenter(z); ring(c, 0xffd23f, 5, 1.4, 0.6, 0.16); } }); SFX.ping();
      toast(ev.by === me ? 'Sonobuoys marked ' + ev.n + ' hidden ship square' + (ev.n === 1 ? '' : 's') : nm(ev.by) + ' dropped sonobuoys', ev.by === me ? '#ffd23f' : false, 2200); await wait(700); }
    else if (ev.t === 'lostpu') { const names = ev.list.map((w) => winfo(w).n).join(', '); toast((ev.p === me ? 'Your ' : nm(ev.p) + "'s ") + FR.CLASSES[ev.cls].n.toLowerCase() + ' is gone: ' + names + ' lost', ev.p === me ? '#ff8a7a' : FR.COLORS[ev.p], 3200); if (ev.p === me) buzz([100, 50, 100]); await wait(500); }
    else if (ev.t === 'skip') { if (!G.puzzle) toast(nm(ev.p) + "'s turn was skipped"); }
    else if (ev.t === 'win') { const w = ev.p === me; toast(w ? 'Victory' : nm(ev.p) + ' wins', w ? '#ffc53d' : FR.COLORS[ev.p], 3000); w ? SFX.win() : SFX.lose(); }
  }
}
function explodeMuzzle(p) { for (let i = 0; i < 10; i++) FX.spawn(0, p.clone(), V(rand(-1, 1), rand(.5, 2), rand(-1, 1)), 0.3, 0.3); for (let i = 0; i < 6; i++) SMOKE.spawn(2, p.clone(), V(rand(-.4, .4), rand(.3, .8), rand(-.4, .4)), 1.5, 0.3); }

/* ======================= HUD ======================= */
const LABEL = { fire: 'FIRE', radar: 'SCAN', air: 'STRIKE', torpedo: 'LAUNCH', cluster: 'BOMB', incendiary: 'FIRE', drone: 'LAUNCH', jammer: 'JAM', repair: 'REPAIR', thunder: 'STRIKE', depth: 'DROP' };
const HINT = { fire: 'Tap an enemy square, then Fire', radar: 'Tap any square to scan around it', air: 'Tap the middle of a 3-square strike', torpedo: 'Tap where the torpedo enters, then rotate its heading',
  cluster: 'Tap the top-left of a 2×2 block', incendiary: 'Tap an enemy square to set it ablaze', drone: "Tap any square in an enemy's zone", jammer: "Tap any square in the zone you want to jam",
  repair: 'Tap a damaged square on your own ship', thunder: 'Tap the centre of a 3×3 barrage', depth: 'Tap the centre of a 3×3 depth-charge drop (subs only)' };
function myTurnNow(G) { return G && G.status === 'playing' && G.turn === me && G.players[me] && G.players[me].alive; }
const isPlane = (w) => String(w).startsWith('p:');
const winfo = (w) => (isPlane(w) ? { n: FR.AIRCRAFT[w.slice(2)].n, dirs: FR.AIRCRAFT[w.slice(2)].dirs, ends: FR.AIRCRAFT[w.slice(2)].ends, kind: FR.AIRCRAFT[w.slice(2)].kind } : FR.WEAPONS[w]);
const aimKey = (w) => (isPlane(w) ? 'p:' + FR.AIRCRAFT[w.slice(2)].kind : w);
const wcost = (P, w) => (isPlane(w) ? 0 : FR.costOf(P, w));
Object.assign(LABEL, { 'p:seahawk': 'SCAN', 'p:dauntless': 'DIVE', 'p:poseidon': 'LAUNCH', 'p:spirit': 'BOMB' });
Object.assign(HINT, { 'p:seahawk': 'Tap the centre of a 5×5 sweep', 'p:dauntless': 'Tap the first of 2 squares, rotate to aim', 'p:poseidon': 'Press Launch: sonobuoys drop on every enemy zone', 'p:spirit': 'Tap the centre of a 3×3 bombing run' });
function renderHUD(G) {
  if (!G) return;
  const myTurn = myTurnNow(G); const P = G.players[G.turn];
  { const off = myTurn && (G.offers || []).find((f) => f.to === me); $('#truceBar').classList.toggle('hide', !off || REPLAY.on); if (off) { $('#tbTxt').textContent = G.players[off.from].name + ' offers a truce'; $('#tbYes').onclick = () => diplo('accept', off.from); $('#tbNo').onclick = () => diplo('decline', off.from); } }
  if (TUT.active && G.status === 'playing') { if (myTurn) { const e = (G.players[me] || {}).energy || 0; if (TUT.seen.has('turn') && e >= 3 && (G.players[me].kit || []).length) TUT.on('energy'); TUT.on('turn'); } if (G.round >= 4) TUT.on('radio'); }
  $('#bTitle').textContent = G.status === 'over' ? (iWon(G) ? 'Victory' : G.teams ? 'Defeat' : G.players[G.winner].name + ' wins') : myTurn ? 'Your turn' : P.name + ' is aiming';
  $('#bTitle').style.color = G.status === 'over' ? FR.COLORS[G.winner] : FR.COLORS[G.turn];
  $('#bSub').textContent = G.puzzle && G.status === 'playing' ? 'Shells left: ' + PUZ.left(G) : G.players[me] && !G.players[me].alive && G.status === 'playing' ? 'You are out — spectating' : myTurn ? HINT[UI.weapon] : 'Round ' + G.round;
  const chips = $('#chips'); chips.textContent = '';
  G.players.forEach((p, i) => { const c = document.createElement('div'); c.className = 'chip' + (i === G.turn && G.status === 'playing' ? ' turn' : '') + (p.alive ? '' : ' dead'); c.style.setProperty('--c', FR.COLORS[i]);
    if (!p.bot) { const ins = document.createElement('span'); ins.innerHTML = META.insignia(p.rank | 0, 18); ins.style.display = 'flex'; c.appendChild(ins); }
    if (CB.on()) { const sy = document.createElement('span'); sy.textContent = CB.sym[i]; sy.style.color = FR.COLORS[i]; sy.style.fontSize = '16px'; c.appendChild(sy); } const n = document.createElement('span'); n.textContent = p.name + (i === me ? ' (you)' : ''); c.appendChild(n);
    const pips = document.createElement('span'); pips.className = 'pips'; p.fleet.forEach((s, j) => { const e = document.createElement('i'); if (G.sunk.some((q) => q.p === i && q.i === j)) e.className = 'x'; pips.appendChild(e); }); c.appendChild(pips);
    const en = document.createElement('span'); en.className = 'nrg'; en.textContent = '◆' + p.energy; c.appendChild(en); if (G.teams && i !== me && G.teams[i] === G.teams[me]) { const al = document.createElement('span'); al.className = 'bty'; al.style.background = '#3d6b2a'; al.textContent = 'ALLY'; c.appendChild(al); } if (G.pacts && i !== me && FR.allied(G, me, i)) { const tr = document.createElement('span'); tr.className = 'bty'; tr.style.background = '#2c5f8a'; tr.textContent = 'TRUCE'; c.appendChild(tr); } if (G.bounty === i) { const bt = document.createElement('span'); bt.className = 'bty'; bt.textContent = 'BOUNTY'; c.appendChild(bt); } c.style.cursor = 'pointer'; c.onclick = () => PCARD.open({ id: p.id || (p.bot ? 'bot' + i : 'you'), name: p.name, bot: p.bot, lvl: p.lvl, rank: p.rank }); chips.appendChild(c); });
  const Me = G.players[me]; const wl = $('#wlist'); wl.textContent = '';
  if (Me) {
    if (myTurn && (!FR.hasReq(Me, UI.weapon) || (isPlane(UI.weapon) ? !(Me.air || []).some((a) => 'p:' + a.id === UI.weapon && !a.ready) : FR.costOf(Me, UI.weapon) > Me.energy))) UI.weapon = 'fire';
    ['fire', ...Me.kit].forEach((w) => { const b = document.createElement('button'); b.className = 'wb' + (UI.weapon === w ? ' on' : ''); b.dataset.w = w;
      const a = document.createElement('span'); a.textContent = FR.WEAPONS[w].n + ((Me.mk || {})[w] >= 2 ? ' II' : ''); const e = document.createElement('em'); const cst = FR.costOf(Me, w); e.textContent = cst ? cst + ' energy' : 'free';
      const lostReq = w !== 'fire' && !FR.hasReq(Me, w); if (lostReq) { const had = (FR.reqFor(w) || []).some((c) => Me.fleet.some((sh) => sh.cls === c)); e.textContent = had ? FR.reqText(w) + ' lost' : 'Needs ' + FR.reqText(w).toLowerCase(); b.classList.add('lost'); }
      b.append(a, e); b.disabled = !myTurn || cst > Me.energy || busy || lostReq; b.onclick = () => { SFX.init(); SFX.click(); UI.weapon = w; UI.dir = (FR.WEAPONS[w].dirs || ['h'])[0]; UI.aim = null; showAim(); renderHUD(latest); }; wl.appendChild(b); });
    (Me.air || []).forEach((pl) => { const A = FR.AIRCRAFT[pl.id]; const w = 'p:' + pl.id; const b = document.createElement('button'); b.className = 'wb plane' + (UI.weapon === w ? ' on' : '');
      const a = document.createElement('span'); a.textContent = A.n.split(' ')[0] + (pl.lvl > 1 ? ' ' + ['', '', 'II', 'III'][pl.lvl] : ''); const e = document.createElement('em');
      e.textContent = A.passive ? (pl.ready ? 'refuel ' + pl.ready : 'on patrol') : pl.ready ? pl.ready + ' turn' + (pl.ready > 1 ? 's' : '') : 'ready'; b.append(a, e);
      const lostC = !FR.hasReq(Me, w); if (lostC) { e.textContent = Me.fleet.some((sh) => sh.cls === 'carrier') ? 'Carrier lost' : 'Needs carrier'; b.classList.add('lost'); }
      b.disabled = A.passive || !myTurn || pl.ready > 0 || busy || lostC;
      b.onclick = () => { SFX.init(); SFX.click(); UI.weapon = w; UI.dir = (A.dirs || ['h'])[0]; UI.aim = A.kind === 'sonobuoy' ? [0, 0] : null; showAim(); renderHUD(latest); }; wl.appendChild(b); });
    if (Me.cap && FR.CAPTAINS[Me.cap]) { const C = FR.CAPTAINS[Me.cap], b = el('button', 'wb abil'); b.append(el('span', null, '★ ' + C.a), el('em', null, Me.abil > 0 ? (Me.salvo ? 'armed' : 'once · free') : 'used'));
      b.disabled = !myTurn || busy || !(Me.abil > 0); b.onclick = () => useAbility(); wl.appendChild(b); }
  }
  $('#btnFire').disabled = !myTurn || !UI.aim || busy;
  $('#btnFire').textContent = LABEL[UI.weapon] || 'FIRE';
  $('#vRot').classList.toggle('hide', !(myTurn && winfo(UI.weapon).dirs));
  updateSkip();
}
function hideAim() { UI.aim = null; reticles.forEach((r) => (r.visible = false)); radarBox.visible = false; }
function showAim() {
  reticles.forEach((r) => (r.visible = false)); radarBox.visible = false; if (!UI.aim) return; const [x, y] = UI.aim;
  if (UI.weapon === 'radar' || UI.weapon === 'p:seahawk') { const c = cell(x, y); radarBox.scale.setScalar(UI.weapon === 'radar' ? 1 : 5 / 3); radarBox.position.set(c.x, 0.15, c.z); radarBox.visible = true; reticles[0].position.set(c.x, 0.15, c.z); reticles[0].visible = true; return; }
  if (UI.weapon === 'p:poseidon') return;
  FR.areaCells(aimKey(UI.weapon), x, y, UI.dir).forEach(([a, b], i) => { if (!FR.inBoard(a, b) || !reticles[i]) return; const c = cell(a, b); reticles[i].position.set(c.x, 0.15, c.z); reticles[i].visible = true; });
}

/* ======================= INPUT ======================= */
function onTap(cx, cy) {
  const c = pickCell(cx, cy); if (!c) return;
  if (mode === 'home') return;
  if (placing) return placeTap(c);
  const G = latest; if (!myTurnNow(G) || busy) return;
  const [x, y] = c; const err = FR.check(G, me, UI.weapon, x, y, UI.dir);
  if (err) { toast(err); return; }
  if (UI.weapon === 'p:poseidon') return;
  if (UI.aim && UI.aim[0] === x && UI.aim[1] === y && winfo(UI.weapon).ends && !winfo(UI.weapon).dirs) { fireNow(); return; }
  UI.aim = c; SFX.click(); showAim(); renderHUD(G);
}
function fireNow() { if (REPLAY.on || WATCH.on) return;
  const G = latest; if (!UI.aim || !G || busy) return; SFX.init();
  const a = isPlane(UI.weapon) ? { type: 'sortie', plane: UI.weapon.slice(2), by: me, x: UI.aim[0], y: UI.aim[1], dir: UI.dir } : { type: UI.weapon, by: me, x: UI.aim[0], y: UI.aim[1], dir: UI.dir };
  const r = FR.act(G, a); if (!r.ok) { toast(r.err); return; }
  hideAim(); UI.weapon = 'fire';
  commit(r.G);
}
function commit(G) { receive(G); if (mode === 'online') NET.push(G); }
function useAbility() { const G = latest; if (!G || busy || G.turn !== me || REPLAY.on || WATCH.on) return; const Me = G.players[me]; const a = { type: 'ability', by: me };
  if (Me.cap === 'reyes') { const aimZ = UI.aim ? FR.zoneOf(UI.aim[0], UI.aim[1]) : -1; const en = G.players.map((q, i) => i).filter((i) => FR.enemyZone(G, me, i)); a.to = en.includes(aimZ) ? aimZ : en[Math.floor(Math.random() * en.length)]; }
  const r = FR.act(G, a); if (!r.ok) { toast(r.err); return; } SFX.notes([523, 784, 1047], 'triangle', 0.08, 0.14); buzz(40); commit(r.G); }
function diplo(type, o) { const G = latest; if (!G || busy || REPLAY.on) return; if (G.turn !== me) { toast('Wait for your turn'); return; }
  const a = { type, by: me }; if (type === 'accept' || type === 'decline') a.from = o; else a.to = o; const r = FR.act(G, a); if (!r.ok) { toast(r.err); return; } SFX.click(); commit(r.G); $('#pcard').classList.add('hide'); }
$('#btnFire').addEventListener('click', fireNow);
$('#vTop').addEventListener('click', () => { SFX.click(); const top = camGoal.phi > 0.1; camGoal.phi = top ? 0.03 : 0.75; camGoal.theta = Math.round(camGoal.theta / (Math.PI / 2)) * (Math.PI / 2); if (top) camGoal.r *= 0.92; else camGoal.r /= 0.92; $('#vTop').textContent = top ? 'Angled view' : 'Top view'; });
$('#vRot').addEventListener('click', () => { const ds = winfo(UI.weapon).dirs || ['h']; UI.dir = ds[(ds.indexOf(UI.dir) + 1) % ds.length]; showAim(); SFX.click();
  if (UI.aim && latest) { const e = FR.check(latest, me, UI.weapon, UI.aim[0], UI.aim[1], UI.dir); if (e) toast(e); } });
$('#vAll').addEventListener('click', () => { UI.view = 'all'; viewAll(); });
$('#vMine').addEventListener('click', () => { UI.view = 'mine'; viewZone(me); });
$('#btnSound').addEventListener('click', () => { SFX.init(); MUSIC.start(); SFX.setOn(!SFX.on); $('#sndWave').style.display = SFX.on ? '' : 'none'; });
$('#sndWave').style.display = SFX.on ? '' : 'none';
$('#btnMusic').addEventListener('click', () => { SFX.init(); MUSIC.start(); MUSIC.setOn(!MUSIC.on); $('#musX').style.display = MUSIC.on ? 'none' : ''; });
$('#musX').style.display = MUSIC.on ? 'none' : '';
function audioOn() { SFX.init(); MUSIC.start(); }

/* ======================= BOTS ======================= */
const BOTS = [
  { n: 'Admiral Kraken', start: 'The deep is hungry today.', sink: 'Another one for the abyss.', lost: 'You will pay for that ship.', out: 'The Kraken... sleeps.', win: 'All hail the deep.', reply: ['Your words sink like stones.', 'The abyss hears you, little captain.', 'Speak again when you have a fleet.'] },
  { n: 'Iron Mara', start: 'Targets acquired. Begin.', sink: 'Efficient.', lost: 'Acceptable losses.', out: 'Error. Fleet offline.', win: 'Outcome as predicted.', reply: ['Irrelevant.', 'Noted. Ignored.', 'Your odds are falling.'] },
  { n: 'Captain Vex', start: 'Try to keep up, rookies!', sink: 'Too easy! Who is next?', lost: 'Lucky shot. Pure luck!', out: 'This is not over!', win: 'Was there ever any doubt?', reply: ['Ha! Big talk.', 'Come and get me then.', 'I have heard scarier seagulls.'] },
  { n: 'Old Salt', start: 'Fair winds, young ones.', sink: 'Sorry, lad. That is war.', lost: 'Ah, she was a good old ship.', out: 'Time for this old sailor to rest.', win: 'Still got it, eh?', reply: ['Steady now, steady.', 'Back in my day we used flags.', 'Ha! You remind me of my grandson.'] },
  { n: 'Commodore Zed', start: 'Commencing hostile operations.', sink: 'Hostile vessel neutralised.', lost: 'Hull breach recorded.', out: 'Shutting down.', win: 'Mission complete.', reply: ['Message received.', 'Transmission logged.', 'Negative.'] },
  { n: 'Red Tide', start: 'Arr! Hand over yer treasure!', sink: 'Yo ho! Down she goes!', lost: 'Blast ye, ye scallywag!', out: 'Abandon ship! Abandon ship!', win: 'The seas be mine!', reply: ['Arr, talk is cheap.', 'Walk the plank!', 'Yer parrot speaks better.'] },
];
const BOTX = {
  'Admiral Kraken': { hit: ['I feel your hull trembling.', 'The tentacles found you.'], ouch: ['A scratch. The deep heals.', 'You only anger the Kraken.'], taunt: ['Your fleet smells of fear.', 'Soon the sea will be quiet again.'] },
  'Iron Mara': { hit: ['Target struck. Continuing.', 'Probability of your survival: falling.'], ouch: ['Damage logged.', 'Rerouting power.'], taunt: ['You are predictable.', 'Calculating your hiding spots…'] },
  'Captain Vex': { hit: ['Bullseye! Did you see that?', 'Ha! Right on the nose!'], ouch: ['Hey! That was my good paint!', 'Okay, okay, lucky shot.'], taunt: ['Is that all you have got?', 'I could do this with my eyes closed.'] },
  'Old Salt': { hit: ['Steady aim, like the old days.', 'Got one, by Neptune.'], ouch: ['Ooh, my old bones felt that.', 'She can take it, she can.'], taunt: ['Patience wins wars, young one.', 'I have sailed rougher seas than this.'] },
  'Commodore Zed': { hit: ['Direct hit confirmed.', 'Enemy hull compromised.'], ouch: ['Damage control, report!', 'Minor hull damage. Continue.'], taunt: ['All units, maintain formation.', 'Your movements are being tracked.'] },
  'Red Tide': { hit: ['Har har! Take that!', 'Yer timbers be shivered now!'], ouch: ['Arr! Me poor ship!', 'Ye will walk the plank for that!'], taunt: ['I smell gold on yer ships!', 'Yo ho ho, here I come!'] },
};
const botP = (name) => { const b = BOTS.find((x) => x.n === name) || BOTS[0]; return { ...b, ...(BOTX[b.n] || {}) }; };
let lastBanter = 0;
function botSay(seat, text) { const G = latest; if (!G || !G.players[seat]) return;
  if (mode === 'online' && NET.isHost) NET.send('all', text, G.players[seat].name, seat);
  else if (mode === 'local') CHAT.add({ id: 'l' + Math.random(), from: 'bot' + seat, name: G.players[seat].name, seat, to: 'all', text, at: Date.now() }, true); }
function botBanter(G) {
  if (!(mode === 'local' || (mode === 'online' && NET.isHost))) return;
  if (Date.now() - lastBanter < 7000) return;
  for (const ev of G.last || []) {
    let seat = -1, line = '';
    if (ev.t === 'win' && G.players[ev.p].bot) { seat = ev.p; line = 'win'; }
    else if (ev.t === 'elim' && G.players[ev.p].bot) { seat = ev.p; line = 'out'; }
    else if (ev.t === 'sunk' && G.players[ev.by].bot && Math.random() < 0.6) { seat = ev.by; line = 'sink'; }
    else if (ev.t === 'sunk' && G.players[ev.p].bot && Math.random() < 0.5) { seat = ev.p; line = 'lost'; }
    else if (ev.t === 'hit' && G.players[ev.by] && G.players[ev.by].bot && Math.random() < 0.3) { seat = ev.by; line = 'hit'; }
    else if (ev.t === 'hit' && G.players[ev.p] && G.players[ev.p].bot && ev.by === me && Math.random() < 0.35) { seat = ev.p; line = 'ouch'; }
    if (seat >= 0) { lastBanter = Date.now(); const l = botP(G.players[seat].name)[line]; botSay(seat, Array.isArray(l) ? l[Math.floor(Math.random() * l.length)] : l); return; }
  }
  if (G.status === 'playing' && Math.random() < 0.12) { const bs = G.players.map((p, i) => i).filter((i) => G.players[i].bot && G.players[i].alive); if (bs.length) { const seat = bs[Math.floor(Math.random() * bs.length)], l = botP(G.players[seat].name).taunt; if (l) { lastBanter = Date.now(); botSay(seat, l[Math.floor(Math.random() * l.length)]); } } }
}
let botTimer = null;
function afterPump() {
  updateSkip(); renderHUD(latest); try { BOSS.tick(latest); } catch (e) {} if (latest && latest.puzzle) { PUZ.tick(latest); return; }
  if (latest && latest.hot) { HOT.check(latest); return; }
  const G = latest; if (!G || G.status !== 'playing') return;
  const P = G.players[G.turn];
  const iRunBots = mode === 'local' || (mode === 'online' && NET.isHost);
  if (P.bot && iRunBots && !botTimer) {
    botTimer = setTimeout(() => { botTimer = null; const G2 = latest; if (busy || !G2 || G2.status !== 'playing' || !G2.players[G2.turn].bot) return afterPump();
      const a = FR.botMove(G2, G2.turn); const r = FR.act(G2, a); if (r.ok) commit(r.G); }, rand(700, 1300));
  }
}

/* ======================= PLACEMENT ======================= */
let placing = null;
function startPlacement(players, onReady, q) { setTimeout(() => TUT.on('place'), 600);
  setBoard(q || 8);
  const gear0 = (players[me] && players[me].ships) || FR.DEFAULT_COMP[4].map((sid) => ({ sid }));
  placing = { fleet: FR.randomFleet(me, FR.lensOf(gear0)), sel: -1, onReady, gear: gear0 };
  const fake = { status: 'playing', players: players.map((p, i) => ({ ...p, fleet: i === me ? placing.fleet : [], alive: true, energy: 0 })), sunk: [], shots: {}, radar: [], intel: [], round: 1, out: [] };
  shown = null; latest = null; clearMarkers(); radarMarks.clear(); intelGroup.clear(); setZones(null, players); placing.fake = fake; drawPlacement();
  $('#weapons').classList.add('hide'); $('#placebar').classList.remove('hide'); $('#pReady').disabled = false; $('#pReady').textContent = 'READY';
  $('#bTitle').textContent = 'Deploy your fleet'; $('#bTitle').style.color = FR.COLORS[me]; $('#bSub').textContent = 'Drag your ships into place. Double-tap one to rotate';
  $('#chips').textContent = ''; UI.view = 'mine'; viewZone(me); camGoal.phi = 0.32; camGoal.theta = Math.round(camGoal.theta / (Math.PI / 2)) * (Math.PI / 2); MUSIC.setLevel(0);
}
function drawPlacement() {
  placing.fake.players[me].fleet = placing.fleet.map((s, j) => ({ ...s, ...FR.shipStats(placing.gear[j]) })); syncShips(placing.fake);
  placing.fleet.forEach((s, i) => { const g = shipMeshes.get(me + '-' + i); if (!g) return; g.traverse((o) => { if (o.isMesh && o.userData.baseMat) {
    o.material = i === placing.sel ? (o.userData.selMat || (o.userData.selMat = (() => { const m = o.userData.baseMat.clone(); if (m.emissive) { m.emissive.set(0xff7a2f); m.emissiveIntensity = 0.55; } else if (m.color) m.color.lerp(new THREE.Color(0xff7a2f), 0.55); return m; })())) : o.userData.baseMat; } }); });
}
function placeTap([x, y]) {
  if (placing.locked) return;
  const idx = placing.fleet.findIndex((s) => s.cells.some(([a, b]) => a === x && b === y));
  if (idx >= 0 && idx === placing.sel && performance.now() - (placeTap.t || 0) < 450) { placeTap.t = 0; $('#pRot').click(); return; }
  if (idx >= 0) { placeTap.t = performance.now(); placing.sel = idx; SFX.click(); drawPlacement(); const sp = placing.fake.players[me].fleet[idx]; $('#bSub').textContent = placing.sel >= 0 ? 'Selected: ' + (sp.n || FR.SHIPS[idx].n) + '. Drag it, tap a square, or double-tap to rotate' : 'Drag a ship to move it'; return; }
  if (placing.sel < 0) { toast('Tap one of your ships first'); return; }
  const s = placing.fleet[placing.sel]; const n = s.cells.length, half = Math.floor(n / 2); const cells = fitCells(s.dir === 'h' ? x - half : x, s.dir === 'v' ? y - half : y, n, s.dir);
  if (FR.zoneOf(x, y) !== me) { toast('Place ships on your own board'); return; }
  if (!FR.canPlace(placing.fleet, me, cells, placing.sel, true)) { toast('Another ship is in the way'); return; }
  placing.fleet = placing.fleet.map((q, i) => (i === placing.sel ? { ...q, cells } : q)); SFX.splash(); drawPlacement();
}
$('#pRot').addEventListener('click', () => { if (!placing || placing.locked) return; if (placing.sel < 0) { toast('Tap one of your ships first'); return; }
  const s = placing.fleet[placing.sel]; const dir = s.dir === 'h' ? 'v' : 'h'; const [x, y] = s.cells[0]; const [ox, oy] = FR.origin(me);
  for (let sh = 0; sh < s.cells.length; sh++) { const cx = dir === 'h' ? Math.min(x, ox + FR.Q - s.cells.length) : x, cy = dir === 'v' ? Math.min(y, oy + FR.Q - s.cells.length) : y;
    for (const [tx, ty] of [[cx, cy], [cx - sh, cy], [cx, cy - sh], [cx + sh, cy], [cx, cy + sh]]) { const cells = FR.shipCells(tx, ty, s.cells.length, dir);
      if (FR.canPlace(placing.fleet, me, cells, placing.sel, true)) { placing.fleet = placing.fleet.map((q, i) => (i === placing.sel ? { ...q, dir, cells } : q)); SFX.click(); drawPlacement(); return; } } }
  toast('No room to rotate here'); });
$('#pShuf').addEventListener('click', () => { if (!placing || placing.locked) return; placing.fleet = FR.randomFleet(me, FR.lensOf(placing.gear)); placing.sel = -1; SFX.splash(); drawPlacement(); });
$('#pReady').addEventListener('click', () => { if (!placing || placing.locked) return; audioOn(); SFX.click(); placing.sel = -1; drawPlacement(); placing.locked = true;
  $('#pReady').disabled = true; $('#pReady').textContent = 'WAITING'; placing.onReady(placing.fleet); });
function endPlacement() { placing = null; shipMeshes.forEach((g) => shipGroup.remove(g)); shipMeshes.clear(); $('#placebar').classList.add('hide'); $('#weapons').classList.remove('hide'); }

/* ======================= BACKEND ======================= */
const BK = { kind: null, db: null, uid: null, canWrite: null };
// Firestore cannot store a list directly inside a list (ship squares, reef positions). Pack those as text on save and unpack on load.
const NEST = {
  plain: (o) => o && typeof o === 'object' && (Object.getPrototypeOf(o) === Object.prototype || Object.getPrototypeOf(o) === null),
  enc(v) { if (Array.isArray(v)) { if (v.some((x) => Array.isArray(x))) return { __nested: JSON.stringify(v) }; return v.map((x) => NEST.enc(x)); }
    if (NEST.plain(v)) { const o = {}; for (const k of Object.keys(v)) o[k] = NEST.enc(v[k]); return o; } return v; },
  dec(v) { if (Array.isArray(v)) return v.map((x) => NEST.dec(x)); if (NEST.plain(v)) { const ks = Object.keys(v); if (ks.length === 1 && ks[0] === '__nested' && typeof v.__nested === 'string') { try { return JSON.parse(v.__nested); } catch (e) { return []; } }
    const o = {}; for (const k of ks) o[k] = NEST.dec(v[k]); return o; } return v; },
};
function patchNested() { const F = window.firebase && firebase.firestore; if (!F || F.__nestPatched) return; F.__nestPatched = true;
  const DR = F.DocumentReference && F.DocumentReference.prototype, CR = F.CollectionReference && F.CollectionReference.prototype, DS = F.DocumentSnapshot && F.DocumentSnapshot.prototype, QS = F.QueryDocumentSnapshot && F.QueryDocumentSnapshot.prototype;
  if (DR) { const set0 = DR.set, upd0 = DR.update; DR.set = function (d, o) { return set0.call(this, NEST.enc(d), o); }; DR.update = function (d, ...r) { return typeof d === 'object' ? upd0.call(this, NEST.enc(d), ...r) : upd0.call(this, d, ...r); }; }
  if (CR) { const add0 = CR.add; CR.add = function (d) { return add0.call(this, NEST.enc(d)); }; }
  [DS, QS].forEach((P) => { if (P && P.data && !P.__nest) { const d0 = P.data; P.data = function (...a) { const v = d0.apply(this, a); return v == null ? v : NEST.dec(v); }; P.__nest = true; } }); }
async function initBackend() {
  try {
    if (typeof claude !== 'undefined' && claude.use) {
      const db = await claude.use('db'), user = await claude.use('user');
      if (db && user) { const id = await user.id(); if (id) { Object.assign(BK, { kind: 'claude', db, uid: id }); try { BK.canWrite = await user.can('data.write'); } catch (e) {} return; } }
    }
  } catch (e) {}
  try {
    if (window.FIREBASE_CONFIG && window.firebase) {
      if (!firebase.apps.length) firebase.initializeApp(window.FIREBASE_CONFIG);
      const auth = firebase.auth();
      const user = await new Promise((res) => { const un = auth.onAuthStateChanged((u) => { un(); res(u); }); });
      const u = user || (await auth.signInAnonymously()).user;
      patchNested(); Object.assign(BK, { kind: 'firebase', db: firebase.firestore(), uid: u.uid });
    }
  } catch (e) { console.warn('Firebase unavailable', e); }
}

/* ======================= PROFILE ======================= */
const PROF = {
  p: META.fixProfile(null),
  local() { try { return JSON.parse(store.get('fr-profile') || 'null'); } catch (e) { return null; } },
  async load() {
    let p = META.fixProfile(this.local() || { name: store.get('fr-name') || 'Captain' });
    if (BK.db && BK.uid) { try { const s = await BK.db.doc('profiles/' + BK.uid).get(); if (s.exists) { const r = META.fixProfile(s.data()); if (r.xp >= p.xp) p = r; } } catch (e) {} }
    this.p = p; if (!p.tag) p.tag = Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join('');
    p.friends = Array.isArray(p.friends) ? p.friends.slice(0, 40) : []; p.recent = Array.isArray(p.recent) ? p.recent.slice(0, 12) : [];
    if (p.nameSet == null) p.nameSet = !!(p.name && p.name !== 'Captain' && (p.stats || {}).games > 0);
    const lg = META.login(p); META.claimNew(p); this.save();
    if (lg) setTimeout(() => toast('Day ' + lg.streak + ' login streak: +' + lg.xp + ' merit', '#ffc53d', 3000), 800);
  },
  save() { const p = this.p; p.rank = META.rankOf(p.xp); store.set('fr-profile', JSON.stringify(p));
    if (BK.db && BK.uid) BK.db.doc('profiles/' + BK.uid).set(JSON.parse(JSON.stringify(p))).catch(() => {}); renderMe(); },
  seatInfo(n = 4, pu = 3) { const p = this.p; const gear = META.seatGear(p, n, pu); try { gear.ships = (gear.ships || []).map((u) => (typeof u === 'object' && CREW.lvl(FR.HULLS[u.sid].cls) >= 3 ? { ...u, crew: 1 } : u)); } catch (e) {}
    return { bomber: p.bomber || 'jet', captain: p.captain || '', doctrine: p.doctrine || '', name: p.name, rank: META.rankOf(p.xp), skin: p.skin, flag: p.flag || '', mk: META.mkOf(p), ...gear }; },
};
function renderMe() {
  const p = PROF.p, r = META.rankOf(p.xp), R = META.RANKS, nx = R[r + 1];
  $('#meIns').innerHTML = META.insignia(r, 44); $('#meRank').textContent = R[r].n; $('#meGold').textContent = (p.gold || 0).toLocaleString();
  $('#meXp').style.width = (nx ? ((p.xp - R[r].xp) / (nx.xp - R[r].xp)) * 100 : 100) + '%';
  $('#meNext').textContent = nx ? p.xp + ' merit · ' + (nx.xp - p.xp) + ' to ' + nx.n : p.xp + ' merit · highest rank';
  const d = META.dailyState(p); const left = d.filter((m) => !m.done).length;
  $('#dailyNote').textContent = left ? 'Daily missions: ' + left + ' of 3 left today (+' + META.DAILY_XP + ' merit each). See Hangar.' : 'All daily missions done. New ones tomorrow.';
}

/* ======================= HANGAR ======================= */
/* ---------- Hangar 3D viewer ---------- */
const HV = {
  r: null, sc: null, cam: null, obj: null, subj: null, prevSkin: null, t: 0, run: false, drag: null, yaw: 0.6,
  init() { if (this.r) return true; try {
    const cvs = $('#hvCanvas'); this.r = new THREE.WebGLRenderer({ canvas: cvs, antialias: true, alpha: true }); this.r.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    this.r.outputEncoding = THREE.sRGBEncoding; this.sc = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(32, 2, 0.1, 100);
    this.sc.add(new THREE.HemisphereLight(0xcfe2ff, 0x1a2230, 0.9)); const d = new THREE.DirectionalLight(0xfff0dc, 1.4); d.position.set(-4, 6, 5); this.sc.add(d); const r2 = new THREE.DirectionalLight(0x6a8cff, 0.5); r2.position.set(5, 3, -4); this.sc.add(r2);
    const pad = new THREE.Mesh(new THREE.CircleGeometry(4, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x0a1828).convertSRGBToLinear() })); pad.rotation.x = -Math.PI / 2; pad.position.y = -0.02; this.sc.add(pad);
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.6, 3.68, 64), new THREE.MeshBasicMaterial({ color: 0x2c6aa0 })); ring.rotation.x = -Math.PI / 2; this.sc.add(ring);
    cvs.addEventListener('pointerdown', (e) => { this.drag = e.clientX; cvs.setPointerCapture(e.pointerId); });
    cvs.addEventListener('pointermove', (e) => { if (this.drag == null) return; this.yaw += (e.clientX - this.drag) * 0.01; this.drag = e.clientX; });
    cvs.addEventListener('pointerup', () => { this.drag = null; }); cvs.addEventListener('pointercancel', () => { this.drag = null; });
    return true; } catch (e) { this.r = null; return false; } },
  owned() { const p = PROF.p, out = []; Object.keys(p.ships || {}).forEach((sid) => { if (FR.HULLS[sid]) out.push({ kind: 'ship', id: sid }); }); Object.keys(p.planes || {}).forEach((id) => out.push({ kind: 'plane', id })); return out; },
  show(subj, skin) { if (!this.init()) { $('#hview').classList.add('hide'); return; } $('#hview').classList.remove('hide'); const p = PROF.p;
    if (subj) this.subj = subj; if (!this.subj) this.subj = this.owned()[0]; if (!this.subj) return; this.prevSkin = skin || null; const sk = skin || p.skin;
    if (this.obj) this.sc.remove(this.obj); let g, label, sub;
    if (this.subj.kind === 'ship') { const h = FR.HULLS[this.subj.id], own = p.ships[this.subj.id], st = FR.shipStats(own ? { sid: this.subj.id, ...own } : { sid: this.subj.id }), len = FR.CLASSES[h.cls].len;
      g = buildShip(h.cls, len, 0x45a0ff, sk, h.style); decorateShip(g, st); g.position.x = 0; this.fit = len;
      label = h.n; sub = (own ? '' : 'Not owned yet · ') + 'Armour ' + st.def + ' · Stealth ' + st.stealth + (st.crew ? ' · Damage crew' : '') + (skin && skin !== p.skin ? ' · preview: ' + META.SKINS.find((k) => k.id === skin).n : ''); }
    else if (this.subj.kind === 'bomber') { const k = this.subj.id; g = new THREE.Group(); const pm = bomberGroup(k); pm.scale.multiplyScalar(1.4); pm.position.y = 0.6; g.add(pm); this.fit = 3.2;
      label = { jet: 'Stealth jet', prop: 'WWII bomber', heli: 'Gunship heli', classic: 'Classic jet' }[k] || 'Bomber'; sub = 'Your Airstrike bomber'; }
    else { const A = FR.AIRCRAFT[this.subj.id], lv = (p.planes[this.subj.id] || { lvl: 1 }).lvl; g = new THREE.Group(); const pm = planeMesh(A.style); decoratePlane(pm, lv, A.style); pm.scale.setScalar(1.6); pm.position.y = 0.6; g.add(pm); this.fit = 3.2;
      label = A.n + (lv > 1 ? ' ' + ['', '', 'II', 'III'][lv] : ''); sub = lv >= 3 ? 'Fully upgraded: missiles, drop tanks, gold trim' : lv === 2 ? 'Upgraded: wing missiles fitted' : 'Standard fit. Upgrade to add hardpoints.'; }
    this.obj = g; this.sc.add(g); $('#hvName').textContent = label; $('#hvSub').textContent = sub;
    if (!this.run) { this.run = true; this.loop(); } },
  step(d) { const o = this.owned(); if (!o.length) return; let i = o.findIndex((x) => this.subj && x.kind === this.subj.kind && x.id === this.subj.id); i = (i + d + o.length) % o.length; SFX.click(); this.show(o[i]); },
  loop() { if ($('#hangar').classList.contains('hide') || !this.r) { this.run = false; return; } requestAnimationFrame(() => this.loop());
    const cvs = this.r.domElement, w = cvs.clientWidth, h = cvs.clientHeight; if (cvs.width !== Math.round(w * this.r.getPixelRatio())) { this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
    this.t += 0.016; if (this.drag == null) this.yaw += 0.006; const R = 1.6 + this.fit * 0.95; this.cam.position.set(Math.sin(this.yaw) * R, R * 0.45, Math.cos(this.yaw) * R); this.cam.lookAt(0, 0.15, 0);
    if (this.obj) { this.obj.position.y = Math.sin(this.t * 1.2) * 0.02; this.obj.rotation.z = Math.sin(this.t * 0.9) * 0.015; }
    this.r.render(this.sc, this.cam); },
};
$('#hvPrev').addEventListener('click', () => HV.step(-1)); $('#hvNext').addEventListener('click', () => HV.step(1));

let htab = 'record';
function swatch(id, w = 144, h = 80) { const c = document.createElement('canvas'); c.width = w; c.height = h; META.drawSkin(c.getContext('2d'), w, h, id, false); return c; }
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function item({ title, sub, tag, ok, on, lock, left, prog, onClick }) {
  const b = el(onClick ? 'button' : 'div', 'it' + (on ? ' on' : '') + (lock ? ' lock' : '')); if (left) b.appendChild(left);
  const tx = el('span', 'tx'); tx.appendChild(el('b', null, title)); if (sub) tx.appendChild(el('small', null, sub));
  if (prog != null) { const pb = el('span', 'pbar'); const i = el('i'); i.style.width = Math.round(prog * 100) + '%'; pb.appendChild(i); tx.appendChild(pb); }
  b.appendChild(tx); if (tag) b.appendChild(el('span', 'tagk' + (ok ? ' ok' : ''), tag)); if (onClick) b.onclick = onClick; return b;
}
function chFor(reward) { return META.CH.find((c) => (reward.skin && c.reward.skin === reward.skin) || (reward.weapon && c.reward.weapon === reward.weapon)); }
function shopBuy(kind, id, track) {
  const err = META.buy(PROF.p, kind, id, track); if (err) { toast(err); return; }
  SFX.notes([988, 1319], 'triangle', 0.07, 0.15); buzz(30);
  if (kind === 'ship') toast(FR.HULLS[id].n + ' added to your shipyard. Pick it when you build your fleet', '#ffd23f');
  else if (kind === 'skin') { PROF.p.skin = id; showDemo(); toast('New paint applied', '#ffd23f'); }
  else if (kind === 'module') { if (PROF.p.modsEq.length < META.modSlots(PROF.p)) PROF.p.modsEq.push(id); toast('Module installed', '#ffd23f'); }
  else if (kind === 'plane') toast(FR.AIRCRAFT[id].n + ' joins your air wing', '#ffd23f');
  else if (kind === 'weapon') { if (PROF.p.loadout.length < 4) PROF.p.loadout.push(id); toast(FR.WEAPONS[id].n + ' added to your armory', '#ffd23f'); }
  else toast('Upgrade fitted', '#ffd23f');
  PROF.save(); renderHangar();
}
function openHangar(t) { htab = t || htab; $('#hangar').classList.remove('hide'); renderHangar(); }
async function renderHangar() {
  $('#hGold').textContent = PROF.p.gold.toLocaleString() + ' gold';
  $$('#htabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === htab));
  const body = $('#hbody'); body.textContent = ''; const p = PROF.p, s = p.stats, R = META.RANKS, r = META.rankOf(p.xp);
  if (['shipyard', 'air', 'camo'].includes(htab)) { const want = htab === 'air' ? 'plane' : htab === 'shipyard' ? 'ship' : null; let sj = HV.subj;
    if (want && (!sj || sj.kind !== want)) sj = HV.owned().find((x) => x.kind === want) || (want === 'plane' ? { kind: 'plane', id: Object.keys(FR.AIRCRAFT)[0] } : null);
    HV.show(sj); body.appendChild(el('p', 'note', htab === 'camo' ? 'Tap any camo to try it on. Tap one you own to paint your fleet. Drag the model to turn it.' : 'Tap View on any ' + (want === 'plane' ? 'aircraft' : 'ship') + ' to see it. Upgrades you buy are fitted on the model.')); }
  else $('#hview').classList.add('hide');
  if (htab === 'record') {
    const head = el('div', 'it'); const ins = el('span'); ins.innerHTML = META.insignia(r, 64); head.appendChild(ins);
    const tx = el('span', 'tx'); tx.appendChild(el('b', null, p.name + ' · ' + R[r].n)); tx.appendChild(el('small', null, p.xp + ' merit' + (R[r + 1] ? ' · next: ' + R[r + 1].n + ' at ' + R[r + 1].xp : ''))); head.appendChild(tx); body.appendChild(head);
    const acc = s.shots ? Math.round((100 * s.hits) / s.shots) : 0;
    const st = el('div', 'stats'); [['Battles', s.games], ['Victories', s.wins + (s.games ? ' (' + Math.round((100 * s.wins) / s.games) + '%)' : '')], ['Online victories', s.onlineWins], ['Hits', s.hits], ['Accuracy', acc + '%'],
      ['Ships sunk', s.sinks], ['Fleets knocked out', s.kills], ['Best win streak', s.bestStreak], ['Login streak', (p.login || {}).streak || 0]].forEach(([a, b]) => { const d = el('div'); d.append(el('span', null, a), el('b', null, String(b))); st.appendChild(d); });
    body.appendChild(st); body.appendChild(el('b', null, 'Rank ladder'));
    const lad = el('div', 'ilist ladder'); R.forEach((k, i) => { const x = el('span'); x.innerHTML = META.insignia(i, 34); const it = item({ title: k.n, sub: k.xp + ' merit', left: x, tag: i < r ? 'earned' : i === r ? 'current' : '', ok: i <= r, lock: i > r }); if (i === r) it.classList.add('cur'); lad.appendChild(it); });
    body.appendChild(lad);
  } else if (htab === 'shipyard') {
    body.appendChild(el('p', 'note', 'Buy ships with gold and swap them into your fleet. Each slot has a fixed size, so any ship fits its slot. Upgrades stay with the ship.'));
    Object.entries(FR.CLASSES).forEach(([cls, C]) => {
      body.appendChild(el('h3', 'slothead', C.n + ' · ' + C.len + ' squares'));
      body.appendChild(el('p', 'note', C.d));
      Object.entries(FR.HULLS).filter(([, h]) => h.cls === cls).sort((a, b) => a[1].price - b[1].price).forEach(([sid, h]) => {
        const own = p.ships[sid], st = FR.shipStats(own ? { sid, ...own } : { sid });
        const card = el('div', 'it' + (own ? '' : ' lock')); card.style.opacity = 1;
        const tx = el('span', 'tx'); tx.appendChild(el('b', null, h.n));
        tx.appendChild(el('small', null, h.d + ' Armour ' + st.def + ', stealth ' + st.stealth + (st.crew ? ', damage crew' : '') + '.'));
        const acts = el('div', 'acts');
        const vw = el('button', null, 'View'); vw.onclick = () => { SFX.click(); HV.show({ kind: 'ship', id: sid }); $('#hview').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }; acts.appendChild(vw);
        if (!own) { const bb = el('button', 'buy', h.price + ' gold'); bb.disabled = p.gold < h.price; bb.onclick = () => shopBuy('ship', sid); acts.appendChild(bb); }
        else {
          [['armor', 'Armour'], ['stealth', 'Stealth'], ['crew', 'Damage crew']].forEach(([tr, label]) => {
            const cap = META.upCap(sid, tr), lv = own[tr] | 0; if (cap <= 0) return;
            if (lv >= cap) { acts.appendChild(el('span', 'tagk ok', label + ' max')); return; }
            const pr = META.upPrice(sid, tr, lv + 1); const bb = el('button', 'buy', label + ' ' + (lv + 1) + '/' + cap + ' · ' + pr); bb.disabled = p.gold < pr; bb.onclick = () => shopBuy('upgrade', sid, tr); acts.appendChild(bb); });
        }
        tx.appendChild(acts); card.appendChild(tx); card.appendChild(el('span', 'tagk' + (own ? ' ok' : ''), own ? 'owned' : 'for sale')); body.appendChild(card);
      });
    });
  } else if (htab === 'arsenal') {
    body.appendChild(el('p', 'note', 'Power-ups only work while the ship that carries them is afloat. You pick which ones to take on the Fleet Orders screen before each battle; tap here to set your favourites. Favourites: ' + (p.loadout.map((w) => winfo(w).n).join(', ') || 'none')));
    const mk = META.mkOf(p);
    FR.SPECIALS.forEach((w) => { const W = FR.WEAPONS[w], un = p.unlocked.weapons.includes(w), inKit = p.loadout.includes(w), ch = chFor({ weapon: w });
      const cost = Math.max(1, W.cost - (mk[w] ? 1 : 0));
      const it = item({ title: W.n + (mk[w] ? ' Mk II' : ''), sub: W.d + ' Needs a ' + FR.reqText(w) + '. Costs ' + cost + ' energy.' + (!un && ch ? ' Free prize: ' + ch.d + '.' : ''), tag: !un ? 'locked' : inKit ? 'favourite' : 'tap to favourite', ok: inKit, on: inKit,
        onClick: un ? () => { if (inKit) p.loadout = p.loadout.filter((k) => k !== w); else { if (p.loadout.length >= 4) p.loadout.shift(); p.loadout.push(w); } SFX.click(); PROF.save(); renderHangar(); } : null });
      if (!un) { const b = el('button', 'buy', W.price + ' gold'); b.disabled = p.gold < W.price; b.onclick = (e) => { e.stopPropagation(); shopBuy('weapon', w); }; it.querySelector('.tx').appendChild(b); b.style.justifySelf = 'start'; b.style.marginTop = '6px'; }
      body.appendChild(it); });
  } else if (htab === 'air') {
    body.appendChild(el('p', 'note', 'Aircraft fly from your Carrier and cost no energy: after each mission they refuel for a few turns. Each plane you take counts as one power-up. If your carrier sinks, your aircraft are lost.'));
    { body.appendChild(el('h3', 'slothead', 'Your Airstrike bomber')); body.appendChild(el('p', 'note', 'Pick the plane that flies your Airstrike. Everyone you bomb sees it.'));
      const seg = el('div', 'seg'); [['jet', 'Stealth jet'], ['prop', 'WWII bomber'], ['heli', 'Gunship heli'], ['classic', 'Classic jet']].forEach(([k, n]) => { const b = el('button', (p.bomber || 'jet') === k ? 'on' : null, n);
        b.onclick = () => { p.bomber = k; PROF.save(); SFX.click(); renderHangar(); setTimeout(() => HV.show({ kind: 'bomber', id: k }), 50); }; seg.appendChild(b); }); body.appendChild(seg);
      body.appendChild(el('h3', 'slothead', 'Aircraft for your carrier')); }
    Object.entries(FR.AIRCRAFT).sort((a, b) => a[1].price - b[1].price).forEach(([id, A]) => { const own = p.planes[id], eq = p.loadout.includes('p:' + id);
      const cd = A.cd ? 'Refuels in ' + Math.max(2, A.cd - ((own ? own.lvl : 1) - 1)) + ' turns.' : 'Always on.';
      const it = item({ title: A.n + (own && own.lvl > 1 ? ' ' + ['', '', 'II', 'III'][own.lvl] : ''), sub: A.d + ' ' + cd, tag: !own ? 'for sale' : eq ? 'favourite' : 'tap to favourite', ok: eq, on: eq,
        onClick: own ? () => { if (eq) p.loadout = p.loadout.filter((x) => x !== 'p:' + id); else { if (p.loadout.length >= 4) p.loadout.shift(); p.loadout.push('p:' + id); } SFX.click(); PROF.save(); renderHangar(); } : null });
      const acts = el('div', 'acts'); const vw = el('button', null, 'View'); vw.onclick = (e) => { e.stopPropagation(); SFX.click(); HV.show({ kind: 'plane', id }); $('#hview').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }; acts.appendChild(vw);
      if (!own) { const pr = META.planePrice(id, 1); const b = el('button', 'buy', pr + ' gold'); b.disabled = p.gold < pr; b.onclick = (e) => { e.stopPropagation(); shopBuy('plane', id); }; acts.appendChild(b); }
      else if (own.lvl < 3 && A.cd) { const pr = META.planePrice(id, own.lvl + 1); const b = el('button', 'buy', 'Upgrade to ' + ['', '', 'II', 'III'][own.lvl + 1] + ' · ' + pr); b.disabled = p.gold < pr; b.onclick = (e) => { e.stopPropagation(); shopBuy('planeup', id); }; acts.appendChild(b); }
      if (acts.children.length) it.querySelector('.tx').appendChild(acts);
      body.appendChild(it); });
  } else if (htab === 'modules') {
    const slots = META.modSlots(p);
    body.appendChild(el('p', 'note', 'Modules are fleet-wide gadgets. Equip ' + slots + (slots < 3 ? ' (a third slot opens at Ensign)' : '') + '. Equipped: ' + (p.modsEq.map((m) => FR.MODULES[m].n).join(', ') || 'none')));
    Object.entries(FR.MODULES).sort((a, b) => a[1].price - b[1].price).forEach(([id, m]) => { const own = p.mods.includes(id), eq = p.modsEq.includes(id);
      const it = item({ title: m.n, sub: m.d, tag: !own ? 'for sale' : eq ? 'equipped' : 'tap to equip', ok: eq, on: eq,
        onClick: own ? () => { if (eq) p.modsEq = p.modsEq.filter((x) => x !== id); else { if (p.modsEq.length >= slots) p.modsEq.shift(); p.modsEq.push(id); } SFX.click(); PROF.save(); renderHangar(); } : null });
      if (!own) { const b = el('button', 'buy', m.price + ' gold'); b.disabled = p.gold < m.price; b.style.justifySelf = 'start'; b.style.marginTop = '6px'; b.onclick = () => shopBuy('module', id); it.querySelector('.tx').appendChild(b); }
      body.appendChild(it); });
  } else if (htab === 'camo') {
    META.SKINS.forEach((k) => { const un = p.unlocked.skins.includes(k.id), ch = chFor({ skin: k.id });
      const it = item({ title: k.n, sub: un ? (p.skin === k.id ? 'Painted on your fleet' : 'Tap to paint your fleet') : k.price ? 'Paint shop special' : k.camp ? 'Prize for finishing the campaign' : k.pass ? 'Battle pass reward (tiers 10, 20, 30)' : 'Prize for: ' + (ch ? ch.d : ''), left: swatch(k.id), tag: un ? (p.skin === k.id ? 'equipped' : 'owned') : k.price ? 'for sale' : 'locked', ok: un, on: p.skin === k.id, lock: !un && !k.price,
        onClick: un ? () => { p.skin = k.id; SFX.click(); PROF.save(); showDemo(); renderHangar(); } : () => { SFX.click(); HV.show(HV.subj && HV.subj.kind === 'ship' ? HV.subj : HV.owned().find((x) => x.kind === 'ship'), k.id); $('#hview').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } });
      if (!un) it.classList.add('tryon');
      if (!un && k.price) { const b = el('button', 'buy', k.price + ' gold'); b.disabled = p.gold < k.price; b.style.justifySelf = 'start'; b.style.marginTop = '6px'; b.onclick = () => shopBuy('skin', k.id); it.querySelector('.tx').appendChild(b); }
      body.appendChild(it); });
  } else if (htab === 'crew') { CREW.render(body);
  } else if (htab === 'medals') { MEDAL.render(body);
  } else if (htab === 'pass') { PASS.render(body);
  } else if (htab === 'daily') {
    const L = p.login || { streak: 0 }; body.appendChild(el('p', 'note', 'Login streak: day ' + L.streak + '. Come back daily for up to +140 merit. Missions reset at midnight.'));
    META.dailyState(p).forEach((m) => body.appendChild(item({ title: m.n, sub: m.cur + ' / ' + m.goal + ' · +' + META.DAILY_XP + ' merit', prog: m.cur / m.goal, tag: m.done ? 'done' : 'active', ok: m.done })));
  } else if (htab === 'challenges') {
    META.challengeState(p).sort((a, b) => a.done - b.done || b.cur / b.goal - a.cur / a.goal).forEach((c) => {
      const rw = c.reward.skin ? 'Camo: ' + META.skinById(c.reward.skin).n : c.reward.weapon ? 'Weapon: ' + FR.WEAPONS[c.reward.weapon].n : 'Upgrade: ' + FR.WEAPONS[c.reward.mk].n + ' Mk II';
      body.appendChild(item({ title: c.n, sub: c.d + ' · ' + rw + ' · +60 merit', prog: c.cur / c.goal, tag: c.done ? 'complete' : c.cur + '/' + c.goal, ok: c.done, left: c.reward.skin ? swatch(c.reward.skin) : null })); });
  } else if (htab === 'board') {
    if (!BK.db) { body.appendChild(el('p', 'note', 'The leaderboard needs online play.')); return; }
    const sw = el('div', 'seg'); [['all', 'All-time'], ['season', 'Season'], ['cup', 'Cup'], ['puzzle', 'Puzzle'], ['clans', 'Clans']].forEach(([k, t]) => { const b = el('button', CUP.view === k ? 'on' : '', t); b.onclick = () => { CUP.view = k; renderHangar(); }; sw.appendChild(b); }); body.appendChild(sw);
    if (CUP.view === 'cup') { await CUP.renderBoard(body); return; }
    if (CUP.view === 'clans') { await CLAN.board(body); return; }
    if (CUP.view === 'season') { await SEASON.board(body); return; }
    if (CUP.view === 'puzzle') { await PUZ.board(body); return; }
    body.appendChild(el('p', 'note', 'Loading the top captains…'));
    try { const q = await BK.db.collection('profiles').orderBy('xp', 'desc').limit(25).get(); if (htab !== 'board' || CUP.view !== 'all') return; body.textContent = ''; body.appendChild(sw);
      q.docs.forEach((d, i) => { const v = d.data(); const x = el('span'); x.innerHTML = META.insignia(META.rankOf(+v.xp || 0), 34);
        body.appendChild(item({ title: (i + 1) + '. ' + String(v.name || 'Captain').slice(0, 14) + (d.id === BK.uid ? ' (you)' : ''), sub: META.RANKS[META.rankOf(+v.xp || 0)].n + ' · ' + (+v.xp || 0) + ' merit · ' + ((v.stats || {}).wins || 0) + ' wins', left: x, on: d.id === BK.uid })); });
      if (!q.docs.length) body.appendChild(el('p', 'note', 'No captains yet. Play a battle to get on the board.'));
    } catch (e) { body.textContent = ''; body.appendChild(el('p', 'note', 'Could not load the leaderboard right now.')); }
  }
}
$$('#htabs button').forEach((b) => b.addEventListener('click', () => { htab = b.dataset.t; SFX.click(); renderHangar(); }));
$('#btnHangarClose').addEventListener('click', () => $('#hangar').classList.add('hide'));
$('#meCard').addEventListener('click', () => { audioOn(); openHangar('record'); });

/* ======================= BATTLE PASS (free, 30 tiers per season) ======================= */
const PASS = { PER: 250,
  TITLES: ['Sea Dog', 'Iron Captain', 'Wave Breaker', 'Storm Rider', 'Kraken Hunter', 'Legend of the Deep'],
  tiers() { const out = []; let ti = 0; const camos = ['steelwolf', 'warpaint', 'aurora'];
    for (let i = 1; i <= 30; i++) { if (i === 10 || i === 20 || i === 30) out.push({ k: 'skin', v: camos[i / 10 - 1] }); else if (i % 5 === 0) out.push({ k: 'title', v: this.TITLES[ti++] }); else if (i % 3 === 0) out.push({ k: 'merit', v: 100 + i * 5 }); else out.push({ k: 'gold', v: 80 + i * 10 }); } return out; },
  f() { return 'bp_' + SEASON.id(); }, xp() { return PROF.p[this.f()] | 0; }, tier(x) { return Math.min(30, Math.floor((x == null ? this.xp() : x) / this.PER)); },
  label(r) { return r.k === 'gold' ? r.v + ' gold' : r.k === 'merit' ? r.v + ' merit' : r.k === 'skin' ? META.SKINS.find((k) => k.id === r.v).n + ' camo' : 'Title: ' + r.v; },
  add(n) { if (!(n > 0)) return; const p = PROF.p, f = this.f(), b = p[f] | 0, a = b + n; p[f] = a; const t0 = this.tier(b), t1 = this.tier(a), T = this.tiers(); const got = [];
    for (let t = t0 + 1; t <= t1; t++) { const r = T[t - 1]; got.push(this.label(r)); if (r.k === 'gold') p.gold = (p.gold | 0) + r.v; else if (r.k === 'merit') p.xp += r.v; else if (r.k === 'skin') { if (!p.unlocked.skins.includes(r.v)) p.unlocked.skins.push(r.v); } else if (r.k === 'title') { p.titles = Array.isArray(p.titles) ? p.titles : []; if (!p.titles.includes(r.v)) p.titles.push(r.v); } }
    PROF.save(); if (got.length) setTimeout(() => toast('Battle pass tier ' + t1 + '! ' + got.join(', '), '#ffc53d', 4500), 4200); },
  render(body) { const x = this.xp(), t = this.tier(x), T = this.tiers(), p = PROF.p;
    body.appendChild(el('p', 'note', SEASON.name() + ' pass · free for everyone · ' + SEASON.daysLeft() + ' days left. Earn pass points from every battle (the merit you earn) and the daily puzzle.'));
    const it = item({ title: 'Tier ' + t + ' of 30', sub: t >= 30 ? 'Pass complete!' : (x % this.PER) + ' / ' + this.PER + ' to tier ' + (t + 1), prog: t >= 30 ? 1 : (x % this.PER) / this.PER }); body.appendChild(it);
    if ((p.titles || []).length) { const sel = el('div', 'seg'); [''].concat(p.titles).forEach((v) => { const b = el('button', (p.title || '') === v ? 'on' : '', v || 'No title'); b.onclick = () => { p.title = v; PROF.save(); renderHangar(); }; sel.appendChild(b); }); body.appendChild(el('h3', 'slothead', 'Your title')); body.appendChild(sel); }
    T.forEach((r, i) => { const got = i < t; const left = el('span', 'tagk' + (got ? ' ok' : ''), String(i + 1)); body.appendChild(item({ title: this.label(r), sub: got ? 'Unlocked' : 'Tier ' + (i + 1) + ' · ' + ((i + 1) * this.PER - x) + ' points to go', left, ok: got, tag: got ? 'got' : '' })); }); },
};

/* ======================= DAILY PUZZLE ======================= */
const PUZ = { LIMIT: 30,
  day(d = new Date()) { return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0'); },
  field(d) { return 'pz_' + (d || this.day()); },
  rng(seed) { let a = 0; for (const c of String(seed)) a = (a * 31 + c.charCodeAt(0)) | 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; },
  done() { return PROF.p[this.field()] != null; },
  start() { if (PC.timeUp()) { toast('Daily play time is used up. See you tomorrow, Captain!', '#ffd23f', 4000); return; } audioOn(); resetBoard(); mode = 'local'; me = 0; TUT.active = false;
    const rnd = this.rng('fleet-royale-' + this.day()), q = 8; FR.setSize(q); const rocks = FR.genRocks(q, rnd); renderRocks(rocks);
    const players = [{ id: 'you', bot: false, name: myName(), skin: PROF.p.skin, ships: FR.DEFAULT_COMP[4].map((sid) => ({ sid })) }, { id: 'bot1', bot: true, name: 'Target fleet', lvl: 0, ships: FR.DEFAULT_COMP[4].map((sid) => ({ sid })), kit: [], air: [], mods: [] }];
    const G = FR.newGame(players, rnd, { q, n: 4, pu: 0, rocks, stock: true }); G.turn = 0; G.crates = null; G.puzzle = this.day(); G.wx = 'day'; G.diff = 0;
    show(null); setBoard(q); viewZone(1); UI.view = 'zone'; receive(G); toast('Daily puzzle: sink the fleet in ' + this.LIMIT + ' shells', '#ffc53d', 3200); if (this.done()) setTimeout(() => toast('Practice run: today\'s score is already saved', '#cfd8e3', 3000), 1500); },
  left(G) { return this.LIMIT - (G.players[0].shots | 0); },
  tick(G) { if (!G || !G.puzzle || G.status !== 'playing') return; if (G.turn !== 0) { const r = FR.act(G, { type: 'skip', by: G.turn }); if (r.ok) { r.G.last = []; setTimeout(() => receive(r.G), 50); } return; }
    if (this.left(G) <= 0) { const G2 = JSON.parse(JSON.stringify(G)); G2.status = 'over'; G2.winner = 1; G2.last = []; setTimeout(() => receive(G2), 400); } },
  finish(G) { if (!G.puzzle || G.puzPaid) return; G.puzPaid = true; const P = G.players[0], solved = !G.players[1].alive, sunkSq = G.players[1].fleet.reduce((a, sh) => a + sh.cells.filter(([x, y]) => (G.shots[FR.key(x, y)] || {}).r === 'h').length, 0);
    const score = solved ? 100 - P.shots : sunkSq; const f = this.field(G.puzzle), first = PROF.p[f] == null;
    if (first) { PROF.p[f] = score; PROF.p.gold = (PROF.p.gold | 0) + (solved ? 300 : 100); PROF.save(); PASS.add(solved ? 200 : 80); }
    setTimeout(() => toast((solved ? 'Puzzle solved in ' + P.shots + ' shells! Score ' + score : 'Out of shells: ' + sunkSq + ' squares hit. Score ' + score) + (first ? ' · +' + (solved ? 300 : 100) + ' gold' : ' · practice'), '#ffc53d', 5000), 1200); },
  async board(body) { body.appendChild(el('p', 'note', "Today's puzzle: same fleet layout for everyone, " + this.LIMIT + ' shells. Solved scores 100 minus shells used; unsolved scores squares hit. Only your first try counts.'));
    try { const f = this.field(), q = await BK.db.collection('profiles').orderBy(f, 'desc').limit(25).get(); if (htab !== 'board' || CUP.view !== 'puzzle') return;
      if (!q.docs.length) body.appendChild(el('p', 'note', 'Nobody has tried today\'s puzzle yet.'));
      q.docs.forEach((d, i) => { const v = d.data(); body.appendChild(item({ title: (i + 1) + '. ' + String(v.name || 'Captain').slice(0, 14) + (d.id === BK.uid ? ' (you)' : ''), sub: 'Score ' + (v[f] | 0) + ((v[f] | 0) > 50 ? ' · solved in ' + (100 - v[f]) + ' shells' : ' · ' + (v[f] | 0) + ' squares hit'), on: d.id === BK.uid })); });
    } catch (e) { body.appendChild(el('p', 'note', 'Could not load puzzle scores right now.')); } },
};

/* ======================= SEASONS / RANKED LADDER ======================= */
const SEASON = {
  TIERS: [['Bronze', 0, '#b07a48'], ['Silver', 100, '#c9d1d9'], ['Gold', 250, '#e0b04a'], ['Platinum', 450, '#8fd3e8'], ['Admiralty', 700, '#ff7a4a']],
  PRIZE: [100, 300, 600, 1000, 1600],
  id(d = new Date()) { return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0'); },
  field(id) { return 'rp_' + (id || this.id()); },
  rp() { return PROF.p[this.field()] | 0; },
  tier(rp) { let t = 0; this.TIERS.forEach((x, i) => { if (rp >= x[1]) t = i; }); return t; },
  name(d = new Date()) { return d.toLocaleString('en', { month: 'long' }) + ' season'; },
  daysLeft() { const d = new Date(), e = new Date(d.getFullYear(), d.getMonth() + 1, 1); return Math.ceil((e - d) / 86400000); },
  award(G) { if (mode !== 'online' || !G || !G.players[me] || G.players.filter((p) => !p.bot).length < 2) return; const P = G.players[me], won = iWon(G);
    const delta = won ? 25 + 5 * (P.st.kills | 0) : -Math.max(0, 10 - 2 * (P.st.sinks | 0)); const f = this.field(), before = this.rp(), after = Math.max(0, before + delta);
    PROF.p[f] = after; PROF.save(); const t0 = this.tier(before), t1 = this.tier(after);
    setTimeout(() => toast('Ranked: ' + (delta >= 0 ? '+' : '') + (after - before) + ' RP (' + after + ')' + (t1 > t0 ? ' · Promoted to ' + this.TIERS[t1][0] + '!' : t1 < t0 ? ' · Dropped to ' + this.TIERS[t1][0] : ''), t1 > t0 ? '#ffc53d' : '#cfd8e3', 3500), 3200); },
  async claim() { if (BK.kind !== 'firebase') return; const p = PROF.p, d = new Date(); d.setDate(0); const id = this.id(d), f = this.field(id); p.seasonClaimed = Array.isArray(p.seasonClaimed) ? p.seasonClaimed : [];
    if (!(p[f] > 0) || p.seasonClaimed.includes(id)) return; const t = this.tier(p[f]), g = this.PRIZE[t]; p.seasonClaimed.push(id); p.gold = (p.gold | 0) + g; PROF.save();
    toast('Last season you reached ' + this.TIERS[t][0] + ': +' + g + ' gold', '#ffc53d', 5000); },
  async board(body) { const rp = this.rp(), t = this.tier(rp), nx = this.TIERS[t + 1];
    body.appendChild(el('p', 'note', this.name() + ' · ' + this.daysLeft() + ' days left. You: ' + this.TIERS[t][0] + ', ' + rp + ' RP' + (nx ? ' (' + (nx[1] - rp) + ' to ' + nx[0] + ')' : '') + '. Online battles only: wins +25 (+5 per knockout), losses up to -10. Season prizes: Bronze 100 to Admiralty 1600 gold.'));
    try { const f = this.field(), q = await BK.db.collection('profiles').orderBy(f, 'desc').limit(25).get(); if (htab !== 'board' || CUP.view !== 'season') return;
      if (!q.docs.length) body.appendChild(el('p', 'note', 'No ranked battles yet this season.'));
      q.docs.forEach((d, i) => { const v = d.data(), r = v[f] | 0, tt = this.TIERS[this.tier(r)]; const sw = el('span'); sw.style.cssText = 'width:14px;height:14px;border-radius:3px;flex:none;background:' + tt[2];
        body.appendChild(item({ title: (i + 1) + '. ' + String(v.name || 'Captain').slice(0, 14) + (d.id === BK.uid ? ' (you)' : ''), sub: tt[0] + ' · ' + r + ' RP', left: sw, on: d.id === BK.uid })); });
    } catch (e) { body.appendChild(el('p', 'note', 'Could not load the season ladder right now.')); } },
};

/* ======================= CLANS ======================= */
const CLAN = {
  code() { return Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join(''); },
  async create(name, tag) { name = String(name || '').trim().slice(0, 16); tag = String(tag || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    if (name.length < 3 || tag.length < 2) { toast('Clan name needs 3+ letters and a 2-4 letter tag'); return; }
    const id = this.code(); try { await BK.db.doc('clans/' + id).set({ name, tag, owner: BK.uid, at: Date.now() }); PROF.p.clan = { id, name, tag }; PROF.save(); toast('Clan ' + name + ' [' + tag + '] created! Share code ' + id, '#7fbf4a', 4000); this.render(); }
    catch (e) { toast('Could not create the clan. Try again.'); } },
  async join(id) { id = String(id || '').trim().toUpperCase(); if (id.length !== 6) { toast('Clan codes have 6 characters'); return; }
    try { const d = await BK.db.doc('clans/' + id).get(); if (!d.exists) { toast('No clan has that code'); return; } const v = d.data(); PROF.p.clan = { id, name: String(v.name).slice(0, 16), tag: String(v.tag).slice(0, 4) }; PROF.save(); toast('You joined ' + v.name + ' [' + v.tag + ']', '#7fbf4a', 3000); this.render(); }
    catch (e) { toast('Could not join the clan. Try again.'); } },
  leave() { if (!confirm('Leave your clan?')) return; PROF.p.clan = null; PROF.save(); this.render(); },
  async render() { const box = $('#clanBox'); if (!box) return; box.textContent = ''; const c = PROF.p.clan;
    if (!BK.db || BK.kind !== 'firebase') { box.appendChild(el('p', 'note', 'Clans need online play.')); return; }
    if (!c) { box.appendChild(el('p', 'note', 'Team up with friends under one flag. Create a clan or join one with its code.'));
      const r1 = el('div', 'row'); const n = el('input'); n.placeholder = 'Clan name'; n.maxLength = 16; const t = el('input'); t.placeholder = 'TAG'; t.maxLength = 4; t.style.flex = '.4'; t.style.textTransform = 'uppercase'; r1.appendChild(n); r1.appendChild(t); box.appendChild(r1);
      const cb = el('button', 'btn pri', 'Create clan'); cb.onclick = () => this.create(n.value, t.value); box.appendChild(cb);
      const r2 = el('div', 'row'); const j = el('input'); j.placeholder = 'Clan code'; j.maxLength = 6; j.style.textTransform = 'uppercase'; const jb = el('button', 'btn', 'Join'); jb.style.flex = '.5'; jb.onclick = () => this.join(j.value); r2.appendChild(j); r2.appendChild(jb); box.appendChild(r2); return; }
    const head = item({ title: c.name + ' [' + c.tag + ']', sub: 'Clan code ' + c.id + ': share it with your crew' }); box.appendChild(head);
    try { const q = await BK.db.collection('profiles').where('clan.id', '==', c.id).limit(30).get(); let tot = 0;
      const ms = q.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (+b.xp || 0) - (+a.xp || 0));
      ms.forEach((m) => { tot += +m.xp || 0; const on = FRIENDS.online(m); const it = item({ title: String(m.name || 'Captain').slice(0, 14) + (m.id === BK.uid ? ' (you)' : ''), sub: META.RANKS[META.rankOf(+m.xp || 0)].n + ' · ' + (on ? 'online' : 'offline'), onClick: () => PCARD.open({ id: m.id, name: m.name, rank: META.rankOf(+m.xp || 0) }) }); box.appendChild(it); });
      head.querySelector('small').textContent = 'Clan code ' + c.id + ' · ' + ms.length + ' members · ' + tot.toLocaleString() + ' clan merit';
    } catch (e) { box.appendChild(el('p', 'note', 'Could not load members right now.')); }
    const lb = el('button', 'btn', 'Leave clan'); lb.onclick = () => this.leave(); box.appendChild(lb); },
  async board(body) { body.appendChild(el('p', 'note', 'Clans ranked by the total merit of their captains.'));
    try { const q = await BK.db.collection('profiles').orderBy('xp', 'desc').limit(300).get(); if (htab !== 'board' || CUP.view !== 'clans') return; const agg = {};
      q.docs.forEach((d) => { const v = d.data(), c = v.clan; if (!c || !c.id) return; const a = agg[c.id] = agg[c.id] || { name: c.name, tag: c.tag, xp: 0, n: 0 }; a.xp += +v.xp || 0; a.n++; });
      const list = Object.entries(agg).sort((a, b) => b[1].xp - a[1].xp).slice(0, 15);
      if (!list.length) body.appendChild(el('p', 'note', 'No clans yet. Create one in Friends.'));
      list.forEach(([id, a], i) => body.appendChild(item({ title: (i + 1) + '. ' + a.name + ' [' + a.tag + ']', sub: a.n + ' captains · ' + a.xp.toLocaleString() + ' merit', on: PROF.p.clan && PROF.p.clan.id === id })));
    } catch (e) { body.appendChild(el('p', 'note', 'Could not load clans right now.')); } },
};

/* ======================= WEEKEND CUP ======================= */
const CUP = { view: 'all',
  week(d = new Date()) { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - day); return t.toISOString().slice(0, 10).replace(/-/g, ''); },
  field(w) { return 'cup_' + (w || this.week()); },
  open(d = new Date()) { const g = d.getDay(); return g === 6 || g === 0 || (g === 5 && d.getHours() >= 18); },
  left() { const d = new Date(), e = new Date(d); e.setDate(d.getDate() + ((7 - d.getDay()) % 7)); e.setHours(23, 59, 59); const h = Math.max(0, Math.round((e - d) / 3600000)); return h > 24 ? Math.floor(h / 24) + ' days ' + (h % 24) + ' h' : h + ' h'; },
  award(G, rep) { if (!this.open() || !G || !G.players[me]) return; const P = G.players[me], won = iWon(G), online = mode === 'online';
    const pts = online ? (won ? 10 : 2) + (P.st.sinks | 0) : G.diff === 2 && G.camp == null ? (won ? 3 : 0) : 0; if (!pts) return;
    const f = this.field(); PROF.p[f] = (PROF.p[f] | 0) + pts; PROF.save(); setTimeout(() => toast('+' + pts + ' Weekend Cup points (' + PROF.p[f] + ' total)', '#ffc53d', 3000), 2500); },
  async renderBoard(body) {
    body.appendChild(el('p', 'note', this.open() ? 'The Weekend Cup is ON: ' + this.left() + ' left. Online wins 10 points, online battles 2, plus 1 per ship you sink. Wins against Admiral bots 3. Top 3 win 1000, 600 and 300 gold.' : 'The Weekend Cup runs Friday 18:00 to Sunday night. Online wins earn the most points. Top 3 win gold. Standings so far this week:'));
    try { const f = this.field(), q = await BK.db.collection('profiles').orderBy(f, 'desc').limit(20).get(); if (htab !== 'board' || this.view !== 'cup') return;
      if (!q.docs.length) body.appendChild(el('p', 'note', 'No cup points yet this week. Be the first!'));
      q.docs.forEach((d, i) => { const v = d.data(); const x = el('span'); x.innerHTML = META.insignia(META.rankOf(+v.xp || 0), 34);
        body.appendChild(item({ title: (i < 3 ? ['1st', '2nd', '3rd'][i] : (i + 1) + '.') + ' ' + String(v.name || 'Captain').slice(0, 14) + (d.id === BK.uid ? ' (you)' : ''), sub: (v[f] | 0) + ' cup points' + (i < 3 ? ' · prize ' + [1000, 600, 300][i] + ' gold' : ''), left: x, on: d.id === BK.uid })); });
    } catch (e) { body.appendChild(el('p', 'note', 'Could not load the cup standings right now.')); } },
  async claim() { if (!BK.db || BK.kind !== 'firebase') return; const p = PROF.p, d = new Date(); d.setDate(d.getDate() - 7); const w = this.week(d), f = this.field(w);
    p.cupClaimed = Array.isArray(p.cupClaimed) ? p.cupClaimed : []; if (!(p[f] > 0) || p.cupClaimed.includes(w)) return;
    try { const q = await BK.db.collection('profiles').orderBy(f, 'desc').limit(3).get(); const i = q.docs.findIndex((x) => x.id === BK.uid); p.cupClaimed.push(w);
      if (i >= 0) { const g = [1000, 600, 300][i]; p.gold = (p.gold | 0) + g; toast('Weekend Cup: you finished ' + ['1st', '2nd', '3rd'][i] + '! +' + g + ' gold', '#ffc53d', 5000); }
      PROF.save(); } catch (e) {} },
  note() { const n = $('#cupNote'); if (n) n.textContent = this.open() ? 'Weekend Cup is on! ' + this.left() + ' left. See standings in Hangar > Leaderboard.' : ''; },
};

/* ======================= RADIO (messages) ======================= */
function captainSVG(k, sz) { const c = { hale: ['#2b3a55', '#e9c46a', '#c08552'], vos: ['#3d4a2a', '#d9d9d9', '#8d5524'], reyes: ['#1f3d3a', '#e0b04a', '#e0ac69'], kade: ['#4a2323', '#e9c46a', '#f1c27d'] }[k] || ['#333', '#ccc', '#c08552'];
  return '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 48 48"><circle cx="24" cy="24" r="23" fill="' + c[0] + '" stroke="#b8862d" stroke-width="2"/><circle cx="24" cy="28" r="10" fill="' + c[2] + '"/>'
    + '<path d="M11 21c3-9 23-9 26 0l-2 3H13z" fill="#15171a"/><rect x="11" y="21" width="26" height="4" rx="1" fill="#15171a"/><circle cx="24" cy="17" r="3" fill="' + c[1] + '"/><path d="M14 44c2-7 18-7 20 0" fill="#15171a"/>'
    + '<rect x="20" y="38" width="8" height="3" fill="' + c[1] + '"/><circle cx="20" cy="28" r="1.2" fill="#111"/><circle cx="28" cy="28" r="1.2" fill="#111"/></svg>'; }
const EMOTES = ['👍', '😂', '😡', '🔥', '💀', '🎯', '🫡', '🏴‍☠️'];
function showEmote(seat, e) { if (!EMOTES.includes(e)) return; const d = document.createElement('div'); d.className = 'emote'; d.textContent = e;
  const chip = $$('#chips .chip')[seat]; const r = chip ? chip.getBoundingClientRect() : { left: innerWidth / 2 - 20, top: innerHeight / 3, width: 40 };
  d.style.left = (r.left + r.width / 2 - 28) + 'px'; d.style.top = (r.top + 30) + 'px'; document.body.appendChild(d); SFX.notes([880], 'sine', 0.05, 0.06); setTimeout(() => d.remove(), 2200); }
const QUICK = ['Fire in the hole!', 'Nice shot', 'You are next', 'Truce?', 'Never!', 'Good game', 'Help!', 'Missed me!'];
const CHAT = {
  list: [], seen: new Set(), unread: 0, open: false, primed: false,
  reset() { this.list = []; this.seen = new Set(); this.unread = 0; this.primed = false; this.render(); this.badge(); },
  badge() { $('#unread').textContent = this.unread; $('#unread').classList.toggle('hide', !this.unread); },
  visible(m) { return m.to === 'all' || m.to === myId() || m.from === myId(); },
  add(m, announce) { if (m.kind === 'rtc') { if (!this.seen.has(m.id)) { this.seen.add(m.id); LIVE.sig(m); } return; } if (m.voice && Array.isArray(m.live) && m.live.includes(myId())) return; if (this.seen.has(m.id)) return; this.seen.add(m.id); if (!this.visible(m)) return;
    if (m.from !== myId() && !String(m.from).startsWith('bot')) { if (SAFE.hidden(m.from)) return; if (m.voice && !PC.voice()) return; if (!m.voice && PC.quickOnly() && !QUICK.includes(m.text) && !String(m.text).startsWith(':e:')) m = { ...m, text: '(message hidden by parent controls)', hidden: true }; } this.list.push(m); this.list.sort((a, b) => a.at - b.at); if (this.list.length > 60) this.list.shift();
    if (String(m.text).startsWith(':e:')) { showEmote(m.seat, m.text.slice(3)); this.render(); return; }
    if (announce && m.from !== myId()) { const pv = m.to !== 'all'; if (!this.open) { this.unread++; this.badge(); }
      if (m.voice) { toast((pv ? 'Private radio from ' : 'Radio: ') + m.name, pv ? '#ffd23f' : '#45e08a', 2500); RADIOFX.enqueue(m); }
      else { SFX.radio(); toast((pv ? 'Private from ' : '') + m.name + ': ' + m.text, pv ? '#ffd23f' : false, 3500);
        if (store.get('fr-tts') !== 'off' && !m.hidden) RADIOFX.enqueueTTS(m.name + ' says: ' + m.text); } }
    this.render(); },
  render() { const box = $('#msgs'); box.textContent = '';
    if (!this.list.length) box.appendChild(el('p', 'note', 'Radio is quiet. Hold the Talk button to send your voice to everyone or to one captain.'));
    this.list.forEach((m) => { const d = el('div', 'm' + (m.to !== 'all' ? ' pv' : ' bc')); d.style.setProperty('--c', FR.COLORS[m.seat] || '#888');
      const who = el('b', null, m.name); d.appendChild(who);
      if (m.voice) { d.appendChild(document.createTextNode(': voice message, ' + Math.round(m.dur || 1) + 's ')); const pb = el('button', 'vplay', 'Play'); pb.onclick = () => { audioOn(); RADIOFX.enqueue(m, true); }; d.appendChild(pb); }
      else d.appendChild(document.createTextNode(': ' + (String(m.text).startsWith(':e:') ? m.text.slice(3) : m.text)));
      d.appendChild(el('small', null, m.to === 'all' ? 'Broadcast' : m.from === myId() ? 'Private to ' + nameOf(m.to) : 'Private to you')); box.appendChild(d); });
    box.scrollTop = box.scrollHeight; },
  targets() { const sel = $('#chatTo'); const cur = sel.value; sel.textContent = ''; const o = el('option', null, 'Everyone (broadcast)'); o.value = 'all'; sel.appendChild(o);
    const G = latest; const ps = G ? G.players : mode === 'online' ? NET.roster : [];
    ps.forEach((p, i) => { if (i === me) return; const id = p.bot ? 'bot' + i : p.id; if (mode === 'online' && p.bot) return; const op = el('option', null, 'Private: ' + p.name); op.value = id; sel.appendChild(op); });
    if ([...sel.options].some((x) => x.value === cur)) sel.value = cur; },
  send(text) { text = String(text || '').trim().slice(0, 120); if (!text) return; if (PC.quickOnly() && !QUICK.includes(text) && !text.startsWith(':e:')) { toast('Only quick phrases are allowed'); return; } const to = $('#chatTo').value || 'all'; SFX.radio();
    if (mode === 'online') NET.send(to, text);
    else { this.add({ id: 'l' + Math.random(), from: myId(), name: PROF.p.name, seat: me, to, text, at: Date.now() }, false);
      const G = latest; if (!G) return; const targets = to === 'all' ? G.players.map((p, i) => i).filter((i) => i !== me && G.players[i].bot && G.players[i].alive) : [+to.replace('bot', '')];
      const seat = targets[Math.floor(Math.random() * targets.length)]; if (seat == null || !G.players[seat]) return;
      setTimeout(() => { const pr = botP(G.players[seat].name); const line = pr.reply[Math.floor(Math.random() * pr.reply.length)];
        this.add({ id: 'l' + Math.random(), from: 'bot' + seat, name: G.players[seat].name, seat, to: to === 'all' ? 'all' : myId(), text: line, at: Date.now() }, true); }, 1400); }
    $('#chatIn').value = ''; },
  sendVoice(b64, mime, dur, live) { const to = $('#chatTo').value || 'all';
    const m = { id: 'v' + Math.random(), from: myId(), name: PROF.p.name, seat: me, to, text: '(voice)', voice: b64, mime, dur, at: Date.now() };
    if (mode === 'online') NET.sendVoice(to, b64, mime, dur, live);
    else { this.add(m, false); toast('Radio check: this is how you sound to other captains', '#45e08a', 2500); RADIOFX.enqueue(m, true); } },
};

/* ---------- Navy radio: real voices through a ship's radio ---------- */
const RADIOFX = {
  q: [], busy: false,
  enqueue(m, force) { if (!SFX.ctx) return; this.q.push(m); this.next(); },
  enqueueTTS(text) { this.q.push({ tts: text }); this.next(); },
  async next() { if (this.busy || !this.q.length) return; this.busy = true; const m = this.q.shift();
    try { if (m.tts) await SFX.speak(m.tts); else await this.play(m); } catch (e) { toast('Could not play that radio message'); }
    this.busy = false; this.next(); },
  async play(m) {
    const c = SFX.ctx; if (!c) return; const bin = atob(m.voice); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const buf = await new Promise((res, rej) => c.decodeAudioData(u8.buffer, res, rej));
    const t = c.currentTime + 0.25;
    // squelch open: static burst + click
    SFX.panV = 0; if (!SFX.sample('crackle', { gain: 0.6, wet: 0, dur: 0.35 })) SFX.layer(t - 0.22, 'white', 'bandpass', 2200, 2200, 0, 0.005, 0.35, 0.18, 0.8, 0); SFX.tone(t - 0.05, 'square', 1450, 1450, 0, 0.002, 0.08, 0.05, 0);
    const src = c.createBufferSource(); src.buffer = buf;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 420; hp.Q.value = 0.8;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2900; lp.Q.value = 0.9;
    const mid = c.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = 1500; mid.gain.value = 6; mid.Q.value = 1;
    const ws = c.createWaveShaper(); const curve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 3.2) * 0.9; } ws.curve = curve;
    const pre = c.createGain(); pre.gain.value = 2.2; const comp = c.createDynamicsCompressor(); comp.threshold.value = -28; comp.ratio.value = 10;
    const out = c.createGain(); out.gain.value = 1.1;
    src.connect(hp); hp.connect(mid); mid.connect(pre); pre.connect(ws); ws.connect(lp); lp.connect(comp); comp.connect(out); out.connect(SFX.master);
    // radio hiss bed for the length of the transmission
    const hiss = SFX.src(true, 'pink'), hf = c.createBiquadFilter(), hg = c.createGain(); hf.type = 'bandpass'; hf.frequency.value = 2400; hf.Q.value = 0.6; hg.gain.value = 0.05;
    hiss.connect(hf); hf.connect(hg); hg.connect(SFX.master); hiss.start(t, Math.random() * 3); hiss.stop(t + buf.duration + 0.05);
    if (MUSIC.g) MUSIC.g.gain.setTargetAtTime(MUSIC.on ? 0.05 : 0, c.currentTime, 0.1);
    src.start(t); $('#onair').textContent = m.name + ' on the radio'; $('#onair').classList.remove('hide');
    await new Promise((r) => setTimeout(r, (buf.duration + 0.3) * 1000));
    // over: double "roger" beep and squelch tail
    const e = c.currentTime; SFX.tone(e, 'sine', 1200, 1200, 0, 0.003, 0.12, 0.07, 0); SFX.tone(e + 0.1, 'sine', 900, 900, 0, 0.003, 0.12, 0.08, 0);
    SFX.layer(e + 0.18, 'white', 'bandpass', 2200, 1800, 0.2, 0.005, 0.25, 0.22, 0.8, 0);
    if (MUSIC.g) MUSIC.g.gain.setTargetAtTime(MUSIC.on ? 0.2 : 0, c.currentTime + 0.4, 0.3);
    $('#onair').classList.add('hide'); await wait(450);
  },
};
/* ======================= LIVE VOICE: walkie-talkie between friends in private games (free, phone to phone) ======================= */
// Signalling rides on the game's own chat messages (kind 'rtc'), so no new database rules or paid servers are needed.
// Some mobile networks block direct phone-to-phone audio; then friends simply get the recorded radio clip instead.
const LIVE = { peers: new Map(), code: null, since: 0, track: null, stream: null, talking: false,
  ICE: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
  ok() { return !!(window.RTCPeerConnection && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && PC.voice(); },
  isFriend(id) { return (PROF.p.friends || []).some((f) => f.id === id); },
  // Called on every lobby or game update: connect to each friend in this private game, once.
  sync() { if (mode !== 'online' || !NET.code || !NET.doc || NET.doc.qm || !this.ok()) return; if (this.code !== NET.code) { this.stop(); this.code = NET.code; this.since = Date.now() - 5000; }
    (NET.roster || []).forEach((p) => { if (p.bot || p.id === BK.uid || !this.isFriend(p.id) || this.peers.has(p.id)) return; if (BK.uid < p.id) this.call(p.id); }); },
  mk(id) { const pc = new RTCPeerConnection({ iceServers: this.ICE }); const P = { pc, id, up: false, sid: Math.random().toString(36).slice(2, 9), audio: null, sender: null };
    const tr = pc.addTransceiver('audio', { direction: 'sendrecv' }); P.sender = tr.sender; if (this.track) P.sender.replaceTrack(this.track).catch(() => {});
    pc.ontrack = (e) => { const a = new Audio(); a.autoplay = true; a.srcObject = e.streams[0] || new MediaStream([e.track]); P.audio = a; a.play().catch(() => {}); };
    pc.onconnectionstatechange = () => { const st = pc.connectionState; P.up = st === 'connected'; if (st === 'connected') toast('🎙 Live radio linked with ' + this.nm(id), '#45e08a', 2200); if (st === 'failed') { this.drop(id); } };
    this.peers.set(id, P); return P; },
  nm(id) { const r = (NET.roster || []).find((p) => p.id === id); return r ? r.name : 'your friend'; },
  async gather(pc) { if (pc.iceGatheringState === 'complete') return; await new Promise((r) => { const t = setTimeout(r, 3500); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); r(); } }); }); },
  send(to, t, sid, sdp) { NET.msgs(NET.code).add({ from: BK.uid, to, kind: 'rtc', t, sid, sdp: String(sdp).slice(0, 9000), text: '', at: Date.now() }).catch(() => {}); },
  async call(id) { const P = this.mk(id); try { await P.pc.setLocalDescription(await P.pc.createOffer()); await this.gather(P.pc); this.send(id, 'offer', P.sid, P.pc.localDescription.sdp); } catch (e) { this.drop(id); } },
  async sig(m) { if (m.to !== BK.uid || (m.at | 0) < this.since || !this.isFriend(m.from) || !this.ok()) return;
    try { if (m.t === 'offer') { this.drop(m.from); const P = this.mk(m.from); P.sid = m.sid; await P.pc.setRemoteDescription({ type: 'offer', sdp: m.sdp }); await P.pc.setLocalDescription(await P.pc.createAnswer()); await this.gather(P.pc); this.send(m.from, 'answer', m.sid, P.pc.localDescription.sdp); }
      else if (m.t === 'answer') { const P = this.peers.get(m.from); if (P && P.sid === m.sid && !P.pc.currentRemoteDescription) await P.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }); } } catch (e) {} },
  live() { return [...this.peers.values()].filter((P) => P.up).map((P) => P.id); },
  // Push-to-talk: the microphone track is only switched on while the button is held.
  async talk(on) { if (on) { try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); this.track = this.stream.getAudioTracks()[0]; } catch (e) { return false; }
      this.peers.forEach((P) => P.sender && P.sender.replaceTrack(this.track).catch(() => {})); this.talking = true; return true; }
    // Let go of the button: hand the microphone back completely, so the phone's mic light goes off.
    this.peers.forEach((P) => P.sender && P.sender.replaceTrack(null).catch(() => {})); if (this.stream) this.stream.getTracks().forEach((t) => t.stop()); this.stream = null; this.track = null; this.talking = false; return true; },
  drop(id) { const P = this.peers.get(id); if (!P) return; try { P.pc.close(); } catch (e) {} if (P.audio) { P.audio.srcObject = null; } this.peers.delete(id); },
  stop() { [...this.peers.keys()].forEach((id) => this.drop(id)); if (this.stream) this.stream.getTracks().forEach((t) => t.stop()); this.stream = null; this.track = null; this.code = null; },
};

const VOICE = {
  rec: null, stream: null, chunks: [], t0: 0, timer: null,
  supported() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder); },
  async start() {
    if (this.rec) return; audioOn(); if (!PC.voice()) { toast('Voice radio is switched off in parent controls'); return; }
    if (!this.supported()) { toast('Voice radio needs the Fleet Royale app on a phone'); return; }
    try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { toast('Microphone permission is needed for voice radio'); return; }
    const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/mp4'].find((x) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(x)) || '';
    try { this.rec = new MediaRecorder(this.stream, mime ? { mimeType: mime, audioBitsPerSecond: 24000 } : { audioBitsPerSecond: 24000 }); } catch (e) { this.release(); toast('Recording is not supported here'); return; }
    this.chunks = []; this.rec.ondataavailable = (e) => { if (e.data && e.data.size) this.chunks.push(e.data); };
    if (LIVE.live().length) LIVE.talk(true);
    this.rec.start(); this.t0 = Date.now(); SFX.panV = 0; SFX.tone(SFX.ctx.currentTime, 'square', 1450, 1450, 0, 0.002, 0.06, 0.05, 0); buzz(25);
    $$('.ptt').forEach((b) => b.classList.add('rec')); $('#onair').textContent = LIVE.live().length ? '🎙 LIVE to ' + LIVE.live().map((id) => LIVE.nm(id)).join(', ') + (LIVE.live().length < (NET.roster || []).filter((p) => !p.bot).length - 1 ? ' · clip to the others' : '') : 'Transmitting… release to send'; $('#onair').classList.remove('hide');
    this.timer = setTimeout(() => this.stop(), 10000);
  },
  release() { if (this.stream) { this.stream.getTracks().forEach((t) => t.stop()); this.stream = null; } },
  async stop(cancel) {
    if (!this.rec) return; clearTimeout(this.timer); const rec = this.rec; this.rec = null;
    $$('.ptt').forEach((b) => b.classList.remove('rec')); $('#onair').classList.add('hide'); const liveTo = LIVE.live(); LIVE.talk(false);
    if (liveTo.length && mode === 'online' && liveTo.length >= (NET.roster || []).filter((p) => !p.bot).length - 1) { await new Promise((r) => { rec.onstop = r; try { rec.stop(); } catch (e) { r(); } }); this.release(); return; }
    this.liveTo = liveTo;
    await new Promise((r) => { rec.onstop = r; try { rec.stop(); } catch (e) { r(); } }); this.release();
    const dur = (Date.now() - this.t0) / 1000; if (cancel || dur < 0.5) { if (!cancel) toast('Hold the button while you talk'); return; }
    const blob = new Blob(this.chunks, { type: rec.mimeType || 'audio/webm' }); if (blob.size > 600000) { toast('That message was too long'); return; }
    const b64 = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1] || ''); fr.readAsDataURL(blob); });
    CHAT.sendVoice(b64, blob.type, Math.min(10, dur), this.liveTo); this.liveTo = null;
  },
};
function bindPTT(btn) {
  btn.addEventListener('pointerdown', (e) => { e.preventDefault(); btn.setPointerCapture(e.pointerId); VOICE.start(); });
  btn.addEventListener('pointerup', () => VOICE.stop()); btn.addEventListener('pointercancel', () => VOICE.stop(true));
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}
$$('.ptt').forEach(bindPTT);
const myId = () => (mode === 'online' ? BK.uid : 'you');
function nameOf(id) { const G = latest; const ps = G ? G.players : NET.roster; const i = ps.findIndex((p, j) => p.id === id || 'bot' + j === id); return i >= 0 ? ps[i].name : 'someone'; }
QUICK.forEach((q) => { const b = el('button', null, q); b.onclick = () => CHAT.send(q); $('#quick').appendChild(b); });
EMOTES.forEach((e) => { const b = el('button', 'emo', e); b.onclick = () => CHAT.send(':e:' + e); $('#emotes').appendChild(b); });
$('#btnChat').addEventListener('click', () => { audioOn(); CHAT.open = !CHAT.open; $('#chat').classList.toggle('hide', !CHAT.open); if (CHAT.open) { CHAT.unread = 0; CHAT.badge(); CHAT.targets(); CHAT.render(); } });
$('#chatClose').addEventListener('click', () => { CHAT.open = false; $('#chat').classList.add('hide'); });
$('#chatSend').addEventListener('click', () => CHAT.send($('#chatIn').value));
$('#chatIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') CHAT.send($('#chatIn').value); });

/* ======================= FLEET ORDERS (pre-battle) ======================= */
let prepCb = null, prepCtx = null;
function openPrep(n, pu, q, cb) { setTimeout(() => TUT.on('prep'), 400);
  prepCb = cb; prepCtx = { n, pu, q }; const p = PROF.p; META.ensureEco(p);
  ['home', 'lobby', 'over', 'friends', 'parent', 'campaign', 'settings', 'hotseat'].forEach((s) => $('#' + s).classList.add('hide')); $('#top').classList.add('hide'); $('#bottom').classList.add('hide');
  $('#prep').classList.remove('hide'); renderPrep();
}
function prepState() { const p = PROF.p, { n, pu } = prepCtx; const comp = p.comps[n]; const hp = comp.reduce((a, sid) => a + FR.CLASSES[FR.HULLS[sid].cls].len, 0);
  const classes = new Set(comp.map((sid) => FR.HULLS[sid].cls)); return { comp, hp, cap: FR.capFor(n), classes, lo: p.loadout.slice(0, pu) }; }
function renderPrep() {
  const p = PROF.p, { n, pu, q } = prepCtx, st = prepState();
  $('#prepRules').textContent = n + ' ships · max ' + st.cap + ' hull points · ' + pu + ' power-up' + (pu > 1 ? 's' : '') + ' · ' + q + '×' + q + ' sea';
  $('#hp').textContent = st.hp + ' / ' + st.cap + ' hull points'; $('#hp').style.color = st.hp > st.cap ? '#ff8a7a' : '#45e08a';
  const cc = $('#prepCap'); if (cc) { cc.textContent = ''; Object.entries(FR.CAPTAINS).forEach(([k, C]) => { const on = (p.captain || '') === k; const pic = el('span'); pic.innerHTML = captainSVG(k, 46);
    cc.appendChild(item({ title: C.n + ' · ' + C.a, sub: C.d, left: pic, tag: on ? 'commanding' : '', ok: on, on, onClick: () => { p.captain = on ? '' : k; SFX.click(); PROF.save(); renderPrep(); } })); }); }
  const dd = $('#prepDoc'); if (dd) { dd.textContent = ''; [['', 'None', 'No fleet class bonus.'], ...Object.entries(FR.DOCTRINES).map(([k, v]) => [k, v.n, v.d])].forEach(([k, nme, d]) => {
    const b = item({ title: nme, sub: d, tag: (p.doctrine || '') === k ? 'chosen' : '', ok: (p.doctrine || '') === k, on: (p.doctrine || '') === k, onClick: () => { p.doctrine = k; SFX.click(); PROF.save(); renderPrep(); } }); dd.appendChild(b); }); }
  const fl = $('#prepFleet'); fl.textContent = '';
  const owned = Object.keys(FR.HULLS).filter((sid) => p.ships[sid]).sort((a, b) => FR.CLS.indexOf(FR.HULLS[a].cls) - FR.CLS.indexOf(FR.HULLS[b].cls) || FR.HULLS[a].price - FR.HULLS[b].price);
  st.comp.forEach((sid, i) => { const row = el('div', 'it'); const h = FR.HULLS[sid], C = FR.CLASSES[h.cls];
    const sq = el('span', 'tagk', C.len + ' sq'); sq.style.minWidth = '46px'; sq.style.textAlign = 'center'; row.appendChild(sq);
    const sel = document.createElement('select'); sel.style.flex = '1'; sel.setAttribute('aria-label', 'Ship ' + (i + 1));
    owned.forEach((o) => { const H = FR.HULLS[o]; const opt = el('option', null, FR.CLASSES[H.cls].n + ' (' + FR.CLASSES[H.cls].len + ') · ' + H.n); opt.value = o; if (o === sid) opt.selected = true; sel.appendChild(opt); });
    sel.onchange = () => { p.comps[n][i] = sel.value; SFX.click(); PROF.save(); renderPrep(); };
    row.appendChild(sel); fl.appendChild(row); });
  const pl = $('#prepPU'); pl.textContent = '';
  $('#puc').textContent = st.lo.length + ' / ' + pu + ' chosen';
  const all = [...FR.SPECIALS.filter((w) => p.unlocked.weapons.includes(w)), ...Object.keys(p.planes).map((k) => 'p:' + k)];
  all.forEach((w) => { const W = winfo(w), r = FR.reqFor(w) || [], ok = !r.length || r.some((c) => st.classes.has(c)), on = st.lo.includes(w);
    const it = item({ title: W.n, sub: (isPlane(w) ? 'Aircraft · no energy · ' : FR.costOf(null, w) + ' energy · ') + 'needs ' + (FR.reqText(w) || 'nothing') + (ok ? '' : '. No ' + FR.reqText(w) + ' in your fleet!'), tag: on ? 'taking' : 'tap to take', ok: on && ok, on,
      onClick: () => { let lo = p.loadout.filter((x) => x !== w); if (!on) { lo = [w, ...lo.filter((x) => st.lo.includes(x))].slice(0, pu).concat(lo.filter((x) => !st.lo.includes(x))); } p.loadout = lo.slice(0, 4); SFX.click(); PROF.save(); renderPrep(); } });
    if (!ok) it.style.borderColor = '#ff8a7a'; pl.appendChild(it); });
  if (!all.length) pl.appendChild(el('p', 'note', 'Unlock power-ups in the Hangar.'));
  const bad = st.hp > st.cap ? 'Your fleet is over the hull-point limit. Swap a big ship for a smaller one.' : '';
  $('#prepErr').textContent = bad || (st.lo.some((w) => { const r = FR.reqFor(w); return r && !r.some((c) => st.classes.has(c)); }) ? 'Some power-ups need a ship you have not brought. They will not work.' : '');
  $('#prepGo').disabled = !!bad;
}
$('#prepGo').addEventListener('click', () => { audioOn(); SFX.click(); $('#prep').classList.add('hide'); const cb = prepCb; prepCb = null; cb && cb(); });
$('#prepBack').addEventListener('click', () => { $('#prep').classList.add('hide'); if (mode === 'online') { NET.leave(); } leaveGame(); });

/* ======================= SCREENS ======================= */
function show(id) { try { SFX.scene(id === 'home' ? 'home' : id == null ? 'battle' : SFX.sceneK); } catch (e) {} $('#prep').classList.add('hide'); ['home', 'lobby', 'over', 'friends', 'parent', 'campaign', 'settings', 'hotseat'].forEach((s) => $('#' + s).classList.toggle('hide', s !== id)); setTimeout(() => PRES.ping(), 0); if (id === 'home' && FRIENDS.cur && !FRIENDS.dismissed.has(FRIENDS.cur.id) && Date.now() - FRIENDS.cur.at < 15 * 60000) $('#invite').classList.remove('hide'); else if (id !== 'home') $('#invite').classList.add('hide'); const inGame = !id || id === 'over';
  $('#top').classList.toggle('hide', !inGame); $('#bottom').classList.toggle('hide', !inGame); $('#btnMenu').classList.toggle('hide', !inGame);
  $('#btnChat').classList.toggle('hide', !(inGame || id === 'lobby') || mode === 'home'); $('#btnPTT').classList.toggle('hide', !(inGame || id === 'lobby') || mode === 'home'); if (id === 'home') { $('#chat').classList.add('hide'); CHAT.open = false; } }
function myName() { return PROF.p.name || 'Captain'; }
/* ---------- Callsign: set once, renames cost gold ---------- */
const RENAME_COST = 1000; let renaming = false;
function renderName() {
  const p = PROF.p, inp = $('#name'), b = $('#btnName'); inp.value = p.name;
  if (!p.nameSet) { inp.readOnly = false; b.textContent = 'Save'; $('#nameNote').textContent = 'Choose carefully: you set your callsign once. Changing it later costs ' + RENAME_COST.toLocaleString() + ' gold.'; }
  else if (renaming) { inp.readOnly = false; b.textContent = 'Confirm'; $('#nameNote').textContent = 'Type your new callsign and confirm. Costs ' + RENAME_COST.toLocaleString() + ' gold. Friends will be told.'; }
  else { inp.readOnly = true; b.textContent = 'Rename'; $('#nameNote').textContent = 'Rename for ' + RENAME_COST.toLocaleString() + ' gold. Your friend code is ' + (p.tag || '…') + '.'; }
}
$('#btnName').addEventListener('click', () => {
  const p = PROF.p, inp = $('#name'); audioOn(); SFX.click();
  if (p.nameSet && !renaming) { if ((p.gold || 0) < RENAME_COST) { toast('A rename costs ' + RENAME_COST + ' gold'); return; } renaming = true; renderName(); inp.focus(); inp.select(); return; }
  const n = inp.value.replace(/\s+/g, ' ').trim().slice(0, 14);
  if (n.length < 2) { toast('Callsigns need at least 2 characters'); return; }
  if (n === p.name) { renaming = false; renderName(); return; }
  if (p.nameSet) { if ((p.gold || 0) < RENAME_COST) { toast('A rename costs ' + RENAME_COST + ' gold'); return; } p.gold -= RENAME_COST; (p.nameHist = p.nameHist || []).push(p.name); toast('Callsign changed to ' + n, '#ffd23f'); }
  else toast('Callsign saved: ' + n, '#45e08a');
  p.name = n; p.nameSet = true; renaming = false; store.set('fr-name', n); PROF.save(); renderName(); renderMe();
});
$('#name').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btnName').click(); });
$$('#gfx button').forEach((b) => { b.classList.toggle('on', (b.dataset.n === 'hi') === QUALITY.hi); b.addEventListener('click', () => { QUALITY.hi = b.dataset.n === 'hi'; store.set('fr-gfx', b.dataset.n);
  $$('#gfx button').forEach((q) => q.classList.toggle('on', q === b)); sunLight.castShadow = QUALITY.hi; setupComposer(); resize(); }); });
let botN = 3, botLvl = 1, seaQ = +(store.get('fr-sea') || 8), fleetN = +(store.get('fr-fleetn') || 4), puN = +(store.get('fr-pu') || 3);
const segBind = (sel, cur, keyName, set) => $$(sel + ' button').forEach((b) => { b.classList.toggle('on', +b.dataset.n === cur); b.addEventListener('click', () => { set(+b.dataset.n); store.set(keyName, b.dataset.n); $$(sel + ' button').forEach((q) => q.classList.toggle('on', q === b)); }); });
segBind('#fleetN', fleetN, 'fr-fleetn', (v) => (fleetN = v)); segBind('#puN', puN, 'fr-pu', (v) => (puN = v));
const SIZE_N = { 8: 'Quick 8×8', 10: 'Long 10×10', 12: 'Epic 12×12' };
$$('#seaSize button').forEach((b) => { b.classList.toggle('on', +b.dataset.n === seaQ); b.addEventListener('click', () => { seaQ = +b.dataset.n; store.set('fr-sea', seaQ); $$('#seaSize button').forEach((q) => q.classList.toggle('on', q === b)); }); });
const CB = { std: FR.COLORS.slice(), alt: ['#d55e00', '#0072b2', '#f0e442', '#cc79a7'], sym: ['●', '▲', '■', '◆'],
  on() { return store.get('fr-cb') === 'on'; },
  apply() { FR.COLORS.splice(0, 4, ...(this.on() ? this.alt : this.std)); flagSig = ''; buoySig = ''; document.body.classList.toggle('cb', this.on()); if (latest) { setZones(latest); renderHUD(latest); } else setZones(null, [{}, {}, {}, {}]); },
};
$$('#teamSel button').forEach((b) => { b.classList.toggle('on', b.dataset.n === (store.get('fr-teams') || 'off')); b.addEventListener('click', () => { store.set('fr-teams', b.dataset.n); $$('#teamSel button').forEach((q) => q.classList.toggle('on', q === b)); }); });
$$('#cbSel button').forEach((b) => { b.classList.toggle('on', b.dataset.n === (store.get('fr-cb') || 'off')); b.addEventListener('click', () => { store.set('fr-cb', b.dataset.n); $$('#cbSel button').forEach((q) => q.classList.toggle('on', q === b)); CB.apply(); }); });
$$('#langSel button').forEach((b) => { b.classList.toggle('on', b.dataset.n === ((window.I18N && I18N.lang) || 'en')); b.addEventListener('click', () => { if (window.I18N) I18N.set(b.dataset.n); $$('#langSel button').forEach((q) => q.classList.toggle('on', q === b)); }); });
$$('#callSel button').forEach((b) => { b.classList.toggle('on', b.dataset.n === (store.get('fr-callouts') || 'on')); b.addEventListener('click', () => { store.set('fr-callouts', b.dataset.n); $$('#callSel button').forEach((q) => q.classList.toggle('on', q === b)); if (b.dataset.n === 'on') { audioOn(); CALL.siren(); } }); });
$$('#mthemeSel button').forEach((b) => { b.classList.toggle('on', b.dataset.n === MUSIC.theme); b.addEventListener('click', () => { audioOn(); MUSIC.setTheme(b.dataset.n); if (!MUSIC.on) MUSIC.setOn(true); $$('#mthemeSel button').forEach((q) => q.classList.toggle('on', q === b)); }); });
$$('#sfxSel button').forEach((b) => { b.classList.toggle('on', b.dataset.n === SFX.pack); b.addEventListener('click', () => { audioOn(); SFX.pack = b.dataset.n; store.set('fr-sfxpack', b.dataset.n); $$('#sfxSel button').forEach((q) => q.classList.toggle('on', q === b)); SFX.boom(); }); });
$$('#hapSel button').forEach((b) => { b.classList.toggle('on', b.dataset.n === (HAP.on ? 'on' : 'off')); b.addEventListener('click', () => { HAP.on = b.dataset.n === 'on'; store.set('fr-hap', b.dataset.n); $$('#hapSel button').forEach((q) => q.classList.toggle('on', q === b)); HAP.hit('HEAVY'); }); });
$$('#kcSel button').forEach((b) => { b.classList.toggle('on', b.dataset.n === (KILLCAM.on ? 'on' : 'off')); b.addEventListener('click', () => { KILLCAM.on = b.dataset.n === 'on'; store.set('fr-killcam', b.dataset.n); $$('#kcSel button').forEach((q) => q.classList.toggle('on', q === b)); }); });
$$('#againSel button').forEach((b) => { b.classList.toggle('on', b.dataset.n === (store.get('fr-again') || 'on')); b.addEventListener('click', () => { store.set('fr-again', b.dataset.n); $$('#againSel button').forEach((q) => q.classList.toggle('on', q === b)); }); });
$$('#reefSel button').forEach((b) => { b.classList.toggle('on', b.dataset.n === (store.get('fr-reefs') || 'on')); b.addEventListener('click', () => { store.set('fr-reefs', b.dataset.n); $$('#reefSel button').forEach((q) => q.classList.toggle('on', q === b)); }); });
$$('#wxSel button').forEach((b) => { b.classList.toggle('on', b.dataset.n === (store.get('fr-wx') || 'dusk')); b.addEventListener('click', () => { store.set('fr-wx', b.dataset.n); $$('#wxSel button').forEach((q) => q.classList.toggle('on', q === b)); if (mode === 'home') WX.set(WX.pref()); }); });
$$('#botCount button').forEach((b) => b.addEventListener('click', () => { botN = +b.dataset.n; $$('#botCount button').forEach((q) => q.classList.toggle('on', q === b)); }));
$$('#botLvl button').forEach((b) => b.addEventListener('click', () => { botLvl = +b.dataset.n; $$('#botLvl button').forEach((q) => q.classList.toggle('on', q === b)); }));
const BOTNAMES = BOTS.map((b) => b.n);

function resetBoard() { try { BOSS.clear(); } catch (e) {} if (botTimer) { clearTimeout(botTimer); botTimer = null; } renderRocks([]); crateG.clear(); crateSig = ''; queue.length = 0; shown = null; latest = null; clearMarkers(); radarMarks.clear(); intelGroup.clear();
  shipMeshes.forEach((g) => shipGroup.remove(g)); shipMeshes.clear(); hideAim(); UI.weapon = 'fire'; placing = null; $('#toast').textContent = ''; CHAT.reset(); }
const randSkin = () => META.SKINS[Math.floor(Math.random() * META.SKINS.length)].id;
function botGear(lvl, n = 4, pu = 3) {
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const ships = FR.DEFAULT_COMP[n].map((std) => { const cls = FR.HULLS[std].cls; const opts = Object.keys(FR.HULLS).filter((h) => FR.HULLS[h].cls === cls);
    const sid = lvl === 0 || Math.random() < (lvl === 1 ? 0.6 : 0.25) ? std : pick(opts); return { sid, armor: lvl === 2 ? 1 : 0, stealth: 0, crew: lvl === 2 && Math.random() < 0.4 ? 1 : 0 }; });
  const classes = new Set(ships.map((u) => FR.HULLS[u.sid].cls));
  const mods = lvl === 0 ? [] : lvl === 1 ? [pick(['fuel', 'decoy', 'minefield', 'flak'])] : [pick(['sonar', 'reactor', 'gunnery']), pick(['flak', 'minefield', 'salvage'])];
  const want = lvl === 0 ? ['radar'] : lvl === 1 ? ['air', 'radar', 'depth', 'cluster', 'torpedo', 'p:dauntless'] : ['p:spirit', 'air', 'depth', 'cluster', 'thunder', 'p:poseidon', 'drone', 'torpedo'];
  const lo = want.filter((w) => { const r = FR.reqFor(w); return !r || r.some((c) => classes.has(c)); }).slice(0, pu);
  return { ships, mods, kit: lo.filter((w) => !w.startsWith('p:')), air: lo.filter((w) => w.startsWith('p:')).map((w) => ({ id: w.slice(2), lvl: lvl === 2 ? 2 : 1 })) };
}
const HEAT = { get() { try { return JSON.parse(store.get('fr-heat') || '{}'); } catch (e) { return {}; } },
  note(G) { if (!G || !G.players[me] || G.players[me].bot) return; const h = this.get(), [ox, oy] = FR.origin(me); G.players[me].fleet.forEach((s) => s.cells.forEach(([x, y]) => { const k = G.q + ':' + (x - ox) + ',' + (y - oy); h[k] = Math.min(60, (h[k] || 0) + 1); }));
    store.set('fr-heat', JSON.stringify(h)); },
  forQ(q) { const h = this.get(), o = {}; Object.keys(h).forEach((k) => { if (k.startsWith(q + ':')) o[k] = h[k]; }); return o; } };
function botPlayer(i, name, lvl, n = 4, pu = 3) { if (lvl >= 3) return { ...botPlayer0(i, name, 2, n, pu), lvl: 3, heat: HEAT.forQ(FR.Q) }; return botPlayer0(i, name, lvl, n, pu); }
function botPlayer0(i, name, lvl, n = 4, pu = 3) { return { captain: lvl ? ['hale', 'vos', 'reyes', 'kade'][Math.floor(Math.random() * 4)] : '', doctrine: lvl ? ['striker', 'ironclad', 'recon', 'raider'][Math.floor(Math.random() * 4)] : '', id: 'bot' + i, name, bot: true, lvl, skin: randSkin(), rank: 0, ...botGear(lvl, n, pu) }; }

function startLocal(tut) { const CM = tut && tut.camp != null ? CAMP[tut.camp] : null; if (CM) TUT.active = false; else if (tut !== true) { if (!PROF.p.tutDone && !((PROF.p.stats || {}).games > 0)) { TUT.active = true; TUT.seen = new Set(); } else TUT.active = false; }
  if (PC.timeUp()) { toast('Daily play time is used up. See you tomorrow, Captain!', '#ffd23f', 4000); return; }
  audioOn(); resetBoard(); mode = 'local'; me = 0;
  const names = [...BOTNAMES].sort(() => Math.random() - 0.5);
  const TEAMS = !CM && !TUT.active && store.get('fr-teams') === 'on';
  const T = TUT.active, n = CM ? CM.ships : T ? 3 : fleetN, pu = CM ? CM.pu : T ? 2 : puN, q = CM ? CM.q : T ? 8 : n >= 6 ? Math.max(seaQ, 10) : seaQ, nb = CM ? CM.bots.length : T ? 1 : TEAMS ? 3 : botN, lvl = T ? 0 : botLvl;
  if (CM) toast('Mission ' + (tut.camp + 1) + ': ' + CM.n, '#ffc53d', 3000);
  const rocks = !T && store.get('fr-reefs') !== 'off' ? FR.genRocks(q) : []; FR.setSize(q); renderRocks(rocks);
  openPrep(n, pu, q, () => {
  const si = PROF.seatInfo(n, pu);
  const players = [{ id: 'you', bot: false, ...si, name: myName() }, ...Array.from({ length: nb }, (_, i) => CM ? botPlayer(i + 1, CM.bots[i][0], CM.bots[i][1], n, pu) : botPlayer(i + 1, names[i], lvl, n, pu))];
  show(null);
  if (CM && CM.boss) { const bp = players[1]; bp.skin = 'leviathan'; bp.ships = FR.DEFAULT_COMP[n].map((std) => { const cls = FR.HULLS[std].cls; const opts = Object.keys(FR.HULLS).filter((h) => FR.HULLS[h].cls === cls && FR.HULLS[h].price); const sid = opts.length ? opts[Math.floor(Math.random() * opts.length)] : std; return { sid, armor: FR.HULLS[sid].armorMax || 1, stealth: 0, crew: 1 }; }); }
  startPlacement(players, (fleet) => { endPlacement(); players[0].fleet = fleet; const G = FR.newGame(players, Math.random, { q, n, pu, rocks, teams: TEAMS, hitAgain: store.get('fr-again') !== 'off' }); if (CM && CM.boss) { G.boss = 1; G.bossPh = 0; } if (TEAMS) toast('2 v 2: ' + players[3].name + ' is your ally', '#7fbf4a', 3500); G.wx = CM && CM.wx ? CM.wx : WX.pref(); G.diff = CM ? Math.max(...CM.bots.map((x) => x[1])) : lvl; if (CM) G.camp = tut.camp; viewAll(); UI.view = 'all'; receive(G); toast('Battle stations', true);
    setTimeout(() => { const s = 1 + Math.floor(Math.random() * nb); botSay(s, botP(players[s].name).start); }, 1500); }, q);
  });
}
$('#btnBots').addEventListener('click', startLocal);
$('#btnMenu').addEventListener('click', () => leaveGame());
function leaveGame() { try { BOSS.clear(); LIVE.stop(); } catch (e) {} if (evFx) applyEventFx(null, false); WX.set(WX.pref()); if (mode === 'online') { try { if (NET.code && NET.doc && NET.doc.status !== 'lobby') NET.seats(NET.code).doc(BK.uid).update({ left: true, again: false }).catch(() => {}); } catch (e) {} NET.leave(); } resetBoard(); mode = 'home'; setZones(null, [{}, {}, {}, {}]); show('home'); refreshRejoin(); showDemo(); MUSIC.setLevel(0);
  Object.assign(camGoal, { tx: 0, tz: 0, r: fitRadius(2 * B + 1) + 4, phi: 1.05 }); }
$('#btnHome').addEventListener('click', leaveGame);
$('#btnReplay').addEventListener('click', () => REPLAY.start());
$('#btnClip').addEventListener('click', () => CLIP.show()); $('#clipShare').addEventListener('click', () => CLIP.share()); $('#clipX').addEventListener('click', () => { $('#clipVid').pause(); $('#clipBox').classList.add('hide'); }); $('#rpStop').addEventListener('click', () => { if (WATCH.on) WATCH.stop(); else REPLAY.stop(); }); $('#rpFast').addEventListener('click', () => { REPLAY.fast = !REPLAY.fast; $('#rpFast').textContent = REPLAY.fast ? 'Normal speed' : 'Fast ×3'; });
$('#btnView').addEventListener('click', () => { show(null); viewAll(); });
$('#btnAgain').addEventListener('click', () => { if (latest && latest.puzzle) { PUZ.start(); return; } if (latest && latest.hot) { HOT.open(); return; } if (mode === 'local' && latest && latest.camp != null) { const c = latest.camp, nx = latest.winner === me && c + 1 < CAMP.length && c + 1 <= campDone() ? c + 1 : c; startLocal({ camp: nx }); } else if (mode === 'local') startLocal(); else if (mode === 'online') { SFX.click(); if (NET.leads()) NET.rematch(); else { NET.vote(); $('#btnAgain').disabled = true; $('#btnAgain').textContent = 'Waiting for the host…'; } } else leaveGame(); });

const iWon = (G) => G.winner === me || !!(G.teams && G.winTeam != null && G.teams[me] === G.winTeam);
function finishGame(G) { if (REPLAY.on || WATCH.on) return; if (mode === 'online') FCUP.report(G); CLIP.finish().then((b) => { $('#btnClip').classList.toggle('hide', !b); }); if (G.hot) { HOT.on = false; PROF.p.ach = PROF.p.ach || {}; PROF.p.ach.hot = (PROF.p.ach.hot | 0) + 1; PROF.save(); MEDAL.check(); setTimeout(() => { showOver(G, null); $('#oTitle').textContent = G.players[G.winner].name.toUpperCase() + ' WINS'; $('#oSub').textContent = 'Last fleet afloat. Pass-and-play games do not earn merit or gold.'; }, 1500); return; } if (G.puzzle) { PUZ.finish(G); setTimeout(() => { showOver(G, null); const ok = !G.players[1].alive; $('#oTitle').textContent = ok ? 'PUZZLE SOLVED' : 'OUT OF SHELLS'; $('#oSub').textContent = ok ? 'Solved in ' + G.players[0].shots + ' shells. Compare scores in Hangar > Leaderboard > Puzzle.' : 'Try again tomorrow, or practise now.'; }, 1500); return; } if (G.camp != null && G.winner === me && G.players[me] && !G.campPaid) { G.campPaid = true; const m = CAMP[G.camp], p = PROF.p, first = (p.camp | 0) === G.camp;
    if (first) p.camp = G.camp + 1; p.gold = (p.gold | 0) + (first ? m.gold : Math.round(m.gold / 4));
    if (first && m.skin && !p.unlocked.skins.includes(m.skin)) { p.unlocked.skins.push(m.skin); setTimeout(() => toast(m.boss ? 'The Leviathan is sunk! Leviathan slayer camo unlocked' : 'Campaign complete! Admiralty ensign camo unlocked', '#ffc53d', 5000), 3500); }
    PROF.save(); setTimeout(() => toast('Mission cleared: +' + (first ? m.gold : Math.round(m.gold / 4)) + ' gold', '#ffc53d', 3500), 1500); } if (TUT.active) setTimeout(() => TUT.on('end'), 2500);
  const P = G.players[me]; let rep = null;
  if (P && !P.bot) { const mult = mode === 'local' ? [0.7, 1, 1.3, 1.6][G.diff == null ? 1 : G.diff] : 1;
    const r = META.recordGame(PROF.p, G, me, mode === 'online', mult); if (!r.dup) { PROF.p = r.p; PROF.save(); rep = r; CUP.award(G, r); SEASON.award(G); PASS.add(r.total | 0); HEAT.note(G); try { CREW.award(G); } catch (e) {} MEDAL.check(); } }
  showOver(G, rep);
}
function showOver(G, rep) {
  const w = iWon(G); $('#oTitle').textContent = w ? 'VICTORY' : 'DEFEAT'; $('#oTitle').style.color = FR.COLORS[G.winner];
  $('#oSub').textContent = w ? 'Yours is the last fleet afloat.' : G.players[G.winner].name + ' rules the waves.';
  const st = $('#oStats'); st.textContent = '';
  G.players.map((p, i) => ({ p, i })).sort((a, b) => b.p.hits - a.p.hits).forEach(({ p, i }) => { const d = el('div'); const a = el('span', null, p.name); a.style.color = FR.COLORS[i];
    d.append(a, el('span', null, p.hits + ' hits · ' + (p.shots ? Math.round((100 * p.hits) / p.shots) : 0) + '% accuracy')); st.appendChild(d); });
  const mr = $('#merit'); mr.textContent = '';
  if (rep) {
    mr.appendChild(el('h3', null, 'Merit report  +' + rep.total));
    rep.lines.forEach(([n, v]) => { const d = el('div', 'ln'); d.append(el('span', null, n), el('b', null, '+' + v)); mr.appendChild(d); });
    const R = META.RANKS, r = rep.after, nx = R[r + 1]; const rk = el('div', 'rk'); const ins = el('span'); ins.innerHTML = META.insignia(r, 48); rk.appendChild(ins);
    const dv = el('div'); dv.appendChild(el('b', null, R[r].n)); const bar = el('span', 'xpbar'); const fill = el('i'); fill.style.width = (nx ? ((PROF.p.xp - R[r].xp) / (nx.xp - R[r].xp)) * 100 : 100) + '%'; bar.appendChild(fill); dv.appendChild(bar);
    dv.appendChild(el('small', 'note', nx ? (nx.xp - PROF.p.xp) + ' merit to ' + nx.n : 'Highest rank reached')); rk.appendChild(dv); mr.appendChild(rk);
    rep.unlocks.forEach((c) => { const u = el('div', 'unl'); if (c.reward.skin) u.appendChild(swatch(c.reward.skin, 108, 60));
      const t = c.reward.skin ? 'New camo: ' + META.skinById(c.reward.skin).n : c.reward.weapon ? 'New weapon: ' + FR.WEAPONS[c.reward.weapon].n : 'Upgrade: ' + FR.WEAPONS[c.reward.mk].n + ' Mk II';
      const tx = el('span'); tx.appendChild(el('b', null, t)); tx.appendChild(el('small', 'note', ' · ' + c.n)); u.appendChild(tx); mr.appendChild(u); });
    if (rep.goldLines) { mr.appendChild(el('h3', null, 'Pay  +' + rep.gold + ' gold'));
      rep.goldLines.forEach(([n, v]) => { const d = el('div', 'ln'); d.append(el('span', null, n), el('b', 'gold', String(v))); mr.appendChild(d); }); }
    if (rep.after > rep.before) { setTimeout(() => { toast('Promoted to ' + R[rep.after].n, '#ffc53d', 4000); SFX.win(); SFX.speak('Congratulations. You have been promoted to ' + R[rep.after].n); }, 600); }
    else if (rep.unlocks.length) setTimeout(() => SFX.notes([784, 988, 1175], 'triangle', 0.1, 0.18), 600);
  }
  $('#btnAgain').disabled = false; $('#btnAgain').textContent = mode === 'online' ? 'Rematch' : 'Play again'; if (mode === 'online') setTimeout(() => NET.overBtn(), 50);
  show('over');
}
function updateSkip() { const G = latest; const stale = mode === 'online' && NET.isHost && G && G.status === 'playing' && !G.players[G.turn].bot && G.turn !== me && Date.now() - G.turnAt > 75000;
  $('#btnSkip').classList.toggle('hide', !stale); }
setInterval(updateSkip, 5000);
$('#btnSkip').addEventListener('click', () => { const G = latest; if (!G) return; const r = FR.act(G, { type: 'skip', by: me }); if (r.ok) commit(r.G); });

/* ======================= ONLINE ======================= */
const CODECH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const QM_WAIT = 40000;
const NET = {
  code: null, isHost: false, unsub: [], doc: null, roster: [], inPlacement: false, started: false, seatDocs: null, wq: null, qmTimer: null,
  async init() {
    const ok = !!(BK.db && BK.uid);
    ['#btnHost', '#btnJoinShow', '#btnQuick'].forEach((s) => ($(s).disabled = !ok));
    $('#netNote').textContent = ok ? (BK.kind === 'claude' && BK.canWrite === false ? 'You can watch online games here, but hosting or joining needs Editor access from the owner.' : 'Online ready. Quick match pairs you with waiting captains; private games use a code.')
      : 'Online play is not set up on this device yet. Bot battles work anywhere.';
    refreshRejoin();
  },
  ref(c) { return BK.db.doc('games/' + c); },
  seats(c) { return BK.db.collection('games/' + c + '/seats'); },
  msgs(c) { return BK.db.collection('games/' + c + '/msgs'); },
  err(e) { const code = e && e.code; $('#homeErr').textContent = code === 'invalid_argument' || code === 'permission-denied' ? 'Could not save: this account is not allowed to write game data.' : 'Connection problem: ' + ((e && e.message) || code || 'try again'); },
  seat(extra) { return { ...PROF.seatInfo(), name: myName(), at: Date.now(), ready: false, fleet: null, ...extra }; },
  async host(qm) {
    if (PC.timeUp()) { toast('Daily play time is used up. See you tomorrow, Captain!', '#ffd23f', 4000); return; }
    audioOn(); $('#homeErr').textContent = '';
    try {
      let code; for (let i = 0; i < 6; i++) { code = Array.from({ length: 5 }, () => CODECH[Math.floor(Math.random() * CODECH.length)]).join(''); const s = await this.ref(code).get(); if (!s.exists) break; }
      this.code = code; this.isHost = true;
      const roster = [{ id: BK.uid, bot: false, ...PROF.seatInfo(), name: myName() }];
      await this.ref(code).set({ code, host: BK.uid, status: 'lobby', roster, G: null, created: Date.now(), qm: !!qm, q: qm ? 8 : fleetN >= 6 ? Math.max(seaQ, 10) : seaQ, n: qm ? 4 : fleetN, pu: qm ? 3 : puN });
      await this.seats(code).doc(BK.uid).set(this.seat());
      this.enter();
    } catch (e) { this.err(e); }
  },
  async quick() {
    if (PC.timeUp() || PC.s.str === 'off') { toast(PC.timeUp() ? 'Daily play time is used up' : 'Quick match is off in parent controls', '#ffd23f'); return; }
    audioOn(); $('#homeErr').textContent = ''; $('#netNote').textContent = 'Searching for captains…';
    try {
      const q = await BK.db.collection('games').where('qm', '==', true).limit(20).get(); const now = Date.now();
      const open = q.docs.map((d) => d.data()).filter((d) => d.status === 'lobby' && now - d.created < QM_WAIT - 5000 && (d.roster || []).length < 4 && !(d.roster || []).some((p) => p.id === BK.uid));
      if (open.length) return this.join(open[0].code);
      return this.host(true);
    } catch (e) { this.err(e); }
  },
  async join(code) {
    if (PC.timeUp()) { toast('Daily play time is used up. See you tomorrow, Captain!', '#ffd23f', 4000); return; }
    audioOn(); $('#homeErr').textContent = ''; code = (code || '').toUpperCase().trim();
    if (code.length !== 5) { $('#homeErr').textContent = 'Enter the 5-letter code.'; return; }
    try {
      const s = await this.ref(code).get(); if (!s.exists) { $('#homeErr').textContent = 'No game with that code.'; return; }
      const d = s.data(); const inRoster = (d.roster || []).some((p) => p.id === BK.uid);
      if (d.status !== 'lobby' && !inRoster) { $('#homeErr').textContent = 'That battle has already started.'; return; }
      this.code = code; this.isHost = d.host === BK.uid;
      if (!inRoster || d.status === 'lobby') await this.seats(code).doc(BK.uid).set(this.seat());
      this.enter();
    } catch (e) { this.err(e); }
  },
  enter() {
    resetBoard(); mode = 'online'; store.set('fr-code', this.code); $('#lCode').textContent = this.code; show('lobby');
    const timer = setTimeout(() => { $('#lNote').textContent = 'Still connecting…'; }, 10000);
    this.unsub.push(this.ref(this.code).onSnapshot((s) => { clearTimeout(timer); if (!s.exists) { toast('The game was closed'); leaveGame(); return; } this.onGame(s.data()); }, (e) => { clearTimeout(timer); this.err(e); }));
    this.unsub.push(this.seats(this.code).onSnapshot((q) => { this.seatDocs = q.docs.map((d) => ({ id: d.id, ...d.data() })); setTimeout(() => this.hostTick(), 0); this.overBtn(); }, () => {}));
    this.unsub.push(this.msgs(this.code).orderBy('at', 'desc').limit(30).onSnapshot((q) => {
      const first = !CHAT.primed; CHAT.primed = true;
      q.docs.slice().reverse().forEach((d) => CHAT.add({ id: d.id, ...d.data() }, !first)); }, () => {}));
    this.qmTimer = setInterval(() => this.qmTick(), 1000);
  },
  qmTick() { const d = this.doc; if (!d || !d.qm || d.status !== 'lobby') return; const left = Math.max(0, Math.ceil((QM_WAIT - (Date.now() - d.created)) / 1000));
    $('#lNote').textContent = 'Quick match: battle starts in ' + left + 's. Empty seats get Veteran bots.';
    if (this.isHost && left === 0 && !this.started) { const names = BOTNAMES.filter((n) => !d.roster.some((p) => p.name === n)); const r = d.roster.slice();
      while (r.length < 4) r.push(botPlayer(r.length, names.shift() || 'Bot', 1));
      this.write({ roster: r, status: 'placing', G: null, qm: false, rocks: store.get('fr-reefs') !== 'off' ? FR.genRocks(this.doc.q || 8) : [] }); } },
  onGame(d) {
    this.doc = d; this.roster = d.roster || []; if (d.host) this.isHost = d.host === BK.uid; setTimeout(() => { try { LIVE.sync(); } catch (e) {} }, 0); me = this.roster.findIndex((p) => p.id === BK.uid);
    if (d.status === 'lobby') { this.inPlacement = false; this.drawLobby(d); return; }
    if (me < 0) { toast('The lobby was full'); leaveGame(); return; }
    if (d.status === 'placing') {
      if (!this.inPlacement) { this.inPlacement = true; this.started = false; resetBoardKeepChat(); show(null); FR.setSize(d.q || 8); setBoard(d.q || 8); renderRocks(d.rocks || []); openPrep(d.n || 4, d.pu || 3, d.q || 8, () => { this.myGear = PROF.seatInfo(d.n || 4, d.pu || 3); const ros = this.roster.map((p) => ({ ...p })); ros[me] = { ...ros[me], ...this.myGear }; show(null); startPlacement(ros, (fleet) => this.ready(fleet), d.q || 8); }); }
      setTimeout(() => this.hostTick(), 0);
      return;
    }
    if (d.G && d.status === 'playing' && this.lastGid !== d.G.gid) { this.lastGid = d.G.gid; FRIENDS.noteRecent(d.roster.filter((p) => !p.bot && p.id !== BK.uid)); }
    if (d.G) { if (placing) { endPlacement(); UI.view = 'all'; viewAll(); toast('Battle stations', true); } if (!$('#lobby').classList.contains('hide')) show(null); this.inPlacement = false; receive(d.G); }
  },
  drawLobby(d) {
    if ($('#friends').classList.contains('hide')) show('lobby'); else FRIENDS.render(); const ul = $('#lPlayers'); ul.textContent = '';
    this.roster.forEach((p, i) => { const li = el('li'); li.style.setProperty('--c', FR.COLORS[i]); const ins = el('span'); ins.style.flex = 'none'; ins.innerHTML = p.bot ? '' : META.insignia(p.rank | 0, 30); li.appendChild(ins);
      const n = el('span', null, p.name + (p.id === BK.uid ? ' (you)' : '')); n.style.cursor = 'pointer'; n.onclick = () => PCARD.open({ id: p.id || 'bot' + i, name: p.name, bot: p.bot, lvl: p.lvl, rank: p.rank }); li.appendChild(n);
      li.appendChild(el('small', null, p.bot ? 'bot' : p.id === d.host ? 'host · ' + META.RANKS[p.rank | 0].n : META.RANKS[p.rank | 0].n));
      if (this.isHost && p.bot) { const b = el('button', null, 'Remove'); b.onclick = () => this.write({ roster: this.roster.filter((q) => q !== p) }); li.appendChild(b); } ul.appendChild(li); });
    $('#hostCtl').classList.toggle('hide', !this.isHost); $('#btnStart').classList.toggle('hide', !this.isHost); $('#btnAddBot').disabled = this.roster.length >= 4; $('#btnStart').disabled = this.roster.length < 2;
    $('#btnFair').textContent = 'Fair fight: ' + (d.stock ? 'on' : 'off'); $('#btnSize').classList.toggle('hide', !this.isHost); $('#btnSize').textContent = 'Sea: ' + SIZE_N[d.q || 8];
    $('#hostRules').classList.toggle('hide', !this.isHost); $('#btnFleetN').textContent = 'Fleet: ' + (d.n || 4) + ' ships'; $('#btnPU').textContent = 'Power-ups: ' + (d.pu || 3);
    if (!d.qm) $('#lNote').textContent = 'Sea: ' + SIZE_N[d.q || 8] + ', ' + (d.n || 4) + ' ships, ' + (d.pu || 3) + ' power-ups. ' + (d.stock ? 'Fair fight is on: everyone sails stock ships with no modules. ' : '') + (this.isHost ? (this.roster.length < 2 ? 'Waiting for at least one more captain, or add a bot.' : 'Up to 4 fleets. Start when your crew is in.') : 'Waiting for the host to start…');
    CHAT.targets();
  },
  write(patch) { const code = this.code;
    this.wq = (this.wq || Promise.resolve()).then(() => code && this.ref(code).update(patch)).catch((e) => { this.err(e); toast('Could not sync that move'); }); return this.wq; },
  async hostTick() {
    const d = this.doc; if (!d) return;
    if (d.status === 'lobby' && this.seatDocs && this.isHost) {
      const humans = this.seatDocs.slice().sort((a, b) => (a.id === d.host ? -1 : b.id === d.host ? 1 : a.at - b.at))
        .map((s) => ({ id: s.id, name: String(s.name || 'Captain').slice(0, 14), bot: false, rank: s.rank | 0, skin: String(s.skin || 'standard'), kit: FR.cleanKit(s.kit), mk: s.mk || {}, ships: Array.isArray(s.ships) ? s.ships.slice(0, 4) : null, mods: FR.cleanMods(s.mods), air: Array.isArray(s.air) ? s.air.slice(0, 3) : [] }));
      const bots = (d.roster || []).filter((p) => p.bot); const roster = [...humans, ...bots].slice(0, 4);
      if (JSON.stringify(roster) !== JSON.stringify(d.roster)) await this.write({ roster });
    }
    if (d.status === 'placing' && this.seatDocs) {
      const humans = d.roster.filter((p) => !p.bot); const seats = Object.fromEntries(this.seatDocs.map((s) => [s.id, s]));
      const n = d.n || 4, pu = d.pu || 3; const allReady = humans.every((p) => { const s = seats[p.id]; return s && s.ready; });
      if (allReady && !this.isHost && !this.startWait) { this.startWait = setTimeout(() => { this.startWait = null; this.hostTick(); }, 4000 + Math.random() * 3000); return; } // give the host a few seconds first
      if (allReady && !this.started) { this.started = true; try { FR.setSize(d.q || 8); FR.setRocks(d.rocks || []);
        const G = FR.newGame(d.roster.map((p) => (p.bot ? { ...p, ...botGear(p.lvl, n, pu), fleet: null } : { ...p, ships: seats[p.id].ships, kit: seats[p.id].kit, air: seats[p.id].air, mods: seats[p.id].mods, doctrine: seats[p.id].doctrine || '', captain: seats[p.id].captain || '', flag: seats[p.id].flag, fleet: seats[p.id].fleet })), Math.random, { stock: !!d.stock, q: d.q || 8, n, pu, rocks: d.rocks || [], teams: store.get('fr-teams') === 'on' && d.roster.length === 4, hitAgain: d.again !== false }); G.wx = WX.pref();
        const ref = this.ref(this.code); const ok = await BK.db.runTransaction(async (t) => { const cur = await t.get(ref); const v = cur.data(); if (!v || v.status !== 'placing') return false; t.update(ref, NEST.enc({ status: 'playing', G })); return true; });
        if (!ok) this.started = false; } catch (e) { this.started = false; this.err(e); toast('Could not start the battle: ' + String((e && e.message) || e).slice(0, 80)); CRASH.send('hoststart: ' + (e && e.message), e && e.stack); setTimeout(() => this.hostTick(), 3000); } }
    }
  },
  addBot() { const used = new Set(this.roster.map((p) => p.name)); const n = BOTNAMES.find((b) => !used.has(b)) || 'Bot'; if (this.roster.length < 4) this.write({ roster: [...this.roster, botPlayer(Date.now(), n, botLvl)] }); },
  start() { if (this.roster.length >= 2) { this.started = false; this.write({ status: 'placing', G: null, qm: false, again: store.get('fr-again') !== 'off', rocks: store.get('fr-reefs') !== 'off' ? FR.genRocks(this.doc.q || 8) : [] }); } },
  async ready(fleet) { try { await this.seats(this.code).doc(BK.uid).set({ ...this.seat({ ready: true, fleet }), ...(this.myGear || {}), fleet, ready: true, name: this.roster[me].name }); $('#bSub').textContent = 'Waiting for the other captains…'; }
    catch (e) { this.err(e); toast('Could not send your fleet'); placing.locked = false; $('#pReady').disabled = false; $('#pReady').textContent = 'READY'; } },
  push(G) { this.write({ G, status: G.status }); },
  sendVoice(to, b64, mime, dur, live) { if (!this.code) return; this.msgs(this.code).add({ from: BK.uid, name: (this.roster[me] || {}).name || PROF.p.name, seat: me, to, text: '(voice)', voice: b64, mime: String(mime).slice(0, 40), dur, live: live && live.length ? live : null, at: Date.now() }).catch(() => toast('Radio message not sent')); },
  send(to, text, asName, asSeat) { if (!this.code) return; this.msgs(this.code).add({ from: BK.uid, name: asName || (this.roster[me] || {}).name || PROF.p.name, seat: asSeat != null ? asSeat : me, to, text: String(text).slice(0, 120), at: Date.now() }).catch(() => toast('Message not sent')); },
  seatOf(id) { return (this.seatDocs || []).find((x) => x.id === id) || {}; },
  // Who runs the rematch: the host, or the first captain still here if the host left.
  leads() { const d = this.doc; if (!d) return false; if (this.isHost) return true; const hostGone = this.seatOf(d.host).left; if (!hostGone) return false;
    const stay = this.roster.filter((p) => !p.bot && !this.seatOf(p.id).left); return stay.length && stay[0].id === BK.uid; },
  votes() { const hs = this.roster.filter((p) => !p.bot && !this.seatOf(p.id).left); return { n: hs.filter((p) => p.id === BK.uid ? true : this.seatOf(p.id).again).length, of: hs.length }; },
  vote() { this.seats(this.code).doc(BK.uid).update({ again: true }).catch(() => {}); },
  overBtn() { if ($('#over').classList.contains('hide') || mode !== 'online' || !this.doc || this.doc.status !== 'over' && !(latest && latest.status === 'over')) return;
    const b = $('#btnAgain'), v = this.votes(); if (this.leads()) { b.disabled = false; b.textContent = 'Rematch · ' + v.n + '/' + v.of + ' ready'; }
    else { const mine = this.seatOf(BK.uid).again; b.disabled = !!mine; b.textContent = mine ? 'Waiting for ' + (this.seatOf(this.doc.host).left ? 'the others' : 'the host') + '… (' + v.n + '/' + v.of + ')' : 'Rematch'; } },
  async rematch() { const gone = new Set(this.roster.filter((p) => !p.bot && this.seatOf(p.id).left).map((p) => p.id)); const roster = this.roster.filter((p) => !gone.has(p.id));
    if (roster.length < 2) { toast('Everyone else has left. Add a bot or host a new game.', '#ffd23f', 3500); return; }
    const humans = roster.filter((p) => !p.bot);
    for (const h of humans) { try { await this.seats(this.code).doc(h.id).update({ ready: false, fleet: null, again: false }); } catch (e) {} }
    this.inPlacement = false; this.started = false; this.write({ roster, host: this.isHost ? this.doc.host : BK.uid, status: 'placing', G: null, rocks: store.get('fr-reefs') !== 'off' ? FR.genRocks(this.doc.q || 8) : [] }); },
  leave() { this.unsub.forEach((u) => { try { u(); } catch (e) {} }); this.unsub = []; clearInterval(this.qmTimer); this.doc = null; this.code = null; this.isHost = false; this.inPlacement = false; this.seatDocs = null; this.started = false; },
};
function resetBoardKeepChat() { const l = CHAT.list, s = CHAT.seen, p = CHAT.primed; resetBoard(); CHAT.list = l; CHAT.seen = s; CHAT.primed = p; CHAT.render(); }
function refreshRejoin() { const c = store.get('fr-code'); const b = $('#btnRejoin'); b.classList.toggle('hide', !(c && BK.db && BK.uid)); b.textContent = 'Rejoin game ' + (c || ''); }
$('#btnRejoin').addEventListener('click', () => NET.join(store.get('fr-code')));
$('#btnHost').addEventListener('click', () => NET.host(false));
$('#btnQuick').addEventListener('click', () => NET.quick());
$('#btnJoinShow').addEventListener('click', () => { $('#joinRow').classList.toggle('hide'); $('#joinCode').focus(); });
$('#btnJoin').addEventListener('click', () => NET.join($('#joinCode').value));
$('#joinCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') NET.join($('#joinCode').value); });
$('#btnAddBot').addEventListener('click', () => NET.addBot());
$('#btnFleetN').addEventListener('click', () => { if (!NET.doc) return; NET.write({ n: { 3: 4, 4: 5, 5: 6, 6: 3 }[NET.doc.n || 4] }); });
$('#btnPU').addEventListener('click', () => { if (!NET.doc) return; NET.write({ pu: { 1: 2, 2: 3, 3: 4, 4: 1 }[NET.doc.pu || 3] }); });
$('#btnSize').addEventListener('click', () => { if (!NET.doc) return; const n = { 8: 10, 10: 12, 12: 8 }[NET.doc.q || 8]; NET.write({ q: n }); });
$('#btnFair').addEventListener('click', () => { if (NET.doc) NET.write({ stock: !NET.doc.stock }); });
$('#btnStart').addEventListener('click', () => NET.start());
$('#btnLeave').addEventListener('click', () => { store.del('fr-code'); leaveGame(); });

/* ======================= FRIENDS & PRESENCE ======================= */
const PRES = {
  last: 0, where() { return mode === 'online' && NET.doc ? (NET.doc.status === 'lobby' ? { st: 'lobby', code: NET.code } : { st: 'battle', code: NET.code }) : mode === 'local' ? { st: 'bots' } : { st: 'home' }; },
  ping(force) { if (!BK.db || !BK.uid) return; const w = JSON.stringify(this.where()); if (!force && w === this.lw && Date.now() - this.last < 55000) return;
    this.lw = w; this.last = Date.now(); BK.db.doc('profiles/' + BK.uid).update({ seen: Date.now(), where: JSON.parse(w), name: PROF.p.name || 'Captain', tag: PROF.p.tag || '' }).catch(() => {}); },
};
setInterval(() => PRES.ping(true), 60000);
/* ======================= FAMILY CUP: a knockout bracket for you and your friends ======================= */
const FCUP = { code: store.get('fr-cup') || '', d: null, unsub: null, pick: new Set(),
  ref(c) { return BK.db.collection('games').doc('CUP-' + c); },
  rnd5() { return Array.from({ length: 5 }, () => CODECH[Math.floor(Math.random() * CODECH.length)]).join(''); },
  pair(ids) { return ids.reduce((a, id, i) => (i % 2 ? (a[a.length - 1].b = id, a) : [...a, { a: id, b: null, w: null, g: this.rnd5() }]), []); },
  async create() { const ids = [BK.uid, ...this.pick]; if (ids.length !== 4 && ids.length !== 8) { toast('Pick 3 or 7 friends for a 4 or 8 captain cup', '#ffd23f', 3000); return; }
    const names = {}; names[BK.uid] = myName(); PROF.p.friends.forEach((f) => { if (this.pick.has(f.id)) names[f.id] = f.name; });
    const sh = ids.slice().sort(() => Math.random() - 0.5); const code = this.rnd5();
    try { await this.ref(code).set(NEST.enc({ type: 'cup', status: 'cup', code, host: BK.uid, names, size: ids.length, rounds: [this.pair(sh)], champ: null, created: Date.now() })); this.follow(code); this.pick.clear();
      toast('Family Cup ' + code + ' created. Send the code to your friends: Friends > Family Cup > Open cup', '#45e08a', 5000); try { navigator.clipboard.writeText('Join my Fleet Royale Family Cup! Open Friends > Family Cup and enter code ' + code); } catch (e) {} } catch (e) { toast('Could not create the cup. Check your connection', '#ff6b6b'); } },
  follow(code) { code = String(code || '').toUpperCase().trim(); if (code.length !== 5) { toast('Cup codes have 5 letters'); return; } if (this.unsub) this.unsub(); this.code = code; store.set('fr-cup', code);
    this.unsub = this.ref(code).onSnapshot((s) => { this.d = s.exists ? s.data() : null; if (!this.d) { toast('No cup with that code'); this.leave(); return; } this.render(); this.award(); }, () => {}); },
  leave() { if (this.unsub) this.unsub(); this.unsub = null; this.code = ''; this.d = null; store.set('fr-cup', ''); this.render(); },
  nm(id) { return (this.d && this.d.names && this.d.names[id]) || 'Captain'; },
  // Play a match: whoever arrives first hosts the private 1 v 1 game with the match's own code, the other joins it.
  async play(r, i) { const m = this.d.rounds[r][i]; if (!m || m.w || !m.b) return; const ref = NET.ref(m.g); let mine = false;
    try { await BK.db.runTransaction(async (t) => { const s = await t.get(ref); if (s.exists) return; mine = true;
        t.set(ref, NEST.enc({ code: m.g, host: BK.uid, status: 'lobby', roster: [{ id: BK.uid, bot: false, ...PROF.seatInfo(), name: myName() }], G: null, created: Date.now(), qm: false, q: 8, n: 4, pu: 3, cup: { code: this.code, r, i } })); });
      if (mine) { NET.code = m.g; NET.isHost = true; await NET.seats(m.g).doc(BK.uid).set(NET.seat()); NET.enter(); toast('Waiting for ' + this.nm(m.a === BK.uid ? m.b : m.a) + ' to join the match', '#ffc53d', 3500); }
      else NET.join(m.g); } catch (e) { toast('Could not open the match. Check your connection', '#ff6b6b'); } },
  // Called when an online battle ends. The winner is written once; when a round is complete the next round is drawn.
  async report(G) { const c = NET.doc && NET.doc.cup; if (!c || G.winner == null) return; const wid = (G.players[G.winner] || {}).id; if (!wid) return;
    try { await BK.db.runTransaction(async (t) => { const ref = this.ref(c.code), s = await t.get(ref); if (!s.exists) return; const d = s.data(); const m = d.rounds[c.r] && d.rounds[c.r][c.i]; if (!m || m.w) return; m.w = wid;
        const R = d.rounds[c.r]; if (R.every((x) => x.w)) { if (R.length === 1) { d.champ = R[0].w; d.status = 'cupdone'; } else d.rounds.push(this.pair(R.map((x) => x.w))); }
        t.update(ref, NEST.enc({ rounds: d.rounds, champ: d.champ || null, status: d.status })); }); } catch (e) {} },
  award() { const d = this.d; if (!d || !d.champ || d.champ !== BK.uid) return; const got = (PROF.p.cups = PROF.p.cups || []); if (got.includes(d.code)) return;
    got.push(d.code); PROF.p.gold = (PROF.p.gold | 0) + 1000; PROF.save(); toast('🏆 You won the Family Cup! +1000 gold and a trophy', '#ffc53d', 5000); SFX.win(); },
  render() { const box = $('#cupBox'); if (!box) return; box.textContent = ''; const d = this.d;
    if (!d) { box.appendChild(el('p', 'note', 'Run a knockout cup for your family and friends: 4 or 8 captains, one-on-one battles, winners go through. The champion earns a trophy and 1000 gold.'));
      const fs = PROF.p.friends || []; if (fs.length < 3) box.appendChild(el('p', 'note', 'Add at least 3 friends to start a cup.'));
      else { fs.forEach((f) => { const r = el('label', 'cuppick'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = this.pick.has(f.id); cb.onchange = () => { cb.checked ? this.pick.add(f.id) : this.pick.delete(f.id); go.textContent = 'Create cup (' + (this.pick.size + 1) + ' captains)'; }; r.appendChild(cb); r.appendChild(el('span', null, f.name)); box.appendChild(r); });
        const go = el('button', 'btn pri', 'Create cup (' + (this.pick.size + 1) + ' captains)'); go.onclick = () => this.create(); box.appendChild(go); }
      const row = el('div', 'row'); const inp = el('input'); inp.maxLength = 5; inp.placeholder = 'Cup code'; inp.style.textTransform = 'uppercase'; const jb = el('button', 'btn', 'Open cup'); jb.onclick = () => this.follow(inp.value); row.appendChild(inp); row.appendChild(jb); box.appendChild(row); return; }
    box.appendChild(el('p', 'note', 'Family Cup ' + d.code + (d.champ ? ' · Champion: 🏆 ' + this.nm(d.champ) : ' · Round ' + d.rounds.length + ' of ' + Math.log2(d.size))));
    const names = ['Final', 'Semi-finals', 'Quarter-finals']; d.rounds.forEach((R, r) => { const left = Math.log2(d.size) - r - 1; box.appendChild(el('h4', 'cupr', names[left] || 'Round ' + (r + 1)));
      R.forEach((m, i) => { const it = el('div', 'cupm'); const side = (id) => { const sp = el('span', m.w ? (m.w === id ? 'cw' : 'cl') : null, this.nm(id) + (id === BK.uid ? ' (you)' : '')); return sp; };
        it.appendChild(side(m.a)); it.appendChild(el('i', null, 'vs')); it.appendChild(side(m.b));
        if (!m.w && (m.a === BK.uid || m.b === BK.uid)) { const b = el('button', 'buy', 'Play match'); b.onclick = () => this.play(r, i); it.appendChild(b); } box.appendChild(it); }); });
    const lv = el('button', 'btn', d.champ ? 'Close cup' : 'Leave cup view'); lv.onclick = () => this.leave(); box.appendChild(lv); },
};
if (FCUP.code) setTimeout(() => { try { if (BK.db) FCUP.follow(FCUP.code); } catch (e) {} }, 4000);

const FRIENDS = {
  subs: new Map(), live: {}, invUnsub: null, dismissed: new Set(JSON.parse(store.get('fr-inv-x') || '[]')),
  online(d) { return d && Date.now() - (d.seen || 0) < 150000; },
  start() { if (!BK.db || !BK.uid) return; PROF.p.friends.forEach((f) => this.watch(f.id)); this.listenInvites(); this.count(); },
  watch(id) { if (this.subs.has(id) || this.subs.size >= 40) return;
    this.subs.set(id, BK.db.doc('profiles/' + id).onSnapshot((s) => { const d = s.exists ? s.data() : null; this.live[id] = d;
      const f = PROF.p.friends.find((x) => x.id === id);
      if (f && d && d.name && d.name !== f.name) { toast(f.name + ' is now known as ' + String(d.name).slice(0, 14), '#ffd23f', 4000); f.name = String(d.name).slice(0, 14); PROF.save(); }
      this.count(); if (!$('#friends').classList.contains('hide')) this.render(); }, () => {})); },
  count() { const n = PROF.p.friends.filter((f) => this.online(this.live[f.id])).length; $('#btnFriends').textContent = 'Friends' + (PROF.p.friends.length ? ' · ' + n + ' online' : ''); },
  async add(code) {
    $('#frErr').textContent = ''; code = String(code || '').toUpperCase().trim();
    if (!BK.db) { $('#frErr').textContent = 'Friends need online play.'; return; }
    if (code.length !== 6) { $('#frErr').textContent = 'Friend codes have 6 characters.'; return; }
    if (code === PROF.p.tag) { $('#frErr').textContent = 'That is your own code.'; return; }
    try { const q = await BK.db.collection('profiles').where('tag', '==', code).limit(1).get();
      if (q.empty) { $('#frErr').textContent = 'No captain has that code.'; return; }
      const d = q.docs[0]; this.addId(d.id, (d.data() || {}).name); $('#frCode').value = ''; } catch (e) { $('#frErr').textContent = 'Could not reach the server. Try again.'; }
  },
  addId(id, name) { if (id === BK.uid || PROF.p.friends.some((f) => f.id === id)) return; if (PROF.p.friends.length >= 40) { toast('Friend list is full'); return; }
    PROF.p.friends.push({ id, name: String(name || 'Captain').slice(0, 14) }); PROF.save(); this.watch(id); SFX.notes([784, 988], 'triangle', 0.07, 0.12); toast('Added ' + String(name || 'captain').slice(0, 14) + ' as a friend', '#45e08a'); this.render(); this.count(); },
  remove(id) { PROF.p.friends = PROF.p.friends.filter((f) => f.id !== id); const u = this.subs.get(id); if (u) { u(); this.subs.delete(id); } PROF.save(); this.render(); this.count(); },
  noteRecent(ps) { const r = PROF.p.recent; ps.forEach((p) => { const i = r.findIndex((x) => x.id === p.id); if (i >= 0) r.splice(i, 1); r.unshift({ id: p.id, name: p.name, at: Date.now() }); }); PROF.p.recent = r.slice(0, 12); PROF.save(); },
  ago(t) { const m = Math.round((Date.now() - (t || 0)) / 60000); return !t ? 'not seen yet' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' days ago'; },
  render() {
    $('#myCode').textContent = PROF.p.tag || '------'; const box = $('#frList'); box.textContent = '';
    const fs = PROF.p.friends.slice().sort((a, b) => (this.online(this.live[b.id]) ? 1 : 0) - (this.online(this.live[a.id]) ? 1 : 0));
    const inLobby = mode === 'online' && NET.doc && NET.doc.status === 'lobby';
    if (inLobby) { box.appendChild(el('p', 'note', 'Tap Invite next to a friend. Offline friends get the invite when they open the game. Or share your game code ' + NET.code + ' in WhatsApp.'));
      const sh = el('button', 'btn pri', 'Share game code ' + NET.code); sh.onclick = () => shareCode(); box.appendChild(sh); }
    if (!fs.length) box.appendChild(el('p', 'note', 'No friends yet. Swap friend codes, or add captains you have battled below.'));
    fs.forEach((f) => { const d = this.live[f.id], on = this.online(d), w = (d && d.where) || {};
      const status = !on ? 'Offline · last seen ' + this.ago(d && d.seen) : w.st === 'lobby' ? 'In a lobby, ready to join' : w.st === 'battle' ? 'In an online battle' : w.st === 'bots' ? 'Battling bots' : 'Online in port';
      const dot = el('span'); dot.style.cssText = 'width:12px;height:12px;border-radius:50%;flex:none;background:' + (on ? '#45e08a' : '#55606c') + (on ? ';box-shadow:0 0 8px #45e08a' : '');
      const it = item({ title: f.name + (d ? ' · ' + META.RANKS[META.rankOf(+d.xp || 0)].n : ''), sub: status, left: dot });
      const acts = el('div', 'acts');
      if (on && w.st === 'battle' && w.code && mode === 'home') { const b = el('button', 'buy', 'Watch'); b.onclick = () => WATCH.start(w.code, f.name); acts.appendChild(b); }
      if (on && w.st === 'lobby' && w.code && mode !== 'online') { const b = el('button', 'buy', 'Join'); b.onclick = () => { $('#friends').classList.add('hide'); NET.join(w.code); }; acts.appendChild(b); }
      if (mode === 'online' && NET.doc && NET.doc.status === 'lobby') { const b = el('button', 'buy', 'Invite'); b.onclick = () => { this.invite(f); b.disabled = true; b.textContent = 'Sent'; }; acts.appendChild(b); }
      const cd = el('button', null, 'Card'); cd.onclick = () => PCARD.open({ id: f.id, name: f.name, rank: d ? META.rankOf(+d.xp || 0) : 0 }); acts.appendChild(cd);
      const rm = el('button', null, 'Remove'); rm.onclick = () => this.remove(f.id); acts.appendChild(rm);
      it.querySelector('.tx').appendChild(acts); box.appendChild(it); });
    const bl = $('#frBlocked'); bl.textContent = ''; const bs = SAFE.blocked(); $('#frBlockedH').classList.toggle('hide', !bs.length);
    bs.forEach((b) => { const it = item({ title: b.name, sub: 'Blocked: no messages or invites' }); const u = el('button', 'buy', 'Unblock'); u.style.justifySelf = 'start'; u.style.marginTop = '6px'; u.onclick = () => { SAFE.unblock(b.id); this.render(); }; it.querySelector('.tx').appendChild(u); bl.appendChild(it); });
    const rb = $('#frRecent'); rb.textContent = ''; const rec = PROF.p.recent.filter((r) => !PROF.p.friends.some((f) => f.id === r.id));
    if (!rec.length) rb.appendChild(el('p', 'note', 'Captains from your online battles appear here.'));
    rec.forEach((r) => { const it = item({ title: r.name, sub: 'Battled ' + this.ago(r.at) }); const b = el('button', 'buy', 'Add friend'); b.style.justifySelf = 'start'; b.style.marginTop = '6px'; b.onclick = () => this.addId(r.id, r.name); it.querySelector('.tx').appendChild(b); rb.appendChild(it); });
  },
  invite(f) { BK.db.collection('invites').add({ from: BK.uid, fromName: PROF.p.name, to: f.id, code: NET.code, at: Date.now() }).then(() => toast('Invite sent to ' + f.name, '#45e08a')).catch(() => toast('Invite not sent')); },
  listenInvites() { if (this.invUnsub) return;
    this.invUnsub = BK.db.collection('invites').where('to', '==', BK.uid).limit(20).onSnapshot((q) => {
      const fresh = q.docs.map((d) => ({ id: d.id, ...d.data() })).filter((v) => Date.now() - v.at < 15 * 60000 && !this.dismissed.has(v.id) && !SAFE.isBlocked(v.from) && (PC.s.inv !== 'friends' || PROF.p.friends.some((f) => f.id === v.from))).sort((a, b) => b.at - a.at)[0];
      if (!fresh) { $('#invite').classList.add('hide'); return; }
      this.cur = fresh; $('#invT').textContent = String(fresh.fromName || 'A friend').slice(0, 14) + ' invites you to battle'; $('#invS').textContent = 'Game code ' + String(fresh.code).slice(0, 5);
      $('#invite').classList.toggle('hide', mode !== 'home'); if (fresh.id !== this.lastTold) { this.lastTold = fresh.id; if (document.hidden) NOTIF.send('Battle invite', String(fresh.fromName || 'A friend').slice(0, 14) + ' invites you to battle', 'inv' + fresh.id); SFX.radio(); toast(String(fresh.fromName || 'A friend').slice(0, 14) + ' invites you to battle', '#45e08a', 4000); buzz([80, 60, 80]); } }, () => {}); },
  dismiss() { if (!this.cur) return; this.dismissed.add(this.cur.id); store.set('fr-inv-x', JSON.stringify([...this.dismissed].slice(-50))); $('#invite').classList.add('hide'); },
};
$('#btnInvFr').addEventListener('click', () => { show('friends'); FRIENDS.render(); });
$('#btnFriends').addEventListener('click', () => { audioOn(); show('friends'); FRIENDS.render(); CLAN.render(); FCUP.render(); });
async function shareCode() { const code = NET.code, txt = 'Join my Fleet Royale battle! Open the game, tap Join with code and enter ' + code;
  try { const Sh = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.Share; if (Sh) { await Sh.share({ title: 'Fleet Royale battle', text: txt, dialogTitle: 'Invite your crew' }); return; } } catch (e) {}
  try { if (navigator.share) { await navigator.share({ title: 'Fleet Royale battle', text: txt }); return; } } catch (e) { return; }
  try { await navigator.clipboard.writeText(txt); toast('Invite copied. Paste it in WhatsApp', '#45e08a'); } catch (e) { toast('Game code: ' + code, '#ffc53d', 4000); } }
$('#btnInvFr').addEventListener('click', () => { audioOn(); SFX.click(); if (!(mode === 'online' && NET.code)) return; show('friends'); FRIENDS.render(); CLAN.render(); FCUP.render(); });
$('#btnFrClose').addEventListener('click', () => { show(mode === 'online' && NET.doc && NET.doc.status === 'lobby' ? 'lobby' : 'home'); });
$('#btnFrAdd').addEventListener('click', () => FRIENDS.add($('#frCode').value));
$('#frCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') FRIENDS.add($('#frCode').value); });
$('#btnInvJoin').addEventListener('click', () => { const c = FRIENDS.cur; if (!c) return; FRIENDS.dismiss(); NET.join(c.code); });
$('#btnInvX').addEventListener('click', () => FRIENDS.dismiss());

/* ======================= CREW: a named officer per ship class who levels up with every battle ======================= */
const CREW = { STEPS: [0, 5, 15, 30, 50], NAMES: { carrier: 'Bosun Botha', battleship: 'Gunner Naidoo', cruiser: 'Lt. van Wyk', destroyer: 'Chief Dlamini', submarine: 'Sparks Mokoena', patrol: 'Cox Pillay' },
  ICON: { carrier: '✈', battleship: '💥', cruiser: '📡', destroyer: '⚓', submarine: '🌊', patrol: '🚤' },
  xp(c) { return ((PROF.p.crewxp || {})[c]) | 0; }, lvl(c) { const x = this.xp(c); let l = 1; this.STEPS.forEach((t, i) => { if (x >= t) l = i + 1; }); return l; },
  perk(l) { return ['Fresh recruits', 'Drilled crew: veteran badge', 'Damage control: repairs one hit every battle (free crew upgrade)', 'Prize crew: +5% gold from every battle', 'Legendary: gold chevron on the ship'][l - 1]; },
  award(G) { const P = G && G.players[me]; if (!P || P.bot || G.puzzle || G.hot) return; const won = iWon(G), x = (PROF.p.crewxp = PROF.p.crewxp || {}), ups = [];
    P.fleet.forEach((sh, i) => { const c = sh.cls; if (!this.NAMES[c]) return; const before = this.lvl(c); const alive = !G.sunk.some((z) => z.p === me && z.i === i); x[c] = (x[c] | 0) + 1 + (alive ? 1 : 0) + (won ? 1 : 0); if (this.lvl(c) > before) ups.push(c); });
    const vets = Object.keys(this.NAMES).filter((c) => this.lvl(c) >= 4).length; if (vets) { const bonus = Math.round(40 * 0.05 * vets * 5); PROF.p.gold = (PROF.p.gold | 0) + bonus; }
    PROF.save(); ups.forEach((c, k) => setTimeout(() => { toast(this.NAMES[c] + ' reached crew level ' + this.lvl(c) + ': ' + this.perk(this.lvl(c)), '#45e08a', 4200); SFX.ok(); }, 6000 + k * 4500)); },
  render(body) { body.appendChild(el('p', 'note', 'Every battle trains the crews of the ships you take: +1 for sailing, +1 if the ship survives, +1 for a win. Level 3 gives that class a free damage-control team, level 4 earns extra gold, level 5 shows a gold chevron.'));
    Object.keys(this.NAMES).forEach((c) => { const l = this.lvl(c), x = this.xp(c), nx = this.STEPS[l]; const ic = el('span', 'medic'); ic.textContent = this.ICON[c]; ic.style.fontSize = '26px';
      body.appendChild(item({ title: this.NAMES[c] + ' · ' + c[0].toUpperCase() + c.slice(1), sub: 'Level ' + l + ' · ' + this.perk(l) + (nx != null ? ' · ' + x + ' / ' + nx + ' XP to level ' + (l + 1) : ' · max level'), left: ic, prog: nx != null ? x / nx : null, tag: 'Lv ' + l, ok: l >= 5 })); }); },
};

/* ======================= MEDALS (achievements wall) ======================= */
const MEDAL = { seen: '',
  list() { const L = [], T = (pre, nm, d, val, goals, names) => goals.forEach((g, i) => L.push({ id: pre + g, n: names[i], d: g === 1 ? d.replace('#', 1).replace(/(battles|ships|puzzles|truces|carriers|fleets)\b/, (w) => w.slice(0, -1)) : d.replace('#', g), g, val }));
    const st = (k) => (p) => (p.stats || {})[k] | 0, ac = (k) => (p) => ((p.ach || {})[k]) | 0;
    T('w', 'Victories', 'Win # battles', st('wins'), [1, 5, 10, 25, 50, 100, 250], ['First Blood', 'Sea Wolf', 'Ten Down', 'Silver Anchor', 'Gold Anchor', 'Centurion', 'Lord of the Seas']);
    T('g', 'Battles', 'Fight # battles', st('games'), [1, 10, 50, 100, 500], ['Recruit', 'Sailor', 'Seasoned', 'Old Salt', 'Lifer']);
    T('s', 'Sinkings', 'Sink # enemy ships', st('sinks'), [1, 10, 50, 100, 500], ['Ship Sinker', 'Wreck Maker', 'Graveyard Keeper', 'Davy Jones', 'Kraken']);
    T('h', 'Hits', 'Land # hits', st('hits'), [50, 250, 1000], ['Sharpshooter', 'Gunnery Chief', 'Thousand Guns']);
    T('o', 'Online', 'Win # online battles against real captains', st('onlineWins'), [1, 10, 50], ['Duelist', 'Ace of the Fleet', 'Online Legend']);
    T('f', 'Flawless', 'Win # battles without losing a ship', st('flawless'), [1, 10], ['Untouchable', 'Ghost Fleet']);
    T('k', 'Streak', 'Reach a # win streak', st('bestStreak'), [3, 5, 10], ['Hot Streak', 'Unstoppable', 'Invincible Armada']);
    T('a', 'Accuracy', 'Win # battles with 50% accuracy or better', st('accWins'), [1, 10], ['Eagle Eye', 'Deadeye']);
    T('b', 'Big battles', 'Win # battles against 3 enemies', st('bigWins'), [1, 10], ['Last One Standing', 'Royale King']);
    T('m', 'Multi-kill', 'Knock out # fleets in one battle', st('maxKills'), [2, 3], ['Double Trouble', 'Clean Sweep']);
    T('c', 'Carriers', 'Sink # carriers', st('carriers'), [1, 25], ['Flat-top Hunter', 'Carrier Killer']);
    T('r', 'Radar', 'Find # ships with radar', st('radarFinds'), [10, 100], ['Sonar Ears', 'All-Seeing']);
    T('rk', 'Rank', 'Reach rank # on the ladder', (p) => META.rankOf(p.xp | 0) + 1, [5, 10, 15, META.RANKS.length], ['Petty Officer', 'Officer', 'Captain at Last', 'Fleet Admiral']);
    T('cp', 'Campaign', 'Complete # campaign missions', (p) => p.camp | 0, [5, 10], ['Admiralty Orders', 'War Hero']);
    T('pz', 'Puzzle', 'Play # daily puzzles', (p) => Object.keys(p).filter((k) => k.startsWith('pz_')).length, [1, 7, 30], ['Puzzler', 'Week of Wits', 'Puzzle Master']);
    T('ps', 'Puzzle solved', 'Solve # daily puzzles', (p) => Object.keys(p).filter((k) => k.startsWith('pz_') && p[k] >= 70).length, [1, 10], ['Code Breaker', 'Enigma']);
    T('bp', 'Battle pass', 'Reach battle pass tier #', () => PASS.tier(), [10, 30], ['Pass Holder', 'Season Legend']);
    T('sk', 'Camo', 'Own # camos', (p) => ((p.unlocked || {}).skins || []).length, [5, 10], ['Painter', 'Camo Collector']);
    T('cl', 'Clan', 'Join # clan', (p) => (p.clan && p.clan.name ? 1 : 0), [1], ['Band of Brothers']);
    T('hp', 'Pass and play', 'Play # pass-and-play battles', ac('hot'), [1, 10], ['Couch Captain', 'Family Admiral']);
    T('ab', 'Abilities', 'Use your captain ability # times', ac('ability'), [10, 100], ['Special Orders', 'Master Tactician']);
    T('cr', 'Crates', 'Salvage # supply crates', ac('crate'), [5, 50], ['Scavenger', 'Quartermaster']);
    T('pt', 'Truces', 'Sign # truces', ac('pact'), [1, 10], ['Diplomat', 'Peacemaker']);
    T('ag', 'Hit again', 'Earn # extra shots by hitting', ac('again'), [25, 250], ['Chain Gun', 'Relentless']);
    return L; },
  earned(p = PROF.p) { return this.list().filter((m) => (m.val(p) || 0) >= m.g); },
  note(G) { if (!G || !G.last || REPLAY.on || WATCH.on || G.puzzle) return; const k = G.gid + '/' + G.round + '/' + G.turn + '/' + G.last.length + '/' + (G.log || []).length; if (k === this.seen) return; this.seen = k;
    const a = (PROF.p.ach = PROF.p.ach || {}); let ch = false; const inc = (f) => { a[f] = (a[f] | 0) + 1; ch = true; };
    G.last.forEach((e) => { if (e.by === me && e.t === 'salvage') inc('crate'); if (e.by === me && e.t === 'again') inc('again'); if (e.t === 'pact' && (e.a === me || e.b === me)) inc('pact'); if (e.by === me && e.t === 'ability') inc('ability'); });
    if (ch) { PROF.save(); this.check(); } },
  check() { const p = PROF.p, have = new Set(p.medals || []), now = this.earned(p).map((m) => m.id), fresh = now.filter((id) => !have.has(id)); if (!fresh.length) return;
    p.medals = now; PROF.save(); const L = this.list(); fresh.slice(0, 3).forEach((id, i) => setTimeout(() => { toast('Medal earned: ' + L.find((m) => m.id === id).n, '#ffc53d', 3500); SFX.click(); }, 5200 + i * 3700)); },
  svg(on) { return '<svg viewBox="0 0 40 40" width="34" height="34"><path d="M12 2h6l2 10-6 0zM22 2h6l-2 10-6 0z" fill="' + (on ? '#b8382e' : '#555') + '"/><circle cx="20" cy="25" r="11" fill="' + (on ? '#e0b04a' : '#3a3a33') + '" stroke="' + (on ? '#8a6420' : '#2a2a24') + '" stroke-width="2"/><path d="M20 18l2 4.5 5 .5-3.8 3.3 1.1 4.9L20 28.7l-4.3 2.5 1.1-4.9L13 23l5-.5z" fill="' + (on ? '#fff3c4' : '#555') + '"/></svg>'; },
  render(body) { const p = PROF.p, L = this.list(), got = L.filter((m) => (m.val(p) || 0) >= m.g).length; this.check();
    body.appendChild(el('p', 'note', got + ' of ' + L.length + ' medals earned. Medals show on your captain card for everyone to see.'));
    const pb = el('div', 'pbar'); const i = el('i'); i.style.width = Math.round(100 * got / L.length) + '%'; pb.appendChild(i); body.appendChild(pb);
    L.map((m) => ({ m, v: m.val(p) || 0 })).sort((x, y) => (y.v >= y.m.g) - (x.v >= x.m.g) || (y.v / y.m.g) - (x.v / x.m.g)).forEach(({ m, v }) => { const on = v >= m.g, ic = el('span', 'medic'); ic.innerHTML = this.svg(on);
      body.appendChild(item({ title: m.n, sub: m.d + (on ? '' : ' · ' + Math.min(v, m.g) + ' / ' + m.g), left: ic, prog: on ? null : Math.min(1, v / m.g), tag: on ? 'Earned' : null, ok: on, lock: !on })); }); },
};

/* ======================= PASS AND PLAY (several captains, one phone) ======================= */
const HOT = { on: false, names: [], cur: -1,
  open() { audioOn(); show('hotseat'); this.render(); },
  render() { const n = +((($$('#hotN button.on')[0] || {}).dataset || {}).n || 2), box = $('#hotNames'); const old = [...box.querySelectorAll('input')].map((i) => i.value); box.textContent = '';
    for (let i = 0; i < n; i++) { const inp = el('input'); inp.maxLength = 14; inp.placeholder = 'Captain ' + (i + 1); inp.value = old[i] || (i === 0 ? myName() : ''); inp.style.borderLeft = '6px solid ' + FR.COLORS[i]; box.appendChild(inp); } },
  curtain(name, color, sub) { return new Promise((res) => { $('#hcT').textContent = 'Pass the phone to ' + name; $('#hcT').style.color = color; $('#hcS').textContent = sub || 'Everyone else, look away!'; $('#hotCurtain').classList.remove('hide');
    $('#hcGo').onclick = () => { $('#hotCurtain').classList.add('hide'); SFX.click(); res(); }; }); },
  async start() { const names = [...$$('#hotNames input')].map((i, k) => (i.value.trim() || 'Captain ' + (k + 1)).slice(0, 14)); this.names = names; this.on = true;
    resetBoard(); mode = 'local'; TUT.active = false; const n = fleetN, pu = puN, q = n >= 6 ? Math.max(seaQ, 10) : seaQ; const rocks = store.get('fr-reefs') !== 'off' ? FR.genRocks(q) : []; FR.setSize(q); renderRocks(rocks);
    const kits = [['air', 'radar', 'torpedo', 'cluster'], ['air', 'radar', 'torpedo', 'cluster'], ['air', 'radar', 'torpedo', 'cluster'], ['air', 'radar', 'torpedo', 'cluster']];
    const players = names.map((nm, i) => ({ id: 'hot' + i, bot: false, name: nm, skin: i === 0 ? PROF.p.skin : randSkin(), ships: FR.DEFAULT_COMP[n].map((sid) => ({ sid })), kit: kits[i].slice(0, pu), air: [], mods: [] }));
    show(null);
    for (let i = 0; i < players.length; i++) { await this.curtain(players[i].name, FR.COLORS[i], 'Time to hide your fleet. Everyone else, look away!'); me = i;
      const fleet = await new Promise((res) => startPlacement(players, (f) => { endPlacement(); res(f); }, q)); players[i].fleet = fleet; shipMeshes.forEach((g) => shipGroup.remove(g)); shipMeshes.clear(); }
    const G = FR.newGame(players, Math.random, { q, n, pu, rocks, hitAgain: store.get('fr-again') !== 'off' }); G.hot = true; G.wx = WX.pref(); G.diff = 1;
    me = G.turn; this.cur = G.turn; await this.curtain(players[G.turn].name, FR.COLORS[G.turn], 'You fire first. Everyone else, look away!'); viewAll(); UI.view = 'all'; receive(G); toast('Battle stations', true); },
  async check(G) { if (!G || !G.hot || G.status !== 'playing' || G.turn === this.cur) return false; this.cur = G.turn; const P = G.players[G.turn];
    await wait(900); shipMeshes.forEach((g) => shipGroup.remove(g)); shipMeshes.clear(); await this.curtain(P.name, FR.COLORS[G.turn], 'Your turn. Everyone else, look away!'); me = G.turn; fullSync(G); renderHUD(G); return true; },
};
$('#btnHot').addEventListener('click', () => HOT.open());
function howTo() { audioOn(); const v = $('#howV'); $('#howto').classList.remove('hide'); try { MUSIC.setOn && MUSIC.on && (howTo.m = true, MUSIC.setOn(false)); } catch (e) {} v.currentTime = 0; v.play().catch(() => {}); }
$('#btnHowTo').addEventListener('click', howTo);
$('#howX').addEventListener('click', () => { const v = $('#howV'); v.pause(); $('#howto').classList.add('hide'); if (howTo.m) { howTo.m = false; MUSIC.setOn(true); } });
$('#howV').addEventListener('ended', () => $('#howX').click());
$$('#hotN button').forEach((b) => b.addEventListener('click', () => { $$('#hotN button').forEach((q) => q.classList.toggle('on', q === b)); HOT.render(); }));
$('#hotGo').addEventListener('click', () => HOT.start()); $('#hotX').addEventListener('click', () => show('home'));

/* ======================= BOSS: the Leviathan (campaign mission 11) ======================= */
const BOSS = { g: null, ph: 0,
  hp(G) { const P = G.players[G.boss]; let t = 0, h = 0; P.fleet.forEach((sh) => sh.cells.forEach(([x, y]) => { t++; const r = G.shots[FR.key(x, y)]; if (r && r.r === 'h') h++; })); return t ? 1 - h / t : 0; },
  // A giant decorative dreadnought looming behind the boss's waters. It never reveals the real fleet.
  build(G) { if (this.g || !G || G.boss == null) return; const src = MODELS.lib.simple_battleship; const g = new THREE.Group();
    if (src) { const m = src.clone(true); m.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color && o.material.color.lerp(new THREE.Color(0x3a1010), 0.6); } }); m.scale.setScalar(10); m.position.y = -0.45; g.add(m); }
    else { const b = buildShip('battleship', 4, 0xff3030, 'leviathan', 'arsenal'); b.scale.setScalar(3.2); g.add(b); }
    const c = zoneCenter(G.boss); const out = c.clone().setY(0).normalize(); g.position.set(c.x + out.x * (B * 0.5 + 6), 0, c.z + out.z * (B * 0.5 + 6)); g.rotation.y = Math.atan2(-out.z, out.x) + Math.PI / 2; g.userData.base = { x: g.position.x, z: g.position.z }; g.userData.L = 10; g.userData.boss = true;
    shipGroup.add(g); this.g = g; this.ph = G.bossPh | 0; $('#bossBar').classList.remove('hide'); },
  clear() { if (this.g) { shipGroup.remove(this.g); this.g = null; } $('#bossBar').classList.add('hide'); },
  fire() { if (!this.g) return; const p = this.g.localToWorld(V(rand(-3, 3), 3, 0)); flash(p, 6); explodeMuzzle(p); SFX.at(p).cannon(true); shake = Math.max(shake, 0.2); },
  tick(G) { if (!G || G.boss == null || REPLAY.on) { if (this.g && (!G || G.boss == null)) this.clear(); return; } this.build(G); const hp = this.hp(G);
    $('#bossFill').style.width = Math.round(hp * 100) + '%'; $('#bossFill').style.background = hp > 0.66 ? '#e0b04a' : hp > 0.33 ? '#ff7a2f' : '#ff3d2e';
    const want = hp <= 0.33 ? 2 : hp <= 0.66 ? 1 : 0; const P = G.players[G.boss];
    if (want > (G.bossPh | 0) && G.status === 'playing' && P.alive) { G.bossPh = want; P.energy = Math.min(14, P.energy + 5); toast(want === 1 ? 'The Leviathan is ENRAGED! It gains energy' : 'The Leviathan goes BERSERK! Final phase', '#ff3d2e', 3200); CALL.klaxon(); this.fire(); setTimeout(() => this.fire(), 500); $('#bossName').textContent = want === 1 ? 'THE LEVIATHAN · ENRAGED' : 'THE LEVIATHAN · BERSERK'; }
    if (!P.alive && !this.g.userData.sunk) { this.g.userData.sunk = true; this.g.userData.split = true; this.g.userData.roll = 0.2; toast('The Leviathan is going down!', '#ffc53d', 3500); SFX.groan(); } },
};

/* ======================= CAMPAIGN ======================= */
const CAMP = [
  { n: 'First Patrol', b: 'A lone raider has been spotted near the harbour. Find it and send it to the bottom.', bots: [['Old Salt', 0]], ships: 3, pu: 1, q: 8, wx: 'day', gold: 150 },
  { n: 'Twin Threat', b: 'Two pirate captains are working together. Keep your head and pick them off one at a time.', bots: [['Captain Vex', 0], ['Old Salt', 0]], ships: 3, pu: 2, q: 8, gold: 200 },
  { n: 'Iron Curtain', b: 'Iron Mara commands a disciplined fleet. Expect accurate fire.', bots: [['Iron Mara', 1]], ships: 4, pu: 2, q: 8, gold: 250 },
  { n: 'Silent Running', b: 'Enemy submarines lurk below. You may only take one power-up, so choose well.', bots: [['Commodore Zed', 1], ['Captain Vex', 0]], ships: 4, pu: 1, q: 10, wx: 'night', gold: 300 },
  { n: 'Three-Way Storm', b: 'Three fleets, one sea. Only the last afloat goes home.', bots: [['Admiral Kraken', 0], ['Iron Mara', 1], ['Old Salt', 1]], ships: 4, pu: 3, q: 8, wx: 'storm', gold: 350 },
  { n: 'Wide Open Ocean', b: 'A huge stretch of open sea. The enemy is hard to find, and so are you.', bots: [['Commodore Zed', 1], ['Admiral Kraken', 1]], ships: 5, pu: 3, q: 12, wx: 'day', gold: 400 },
  { n: 'The Kraken Wakes', b: 'Admiral Kraken has risen from the deep with an admiral-class fleet. Hold nothing back.', bots: [['Admiral Kraken', 2]], ships: 5, pu: 3, q: 10, wx: 'storm', gold: 450 },
  { n: 'No Support', b: 'Supply lines are cut: no power-ups for anyone. Pure gunnery.', bots: [['Iron Mara', 1], ['Captain Vex', 1], ['Old Salt', 1]], ships: 4, pu: 0, q: 10, gold: 500 },
  { n: 'Grand Armada', b: 'Every enemy brings six ships. Plan your fleet and your power-ups carefully.', bots: [['Commodore Zed', 2], ['Iron Mara', 1]], ships: 6, pu: 4, q: 10, gold: 600 },
  { n: 'Admiralty Final', b: 'The three best admirals at sea, all against you. Win this and earn the Admiralty ensign camo.', bots: [['Admiral Kraken', 2], ['Iron Mara', 2], ['Captain Vex', 2]], ships: 5, pu: 4, q: 12, wx: 'night', gold: 1000, skin: 'admiralty' },
  { n: 'BOSS: The Leviathan', b: 'A monstrous dreadnought rules these waters. Six armoured escorts guard it, and it grows angrier as it bleeds. Sink every escort to bring the Leviathan down.', bots: [['The Leviathan', 3]], ships: 6, pu: 4, q: 10, wx: 'storm', gold: 1500, skin: 'leviathan', boss: true },
];
function campDone() { return PROF.p.camp | 0; }
function renderCampaign() {
  const box = $('#campList'); box.textContent = ''; const done = campDone();
  $('#campSub').textContent = done >= CAMP.length ? 'Campaign complete! Replay any mission for gold.' : 'Mission ' + (done + 1) + ' of ' + CAMP.length + ' · finish all 10 to earn the Admiralty ensign camo';
  CAMP.forEach((m, i) => { const open = i <= done, cleared = i < done;
    const it = item({ title: (i + 1) + '. ' + m.n, sub: open ? m.b : 'Clear mission ' + i + ' to unlock', tag: cleared ? 'cleared' : open ? m.gold + ' gold' : 'locked', ok: open,
      onClick: open ? () => { show(null); startLocal({ camp: i }); } : null });
    if (open) { const meta = el('small', null, m.bots.length + ' enemy fleet' + (m.bots.length > 1 ? 's' : '') + ' · ' + m.ships + ' ships · ' + (m.pu ? m.pu + ' power-up' + (m.pu > 1 ? 's' : '') : 'no power-ups') + ' · ' + m.q + '×' + m.q + ' sea'); meta.style.display = 'block'; meta.style.marginTop = '4px'; it.querySelector('.tx').appendChild(meta); }
    box.appendChild(it); });
}
$('#btnPuz').addEventListener('click', () => PUZ.start());
$('#btnCamp').addEventListener('click', () => { audioOn(); show('campaign'); renderCampaign(); });
$('#btnCampX').addEventListener('click', () => show('home'));

/* ======================= CRASH REPORTS ======================= */
const CRASH = { n: 0, seen: new Set(),
  send(msg, stack) { try {
    msg = String(msg || 'error').slice(0, 400); if (this.n >= 5 || this.seen.has(msg) || !BK.db || BK.kind !== 'firebase' || !BK.uid) return; this.seen.add(msg); this.n++;
    BK.db.collection('crashes').add({ v: APPV, msg, stack: String(stack || '').slice(0, 1800), ua: navigator.userAgent.slice(0, 200), at: Date.now(), where: String(mode) + (latest ? ':' + latest.status : ''), uid: BK.uid }).catch(() => {});
  } catch (e) {} },
};
addEventListener('error', (e) => CRASH.send(e.message, e.error && e.error.stack));
addEventListener('unhandledrejection', (e) => { const r = e.reason || {}; CRASH.send('promise: ' + (r.message || r), r.stack); });

/* ======================= CAPTAIN CARDS + REPORT / MUTE / BLOCK ======================= */
const SAFE = {
  muted: new Set(),
  blocked() { return Array.isArray(PROF.p.blocked) ? PROF.p.blocked : (PROF.p.blocked = []); },
  isBlocked(id) { return this.blocked().some((b) => b.id === id); },
  hidden(id) { return this.muted.has(id) || this.isBlocked(id); },
  block(id, name) { if (!this.isBlocked(id)) this.blocked().push({ id, name: String(name || 'Captain').slice(0, 14) }); PROF.p.friends = PROF.p.friends.filter((f) => f.id !== id); PROF.save(); toast(String(name).slice(0, 14) + ' is blocked. You will not see their messages or invites.', '#ffd23f', 3500); },
  unblock(id) { PROF.p.blocked = this.blocked().filter((b) => b.id !== id); PROF.save(); },
};
const PCARD = {
  cur: null,
  flagship(d) { let best = null; Object.keys(d.ships || {}).forEach((sid) => { const h = FR.HULLS[sid]; if (h && (!best || (h.price || 0) > (best.price || 0))) best = h; }); return best ? best.n : 'Standard fleet'; },
  stat(b, s) { const d = el('div'); d.appendChild(el('b', null, String(b))); d.appendChild(el('small', null, s)); return d; },
  async open(o) {
    if (!o || !o.id) return; audioOn(); SFX.click(); this.cur = o; $('#pcRep').classList.add('hide'); $('#pcard').classList.remove('hide');
    $('#pcName').textContent = o.name || 'Captain'; $('#pcIns').innerHTML = o.bot ? '' : META.insignia(o.rank | 0, 40); $('#pcRank').textContent = o.bot ? 'Bot captain' : META.RANKS[o.rank | 0].n;
    const g = $('#pcStats'); g.textContent = ''; $('#pcLine').textContent = '';
    if (o.bot) { const pr = botP(o.name); $('#pcLine').textContent = '"' + pr.start + '"'; ['Easy', 'Veteran', 'Admiral'].forEach((x, i) => { if (i === (o.lvl | 0)) g.appendChild(this.stat(x, 'skill')); }); }
    else {
      let d = o.id === myId() || o.id === BK.uid ? PROF.p : null;
      if (!d && BK.db) { $('#pcLine').textContent = 'Loading service record…'; try { const snap = await BK.db.doc('profiles/' + o.id).get(); d = snap.exists ? snap.data() : null; } catch (e) {} }
      if (this.cur !== o) return;
      if (d) { const st = d.stats || {}; $('#pcRank').textContent = META.RANKS[META.rankOf(+d.xp || 0)].n + ' · ' + (+d.xp || 0) + ' merit'; $('#pcIns').innerHTML = META.insignia(META.rankOf(+d.xp || 0), 40);
        g.appendChild(this.stat(st.games | 0, 'battles')); g.appendChild(this.stat(st.wins | 0, 'victories')); g.appendChild(this.stat(st.games ? Math.round(100 * (st.wins | 0) / st.games) + '%' : '–', 'win rate'));
        g.appendChild(this.stat(st.sinks | 0, 'ships sunk')); g.appendChild(this.stat(st.shots ? Math.round(100 * (st.hits | 0) / st.shots) + '%' : '–', 'accuracy')); g.appendChild(this.stat(st.bestStreak | 0, 'best streak')); if ((d.cups || []).length) { const tr = el('div', 'pcmed'); tr.appendChild(el('b', null, '🏆 ' + d.cups.length)); tr.appendChild(el('small', null, 'cup wins')); g.appendChild(tr); } { const md = el('div', 'pcmed'); md.innerHTML = MEDAL.svg((d.medals || []).length > 0); md.appendChild(el('b', null, String((d.medals || []).length))); md.appendChild(el('small', null, 'medals')); g.appendChild(md); }
        $('#pcLine').textContent = (d.title ? '« ' + d.title + ' » ' : '') + (d.clan && d.clan.name ? 'Clan ' + d.clan.name + ' [' + d.clan.tag + '] · ' : '') + 'Flagship: ' + this.flagship(d) + (d.tag ? ' · Friend code ' + d.tag : ''); }
      else $('#pcLine').textContent = 'Service record not available offline.';
    }
    this.acts();
  },
  acts() { const o = this.cur, a = $('#pcActs'); a.textContent = ''; const human = !o.bot && o.id !== myId() && o.id !== BK.uid && BK.kind === 'firebase';
    const btn = (t, f, cls) => { const b = el('button', 'btn' + (cls ? ' ' + cls : ''), t); b.onclick = f; a.appendChild(b); };
    const G = latest; if (G && G.status === 'playing' && !G.teams && mode !== 'replay') { const seat = G.players.findIndex((q, i) => (q.id || (q.bot ? 'bot' + i : 'you')) === o.id);
      if (seat >= 0 && seat !== me && G.players[seat].alive && G.players[me] && G.players[me].alive) {
        if (FR.allied(G, me, seat)) btn('Break truce (+2 energy)', () => diplo('betray', seat), 'alt'); else if (G.players.filter((q) => q.alive).length >= 3) btn('Offer truce', () => diplo('offer', seat)); } }
    if (!human) return;
    if (!SAFE.isBlocked(o.id) && !PROF.p.friends.some((f) => f.id === o.id)) btn('Add friend', () => { FRIENDS.addId(o.id, o.name); this.acts(); });
    btn(SAFE.muted.has(o.id) ? 'Unmute' : 'Mute', () => { if (SAFE.muted.has(o.id)) SAFE.muted.delete(o.id); else SAFE.muted.add(o.id); toast(SAFE.muted.has(o.id) ? 'Muted for this session' : 'Unmuted'); this.acts(); });
    btn(SAFE.isBlocked(o.id) ? 'Unblock' : 'Block', () => { if (SAFE.isBlocked(o.id)) SAFE.unblock(o.id); else SAFE.block(o.id, o.name); this.acts(); });
    btn('Report', () => { $('#pcRep').classList.remove('hide'); $$('#pcWhy button').forEach((b) => b.classList.remove('on')); this.why = ''; $('#pcTxt').value = ''; }, 'alt');
  },
  async report() { const o = this.cur; if (!o || !this.why) { toast('Choose a reason first'); return; }
    try { await BK.db.collection('reports').add({ from: BK.uid, about: o.id, aboutName: String(o.name || '').slice(0, 14), reason: this.why, text: $('#pcTxt').value.trim().slice(0, 300), at: Date.now(), game: mode === 'online' ? String(NET.code || '') : '' });
      toast('Report sent. Thank you, Captain.', '#45e08a', 3000); $('#pcRep').classList.add('hide'); } catch (e) { toast('Could not send the report. Try again.'); } },
};
$$('#pcWhy button').forEach((b) => b.addEventListener('click', () => { PCARD.why = b.dataset.n; $$('#pcWhy button').forEach((q) => q.classList.toggle('on', q === b)); }));
$('#pcSend').addEventListener('click', () => PCARD.report());
$('#pcX').addEventListener('click', () => { $('#pcard').classList.add('hide'); PCARD.cur = null; });
$('#pcard').addEventListener('click', (e) => { if (e.target.id === 'pcard') { $('#pcard').classList.add('hide'); PCARD.cur = null; } });

/* ======================= GUIDED TUTORIAL ======================= */
const TUT = {
  active: false, seen: new Set(), shots: 0,
  steps: {
    prep: ['Fleet Orders', 'Choose which ships sail with you. Bigger ships are harder to sink but use more hull points. Below, pick your power-ups: each one only works while the ship that carries it is still afloat. Press the button at the bottom when you are happy.', false],
    place: ['Hide your fleet', 'Your ships are in your own zone. Tap a ship to pick it, then tap the water to move it there. Rotate turns it, Shuffle places all ships at random. Press READY when done.', true],
    turn: ['Your turn: fire!', 'Tap a square in an enemy zone (the other colour), then press FIRE. Tap the same square twice to fire fast. Pinch to zoom and drag to look around.', true],
    miss: ['Splash, a miss', 'White marks show misses. Keep searching. Every turn gives you +1 energy, and every hit another +1.', true],
    hit: ['Direct hit!', 'Fire marks show hits. Ships are straight lines, so shoot next to a hit to find the rest of the ship.', true],
    energy: ['Power-ups ready', 'You have energy now. The buttons next to Shell are your power-ups. Choose one, then aim and fire. If the ship that carries it sinks, that power-up is lost.', true],
    sunk: ['Ship sunk!', 'Sink every ship in a fleet to knock that captain out. The last fleet afloat wins the battle.', true],
    radio: ['Radio', 'The speech button opens the radio. Send quick phrases to everyone or one captain. Hold the microphone button to talk.', false],
    end: ['Tutorial complete', 'Well done, Captain! You earn merit and gold after every battle. Spend gold in the Hangar on ships, power-ups, planes and camo.', false],
  },
  start() { this.active = true; this.seen = new Set(); this.shots = 0; startLocal(true); },
  on(k) { if (!this.active || this.seen.has(k) || !this.steps[k]) return; this.seen.add(k); const [t, p, low] = this.steps[k];
    $('#tutT').textContent = t; $('#tutP').textContent = p; $('#tut').classList.toggle('low', false); $('#tut').classList.toggle('low', !low && k !== 'prep'); $('#tut').classList.remove('hide'); SFX.notes([660, 880], 'triangle', 0.06, 0.1);
    if (k === 'end') this.finish(); },
  hide() { $('#tut').classList.add('hide'); },
  finish() { this.active = false; PROF.p.tutDone = true; PROF.save(); },
  stop() { this.hide(); this.finish(); },
};
$('#tutOk').addEventListener('click', () => TUT.hide());
$('#tutSkip').addEventListener('click', () => TUT.stop());
$('#btnTut').addEventListener('click', () => TUT.start());

/* ======================= GOOGLE ACCOUNT BACKUP ======================= */
const GACC = {
  plug() { return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.FirebaseAuthentication; },
  user() { return BK.kind === 'firebase' && firebase.auth().currentUser; },
  google() { const u = this.user(); return u && u.providerData.find((p) => p.providerId === 'google.com'); },
  render() {
    const ok = !!(this.plug() && this.user()); $('#btnGoogle').classList.toggle('hide', !ok || !!this.google()); const g = this.google();
    $('#gNote').classList.toggle('hide', !g); if (g) $('#gNote').textContent = 'Account backed up to ' + (g.email || 'Google') + '. Sign in with it on a new phone to keep your progress.';
  },
  async token() { const r = await this.plug().signInWithGoogle(); const t = r && r.credential && r.credential.idToken; if (!t) throw new Error('no token'); return firebase.auth.GoogleAuthProvider.credential(t); },
  async link() {
    if (!this.plug() || !this.user()) return; audioOn(); SFX.click(); let cred;
    try { cred = await this.token(); } catch (e) { toast('Google sign-in was cancelled'); return; }
    try { await this.user().linkWithCredential(cred); await this.user().reload(); PROF.save(); toast('Account backed up with Google', '#45e08a', 3000); this.render(); }
    catch (e) {
      if (e && e.code === 'auth/credential-already-in-use') {
        const mine = PROF.p.stats && PROF.p.stats.games > 0;
        if (mine && !confirm('This Google account already has a Fleet Royale captain. Switch to that captain? Progress on this phone that is not backed up will be replaced.')) return;
        try { await firebase.auth().signInWithCredential(e.credential || cred); store.set('fr-profile', ''); toast('Loading your captain…', '#45e08a'); setTimeout(() => location.reload(), 900); }
        catch (e2) { toast('Could not switch accounts. Try again.'); }
      } else toast('Google backup failed. Check your internet and try again.');
    }
  },
};
$('#btnGoogle').addEventListener('click', () => GACC.link());

/* ======================= PARENT CONTROLS ======================= */
const PC = {
  s: Object.assign({ voice: 'on', chat: 'free', str: 'on', inv: 'all', time: 0, pin: '' }, (() => { try { return JSON.parse(store.get('fr-pc') || '{}'); } catch (e) { return {}; } })()),
  unlocked: false,
  voice() { return this.s.voice !== 'off'; }, quickOnly() { return this.s.chat === 'quick'; },
  hash(p) { let h = 2166136261; for (const c of 'fr-pin:' + p) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); },
  save() { store.set('fr-pc', JSON.stringify(this.s)); this.apply(); },
  today() { return new Date().toISOString().slice(0, 10); },
  played() { try { const o = JSON.parse(store.get('fr-pt') || '{}'); return o.d === this.today() ? o.m || 0 : 0; } catch (e) { return 0; } },
  tick() { if (mode === 'home' || document.hidden) return; const m = this.played() + 0.25; store.set('fr-pt', JSON.stringify({ d: this.today(), m }));
    if (this.s.time && m >= this.s.time && !this.warned) { this.warned = true; toast('Play time for today is up. Finish this battle, Captain.', '#ffd23f', 6000); } },
  timeUp() { return !!this.s.time && this.played() >= this.s.time; },
  apply() {
    $$('.ptt').forEach((b) => b.classList.toggle('pcoff', !this.voice()));
    $('#chatIn').parentElement.classList.toggle('hide', this.quickOnly());
    $('#btnQuick').classList.toggle('hide', this.s.str === 'off');
    const bits = []; if (!this.voice()) bits.push('voice off'); if (this.quickOnly()) bits.push('quick phrases only'); if (this.s.str === 'off') bits.push('no strangers'); if (this.s.time) bits.push(this.s.time + ' min a day');
    $('#pcNote').textContent = bits.length ? 'Parent controls on: ' + bits.join(' · ') : '';
  },
  render() {
    const locked = !!this.s.pin && !this.unlocked; $('#pcLock').classList.toggle('hide', !locked); $('#pcBody').classList.toggle('hide', locked); $('#pcErr').textContent = ''; $('#pcPin').value = '';
    [['#pcVoice', 'voice'], ['#pcChat', 'chat'], ['#pcStr', 'str'], ['#pcInv', 'inv'], ['#pcTime', 'time']].forEach(([id, k]) => $$(id + ' button').forEach((b) => b.classList.toggle('on', String(this.s[k]) === b.dataset.n)));
    $('#pcPinNote').textContent = this.s.pin ? 'A PIN is set. Children cannot change these settings without it.' : 'No PIN yet. Set one so only a parent can change these settings.';
    $('#btnPcClearPin').classList.toggle('hide', !this.s.pin);
  },
};
[['#pcVoice', 'voice'], ['#pcChat', 'chat'], ['#pcStr', 'str'], ['#pcInv', 'inv'], ['#pcTime', 'time']].forEach(([id, k]) => $$(id + ' button').forEach((b) => b.addEventListener('click', () => {
  if (PC.s.pin && !PC.unlocked) return; PC.s[k] = k === 'time' ? +b.dataset.n : b.dataset.n; PC.save(); PC.render(); })));
$('#btnParent').addEventListener('click', () => { audioOn(); PC.unlocked = false; show('parent'); PC.render(); });
$('#btnSettings').addEventListener('click', () => { audioOn(); show('settings'); }); $('#btnSetX').addEventListener('click', () => show('home'));
$('#btnPcClose').addEventListener('click', () => { PC.unlocked = false; show('settings'); });
$('#btnPcUnlock').addEventListener('click', () => { if (PC.hash($('#pcPin').value) === PC.s.pin) { PC.unlocked = true; PC.render(); } else $('#pcErr').textContent = 'Wrong PIN.'; });
$('#btnPcSetPin').addEventListener('click', () => { const v = $('#pcNewPin').value; if (!/^\d{4}$/.test(v)) { toast('The PIN must be 4 digits'); return; } PC.s.pin = PC.hash(v); PC.unlocked = true; $('#pcNewPin').value = ''; PC.save(); PC.render(); toast('Parent PIN set', '#45e08a'); });
$('#btnPcClearPin').addEventListener('click', () => { PC.s.pin = ''; PC.save(); PC.render(); });
setInterval(() => PC.tick(), 15000);
PC.apply();

/* ======================= UPDATES ======================= */
const APPV = window.APP_VERSION | 0, NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const UPD = { url: '', n: 0,
  async check() {
    if (!NATIVE || !window.UPDATE_REPO) return;
    try {
      const r = await fetch('https://api.github.com/repos/' + window.UPDATE_REPO + '/releases?per_page=10', { headers: { Accept: 'application/vnd.github+json' } });
      if (!r.ok) return; const list = await r.json(); let best = null;
      for (const rel of list) { const n = parseInt(String(rel.tag_name || '').replace(/\D+/g, ''), 10); const apk = (rel.assets || []).find((x) => /\.apk$/i.test(x.name));
        if (n && apk && (!best || n > best.n)) best = { n, url: apk.browser_download_url, notes: rel.body || '' }; }
      if (best && best.n > APPV) { this.url = best.url; this.n = best.n; $('#updTxt').textContent = 'Beta ' + best.n + ' is ready (you have beta ' + (APPV || '?') + '). Your progress is kept.'; $('#upd').classList.remove('hide');
        if (!this.told) { this.told = true; toast('New version available: beta ' + best.n, '#45e08a', 3500); } }
    } catch (e) {}
  },
  async open() { if (!this.url || this.busy) return; SFX.click();
    const AU = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AppUpdater;
    if (AU) {
      try {
        const ok = await AU.canInstall();
        if (!ok.allowed) { this.wantInstall = true; toast('Turn on "Allow from this source" for Fleet Royale, then come back', '#ffd23f', 6000); await AU.openInstallSettings(); return; }
        this.busy = true; $('#btnUpd').textContent = '0%'; $('#btnUpd').disabled = true;
        const sub = await AU.addListener('progress', (p) => { $('#btnUpd').textContent = p.percent >= 0 ? p.percent + '%' : '…'; });
        try { await AU.download({ url: this.url }); $('#updTxt').textContent = 'Tap Install (or Update) on the next screen. Your progress is kept.'; }
        finally { sub.remove(); this.busy = false; $('#btnUpd').disabled = false; $('#btnUpd').textContent = 'Install'; }
        return;
      } catch (e) { this.busy = false; $('#btnUpd').disabled = false; $('#btnUpd').textContent = 'Download'; toast('Download did not finish. Check your internet and try again.'); return; }
    }
    try { const B = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser; if (B) { await B.open({ url: this.url }); toast('When the download finishes, tap it to install the update'); return; } } catch (e) {}
    window.open(this.url, '_blank'); },
};
$('#btnUpd').addEventListener('click', () => UPD.open());
$('#ver').textContent = NATIVE ? 'Fleet Royale beta ' + (APPV || 'dev') : 'Fleet Royale web preview';
setTimeout(() => UPD.check(), 2500); setInterval(() => { if (mode === 'home') UPD.check(); }, 30 * 60 * 1000);
document.addEventListener('visibilitychange', async () => { if (document.hidden) return; if (mode === 'home') UPD.check();
  if (UPD.wantInstall) { const AU = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AppUpdater; try { if (AU && (await AU.canInstall()).allowed) { UPD.wantInstall = false; UPD.open(); } } catch (e) {} } });

/* ======================= BOOT ======================= */
function showDemo() { FR.setSize(B); const gear = META.seatGear(PROF.p, 4, 3); const G = { status: 'over', players: [0, 1, 2, 3].map((z) => { const sh = z === 0 ? gear.ships : botGear(2).ships; return { fleet: FR.randomFleet(z, FR.lensOf(sh)).map((s, j) => ({ ...s, ...FR.shipStats(sh[j]) })), skin: z === 0 ? PROF.p.skin : randSkin() }; }), sunk: [], shots: {}, radar: [], round: 1 };
  shipMeshes.forEach((g) => shipGroup.remove(g)); shipMeshes.clear(); const m0 = me; me = 0; syncShips(G); me = m0; }
setupComposer(); resize(); sunLight.castShadow = QUALITY.hi; WX.set(WX.pref()); if (CB.on()) FR.COLORS.splice(0, 4, ...CB.alt);
setZones(null, [{}, {}, {}, {}]);
Object.assign(camGoal, { r: fitRadius(2 * B + 1) + 4, phi: 1.05 }); Object.assign(camS, camGoal);
renderName(); renderMe(); showDemo(); show('home'); frame();
document.addEventListener('pointerdown', () => audioOn(), { once: true });
(async () => { await initBackend(); await PROF.load(); renderName(); renderMe(); showDemo(); NET.init(); FRIENDS.start(); PRES.ping(true); GACC.render(); CUP.note(); CUP.claim(); SEASON.claim(); setInterval(() => CUP.note(), 600000); })();
if (window.I18N) { I18N.start(); $$('#langSel button').forEach((q) => q.classList.toggle('on', q.dataset.n === I18N.lang)); }
window.__fr = { LIVE, NET, BK, CHAT, scr: (x, y) => { const v = cell(x, y).project(camera); const r = cv.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, FCUP, startLocal: (t) => startLocal(t), receive: (G) => receive(G), KC: (G, s) => KILLCAM.show(shipCenter(s)), MODELS, buildShip, syncShips, setCam: (o) => Object.assign(camGoal, o), MEDAL, PROF, PCARD, openHangar, myId, get sfx() { return Object.fromEntries(Object.entries(SFX.buf).map(([k, v]) => [k, v.length])); }, get latest() { return latest; }, get mode() { return mode; }, fireAt(x, y, w = 'fire', dir) { UI.weapon = w; if (dir) UI.dir = dir; UI.aim = [x, y]; fireNow(); }, CLIP, PROF, CHAT, openHangar: (t) => openHangar(t), get placing() { return placing; }, scene, renderer, screenOf(x, y) { const v = cell(x, y).project(camera); const r = cv.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; } };
}
