// Homefront: Zombie War — Procedural Web Audio Sound Engine
// Crisp gunshots, multi-stage mechanical reloads, artillery boom, hammer strikes,
// supply truck engine rumble, horn, bandage wrap, and zombie groans/impacts.

export class WarAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.noiseBuf = null;
    this.engineOsc = null;
    this.engineGain = null;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.36;
    this.master.connect(this.ctx.destination);

    // Pre-bake 1.5s white noise buffer for explosions, gun cracks, dirt hits
    const len = Math.floor(this.ctx.sampleRate * 1.5);
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  _noise(dur, filterFreq, q = 1.0, vol = 0.5, startDelay = 0) {
    if (!this.ctx || this.muted || !this.noiseBuf) return;
    const t = this.ctx.currentTime + startDelay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(filterFreq, t);
    flt.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(flt); flt.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + dur + 0.02);
  }

  _tone(type, f0, f1, dur, vol = 0.3, startDelay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + startDelay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  gunshot(kind = 'rifle', suppressed = false) {
    this.unlock();
    if (!this.ctx || this.muted) return;
    if (suppressed) {
      // Muffled tactical suppressor thwip-pop
      this._noise(0.08, 2200, 1.8, 0.24);
      this._tone('triangle', 260, 88, 0.07, 0.22);
      return;
    }
    if (kind === 'sniper') {
      this._noise(0.28, 950, 0.7, 0.95);
      this._tone('sawtooth', 170, 38, 0.24, 0.55);
      this._tone('triangle', 90, 28, 0.3, 0.4);
    } else if (kind === 'smg') {
      this._noise(0.10, 1450, 1.1, 0.58);
      this._tone('square', 220, 68, 0.08, 0.30);
    } else {
      // Punchy battle rifle crack
      this._noise(0.19, 1200, 0.85, 0.82);
      this._tone('sawtooth', 195, 48, 0.16, 0.46);
    }
  }

  reloadStage(stage) {
    this.unlock();
    if (!this.ctx || this.muted) return;
    if (stage === 'mag_out') {
      this._tone('triangle', 320, 170, 0.09, 0.28);
      this._noise(0.06, 2600, 2.4, 0.22);
    } else if (stage === 'mag_in') {
      this._tone('square', 180, 420, 0.08, 0.26);
      this._noise(0.07, 2200, 2.0, 0.28, 0.04);
    } else if (stage === 'bolt') {
      this._noise(0.07, 3200, 2.8, 0.26);
      this._tone('triangle', 520, 260, 0.09, 0.25, 0.06);
      this._tone('triangle', 280, 640, 0.08, 0.24, 0.14);
    }
  }

  hitZombie(headshot = false) {
    this.unlock();
    if (!this.ctx || this.muted) return;
    this._noise(0.08, headshot ? 2800 : 1200, 1.5, headshot ? 0.34 : 0.24);
    this._tone('sine', headshot ? 880 : 210, headshot ? 440 : 95, 0.07, headshot ? 0.26 : 0.22);
  }

  upgrade() {
    this.unlock();
    if (!this.ctx || this.muted) return;
    this._tone('triangle', 420, 680, 0.12, 0.28);
    this._tone('sine', 640, 920, 0.16, 0.22, 0.08);
    this._noise(0.08, 2400, 2.0, 0.25);
  }

  turretFire() {
    this.unlock();
    if (!this.ctx || this.muted) return;
    this._noise(0.07, 1750, 1.3, 0.26);
    this._tone('square', 280, 92, 0.06, 0.16);
  }

  hammer() {
    this.unlock();
    if (!this.ctx || this.muted) return;
    this._tone('triangle', 260, 85, 0.11, 0.48);
    this._noise(0.09, 1700, 1.8, 0.40);
  }

  artilleryFire() {
    this.unlock();
    if (!this.ctx || this.muted) return;
    this._noise(0.65, 380, 0.55, 1.0);
    this._tone('sawtooth', 120, 24, 0.58, 0.72);
    this._tone('sine', 68, 22, 0.7, 0.65);
  }

  explosion(dist = 15) {
    this.unlock();
    if (!this.ctx || this.muted) return;
    const atten = Math.max(0.18, Math.min(1, 1 - dist / 140));
    this._noise(1.15, 290, 0.5, 1.0 * atten);
    this._tone('sawtooth', 95, 20, 0.85, 0.7 * atten);
    this._noise(0.45, 1100, 0.9, 0.42 * atten, 0.18); // falling dirt/tiles
  }

  cratePickup() {
    this.unlock();
    this._tone('triangle', 160, 240, 0.1, 0.26);
    this._noise(0.08, 900, 1.4, 0.2);
  }

  bandage() {
    this.unlock();
    this._noise(0.18, 2400, 1.6, 0.16);
    this._tone('sine', 420, 560, 0.16, 0.12);
  }

  horn() {
    this.unlock();
    if (!this.ctx || this.muted) return;
    this._tone('sawtooth', 185, 182, 0.42, 0.24);
    this._tone('sawtooth', 233, 230, 0.42, 0.20);
  }


  playBreachBeep(urgent = false) {
    this.unlock();
    if (!this.ctx || this.muted) return;
    this._tone('square', urgent ? 1320 : 940, urgent ? 1320 : 940, 0.09, 0.20);
  }

  playRaidAlert() {
    this.unlock();
    if (!this.ctx || this.muted) return;
    this._tone('sawtooth', 620, 440, 0.22, 0.24);
    setTimeout(() => this._tone('sawtooth', 620, 440, 0.22, 0.24), 240);
  }

  playDroneDeploy() {
    this.unlock();
    if (!this.ctx || this.muted) return;
    this._tone('sine', 340, 760, 0.16, 0.14);
  }

  playBossRoar() {
    this.unlock();
    if (!this.ctx || this.muted) return;
    this._tone('sawtooth', 120, 42, 0.85, 0.30);
    this._tone('triangle', 76, 36, 0.90, 0.26);
  }

  zombieGroan() {
    this.unlock();
    if (!this.ctx || this.muted) return;
    this._tone('sawtooth', 115 + Math.random() * 30, 62, 0.45, 0.14);
  }

  setTruckEngine(active, speed = 0) {
    if (!active || !this.ctx || this.muted) {
      if (this.engineGain && this.ctx) {
        this.engineGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
      }
      return;
    }
    if (!this.engineOsc) {
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.value = 180;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.001;
      this.engineOsc.connect(flt); flt.connect(this.engineGain); this.engineGain.connect(this.master);
      this.engineOsc.start();
    }
    const f = 42 + Math.min(85, Math.abs(speed) * 4.5);
    this.engineOsc.frequency.setTargetAtTime(f, this.ctx.currentTime, 0.06);
    this.engineGain.gain.setTargetAtTime(0.16 + Math.min(0.14, Math.abs(speed) * 0.008), this.ctx.currentTime, 0.08);
  }

  playGlassShatter() {
    this.unlock();
    if (!this.ctx || this.muted) return;
    // Crisp burst of high-frequency glass crash + sparkling shard tinkles
    this._noise(0.16, 4600, 1.4, 0.24);
    this._noise(0.24, 6800, 2.2, 0.16);
    const freqs = [2950, 3680, 4420, 5240, 6100];
    freqs.forEach((f, idx) => {
      setTimeout(() => {
        if (!this.ctx || this.muted) return;
        const j = f * (0.92 + Math.random() * 0.18);
        this._tone('triangle', j, j * 0.82, 0.055 + Math.random() * 0.04, 0.075);
      }, idx * 24 + Math.random() * 18);
    });
  }

  playKillConfirm(headshot = false) {
    this.unlock();
    if (!this.ctx || this.muted) return;
    if (headshot) {
      this._tone('triangle', 1280, 1680, 0.07, 0.14);
      setTimeout(() => this._tone('sine', 1860, 1520, 0.06, 0.10), 45);
    } else {
      this._tone('triangle', 840, 620, 0.055, 0.11);
    }
  }
}
