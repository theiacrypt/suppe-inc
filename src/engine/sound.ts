class SoundEngine {
  private ctx: AudioContext | null = null;
  private volume = 0.45;
  private muted = false;
  private unlockBound = false;

  private canUseAudio(): boolean {
    return typeof window !== 'undefined' && (typeof window.AudioContext !== 'undefined' || typeof (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext !== 'undefined');
  }

  private ensureContext(): AudioContext | null {
    if (!this.canUseAudio() || this.muted || this.volume <= 0.001) return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
      this.bindUnlock();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Ignore autoplay restrictions until next user gesture
      });
    }

    return this.ctx;
  }

  private bindUnlock(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const unlock = () => {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true, once: true });
    window.addEventListener('keydown', unlock, { passive: true, once: true });
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.18,
    delay = 0,
    freqEnd?: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freq), now);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }

    const peak = Math.max(0.0001, gainPeak * this.volume);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + Math.min(0.015, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0.45));
  }

  setMuted(m: boolean): void {
    this.muted = Boolean(m);
  }

  getVolume(): number {
    return this.volume;
  }

  isMuted(): boolean {
    return this.muted;
  }

  playClick(): void {
    this.playTone(520, 0.055, 'triangle', 0.12, 0, 340);
  }

  playBubble(): void {
    this.playTone(210, 0.09, 'sine', 0.16, 0, 560);
    this.playTone(320, 0.07, 'sine', 0.1, 0.055, 690);
  }

  playCash(): void {
    this.playTone(880, 0.09, 'triangle', 0.14, 0, 1175);
    this.playTone(1318.5, 0.16, 'sine', 0.16, 0.07, 1568);
  }

  playWarning(): void {
    this.playTone(280, 0.15, 'sawtooth', 0.1, 0, 220);
    this.playTone(240, 0.2, 'sawtooth', 0.11, 0.16, 175);
  }

  playSynergy(): void {
    const chord = [440, 554.37, 659.25, 880];
    chord.forEach((f, idx) => {
      this.playTone(f, 0.38, idx % 2 === 0 ? 'triangle' : 'sine', 0.14, idx * 0.065);
    });
  }

  playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.playTone(f, 0.32, 'triangle', 0.16, idx * 0.1);
    });
    this.playTone(523.25, 0.65, 'sine', 0.1, 0.36);
    this.playTone(783.99, 0.65, 'sine', 0.1, 0.36);
    this.playTone(1046.5, 0.72, 'triangle', 0.15, 0.36);
  }

  playDefeat(): void {
    const notes = [329.63, 293.66, 261.63, 196.0];
    notes.forEach((f, idx) => {
      this.playTone(f, 0.34, 'sawtooth', 0.09, idx * 0.13, f * 0.94);
    });
  }
}

export const soundEngine = new SoundEngine();
