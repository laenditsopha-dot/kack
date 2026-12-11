class RetroSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'square',
    gainVal = 0.08,
    delay = 0,
    endFreq?: number
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + duration);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(gainVal, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  playTap() {
    this.tone(520, 0.055, 'square', 0.05, 0, 680);
  }

  playNav() {
    this.tone(360, 0.045, 'triangle', 0.06, 0, 480);
  }

  playEquip() {
    this.tone(440, 0.055, 'square', 0.055, 0);
    this.tone(660, 0.075, 'square', 0.055, 0.05);
  }

  playCoin() {
    this.tone(987.77, 0.065, 'square', 0.06, 0);
    this.tone(1318.51, 0.14, 'square', 0.06, 0.065);
  }

  playError() {
    this.tone(210, 0.09, 'sawtooth', 0.065, 0, 150);
    this.tone(150, 0.12, 'sawtooth', 0.065, 0.085, 110);
  }

  playUnlock() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.tone(n, 0.11, 'square', 0.065, i * 0.075);
    });
  }

  playLevelUp() {
    const notes = [440, 554.37, 659.25, 880, 1108.73];
    notes.forEach((n, i) => {
      this.tone(n, 0.12, 'triangle', 0.09, i * 0.065);
      this.tone(n * 0.5, 0.12, 'square', 0.04, i * 0.065);
    });
  }

  playDuelHit(combo: number) {
    const base = Math.min(920, 280 + combo * 16);
    this.tone(base, 0.055, 'square', 0.065, 0, base * 1.25);
  }

  playCountdown(go = false) {
    if (go) {
      this.tone(880, 0.22, 'square', 0.08, 0, 1174);
    } else {
      this.tone(440, 0.09, 'square', 0.065, 0);
    }
  }

  playVictory() {
    const melody = [523.25, 659.25, 783.99, 659.25, 1046.5];
    const times = [0, 0.08, 0.16, 0.24, 0.34];
    melody.forEach((n, i) => {
      this.tone(n, i === melody.length - 1 ? 0.28 : 0.09, 'square', 0.07, times[i]);
    });
  }

  playDefeat() {
    const melody = [392, 349.23, 311.13, 261.63];
    melody.forEach((n, i) => {
      this.tone(n, 0.14, 'sawtooth', 0.055, i * 0.1);
    });
  }

  playPing() {
    this.tone(740, 0.08, 'sine', 0.075, 0, 1100);
    this.tone(1100, 0.14, 'triangle', 0.06, 0.08);
  }

  playChatPop() {
    this.tone(587.33, 0.045, 'triangle', 0.055, 0, 783.99);
    this.tone(880, 0.06, 'sine', 0.045, 0.045);
  }

  playSquadJoin() {
    this.tone(440, 0.06, 'triangle', 0.06, 0);
    this.tone(659.25, 0.08, 'triangle', 0.06, 0.065);
    this.tone(880, 0.11, 'sine', 0.06, 0.14);
  }

  playBeatKick() {
    this.tone(135, 0.11, 'sine', 0.14, 0, 44);
  }

  playBeatSnare() {
    this.tone(240, 0.07, 'triangle', 0.085, 0, 110);
    this.tone(880, 0.035, 'sawtooth', 0.03, 0, 420);
  }

  playBeatChord(rootFreq: number) {
    this.tone(rootFreq, 0.24, 'triangle', 0.045, 0);
    this.tone(rootFreq * 1.25, 0.24, 'sine', 0.035, 0);
    this.tone(rootFreq * 1.5, 0.22, 'triangle', 0.03, 0);
  }

  playArrowTick(stepIdx: number) {
    const f = 520 + stepIdx * 75;
    this.tone(f, 0.045, 'square', 0.045, 0, f * 1.12);
  }

  playAuditionJudge(grade: 'PERFECT' | 'GREAT' | 'GOOD' | 'MISS') {
    if (grade === 'PERFECT') {
      this.tone(880, 0.06, 'triangle', 0.085, 0);
      this.tone(1318.51, 0.12, 'triangle', 0.085, 0.045);
    } else if (grade === 'GREAT') {
      this.tone(659.25, 0.08, 'triangle', 0.075, 0, 880);
    } else if (grade === 'GOOD') {
      this.tone(523.25, 0.07, 'sine', 0.06, 0);
    } else {
      this.tone(180, 0.11, 'sawtooth', 0.06, 0, 115);
    }
  }
}

export const sfx = new RetroSoundEngine();
