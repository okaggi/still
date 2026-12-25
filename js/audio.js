/* All sound is synthesised here, live, with Web Audio. No recordings, nothing to license. */
(function (root) {
  const Still = root.Still = root.Still || {};
  class Sound {
    constructor() { this.on = true; this.ctx = null; this.last = new Map(); }

    start() {
      if (this.ctx) { if (this.on) this.ctx.resume(); return; }
      const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return;
      try { this.ctx = new AC(); } catch (e) { return; }
      const c = this.ctx, sr = c.sampleRate;
      this.master = c.createGain(); this.master.gain.value = 0;
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
      this.master.connect(comp); comp.connect(c.destination);
      const noise = this.noise = c.createBuffer(2, sr * 6, sr);
      for (let ch = 0; ch < 2; ch++) { const d = noise.getChannelData(ch); let b = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = (b + 0.03 * w) / 1.03; d[i] = b * 2.6 + w * 0.05; } }
      // Open-air reverb: a short, dark tail across the water.
      const ir = c.createBuffer(2, sr * 1.8, sr);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let l = 0; for (let i = 0; i < d.length; i++) { const t = i / d.length, w = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.4); l += (w - l) * (0.5 - 0.42 * t); d[i] = l; } }
      this.verb = c.createConvolver(); this.verb.buffer = ir; const vg = c.createGain(); vg.gain.value = 0.32; this.verb.connect(vg); vg.connect(this.master);

      const bed = (type, f, Q, gain, rate, swing, speed) => {
        const s = c.createBufferSource(); s.buffer = noise; s.loop = true; s.playbackRate.value = rate; s.loopStart = Math.random() * 2;
        const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = Q;
        const g = c.createGain(); g.gain.value = gain; const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = speed; lg.gain.value = gain * swing;
        lfo.connect(lg); lg.connect(g.gain); s.connect(fl); fl.connect(g); g.connect(this.master); s.start(); lfo.start();
      };
      bed('lowpass', 340, 0.3, 0.16, 0.7, 0.45, 0.05);     // wind over the lake
      bed('bandpass', 620, 0.7, 0.10, 1.0, 0.85, 0.13);    // small waves
      bed('bandpass', 1500, 0.9, 0.035, 1.2, 0.95, 0.19);  // lapping
      this.master.gain.setTargetAtTime(this.on ? 0.8 : 0, c.currentTime, 1.2);
      this.birds();
    }

    birds() {
      clearTimeout(this.bt);
      this.bt = setTimeout(() => { if (this.on && this.ctx && !document.hidden) this.bird(); this.birds(); }, 9000 + Math.random() * 17000);
    }
    bird() {
      const c = this.ctx, t0 = c.currentTime + 0.05, f = 1700 + Math.random() * 900, n = 2 + Math.floor(Math.random() * 3), pan = this.pan(Math.random() * 1.6 - 0.8);
      const g = c.createGain(); g.gain.value = 0.02; g.connect(pan); pan.connect(this.verb);
      for (let i = 0; i < n; i++) {
        const o = c.createOscillator(), e = c.createGain(), t = t0 + i * (0.24 + Math.random() * 0.08), k = 1 + (Math.random() - 0.5) * 0.22;
        o.frequency.setValueAtTime(f * k * 1.12, t); o.frequency.exponentialRampToValueAtTime(f * k, t + 0.16);
        e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(1, t + 0.03); e.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        o.connect(e); e.connect(g); o.start(t); o.stop(t + 0.25);
      }
    }
    pan(v) { const c = this.ctx; if (!c.createStereoPanner) return c.createGain(); const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, v)); return p; }

    ready() { return this.on && this.ctx && this.ctx.state === 'running'; }

    // Stone on stone: a few inharmonic, very short resonances, a dry tick, and a low knock for weight.
    knock(speed, area, x, key) {
      if (!this.ready()) return;
      const c = this.ctx, t = c.currentTime; if (t - (this.last.get(key) || -1) < 0.07) return; this.last.set(key, t); if (this.last.size > 300) this.last.clear();
      const v = Math.min(1, Math.pow(speed / 6, 1.25)); if (v < 0.006) return;
      const size = Math.sqrt(area / 9000), f0 = 1180 / size * (0.94 + Math.random() * 0.12), out = c.createGain(), pan = this.pan(x / 700);
      out.gain.value = Math.min(0.55, 0.05 + v * 0.6); out.connect(pan); pan.connect(this.master); pan.connect(this.verb);
      for (const [r, a, d] of [[1, 0.5, 0.055], [1.57, 0.34, 0.04], [2.41, 0.2 + v * 0.2, 0.026], [3.63, 0.06 + v * 0.2, 0.016]]) {
        const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f0 * r; g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(0.0008, t + d * (1 + size * 0.7)); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.2);
      }
      const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(210 / size, t); o.frequency.exponentialRampToValueAtTime(95 / size, t + 0.07); g.gain.setValueAtTime(0.7 * v + 0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.12);
      this.burst(t, 2600, 0.8, 0.5 + v, 0.014, out);
    }
    burst(t, f, Q, gain, dur, out) {
      const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise; const fl = c.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = Q;
      const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(fl); fl.connect(g); g.connect(out); s.start(t, Math.random() * 4, dur + 0.05);
    }
    splash(force, x) {
      if (!this.ready()) return;
      const c = this.ctx, t = c.currentTime, out = c.createGain(), pan = this.pan(x / 700); out.gain.value = 0.25 + force * 0.35; out.connect(pan); pan.connect(this.master); pan.connect(this.verb);
      this.burst(t, 700, 0.6, 1.4, 0.34, out);
      const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(150, t + 0.03); o.frequency.exponentialRampToValueAtTime(430, t + 0.17); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.4, t + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.25);
    }
    // A single low bowl for a new best.
    bowl() {
      if (!this.ready()) return; const c = this.ctx, t = c.currentTime;
      for (const [f, a, d] of [[196, 0.10, 4.5], [197.1, 0.07, 4.5], [531, 0.035, 2.6], [1012, 0.012, 1.3]]) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0005, t + d); o.connect(g); g.connect(this.master); g.connect(this.verb); o.start(t); o.stop(t + d); }
    }
    set(on) { this.on = on; if (on) this.start(); if (this.ctx) { if (on) this.ctx.resume(); this.master.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.25); } }
  }
  Still.Sound = Sound;
})(window);
