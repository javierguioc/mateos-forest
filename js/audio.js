// Audio 100 % sintetizado con Web Audio API (sin archivos de sonido).
export class AudioEngine {
  constructor() { this.ctx = null; this.volume = 0.8; this.t = 0; this.cricketT = 1; this.owlT = 14; this.crackT = 0; this.sanct = 0; this.storm = true; }

  // Debe llamarse desde un gesto del usuario (requisito de iOS/Android).
  init() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    const comp = ctx.createDynamicsCompressor(); comp.connect(ctx.destination);
    this.master = G(this.volume, comp);
    // Eco suave (da sensación de espacio)
    this.send = G(0.3);
    const d1 = ctx.createDelay(1), d2 = ctx.createDelay(1), lp = ctx.createBiquadFilter(), fb = G(0.36);
    d1.delayTime.value = 0.19; d2.delayTime.value = 0.31; lp.type = 'lowpass'; lp.frequency.value = 2200;
    this.send.connect(d1); d1.connect(lp); lp.connect(fb); fb.connect(d2); d2.connect(d1); lp.connect(this.master);
    // Ruido blanco y marrón
    const len = ctx.sampleRate * 3;
    this.white = ctx.createBuffer(1, len, ctx.sampleRate); this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = this.white.getChannelData(0), b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { w[i] = Math.random() * 2 - 1; last = (last + 0.02 * w[i]) / 1.02; b[i] = last * 3.5; }
    this.forestBus = G(1, this.master); this.sanctBus = G(0, this.master);
    const loop = (buf, type, freq, q, gain, bus) => {
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = G(gain, bus); s.connect(f); f.connect(g); s.start();
      return { f, g };
    };
    this.wind = loop(this.white, 'bandpass', 420, 0.7, 0.05, this.forestBus);
    this.leaves = loop(this.white, 'highpass', 3200, 0.5, 0.008, this.forestBus);
    this.room = loop(this.brown, 'lowpass', 220, 0.5, 0.25, this.sanctBus);
    // Grillos
    this.crickets = [4300, 4950].map((f, i) => {
      const o = ctx.createOscillator(); o.frequency.value = f; const g = G(0);
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : G(1); if (p.pan) p.pan.value = i ? 0.6 : -0.6;
      o.connect(g); g.connect(p); p.connect(this.forestBus); o.start(); return g;
    });
    // Zumbido grave del santuario
    [55, 82.5, 110.4].forEach((f, i) => { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(G(0.035 - i * 0.008, this.sanctBus)); o.start(); });
  }
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume(); }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }

  // Mezcla por habitación y eventos aleatorios (grillos, búho, crepitar).
  update(dt, sanct, vest) {
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime; this.t += dt; this.sanct = sanct;
    this.forestBus.gain.setTargetAtTime(1 - 0.8 * sanct - 0.55 * vest, now, 0.3);
    this.sanctBus.gain.setTargetAtTime(sanct, now, 0.3);
    const gust = 0.5 + 0.3 * Math.sin(this.t * 0.13) + 0.2 * Math.sin(this.t * 0.31 + 1.7);
    const boost = this.storm ? 1.5 : 0.8;
    this.wind.g.gain.setTargetAtTime((0.03 + 0.07 * gust) * boost, now, 0.6);
    this.wind.f.frequency.setTargetAtTime(320 + 300 * gust, now, 0.6);
    this.leaves.g.gain.setTargetAtTime((0.004 + 0.014 * gust * gust) * boost, now, 0.5);
    if ((this.cricketT -= dt) <= 0) {
      this.cricketT = 0.45 + Math.random() * 1.3;
      const g = this.crickets[Math.random() < 0.5 ? 0 : 1].gain, n = 3 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) { const t0 = now + i * 0.07; g.setValueAtTime(0, t0); g.linearRampToValueAtTime(0.016, t0 + 0.012); g.linearRampToValueAtTime(0, t0 + 0.05); }
    }
    if ((this.owlT -= dt) <= 0) {
      this.owlT = 24 + Math.random() * 28;
      if (sanct < 0.5) [0, 0.55].forEach((d, i) => this.tone(i ? 370 : 410, 0.4, 0.05, 'sine', now + d, this.forestBus, 0.92));
    }
    if (sanct > 0.2 && (this.crackT -= dt) <= 0) {
      this.crackT = 0.08 + Math.random() * 0.5;
      this.noise(0.02 + Math.random() * 0.02, 'highpass', 1800, 0.015 + Math.random() * 0.03, this.sanctBus, this.white);
    }
  }

  tone(freq, dur, vol, type = 'sine', when, dest, glide = 1) {
    const ctx = this.ctx; if (!ctx) return;
    const t0 = when || ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0); if (glide !== 1) o.frequency.exponentialRampToValueAtTime(freq * glide, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(dest || this.master); g.connect(this.send); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  noise(dur, type, freq, vol, dest, buf, when, freqEnd) {
    const ctx = this.ctx; if (!ctx) return;
    const t0 = when || ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = buf || this.white; s.loop = true; f.type = type; f.frequency.setValueAtTime(freq, t0);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.08, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(dest || this.master); s.start(t0, Math.random() * 2); s.stop(t0 + dur + 0.05);
    return g;
  }
  chime(freq, vol = 0.12, when) { this.tone(freq, 1.8, vol, 'sine', when); this.tone(freq * 2.76, 0.9, vol * 0.3, 'sine', when); }
  pickup() { const n = this.ctx ? this.ctx.currentTime : 0; [523, 659, 784, 1047].forEach((f, i) => this.chime(f, 0.09, n + i * 0.09)); }
  place(i) { this.chime([392, 494, 587][i % 3], 0.13); }
  light(i) { this.chime([330, 392, 494, 587][i % 4], 0.13); this.noise(0.5, 'bandpass', 900, 0.08); }
  error() { if (!this.ctx) return; const n = this.ctx.currentTime; this.tone(140, 0.7, 0.14, 'sawtooth', n, null, 0.5); this.tone(147, 0.7, 0.1, 'sine', n, null, 0.5); }
  click() { this.tone(880, 0.08, 0.04, 'triangle'); }
  footstep(stone) {
    if (!this.ctx) return;
    this.noise(0.09, 'bandpass', stone ? 950 : 420, stone ? 0.09 : 0.11);
    if (!stone) this.noise(0.12, 'highpass', 2600, 0.03);
  }
  doorCreak() {
    const ctx = this.ctx; if (!ctx) return;
    const t0 = ctx.currentTime, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 6;
    for (let i = 0; i <= 12; i++) o.frequency.linearRampToValueAtTime(62 + Math.random() * 60, t0 + i * 0.2);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.5);
    o.connect(f); f.connect(g); g.connect(this.master); g.connect(this.send); o.start(t0); o.stop(t0 + 2.6);
    this.noise(0.5, 'lowpass', 120, 0.5, null, this.brown, t0 + 2.4);
  }
  stoneRumble(dur = 3.4) { this.noise(dur, 'lowpass', 150, 0.9, null, this.brown); this.noise(dur, 'bandpass', 500, 0.06); }
  thunder(delay = 1) {
    const ctx = this.ctx; if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    this.noise(4.5, 'lowpass', 420, 0.75, null, this.brown, t0, 70);
    this.noise(2.6, 'lowpass', 200, 0.5, null, this.brown, t0 + 0.7, 60);
  }
  whoosh() { this.noise(2.2, 'bandpass', 300, 0.3, null, this.white, null, 1400); }
  victory() { const n = this.ctx ? this.ctx.currentTime : 0; [294, 370, 440, 587, 740, 880].forEach((f, i) => this.chime(f, 0.1, n + i * 0.16)); }
}
