// Small WebAudio rig: a puttering engine whose pitch follows the throttle,
// a soft chime through each ring, a splash, a thud, and a stall warble.
// Everything is synthesised; the game ships no audio files.

export class SoundRig {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.propOsc = null;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 52;
    this.propOsc = this.ctx.createOscillator();
    this.propOsc.type = 'triangle';
    this.propOsc.frequency.value = 104;
    this.engineOsc.connect(filter);
    this.propOsc.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);
    this.engineOsc.start();
    this.propOsc.start();
  }

  engine(throttle, speed, airborne) {
    if (!this.ctx || !this.engineOsc) return;
    const t = this.ctx.currentTime;
    const rpm = 46 + throttle * 88 + speed * 0.22;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.propOsc.frequency.setTargetAtTime(rpm * 2.02, t, 0.08);
    const level = this.muted ? 0 : 0.015 + throttle * 0.055 + (airborne ? 0.012 : 0);
    this.engineGain.gain.setTargetAtTime(level, t, 0.12);
  }

  tone(freq, seconds, type = 'sine', gain = 0.12, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + seconds);
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(amp);
    amp.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + seconds + 0.02);
  }

  ring() {
    this.tone(880, 0.35, 'sine', 0.14);
    setTimeout(() => this.tone(1318, 0.45, 'sine', 0.11), 90);
  }

  crate() {
    this.tone(520, 0.2, 'triangle', 0.1, 260);
  }

  splash() {
    this.tone(300, 0.5, 'sine', 0.1, 90);
  }

  thud() {
    this.tone(90, 0.4, 'sine', 0.2, 45);
  }

  stall() {
    this.tone(1180, 0.16, 'square', 0.035);
    setTimeout(() => this.tone(1180, 0.16, 'square', 0.035), 200);
  }

  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => {
      setTimeout(() => this.tone(f, 0.5, 'triangle', 0.12), i * 140);
    });
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }
}
