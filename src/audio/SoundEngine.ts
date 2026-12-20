import { BlockId } from '../world/BlockRegistry';

/**
 * Lightweight Web Audio API sound synthesizer — zero external audio assets.
 * Lazily creates and unlocks the AudioContext on the first user gesture.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.25);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private materialPitch(blockId: BlockId): number {
    switch (blockId) {
      case BlockId.Stone:
      case BlockId.Cobblestone:
        return 1.25;
      case BlockId.Glass:
        return 2.4;
      case BlockId.WoodLog:
      case BlockId.Planks:
        return 0.85;
      case BlockId.Sand:
      case BlockId.Leaves:
        return 1.5;
      default:
        return 0.95;
    }
  }

  public playBreak(blockId: BlockId): void {
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;
    const pitch = this.materialPitch(blockId) * (0.92 + Math.random() * 0.16);

    // Filtered noise burst for crunch/shatter texture
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = blockId === BlockId.Glass ? 'highpass' : 'bandpass';
    filter.frequency.setValueAtTime(900 * pitch, now);
    filter.Q.setValueAtTime(blockId === BlockId.Glass ? 3.5 : 1.4, now);

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(0.18, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.ctx.destination);
    noise.start(now);
    noise.stop(now + 0.16);

    // Short body thump
    const osc = this.ctx.createOscillator();
    osc.type = blockId === BlockId.Glass ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(160 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(65 * pitch, now + 0.08);

    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(0.12, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(oscGain);
    oscGain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playPlace(blockId: BlockId): void {
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const pitch = this.materialPitch(blockId) * (0.95 + Math.random() * 0.1);

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(110 * pitch, now + 0.065);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playStep(inWater: boolean): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = inWater ? 'bandpass' : 'lowpass';
    filter.frequency.setValueAtTime(inWater ? 700 + Math.random() * 250 : 380 + Math.random() * 140, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(inWater ? 0.06 : 0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (inWater ? 0.12 : 0.06));

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start(now);
    noise.stop(now + 0.14);
  }
}
