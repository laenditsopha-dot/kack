import { sfx } from './audio.ts';
import { type AvatarPose, drawPixelAvatar } from './pixelArt.ts';
import type { AuditionTrackSlot, AvatarLoadout } from './types.ts';

export type ArrowDir = 'left' | 'up' | 'down' | 'right';
export type AuditionGrade = 'PERFECT' | 'GREAT' | 'GOOD' | 'MISS';

export interface AuditionResult {
  score: number;
  maxCombo: number;
  perfects: number;
  greats: number;
  goods: number;
  misses: number;
  rank: 'S' | 'A' | 'B' | 'C';
}

export interface AuditionHudState {
  running: boolean;
  score: number;
  combo: number;
  timeLeft: number;
  arrows: ArrowDir[];
  arrowProgress: number;
  arrowsCompleted: boolean;
  lastGrade: AuditionGrade | '';
}

const ARROW_DIRS: ArrowDir[] = ['left', 'up', 'down', 'right'];
const ARROW_GLYPH: Record<ArrowDir, string> = {
  left: '←',
  up: '↑',
  down: '↓',
  right: '→',
};

const INK = '#141414';
const SWEET_SPOT = 0.78; // Beat 4 zone along the 0..1 Audition bar

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export class BeatAuditionController {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private getLoadout: () => AvatarLoadout;
  private track: AuditionTrackSlot;
  private onHudUpdate: (hud: AuditionHudState) => void;
  private onFinish: (result: AuditionResult) => void;

  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private running = false;

  // Rhythm state
  private barIndex = 0;
  private lastQuarterBeat = -1;
  private barConsumed = false;
  private timeLeft = 30;
  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private perfects = 0;
  private greats = 0;
  private goods = 0;
  private misses = 0;

  private arrows: ArrowDir[] = [];
  private arrowProgress = 0;
  private lastGrade: AuditionGrade | '' = '';
  private judgeFlashTimer = 0;
  private dancePose: AvatarPose = 'vibe';
  private dancePoseTimer = 0;
  private sparkles: { x: number; y: number; vx: number; vy: number; life: number; color: string }[] = [];

  constructor(
    canvas: HTMLCanvasElement,
    getLoadout: () => AvatarLoadout,
    track: AuditionTrackSlot,
    onHudUpdate: (hud: AuditionHudState) => void,
    onFinish: (result: AuditionResult) => void
  ) {
    this.canvas = canvas;
    this.canvas.width = 768;
    this.canvas.height = 448;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    this.ctx = ctx;
    this.ctx.imageSmoothingEnabled = true;
    this.getLoadout = getLoadout;
    this.track = track;
    this.onHudUpdate = onHudUpdate;
    this.onFinish = onFinish;
    this.timeLeft = track.durationSec;
    this.generateNextArrows();
  }

  setTrack(track: AuditionTrackSlot) {
    if (this.running) return;
    this.track = track;
    this.timeLeft = track.durationSec;
    this.generateNextArrows();
    this.emitHud();
  }

  startPreviewLoop() {
    this.stop();
    this.lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - this.lastTs) / 1000);
      this.lastTs = now;
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  startRound() {
    this.running = true;
    this.elapsed = 0;
    this.barIndex = 0;
    this.lastQuarterBeat = -1;
    this.barConsumed = false;
    this.timeLeft = this.track.durationSec;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.perfects = 0;
    this.greats = 0;
    this.goods = 0;
    this.misses = 0;
    this.lastGrade = '';
    this.judgeFlashTimer = 0;
    this.dancePose = 'vibe';
    this.dancePoseTimer = 0;
    this.sparkles = [];
    this.generateNextArrows();
    sfx.playCountdown(true);
    this.emitHud();
  }

  stop() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  isRunning(): boolean {
    return this.running;
  }

  private getBarDurationSec(): number {
    // 4 beats per Audition measure
    return (60 / this.track.bpm) * 4;
  }

  private generateNextArrows() {
    const count =
      this.track.difficulty === 'CHILL'
        ? 3
        : this.track.difficulty === 'GROOVE'
          ? 4
          : 5;
    this.arrows = [];
    for (let i = 0; i < count; i++) {
      this.arrows.push(ARROW_DIRS[Math.floor(Math.random() * ARROW_DIRS.length)]);
    }
    this.arrowProgress = 0;
  }

  handleArrowInput(dir: ArrowDir) {
    if (!this.running || this.barConsumed) return;
    if (this.arrowProgress >= this.arrows.length) return;

    const expected = this.arrows[this.arrowProgress];
    if (dir === expected) {
      sfx.playArrowTick(this.arrowProgress);
      this.arrowProgress += 1;
      if (this.arrowProgress === this.arrows.length) {
        this.spawnSparkles('#F4B41A', 6);
      }
      this.emitHud();
    } else {
      // Audition classic: wrong arrow resets current measure's arrow chain
      sfx.playError();
      this.arrowProgress = 0;
      this.emitHud();
    }
  }

  handleBeatHit() {
    if (!this.running || this.barConsumed) return;
    const barDur = this.getBarDurationSec();
    const phase = (this.elapsed % barDur) / barDur;
    const dist = Math.abs(phase - SWEET_SPOT);
    const arrowFull = this.arrowProgress >= this.arrows.length;

    let grade: AuditionGrade = 'MISS';
    let basePts = 0;

    if (dist <= 0.085) {
      grade = 'PERFECT';
      basePts = 300;
    } else if (dist <= 0.155) {
      grade = 'GREAT';
      basePts = 180;
    } else if (dist <= 0.225) {
      grade = 'GOOD';
      basePts = 100;
    } else {
      grade = 'MISS';
      basePts = 0;
    }

    this.barConsumed = true;
    this.applyJudgement(grade, basePts, arrowFull);
  }

  private applyJudgement(grade: AuditionGrade, basePts: number, arrowFull: boolean) {
    this.lastGrade = grade;
    this.judgeFlashTimer = 0.72;
    sfx.playAuditionJudge(grade);

    if (grade === 'MISS') {
      this.combo = 0;
      this.misses += 1;
      this.dancePose = 'idle';
      this.dancePoseTimer = 0.5;
    } else {
      this.combo += 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      if (grade === 'PERFECT') this.perfects += 1;
      else if (grade === 'GREAT') this.greats += 1;
      else this.goods += 1;

      const arrowMult = arrowFull ? 2.0 : 1.0;
      const comboMult = 1 + Math.min(1.0, this.combo * 0.08);
      this.score += Math.round(basePts * arrowMult * comboMult);

      this.dancePose =
        grade === 'PERFECT' ? 'hype' : grade === 'GREAT' ? 'jam' : 'vibe';
      this.dancePoseTimer = 0.85;
      this.spawnSparkles(
        grade === 'PERFECT' ? '#F4B41A' : grade === 'GREAT' ? '#2B59C3' : '#1F8F5F',
        grade === 'PERFECT' ? 14 : 8
      );
    }

    this.emitHud();
  }

  private spawnSparkles(color: string, count: number) {
    for (let i = 0; i < count; i++) {
      this.sparkles.push({
        x: 384 + (Math.random() - 0.5) * 140,
        y: 195 + (Math.random() - 0.5) * 90,
        vx: (Math.random() - 0.5) * 160,
        vy: -50 - Math.random() * 120,
        life: 0.7 + Math.random() * 0.35,
        color,
      });
    }
  }

  private emitHud() {
    this.onHudUpdate({
      running: this.running,
      score: this.score,
      combo: this.combo,
      timeLeft: this.timeLeft,
      arrows: [...this.arrows],
      arrowProgress: this.arrowProgress,
      arrowsCompleted: this.arrowProgress >= this.arrows.length,
      lastGrade: this.lastGrade,
    });
  }

  private update(dt: number) {
    this.elapsed += dt;
    if (this.judgeFlashTimer > 0) this.judgeFlashTimer = Math.max(0, this.judgeFlashTimer - dt);
    if (this.dancePoseTimer > 0) {
      this.dancePoseTimer = Math.max(0, this.dancePoseTimer - dt);
      if (this.dancePoseTimer === 0) this.dancePose = 'vibe';
    }

    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const s = this.sparkles[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0) this.sparkles.splice(i, 1);
    }

    if (!this.running) return;

    this.timeLeft = Math.max(0, this.timeLeft - dt);
    const barDur = this.getBarDurationSec();
    const beatDur = barDur / 4;

    // Trigger Web Audio placeholder BPM beat
    const currentQuarter = Math.floor(this.elapsed / beatDur);
    if (currentQuarter !== this.lastQuarterBeat) {
      this.lastQuarterBeat = currentQuarter;
      const beatInBar = currentQuarter % 4;
      if (beatInBar === 0) {
        sfx.playBeatKick();
        const chordIdx = Math.floor(currentQuarter / 4) % this.track.chordRoots.length;
        sfx.playBeatChord(this.track.chordRoots[chordIdx]);
      } else if (beatInBar === 1 || beatInBar === 3) {
        sfx.playBeatSnare();
      } else {
        sfx.playBeatKick();
      }
      this.emitHud();
    }

    // Check measure rollover
    const newBarIndex = Math.floor(this.elapsed / barDur);
    if (newBarIndex > this.barIndex) {
      if (!this.barConsumed) {
        // Missed beating the measure
        this.applyJudgement('MISS', 0, false);
      }
      this.barIndex = newBarIndex;
      this.barConsumed = false;
      this.generateNextArrows();
      this.emitHud();
    }

    if (this.timeLeft <= 0) {
      this.finishRound();
    }
  }

  private finishRound() {
    this.running = false;
    const totalHits = this.perfects + this.greats + this.goods + this.misses;
    const acc =
      totalHits > 0
        ? (this.perfects * 1 + this.greats * 0.75 + this.goods * 0.45) / totalHits
        : 0;
    const rank: 'S' | 'A' | 'B' | 'C' =
      acc >= 0.85 && this.score >= 2200
        ? 'S'
        : acc >= 0.65 && this.score >= 1200
          ? 'A'
          : acc >= 0.4
            ? 'B'
            : 'C';

    sfx.playVictory();
    this.emitHud();
    this.onFinish({
      score: this.score,
      maxCombo: this.maxCombo,
      perfects: this.perfects,
      greats: this.greats,
      goods: this.goods,
      misses: this.misses,
      rank,
    });
  }

  private render() {
    const ctx = this.ctx;
    const barDur = this.getBarDurationSec();
    const phase = (this.elapsed % barDur) / barDur;
    const beatPulse = Math.max(0, Math.sin((this.elapsed / (barDur / 4)) * Math.PI * 2));

    // 1. Audition Club / Streetwear Studio Backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, 310);
    bgGrad.addColorStop(0, '#141414');
    bgGrad.addColorStop(0.55, '#1F2438');
    bgGrad.addColorStop(1, '#2D2036');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 768, 448);

    // Sweeping BPM Spotlights
    const beamOffset = Math.sin(this.elapsed * 2.2) * 90;
    ctx.save();
    ctx.globalAlpha = 0.22 + beatPulse * 0.12;
    ctx.fillStyle = this.track.accent;
    ctx.beginPath();
    ctx.moveTo(140, 0);
    ctx.lineTo(310 + beamOffset, 295);
    ctx.lineTo(200 + beamOffset, 295);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#F4B41A';
    ctx.beginPath();
    ctx.moveTo(628, 0);
    ctx.lineTo(568 - beamOffset, 295);
    ctx.lineTo(458 - beamOffset, 295);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Equalizer backdrop bars synced to BPM
    const eqCount = 16;
    for (let i = 0; i < eqCount; i++) {
      const h =
        24 +
        Math.abs(Math.sin(this.elapsed * (this.track.bpm / 14) + i * 0.7)) *
          (this.running ? 76 : 36);
      const x = 68 + i * 40;
      roundRect(ctx, x, 248 - h, 24, h, 5);
      ctx.fillStyle = i % 3 === 0 ? '#F4B41A' : i % 3 === 1 ? '#D93829' : '#2B59C3';
      ctx.globalAlpha = 0.28;
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 2. 2.5D Dancefloor Deck
    const floorGrad = ctx.createLinearGradient(0, 246, 0, 448);
    floorGrad.addColorStop(0, '#FAF6EB');
    floorGrad.addColorStop(1, '#E2D6BA');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, 246, 768, 202);
    ctx.fillStyle = INK;
    ctx.fillRect(0, 244, 768, 5);

    // Spotlight oval under avatar
    ctx.beginPath();
    ctx.ellipse(384, 286, 118 + beatPulse * 14, 24, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(244, 180, 26, 0.36)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // 3. Dancing HD 2.5D Player Avatar
    drawPixelAvatar(ctx, 384, 282, 1.48, this.getLoadout(), {
      pose: this.running ? this.dancePose : 'vibe',
      frame: this.elapsed * (this.track.bpm / 6.5),
      facing: Math.sin(this.elapsed * 1.4) >= 0 ? 1 : -1,
    });

    // Sparkles on hit
    for (const s of this.sparkles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, s.life);
      ctx.fillStyle = s.color;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 4. Audition Directional Arrow Strip (Above Beat Bar)
    const arrowSize = 46;
    const arrowGap = 12;
    const totalW =
      this.arrows.length * arrowSize + Math.max(0, this.arrows.length - 1) * arrowGap;
    const startX = 384 - totalW / 2;
    const arrowY = 304;

    this.arrows.forEach((dir, idx) => {
      const ax = startX + idx * (arrowSize + arrowGap);
      const done = idx < this.arrowProgress;
      const current = idx === this.arrowProgress && this.running && !this.barConsumed;

      // Shadow
      roundRect(ctx, ax + 3, arrowY + 3, arrowSize, arrowSize, 10);
      ctx.fillStyle = INK;
      ctx.fill();

      roundRect(ctx, ax, arrowY, arrowSize, arrowSize, 10);
      ctx.fillStyle = done ? '#1F8F5F' : current ? '#F4B41A' : '#FAF6EB';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = INK;
      ctx.stroke();

      ctx.fillStyle = done ? '#FAF6EB' : INK;
      ctx.font = '700 24px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ARROW_GLYPH[dir], ax + arrowSize / 2, arrowY + arrowSize / 2 + 1);
    });

    // 5. Classic Audition Beat Bar (0..1 with glowing Beat-4 Sweet Spot)
    const barX = 64;
    const barY = 372;
    const barW = 640;
    const barH = 42;

    // Bar shadow + track
    roundRect(ctx, barX + 4, barY + 4, barW, barH, 21);
    ctx.fillStyle = INK;
    ctx.fill();

    roundRect(ctx, barX, barY, barW, barH, 21);
    ctx.fillStyle = '#141414';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#FAF6EB';
    ctx.stroke();

    // Beat guide ticks (1, 2, 3, 4)
    for (let b = 1; b <= 3; b++) {
      const tx = barX + (b / 4) * barW;
      ctx.strokeStyle = 'rgba(250, 246, 235, 0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx, barY + 7);
      ctx.lineTo(tx, barY + barH - 7);
      ctx.stroke();
    }

    // Sweet Spot / PERFECT Target Zone (aligned with orb travel bounds barX+20 .. barX+barW-20)
    const spotCenterX = barX + 20 + SWEET_SPOT * (barW - 40);
    const spotW = 64;
    roundRect(ctx, spotCenterX - spotW / 2, barY + 4, spotW, barH - 8, 16);
    ctx.fillStyle =
      this.arrowProgress >= this.arrows.length ? '#1F8F5F' : '#F4B41A';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#FAF6EB';
    ctx.stroke();

    ctx.fillStyle = this.arrowProgress >= this.arrows.length ? '#FAF6EB' : INK;
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BEAT', spotCenterX, barY + barH / 2 + 0.5);

    // Moving Beat Orb
    const orbX = barX + 20 + phase * (barW - 40);
    const orbY = barY + barH / 2;
    ctx.beginPath();
    ctx.arc(orbX, orbY, 17, 0, Math.PI * 2);
    ctx.fillStyle = this.barConsumed ? '#9CA3AF' : '#D93829';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#FAF6EB';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(orbX - 4, orbY - 4, 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fill();

    // 6. Floating Judgement Banner (PERFECT! / GREAT! / GOOD / MISS)
    if (this.lastGrade && this.judgeFlashTimer > 0) {
      ctx.save();
      const pop = 1 + Math.max(0, (this.judgeFlashTimer - 0.5) * 0.8);
      ctx.translate(384, 72);
      ctx.scale(pop, pop);
      ctx.font = '700 44px "Anton", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 7;
      ctx.strokeStyle = INK;
      ctx.strokeText(this.lastGrade, 0, 0);
      ctx.fillStyle =
        this.lastGrade === 'PERFECT'
          ? '#F4B41A'
          : this.lastGrade === 'GREAT'
            ? '#60A5FA'
            : this.lastGrade === 'GOOD'
              ? '#4ADE80'
              : '#F87171';
      ctx.fillText(this.lastGrade, 0, 0);
      ctx.restore();
    }

    // Score & Combo HUD on top corners
    ctx.save();
    roundRect(ctx, 18, 16, 178, 44, 10);
    ctx.fillStyle = 'rgba(20, 20, 20, 0.88)';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#F4B41A';
    ctx.stroke();
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#F4B41A';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`SCORE · ${this.track.bpm} BPM`, 30, 29);
    ctx.fillStyle = '#FAF6EB';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillText(String(this.score).padStart(5, '0'), 30, 47);

    if (this.combo > 0) {
      roundRect(ctx, 594, 16, 156, 44, 10);
      ctx.fillStyle = '#D93829';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#FAF6EB';
      ctx.stroke();
      ctx.fillStyle = '#FAF6EB';
      ctx.font = '700 18px "Anton", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${this.combo} COMBO!`, 672, 39);
    }
    ctx.restore();
  }
}
