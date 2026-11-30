// Tinkerfall Yard — synthesized sound, no audio assets.
// Every effect is a tiny WebAudio patch built at play time.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.lastPlay = {};
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      return true;
    } catch {
      return false;
    }
  }

  // Rate-limit a named effect so a collapsing bridge does not become noise.
  gate(name, ms) {
    const now = performance.now();
    if (this.lastPlay[name] && now - this.lastPlay[name] < ms) return false;
    this.lastPlay[name] = now;
    return true;
  }

  tone({ type = 'sine', f0 = 440, f1 = null, dur = 0.15, gain = 0.2, when = 0 }) {
    if (!this.ensure() || this.muted) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== null) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise({ dur = 0.2, gain = 0.25, low = 400, high = 2400, when = 0 }) {
    if (!this.ensure() || this.muted) return;
    const t = this.ctx.currentTime + when;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = (low + high) / 2;
    bp.Q.value = 0.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(bp).connect(g).connect(this.master);
    src.start(t);
  }

  click() { this.tone({ type: 'square', f0: 720, f1: 520, dur: 0.05, gain: 0.08 }); }
  place() { this.tone({ type: 'triangle', f0: 340, f1: 520, dur: 0.09, gain: 0.16 }); }
  snap() {
    if (!this.gate('snap', 90)) return;
    this.noise({ dur: 0.09, gain: 0.22, low: 900, high: 3200 });
    this.tone({ type: 'triangle', f0: 190, f1: 90, dur: 0.12, gain: 0.14 });
  }
  thud(mag = 8) {
    if (!this.gate('thud', 120)) return;
    this.tone({ type: 'sine', f0: 110, f1: 45, dur: 0.14, gain: Math.min(0.3, 0.05 + mag * 0.015) });
  }
  creak() {
    if (!this.gate('creak', 350)) return;
    this.tone({ type: 'sawtooth', f0: 140, f1: 95, dur: 0.22, gain: 0.05 });
  }
  boom() {
    this.noise({ dur: 0.7, gain: 0.5, low: 60, high: 900 });
    this.tone({ type: 'sine', f0: 90, f1: 28, dur: 0.6, gain: 0.5 });
  }
  splash(mag = 200) {
    if (!this.gate('splash', 200)) return;
    this.noise({ dur: 0.35, gain: 0.2, low: 600, high: 2600 });
    this.tone({ type: 'sine', f0: 420, f1: 140, dur: 0.25, gain: 0.12 });
  }
  win() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone({ type: 'triangle', f0: f, dur: 0.22, gain: 0.18, when: i * 0.11 }));
  }
  star() {
    this.tone({ type: 'triangle', f0: 880, f1: 1320, dur: 0.18, gain: 0.14 });
  }
}
