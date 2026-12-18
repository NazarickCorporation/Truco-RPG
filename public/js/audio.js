// Áudio procedural (Web Audio): música medieval, burburinho da taverna,
// lareira crepitando, madeira rangendo, canecas e efeitos do jogo.
// Nada é baixado: todos os sons são sintetizados no navegador.

const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export class AudioEngine {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.started = false;
    this.timers = [];
  }

  /** Precisa ser chamado num gesto do usuário (toque/clique). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const c = this.ctx;
      this.comp = c.createDynamicsCompressor();
      this.comp.threshold.value = -14; this.comp.ratio.value = 4;
      this.comp.connect(c.destination);
      this.master = c.createGain(); this.master.connect(this.comp);
      this.musicBus = c.createGain(); this.musicBus.connect(this.master);
      this.ambBus = c.createGain(); this.ambBus.connect(this.master);
      this.sfxBus = c.createGain(); this.sfxBus.connect(this.master);
      this.noise = this.makeNoise(2, 'white');
      this.brown = this.makeNoise(4, 'brown');
      this.apply();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (!this.started) {
      this.started = true;
      this.startMusic();
      this.startAmbient();
    }
  }

  apply() {
    if (!this.ctx) return;
    const s = this.settings.get();
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.muted ? 0 : s.master, t, 0.05);
    this.musicBus.gain.setTargetAtTime(s.music * 0.55, t, 0.1);
    this.ambBus.gain.setTargetAtTime(s.ambient * 0.9, t, 0.1);
    this.sfxBus.gain.setTargetAtTime(s.sfx, t, 0.05);
  }

  makeNoise(seconds, kind) {
    const c = this.ctx;
    const buf = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return buf;
  }

  noiseSrc(buf = this.noise, loop = false) {
    const s = this.ctx.createBufferSource();
    s.buffer = buf; s.loop = loop;
    return s;
  }

  env(gain, t, a, peak, d, sustain = 0.0001) {
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, sustain), t + a + d);
  }

  // ---------------------------------------------------------------- instrumentos
  pluck(freq, t, dur, vol, out = this.musicBus, pan = 0) {
    const c = this.ctx;
    const o1 = c.createOscillator(), o2 = c.createOscillator();
    o1.type = 'triangle'; o2.type = 'sawtooth';
    o1.frequency.value = freq; o2.frequency.value = freq * 1.003;
    const f = c.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(Math.min(6000, freq * 8), t);
    f.frequency.exponentialRampToValueAtTime(Math.max(200, freq * 1.5), t + 0.35);
    f.Q.value = 2;
    const g = c.createGain();
    const g2 = c.createGain(); g2.gain.value = 0.25;
    this.env(g, t, 0.004, vol, dur * 1.6);
    const p = c.createStereoPanner ? c.createStereoPanner() : null;
    o1.connect(f); o2.connect(g2); g2.connect(f); f.connect(g);
    if (p) { p.pan.value = pan; g.connect(p); p.connect(out); } else g.connect(out);
    o1.start(t); o2.start(t); o1.stop(t + dur * 1.7 + 0.05); o2.stop(t + dur * 1.7 + 0.05);
  }

  flute(freq, t, dur, vol) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = freq;
    const o2 = c.createOscillator(); o2.type = 'triangle'; o2.frequency.value = freq * 2; const g2 = c.createGain(); g2.gain.value = 0.08;
    const lfo = c.createOscillator(); lfo.frequency.value = 5.2; const lg = c.createGain();
    lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(freq * 0.006, t + 0.25);
    lfo.connect(lg); lg.connect(o.frequency);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.07);
    g.gain.setValueAtTime(vol, t + Math.max(0.08, dur - 0.1));
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.05);
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(this.musicBus);
    for (const x of [o, o2, lfo]) { x.start(t); x.stop(t + dur + 0.1); }
  }

  drum(t, strong, out = this.musicBus, vol = 1) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(strong ? 120 : 160, t);
    o.frequency.exponentialRampToValueAtTime(strong ? 50 : 80, t + 0.18);
    const g = c.createGain(); this.env(g, t, 0.003, (strong ? 0.55 : 0.22) * vol, 0.3);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.4);
    const n = this.noiseSrc(); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    const gn = c.createGain(); this.env(gn, t, 0.002, (strong ? 0.18 : 0.08) * vol, 0.07);
    n.connect(f); f.connect(gn); gn.connect(out); n.start(t, Math.random()); n.stop(t + 0.12);
  }

  // ---------------------------------------------------------------- música
  startMusic() {
    const c = this.ctx;
    // bordão
    const drone = c.createGain(); drone.gain.value = 0.05;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
    for (const m of [38, 45]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = midi(m);
      o.detune.value = rnd(-6, 6);
      o.connect(lp); o.start();
    }
    lp.connect(drone); drone.connect(this.musicBus);

    const bpm = 96, beat = 60 / bpm;
    const prog = [[50, 'm'], [48, 'M'], [50, 'm'], [45, 'm'], [41, 'M'], [48, 'M'], [45, 'm'], [50, 'm']];
    const scale = [62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79];
    const motifs = [
      [[0, 1], [2, 1], [4, 1]], [[4, 2], [3, 1]], [[2, 0.5], [3, 0.5], [4, 1], [2, 1]], [[7, 1.5], [6, 0.5], [4, 1]],
      [[4, 1], [5, 0.5], [4, 0.5], [2, 1]], [[1, 1], [2, 1], [0, 1]], [[5, 1], [4, 1], [3, 1]], [[0, 3]], [[9, 1], [7, 1], [5, 1]],
      [[2, 1], [4, 0.5], [5, 0.5], [7, 1]],
    ];
    let bar = 0;
    let next = c.currentTime + 0.3;
    const tick = () => {
      if (!this.ctx) return;
      while (next < c.currentTime + 0.4) {
        const [root, q] = prog[bar % prog.length];
        const third = q === 'm' ? 3 : 4;
        const arp = [0, 7, 12, third + 12, 7, 12];
        for (let i = 0; i < 6; i++) this.pluck(midi(root + arp[i] + 12), next + i * beat / 2, beat * 0.9, i === 0 ? 0.16 : 0.1, this.musicBus, i % 2 ? 0.25 : -0.2);
        this.drum(next, true, this.musicBus, 0.8);
        this.drum(next + beat * 1.5, false, this.musicBus, 0.7);
        this.drum(next + beat * 2, false, this.musicBus, 0.6);
        // melodia em frases: descansa às vezes
        const phrasePos = bar % 4;
        if (!(phrasePos === 3 && Math.random() < 0.6) && Math.random() < 0.88) {
          const mot = pick(motifs);
          let tt = next;
          const shift = q === 'm' && root === 45 ? 2 : 0;
          for (const [deg, len] of mot) {
            const idx = Math.max(0, Math.min(scale.length - 1, deg + shift));
            this.flute(midi(scale[idx]), tt, len * beat * 0.95, 0.075);
            tt += len * beat;
          }
        }
        next += beat * 3;
        bar++;
      }
    };
    this.timers.push(setInterval(tick, 60));
  }

  // ---------------------------------------------------------------- ambiente
  startAmbient() {
    const c = this.ctx;
    // burburinho contínuo
    const crowd = this.noiseSrc(this.brown, true);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 0.6;
    const g = c.createGain(); g.gain.value = 0.06;
    crowd.connect(bp); bp.connect(g); g.connect(this.ambBus); crowd.start();
    // ronco da lareira
    const rum = this.noiseSrc(this.brown, true);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160;
    const rg = c.createGain(); rg.gain.value = 0.12;
    rum.connect(lp); lp.connect(rg); rg.connect(this.ambBus); rum.start(0, 1.3);
    this.crowdGain = g;

    const loop = (fn, min, max) => {
      const run = () => {
        if (!this.ctx) return;
        try { fn(); } catch { /* ignore */ }
        this.timers.push(setTimeout(run, rnd(min, max)));
      };
      this.timers.push(setTimeout(run, rnd(min, max)));
    };
    // vozes distantes (sílabas com formantes)
    loop(() => this.syllable(rnd(110, 240), 0.012, pick(['a', 'e', 'o', 'u', 'i'])), 120, 520);
    loop(() => this.laugh(0.02), 9000, 26000);
    loop(() => this.crackle(), 25, 260);
    loop(() => this.creak(), 14000, 38000);
    loop(() => { this.clink(0.05); if (Math.random() < 0.3) setTimeout(() => this.clink(0.05), 140); }, 6000, 19000);
    loop(() => { const t = this.ctx.currentTime; this.crowdGain.gain.setTargetAtTime(rnd(0.03, 0.09), t, 1.5); }, 2000, 5000);
  }

  syllable(f0, vol, vowel, t = this.ctx.currentTime, out = this.ambBus, dur = rnd(0.08, 0.2)) {
    const c = this.ctx;
    const F = { a: [800, 1200], e: [420, 2000], o: [460, 820], u: [330, 720], i: [300, 2300] }[vowel];
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * rnd(0.85, 1.15), t + dur);
    const g = c.createGain(); this.env(g, t, 0.02, vol, dur);
    const mix = c.createGain();
    for (const ff of F) {
      const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = ff; b.Q.value = 6;
      o.connect(b); b.connect(mix);
    }
    const p = c.createStereoPanner ? c.createStereoPanner() : null;
    mix.connect(g);
    if (p) { p.pan.value = rnd(-0.8, 0.8); g.connect(p); p.connect(out); } else g.connect(out);
    o.start(t); o.stop(t + dur + 0.05);
  }

  laugh(vol, out = this.ambBus) {
    const t = this.ctx.currentTime;
    const f = rnd(150, 260);
    const n = Math.floor(rnd(4, 7));
    for (let i = 0; i < n; i++) this.syllable(f * (1 - i * 0.04), vol, 'a', t + i * 0.13, out, 0.09);
  }

  crackle() {
    const c = this.ctx, t = c.currentTime;
    const n = this.noiseSrc();
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = rnd(1200, 3000);
    const g = c.createGain(); this.env(g, t, 0.001, rnd(0.02, Math.random() < 0.1 ? 0.12 : 0.05), rnd(0.005, 0.03));
    n.connect(hp); hp.connect(g); g.connect(this.ambBus);
    n.start(t, Math.random() * 1.5); n.stop(t + 0.05);
  }

  creak() {
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = rnd(55, 85);
    const b = c.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = 9;
    b.frequency.setValueAtTime(rnd(250, 350), t); b.frequency.linearRampToValueAtTime(rnd(600, 800), t + 0.7);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.07, t + 0.15); g.gain.linearRampToValueAtTime(0.0001, t + 0.8);
    o.connect(b); b.connect(g); g.connect(this.ambBus); o.start(t); o.stop(t + 0.85);
  }

  clink(vol, out = this.ambBus) {
    const c = this.ctx, t = c.currentTime;
    for (const f of [2300, 3500, 5100]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * rnd(0.95, 1.05);
      const g = c.createGain(); this.env(g, t, 0.001, vol / 2, 0.35);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.4);
    }
  }

  // ---------------------------------------------------------------- efeitos
  play(name, opt = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx, t = c.currentTime, out = this.sfxBus;
    switch (name) {
      case 'slide': {
        const n = this.noiseSrc(); const b = c.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = 1.2;
        b.frequency.setValueAtTime(3200, t); b.frequency.exponentialRampToValueAtTime(900, t + 0.14);
        const g = c.createGain(); this.env(g, t, 0.01, 0.25, 0.13);
        n.connect(b); b.connect(g); g.connect(out); n.start(t, Math.random()); n.stop(t + 0.2);
        break;
      }
      case 'place': {
        const n = this.noiseSrc(); const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
        const g = c.createGain(); this.env(g, t, 0.001, 0.3, 0.03);
        n.connect(hp); hp.connect(g); g.connect(out); n.start(t, Math.random()); n.stop(t + 0.06);
        const o = c.createOscillator(); o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.06);
        const go = c.createGain(); this.env(go, t, 0.002, 0.25, 0.07); o.connect(go); go.connect(out); o.start(t); o.stop(t + 0.1);
        break;
      }
      case 'deal': for (let i = 0; i < (opt.n || 6); i++) setTimeout(() => this.play('slide'), i * 70); break;
      case 'slam': {
        const k = opt.intensity || 1;
        const o = c.createOscillator(); o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
        const g = c.createGain(); this.env(g, t, 0.002, 0.9 * Math.min(1.3, k), 0.35);
        o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.45);
        const n = this.noiseSrc(); const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600;
        const gn = c.createGain(); this.env(gn, t, 0.001, 0.5 * k, 0.16);
        n.connect(lp); lp.connect(gn); gn.connect(out); n.start(t, Math.random()); n.stop(t + 0.25);
        this.clink(0.05 * k, out);
        break;
      }
      case 'truco': {
        const lvl = opt.level || 1; // 1..4
        const hits = 1 + lvl;
        for (let i = 0; i < hits; i++) this.drum(t + i * 0.09, true, out, 1 + lvl * 0.15);
        const root = 50 + (lvl - 1) * 2;
        for (const iv of [0, 3, 7, 12]) {
          const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = midi(root + iv + 12);
          const o2 = c.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = midi(root + iv + 12) * 1.006;
          const f = c.createBiquadFilter(); f.type = 'lowpass';
          f.frequency.setValueAtTime(300, t + 0.08); f.frequency.exponentialRampToValueAtTime(1800 + lvl * 700, t + 0.25);
          f.frequency.exponentialRampToValueAtTime(600, t + 1.1);
          const g = c.createGain();
          g.gain.setValueAtTime(0.0001, t + 0.08); g.gain.exponentialRampToValueAtTime(0.06 + lvl * 0.015, t + 0.18); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2 + lvl * 0.2);
          o.connect(f); o2.connect(f); f.connect(g); g.connect(out);
          o.start(t + 0.08); o2.start(t + 0.08); o.stop(t + 1.6); o2.stop(t + 1.6);
        }
        if (lvl >= 3) {
          const n = this.noiseSrc(); const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 5000;
          const g = c.createGain(); this.env(g, t + 0.05, 0.005, 0.25, 1.4 + (lvl - 3));
          n.connect(hp); hp.connect(g); g.connect(out); n.start(t + 0.05); n.stop(t + 3);
        }
        setTimeout(() => this.play('ooh', { level: lvl }), 250);
        break;
      }
      case 'ooh': {
        const lvl = opt.level || 1;
        const n = this.noiseSrc(this.brown, true);
        for (const [ff, q] of [[480, 5], [850, 6]]) {
          const b = c.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = q;
          b.frequency.setValueAtTime(ff * 0.8, t); b.frequency.linearRampToValueAtTime(ff * 1.15, t + 1.2);
          const g = c.createGain();
          g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.35 + lvl * 0.12, t + 0.35); g.gain.linearRampToValueAtTime(0.0001, t + 1.4);
          n.connect(b); b.connect(g); g.connect(out);
        }
        n.start(t, Math.random()); n.stop(t + 1.5);
        break;
      }
      case 'cheer': {
        const n = this.noiseSrc(); const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = 1300; b.Q.value = 0.8;
        const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.25, t + 0.2); g.gain.linearRampToValueAtTime(0.0001, t + 1.8);
        n.connect(b); b.connect(g); g.connect(out); n.start(t); n.stop(t + 1.9);
        for (let i = 0; i < 3; i++) {
          const o = c.createOscillator(); o.type = 'sine';
          const t0 = t + 0.1 + i * 0.35;
          o.frequency.setValueAtTime(1300, t0); o.frequency.exponentialRampToValueAtTime(2600, t0 + 0.25);
          const go = c.createGain(); this.env(go, t0, 0.02, 0.06, 0.25);
          o.connect(go); go.connect(out); o.start(t0); o.stop(t0 + 0.3);
        }
        for (let i = 0; i < 4; i++) this.laugh(0.03, out);
        break;
      }
      case 'coin': for (let i = 0; i < (opt.n || 3); i++) {
        const t0 = t + i * 0.08;
        for (const f of [1900, 2850]) {
          const o = c.createOscillator(); o.type = 'square'; o.frequency.value = f;
          const g = c.createGain(); this.env(g, t0, 0.002, 0.04, 0.18);
          o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + 0.22);
        }
      } break;
      case 'win': [62, 65, 69, 74, 77, 81].forEach((m, i) => this.pluck(midi(m), t + i * 0.11, 0.5, 0.3, out)); break;
      case 'lose': [69, 67, 65, 62, 57].forEach((m, i) => this.pluck(midi(m), t + i * 0.2, 0.6, 0.25, out)); break;
      case 'turn': for (const f of [880, 1320]) {
        const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f;
        const g = c.createGain(); this.env(g, t, 0.005, 0.12, 0.7); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.8);
      } break;
      case 'tick': {
        const o = c.createOscillator(); o.type = 'square'; o.frequency.value = 1400;
        const g = c.createGain(); this.env(g, t, 0.001, 0.05, 0.03); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.05);
        break;
      }
      case 'click': {
        const o = c.createOscillator(); o.type = 'square'; o.frequency.value = 520;
        const g = c.createGain(); this.env(g, t, 0.001, 0.06, 0.04); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.06);
        break;
      }
      case 'error': [0, 0.12].forEach((d, i) => {
        const o = c.createOscillator(); o.type = 'square'; o.frequency.value = i ? 180 : 240;
        const g = c.createGain(); this.env(g, t + d, 0.002, 0.08, 0.1); o.connect(g); g.connect(out); o.start(t + d); o.stop(t + d + 0.12);
      }); break;
      case 'pop': {
        const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(500, t); o.frequency.exponentialRampToValueAtTime(900, t + 0.06);
        const g = c.createGain(); this.env(g, t, 0.002, 0.08, 0.08); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.1);
        break;
      }
      case 'run': {
        const o = c.createOscillator(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(110, t + 0.6);
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
        const g = c.createGain(); this.env(g, t, 0.01, 0.12, 0.6);
        o.connect(f); f.connect(g); g.connect(out); o.start(t); o.stop(t + 0.7);
        setTimeout(() => this.laugh(0.05, this.sfxBus), 300);
        break;
      }
      case 'iron': {
        for (const f of [220, 331, 467]) {
          const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
          const g = c.createGain(); this.env(g, t, 0.002, 0.12, 1.8); o.connect(g); g.connect(out); o.start(t); o.stop(t + 2);
        }
        this.drum(t, true, out, 1.4);
        break;
      }
      case 'say': this.syllable(opt.pitch || rnd(160, 260), 0.04, pick(['a', 'e', 'o']), t, out, 0.12); break;
      // ------------------------------------------------------- habilidades
      case 'ab_alegria': this.abCheer(t, out); break;
      case 'ab_ordem': this.abOrder(t, out); break;
      case 'ab_marca': this.abMark(t, out); break;
      case 'ab_eco': this.abEcho(t, out); break;
      case 'ab_espelho': this.abMirrors(t, out); break;
      case 'ab_reflexo': this.abMirrorBounce(t, out); break;
      case 'ab_martelada': this.abHammer(t, out, opt.damage || 1); break;
      case 'ab_molhar': this.abBeer(t, out, true); this.abSizzle(t + 0.35, out); break;
      case 'ab_reflexao': this.abReflect(t, out); break;
      case 'ab_blinded': this.abBlinded(t, out); break;
      case 'ab_pancada': this.abPancada(t, out); break;
      case 'ab_manga': this.abManga(t, out); break;
      case 'ab_moldar': this.abShadow(t, out); break;
      case 'ab_substituicao': this.abSubst(t, out, true); break;
      case 'ab_subst_fail': this.abSubst(t, out, false); break;
      case 'ab_telepatia': this.abTelepathy(t, out); break;
      case 'ab_subst_total': this.abSubstTotal(t, out); break;
      case 'ab_persuasao': this.abPersuade(t, out); break;
      case 'ab_falsificacao': this.abForge(t, out); break;
      case 'ab_cerveja': this.abBeer(t, out); break;
      case 'ab_extracao': this.abExtract(t, out); break;
      case 'ab_sentinela': this.abSentinel(t, out); break;
      case 'ab_grito': this.abScream(t, out); break;
      case 'ab_fantasmas': this.abGhostHands(t, out); break;
      case 'ab_comer': this.abChomp(t, out); break;
      case 'ab_fogo': this.abFire(t, out); break;
      case 'ab_raio': this.abBolt(t, out); break;
      case 'ab_gelo': this.abIce(t, out); break;
      case 'ab_pancada_rapida': this.abPancadaFast(t, out); break;
      case 'ab_troca': this.abSwapVira(t, out); break;
      case 'ab_soaked': this.abBeer(t, out, true); break;
      case 'ab_ready': [76, 83, 88].forEach((m, i) => this.bell(midi(m), t + i * 0.07, 0.05, 0.6, out)); break;
      default: break;
    }
  }

  /** Sino/campainha com parciais levemente inarmônicos. */
  bell(freq, t, vol, dur, out, pan = 0) {
    const c = this.ctx;
    const p = c.createStereoPanner ? c.createStereoPanner() : null;
    const dest = p ? p : out;
    if (p) { p.pan.value = pan; p.connect(out); }
    for (const [mul, v] of [[1, 1], [2.76, 0.4], [5.4, 0.18]]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = freq * mul;
      const g = c.createGain(); this.env(g, t, 0.002, vol * v, dur / mul ** 0.3);
      o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.1);
    }
  }

  /** Vento filtrado que sobe e desce (whoosh). */
  whoosh(t, dur, from, to, vol, out, q = 1.5) {
    const c = this.ctx;
    const n = this.noiseSrc();
    const b = c.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = q;
    b.frequency.setValueAtTime(from, t); b.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.4); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    n.connect(b); b.connect(g); g.connect(out); n.start(t, Math.random()); n.stop(t + dur + 0.05);
  }

  // Sentinela feliz: um "uu-hu!" agudo do espírito subindo, palminhas e um arpejo de sinos.
  abCheer(t, out) {
    const c = this.ctx;
    [[0, 760, 1180], [0.22, 900, 1500]].forEach(([dt, f0, f1]) => {
      const o = c.createOscillator(); o.type = 'triangle';
      o.frequency.setValueAtTime(f0, t + dt); o.frequency.exponentialRampToValueAtTime(f1, t + dt + 0.16);
      const lfo = c.createOscillator(); lfo.frequency.value = 9; const lg = c.createGain(); lg.gain.value = 22; lfo.connect(lg); lg.connect(o.frequency);
      const g = c.createGain(); this.env(g, t + dt, 0.015, 0.09, 0.28);
      o.connect(g); g.connect(out); o.start(t + dt); lfo.start(t + dt); o.stop(t + dt + 0.35); lfo.stop(t + dt + 0.35);
    });
    [72, 76, 79, 84, 88].forEach((m, i) => this.bell(midi(m), t + 0.45 + i * 0.08, 0.05, 0.8, out, (i - 2) * 0.3));
    for (let i = 0; i < 6; i++) {
      const t0 = t + 0.5 + i * 0.11 + rnd(0, 0.03);
      const s = this.noiseSrc(); const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = rnd(1500, 2400); b.Q.value = 1.2;
      const gs = c.createGain(); this.env(gs, t0, 0.001, 0.12, 0.05);
      s.connect(b); b.connect(gs); gs.connect(out); s.start(t0, Math.random()); s.stop(t0 + 0.07);
    }
  }

  // Ordem do General: toque de corneta de guerra (quinta subindo), tambor e o tinido da espada.
  abOrder(t, out) {
    const c = this.ctx;
    const horn = (f0, f1, t0, dur, vol) => {
      for (const det of [0, 4]) {
        const o = c.createOscillator(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(f0, t0); o.frequency.linearRampToValueAtTime(f1, t0 + 0.06);
        o.detune.value = det;
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(600, t0); lp.frequency.linearRampToValueAtTime(1800, t0 + 0.12); lp.Q.value = 2;
        const g = c.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.05);
        g.gain.setValueAtTime(vol, t0 + dur - 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(lp); lp.connect(g); g.connect(out); o.start(t0); o.stop(t0 + dur + 0.02);
      }
    };
    horn(midi(55) * 0.97, midi(55), t, 0.22, 0.05);
    horn(midi(62) * 0.97, midi(62), t + 0.24, 0.5, 0.055);
    this.drum(t, true, out, 0.9);
    this.drum(t + 0.24, false, out, 0.7);
    this.bell(midi(91), t + 0.3, 0.03, 0.7, out, 0.5);
  }

  // Marca da Reverberação: um gongo luminoso que ressoa duas vezes.
  abMark(t, out) {
    this.bell(midi(57), t, 0.09, 2.2, out);
    this.bell(midi(69), t + 0.02, 0.05, 1.8, out);
    this.bell(midi(76), t + 0.35, 0.04, 1.4, out, 0.4);
    this.whoosh(t, 0.9, 300, 1800, 0.06, out, 0.9);
  }

  // O eco da marca: o mesmo gongo, mais grave, com um estalo de energia.
  abEcho(t, out) {
    const c = this.ctx;
    this.bell(midi(52), t, 0.1, 1.6, out);
    this.bell(midi(64), t + 0.18, 0.06, 1.2, out, -0.3);
    const n = this.noiseSrc(); const b = c.createBiquadFilter(); b.type = 'highpass'; b.frequency.value = 2400;
    const g = c.createGain(); this.env(g, t, 0.001, 0.18, 0.16);
    n.connect(b); b.connect(g); g.connect(out); n.start(t, Math.random()); n.stop(t + 0.2);
  }

  // Espelhos do véu: quatro tons de vidro surgindo em volta, com um coro distante.
  abMirrors(t, out) {
    const c = this.ctx;
    [84, 88, 91, 96].forEach((m, i) => this.bell(midi(m), t + 0.15 + i * 0.22, 0.05, 1.6, out, [-0.8, -0.3, 0.3, 0.8][i]));
    for (const m of [60, 67, 72]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = midi(m);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.03, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.9);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 2);
    }
    this.whoosh(t, 1.2, 800, 3000, 0.06, out, 1.2);
  }

  // Ataque refletido: "ting" de vidro, o golpe voltando (whoosh ao contrário) e o vidro trincando.
  abMirrorBounce(t, out) {
    const c = this.ctx;
    this.bell(midi(98), t, 0.08, 0.6, out);
    this.whoosh(t + 0.05, 0.4, 3200, 500, 0.12, out, 1.4);
    for (let i = 0; i < 5; i++) {
      const t0 = t + 0.3 + i * 0.03 + rnd(0, 0.02);
      const s = this.noiseSrc(); const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = rnd(4000, 7000); b.Q.value = 4;
      const gs = c.createGain(); this.env(gs, t0, 0.001, 0.14, 0.05);
      s.connect(b); b.connect(gs); gs.connect(out); s.start(t0, Math.random()); s.stop(t0 + 0.07);
    }
  }

  // Martelada: pancada seca de martelo e a madeira rachando (mais longa quanto mais destruída a mesa).
  abHammer(t, out, damage = 1) {
    const c = this.ctx;
    this.abPancada(t, out);
    const o = c.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.12);
    const g = c.createGain(); this.env(g, t, 0.001, 0.25, 0.12);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.15);
    const cracks = 3 + Math.min(10, Math.round(damage * 0.6));
    for (let i = 0; i < cracks; i++) {
      const t0 = t + 0.04 + i * rnd(0.025, 0.05);
      const s = this.noiseSrc(); const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = rnd(700, 1900); b.Q.value = 6;
      const gs = c.createGain(); this.env(gs, t0, 0.001, rnd(0.2, 0.35), rnd(0.03, 0.07));
      s.connect(b); b.connect(gs); gs.connect(out); s.start(t0, Math.random()); s.stop(t0 + 0.09);
    }
  }

  // A vira encharcada: chiado de espuma.
  abSizzle(t, out) {
    const c = this.ctx;
    const n = this.noiseSrc(); const b = c.createBiquadFilter(); b.type = 'highpass'; b.frequency.value = 3500;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.06, t + 0.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    n.connect(b); b.connect(g); g.connect(out); n.start(t, Math.random()); n.stop(t + 1.2);
  }

  // Reflexão: "shiiing" metálico do escudo + estouro de luz.
  abReflect(t, out) {
    const c = this.ctx;
    // anel metálico (parciais inarmônicos de placa)
    for (const [f, v] of [[1180, 0.07], [2950, 0.05], [4420, 0.04], [6600, 0.025]]) {
      const o = c.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(f * 0.97, t); o.frequency.linearRampToValueAtTime(f, t + 0.3);
      const g = c.createGain(); this.env(g, t, 0.003, v, 1.3);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 1.5);
    }
    this.whoosh(t, 0.35, 1500, 9000, 0.16, out, 0.7);
    // explosão de luz: varredura brilhante e acorde maior
    const t2 = t + 0.32;
    this.whoosh(t2, 0.9, 9000, 1200, 0.18, out, 0.5);
    [72, 76, 79, 84].forEach((m) => {
      const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = midi(m);
      const g = c.createGain(); this.env(g, t2, 0.01, 0.06, 1.2);
      o.connect(g); g.connect(out); o.start(t2); o.stop(t2 + 1.4);
    });
    this.bell(midi(96), t2, 0.06, 1.2, out);
  }

  // Quem foi ofuscado ouve um zumbido agudo que some aos poucos.
  abBlinded(t, out) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 6200;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.035, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 2.7);
  }

  // Pancada: soco na madeira, estalo, canecas pulando e cartas embaralhando.
  abPancada(t, out) {
    const c = this.ctx;
    const o = c.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(32, t + 0.4);
    const g = c.createGain(); this.env(g, t, 0.002, 1.1, 0.5);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.6);
    const n = this.noiseSrc(); const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const gn = c.createGain(); this.env(gn, t, 0.001, 0.8, 0.22);
    n.connect(lp); lp.connect(gn); gn.connect(out); n.start(t, Math.random()); n.stop(t + 0.3);
    // estalo da madeira
    const k = this.noiseSrc(); const hp = c.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 2400; hp.Q.value = 3;
    const gk = c.createGain(); this.env(gk, t + 0.01, 0.001, 0.35, 0.06);
    k.connect(hp); hp.connect(gk); gk.connect(out); k.start(t + 0.01, Math.random()); k.stop(t + 0.1);
    // canecas
    this.clink(0.07, out); setTimeout(() => this.ctx && this.clink(0.05, this.sfxBus), 160);
    // rosnado curto
    const r = c.createOscillator(); r.type = 'sawtooth';
    r.frequency.setValueAtTime(95, t + 0.05); r.frequency.linearRampToValueAtTime(70, t + 0.6);
    const am = c.createOscillator(); am.frequency.value = 28; const ag = c.createGain(); ag.gain.value = 0.5;
    const rg = c.createGain(); rg.gain.setValueAtTime(0.0001, t + 0.05); rg.gain.linearRampToValueAtTime(0.09, t + 0.15); rg.gain.linearRampToValueAtTime(0.0001, t + 0.65);
    const rb = c.createBiquadFilter(); rb.type = 'bandpass'; rb.frequency.value = 420; rb.Q.value = 2;
    am.connect(ag); ag.connect(rg.gain);
    r.connect(rb); rb.connect(rg); rg.connect(out); r.start(t + 0.05); am.start(t + 0.05); r.stop(t + 0.7); am.stop(t + 0.7);
    // embaralhada (muitas cartas raspando)
    for (let i = 0; i < 16; i++) {
      const t0 = t + 0.35 + i * 0.045 + rnd(0, 0.02);
      const s = this.noiseSrc(); const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = rnd(2500, 4200); b.Q.value = 1.5;
      const gs = c.createGain(); this.env(gs, t0, 0.002, 0.09, 0.035);
      s.connect(b); b.connect(gs); gs.connect(out); s.start(t0, Math.random()); s.stop(t0 + 0.06);
    }
    this.whoosh(t + 0.3, 0.9, 700, 2400, 0.08, out, 1);
  }

  // Extração Sombria: um sopro ao contrário puxa a sombra da mesa, com um grave curto e duas notas escuras.
  abExtract(t, out) {
    const c = this.ctx;
    const n = this.noiseSrc(); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3;
    bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(2400, t + 0.7);
    const gn = c.createGain(); gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.16, t + 0.66); gn.gain.linearRampToValueAtTime(0.0001, t + 0.74);
    n.connect(bp); bp.connect(gn); gn.connect(out); n.start(t, Math.random()); n.stop(t + 0.8);
    for (const [f, det] of [[61.7, 0], [92.5, 7]]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.detune.value = det; o.frequency.setValueAtTime(f * 1.4, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.5);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.07, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
      o.connect(lp); lp.connect(g); g.connect(out); o.start(t); o.stop(t + 1.15);
    }
    [58, 65].forEach((m, i) => this.bell(midi(m), t + 0.78 + i * 0.13, 0.06, 0.8, out, i ? 0.4 : -0.4));
    const s = this.noiseSrc(); const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = 3400; b.Q.value = 2;
    const gs = c.createGain(); this.env(gs, t + 0.76, 0.001, 0.2, 0.04);
    s.connect(b); b.connect(gs); gs.connect(out); s.start(t + 0.76, Math.random()); s.stop(t + 0.84);
  }

  // Sentinela Espectral: um sopro frio sobe, três notas de vidro e um sussurro que fica no ar.
  abSentinel(t, out) {
    const c = this.ctx;
    this.whoosh(t, 0.9, 300, 2400, 0.1, out, 1.4);
    [69, 76, 81].forEach((m, i) => this.bell(midi(m), t + 0.25 + i * 0.2, 0.07, 1.1, out, i - 1));
    for (const [f, dt] of [[220, 0.5], [329.6, 0.62]]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f, t + dt); o.frequency.linearRampToValueAtTime(f * 1.02, t + dt + 1.2);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t + dt); g.gain.linearRampToValueAtTime(0.05, t + dt + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 1.4);
      o.connect(g); g.connect(out); o.start(t + dt); o.stop(t + dt + 1.45);
    }
    const n = this.noiseSrc(); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 6;
    const gn = c.createGain(); gn.gain.setValueAtTime(0.0001, t + 0.7); gn.gain.linearRampToValueAtTime(0.05, t + 0.95); gn.gain.linearRampToValueAtTime(0.0001, t + 1.5);
    n.connect(bp); bp.connect(gn); gn.connect(out); n.start(t + 0.7, Math.random()); n.stop(t + 1.55);
  }

  // Grito espectral: duas vozes agudas que sobem e caem desafinadas, com chiado e um eco grave.
  abScream(t, out) {
    const c = this.ctx;
    for (const [f0, f1, f2, type, vol, det] of [[520, 1480, 620, 'sawtooth', 0.11, 0], [540, 1560, 700, 'square', 0.05, 9], [260, 760, 300, 'sawtooth', 0.07, -7]]) {
      const o = c.createOscillator(); o.type = type; o.detune.value = det;
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 0.22); o.frequency.setValueAtTime(f1, t + 0.55); o.frequency.exponentialRampToValueAtTime(f2, t + 1.25);
      // tremor na voz
      const lfo = c.createOscillator(); lfo.frequency.value = 17; const lg = c.createGain(); lg.gain.value = 38; lfo.connect(lg); lg.connect(o.frequency);
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(1400, t); bp.frequency.linearRampToValueAtTime(2600, t + 0.3); bp.frequency.linearRampToValueAtTime(1100, t + 1.25); bp.Q.value = 2.2;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.07); g.gain.setValueAtTime(vol, t + 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.35);
      o.connect(bp); bp.connect(g); g.connect(out); o.start(t); lfo.start(t); o.stop(t + 1.4); lfo.stop(t + 1.4);
    }
    const n = this.noiseSrc(); const hp = c.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 3400; hp.Q.value = 1.2;
    const gn = c.createGain(); gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(0.12, t + 0.1); gn.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    n.connect(hp); hp.connect(gn); gn.connect(out); n.start(t, Math.random()); n.stop(t + 1.25);
    const o = c.createOscillator(); o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.9);
    const g = c.createGain(); this.env(g, t, 0.01, 0.4, 0.9);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 1.0);
  }

  // Mãos Fantasmas: o sopro vai, a carta estala ao ser puxada e o sopro volta com um sininho pálido.
  abGhostHands(t, out) {
    const c = this.ctx;
    this.whoosh(t + 0.08, 0.5, 500, 2600, 0.11, out, 1.3);
    const s0 = t + 0.62;
    for (const dt of [0, 0.05]) {
      const s = this.noiseSrc(); const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = 3200 + dt * 9000; b.Q.value = 2;
      const gs = c.createGain(); this.env(gs, s0 + dt, 0.001, 0.26, 0.04);
      s.connect(b); b.connect(gs); gs.connect(out); s.start(s0 + dt, Math.random()); s.stop(s0 + dt + 0.07);
    }
    this.whoosh(s0 + 0.1, 0.6, 2600, 600, 0.1, out, 1.3);
    [86, 79, 83].forEach((m, i) => this.bell(midi(m), s0 + 0.15 + i * 0.16, 0.04, 0.7, out, i - 1));
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(880, t + 0.1); o.frequency.exponentialRampToValueAtTime(440, t + 1.3);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t + 0.1); g.gain.linearRampToValueAtTime(0.035, t + 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    o.connect(g); g.connect(out); o.start(t + 0.1); o.stop(t + 1.45);
  }

  // Comer Vira: a mordida seca, o papel sendo mastigado e a engolida.
  abChomp(t, out) {
    const c = this.ctx;
    const bite = (t0, vol) => {
      const o = c.createOscillator(); o.frequency.setValueAtTime(190, t0); o.frequency.exponentialRampToValueAtTime(70, t0 + 0.08);
      const g = c.createGain(); this.env(g, t0, 0.002, vol, 0.09);
      o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + 0.12);
      const k = this.noiseSrc(); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = rnd(1800, 3200); bp.Q.value = 1.4;
      const gk = c.createGain(); this.env(gk, t0, 0.001, vol * 0.7, 0.07);
      k.connect(bp); bp.connect(gk); gk.connect(out); k.start(t0, Math.random()); k.stop(t0 + 0.1);
    };
    bite(t, 0.6);
    for (let i = 0; i < 4; i++) bite(t + 0.2 + i * 0.13 + rnd(0, 0.02), 0.22);
    // engolida
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(300, t + 0.82); o.frequency.exponentialRampToValueAtTime(110, t + 0.98);
    const g = c.createGain(); this.env(g, t + 0.82, 0.01, 0.3, 0.16);
    o.connect(g); g.connect(out); o.start(t + 0.82); o.stop(t + 1.05);
  }

  // Pancada Rápida: um zunido de vento, o golpe seco e a embaralhada inteira em meio segundo.
  abPancadaFast(t, out) {
    const c = this.ctx;
    this.whoosh(t, 0.12, 900, 5200, 0.16, out, 0.8);
    const o = c.createOscillator(); o.frequency.setValueAtTime(150, t + 0.02); o.frequency.exponentialRampToValueAtTime(45, t + 0.2);
    const g = c.createGain(); this.env(g, t + 0.02, 0.002, 1.0, 0.24);
    o.connect(g); g.connect(out); o.start(t + 0.02); o.stop(t + 0.32);
    const k = this.noiseSrc(); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3000; bp.Q.value = 2.5;
    const gk = c.createGain(); this.env(gk, t + 0.02, 0.001, 0.4, 0.05);
    k.connect(bp); bp.connect(gk); gk.connect(out); k.start(t + 0.02, Math.random()); k.stop(t + 0.1);
    this.clink(0.06, out);
    for (let i = 0; i < 14; i++) {
      const t0 = t + 0.1 + i * 0.022 + rnd(0, 0.008);
      const s = this.noiseSrc(); const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = rnd(3200, 5400); b.Q.value = 1.5;
      const gs = c.createGain(); this.env(gs, t0, 0.001, 0.08, 0.022);
      s.connect(b); b.connect(gs); gs.connect(out); s.start(t0, Math.random()); s.stop(t0 + 0.04);
    }
    this.whoosh(t + 0.1, 0.36, 1400, 5200, 0.09, out, 1);
  }

  // Troca Rápida: vai e volta num sopro, a carta estala ao virar e um sininho marca a vira nova.
  abSwapVira(t, out) {
    const c = this.ctx;
    this.whoosh(t, 0.14, 800, 5000, 0.15, out, 0.9);
    this.whoosh(t + 0.2, 0.14, 5000, 900, 0.12, out, 0.9);
    for (const dt of [0.14, 0.3]) {
      const s = this.noiseSrc(); const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = 3600; b.Q.value = 2;
      const gs = c.createGain(); this.env(gs, t + dt, 0.001, 0.2, 0.03);
      s.connect(b); b.connect(gs); gs.connect(out); s.start(t + dt, Math.random()); s.stop(t + dt + 0.05);
    }
    [84, 91].forEach((m, i) => this.bell(midi(m), t + 0.4 + i * 0.07, 0.05, 0.5, out));
  }

  // Gota de Fogo: a faísca acende, a bolinha assobia no ar e estoura em chamas que crepitam.
  abFire(t, out) {
    const c = this.ctx;
    this.whoosh(t, 0.16, 400, 1800, 0.08, out, 1.2);
    this.whoosh(t + 0.12, 0.5, 700, 2200, 0.12, out, 0.9);
    const s0 = t + 0.66;
    const o = c.createOscillator(); o.frequency.setValueAtTime(140, s0); o.frequency.exponentialRampToValueAtTime(48, s0 + 0.3);
    const g = c.createGain(); this.env(g, s0, 0.003, 0.55, 0.32);
    o.connect(g); g.connect(out); o.start(s0); o.stop(s0 + 0.4);
    const n = this.noiseSrc(); const lp = c.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3800, s0); lp.frequency.exponentialRampToValueAtTime(500, s0 + 0.9);
    const gn = c.createGain(); gn.gain.setValueAtTime(0.0001, s0); gn.gain.linearRampToValueAtTime(0.22, s0 + 0.03); gn.gain.exponentialRampToValueAtTime(0.0001, s0 + 1.0);
    n.connect(lp); lp.connect(gn); gn.connect(out); n.start(s0, Math.random()); n.stop(s0 + 1.05);
    // crepitar da carta queimando
    for (let i = 0; i < 16; i++) {
      const t0 = s0 + 0.08 + rnd(0, 0.95);
      const k = this.noiseSrc(); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = rnd(1800, 5200); bp.Q.value = 4;
      const gk = c.createGain(); this.env(gk, t0, 0.001, rnd(0.05, 0.13), 0.02);
      k.connect(bp); bp.connect(gk); gk.connect(out); k.start(t0, Math.random()); k.stop(t0 + 0.04);
    }
  }

  // Relâmpago: o zumbido da carga, o estalo seco e o trovão rolando atrás.
  abBolt(t, out) {
    const c = this.ctx;
    const z = c.createOscillator(); z.type = 'sawtooth';
    z.frequency.setValueAtTime(180, t); z.frequency.exponentialRampToValueAtTime(1400, t + 0.24);
    const zg = c.createGain(); zg.gain.setValueAtTime(0.0001, t); zg.gain.linearRampToValueAtTime(0.05, t + 0.2); zg.gain.linearRampToValueAtTime(0.0001, t + 0.27);
    const zb = c.createBiquadFilter(); zb.type = 'bandpass'; zb.frequency.value = 1800; zb.Q.value = 1;
    z.connect(zb); zb.connect(zg); zg.connect(out); z.start(t); z.stop(t + 0.3);
    const s0 = t + 0.26;
    for (const [dt, v] of [[0, 0.5], [0.05, 0.28], [0.11, 0.2]]) {
      const k = this.noiseSrc(); const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
      const gk = c.createGain(); this.env(gk, s0 + dt, 0.001, v, 0.07);
      k.connect(hp); hp.connect(gk); gk.connect(out); k.start(s0 + dt, Math.random()); k.stop(s0 + dt + 0.12);
    }
    // faíscas elétricas
    for (let i = 0; i < 9; i++) {
      const t0 = s0 + rnd(0, 0.45);
      const o = c.createOscillator(); o.type = 'square'; o.frequency.value = rnd(1400, 4200);
      const g = c.createGain(); this.env(g, t0, 0.001, 0.03, 0.02);
      o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + 0.04);
    }
    // trovão
    const n = this.noiseSrc(); const lp = c.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, s0); lp.frequency.exponentialRampToValueAtTime(90, s0 + 1.3);
    const gn = c.createGain(); gn.gain.setValueAtTime(0.0001, s0); gn.gain.linearRampToValueAtTime(0.5, s0 + 0.04); gn.gain.exponentialRampToValueAtTime(0.0001, s0 + 1.4);
    n.connect(lp); lp.connect(gn); gn.connect(out); n.start(s0, Math.random()); n.stop(s0 + 1.45);
    const o = c.createOscillator(); o.frequency.setValueAtTime(70, s0); o.frequency.exponentialRampToValueAtTime(30, s0 + 0.7);
    const g = c.createGain(); this.env(g, s0, 0.004, 0.5, 0.7);
    o.connect(g); g.connect(out); o.start(s0); o.stop(s0 + 0.8);
  }

  // Fluxo de Gelo: um sopro longo e frio, cristais tilintando e a carta estilhaçando no fim.
  abIce(t, out) {
    const c = this.ctx;
    const n = this.noiseSrc(); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(1500, t + 0.08); bp.frequency.linearRampToValueAtTime(3600, t + 0.5); bp.frequency.linearRampToValueAtTime(2400, t + 1.35);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t + 0.08); g.gain.linearRampToValueAtTime(0.16, t + 0.28); g.gain.setValueAtTime(0.16, t + 1.15); g.gain.linearRampToValueAtTime(0.0001, t + 1.4);
    n.connect(bp); bp.connect(g); g.connect(out); n.start(t + 0.08, Math.random()); n.stop(t + 1.45);
    for (let i = 0; i < 9; i++) this.bell(rnd(2600, 5200), t + 0.35 + i * 0.1 + rnd(0, 0.04), 0.018, 0.25, out, rnd(-0.5, 0.5));
    // estilhaço
    const s0 = t + 1.42;
    for (let i = 0; i < 7; i++) this.bell(rnd(1900, 6000), s0 + rnd(0, 0.12), 0.04, 0.3, out, rnd(-0.6, 0.6));
    const k = this.noiseSrc(); const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3200;
    const gk = c.createGain(); this.env(gk, s0, 0.001, 0.3, 0.16);
    k.connect(hp); hp.connect(gk); gk.connect(out); k.start(s0, Math.random()); k.stop(s0 + 0.22);
  }

  // Moldar Sombras: zumbido grave que engole o som, sussurros e a carta se refazendo.
  abShadow(t, out) {
    const c = this.ctx;
    // drone grave descendo (a sala escurece)
    for (const [f, det] of [[55, 0], [55 * 1.5, 6], [58.3, -4]]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 1.3, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.6); o.detune.value = det;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(220, t + 1.2);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.06, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
      o.connect(lp); lp.connect(g); g.connect(out); o.start(t); o.stop(t + 1.7);
    }
    // sussurros: ruído com formantes que mudam
    for (let i = 0; i < 3; i++) {
      const t0 = t + 0.1 + i * 0.22;
      const n = this.noiseSrc();
      const b = c.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = 9;
      b.frequency.setValueAtTime(pick([700, 1100, 1600]), t0); b.frequency.linearRampToValueAtTime(pick([900, 1300, 2100]), t0 + 0.35);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.09, t0 + 0.08); g.gain.linearRampToValueAtTime(0.0001, t0 + 0.4);
      const p = c.createStereoPanner ? c.createStereoPanner() : null;
      n.connect(b); b.connect(g);
      if (p) { p.pan.value = (i - 1) * 0.7; g.connect(p); p.connect(out); } else g.connect(out);
      n.start(t0, Math.random()); n.stop(t0 + 0.45);
    }
    // a carta se refaz: varredura ao contrário + acorde com trítono e um "tum" final
    this.whoosh(t + 0.45, 0.45, 300, 3200, 0.1, out, 1.6);
    [57, 63, 69, 72].forEach((m, i) => this.bell(midi(m), t + 0.9 + i * 0.05, 0.035, 0.9, out, (i - 1.5) * 0.3));
    const o = c.createOscillator(); o.frequency.setValueAtTime(140, t + 0.9); o.frequency.exponentialRampToValueAtTime(48, t + 1.2);
    const g = c.createGain(); this.env(g, t + 0.9, 0.002, 0.25, 0.35);
    o.connect(g); g.connect(out); o.start(t + 0.9); o.stop(t + 1.3);
  }

  // Substituição: piscadela mágica, duas cartas cruzando (glissandos opostos) e sinos violeta.
  abSubst(t, out, swapped) {
    const c = this.ctx;
    // "piscadela": sino curto e grave + sopro
    this.bell(midi(69), t, 0.05, 0.8, out);
    this.whoosh(t, 0.4, 300, 1800, 0.08, out, 1.2);
    // duas vozes que se cruzam (uma sobe, outra desce)
    const glide = (f0, f1, pan, start) => {
      const o = c.createOscillator(); o.type = 'triangle';
      o.frequency.setValueAtTime(f0, start); o.frequency.exponentialRampToValueAtTime(f1, start + 0.7);
      const vib = c.createOscillator(); vib.frequency.value = 7; const vg = c.createGain(); vg.gain.value = 9;
      vib.connect(vg); vg.connect(o.frequency);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, start); g.gain.linearRampToValueAtTime(0.07, start + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, start + 0.85);
      const p = c.createStereoPanner ? c.createStereoPanner() : null;
      if (p) { p.pan.setValueAtTime(pan, start); p.pan.linearRampToValueAtTime(-pan, start + 0.7); o.connect(g); g.connect(p); p.connect(out); } else { o.connect(g); g.connect(out); }
      o.start(start); vib.start(start); o.stop(start + 0.9); vib.stop(start + 0.9);
    };
    if (swapped) {
      glide(midi(62), midi(81), -0.7, t + 0.25);
      glide(midi(81), midi(62), 0.7, t + 0.25);
      this.whoosh(t + 0.3, 0.6, 2400, 700, 0.1, out, 2);
      this.whoosh(t + 0.35, 0.6, 700, 2400, 0.1, out, 2);
      // chegada: arpejo em modo frígio, misterioso
      [74, 75, 79, 82, 86].forEach((m, i) => this.bell(midi(m), t + 1.0 + i * 0.06, 0.04, 0.6, out, (i - 2) * 0.3));
    } else {
      glide(midi(74), midi(70), 0, t + 0.25);
      // o feitiço volta e se desfaz: descida curta e abafada
      const o = c.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(midi(67), t + 0.95); o.frequency.exponentialRampToValueAtTime(midi(55), t + 1.6);
      const g = c.createGain(); this.env(g, t + 0.95, 0.03, 0.08, 0.7);
      o.connect(g); g.connect(out); o.start(t + 0.95); o.stop(t + 1.7);
    }
  }

  // Carta na Manga: puxada rápida, lâmina de metal e brilho arcano.
  abManga(t, out) {
    const c = this.ctx;
    this.whoosh(t, 0.22, 2500, 600, 0.18, out, 2);
    // "shink" da carta de metal
    for (const [f, v] of [[3100, 0.05], [5200, 0.035], [7900, 0.02]]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f * 1.04, t + 0.2); o.frequency.exponentialRampToValueAtTime(f, t + 0.5);
      const g = c.createGain(); this.env(g, t + 0.2, 0.002, v, 0.6);
      o.connect(g); g.connect(out); o.start(t + 0.2); o.stop(t + 0.9);
    }
    const n = this.noiseSrc(); const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6000;
    const gn = c.createGain(); this.env(gn, t + 0.2, 0.001, 0.12, 0.25);
    n.connect(hp); hp.connect(gn); gn.connect(out); n.start(t + 0.2, Math.random()); n.stop(t + 0.5);
    // arpejo arcano descendente-ascendente
    [79, 75, 82, 86, 91].forEach((m, i) => this.bell(midi(m), t + 0.32 + i * 0.065, 0.035, 0.5, out, (i - 2) * 0.25));
  }

  // Telepatia: zumbido mental que pulsa (batimento entre vozes) e sinos violeta que ecoam.
  abTelepathy(t, out) {
    const c = this.ctx;
    for (const [m, det] of [[57, 0], [57, 9], [64, -6], [69, 5]]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = midi(m); o.detune.value = det;
      const trem = c.createOscillator(); trem.frequency.value = 5.5; const tg = c.createGain(); tg.gain.value = 0.02;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.03, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
      trem.connect(tg); tg.connect(g.gain);
      o.connect(g); g.connect(out); o.start(t); trem.start(t); o.stop(t + 2.3); trem.stop(t + 2.3);
    }
    // ondas: sopros que vão e voltam
    for (let i = 0; i < 3; i++) this.whoosh(t + i * 0.28, 0.5, 600, 1600, 0.05, out, 3);
    // eco: o mesmo sino cada vez mais baixo, alternando os lados
    [0, 1, 2, 3, 4].forEach((i) => this.bell(midi(i % 2 ? 84 : 88), t + 0.5 + i * 0.18, 0.04 * 0.72 ** i, 0.8, out, i % 2 ? 0.6 : -0.6));
  }

  // Substituição Total: redemoinho de cartas (vários glissandos cruzando) e acorde grande.
  abSubstTotal(t, out) {
    const c = this.ctx;
    this.bell(midi(57), t, 0.06, 1.2, out);
    this.whoosh(t, 1.2, 300, 3000, 0.12, out, 0.9);
    for (let i = 0; i < 3; i++) {
      const st = t + 0.2 + i * 0.12;
      for (const [f0, f1, pan] of [[midi(60 + i * 3), midi(84 - i * 3), -0.7], [midi(84 - i * 3), midi(60 + i * 3), 0.7]]) {
        const o = c.createOscillator(); o.type = 'triangle';
        o.frequency.setValueAtTime(f0, st); o.frequency.exponentialRampToValueAtTime(f1, st + 0.8);
        const g = c.createGain(); g.gain.setValueAtTime(0.0001, st); g.gain.linearRampToValueAtTime(0.04, st + 0.1); g.gain.exponentialRampToValueAtTime(0.0001, st + 0.9);
        const p = c.createStereoPanner ? c.createStereoPanner() : null;
        if (p) { p.pan.setValueAtTime(pan, st); p.pan.linearRampToValueAtTime(-pan, st + 0.8); o.connect(g); g.connect(p); p.connect(out); } else { o.connect(g); g.connect(out); }
        o.start(st); o.stop(st + 1);
      }
    }
    [69, 72, 76, 79, 84, 88].forEach((m, i) => this.bell(midi(m), t + 1.2 + i * 0.05, 0.04, 0.9, out, (i - 2.5) * 0.25));
  }

  // Persuasão: voz grave e mansa (um "hmm" de taverneiro) e uma melodia de caixinha que hipnotiza.
  abPersuade(t, out) {
    const c = this.ctx;
    this.syllable(110, 0.12, 'o', t, out, 0.45);
    this.syllable(98, 0.1, 'a', t + 0.4, out, 0.4);
    [72, 76, 79, 76, 72, 76, 79, 84].forEach((m, i) => this.bell(midi(m), t + 0.25 + i * 0.16, 0.03, 0.5, out, Math.sin(i) * 0.5));
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = midi(48);
    const vib = c.createOscillator(); vib.frequency.value = 3; const vg = c.createGain(); vg.gain.value = 4; vib.connect(vg); vg.connect(o.frequency);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
    o.connect(g); g.connect(out); o.start(t); vib.start(t); o.stop(t + 1.9); vib.stop(t + 1.9);
  }

  // Falsificação: pena riscando o papel e o "tum" do carimbo, com um brilho de ouro.
  abForge(t, out) {
    const c = this.ctx;
    for (let i = 0; i < 4; i++) {
      const n = this.noiseSrc(); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3;
      bp.frequency.setValueAtTime(3500 + i * 400, t + i * 0.09); bp.frequency.linearRampToValueAtTime(5200, t + i * 0.09 + 0.07);
      const g = c.createGain(); this.env(g, t + i * 0.09, 0.005, 0.07, 0.08);
      n.connect(bp); bp.connect(g); g.connect(out); n.start(t + i * 0.09, Math.random()); n.stop(t + i * 0.09 + 0.12);
    }
    this.drum(t + 0.55, true, out, 0.9);
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(180, t + 0.55); o.frequency.exponentialRampToValueAtTime(70, t + 0.7);
    const g = c.createGain(); this.env(g, t + 0.55, 0.002, 0.18, 0.2);
    o.connect(g); g.connect(out); o.start(t + 0.55); o.stop(t + 0.8);
    [79, 84, 88, 91].forEach((m, i) => this.bell(midi(m), t + 0.65 + i * 0.05, 0.035, 0.6, out, (i - 1.5) * 0.3));
  }

  // Jogar Cerveja: líquido derramando (ruído borbulhante) e o "splash" na carta.
  abBeer(t, out, soaked = false) {
    const c = this.ctx;
    if (!soaked) {
      this.clink(0.1, out);
      // gargarejo: ruído filtrado com bolhas
      const n = this.noiseSrc(); const lp = c.createBiquadFilter(); lp.type = 'bandpass'; lp.Q.value = 2;
      lp.frequency.setValueAtTime(500, t + 0.05); lp.frequency.linearRampToValueAtTime(1400, t + 0.55);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t + 0.05); g.gain.linearRampToValueAtTime(0.12, t + 0.15); g.gain.linearRampToValueAtTime(0.0001, t + 0.65);
      n.connect(lp); lp.connect(g); g.connect(out); n.start(t + 0.05, Math.random()); n.stop(t + 0.7);
      for (let i = 0; i < 9; i++) {
        const st = t + 0.08 + i * 0.06 + rnd(0, 0.03);
        const o = c.createOscillator(); o.type = 'sine'; const f = rnd(500, 1100);
        o.frequency.setValueAtTime(f, st); o.frequency.exponentialRampToValueAtTime(f * 1.8, st + 0.05);
        const bg = c.createGain(); this.env(bg, st, 0.003, 0.04, 0.06);
        o.connect(bg); bg.connect(out); o.start(st); o.stop(st + 0.1);
      }
    }
    // splash
    const s0 = t + (soaked ? 0 : 0.62);
    const n2 = this.noiseSrc(); const hp = c.createBiquadFilter(); hp.type = 'lowpass';
    hp.frequency.setValueAtTime(5000, s0); hp.frequency.exponentialRampToValueAtTime(600, s0 + 0.4);
    const g2 = c.createGain(); this.env(g2, s0, 0.004, 0.2, 0.45);
    n2.connect(hp); hp.connect(g2); g2.connect(out); n2.start(s0, Math.random()); n2.stop(s0 + 0.5);
    for (let i = 0; i < 5; i++) {
      const st = s0 + 0.08 + i * 0.07; const o = c.createOscillator(); o.type = 'sine';
      const f = rnd(900, 1500); o.frequency.setValueAtTime(f, st); o.frequency.exponentialRampToValueAtTime(f * 0.5, st + 0.06);
      const bg = c.createGain(); this.env(bg, st, 0.002, 0.03, 0.07); o.connect(bg); bg.connect(out); o.start(st); o.stop(st + 0.1);
    }
  }
}
