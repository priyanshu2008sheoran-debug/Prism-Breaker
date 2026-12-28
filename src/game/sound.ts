const MUTE_KEY = 'prism_breaker_muted_v1';

// Pentatonic frequencies (C5..G6) for satisfying escalating brick combo chimes
const COMBO_SCALE = [
  523.25, 587.33, 659.25, 783.99, 880.0,
  1046.5, 1174.66, 1318.51, 1567.98, 1760.0,
];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;
  private lastBrickSoundAt = 0;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    if (!this.muted) {
      this.unlock();
      this.playUiClick();
    }
    return this.muted;
  }

  public unlock(): void {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private ready(): AudioContext | null {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freq), now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.012, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noise(duration: number, filterFreq: number, volume: number, q = 1.2): void {
    const ctx = this.ready();
    if (!ctx) return;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, ctx.currentTime);
    filter.Q.setValueAtTime(q, ctx.currentTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();
    source.stop(ctx.currentTime + duration + 0.02);
  }

  public playUiClick(): void {
    this.tone(720, 960, 0.06, 'triangle', 0.08);
  }

  public playPaddleHit(offsetRatio: number): void {
    const base = 185 + Math.abs(offsetRatio) * 120;
    this.tone(base, base * 1.35, 0.08, 'triangle', 0.14);
    this.tone(base * 2, base * 1.6, 0.05, 'sine', 0.06);
  }

  public playWallHit(): void {
    this.tone(240, 140, 0.045, 'sine', 0.07);
  }

  public playBrickHit(combo: number, destroyed: boolean): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = performance.now();
    if (now - this.lastBrickSoundAt < 28) return;
    this.lastBrickSoundAt = now;

    const noteIdx = Math.min(COMBO_SCALE.length - 1, Math.max(0, combo % COMBO_SCALE.length));
    const freq = COMBO_SCALE[noteIdx];
    if (destroyed) {
      this.tone(freq, freq * 1.18, 0.11, 'triangle', 0.12);
      this.tone(freq * 1.5, freq * 2.0, 0.09, 'sine', 0.06);
    } else {
      this.tone(freq * 0.6, freq * 0.45, 0.06, 'square', 0.06);
    }
  }

  public playSteelClink(): void {
    this.tone(920, 620, 0.07, 'square', 0.055);
  }

  public playExplosion(): void {
    this.noise(0.28, 320, 0.22, 0.8);
    this.tone(160, 38, 0.3, 'sawtooth', 0.16);
  }

  public playLaser(): void {
    this.tone(1100, 260, 0.09, 'sawtooth', 0.07);
    this.tone(1550, 480, 0.07, 'triangle', 0.045);
  }

  public playPowerUp(isMulti: boolean): void {
    if (isMulti) {
      this.tone(523.25, 659.25, 0.11, 'triangle', 0.12, 0);
      this.tone(659.25, 783.99, 0.11, 'triangle', 0.12, 0.05);
      this.tone(1046.5, 1318.5, 0.16, 'sine', 0.12, 0.1);
    } else {
      this.tone(440, 880, 0.12, 'triangle', 0.1, 0);
      this.tone(660, 1180, 0.14, 'sine', 0.09, 0.055);
    }
  }

  public playShieldSave(): void {
    this.tone(330, 740, 0.18, 'sine', 0.14);
    this.tone(660, 990, 0.16, 'triangle', 0.08, 0.03);
  }

  public playLaunch(): void {
    this.tone(260, 620, 0.13, 'triangle', 0.12);
  }

  public playLifeLost(): void {
    this.tone(280, 65, 0.36, 'sawtooth', 0.16);
    this.tone(190, 48, 0.42, 'triangle', 0.14, 0.06);
  }

  public playBossTelegraph(): void {
    this.tone(220, 660, 0.28, 'sine', 0.09);
  }

  public playBossLaserFire(): void {
    this.noise(0.18, 860, 0.16, 1.5);
    this.tone(540, 120, 0.2, 'sawtooth', 0.12);
  }

  public playBossHit(): void {
    this.tone(150, 72, 0.11, 'sawtooth', 0.14);
    this.tone(420, 180, 0.08, 'square', 0.06);
  }

  public playBossPhaseBreak(): void {
    this.noise(0.32, 520, 0.2, 0.9);
    this.tone(320, 68, 0.38, 'sawtooth', 0.16);
    this.tone(640, 980, 0.22, 'triangle', 0.1, 0.08);
  }

  public playBossDefeated(): void {
    this.noise(0.55, 380, 0.24, 0.7);
    const notes = [392, 523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.tone(f, f * 1.03, 0.26, 'triangle', 0.12, idx * 0.075);
    });
  }

  public playStageClear(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.tone(f, f * 1.02, 0.16, 'triangle', 0.1, idx * 0.065);
    });
  }

  public playPaddleStun(): void {
    this.tone(190, 90, 0.18, 'square', 0.12);
    this.noise(0.12, 600, 0.12, 1.8);
  }
}

export const sound = new SoundEngine();
