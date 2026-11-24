/**
 * Procedural Web Audio API sound effects & optional ambient crackle.
 * Zero external audio files. Unlocked on first user interaction.
 */

export type SoundEffect =
  | 'cardFlick'
  | 'cardPlace'
  | 'drawSwish'
  | 'shuffle'
  | 'yourTurn'
  | 'unoCall'
  | 'unoCatch'
  | 'illegalMove'
  | 'flipWhoosh'
  | 'elimination'
  | 'winFlourish';

class AudioEngine {
  private ctx: AudioContext | null = null;
  private volume = 0.4;
  private muted = false;
  private ambientEnabled = false;
  private ambientNode: AudioNode | null = null;
  private ambientGain: GainNode | null = null;

  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (this.ambientEnabled && !this.ambientNode) {
      this.startAmbient();
    }
  }

  configure(opts: { volume?: number; muted?: boolean; ambient?: boolean }): void {
    if (opts.volume !== undefined) this.volume = Math.max(0, Math.min(1, opts.volume));
    if (opts.muted !== undefined) this.muted = opts.muted;
    if (opts.ambient !== undefined) {
      this.ambientEnabled = opts.ambient;
      if (this.ambientEnabled && !this.muted && this.ctx) {
        this.startAmbient();
      } else {
        this.stopAmbient();
      }
    }
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setValueAtTime(this.muted ? 0 : this.volume * 0.04, this.ctx.currentTime);
    }
  }

  private startAmbient(): void {
    if (!this.ctx || this.ambientNode) return;
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      // Subtle low brown noise + occasional crackle
      const crackle = Math.random() > 0.9992 ? (Math.random() - 0.5) * 0.6 : 0;
      data[i] = last * 2.2 + crackle;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 360;

    const gain = this.ctx.createGain();
    gain.gain.value = this.muted ? 0 : this.volume * 0.04;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();

    this.ambientNode = src;
    this.ambientGain = gain;
  }

  private stopAmbient(): void {
    if (this.ambientNode && 'stop' in this.ambientNode) {
      try {
        (this.ambientNode as AudioBufferSourceNode).stop();
      } catch {
        // Ignore already stopped
      }
    }
    this.ambientNode = null;
    this.ambientGain = null;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    gainScale = 0.25,
    endFreq?: number,
    delaySec = 0,
  ): void {
    if (this.muted || this.volume <= 0 || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delaySec;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + durationSec);
    }
    const peak = Math.max(0.001, this.volume * gainScale);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  private playNoiseBurst(durationSec: number, filterFreq: number, gainScale = 0.16): void {
    if (this.muted || this.volume <= 0 || !this.ctx || this.ctx.state !== 'running') return;
    const sampleCount = Math.floor(this.ctx.sampleRate * durationSec);
    const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;

    const gain = this.ctx.createGain();
    gain.gain.value = this.volume * gainScale;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
  }

  play(effect: SoundEffect): void {
    switch (effect) {
      case 'cardFlick':
        this.playNoiseBurst(0.06, 1800, 0.15);
        break;
      case 'cardPlace':
        this.playNoiseBurst(0.07, 900, 0.18);
        this.playTone(180, 0.07, 'triangle', 0.14, 95);
        break;
      case 'drawSwish':
        this.playNoiseBurst(0.11, 2400, 0.12);
        break;
      case 'shuffle':
        this.playNoiseBurst(0.08, 1500, 0.12);
        setTimeout(() => this.playNoiseBurst(0.08, 1700, 0.12), 70);
        setTimeout(() => this.playNoiseBurst(0.08, 1400, 0.12), 140);
        break;
      case 'yourTurn':
        this.playTone(587.33, 0.24, 'sine', 0.18);
        this.playTone(880, 0.28, 'sine', 0.14, undefined, 0.09);
        break;
      case 'unoCall':
        this.playTone(523.25, 0.16, 'triangle', 0.22);
        this.playTone(659.25, 0.16, 'triangle', 0.22, undefined, 0.08);
        this.playTone(783.99, 0.26, 'triangle', 0.24, undefined, 0.16);
        break;
      case 'unoCatch':
        this.playTone(320, 0.18, 'sawtooth', 0.16, 170);
        this.playTone(210, 0.22, 'sawtooth', 0.16, 110, 0.12);
        break;
      case 'illegalMove':
        this.playTone(130, 0.14, 'square', 0.14, 85);
        break;
      case 'flipWhoosh':
        this.playNoiseBurst(0.24, 1200, 0.16);
        this.playTone(260, 0.25, 'sine', 0.15, 520);
        break;
      case 'elimination':
        this.playTone(146.83, 0.45, 'triangle', 0.22, 98);
        break;
      case 'winFlourish':
        this.playTone(523.25, 0.2, 'triangle', 0.2);
        this.playTone(659.25, 0.2, 'triangle', 0.2, undefined, 0.11);
        this.playTone(783.99, 0.22, 'triangle', 0.22, undefined, 0.22);
        this.playTone(1046.5, 0.42, 'triangle', 0.24, undefined, 0.33);
        break;
    }
  }
}

export const audioEngine = new AudioEngine();
