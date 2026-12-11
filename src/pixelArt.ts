import {
  EVENT_INFO,
  HAIR_COLORS,
  LIVE_MAP_ZONES,
  OUTFIT_CATALOG,
  SKIN_TONES,
  getArtistById,
  getItemById,
  getRankForPoints,
} from './data.ts';
import type {
  AppState,
  AvatarLoadout,
  DuelOpponent,
  SquadMember,
} from './types.ts';

export type AvatarPose = 'idle' | 'walk' | 'vibe' | 'jam' | 'hype' | 'duel';

const INK = '#141414';

function shadeHex(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const num = Number.parseInt(clean, 16);
  const r = Math.max(0, Math.min(255, ((num >> 16) & 0xff) + amount));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 0xff) + amount));
  const b = Math.max(0, Math.min(255, (num & 0xff) + amount));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Draws a modern, high-detail HD 2.5D streetwear character anchored at bottom-center (cx, by).
 * Logical character height is ~132px at scale = 1.0, featuring 3/4 depth shading, cel-shaded
 * highlights, articulated limbs, layered streetwear garments, expressive face, chunky sneakers,
 * and optional physics parameters (lean, squash-and-stretch, smooth turning, stride coupling, rim light).
 */
export function drawPixelAvatar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  by: number,
  scale: number,
  loadout: AvatarLoadout,
  opts: {
    pose?: AvatarPose;
    frame?: number;
    facing?: 1 | -1;
    facingScale?: number;
    showShadow?: boolean;
    lean?: number;
    squashX?: number;
    squashY?: number;
    hopY?: number;
    stridePhase?: number;
    speedRatio?: number;
    headLag?: number;
    rimLight?: number;
    castShadowDir?: number;
  } = {}
) {
  const pose = opts.pose ?? 'idle';
  const frame = opts.frame ?? 0;
  const facing = opts.facing ?? 1;
  const rawFacingScale = opts.facingScale ?? facing;
  const facingScale =
    Math.abs(rawFacingScale) < 0.1
      ? rawFacingScale >= 0
        ? 0.1
        : -0.1
      : rawFacingScale;
  const showShadow = opts.showShadow ?? true;
  const extLean = opts.lean ?? 0;
  const extSquashX = opts.squashX ?? 1;
  const extSquashY = opts.squashY ?? 1;
  const hopY = opts.hopY ?? 0;
  const headLag = opts.headLag ?? 0;
  const rimLight = Math.max(0, Math.min(1, opts.rimLight ?? 0));
  const castShadowDir = opts.castShadowDir ?? 0;

  const topItem = getItemById(loadout.top);
  const hatItem = getItemById(loadout.hat);
  const eyeItem = getItemById(loadout.eyewear);
  const botItem = getItemById(loadout.bottom);
  const artist = getArtistById(loadout.badge);

  const skin = SKIN_TONES[loadout.skinTone % SKIN_TONES.length];
  const skinShadow = shadeHex(skin, -26);
  const skinDeep = shadeHex(skin, -42);
  const skinHighlight = shadeHex(skin, 20);
  const hair = HAIR_COLORS[loadout.hairStyle % HAIR_COLORS.length];
  const hairShadow = shadeHex(hair, -30);
  const hairHighlight = shadeHex(hair, 46);

  const t = frame * 0.16;
  const speedRatio =
    opts.speedRatio !== undefined
      ? Math.max(0, Math.min(1, opts.speedRatio))
      : pose === 'walk'
        ? 1
        : 0;
  const strideAngle = opts.stridePhase !== undefined ? opts.stridePhase : t * 2.2;
  const walkCycle = Math.sin(strideAngle) * speedRatio;
  const walkCos = Math.cos(strideAngle) * speedRatio;

  const walkBounce = -Math.abs(Math.sin(strideAngle)) * 6.2 * speedRatio;
  const poseBounce =
    pose === 'walk'
      ? walkBounce
      : pose === 'vibe'
        ? -Math.abs(Math.sin(t * 1.9)) * 4.8
        : pose === 'hype' || pose === 'duel'
          ? -Math.abs(Math.sin(t * 3.1)) * 9.5
          : pose === 'jam'
            ? -Math.abs(Math.sin(t * 2.4)) * 3.8
            : Math.sin(t * 0.95) * 1.9;
  const bounce = poseBounce + hopY;

  const poseSquashX =
    pose === 'hype' || pose === 'duel'
      ? 1 + Math.sin(t * 3.1) * 0.045
      : pose === 'vibe'
        ? 1 + Math.sin(t * 1.9) * 0.025
        : pose === 'walk'
          ? 1 + Math.cos(strideAngle * 2) * 0.018 * speedRatio
          : 1 + Math.sin(t * 0.95) * 0.01;
  const finalSquashX = poseSquashX * extSquashX;
  const finalSquashY = (2 - poseSquashX) * extSquashY;

  const breathScaleY = 1 + Math.sin(t * 0.95) * 0.012;
  const headTilt =
    (pose === 'vibe'
      ? Math.sin(t * 1.9) * 0.09
      : pose === 'jam'
        ? Math.sin(t * 2.4) * 0.065
        : pose === 'hype'
          ? Math.sin(t * 3.1) * 0.075
          : pose === 'walk'
            ? Math.sin(strideAngle) * 0.032 * speedRatio
            : Math.sin(t * 0.95) * 0.022) + headLag;

  // Natural double-blink cadence
  const blinkWave = (t * 0.24) % 1;
  const blink = blinkWave > 0.965 || (blinkWave > 0.91 && blinkWave < 0.935);

  ctx.save();
  ctx.translate(cx, by);
  ctx.scale(scale, scale);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 2.5D Multi-Layered Ground Contact + Optional Directional Cast Shadow
  if (showShadow) {
    const airFactor = Math.max(0.42, 1 - Math.abs(bounce) * 0.014);

    // Optional soft directional cast shadow (from sunlit window)
    if (Math.abs(castShadowDir) > 0.01) {
      ctx.save();
      ctx.translate(castShadowDir * 24, 3);
      ctx.scale(1.25 * airFactor, 0.42 * airFactor);
      const castGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, 36);
      castGrad.addColorStop(0, `rgba(20, 16, 12, ${0.24 * airFactor})`);
      castGrad.addColorStop(0.65, `rgba(20, 16, 12, ${0.1 * airFactor})`);
      castGrad.addColorStop(1, 'rgba(20, 16, 12, 0)');
      ctx.fillStyle = castGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Ground contact ambient occlusion shadow directly beneath sneakers
    const grad = ctx.createRadialGradient(0, 1, 3, 0, 1, 34 * airFactor);
    grad.addColorStop(0, `rgba(18, 16, 14, ${0.5 * airFactor})`);
    grad.addColorStop(0.55, `rgba(18, 16, 14, ${0.24 * airFactor})`);
    grad.addColorStop(1, 'rgba(18, 16, 14, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 1.5, 34 * airFactor, 10 * airFactor, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Apply body momentum lean around ground anchor
  if (Math.abs(extLean) > 0.0005) {
    ctx.rotate(extLean);
  }

  ctx.scale(facingScale * finalSquashX, finalSquashY);
  ctx.translate(0, bounce);

  const botPrimary = botItem?.primary ?? '#233245';
  const botShadow = shadeHex(botPrimary, -28);
  const botDeep = shadeHex(botPrimary, -44);
  const botHighlight = shadeHex(botPrimary, 22);

  const topPrimary = topItem?.primary ?? '#E8D59B';
  const topSecondary = topItem?.secondary ?? '#9F8649';
  const topAccent = topItem?.accent ?? INK;
  const topShadow = shadeHex(topPrimary, -26);
  const topHighlight = shadeHex(topPrimary, 24);

  // ========================================================
  // 1. BACK ARM (behind torso for 2.5D layering)
  // ========================================================
  const drawSleeveArm = (isFront: boolean) => {
    ctx.save();
    if (isFront) {
      ctx.translate(-17.5, -69);
    } else {
      ctx.translate(16.5, -69);
    }

    let angle = 0;
    if (pose === 'hype' || pose === 'duel') {
      angle = isFront
        ? 2.45 + Math.sin(t * 3.1) * 0.28
        : -2.45 - Math.sin(t * 3.1) * 0.28;
    } else if (pose === 'jam') {
      angle = isFront ? -0.68 + Math.sin(t * 4.5) * 0.24 : 0.48;
    } else if (speedRatio > 0.06) {
      const restAngle = isFront ? 0.14 : -0.14;
      angle = restAngle * (1 - speedRatio) + (isFront ? -1 : 1) * walkCycle * 0.56;
    } else if (pose === 'vibe') {
      angle = isFront
        ? 0.26 + Math.sin(t * 1.9) * 0.16
        : -0.26 - Math.sin(t * 1.9) * 0.16;
    } else {
      angle = isFront
        ? 0.14 + Math.sin(t * 0.95) * 0.035
        : -0.14 - Math.sin(t * 0.95) * 0.035;
    }
    ctx.rotate(angle);

    // Oversized drop-shoulder sleeve
    const armGrad = ctx.createLinearGradient(-8, 0, 8, 22);
    armGrad.addColorStop(0, isFront ? topHighlight : topPrimary);
    armGrad.addColorStop(0.6, topPrimary);
    armGrad.addColorStop(1, topShadow);
    roundRectPath(ctx, -7.8, -2, 15.6, 22.5, 7);
    ctx.fillStyle = armGrad;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Subtle sleeve cuff seam & rib fold
    ctx.strokeStyle = 'rgba(20,20,20,0.28)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-6, 17);
    ctx.lineTo(6, 17);
    ctx.stroke();

    // Crew sleeve patch on front arm
    if (topItem?.pattern === 'crew' && isFront) {
      roundRectPath(ctx, -5.2, 6, 8.6, 5.2, 2);
      ctx.fillStyle = topSecondary;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = INK;
      ctx.stroke();
    }

    // Articulated Forearm (subtle elbow bend during walk/vibe)
    ctx.save();
    ctx.translate(0, 18);
    const elbowBend =
      speedRatio > 0.06
        ? (isFront ? -0.16 : -0.12) * speedRatio - Math.max(0, (isFront ? -walkCycle : walkCycle)) * 0.22
        : pose === 'vibe'
          ? -0.18
          : 0;
    ctx.rotate(elbowBend);

    roundRectPath(ctx, -5.4, -1, 10.8, 14.5, 5.2);
    const armSkinGrad = ctx.createLinearGradient(-5, 0, 5, 12);
    armSkinGrad.addColorStop(0, isFront ? skinHighlight : skin);
    armSkinGrad.addColorStop(1, isFront ? skin : skinShadow);
    ctx.fillStyle = armSkinGrad;
    ctx.fill();
    ctx.lineWidth = 2.3;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // HY27 Festival Wristband on front wrist!
    if (isFront) {
      roundRectPath(ctx, -5.6, 4.2, 11.2, 3.6, 1.5);
      ctx.fillStyle = '#F4B41A';
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.fillStyle = '#D93829';
      ctx.fillRect(-2.4, 4.8, 4.8, 2.3);
    }

    // Sculpted thumb + subtle knuckle crease
    ctx.beginPath();
    ctx.arc(isFront ? 4.4 : -4.4, 8.2, 2.9, 0, Math.PI * 2);
    ctx.fillStyle = isFront ? skinHighlight : skinShadow;
    ctx.fill();
    ctx.lineWidth = 2.1;
    ctx.strokeStyle = INK;
    ctx.stroke();

    ctx.restore();
    ctx.restore();
  };

  drawSleeveArm(false);

  // ========================================================
  // 2. ARTICULATED LEGS & HIGH-DETAIL CHUNKY SNEAKERS
  // ========================================================
  const drawLeg = (isFront: boolean) => {
    const legX = isFront ? -10.5 : 10.5;
    const phaseSign = isFront ? 1 : -1;
    const strideX = phaseSign * walkCycle * 8.6;
    const liftY = Math.min(0, -phaseSign * walkCos * 5.6) * speedRatio;
    const legAngle = -phaseSign * walkCycle * 0.16;
    const shoePitch =
      speedRatio > 0.05
        ? (-phaseSign * walkCos * 0.14 - phaseSign * walkCycle * 0.08) * speedRatio
        : 0;

    ctx.save();
    ctx.translate(legX + strideX, -38 + liftY);
    ctx.rotate(legAngle);

    // Baggy trouser leg with cylindrical 2.5D shading
    const pantGrad = ctx.createLinearGradient(-10, 0, 10.5, 0);
    pantGrad.addColorStop(0, isFront ? botHighlight : botPrimary);
    pantGrad.addColorStop(0.55, botPrimary);
    pantGrad.addColorStop(1, isFront ? botShadow : botDeep);

    ctx.beginPath();
    ctx.moveTo(-9, 0);
    ctx.lineTo(9, 0);
    ctx.lineTo(10.8, 28);
    ctx.lineTo(-10.8, 28);
    ctx.closePath();
    ctx.fillStyle = pantGrad;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Subtle outer seam topstitching
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([2.5, 2.5]);
    ctx.beginPath();
    ctx.moveTo(isFront ? -7.2 : 7.2, 2);
    ctx.lineTo(isFront ? -8.4 : 8.4, 24);
    ctx.stroke();
    ctx.setLineDash([]);

    // Cargo pocket / denim double-knee fold detail
    if (botItem?.id.includes('cargo')) {
      roundRectPath(ctx, isFront ? -9.8 : 1.6, 8.5, 8.4, 10.5, 2);
      ctx.fillStyle = botShadow;
      ctx.fill();
      ctx.lineWidth = 1.7;
      ctx.strokeStyle = INK;
      ctx.stroke();
      // Pocket flap + metal snap button
      ctx.beginPath();
      ctx.moveTo(isFront ? -9.8 : 1.6, 12.2);
      ctx.lineTo(isFront ? -1.4 : 10, 12.2);
      ctx.stroke();
      ctx.fillStyle = '#D4D4D8';
      ctx.beginPath();
      ctx.arc(isFront ? -5.6 : 5.8, 11.2, 1.1, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Sculpted knee drape crease (highlight + soft shadow)
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-5.5, 13.5);
      ctx.quadraticCurveTo(0, 16, 5.5, 13.5);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(20,20,20,0.22)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-4.5, 16);
      ctx.quadraticCurveTo(0.5, 18, 5, 15.8);
      ctx.stroke();
    }

    // Cuffed hem with stitched fold
    roundRectPath(ctx, -10.8, 23.8, 21.6, 5.2, 2);
    ctx.fillStyle = botShadow;
    ctx.fill();
    ctx.lineWidth = 2.1;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // High-Detail Chunky Retro Streetwear Sneaker (articulated ankle pitch)
    ctx.save();
    ctx.translate(2, 28);
    ctx.rotate(shoePitch);

    // Heel pull-tab loop
    ctx.strokeStyle = artist.color;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-10.5, 0.5);
    ctx.lineTo(-12.5, -2.5);
    ctx.stroke();

    // Upper leather shoe body
    ctx.beginPath();
    ctx.moveTo(-11, 0);
    ctx.lineTo(7.5, 0);
    ctx.quadraticCurveTo(15.5, 0.5, 16, 6.2);
    ctx.lineTo(16, 9.5);
    ctx.lineTo(-11.5, 9.5);
    ctx.closePath();
    const shoeGrad = ctx.createLinearGradient(-11, 0, 16, 9);
    shoeGrad.addColorStop(0, '#FFFFFF');
    shoeGrad.addColorStop(0.7, '#FAF6EB');
    shoeGrad.addColorStop(1, '#E6DEC8');
    ctx.fillStyle = shoeGrad;
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Suede toe-box mudguard cap
    ctx.beginPath();
    ctx.moveTo(8, 6.5);
    ctx.quadraticCurveTo(10, 2.2, 15.5, 5.2);
    ctx.lineTo(15.5, 7);
    ctx.closePath();
    ctx.fillStyle = '#E5DEC9';
    ctx.fill();

    // Sneaker accent side stripe
    ctx.fillStyle = artist.color;
    ctx.beginPath();
    ctx.moveTo(-5, 2);
    ctx.lineTo(4.5, 2);
    ctx.lineTo(7.5, 6.6);
    ctx.lineTo(-2.5, 6.6);
    ctx.closePath();
    ctx.fill();

    // 3 Crisp Shoelace Crossbars on instep
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(3.5, 1.2);
    ctx.lineTo(6.2, 2.2);
    ctx.moveTo(5.8, 2.5);
    ctx.lineTo(8.6, 3.5);
    ctx.moveTo(8.0, 3.9);
    ctx.lineTo(10.8, 4.9);
    ctx.stroke();

    // Sculpted chunky midsole + mini air bubble + dark outsole tread
    roundRectPath(ctx, -12, 6.3, 28.8, 4.8, 2.2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Mini visible air-cushion window in heel midsole
    roundRectPath(ctx, -9.2, 7.4, 5.2, 2.2, 1);
    ctx.fillStyle = artist.color;
    ctx.fill();

    // Outsole grip tread
    ctx.fillStyle = INK;
    ctx.fillRect(-11.2, 9.7, 27, 2.1);
    ctx.restore();

    ctx.restore();
  };

  drawLeg(false);
  drawLeg(true);

  // ========================================================
  // 3. TORSO / LAYERED OVERSIZED STREETWEAR GARMENT
  // ========================================================
  ctx.save();
  ctx.scale(1, breathScaleY);

  // Crisp white layered undershirt peeking cleanly beneath streetwear hem
  ctx.beginPath();
  ctx.moveTo(-21, -37);
  ctx.lineTo(21, -37);
  ctx.lineTo(21.5, -33.2);
  ctx.quadraticCurveTo(0, -30, -21.5, -33.2);
  ctx.closePath();
  ctx.fillStyle = '#FAF6EB';
  ctx.fill();
  ctx.lineWidth = 2.1;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Hoodie back hood behind neck
  if (topItem?.pattern === 'stripe') {
    roundRectPath(ctx, -18.5, -81.5, 37, 15.5, 7.5);
    ctx.fillStyle = topSecondary;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  // Main boxy streetwear torso silhouette
  ctx.beginPath();
  ctx.moveTo(-19.5, -73);
  ctx.quadraticCurveTo(0, -78.5, 19.5, -73);
  ctx.lineTo(22.8, -36);
  ctx.quadraticCurveTo(0, -32.2, -22.8, -36);
  ctx.closePath();

  const torsoGrad = ctx.createLinearGradient(-22, -74, 22, -34);
  torsoGrad.addColorStop(0, topHighlight);
  torsoGrad.addColorStop(0.55, topPrimary);
  torsoGrad.addColorStop(1, topShadow);
  ctx.fillStyle = torsoGrad;
  ctx.fill();

  // Clip patterns neatly inside torso
  ctx.save();
  ctx.clip();

  if (topItem?.pattern === 'plaid') {
    ctx.fillStyle = topSecondary;
    ctx.globalAlpha = 0.55;
    for (let pxPos = -18; pxPos <= 18; pxPos += 9) {
      ctx.fillRect(pxPos, -80, 3.5, 50);
    }
    for (let pyPos = -72; pyPos <= -36; pyPos += 9) {
      ctx.fillRect(-26, pyPos, 52, 3.5);
    }
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = topAccent;
    for (let pxPos = -14; pxPos <= 18; pxPos += 9) {
      ctx.fillRect(pxPos, -80, 1.5, 50);
    }
    ctx.globalAlpha = 1;
    // Button placket down center
    ctx.fillStyle = topShadow;
    ctx.fillRect(-2.5, -76, 5, 42);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-2.5, -76, 5, 42);
    ctx.fillStyle = '#FAF6EB';
    for (let byPos = -66; byPos <= -42; byPos += 8) {
      ctx.beginPath();
      ctx.arc(0, byPos, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (topItem?.pattern === 'camo') {
    const blobs: [number, number, number, number, string][] = [
      [-14, -64, 10, 6, topSecondary],
      [6, -68, 12, 7, '#645D50'],
      [-4, -52, 14, 7, topSecondary],
      [12, -46, 9, 6, '#575044'],
      [-16, -44, 11, 6, '#645D50'],
    ];
    for (const [bx, byPos, rx, ry, col] of blobs) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(bx, byPos, rx, ry, 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = INK;
    ctx.font = '900 7.5px "Anton", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('HATYAI 27', 0, -54);
  } else if (topItem?.pattern === 'denim') {
    ctx.strokeStyle = topSecondary;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -76);
    ctx.lineTo(0, -34);
    ctx.stroke();
    roundRectPath(ctx, -15, -62, 11, 10, 2);
    ctx.fillStyle = topSecondary;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    roundRectPath(ctx, 4, -62, 11, 10, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = topAccent;
    ctx.beginPath();
    ctx.arc(-9.5, -59, 1.5, 0, Math.PI * 2);
    ctx.arc(9.5, -59, 1.5, 0, Math.PI * 2);
    ctx.arc(0, -64, 1.4, 0, Math.PI * 2);
    ctx.arc(0, -54, 1.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (topItem?.pattern === 'knit') {
    ctx.strokeStyle = topSecondary;
    ctx.lineWidth = 1.8;
    for (let kx = -18; kx <= 18; kx += 4.5) {
      ctx.beginPath();
      ctx.moveTo(kx, -76);
      ctx.lineTo(kx, -34);
      ctx.stroke();
    }
    roundRectPath(ctx, -3, -76, 6, 16, 2);
    ctx.fillStyle = '#E5DCC5';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else if (topItem?.pattern === 'jersey') {
    ctx.fillStyle = topAccent;
    ctx.fillRect(-24, -44, 48, 5);
    ctx.fillStyle = topSecondary;
    ctx.font = '700 17px "Anton", Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('27', 0, -48);
  } else if (topItem?.pattern === 'stripe') {
    const sway = headLag * 14;
    ctx.fillStyle = topAccent;
    ctx.fillRect(-24, -56, 48, 6);
    roundRectPath(ctx, -13, -47, 26, 11, 4);
    ctx.fillStyle = topSecondary;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    // Drawstrings with secondary sway
    ctx.strokeStyle = '#FAF6EB';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-4, -74);
    ctx.quadraticCurveTo(-5 + sway * 0.5, -67, -5 + sway, -60);
    ctx.moveTo(4, -74);
    ctx.quadraticCurveTo(5 + sway * 0.5, -67, 5 + sway, -60);
    ctx.stroke();
  } else if (topItem?.pattern === 'crew') {
    const passSway = headLag * 16;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.ellipse(-8, -62, 12, 16, -0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(244, 180, 26, 0.35)';
    ctx.font = '700 7px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('ALL ACCESS', 0, -64);

    // Crimson Lanyard V-strap with subtle physics sway
    ctx.strokeStyle = topAccent;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-7, -75);
    ctx.lineTo(passSway * 0.4, -56);
    ctx.lineTo(7, -75);
    ctx.stroke();

    ctx.save();
    ctx.translate(passSway * 0.45, -55);
    ctx.rotate(headLag * 0.7);
    ctx.fillStyle = '#D4D4D8';
    ctx.fillRect(-2, -2, 4, 3);
    roundRectPath(ctx, -7, 1, 14, 16, 2.5);
    ctx.fillStyle = topSecondary;
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.fillRect(-5, 4, 10, 3);
    ctx.fillStyle = topAccent;
    ctx.fillRect(-5, 9, 10, 2.5);
    ctx.fillStyle = INK;
    ctx.fillRect(-5, 13, 7, 1.8);
    ctx.restore();
  }

  // Subtle fabric drape fold shadows near waist & left-side 2.5D rim highlight
  ctx.strokeStyle = 'rgba(20,20,20,0.16)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-16, -42);
  ctx.quadraticCurveTo(-8, -39, -2, -41.5);
  ctx.moveTo(15, -43);
  ctx.quadraticCurveTo(9, -40, 4, -42);
  ctx.stroke();

  // Stitched bottom garment hem line
  ctx.strokeStyle = 'rgba(20,20,20,0.22)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([2.5, 2]);
  ctx.beginPath();
  ctx.moveTo(-21, -38.5);
  ctx.quadraticCurveTo(0, -35.5, 21, -38.5);
  ctx.stroke();
  ctx.setLineDash([]);

  const rimGrad = ctx.createLinearGradient(-22, -74, -10, -74);
  rimGrad.addColorStop(0, 'rgba(255,255,255,0.24)');
  rimGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = rimGrad;
  ctx.fillRect(-22, -76, 12, 44);

  // Warm golden-hour window rim light on right edge
  if (rimLight > 0.02) {
    const sunRim = ctx.createLinearGradient(23, -74, 11, -74);
    sunRim.addColorStop(0, `rgba(255, 224, 130, ${0.42 * rimLight})`);
    sunRim.addColorStop(1, 'rgba(255, 224, 130, 0)');
    ctx.fillStyle = sunRim;
    ctx.fillRect(10, -76, 14, 44);
  }

  ctx.restore(); // end torso clip

  // Crisp outer torso ink line
  ctx.beginPath();
  ctx.moveTo(-19.5, -73);
  ctx.quadraticCurveTo(0, -78.5, 19.5, -73);
  ctx.lineTo(22.8, -36);
  ctx.quadraticCurveTo(0, -32.2, -22.8, -36);
  ctx.closePath();
  ctx.lineWidth = 2.7;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Layered white undershirt collar peek + garment rib collar
  ctx.beginPath();
  ctx.ellipse(0, -74.5, 10.2, 4.4, 0, 0, Math.PI);
  ctx.fillStyle = '#FAF6EB';
  ctx.fill();
  ctx.lineWidth = 1.9;
  ctx.strokeStyle = INK;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, -74.8, 8.2, 3.2, 0, 0, Math.PI);
  ctx.fillStyle = topShadow;
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Artist Enamel Lapel Pin (with metallic ring & specular dot)
  ctx.beginPath();
  ctx.arc(11.8, -63, 4.6, 0, Math.PI * 2);
  ctx.fillStyle = artist.color;
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(10.5, -64.3, 1.35, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.fill();
  ctx.restore();

  // ========================================================
  // 4. ELECTRIC GUITAR PROP IN JAM MODE
  // ========================================================
  if (pose === 'jam') {
    ctx.save();
    ctx.translate(2, -52);
    ctx.rotate(-0.28 + Math.sin(t * 2.4) * 0.055);

    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-14, -22);
    ctx.lineTo(14, 4);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(-10, 4, 14, 10.5, -0.15, 0, Math.PI * 2);
    ctx.fillStyle = '#D93829';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = INK;
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(-6, 4, 7.5, 5.5, -0.1, 0, Math.PI * 2);
    ctx.fillStyle = '#FAF6EB';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.stroke();

    roundRectPath(ctx, 2, -0.5, 25, 5.5, 2);
    ctx.fillStyle = '#E6C28B';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = INK;
    ctx.stroke();

    roundRectPath(ctx, 25, -2.5, 8, 9, 2.5);
    ctx.fillStyle = '#F4B41A';
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-14, 2);
    ctx.lineTo(26, 2);
    ctx.stroke();
    ctx.restore();
  }

  // Front arm drawn over torso (and guitar)
  drawSleeveArm(true);

  // ========================================================
  // 5. NECK & SCULPTED HIGH-DETAIL 2.5D HEAD
  // ========================================================
  ctx.save();
  ctx.translate(0, -76);
  ctx.rotate(headTilt);

  // Neck cylinder with under-chin cast shadow
  roundRectPath(ctx, -6, -5.5, 12, 10.5, 4);
  ctx.fillStyle = skinShadow;
  ctx.fill();
  ctx.lineWidth = 2.3;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = skinDeep;
  ctx.beginPath();
  ctx.ellipse(0, -4, 5.5, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Back hair layer (behind ears) with subtle secondary sway
  ctx.save();
  ctx.rotate(headLag * 0.45);
  ctx.beginPath();
  ctx.arc(0, -25, 25, Math.PI * 0.74, Math.PI * 2.26);
  ctx.lineTo(21.5, -7.5);
  ctx.quadraticCurveTo(0, -3.5, -21.5, -7.5);
  ctx.closePath();
  ctx.fillStyle = hairShadow;
  ctx.fill();
  ctx.lineWidth = 2.7;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.restore();

  // Ears (3/4 perspective) with inner ear curve & silver streetwear earring hoop
  ctx.beginPath();
  ctx.arc(-21, -18, 5.1, 0, Math.PI * 2);
  ctx.fillStyle = skin;
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // Inner ear line
  ctx.strokeStyle = skinShadow;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(-21, -18, 2.3, -0.8, 1.8);
  ctx.stroke();
  // Tiny silver streetwear hoop earring on front ear
  ctx.strokeStyle = '#E5E7EB';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(-21.2, -12.6, 2.3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.8;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(20.5, -18, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = skinShadow;
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Sculpted 2.5D Head Shape with Soft Volumetric Gradient
  const faceGrad = ctx.createRadialGradient(-7, -27, 4, 0, -20, 27);
  faceGrad.addColorStop(0, skinHighlight);
  faceGrad.addColorStop(0.58, skin);
  faceGrad.addColorStop(1, skinShadow);

  roundRectPath(ctx, -20.5, -42, 41, 38, 17.5);
  ctx.fillStyle = faceGrad;
  ctx.fill();

  // Warm rim glow along right cheek when sunlit
  if (rimLight > 0.02) {
    ctx.save();
    ctx.clip();
    const faceRim = ctx.createLinearGradient(21, -24, 11, -24);
    faceRim.addColorStop(0, `rgba(255, 226, 145, ${0.46 * rimLight})`);
    faceRim.addColorStop(1, 'rgba(255, 226, 145, 0)');
    ctx.fillStyle = faceRim;
    ctx.fillRect(10, -44, 12, 42);
    ctx.restore();
  }

  roundRectPath(ctx, -20.5, -42, 41, 38, 17.5);
  ctx.lineWidth = 2.7;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Soft editorial cheek blush + delicate highlight dot
  ctx.fillStyle = 'rgba(217, 56, 41, 0.22)';
  ctx.beginPath();
  ctx.ellipse(-10.8, -13.5, 4.4, 2.4, 0, 0, Math.PI * 2);
  ctx.ellipse(12.6, -13.5, 4.4, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Expressive Eyes with upper lash line, iris depth gradient & dual catchlights
  const eyeY = -20.5;
  const drawEye = (ex: number) => {
    if (blink) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(ex - 4.2, eyeY);
      ctx.quadraticCurveTo(ex, eyeY + 2.6, ex + 4.2, eyeY);
      ctx.stroke();
      return;
    }
    // Crisp sclera subtle rim
    ctx.fillStyle = '#FFFDF9';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, 4.1, 4.9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rich dark iris with subtle warm lower bounce
    const irisGrad = ctx.createLinearGradient(ex, eyeY - 4.5, ex, eyeY + 4.5);
    irisGrad.addColorStop(0, '#0F0F12');
    irisGrad.addColorStop(0.68, '#1F1B18');
    irisGrad.addColorStop(1, '#4A3628');
    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.ellipse(ex + 0.3, eyeY, 3.4, 4.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Upper eyelid / lash arc
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.arc(ex, eyeY + 0.4, 4.3, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();

    // Primary & secondary bright catchlights
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex - 1.0, eyeY - 1.7, 1.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + 1.2, eyeY + 1.5, 0.85, 0, Math.PI * 2);
    ctx.fill();
  };
  drawEye(-6.5);
  drawEye(9.5);

  // Expressive eyebrows
  ctx.strokeStyle = hairShadow;
  ctx.lineWidth = 2.3;
  if (pose === 'duel') {
    ctx.beginPath();
    ctx.moveTo(-11, -28);
    ctx.lineTo(-3, -26);
    ctx.moveTo(14, -28);
    ctx.lineTo(6, -26);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-10.5, -27.5);
    ctx.quadraticCurveTo(-6.5, -29.8, -3, -27.5);
    ctx.moveTo(6, -27.5);
    ctx.quadraticCurveTo(9.5, -29.8, 13.5, -27.5);
    ctx.stroke();
  }

  // Subtle sculpted nose bridge & highlight
  ctx.fillStyle = skinShadow;
  ctx.beginPath();
  ctx.ellipse(2, -16.2, 1.7, 1.15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = skinHighlight;
  ctx.beginPath();
  ctx.arc(1.5, -17.3, 0.8, 0, Math.PI * 2);
  ctx.fill();

  // Animated Mouth + delicate lower-lip sheen
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  if (pose === 'hype' || pose === 'duel') {
    ctx.beginPath();
    ctx.moveTo(-4, -12.5);
    ctx.lineTo(7, -12.5);
    ctx.quadraticCurveTo(1.5, -4.8, -4, -12.5);
    ctx.closePath();
    ctx.fillStyle = '#B91C1C';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FAF6EB';
    ctx.fillRect(-2.5, -12, 8, 2.1);
  } else if (pose === 'vibe' || pose === 'jam') {
    ctx.beginPath();
    ctx.arc(1.5, -13, 4.5, 0.15, Math.PI - 0.15);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-2.5, -11.5);
    ctx.quadraticCurveTo(2, -9.1, 6, -11.8);
    ctx.stroke();
  }

  // ========================================================
  // 6. FRONT HAIR FRINGE WITH LAYERED STRANDS & SPECULAR SHEEN
  // ========================================================
  ctx.save();
  ctx.rotate(headLag * 0.35);

  const hairGrad = ctx.createLinearGradient(-20, -48, 20, -22);
  hairGrad.addColorStop(0, hairHighlight);
  hairGrad.addColorStop(0.45, hair);
  hairGrad.addColorStop(1, hairShadow);

  ctx.beginPath();
  ctx.moveTo(-22.5, -21);
  ctx.quadraticCurveTo(-24, -46.5, 0, -47.5);
  ctx.quadraticCurveTo(24, -46.5, 22.5, -21);
  // Layered Gen-Z curtain bangs + wispy sideburns
  ctx.lineTo(18.5, -16);
  ctx.lineTo(16.5, -26.5);
  ctx.lineTo(13.5, -21.5);
  ctx.lineTo(7, -30.5);
  ctx.lineTo(1.2, -23.5);
  ctx.lineTo(-4.2, -31.5);
  ctx.lineTo(-12.2, -21.5);
  ctx.lineTo(-16.5, -27);
  ctx.lineTo(-18.5, -15.5);
  ctx.closePath();
  ctx.fillStyle = hairGrad;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Internal layered hair strand grooves
  ctx.strokeStyle = 'rgba(20, 20, 20, 0.24)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-7, -45);
  ctx.quadraticCurveTo(-10, -36, -12, -24);
  ctx.moveTo(6, -45);
  ctx.quadraticCurveTo(10, -36, 13, -24);
  ctx.stroke();

  // Dual curved glossy hair highlight arcs
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, -33.5, 13.5, Math.PI * 1.15, Math.PI * 1.52);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -33.5, 13.5, Math.PI * 1.62, Math.PI * 1.82);
  ctx.stroke();

  ctx.restore();

  // ========================================================
  // 7. HD 2.5D EYEWEAR
  // ========================================================
  if (eyeItem && eyeItem.id !== 'eye_none') {
    if (eyeItem.id === 'eye_clear_specs') {
      const drawLens = (lx: number) => {
        roundRectPath(ctx, lx - 6.5, eyeY - 5, 13, 10, 4);
        ctx.fillStyle = 'rgba(217, 232, 245, 0.36)';
        ctx.fill();
        ctx.lineWidth = 2.3;
        ctx.strokeStyle = INK;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.78)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(lx - 3.5, eyeY - 2.5);
        ctx.lineTo(lx - 0.5, eyeY + 2.5);
        ctx.stroke();
      };
      drawLens(-6.5);
      drawLens(9.5);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, eyeY - 1);
      ctx.lineTo(3, eyeY - 1);
      ctx.stroke();
    } else if (eyeItem.id === 'eye_cobalt_visor') {
      const vGrad = ctx.createLinearGradient(-17, eyeY - 5, 20, eyeY + 5);
      vGrad.addColorStop(0, '#93C5FD');
      vGrad.addColorStop(0.45, eyeItem.primary);
      vGrad.addColorStop(1, '#1E3A8A');
      roundRectPath(ctx, -16.5, eyeY - 5.5, 36, 10.5, 5);
      ctx.fillStyle = vGrad;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.82)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-10, eyeY - 2.5);
      ctx.lineTo(-2, eyeY - 2.5);
      ctx.moveTo(2, eyeY - 2.5);
      ctx.lineTo(6, eyeY - 2.5);
      ctx.stroke();
    } else {
      const drawShade = (lx: number) => {
        const sGrad = ctx.createLinearGradient(lx - 7, eyeY - 5, lx + 7, eyeY + 5);
        sGrad.addColorStop(0, eyeItem.secondary);
        sGrad.addColorStop(0.5, eyeItem.primary);
        sGrad.addColorStop(1, shadeHex(eyeItem.primary, -30));
        ctx.beginPath();
        ctx.ellipse(lx, eyeY, 7.2, 5.2, 0, 0, Math.PI * 2);
        ctx.fillStyle = sGrad;
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = INK;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.68)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(lx - 3.5, eyeY - 2);
        ctx.lineTo(lx - 0.5, eyeY - 2);
        ctx.stroke();
      };
      drawShade(-6.5);
      drawShade(9.5);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0.5, eyeY - 0.5);
      ctx.lineTo(2.5, eyeY - 0.5);
      ctx.stroke();
    }
  }

  // ========================================================
  // 8. HD 2.5D HEADWEAR (with subtle secondary bounce lag)
  // ========================================================
  if (hatItem && hatItem.id !== 'hat_none') {
    ctx.save();
    ctx.rotate(headLag * 0.35);
    const hPrimary = hatItem.primary;
    const hShadow = shadeHex(hPrimary, -28);
    const hHighlight = shadeHex(hPrimary, 26);

    if (hatItem.id.startsWith('hat_bucket')) {
      const crownGrad = ctx.createLinearGradient(-18, -56, 18, -36);
      crownGrad.addColorStop(0, hHighlight);
      crownGrad.addColorStop(0.6, hPrimary);
      crownGrad.addColorStop(1, hShadow);

      ctx.beginPath();
      ctx.moveTo(-20, -35);
      ctx.lineTo(-16, -54);
      ctx.quadraticCurveTo(0, -58, 16, -54);
      ctx.lineTo(20, -35);
      ctx.closePath();
      ctx.fillStyle = crownGrad;
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = INK;
      ctx.stroke();

      ctx.fillStyle = hatItem.secondary;
      ctx.fillRect(-18.5, -40, 37, 4.5);
      ctx.strokeRect(-18.5, -40, 37, 4.5);

      ctx.beginPath();
      ctx.ellipse(0, -33.5, 27, 6.5, 0, Math.PI, Math.PI * 2);
      ctx.quadraticCurveTo(27, -27, 0, -28);
      ctx.quadraticCurveTo(-27, -27, -27, -33.5);
      ctx.closePath();
      ctx.fillStyle = hPrimary;
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = INK;
      ctx.stroke();
    } else if (hatItem.id.startsWith('hat_beanie')) {
      const bGrad = ctx.createRadialGradient(-6, -52, 4, 0, -45, 24);
      bGrad.addColorStop(0, hHighlight);
      bGrad.addColorStop(0.65, hPrimary);
      bGrad.addColorStop(1, hShadow);
      ctx.beginPath();
      ctx.arc(0, -34, 22.5, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = bGrad;
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = INK;
      ctx.stroke();

      roundRectPath(ctx, -23.5, -40, 47, 10, 5);
      ctx.fillStyle = hatItem.secondary;
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(20,20,20,0.35)';
      ctx.lineWidth = 1.6;
      for (let rx = -16; rx <= 16; rx += 6.5) {
        ctx.beginPath();
        ctx.moveTo(rx, -39.5);
        ctx.lineTo(rx, -30.5);
        ctx.stroke();
      }
    } else if (hatItem.id.startsWith('hat_cap')) {
      const cGrad = ctx.createLinearGradient(-18, -55, 18, -34);
      cGrad.addColorStop(0, hHighlight);
      cGrad.addColorStop(1, hShadow);
      ctx.beginPath();
      ctx.arc(0, -34, 22, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = cGrad;
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = INK;
      ctx.stroke();

      roundRectPath(ctx, -5, -48, 12, 8, 2);
      ctx.fillStyle = hatItem.secondary;
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-18, -34);
      ctx.quadraticCurveTo(10, -39, 32, -31);
      ctx.quadraticCurveTo(14, -27, -18, -31);
      ctx.closePath();
      ctx.fillStyle = hatItem.secondary;
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = INK;
      ctx.stroke();
    }
    ctx.restore();
  }

  // ========================================================
  // 9. OVER-EAR STUDIO HEADPHONES IN VIBE MODE
  // ========================================================
  if (pose === 'vibe') {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.arc(0, -24, 24.5, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    ctx.strokeStyle = '#F4B41A';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, -24, 24.5, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();

    const drawCup = (cxCup: number) => {
      roundRectPath(ctx, cxCup - 4.5, -26, 9, 16, 4.5);
      ctx.fillStyle = '#23201C';
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = INK;
      ctx.stroke();
      roundRectPath(ctx, cxCup - 2.2, -23, 4.4, 10, 2);
      ctx.fillStyle = '#F4B41A';
      ctx.fill();
    };
    drawCup(-23.5);
    drawCup(23.5);
  }

  ctx.restore(); // end head
  ctx.restore(); // end avatar root
}

/* ============================================================
   1. AUTONOMOUS HD 2.5D FASHION STUDIO ROOM (768x576, 4:3)
   ============================================================ */

interface FloatingParticle {
  x: number;
  y: number;
  vy: number;
  vx: number;
  life: number;
  maxLife: number;
  color: string;
  symbol: 'note' | 'spark' | 'dust';
  size?: number;
}

interface SunMote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  phase: number;
}

export class CampSceneController {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private frame = 0;

  // Logical HD Room Space: 768 x 576 (4:3 for taller hero framing & deeper 3D perspective)
  private readonly W = 768;
  private readonly H = 576;

  // Position & realistic velocity/acceleration physics
  private pxPos = 384;
  private pyPos = 474;
  private targetX = 384;
  private targetY = 474;
  private vx = 0;
  private vy = 0;
  private prevVx = 0;

  // Smooth turning, lean, stride-coupling & spring squash/hop
  private facing: 1 | -1 = 1;
  private facingScale = 1;
  private leanAngle = 0;
  private headLag = 0;
  private stridePhase = 0;
  private lastStepIndex = 0;
  private speedRatio = 0;
  private hopY = 0;
  private hopVy = 0;
  private squashOffset = 0;
  private squashVel = 0;

  // Smooth horizontal camera parallax offset
  private camOffsetX = 0;

  private pose: AvatarPose = 'vibe';
  private poseTimer = 3.6;

  private particles: FloatingParticle[] = [];
  private sunMotes: SunMote[] = [];

  private getLoadout: () => AvatarLoadout;
  private onStatusChange: (status: string) => void;

  constructor(
    canvas: HTMLCanvasElement,
    getLoadout: () => AvatarLoadout,
    onStatusChange: (status: string) => void
  ) {
    this.canvas = canvas;
    this.canvas.width = this.W;
    this.canvas.height = this.H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    this.ctx = ctx;
    this.ctx.imageSmoothingEnabled = true;
    this.getLoadout = getLoadout;
    this.onStatusChange = onStatusChange;

    // Seed golden-hour floating dust motes inside the sunlit room
    for (let i = 0; i < 22; i++) {
      this.sunMotes.push({
        x: 360 + Math.random() * 380,
        y: 120 + Math.random() * 410,
        r: 1.5 + Math.random() * 2.4,
        vx: -6 - Math.random() * 10,
        vy: -4 + Math.random() * 10,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  start() {
    this.lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
      this.lastTs = now;
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  private depthScale(y: number): number {
    // Much larger hero presence specifically on the ROOM screen:
    // ~1.54 at the back of the floor (y=402) up to ~2.08 near foreground (y=544)
    const t = Math.max(0, Math.min(1, (y - 402) / 142));
    return 1.54 + t * 0.54;
  }

  private triggerHop(impulse: number) {
    this.hopVy = impulse;
    // Stretch vertically on launch
    this.squashVel -= 1.65;
  }

  private spawnDustPuff(x: number, y: number, dirX: number) {
    for (let i = 0; i < 2; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 18,
        y: y - 2 + (Math.random() - 0.5) * 6,
        vx: -dirX * (12 + Math.random() * 18) + (Math.random() - 0.5) * 14,
        vy: -10 - Math.random() * 16,
        life: 0.42 + Math.random() * 0.2,
        maxLife: 0.62,
        color: '#FAF6EB',
        symbol: 'dust',
        size: 5 + Math.random() * 5,
      });
    }
  }

  triggerAction(action: 'vibe' | 'jam' | 'hype') {
    this.pose = action;
    this.poseTimer = 5.5;
    this.targetX = this.pxPos;
    this.targetY = this.pyPos;

    if (action === 'hype') {
      this.triggerHop(-255);
      this.spawnDustPuff(this.pxPos, this.pyPos, 0);
    } else {
      // Tactile spring pop
      this.squashVel += 1.35;
    }

    const labels: Record<string, string> = {
      vibe: 'ฟังเพลงไวนิลในห้องส่วนตัว',
      jam: 'ซ้อมกีตาร์หน้ากระจก',
      hype: 'เช็กฟิตสตรีทแวร์พร้อมลุยงาน!',
    };
    this.onStatusChange(labels[action]);
    const sc = this.depthScale(this.pyPos);
    for (let i = 0; i < 8; i++) {
      this.particles.push({
        x: this.pxPos + (Math.random() - 0.5) * 90,
        y: this.pyPos - 115 * sc - Math.random() * 24,
        vx: (Math.random() - 0.5) * 34,
        vy: -52 - Math.random() * 38,
        life: 1.15,
        maxLife: 1.15,
        color: i % 2 === 0 ? '#D93829' : '#2B59C3',
        symbol: action === 'hype' ? 'spark' : 'note',
      });
    }
  }

  handleCanvasTap(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    const gx = ((clientX - rect.left) / rect.width) * this.W;
    const gy = ((clientY - rect.top) / rect.height) * this.H;

    const sc = this.depthScale(this.pyPos);
    // Account for camera parallax shift on midground layer
    const avatarScreenX = this.pxPos + this.camOffsetX;
    // Check tap directly on enlarged avatar body
    if (Math.hypot(avatarScreenX - gx, this.pyPos - 68 * sc - gy) <= 64 * sc) {
      this.triggerAction('hype');
      return;
    }

    // Walk to tapped room floor point (converting screen X back to room X)
    const roomX = gx - this.camOffsetX;
    this.targetX = Math.max(122, Math.min(646, roomX));
    this.targetY = Math.max(404, Math.min(542, gy));
    this.facing = this.targetX >= this.pxPos ? 1 : -1;
    this.pose = 'walk';
    this.poseTimer = 4.6;
    this.onStatusChange('เดินเช็กมุมห้องส่วนตัว...');
  }

  private update(dt: number) {
    this.elapsed += dt;
    this.frame += dt * 16;

    // 1. Steering acceleration + graceful arrival braking + exponential damping
    const dx = this.targetX - this.pxPos;
    const dy = this.targetY - this.pyPos;
    const dist = Math.hypot(dx, dy);

    const maxSpeed = 178;
    const arriveRadius = 74;

    if (dist > 3.5) {
      const desiredSpeed =
        dist < arriveRadius ? maxSpeed * (dist / arriveRadius) : maxSpeed;
      const desiredVx = (dx / dist) * desiredSpeed;
      // Depth-axis moves slightly gentler for natural 2.5D perspective feel
      const desiredVy = (dy / dist) * desiredSpeed * 0.72;
      const steerLerp = 1 - Math.exp(-9.5 * dt);
      this.vx += (desiredVx - this.vx) * steerLerp;
      this.vy += (desiredVy - this.vy) * steerLerp;

      if (Math.abs(dx) > 6) {
        this.facing = dx >= 0 ? 1 : -1;
      }
      if (this.pose !== 'walk') {
        this.pose = 'walk';
      }
    } else {
      // Smooth exponential friction stop
      const stopDamp = Math.exp(-13 * dt);
      this.vx *= stopDamp;
      this.vy *= stopDamp;
      if (Math.hypot(this.vx, this.vy) < 4) {
        this.vx = 0;
        this.vy = 0;
        if (this.pose === 'walk') {
          const next: AvatarPose = Math.random() > 0.45 ? 'vibe' : 'jam';
          this.pose = next;
          this.poseTimer = 3.6 + Math.random() * 3;
          // Gentle settling squash upon coming to rest
          this.squashVel += 0.65;
          this.onStatusChange(
            next === 'vibe' ? 'ฟังเพลงไวนิลในห้องส่วนตัว' : 'ซ้อมกีตาร์หน้ากระจก'
          );
        }
      }
    }

    this.pxPos = Math.max(116, Math.min(652, this.pxPos + this.vx * dt));
    this.pyPos = Math.max(402, Math.min(544, this.pyPos + this.vy * dt));

    // 2. Distance-coupled stride cycle & footstep dust puffs (zero foot-sliding!)
    const speed = Math.hypot(this.vx, this.vy);
    const targetSpeedRatio = Math.min(1, speed / 155);
    this.speedRatio += (targetSpeedRatio - this.speedRatio) * (1 - Math.exp(-12 * dt));

    if (speed > 6) {
      this.stridePhase += (speed * dt) / 21;
      const stepIdx = Math.floor(this.stridePhase / Math.PI);
      if (stepIdx !== this.lastStepIndex && this.speedRatio > 0.25 && this.hopY > -2) {
        this.lastStepIndex = stepIdx;
        this.spawnDustPuff(this.pxPos, this.pyPos, Math.sign(this.vx) || this.facing);
        // Subtle tactile step weight transfer
        this.squashVel += 0.32 * this.speedRatio;
      }
    }

    // 3. Smooth 3D-style horizontal turn interpolation
    const turnLerp = 1 - Math.exp(-14 * dt);
    this.facingScale += (this.facing - this.facingScale) * turnLerp;

    // 4. Momentum body lean & secondary follow-through head/hair/lanyard lag
    const ax = (this.vx - this.prevVx) / dt;
    this.prevVx = this.vx;
    const targetLean = Math.max(
      -0.135,
      Math.min(0.135, this.vx * 0.00072 + ax * 0.00009)
    );
    this.leanAngle += (targetLean - this.leanAngle) * (1 - Math.exp(-11 * dt));

    const targetHeadLag = Math.max(
      -0.14,
      Math.min(0.14, -this.vx * 0.00052 - ax * 0.00014)
    );
    this.headLag += (targetHeadLag - this.headLag) * (1 - Math.exp(-7.5 * dt));

    // 5. Vertical hop gravity + damped harmonic spring squash-and-stretch
    if (this.hopY < 0 || this.hopVy < 0) {
      this.hopVy += 1080 * dt;
      this.hopY += this.hopVy * dt;
      if (this.hopY >= 0) {
        const impact = Math.min(1, Math.abs(this.hopVy) / 280);
        this.hopY = 0;
        this.hopVy = 0;
        // Compress on landing + kick up sneaker dust!
        this.squashVel += 2.35 * impact;
        this.spawnDustPuff(this.pxPos - 14, this.pyPos, -1);
        this.spawnDustPuff(this.pxPos + 14, this.pyPos, 1);
      }
    }

    const springStiffness = 220;
    const springDamping = 15.5;
    const squashAcc =
      -springStiffness * this.squashOffset - springDamping * this.squashVel;
    this.squashVel += squashAcc * dt;
    this.squashOffset += this.squashVel * dt;
    this.squashOffset = Math.max(-0.18, Math.min(0.18, this.squashOffset));

    // 6. Smooth camera parallax tracking avatar X
    const targetCamX = Math.max(-28, Math.min(28, (384 - this.pxPos) * 0.1));
    this.camOffsetX += (targetCamX - this.camOffsetX) * (1 - Math.exp(-4.8 * dt));

    // 7. Autonomous AI behavior
    this.poseTimer -= dt;
    if (this.poseTimer <= 0) {
      const roll = Math.random();
      if (roll < 0.52) {
        this.targetX = 152 + Math.random() * 464;
        this.targetY = 414 + Math.random() * 116;
        this.pose = 'walk';
        this.poseTimer = 5.4;
        this.onStatusChange('เลือกชุดแต่งตัวในห้องแฟชั่น');
      } else if (roll < 0.8) {
        this.pose = 'vibe';
        this.poseTimer = 4.6;
        this.squashVel += 0.6;
        this.onStatusChange('ฟังเพลงไวนิลในห้องส่วนตัว');
      } else {
        this.pose = 'jam';
        this.poseTimer = 4.6;
        this.squashVel += 0.6;
        this.onStatusChange('ซ้อมกีตาร์หน้ากระจก');
      }
    }

    // 8. Ambient music notes while vibing/jamming
    if (
      (this.pose === 'vibe' || this.pose === 'jam') &&
      Math.random() < dt * 2.4
    ) {
      const sc = this.depthScale(this.pyPos);
      this.particles.push({
        x: this.pxPos + (Math.random() - 0.5) * 60,
        y: this.pyPos - 118 * sc,
        vx: (Math.random() - 0.5) * 20,
        vy: -38,
        life: 1.15,
        maxLife: 1.15,
        color: this.pose === 'jam' ? '#D93829' : '#2B59C3',
        symbol: 'note',
      });
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.symbol === 'dust') {
        pt.vx *= Math.exp(-4 * dt);
        pt.vy *= Math.exp(-3 * dt);
      }
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }

    // Update golden sunbeam motes
    for (const m of this.sunMotes) {
      m.x += (m.vx + Math.sin(this.elapsed * 0.9 + m.phase) * 5) * dt;
      m.y += (m.vy + Math.cos(this.elapsed * 0.7 + m.phase) * 4) * dt;
      if (m.x < 310 || m.y < 80 || m.y > 540) {
        m.x = 670 + Math.random() * 60;
        m.y = 120 + Math.random() * 340;
      }
    }
  }

  private render() {
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    const beatWave = Math.max(0, Math.sin(this.elapsed * 10.6));
    const beat = beatWave > 0.55 ? 1 : 0;

    // Multi-layer parallax offsets driven by camera tracking
    const farShift = this.camOffsetX * 0.35;
    const backShift = this.camOffsetX * 0.72;
    const midShift = this.camOffsetX;
    const fgShift = this.camOffsetX * 1.42;

    // 1-Point Perspective Room Box Coordinates (true 3D room depth!)
    const backL = 94 + backShift;
    const backR = 674 + backShift;
    const backT = 62;
    const backB = 356;

    // ============================================================
    // LAYER 1: BACK WALL + ANGLED CEILING + ANGLED SIDE WALLS (3D ROOM BOX)
    // ============================================================

    // Back Wall Fill with warm editorial gradient
    const wallGrad = ctx.createLinearGradient(0, backT, 0, backB);
    wallGrad.addColorStop(0, '#F7F0DE');
    wallGrad.addColorStop(0.55, '#EFE2C4');
    wallGrad.addColorStop(1, '#DECAA0');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(backL - 4, backT - 4, backR - backL + 8, backB - backT + 8);

    // Subtle graphic wall grid clipped to back wall
    ctx.save();
    ctx.beginPath();
    ctx.rect(backL, backT, backR - backL, backB - backT);
    ctx.clip();
    ctx.strokeStyle = 'rgba(20, 20, 20, 0.048)';
    ctx.lineWidth = 1.4;
    for (let x = backL + 28; x < backR; x += 34) {
      ctx.beginPath();
      ctx.moveTo(x, backT);
      ctx.lineTo(x, backB);
      ctx.stroke();
    }
    for (let y = backT + 26; y < backB; y += 34) {
      ctx.beginPath();
      ctx.moveTo(backL, y);
      ctx.lineTo(backR, y);
      ctx.stroke();
    }

    // Soft warm glow cast from ceiling spotlights onto back wall
    const spotXs = [backL + 110, (backL + backR) / 2, backR - 110];
    for (const sx of spotXs) {
      const coneGrad = ctx.createRadialGradient(sx, backT + 14, 6, sx, backT + 125, 130);
      coneGrad.addColorStop(0, 'rgba(255, 240, 195, 0.34)');
      coneGrad.addColorStop(1, 'rgba(255, 240, 195, 0)');
      ctx.fillStyle = coneGrad;
      ctx.fillRect(sx - 135, backT, 270, 240);
    }

    // Ambient Occlusion shadows along back wall corners (depth!)
    const aoTop = ctx.createLinearGradient(0, backT, 0, backT + 36);
    aoTop.addColorStop(0, 'rgba(20, 16, 10, 0.22)');
    aoTop.addColorStop(1, 'rgba(20, 16, 10, 0)');
    ctx.fillStyle = aoTop;
    ctx.fillRect(backL, backT, backR - backL, 36);

    const aoLeft = ctx.createLinearGradient(backL, 0, backL + 44, 0);
    aoLeft.addColorStop(0, 'rgba(20, 16, 10, 0.2)');
    aoLeft.addColorStop(1, 'rgba(20, 16, 10, 0)');
    ctx.fillStyle = aoLeft;
    ctx.fillRect(backL, backT, 44, backB - backT);

    const aoRight = ctx.createLinearGradient(backR, 0, backR - 44, 0);
    aoRight.addColorStop(0, 'rgba(20, 16, 10, 0.2)');
    aoRight.addColorStop(1, 'rgba(20, 16, 10, 0)');
    ctx.fillStyle = aoRight;
    ctx.fillRect(backR - 44, backT, 44, backB - backT);
    ctx.restore();

    // Angled 3D Studio Ceiling Trapezoid
    const ceilGrad = ctx.createLinearGradient(0, 0, 0, backT);
    ceilGrad.addColorStop(0, '#2C2621');
    ceilGrad.addColorStop(1, '#433A31');
    ctx.fillStyle = ceilGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(backR, backT);
    ctx.lineTo(backL, backT);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Ceiling Spotlight Track Bar + 3 Studio Spot Cans
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(backL + 54, 34);
    ctx.lineTo(backR - 54, 34);
    ctx.stroke();
    for (const sx of spotXs) {
      roundRectPath(ctx, sx - 13, 27, 26, 14, 5);
      ctx.fillStyle = '#1D1B18';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(sx, 41, 8, 3.2, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#FFE8A3';
      ctx.fill();
    }

    // Left Perspective Wall (Deep 3D foreshortening!)
    const leftWallGrad = ctx.createLinearGradient(0, 0, backL, 0);
    leftWallGrad.addColorStop(0, '#C7AE7D');
    leftWallGrad.addColorStop(1, '#DFCB9F');
    ctx.fillStyle = leftWallGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(backL, backT);
    ctx.lineTo(backL, backB);
    ctx.lineTo(0, 442);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Left Wall Perspective Floating Sneaker Shelves + Sneaker Boxes
    const drawLeftWallShelf = (yOuter: number, yInner: number, boxCol: string, lidCol: string) => {
      // Shelf plank in perspective
      ctx.fillStyle = '#2B2622';
      ctx.beginPath();
      ctx.moveTo(8, yOuter);
      ctx.lineTo(backL - 12, yInner);
      ctx.lineTo(backL - 12, yInner + 9);
      ctx.lineTo(8, yOuter + 13);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = INK;
      ctx.stroke();

      // Perspective Sneaker Box resting on shelf
      const bx0 = 18;
      const bx1 = backL - 26;
      const by0 = yOuter - 2;
      const by1 = yInner - 2;
      ctx.fillStyle = boxCol;
      ctx.beginPath();
      ctx.moveTo(bx0, by0 - 30);
      ctx.lineTo(bx1, by1 - 22);
      ctx.lineTo(bx1, by1);
      ctx.lineTo(bx0, by0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Box lid stripe
      ctx.fillStyle = lidCol;
      ctx.beginPath();
      ctx.moveTo(bx0, by0 - 30);
      ctx.lineTo(bx1, by1 - 22);
      ctx.lineTo(bx1, by1 - 14);
      ctx.lineTo(bx0, by0 - 20);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    };
    drawLeftWallShelf(172, 184, '#F4B41A', '#141414');
    drawLeftWallShelf(258, 250, '#2B59C3', '#FAF6EB');

    // Left Wall Perspective Baseboard
    ctx.fillStyle = '#141414';
    ctx.beginPath();
    ctx.moveTo(0, 422);
    ctx.lineTo(backL, backB - 14);
    ctx.lineTo(backL, backB);
    ctx.lineTo(0, 442);
    ctx.closePath();
    ctx.fill();

    // Right Perspective Wall (Deep 3D foreshortening + Skateboard & Neon Sign!)
    const rightWallGrad = ctx.createLinearGradient(W, 0, backR, 0);
    rightWallGrad.addColorStop(0, '#C2A774');
    rightWallGrad.addColorStop(1, '#DFCB9F');
    ctx.fillStyle = rightWallGrad;
    ctx.beginPath();
    ctx.moveTo(W, 0);
    ctx.lineTo(backR, backT);
    ctx.lineTo(backR, backB);
    ctx.lineTo(W, 442);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Right Wall Mounted Streetwear Skateboard Deck (Perspective)
    ctx.save();
    const deckCx = (backR + W) * 0.52;
    ctx.translate(deckCx, 224);
    ctx.transform(0.75, -0.22, 0, 1, 0, 0);
    roundRectPath(ctx, -20, -64, 40, 128, 19);
    ctx.fillStyle = '#D93829';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
    // Deck stripe graphic
    ctx.fillStyle = '#F4B41A';
    ctx.fillRect(-16, -24, 32, 48);
    ctx.strokeRect(-16, -24, 32, 48);
    // Skateboard Trucks & Wheels
    [-34, 34].forEach((ty) => {
      ctx.fillStyle = '#D4D4D8';
      ctx.fillRect(-16, ty - 4, 32, 8);
      ctx.strokeRect(-16, ty - 4, 32, 8);
      roundRectPath(ctx, -23, ty - 6, 8, 12, 3);
      ctx.fillStyle = '#FAF6EB';
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, 15, ty - 6, 8, 12, 3);
      ctx.fill();
      ctx.stroke();
    });
    ctx.restore();

    // Glowing Neon "HY27" Mini Sign on Upper Right Perspective Wall
    ctx.save();
    const neonCx = (backR + W) * 0.5;
    const neonGlow = ctx.createRadialGradient(neonCx, 108, 4, neonCx, 108, 54);
    neonGlow.addColorStop(0, beat ? 'rgba(244, 180, 26, 0.55)' : 'rgba(244, 180, 26, 0.35)');
    neonGlow.addColorStop(1, 'rgba(244, 180, 26, 0)');
    ctx.fillStyle = neonGlow;
    ctx.beginPath();
    ctx.arc(neonCx, 108, 54, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(neonCx, 108);
    ctx.transform(0.78, 0.24, 0, 1, 0, 0);
    roundRectPath(ctx, -28, -14, 56, 28, 7);
    ctx.fillStyle = '#141414';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#F4B41A';
    ctx.stroke();
    ctx.fillStyle = beat ? '#FFE066' : '#F4B41A';
    ctx.font = '400 16px "Anton", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HY27', 0, 6);
    ctx.restore();

    // Right Wall Perspective Baseboard
    ctx.fillStyle = '#141414';
    ctx.beginPath();
    ctx.moveTo(W, 422);
    ctx.lineTo(backR, backB - 14);
    ctx.lineTo(backR, backB);
    ctx.lineTo(W, 442);
    ctx.closePath();
    ctx.fill();

    // Back Wall Crisp Baseboard + Warm Mustard Trim
    ctx.fillStyle = '#141414';
    ctx.fillRect(backL - 2, backB - 14, backR - backL + 4, 15);
    ctx.fillStyle = '#F4B41A';
    ctx.fillRect(backL, backB - 11, backR - backL, 5);

    // Warm LED Cove Strip along top of back wall
    ctx.save();
    roundRectPath(ctx, backL + 16, backT + 10, backR - backL - 32, 9, 4.5);
    ctx.fillStyle = beat ? '#F4B41A' : '#E09F0C';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.restore();

    // ============================================================
    // LAYER 2: BACK WALL FURNITURE & RECESSED WINDOW (0.72x PARALLAX)
    // ============================================================
    ctx.save();
    ctx.translate(backShift, 0);

    // A. Streetwear Clothing Rack (Left Back Wall)
    ctx.save();
    ctx.fillStyle = 'rgba(20,20,20,0.22)';
    ctx.beginPath();
    ctx.ellipse(174, 362, 72, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(114, 358);
    ctx.lineTo(114, 152);
    ctx.lineTo(234, 152);
    ctx.lineTo(234, 358);
    ctx.moveTo(106, 358);
    ctx.lineTo(126, 358);
    ctx.moveTo(222, 358);
    ctx.lineTo(242, 358);
    ctx.stroke();

    const rackClothes = [
      { x: 122, w: 26, h: 102, col: '#D93829', stripe: '#FAF6EB' },
      { x: 147, w: 28, h: 112, col: '#F4B41A', stripe: '#141414' },
      { x: 174, w: 28, h: 106, col: '#2B59C3', stripe: '#93C5FD' },
      { x: 201, w: 26, h: 98, col: '#1D1D1D', stripe: '#F4B41A' },
    ];
    rackClothes.forEach((g) => {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(g.x + g.w / 2, 152);
      ctx.lineTo(g.x + g.w / 2, 166);
      ctx.stroke();
      roundRectPath(ctx, g.x, 166, g.w, g.h, 7);
      ctx.fillStyle = g.col;
      ctx.fill();
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.fillStyle = g.stripe;
      ctx.fillRect(g.x + 5, 192, g.w - 10, 8);
    });

    // Bottom shoe tray with 2 chunky sneakers
    roundRectPath(ctx, 118, 326, 112, 16, 4);
    ctx.fillStyle = '#3B3630';
    ctx.fill();
    ctx.stroke();
    [130, 178].forEach((sx, i) => {
      roundRectPath(ctx, sx, 308, 34, 18, 6);
      ctx.fillStyle = i === 0 ? '#FAF6EB' : '#F4B41A';
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.fillStyle = i === 0 ? '#D93829' : '#2B59C3';
      ctx.fillRect(sx + 6, 314, 18, 5);
    });
    ctx.restore();

    // B. Full-Length Arch Mirror WITH LIVE REFLECTION OF THE PLAYER!
    ctx.save();
    // Mirror drop shadow
    ctx.fillStyle = 'rgba(20, 20, 20, 0.2)';
    roundRectPath(ctx, 260, 144, 88, 214, 44);
    ctx.fill();
    // Outer ink frame
    roundRectPath(ctx, 252, 140, 88, 214, 44);
    ctx.fillStyle = '#141414';
    ctx.fill();
    // Mirror glass gradient
    roundRectPath(ctx, 258, 146, 76, 202, 38);
    const mirGrad = ctx.createLinearGradient(258, 146, 334, 348);
    mirGrad.addColorStop(0, '#DCEAFE');
    mirGrad.addColorStop(0.5, '#F8FAFC');
    mirGrad.addColorStop(1, '#C4DCFD');
    ctx.fillStyle = mirGrad;
    ctx.fill();

    // Live Clipped Reflection of the player's actual outfit & physics!
    ctx.save();
    roundRectPath(ctx, 258, 146, 76, 202, 38);
    ctx.clip();
    const mirrorCenterX = 296;
    const relX = this.pxPos - mirrorCenterX;
    const reflX = mirrorCenterX + relX * 0.24;
    const reflY = 342 - (this.pyPos - 402) * 0.08;
    const reflScale = 1.04 - (this.pyPos - 402) * 0.0012;
    ctx.globalAlpha = 0.28;
    drawPixelAvatar(ctx, reflX, reflY, reflScale, this.getLoadout(), {
      pose: this.pose,
      frame: this.frame,
      facing: this.facing,
      facingScale: -this.facingScale,
      showShadow: false,
      lean: -this.leanAngle,
      squashX: 1 + this.squashOffset,
      squashY: 1 - this.squashOffset,
      hopY: this.hopY * 0.55,
      stridePhase: this.stridePhase,
      speedRatio: this.speedRatio,
      headLag: -this.headLag,
    });
    ctx.globalAlpha = 1;

    // Mirror diagonal gloss streaks over reflection
    ctx.strokeStyle = 'rgba(255,255,255,0.78)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(270, 192);
    ctx.lineTo(312, 166);
    ctx.moveTo(272, 260);
    ctx.lineTo(322, 228);
    ctx.stroke();
    ctx.restore();

    // Cute HY27 sticker on mirror corner
    roundRectPath(ctx, 298, 314, 32, 18, 6);
    ctx.fillStyle = '#F4B41A';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('HY27', 314, 326);
    ctx.restore();

    // C. Framed Festival Poster + Mounted Vinyl Records
    ctx.save();
    roundRectPath(ctx, 366, 94, 114, 148, 8);
    ctx.fillStyle = 'rgba(20, 20, 20, 0.28)';
    ctx.fill();
    roundRectPath(ctx, 358, 86, 114, 148, 8);
    ctx.fillStyle = '#F4B41A';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    ctx.stroke();
    roundRectPath(ctx, 368, 96, 94, 68, 6);
    ctx.fillStyle = '#2B59C3';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(415, 128, 19, 0, Math.PI * 2);
    ctx.fillStyle = '#D93829';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = '400 16.5px "Anton", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText("AYLA'S • YENTED", 415, 188);
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.fillText('HATYAI 13.02.27', 415, 206);
    roundRectPath(ctx, 384, 213, 62, 11, 5.5);
    ctx.fillStyle = '#D93829';
    ctx.fill();

    const drawWallVinyl = (vx: number, vy: number, labelColor: string) => {
      ctx.beginPath();
      ctx.arc(vx + 4, vy + 4, 23, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20,20,20,0.22)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(vx, vy, 23, 0, Math.PI * 2);
      ctx.fillStyle = '#181818';
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(vx, vy, 8.5, 0, Math.PI * 2);
      ctx.fillStyle = labelColor;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(vx, vy, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#FAF6EB';
      ctx.fill();
    };
    drawWallVinyl(380, 276, '#D93829');
    drawWallVinyl(442, 276, '#2B59C3');
    ctx.restore();

    // D. Deep Recessed Golden-Hour Hat Yai Window (with 3D jamb depth & far skyline parallax!)
    ctx.save();
    // Outer deep window reveal casing
    roundRectPath(ctx, 496, 86, 168, 126, 10);
    ctx.fillStyle = '#2B241E';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Inner recessed glass pane
    const winX = 504;
    const winY = 92;
    const winW = 152;
    const winH = 110;
    roundRectPath(ctx, winX, winY, winW, winH, 6);
    const winSky = ctx.createLinearGradient(winX, winY, winX, winY + winH);
    winSky.addColorStop(0, '#2249A8');
    winSky.addColorStop(0.5, '#E97D32');
    winSky.addColorStop(1, '#F8C446');
    ctx.fillStyle = winSky;
    ctx.fill();

    // Far-parallax sunset skyline clipped inside recessed window
    ctx.save();
    roundRectPath(ctx, winX, winY, winW, winH, 6);
    ctx.clip();
    const skyDelta = farShift - backShift;

    // Glowing golden sun disc
    const sunGrad = ctx.createRadialGradient(
      590 + skyDelta,
      166,
      4,
      590 + skyDelta,
      166,
      42
    );
    sunGrad.addColorStop(0, 'rgba(255, 250, 220, 0.95)');
    sunGrad.addColorStop(0.45, 'rgba(255, 210, 100, 0.55)');
    sunGrad.addColorStop(1, 'rgba(255, 210, 100, 0)');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(590 + skyDelta, 166, 42, 0, Math.PI * 2);
    ctx.fill();

    // Drifting golden-hour cloud
    const cloudX = 502 + ((this.elapsed * 8.5) % 185) - 25 + skyDelta;
    ctx.fillStyle = 'rgba(255, 246, 224, 0.85)';
    ctx.beginPath();
    ctx.arc(cloudX, 124, 15, 0, Math.PI * 2);
    ctx.arc(cloudX + 18, 120, 19, 0, Math.PI * 2);
    ctx.arc(cloudX + 35, 126, 13, 0, Math.PI * 2);
    ctx.fill();

    // Distant Hat Yai sunset silhouette with parallax
    ctx.fillStyle = '#1D1815';
    ctx.fillRect(485 + skyDelta, 176, 200, 32);
    ctx.fillRect(512 + skyDelta, 158, 24, 22);
    ctx.fillRect(546 + skyDelta, 164, 30, 18);
    ctx.fillRect(606 + skyDelta, 152, 26, 28);
    ctx.fillRect(638 + skyDelta, 162, 20, 18);
    ctx.restore();

    // Crisp 3D wooden window sill protruding inward
    roundRectPath(ctx, 490, 204, 180, 12, 4);
    ctx.fillStyle = '#E6B97A';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Window mullions
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.moveTo(winX + winW / 2, winY);
    ctx.lineTo(winX + winW / 2, winY + winH);
    ctx.moveTo(winX, winY + winH / 2);
    ctx.lineTo(winX + winW, winY + winH / 2);
    ctx.stroke();

    // E. Lo-Fi Vinyl Turntable & Pulsing Speaker Console
    // Cast floor shadow under console
    ctx.fillStyle = 'rgba(20, 20, 20, 0.25)';
    ctx.fillRect(496, 352, 178, 12);

    roundRectPath(ctx, 494, 258, 174, 96, 10);
    ctx.fillStyle = '#D97724';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    ctx.stroke();
    roundRectPath(ctx, 488, 250, 186, 16, 6);
    ctx.fillStyle = '#F4B41A';
    ctx.fill();
    ctx.stroke();

    // Turntable deck + spinning platter glint
    roundRectPath(ctx, 504, 232, 66, 20, 5);
    ctx.fillStyle = '#FAF6EB';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#141414';
    ctx.fillRect(512, 226, 42, 7);
    ctx.fillStyle = '#F4B41A';
    const spinTick = Math.sin(this.elapsed * 8) * 14;
    ctx.fillRect(531 + spinTick, 227, 6, 3);

    // Pulsing Studio Monitor Speaker
    const spPulse = beatWave * 2.8;
    roundRectPath(ctx, 602, 208 - spPulse, 52, 44 + spPulse, 7);
    ctx.fillStyle = '#24221F';
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(628, 230, 12.5 + beatWave * 1.6, 0, Math.PI * 2);
    ctx.fillStyle = beat ? '#F4B41A' : '#524D45';
    ctx.fill();
    ctx.stroke();

    // Vinyl storage cubbies
    for (let cx = 508; cx < 654; cx += 14) {
      ctx.fillStyle =
        cx % 28 === 4 ? '#D93829' : cx % 42 === 4 ? '#2B59C3' : '#FAF6EB';
      ctx.fillRect(cx, 282, 9, 58);
      ctx.strokeRect(cx, 282, 9, 58);
    }
    ctx.restore();

    ctx.restore(); // end backShift group

    // ============================================================
    // LAYER 3: DEEP 3D PERSPECTIVE HARDWOOD FLOOR & BEVELED RUG
    // ============================================================
    const floorGrad = ctx.createLinearGradient(0, backB, 0, H);
    floorGrad.addColorStop(0, '#BC894F');
    floorGrad.addColorStop(0.28, '#CE9B60');
    floorGrad.addColorStop(0.75, '#B68045');
    floorGrad.addColorStop(1, '#8D5D2B');
    ctx.fillStyle = floorGrad;
    ctx.beginPath();
    ctx.moveTo(0, 442);
    ctx.lineTo(backL, backB);
    ctx.lineTo(backR, backB);
    ctx.lineTo(W, 442);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();

    // Ambient occlusion shadow strip along floor/wall seam
    const floorAo = ctx.createLinearGradient(0, backB, 0, backB + 32);
    floorAo.addColorStop(0, 'rgba(20, 14, 8, 0.34)');
    floorAo.addColorStop(1, 'rgba(20, 14, 8, 0)');
    ctx.fillStyle = floorAo;
    ctx.fillRect(0, backB, W, 32);

    // True 1-point vanishing perspective hardwood plank lines
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 442);
    ctx.lineTo(backL, backB);
    ctx.lineTo(backR, backB);
    ctx.lineTo(W, 442);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.clip();

    const vanishX = 384 + backShift;
    const vanishY = 185;
    ctx.strokeStyle = 'rgba(20, 14, 8, 0.2)';
    ctx.lineWidth = 2;
    for (let i = -7; i <= 7; i++) {
      const xTop = vanishX + i * 62;
      const tSpan = (H - vanishY) / (backB - vanishY);
      const xBot = vanishX + (xTop - vanishX) * tSpan;
      ctx.beginPath();
      ctx.moveTo(xTop, backB);
      ctx.lineTo(xBot, H);
      ctx.stroke();
    }
    // Exponentially spaced perspective horizontal board seams (closer apart in distance, wider in foreground!)
    for (const fy of [378, 408, 448, 498, 554]) {
      ctx.beginPath();
      ctx.moveTo(0, fy);
      ctx.lineTo(W, fy);
      ctx.stroke();
    }

    // Warm sunlit trapezoid pool on the floor from the recessed window
    const sunFloorGrad = ctx.createLinearGradient(620 + backShift, backB, 340 + midShift, 540);
    sunFloorGrad.addColorStop(0, 'rgba(255, 224, 130, 0.32)');
    sunFloorGrad.addColorStop(0.65, 'rgba(255, 210, 105, 0.16)');
    sunFloorGrad.addColorStop(1, 'rgba(255, 210, 105, 0)');
    ctx.fillStyle = sunFloorGrad;
    ctx.beginPath();
    ctx.moveTo(500 + backShift, backB);
    ctx.lineTo(664 + backShift, backB);
    ctx.lineTo(548 + midShift, 558);
    ctx.lineTo(298 + midShift, 558);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Plush 2.5D Beveled Streetwear Graphic Rug ("HY27 STUDIO") in midground
    ctx.save();
    ctx.translate(midShift, 0);

    // Rug floor contact shadow
    ctx.fillStyle = 'rgba(20, 14, 8, 0.28)';
    ctx.beginPath();
    ctx.moveTo(192, 412);
    ctx.lineTo(576, 412);
    ctx.lineTo(648, 540);
    ctx.lineTo(120, 540);
    ctx.closePath();
    ctx.fill();

    // Rug thickness edge (2.5D bevel lip at front edge)
    ctx.fillStyle = '#141414';
    ctx.beginPath();
    ctx.moveTo(124, 526);
    ctx.lineTo(644, 526);
    ctx.lineTo(644, 535);
    ctx.lineTo(124, 535);
    ctx.closePath();
    ctx.fill();

    // Main Cream Outer Rug Border
    ctx.beginPath();
    ctx.moveTo(196, 408);
    ctx.lineTo(572, 408);
    ctx.lineTo(642, 528);
    ctx.lineTo(126, 528);
    ctx.closePath();
    ctx.fillStyle = '#FAF6EB';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Cobalt Middle Rug Frame
    ctx.beginPath();
    ctx.moveTo(212, 418);
    ctx.lineTo(556, 418);
    ctx.lineTo(616, 515);
    ctx.lineTo(152, 515);
    ctx.closePath();
    ctx.fillStyle = '#2B59C3';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.stroke();

    // Mustard Center Rug Field
    ctx.beginPath();
    ctx.moveTo(232, 430);
    ctx.lineTo(536, 430);
    ctx.lineTo(586, 502);
    ctx.lineTo(182, 502);
    ctx.closePath();
    ctx.fillStyle = '#F4B41A';
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(20,20,20,0.22)';
    ctx.font = '400 34px "Anton", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HY27 STUDIO', 384, 478);

    // ============================================================
    // LAYER 4: FOOTSTEP DUST + ENLARGED HERO AVATAR (1.0x PARALLAX)
    // ============================================================

    // Draw ground-level sneaker dust puffs behind/around feet
    for (const pt of this.particles) {
      if (pt.symbol !== 'dust') continue;
      const alpha = Math.max(0, Math.min(1, pt.life / pt.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha * 0.65;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, (pt.size ?? 6) * (1.35 - alpha * 0.45), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const sc = this.depthScale(this.pyPos);
    // Warm golden rim light intensifies as avatar walks toward the right-side sunlit window
    const sunRimStrength = Math.max(0.25, Math.min(1, (this.pxPos - 180) / 420));

    drawPixelAvatar(ctx, this.pxPos, this.pyPos, sc, this.getLoadout(), {
      pose: this.pose,
      frame: this.frame,
      facing: this.facing,
      facingScale: this.facingScale,
      showShadow: true,
      lean: this.leanAngle,
      squashX: 1 + this.squashOffset,
      squashY: 1 - this.squashOffset,
      hopY: this.hopY,
      stridePhase: this.stridePhase,
      speedRatio: this.speedRatio,
      headLag: this.headLag,
      rimLight: sunRimStrength,
      castShadowDir: -0.62,
    });

    // Sleek floating "YOU" 2.5D pill cleanly above enlarged avatar
    const arrowBob = Math.sin(this.elapsed * 5) * 3.5;
    const tagY = Math.max(54, this.pyPos - 138 * sc + this.hopY * sc + arrowBob);
    ctx.save();
    roundRectPath(ctx, this.pxPos - 28, tagY - 17, 56, 20, 10);
    ctx.fillStyle = '#F4B41A';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = '700 11.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('YOU', this.pxPos, tagY - 3);
    ctx.restore();

    // Floating Notes & Sparkles in midground space
    for (const pt of this.particles) {
      if (pt.symbol === 'dust') continue;
      const alpha = Math.max(0, Math.min(1, pt.life / pt.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      if (pt.symbol === 'note') {
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, 7.5, 5.2, -0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(pt.x + 6.5, pt.y - 2);
        ctx.lineTo(pt.x + 6.5, pt.y - 21);
        ctx.lineTo(pt.x + 16, pt.y - 17);
        ctx.stroke();
      } else if (pt.symbol === 'spark') {
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y - 10);
        ctx.lineTo(pt.x + 3.2, pt.y - 3.2);
        ctx.lineTo(pt.x + 10, pt.y);
        ctx.lineTo(pt.x + 3.2, pt.y + 3.2);
        ctx.lineTo(pt.x, pt.y + 10);
        ctx.lineTo(pt.x - 3.2, pt.y + 3.2);
        ctx.lineTo(pt.x - 10, pt.y);
        ctx.lineTo(pt.x - 3.2, pt.y - 3.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore(); // end midShift group

    // ============================================================
    // LAYER 5: ATMOSPHERIC VOLUMETRIC SUNBEAMS + FOREGROUND DEPTH PROPS (1.42x PARALLAX)
    // Drawn IN FRONT of the avatar to create unmistakable 3D foreground/background separation!
    // ============================================================

    // Volumetric Golden-Hour Sunbeam Rays slicing gently across the room air
    ctx.save();
    const beamGrad = ctx.createLinearGradient(650 + backShift, 96, 360 + midShift, 520);
    beamGrad.addColorStop(0, 'rgba(255, 224, 130, 0.22)');
    beamGrad.addColorStop(0.55, 'rgba(255, 215, 110, 0.08)');
    beamGrad.addColorStop(1, 'rgba(255, 215, 110, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(504 + backShift, 94);
    ctx.lineTo(656 + backShift, 94);
    ctx.lineTo(540 + fgShift, H);
    ctx.lineTo(270 + fgShift, H);
    ctx.closePath();
    ctx.fill();

    // Floating Golden Sunbeam Dust Motes
    for (const m of this.sunMotes) {
      const shimmer = 0.35 + 0.45 * Math.sin(this.elapsed * 2.1 + m.phase);
      ctx.fillStyle = `rgba(255, 240, 185, ${shimmer})`;
      ctx.beginPath();
      ctx.arc(m.x + fgShift * 0.4, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Foreground Depth Framing Props (bottom-left Monstera plant & bottom-right vinyl crate corner)
    ctx.save();
    ctx.translate(fgShift, 0);

    // Bottom-Left: Foreground Studio Monstera Leaves peeking into camera plane
    ctx.save();
    ctx.translate(-8, H + 6);
    const leafSway = Math.sin(this.elapsed * 1.4) * 0.03;
    ctx.rotate(leafSway);
    // Dark green foreground leaf 1
    ctx.fillStyle = '#1E4631';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(22, -74, 82, -56);
    ctx.quadraticCurveTo(64, -12, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Leaf vein highlight
    ctx.strokeStyle = 'rgba(134, 239, 172, 0.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(6, -6);
    ctx.quadraticCurveTo(36, -42, 68, -48);
    ctx.stroke();

    // Second foreground leaf angled lower
    ctx.fillStyle = '#295E42';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(14, 8);
    ctx.quadraticCurveTo(62, -46, 114, -16);
    ctx.quadraticCurveTo(78, 16, 14, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Bottom-Right: Foreground Studio Vinyl Crate / Monitor Corner peeking in
    ctx.save();
    ctx.translate(W - 64, H - 54);
    ctx.rotate(-0.14);
    roundRectPath(ctx, 0, 0, 108, 86, 10);
    ctx.fillStyle = '#231F1B';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    ctx.stroke();
    // Vinyl sleeve edge sticking out of foreground crate
    roundRectPath(ctx, 14, -14, 62, 18, 4);
    ctx.fillStyle = '#D93829';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.stroke();
    roundRectPath(ctx, 26, -8, 52, 14, 3);
    ctx.fillStyle = '#F4B41A';
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore(); // end fgShift

    // Subtle Cinematic Depth Vignette framing the room edges
    const vig = ctx.createRadialGradient(W / 2, H * 0.48, W * 0.34, W / 2, H * 0.5, W * 0.68);
    vig.addColorStop(0, 'rgba(20, 14, 8, 0)');
    vig.addColorStop(1, 'rgba(20, 14, 8, 0.24)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
  }
}

/* ============================================================
   2. HD 2.5D LOOKBOOK HERO STUDIO SHOWCASE (560x460)
   ============================================================ */

export function drawLookbookPreview(
  canvas: HTMLCanvasElement,
  loadout: AvatarLoadout,
  timeSec: number
) {
  const W = 560;
  const H = 460;
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = true;

  const artist = getArtistById(loadout.badge);

  // Warm streetwear editorial studio backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#FAF6EB');
  bg.addColorStop(0.68, '#F3E9D2');
  bg.addColorStop(1, '#E5D3AC');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle architectural studio grid lines
  ctx.strokeStyle = 'rgba(20, 20, 20, 0.055)';
  ctx.lineWidth = 1.5;
  for (let gx = 40; gx < W; gx += 40) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = 40; gy < H; gy += 40) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }

  // Radiant golden studio spotlight behind character
  const glow = ctx.createRadialGradient(W / 2, 226, 26, W / 2, 226, 236);
  glow.addColorStop(0, 'rgba(244, 180, 26, 0.44)');
  glow.addColorStop(0.6, 'rgba(244, 180, 26, 0.12)');
  glow.addColorStop(1, 'rgba(244, 180, 26, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Bold Editorial Artist Accent Banner behind avatar shoulders
  ctx.save();
  ctx.fillStyle = artist.color;
  ctx.fillRect(0, 128, W, 62);
  ctx.fillStyle = INK;
  ctx.fillRect(0, 125, W, 4);
  ctx.fillRect(0, 190, W, 4);

  ctx.fillStyle = 'rgba(250, 246, 235, 0.28)';
  ctx.font = '400 44px "Anton", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${artist.name} · HATYAI 27`, W / 2, 176);
  ctx.restore();

  // 2.5D Sculpted Turntable Pedestal
  ctx.save();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.ellipse(W / 2, 418, 174, 38, 0, 0, Math.PI * 2);
  ctx.fill();

  const pedGrad = ctx.createLinearGradient(106, 392, 454, 392);
  pedGrad.addColorStop(0, '#E09F0C');
  pedGrad.addColorStop(0.5, '#F4B41A');
  pedGrad.addColorStop(1, '#D39209');
  ctx.fillStyle = pedGrad;
  ctx.beginPath();
  ctx.ellipse(W / 2, 408, 168, 36, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Top cream fitting deck
  ctx.beginPath();
  ctx.ellipse(W / 2, 398, 162, 33, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#FAF6EB';
  ctx.fill();
  ctx.stroke();

  // Inner concentric pedestal ring
  ctx.strokeStyle = 'rgba(20,20,20,0.16)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(W / 2, 398, 110, 21, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Extra-Large Hero HD 2.5D Avatar (scale = 2.72 -> ~355px tall, ultra detailed!)
  drawPixelAvatar(ctx, W / 2, 404, 2.72, loadout, {
    pose: Math.sin(timeSec * 1.4) > 0.35 ? 'vibe' : 'idle',
    frame: timeSec * 14,
    facing: 1,
    showShadow: true,
  });

  // Floating subtle editorial studio accents
  const pulse = Math.sin(timeSec * 3.2) * 7;
  ctx.fillStyle = '#D93829';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(68, 224 + pulse, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#2B59C3';
  ctx.beginPath();
  ctx.arc(W - 68, 254 - pulse, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

/* ============================================================
   3. HD 2.5D 10-SECOND DUEL ARENA CANVAS (768x416)
   ============================================================ */

export interface DuelVisualState {
  running: boolean;
  playerPower: number;
  enemyPower: number;
  shakeIntensity: number;
  flashAlpha: number;
  timeSec: number;
  winner: 'none' | 'player' | 'enemy';
}

export function drawDuelArena(
  canvas: HTMLCanvasElement,
  playerLoadout: AvatarLoadout,
  opponent: DuelOpponent,
  vis: DuelVisualState
) {
  if (canvas.width !== 768 || canvas.height !== 416) {
    canvas.width = 768;
    canvas.height = 416;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = true;

  ctx.save();
  if (vis.shakeIntensity > 0.15) {
    const sx = (Math.random() - 0.5) * vis.shakeIntensity * 14;
    const sy = (Math.random() - 0.5) * vis.shakeIntensity * 10;
    ctx.translate(sx, sy);
  }

  const ratio =
    vis.playerPower + vis.enemyPower > 0
      ? vis.playerPower / (vis.playerPower + vis.enemyPower)
      : 0.5;
  const clashX = 160 + ratio * 448;

  // Dynamic Split Concert Backdrop (Crimson vs Cobalt)
  const leftGrad = ctx.createLinearGradient(0, 0, clashX, 290);
  leftGrad.addColorStop(0, '#B91C1C');
  leftGrad.addColorStop(1, '#D93829');
  ctx.fillStyle = leftGrad;
  ctx.fillRect(0, 0, clashX, 294);

  const rightGrad = ctx.createLinearGradient(clashX, 0, 768, 290);
  rightGrad.addColorStop(0, '#2B59C3');
  rightGrad.addColorStop(1, '#1E3A8A');
  ctx.fillStyle = rightGrad;
  ctx.fillRect(clashX, 0, 768 - clashX, 294);

  // Diagonal comic speedlines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 8; i++) {
    const y = 30 + i * 32;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(clashX - 24, y + 12);
    ctx.moveTo(768, y);
    ctx.lineTo(clashX + 24, y + 12);
    ctx.stroke();
  }

  // 2.5D Concert Floor Deck
  const floorGrad = ctx.createLinearGradient(0, 292, 0, 416);
  floorGrad.addColorStop(0, '#FAF6EB');
  floorGrad.addColorStop(1, '#E6DCC4');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, 292, 768, 124);
  ctx.fillStyle = INK;
  ctx.fillRect(0, 290, 768, 5);

  // Perspective floor lines
  ctx.strokeStyle = 'rgba(20,20,20,0.12)';
  ctx.lineWidth = 2.5;
  for (let i = -4; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(384 + i * 74, 295);
    ctx.lineTo(384 + i * 124, 416);
    ctx.stroke();
  }

  // Energy Tug-of-War Clash Beam
  if (vis.running) {
    const beamH = 20 + Math.abs(Math.sin(vis.timeSec * 24)) * 16;
    // Player golden-crimson hype wave
    ctx.fillStyle = '#F4B41A';
    ctx.fillRect(190, 232 - beamH / 2, Math.max(0, clashX - 190), beamH);
    // Rival electric-blue wave
    ctx.fillStyle = '#93C5FD';
    ctx.fillRect(clashX, 232 - beamH / 2, Math.max(0, 578 - clashX), beamH);

    // Core beam borders
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.strokeRect(190, 232 - beamH / 2, 388, beamH);

    // Central Collision Shock Orb
    const orbR = 26 + Math.sin(vis.timeSec * 32) * 5;
    ctx.beginPath();
    ctx.arc(clashX, 232, orbR + 7, 0, Math.PI * 2);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(clashX, 232, orbR, 0, Math.PI * 2);
    ctx.fillStyle = '#FAF6EB';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(clashX, 232, orbR * 0.55, 0, Math.PI * 2);
    ctx.fillStyle = '#F4B41A';
    ctx.fill();
  } else {
    // Bold VS divider bolt when idle
    ctx.fillStyle = '#F4B41A';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(clashX + 12, 84);
    ctx.lineTo(clashX - 20, 178);
    ctx.lineTo(clashX + 4, 178);
    ctx.lineTo(clashX - 12, 266);
    ctx.lineTo(clashX + 22, 162);
    ctx.lineTo(clashX - 2, 162);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Player Fighter (Left)
  const pPose: AvatarPose =
    vis.winner === 'player' ? 'hype' : vis.running ? 'duel' : 'idle';
  drawPixelAvatar(ctx, 148, 366, 1.48, playerLoadout, {
    pose: pPose,
    frame: vis.timeSec * 20,
    facing: 1,
  });

  // Opponent Fighter (Right)
  const ePose: AvatarPose =
    vis.winner === 'enemy' ? 'hype' : vis.running ? 'duel' : 'idle';
  drawPixelAvatar(ctx, 620, 366, 1.48, opponent.loadout, {
    pose: ePose,
    frame: vis.timeSec * 18 + 5,
    facing: -1,
  });

  // Hit flash overlay
  if (vis.flashAlpha > 0.02) {
    ctx.fillStyle = `rgba(250, 246, 235, ${vis.flashAlpha.toFixed(2)})`;
    ctx.fillRect(0, 0, 768, 416);
  }

  ctx.restore();
}

/* ============================================================
   4. LIVE @ HATYAI VILLAGE HD 2.5D GPS MINI-MAP (768x512)
   ============================================================ */

export interface LiveMapMotionEntry {
  x: number;
  y: number;
  facing: 1 | -1;
  moving: boolean;
}

const ZONE_SLOT_OFFSETS: [number, number][] = [
  [0, 12],
  [-26, 26],
  [26, 26],
  [0, -10],
];

function drawMapSpeechBubble(
  ctx: CanvasRenderingContext2D,
  anchorX: number,
  anchorY: number,
  text: string,
  isPing: boolean,
  alpha: number
) {
  const clean = text.length > 26 ? `${text.slice(0, 25)}…` : text;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.font = '700 12px "IBM Plex Sans Thai", sans-serif';
  const textW = ctx.measureText(clean).width;
  const padX = 11;
  const bw = Math.min(220, Math.max(72, textW + padX * 2));
  const bh = 28;

  // Keep speech bubble strictly inside canvas bounds
  const bx = Math.max(24, Math.min(768 - 24 - bw, anchorX - bw / 2));
  const by = Math.max(22, anchorY - bh - 10);
  const tailX = Math.max(bx + 12, Math.min(bx + bw - 12, anchorX));

  // Hard Neo-Brutalist offset shadow
  roundRectPath(ctx, bx + 3, by + 3, bw, bh, 9);
  ctx.fillStyle = INK;
  ctx.fill();

  // Bubble body
  roundRectPath(ctx, bx, by, bw, bh, 9);
  ctx.fillStyle = isPing ? '#F4B41A' : '#FAF6EB';
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = isPing ? '#D93829' : INK;
  ctx.stroke();

  // Pointer triangle
  ctx.beginPath();
  ctx.moveTo(tailX - 6, by + bh - 1);
  ctx.lineTo(tailX + 6, by + bh - 1);
  ctx.lineTo(tailX, by + bh + 8);
  ctx.closePath();
  ctx.fillStyle = isPing ? '#F4B41A' : '#FAF6EB';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(tailX - 6, by + bh);
  ctx.lineTo(tailX, by + bh + 8);
  ctx.lineTo(tailX + 6, by + bh);
  ctx.strokeStyle = isPing ? '#D93829' : INK;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Speech text
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(clean, bx + bw / 2, by + bh / 2 + 0.5, bw - padX * 2 + 4);
  ctx.restore();
}

export function drawLiveMap(
  canvas: HTMLCanvasElement,
  activeZoneId: string,
  members: SquadMember[],
  motionMap: Map<string, LiveMapMotionEntry>,
  dt: number,
  timeSec: number,
  nowMs: number
) {
  if (canvas.width !== 768 || canvas.height !== 512) {
    canvas.width = 768;
    canvas.height = 512;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = true;

  // 1. Outdoor Parking-Lot Asphalt Surface (14 Nuan Kaeo Uthit Rd, Hat Yai Village)
  const lotGrad = ctx.createLinearGradient(0, 0, 0, 512);
  lotGrad.addColorStop(0, '#2F2C28');
  lotGrad.addColorStop(0.75, '#272420');
  lotGrad.addColorStop(1, '#1E1B18');
  ctx.fillStyle = lotGrad;
  ctx.fillRect(0, 0, 768, 512);

  // Subtle asphalt survey grid
  ctx.strokeStyle = 'rgba(250, 246, 235, 0.045)';
  ctx.lineWidth = 1.5;
  for (let x = 32; x < 768; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 456);
    ctx.stroke();
  }
  for (let y = 32; y < 456; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(768, y);
    ctx.stroke();
  }

  // Bottom Street Edge: 14 Nuan Kaeo Uthit Rd
  ctx.fillStyle = '#181614';
  ctx.fillRect(0, 456, 768, 56);
  ctx.strokeStyle = '#F4B41A';
  ctx.lineWidth = 3;
  ctx.setLineDash([18, 14]);
  ctx.beginPath();
  ctx.moveTo(16, 484);
  ctx.lineTo(752, 484);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = '#FAF6EB';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, 456);
  ctx.lineTo(768, 456);
  ctx.stroke();

  ctx.save();
  roundRectPath(ctx, 214, 469, 340, 28, 9);
  ctx.fillStyle = '#141414';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#F4B41A';
  ctx.stroke();
  ctx.fillStyle = '#FAF6EB';
  ctx.font = '700 10.5px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('14 NUAN KAEO UTHIT RD · HATYAI VILLAGE LOT', 384, 483);
  ctx.restore();

  // ============================================================
  // 2. LEFT PARKING-LOT CONTEXT: BONUS SUKI SIDE -> BEHIND GAGA / INNER ZONE
  // ============================================================

  // Painted parking-bay lines along the outer left lot
  ctx.strokeStyle = 'rgba(250, 246, 235, 0.22)';
  ctx.lineWidth = 2.5;
  for (let py = 250; py <= 410; py += 32) {
    ctx.beginPath();
    ctx.moveTo(116, py);
    ctx.lineTo(176, py);
    ctx.stroke();
  }
  for (let px = 116; px <= 228; px += 28) {
    ctx.beginPath();
    ctx.moveTo(px, 56);
    ctx.lineTo(px, 98);
    ctx.stroke();
  }

  // Inward Pedestrian Flow Corridor connecting BONUS SUKI SIDE -> BEHIND GAGA -> STANDING
  ctx.save();
  ctx.strokeStyle = 'rgba(244, 180, 26, 0.36)';
  ctx.lineWidth = 18;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(174, 434);
  ctx.lineTo(174, 128);
  ctx.lineTo(278, 128);
  ctx.moveTo(174, 316);
  ctx.lineTo(278, 316);
  ctx.stroke();
  // Crisp dashed directional guide arrows
  ctx.strokeStyle = '#FAF6EB';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([7, 7]);
  ctx.beginPath();
  ctx.moveTo(174, 424);
  ctx.lineTo(174, 134);
  ctx.lineTo(270, 134);
  ctx.moveTo(174, 316);
  ctx.lineTo(270, 316);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // ZONE A: BEHIND GAGA / INNER ZONE (Top-Left Parking Pocket)
  const isBehindGaga = activeZoneId === 'behind_gaga';
  ctx.save();
  roundRectPath(ctx, 26, 48, 224, 162, 14);
  ctx.fillStyle = isBehindGaga ? 'rgba(31, 143, 95, 0.34)' : 'rgba(31, 143, 95, 0.18)';
  ctx.fill();
  ctx.lineWidth = isBehindGaga ? 4.5 : 3;
  ctx.strokeStyle = isBehindGaga ? '#F4B41A' : '#1F8F5F';
  ctx.stroke();

  // Stylized 2.5D "GAGA" Shop Footprint Block on front-left edge of the inner pocket
  roundRectPath(ctx, 36, 138, 76, 62, 10);
  ctx.fillStyle = INK;
  ctx.fill();
  roundRectPath(ctx, 32, 132, 76, 62, 10);
  ctx.fillStyle = '#FAF6EB';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = '#141414';
  ctx.font = '400 20px "Anton", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GAGA', 70, 158);
  ctx.font = '700 8.5px "JetBrains Mono", monospace';
  ctx.fillStyle = '#524D45';
  ctx.fillText('LANDMARK', 70, 178);

  // BEHIND GAGA / INNER ZONE Label Pill
  roundRectPath(ctx, 42, 56, 194, 24, 9);
  ctx.fillStyle = isBehindGaga ? '#F4B41A' : '#1F8F5F';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = isBehindGaga ? INK : '#FAF6EB';
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.fillText('BEHIND GAGA / INNER ZONE', 139, 68);
  ctx.restore();

  // ZONE B: BONUS SUKI SIDE (Bottom-Left Entry Parking Lot)
  const isBonusSuki = activeZoneId === 'bonus_suki_side';
  ctx.save();
  roundRectPath(ctx, 26, 228, 224, 214, 14);
  ctx.fillStyle = isBonusSuki ? 'rgba(43, 89, 195, 0.34)' : 'rgba(43, 89, 195, 0.16)';
  ctx.fill();
  ctx.lineWidth = isBonusSuki ? 4.5 : 3;
  ctx.strokeStyle = isBonusSuki ? '#F4B41A' : '#2B59C3';
  ctx.stroke();

  // Stylized 2.5D "BONUS SUKI" Storefront Landmark along far-left edge
  roundRectPath(ctx, 36, 266, 74, 162, 10);
  ctx.fillStyle = INK;
  ctx.fill();
  roundRectPath(ctx, 32, 260, 74, 162, 10);
  ctx.fillStyle = '#2B59C3';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // Inner highlight panel
  roundRectPath(ctx, 39, 268, 60, 146, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fill();
  ctx.fillStyle = '#FAF6EB';
  ctx.font = '400 18px "Anton", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BONUS', 69, 324);
  ctx.fillText('SUKI', 69, 346);
  ctx.font = '700 8.5px "JetBrains Mono", monospace';
  ctx.fillStyle = '#F4B41A';
  ctx.fillText('LOT SIDE', 69, 372);

  // BONUS SUKI SIDE Header Pill
  roundRectPath(ctx, 42, 236, 174, 22, 9);
  ctx.fillStyle = isBonusSuki ? '#F4B41A' : '#2B59C3';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = isBonusSuki ? INK : '#FAF6EB';
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.fillText('BONUS SUKI SIDE', 129, 247);
  ctx.restore();

  // ============================================================
  // 3. MAIN CONCERT COMPOUND (SKETCH LAYOUT: STAGE + STANDING + SPONSER)
  // Framed with bold crimson-red borders and crisp #141414 Neo-Brutalist outlines
  // ============================================================
  ctx.save();
  // Hard Neo-Brutalist compound offset shadow
  roundRectPath(ctx, 276, 44, 474, 404, 18);
  ctx.fillStyle = INK;
  ctx.fill();

  // Crimson-Red Concert Compound Frame
  roundRectPath(ctx, 268, 36, 474, 404, 18);
  ctx.fillStyle = '#D93829';
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Inner dark court surface inside crimson compound frame
  roundRectPath(ctx, 278, 46, 454, 384, 12);
  ctx.fillStyle = '#1E1B18';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // --- ZONE C: STAGE (Bold Top Concert Stage Block) ---
  const isStage = activeZoneId === 'stage';
  ctx.save();
  // Extruded stage shadow
  roundRectPath(ctx, 294, 60, 318, 82, 12);
  ctx.fillStyle = INK;
  ctx.fill();
  // Main STAGE deck
  roundRectPath(ctx, 288, 54, 318, 82, 12);
  const stageGrad = ctx.createLinearGradient(288, 54, 288, 136);
  stageGrad.addColorStop(0, '#2A2522');
  stageGrad.addColorStop(1, '#141414');
  ctx.fillStyle = stageGrad;
  ctx.fill();
  ctx.lineWidth = isStage ? 5 : 3.5;
  ctx.strokeStyle = isStage ? '#F4B41A' : '#D93829';
  ctx.stroke();

  // Stage crimson truss top bar + side PA speaker stacks
  ctx.fillStyle = '#D93829';
  ctx.fillRect(294, 59, 306, 12);
  ctx.fillStyle = '#38332E';
  roundRectPath(ctx, 296, 76, 26, 48, 4);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.stroke();
  roundRectPath(ctx, 572, 76, 26, 48, 4);
  ctx.fill();
  ctx.stroke();

  // Bold "STAGE" lettering
  ctx.fillStyle = '#FAF6EB';
  ctx.font = '400 34px "Anton", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('STAGE', 447, 96);
  ctx.fillStyle = '#F4B41A';
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.fillText("AYLA'S • YENTED · LIVE DECK", 447, 122);
  ctx.restore();

  // --- ZONE D: STANDING (Wide Mustard-Yellow Center-Front Crowd Zone) ---
  const isStanding = activeZoneId === 'standing';
  ctx.save();
  roundRectPath(ctx, 294, 158, 318, 264, 12);
  ctx.fillStyle = INK;
  ctx.fill();

  roundRectPath(ctx, 288, 152, 318, 264, 12);
  const standGrad = ctx.createLinearGradient(288, 152, 288, 416);
  standGrad.addColorStop(0, '#F7BE2C');
  standGrad.addColorStop(0.65, '#F4B41A');
  standGrad.addColorStop(1, '#E0A110');
  ctx.fillStyle = standGrad;
  ctx.fill();
  ctx.lineWidth = isStanding ? 5.5 : 4;
  ctx.strokeStyle = isStanding ? '#FAF6EB' : '#D93829';
  ctx.stroke();

  // Crisp inner ink hairline border
  roundRectPath(ctx, 293, 157, 308, 254, 9);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Animated warm spotlight cones sweeping from STAGE into STANDING pit
  ctx.save();
  roundRectPath(ctx, 294, 158, 306, 252, 8);
  ctx.clip();
  const sway = Math.sin(timeSec * 1.9) * 34;
  ctx.fillStyle = 'rgba(255, 250, 224, 0.22)';
  ctx.beginPath();
  ctx.moveTo(356, 150);
  ctx.lineTo(392, 150);
  ctx.lineTo(445 + sway, 320);
  ctx.lineTo(320 + sway, 320);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(504, 150);
  ctx.lineTo(540, 150);
  ctx.lineTo(570 - sway, 320);
  ctx.lineTo(445 - sway, 320);
  ctx.closePath();
  ctx.fill();

  // Front-of-stage barricade rail lines
  ctx.strokeStyle = 'rgba(20, 20, 20, 0.28)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(306, 174);
  ctx.lineTo(588, 174);
  ctx.stroke();

  // Bold editorial STANDING floor graphic matching sketch
  ctx.fillStyle = 'rgba(20, 20, 20, 0.85)';
  ctx.font = '400 44px "Anton", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('STANDING', 447, 274);
  ctx.fillStyle = 'rgba(20, 20, 20, 0.56)';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.fillText('MAIN CONCERT CROWD ZONE', 447, 304);

  // Mini FOH Sound Control Booth at rear of standing zone
  roundRectPath(ctx, 412, 382, 70, 22, 5);
  ctx.fillStyle = '#141414';
  ctx.fill();
  ctx.fillStyle = '#FAF6EB';
  ctx.font = '700 9px "JetBrains Mono", monospace';
  ctx.fillText('FOH MIX', 447, 393);
  ctx.restore();
  ctx.restore();

  // --- ZONE E: SPONSER (Crimson-Framed Side-Edge Strip matching sketch!) ---
  const isSponser = activeZoneId === 'sponser';
  ctx.save();
  roundRectPath(ctx, 624, 134, 102, 288, 12);
  ctx.fillStyle = INK;
  ctx.fill();

  // Crimson-red outer border frame + warm cream interior booths
  roundRectPath(ctx, 620, 128, 102, 288, 12);
  ctx.fillStyle = '#D93829';
  ctx.fill();
  ctx.lineWidth = isSponser ? 5 : 3.5;
  ctx.strokeStyle = isSponser ? '#F4B41A' : INK;
  ctx.stroke();

  roundRectPath(ctx, 628, 136, 86, 272, 8);
  ctx.fillStyle = '#FAF6EB';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // 4 Subdivided Sponsor Booth Stalls along the right edge
  const sponsorBooths = ['SUPER BEV', 'MERCH', 'FOOD', 'PARTNER'];
  sponsorBooths.forEach((label, idx) => {
    const by = 144 + idx * 56;
    roundRectPath(ctx, 634, by, 74, 48, 6);
    ctx.fillStyle = idx % 2 === 0 ? '#F4B41A' : '#EFE6D2';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = '700 9.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 671, by + 24);
  });

  // Bold "SPONSER" Strip Header Tag at bottom of strip
  roundRectPath(ctx, 626, 378, 90, 26, 8);
  ctx.fillStyle = isSponser ? '#F4B41A' : '#D93829';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = isSponser ? INK : '#FAF6EB';
  ctx.font = '400 17px "Anton", sans-serif';
  ctx.fillText('SPONSER', 671, 392);
  ctx.restore();

  // Subtle Gate Cutout connecting Left Lot -> Concert Compound
  roundRectPath(ctx, 258, 286, 24, 62, 6);
  ctx.fillStyle = '#F4B41A';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.save();
  ctx.translate(270, 317);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = INK;
  ctx.font = '700 9.5px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ENTRY', 0, 0);
  ctx.restore();

  ctx.restore(); // end main concert compound

  // Group squad members by zone so multiple members in the same zone take non-overlapping slots
  const zoneOccupancy = new Map<string, number>();
  const activeIds = new Set<string>();
  const renderList: {
    member: SquadMember;
    x: number;
    y: number;
    facing: 1 | -1;
    moving: boolean;
    zoneShort: string;
  }[] = [];

  for (const member of members) {
    activeIds.add(member.id);
    const zone =
      LIVE_MAP_ZONES.find((z) => z.id === member.zoneId) ?? LIVE_MAP_ZONES[0];
    const slotIdx = zoneOccupancy.get(zone.id) ?? 0;
    zoneOccupancy.set(zone.id, slotIdx + 1);

    const [ox, oy] = ZONE_SLOT_OFFSETS[slotIdx % ZONE_SLOT_OFFSETS.length];
    const targetX = Math.max(58, Math.min(710, zone.x * 4 + ox));
    const targetY = Math.max(92, Math.min(468, zone.y * 4 + oy));

    let motion = motionMap.get(member.id);
    if (!motion) {
      motion = { x: targetX, y: targetY, facing: 1, moving: false };
      motionMap.set(member.id, motion);
    } else {
      const dx = targetX - motion.x;
      const dy = targetY - motion.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 3.5) {
        const speed = 220;
        const step = Math.min(dist, speed * Math.max(0.001, dt));
        motion.x += (dx / dist) * step;
        motion.y += (dy / dist) * step;
        if (Math.abs(dx) > 2) motion.facing = dx >= 0 ? 1 : -1;
        motion.moving = true;
      } else {
        motion.x = targetX;
        motion.y = targetY;
        motion.moving = false;
      }
    }

    renderList.push({
      member,
      x: motion.x,
      y: motion.y,
      facing: motion.facing,
      moving: motion.moving,
      zoneShort: zone.shortName,
    });
  }

  // Prune stale motion entries for members who left
  for (const id of Array.from(motionMap.keys())) {
    if (!activeIds.has(id)) motionMap.delete(id);
  }

  // Sort back-to-front by Y for true 2.5D depth ordering
  renderList.sort((a, b) => a.y - b.y);

  // Layer 1: Ground radar rings & ping shockwaves
  for (const item of renderList) {
    if (item.member.isSelf) {
      const pulseR = 26 + ((timeSec * 44) % 44);
      ctx.strokeStyle = 'rgba(244, 180, 26, 0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(item.x, item.y - 6, pulseR, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (item.member.lastPingAt) {
      const pingAge = (nowMs - item.member.lastPingAt) / 1000;
      if (pingAge >= 0 && pingAge < 2.4) {
        const pingR = 22 + pingAge * 155;
        ctx.strokeStyle = `rgba(217, 56, 41, ${Math.max(0, 1 - pingAge / 2.4).toFixed(2)})`;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(item.x, item.y - 8, pingR, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  // Layer 2: HD 2.5D Squad Characters + Crisp Name/Zone Tags
  for (let i = 0; i < renderList.length; i++) {
    const item = renderList[i];
    const scale = item.member.isSelf ? 0.68 : 0.62;
    const pose: AvatarPose = item.moving
      ? 'walk'
      : item.member.isSelf
        ? 'hype'
        : 'idle';

    drawPixelAvatar(ctx, item.x, item.y, scale, item.member.loadout, {
      pose,
      frame: timeSec * 15 + i * 4.2,
      facing: item.facing,
      showShadow: true,
    });

    // Crisp Name + Zone Tag beneath feet
    const shortName = item.member.name.slice(0, 10);
    const tagLabel = item.member.isSelf
      ? `YOU · ${item.zoneShort}`
      : `${shortName} · ${item.zoneShort}`;

    ctx.save();
    ctx.font = '700 10.5px "JetBrains Mono", monospace';
    const tw = ctx.measureText(tagLabel).width;
    const pillW = Math.min(184, tw + 16);
    const pillH = 20;
    const px = Math.max(24, Math.min(768 - 24 - pillW, item.x - pillW / 2));
    const py = Math.min(486 - pillH, item.y + 4);

    roundRectPath(ctx, px, py, pillW, pillH, 9);
    ctx.fillStyle = item.member.isSelf
      ? '#F4B41A'
      : item.member.role === 'organizer'
        ? '#D93829'
        : item.member.role === 'crew'
          ? '#2B59C3'
          : '#141414';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = INK;
    ctx.stroke();

    ctx.fillStyle = item.member.isSelf ? INK : '#FAF6EB';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tagLabel, px + pillW / 2, py + pillH / 2 + 0.5, pillW - 10);
    ctx.restore();
  }

  // Layer 3: Floating Speech / Ping Bubbles above avatars
  for (const item of renderList) {
    const text = item.member.bubbleText;
    const bubbleAt = item.member.bubbleAt;
    if (!text || !bubbleAt) continue;
    const ageSec = (nowMs - bubbleAt) / 1000;
    if (ageSec < 0 || ageSec > 8.5) continue;

    const fadeAlpha = ageSec > 7.2 ? Math.max(0, (8.5 - ageSec) / 1.3) : 1;
    const isPing = Boolean(
      item.member.lastPingAt && Math.abs(item.member.lastPingAt - bubbleAt) < 1200
    );
    const headTopY = item.y - (item.member.isSelf ? 90 : 82);
    drawMapSpeechBubble(ctx, item.x, headTopY, text, isPing, fadeAlpha);
  }
}

/* ============================================================
   5. MIDNIGHT FINALE — DOWNLOADABLE SURVIVOR PASS PNG (720x1040)
   ============================================================ */

export function renderSurvivorPass(
  canvas: HTMLCanvasElement,
  state: AppState,
  logoImg?: HTMLImageElement | null
) {
  canvas.width = 720;
  canvas.height = 1040;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = true;

  const artist = getArtistById(state.loadout.badge);
  const rank = getRankForPoints(state.hypePoints);

  // Outer Mustard Poster Background
  ctx.fillStyle = '#F4B41A';
  ctx.fillRect(0, 0, 720, 1040);

  // Subtle halftone dots
  ctx.fillStyle = 'rgba(20, 20, 20, 0.08)';
  for (let y = 12; y < 1040; y += 22) {
    for (let x = 12; x < 720; x += 22) {
      ctx.fillRect(x, y, 4, 4);
    }
  }

  // Main Cream Ticket Body with Neo-Brutalist drop shadow
  ctx.fillStyle = INK;
  ctx.fillRect(42, 42, 648, 968);
  ctx.fillStyle = '#FAF6EB';
  ctx.fillRect(32, 32, 648, 968);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.strokeRect(32, 32, 648, 968);

  // Top Crimson Banner Strip
  ctx.fillStyle = '#D93829';
  ctx.fillRect(35, 35, 642, 68);
  ctx.fillStyle = INK;
  ctx.fillRect(35, 103, 642, 6);

  ctx.fillStyle = '#FAF6EB';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('KACK · OFFICIAL HATYAI VILLAGE 13.02.27 SURVIVOR PASS', 356, 78);

  // KACK Black Transparent Logo + Performing Lineup Subhead
  if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
    const targetH = 86;
    const targetW = (logoImg.naturalWidth / logoImg.naturalHeight) * targetH;
    ctx.drawImage(logoImg, 356 - targetW / 2, 118, targetW, targetH);
  } else {
    ctx.fillStyle = INK;
    ctx.font = '400 78px "Anton", Impact, sans-serif';
    ctx.fillText('KACK', 356, 192);
  }

  ctx.font = '700 16px "IBM Plex Sans Thai", sans-serif';
  ctx.fillStyle = '#141414';
  ctx.fillText(`LINEUP: ${EVENT_INFO.headliners} · ${EVENT_INFO.subLineup}`, 356, 232);

  // HD 2.5D Avatar Portrait Frame (Left)
  ctx.fillStyle = INK;
  ctx.fillRect(68, 268, 250, 286);
  ctx.fillStyle = '#F4B41A';
  ctx.fillRect(60, 260, 250, 286);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.strokeRect(60, 260, 250, 286);

  // Artist accent band inside portrait frame
  ctx.fillStyle = artist.color;
  ctx.fillRect(63, 294, 244, 34);
  ctx.fillStyle = INK;
  ctx.fillRect(63, 294, 244, 4);
  ctx.fillRect(63, 328, 244, 4);

  // Direct crisp HD 2.5D character render inside portrait frame
  ctx.save();
  ctx.beginPath();
  ctx.rect(63, 263, 244, 280);
  ctx.clip();
  drawPixelAvatar(ctx, 185, 514, 1.72, state.loadout, {
    pose: 'hype',
    frame: 4,
    facing: 1,
    showShadow: true,
  });
  ctx.restore();

  // Right Identity Metadata Column
  ctx.textAlign = 'left';
  ctx.fillStyle =
    state.role === 'organizer'
      ? '#D93829'
      : state.role === 'crew'
        ? INK
        : '#2B59C3';
  ctx.fillRect(344, 260, 304, 48);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.strokeRect(344, 260, 304, 48);
  ctx.fillStyle = state.role === 'crew' ? '#F4B41A' : '#FAF6EB';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  const roleTag =
    state.role === 'organizer'
      ? ' [ORGANIZER]'
      : state.role === 'crew'
        ? ' [STAFF CREW]'
        : '';
  ctx.fillText(`${state.wristbandCode || 'HY27-5550'}${roleTag}`, 356, 291);

  ctx.fillStyle = '#4B463D';
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText('SURVIVOR HANDLE', 344, 338);
  ctx.fillStyle = INK;
  ctx.font = '400 40px "Anton", Impact, sans-serif';
  ctx.fillText((state.nickname || 'HY27 FAN').toUpperCase().slice(0, 14), 344, 382);

  ctx.fillStyle = '#4B463D';
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText('HYPE RANK ACHIEVED', 344, 420);
  ctx.fillStyle = rank.color;
  ctx.font = '400 32px "Anton", Impact, sans-serif';
  ctx.fillText(rank.name, 344, 458);

  ctx.fillStyle = '#4B463D';
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText('REPPING ARTIST', 344, 496);
  ctx.fillStyle = artist.color;
  ctx.font = '400 34px "Anton", Impact, sans-serif';
  ctx.fillText(artist.name, 344, 536);

  // 4-Box Bento Final Stats Row
  const stats = [
    { label: 'FINAL LVL', value: `LV.${state.level}` },
    { label: 'HYPE PTS', value: `${state.hypePoints}` },
    { label: 'DUEL W-L', value: `${state.duelWins}-${state.duelLosses}` },
    { label: 'COINS', value: `${state.coins}` },
  ];

  stats.forEach((st, idx) => {
    const bx = 60 + idx * 150;
    const by = 582;
    ctx.fillStyle = INK;
    ctx.fillRect(bx + 5, by + 5, 138, 108);
    ctx.fillStyle = idx === 0 ? '#F4B41A' : '#FFFFFF';
    ctx.fillRect(bx, by, 138, 108);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.strokeRect(bx, by, 138, 108);

    ctx.fillStyle = '#4B463D';
    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(st.label, bx + 69, by + 34);

    ctx.fillStyle = INK;
    ctx.font = '400 42px "Anton", Impact, sans-serif';
    ctx.fillText(st.value, bx + 69, by + 86);
  });

  // Official Rotated Survivor Stamp
  ctx.save();
  ctx.translate(545, 760);
  ctx.rotate(-0.14);
  ctx.strokeStyle = '#D93829';
  ctx.lineWidth = 6;
  ctx.strokeRect(-118, -36, 236, 72);
  ctx.fillStyle = '#D93829';
  ctx.font = '400 28px "Anton", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SURVIVED MIDNIGHT', 0, -2);
  ctx.font = '700 14px "JetBrains Mono", monospace';
  ctx.fillText('13 FEB 2027 · 23:59 GMT+7', 0, 22);
  ctx.restore();

  // Venue & Schedule Details
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = '400 32px "Anton", Impact, sans-serif';
  ctx.fillText('HATYAI VILLAGE', 60, 752);
  ctx.font = '700 17px "IBM Plex Sans Thai", sans-serif';
  ctx.fillStyle = '#4B463D';
  ctx.fillText('13 FEBRUARY 2027 · 16:00 – 23:59 GMT+7', 60, 782);
  const unlockedDropsCount =
    state.role === 'organizer' ? OUTFIT_CATALOG.length : state.ownedItems.length;
  ctx.fillText(`OUTFIT ITEMS UNLOCKED: ${unlockedDropsCount} STREET DROPS`, 60, 810);

  // Dashed Perforation Line
  ctx.save();
  ctx.setLineDash([12, 10]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(35, 852);
  ctx.lineTo(677, 852);
  ctx.stroke();
  ctx.restore();

  // Ticket stub cutouts
  ctx.fillStyle = '#F4B41A';
  ctx.beginPath();
  ctx.arc(32, 852, 18, 0, Math.PI * 2);
  ctx.arc(680, 852, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(32, 852, 18, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(680, 852, 18, Math.PI / 2, (Math.PI * 3) / 2);
  ctx.stroke();

  // Bottom Barcode + Ticket URL
  let bx = 64;
  const seedStr = `${state.wristbandCode}-${state.level}-${state.hypePoints}`;
  for (let i = 0; i < 42; i++) {
    const code = seedStr.charCodeAt(i % seedStr.length);
    const barW = (code + i) % 3 === 0 ? 7 : 3;
    ctx.fillStyle = INK;
    ctx.fillRect(bx, 878, barW, 64);
    bx += barW + ((code + i) % 2 === 0 ? 4 : 6);
    if (bx > 390) break;
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = INK;
  ctx.font = '400 28px "Anton", Impact, sans-serif';
  ctx.fillText('www.zipeventapp.com', 648, 916);
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillStyle = '#4B463D';
  ctx.fillText('VERIFIED LOCAL COMPANION PASS', 648, 942);
}
