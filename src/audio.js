// All sound is synthesised, so there is nothing to download.
export class Sound {
  constructor() { this.on = true; }
  start() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.on ? 0.8 : 0; this.master.connect(c.destination);
    const len = c.sampleRate, buf = c.createBuffer(1, len, len), d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; this.noise = buf;
    // engine: detuned saws through a low-pass, plus a little intake noise
    this.eng = c.createGain(); this.eng.gain.value = 0; this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 180; this.lp.Q.value = 1.2;
    this.osc = [1, 0.5, 1.505].map((m, i) => { const o = c.createOscillator(), g = c.createGain(); o.type = i === 1 ? 'triangle' : 'sawtooth'; g.gain.value = [0.35, 0.8, 0.14][i]; o.connect(g).connect(this.lp); o.start(); return [o, m]; });
    this.lp.connect(this.eng).connect(this.master);
    const n = c.createBufferSource(); n.buffer = buf; n.loop = true; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 260; bp.Q.value = 0.6;
    this.roll = c.createGain(); this.roll.gain.value = 0; n.connect(bp).connect(this.roll).connect(this.master); n.start();
    // reverse beeper
    this.beep = c.createGain(); this.beep.gain.value = 0; const b = c.createOscillator(); b.type = 'triangle'; b.frequency.value = 1180; b.connect(this.beep).connect(this.master); b.start();
    this.rpm = 0.15;
  }
  toggle(v) { this.on = v; if (this.ctx) this.master.gain.setTargetAtTime(v ? 0.8 : 0, this.ctx.currentTime, 0.05); }
  drive({ throttle, speed, gear, active }, dt) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, want = active ? 0.16 + throttle * 0.38 + Math.abs(speed) * 0.13 : 0.12;
    this.rpm += (want - this.rpm) * Math.min(1, dt * 4);
    for (const [o, m] of this.osc) o.frequency.setTargetAtTime((30 + this.rpm * 95) * m, t, 0.03);
    this.lp.frequency.setTargetAtTime(130 + this.rpm * 520, t, 0.05);
    this.eng.gain.setTargetAtTime(active ? 0.1 + this.rpm * 0.12 : 0, t, 0.12);
    this.roll.gain.setTargetAtTime(active ? Math.min(0.16, Math.abs(speed) * 0.055) : 0, t, 0.1);
    this.ph = active && gear < 0 && (throttle > 0 || Math.abs(speed) > 0.05) ? (this.ph || 0) + dt : 0;
    this.beep.gain.setTargetAtTime(this.ph && this.ph % 1 < 0.45 ? 0.028 : 0, t, 0.008);
  }
  hush() { if (this.ctx) for (const g of [this.eng, this.roll, this.beep]) g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05); }
  burst(freq, q, vol, dur, type = 'lowpass') {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random() * 0.5); s.stop(t + dur);
  }
  tone(f0, f1, vol, dur, type = 'sine', delay = 0) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  hit(v) { const k = Math.min(1, 0.35 + v * 0.4); this.burst(700, 0.8, 0.7 * k, 0.28); this.tone(120, 42, 0.8 * k, 0.25); this.burst(2600, 3, 0.18 * k, 0.12, 'bandpass'); }
  cone() { this.tone(260, 110, 0.3, 0.12, 'triangle'); this.burst(1200, 1, 0.22, 0.09); }
  jack() { this.tone(95, 38, 0.8, 0.4); this.burst(900, 6, 0.5, 0.55, 'bandpass'); this.tone(410, 300, 0.12, 0.5, 'sawtooth'); }
  click() { this.burst(1800, 1, 0.12, 0.03, 'bandpass'); this.tone(170, 120, 0.15, 0.05); }
  good() { this.tone(660, 662, 0.16, 0.22); this.tone(990, 992, 0.16, 0.4, 'sine', 0.11); }
  win() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f * 1.002, 0.17, 0.5, 'triangle', i * 0.1)); }
}
