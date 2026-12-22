import * as THREE from 'three';
import { vitalColor, VITAL_THRESHOLDS } from '../data/vitalColor';
import type { StatKey } from '../engine/types';

export interface PedestalDisplayParams {
  stat: StatKey;
  /** Continuous animated float value [0..100] driving both analog needle & cylindrical drum wheels */
  value: number;
  costPreview: number; // positive number if hovered card costs this stat
  isDanger: boolean;
  incomingDamage?: number;
  /** Instantaneous roll velocity (digits/sec) for subtle vertical drum motion sheen */
  rollVelocity?: number;
  /** Directional bezel highlight [-1..+1] (+ antique gold on gain, - archival crimson on loss) */
  rollTone?: number;
}

/**
 * Canonical magnitude-adaptive mechanical wheel roll duration at 1x speed (ms).
 * Unhurried, tactile mechanical pacing so each brass ratchet tooth visibly & audibly engages
 * across the slow -> fast -> slow flywheel curve!
 */
export function computeDialRollDurationMs(absDelta: number): number {
  const mag = Math.max(1, Math.round(Math.abs(absDelta)));
  if (mag <= 3) return Math.round(980 + mag * 125);       // 1->1105ms, 2->1230ms, 3->1355ms
  if (mag <= 10) return Math.round(1260 + mag * 88);      // 4->1612ms, 6->1788ms, 8->1964ms, 10->2140ms
  return Math.min(2950, Math.round(1760 + mag * 55));     // 12->2420ms, 16->2640ms, 22+->2950ms
}

/**
 * Snappy, silent drum glide duration during player card play / undo (240–320ms at 1x).
 */
export function computeSilentDialRollDurationMs(absDelta: number): number {
  const mag = Math.max(1, Math.round(Math.abs(absDelta)));
  return Math.min(320, Math.max(240, Math.round(240 + Math.min(mag, 20) * 4)));
}

function drawMechanicalDrumColumn(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  wheelPos: number,
  enamelHex: string,
  inkHex: string,
  fontPx: number,
  motionBlurIntensity: number,
): void {
  const safePos = Math.max(0, wheelPos);
  const baseInt = Math.floor(safePos);
  const frac = safePos - baseInt;
  const centerY = y + h * 0.5;
  const digitPitch = h * 0.78;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // Base enameled cylinder surface
  ctx.fillStyle = enamelHex;
  ctx.fillRect(x, y, w, h);

  // Crisp engraved brass ratchet gear teeth along both inner rims of the drum
  const tickStep = digitPitch * 0.25;
  const tickOffset = (frac * digitPitch) % tickStep;
  for (let ty = y - tickStep; ty <= y + h + tickStep; ty += tickStep) {
    const yy = ty - tickOffset;
    ctx.fillStyle = 'rgba(26, 20, 12, 0.56)';
    ctx.fillRect(x + 1, yy, 6, 3);
    ctx.fillRect(x + w - 7, yy, 6, 3);
    ctx.fillStyle = 'rgba(240, 212, 148, 0.42)';
    ctx.fillRect(x + 1, yy - 1, 6, 1.2);
    ctx.fillRect(x + w - 7, yy - 1, 6, 1.2);
  }

  // Render adjacent drum digits (-1, 0, +1, +2) with cylindrical cosine foreshortening
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${fontPx}px Georgia, "Times New Roman", serif`;

  for (let offset = -1; offset <= 2; offset++) {
    const digit = (((baseInt + offset) % 10) + 10) % 10;
    const dy = (offset - frac) * digitPitch;
    const drawY = centerY + dy;
    const norm = dy / (h * 0.58);
    if (Math.abs(norm) > 1.25) continue;

    const clampedNorm = Math.max(-1, Math.min(1, norm));
    const scaleY = Math.max(0.24, Math.cos(clampedNorm * 1.18));
    const alpha = Math.max(0.12, Math.min(1, 1 - clampedNorm * clampedNorm * 0.72));

    ctx.save();
    ctx.translate(x + w * 0.5, drawY);
    ctx.scale(1, scaleY);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = inkHex;
    ctx.fillText(String(digit), 0, 2);
    ctx.restore();
  }

  // Subtle vertical motion-sheen pass while drum spins rapidly
  if (motionBlurIntensity > 0.04) {
    ctx.fillStyle = `rgba(255, 246, 224, ${(motionBlurIntensity * 0.16).toFixed(3)})`;
    ctx.fillRect(x, y, w, h);
  }

  // 3D cylindrical vertical lighting: deep top/bottom aperture shadow + bright curved equator specular
  const cylGrad = ctx.createLinearGradient(0, y, 0, y + h);
  cylGrad.addColorStop(0.0, 'rgba(14, 10, 5, 0.72)');
  cylGrad.addColorStop(0.17, 'rgba(18, 13, 7, 0.24)');
  cylGrad.addColorStop(0.38, 'rgba(255, 250, 232, 0.14)');
  cylGrad.addColorStop(0.5, 'rgba(255, 252, 238, 0.22)');
  cylGrad.addColorStop(0.64, 'rgba(255, 248, 226, 0.05)');
  cylGrad.addColorStop(0.84, 'rgba(18, 13, 7, 0.28)');
  cylGrad.addColorStop(1.0, 'rgba(12, 8, 4, 0.76)');
  ctx.fillStyle = cylGrad;
  ctx.fillRect(x, y, w, h);

  // Fixed sculpted brass ratchet pawl pointers (`▶` / `◀`) at cylinder equator — teeth visibly bite past them!
  ctx.fillStyle = '#D2AE68';
  ctx.strokeStyle = '#2B1F10';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x, centerY - 5);
  ctx.lineTo(x + 6, centerY);
  ctx.lineTo(x, centerY + 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x + w, centerY - 5);
  ctx.lineTo(x + w - 6, centerY);
  ctx.lineTo(x + w, centerY + 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

// One baked mechanical instrument dial per plinth, 512 × 160.
// Redraws smoothly during wheel spins and idles at 0 CPU when stationary.
export function drawPedestalPanelCanvas(
  canvas: HTMLCanvasElement,
  params: PedestalDisplayParams,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const rawVal = Math.max(0, Math.min(100, params.value));
  const roundedVal = Math.round(rawVal);
  const cost = Math.max(0, Math.round(params.costPreview));
  const preview = cost || Math.max(0, Math.round(params.incomingDamage ?? 0));
  const ink = '#231F16';
  const enamel = vitalColor(roundedVal);
  const rollTone = Math.max(-1, Math.min(1, params.rollTone ?? 0));
  const motionBlur = Math.max(0, Math.min(1, (Math.abs(params.rollVelocity ?? 0) - 6) / 22));

  const nickel = ctx.createLinearGradient(0, 0, 0, 160);
  nickel.addColorStop(0, '#FFFDF1');
  nickel.addColorStop(0.21, '#A79E89');
  nickel.addColorStop(0.6, '#F3EFE0');
  nickel.addColorStop(1, '#81715E');
  ctx.fillStyle = nickel;
  ctx.fillRect(0, 0, 512, 160);
  ctx.fillStyle = ink;
  ctx.fillRect(7, 7, 498, 146);
  ctx.fillStyle = '#F5EBCF';
  ctx.fillRect(11, 11, 490, 138);

  // Brass identification plate with slotted fasteners.
  const brass = ctx.createLinearGradient(12, 12, 108, 148);
  brass.addColorStop(0, '#AE7E3A');
  brass.addColorStop(0.5, '#F2CE82');
  brass.addColorStop(1, '#B58740');
  ctx.fillStyle = brass;
  ctx.fillRect(11, 11, 107, 138);
  ctx.strokeStyle = '#71542C';
  ctx.lineWidth = 2;
  ctx.strokeRect(15, 15, 99, 130);
  for (const x of [26, 103]) {
    for (const y of [26, 134]) {
      ctx.fillStyle = nickel;
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.fillRect(x - 4, y - 1, 8, 2);
    }
  }
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 58px Georgia, serif';
  ctx.fillText(params.stat, 64, 84, 94);

  // Scale, fine ticks and continuously sweeping black steel needle.
  ctx.save();
  ctx.translate(243, 130);
  const angle = (p: number) => -Math.PI / 2 + (p / 100 - 0.5) * 2.62;
  let start = 0;
  for (const end of [...Object.values(VITAL_THRESHOLDS), 100]) {
    ctx.beginPath();
    ctx.arc(0, 0, 103, angle(start), angle(end));
    ctx.lineWidth = 15;
    ctx.strokeStyle = vitalColor(end);
    ctx.stroke();
    start = end;
  }
  ctx.strokeStyle = ink;
  ctx.font = 'bold 19px Georgia, serif';
  for (let p = 0; p <= 100; p += 5) {
    const a = angle(p);
    const x = Math.cos(a);
    const y = Math.sin(a);
    const major = p % 10 === 0;
    const radius = major ? 86 : 94;
    ctx.lineWidth = major ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(radius * x, radius * y);
    ctx.lineTo(102 * x, 102 * y);
    ctx.stroke();
    if (p % 50 === 0) ctx.fillText(String(p), 69 * x, 71 * y);
  }
  const needle = (reading: number, width: number, paint: string) => {
    ctx.save();
    ctx.rotate(angle(reading));
    ctx.fillStyle = paint;
    ctx.beginPath();
    ctx.moveTo(-10, -width);
    ctx.lineTo(105, -1);
    ctx.lineTo(105, 1);
    ctx.lineTo(-10, width);
    ctx.fill();
    ctx.restore();
  };
  if (preview) needle(Math.max(0, rawVal - preview), 3.8, '#9F4225');
  needle(rawVal, 6, ink);
  ctx.fillStyle = '#B68D49';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, 2 * Math.PI);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Right Recessed Mechanical Rolling-Drum Counter Window (轮盘式数字滚轮)
  ctx.fillStyle = '#584528';
  ctx.fillRect(365, 11, 5, 138);

  const winX = 370;
  const winW = 131;
  const winY = 11;
  const winH = preview ? 93 : 138;

  // Dark walnut-bronze recessed housing cavity
  ctx.fillStyle = '#1E170E';
  ctx.fillRect(winX, winY, winW, winH);

  // Mechanical drum positions with genuine Geneva-drive carry linkage
  const tensFloor = Math.floor(rawVal / 10);
  const decadeRem = rawVal - tensFloor * 10;
  const tensCarry = decadeRem > 9 ? decadeRem - 9 : 0;
  const tensPos = tensFloor + tensCarry;
  const onesPos = rawVal;
  const showThreeDrums = rawVal >= 99.05;

  const padX = 5;
  const padY = 6;
  const innerX = winX + padX;
  const innerY = winY + padY;
  const innerW = winW - padX * 2;
  const innerH = winH - padY * 2;
  const dividerW = 4;

  if (showThreeDrums) {
    const hundredsPos = Math.max(0, rawVal - 99);
    const colW = (innerW - dividerW * 2) / 3;
    const fontPx = preview ? 52 : 60;
    drawMechanicalDrumColumn(ctx, innerX, innerY, colW, innerH, hundredsPos, enamel, ink, fontPx, motionBlur * 0.5);
    drawMechanicalDrumColumn(
      ctx,
      innerX + colW + dividerW,
      innerY,
      colW,
      innerH,
      tensPos,
      enamel,
      ink,
      fontPx,
      motionBlur * 0.7,
    );
    drawMechanicalDrumColumn(
      ctx,
      innerX + (colW + dividerW) * 2,
      innerY,
      colW,
      innerH,
      onesPos,
      enamel,
      ink,
      fontPx,
      motionBlur,
    );
    // Brass dividers
    ctx.fillStyle = '#7A5E34';
    ctx.fillRect(innerX + colW, innerY, dividerW, innerH);
    ctx.fillRect(innerX + colW * 2 + dividerW, innerY, dividerW, innerH);
  } else {
    const colW = (innerW - dividerW) / 2;
    const fontPx = preview ? 68 : 80;
    // Tens drum (dimmed subtly if 0 and value < 10? Keep crisp '0' like real vault counter!)
    drawMechanicalDrumColumn(ctx, innerX, innerY, colW, innerH, tensPos, enamel, ink, fontPx, motionBlur * 0.55);
    drawMechanicalDrumColumn(
      ctx,
      innerX + colW + dividerW,
      innerY,
      colW,
      innerH,
      onesPos,
      enamel,
      ink,
      fontPx,
      motionBlur,
    );
    // Central patinated-brass vertical divider between tens & ones drums
    const divGrad = ctx.createLinearGradient(innerX + colW, 0, innerX + colW + dividerW, 0);
    divGrad.addColorStop(0, '#3D2E18');
    divGrad.addColorStop(0.5, '#C4A05C');
    divGrad.addColorStop(1, '#3D2E18');
    ctx.fillStyle = divGrad;
    ctx.fillRect(innerX + colW, innerY, dividerW, innerH);
  }

  // Beveled brass aperture bezel frame + directional gain/loss rim gleam while spinning
  ctx.strokeStyle = '#9C7C46';
  ctx.lineWidth = 3;
  ctx.strokeRect(innerX - 1.5, innerY - 1.5, innerW + 3, innerH + 3);

  if (Math.abs(rollTone) > 0.02) {
    ctx.save();
    ctx.strokeStyle =
      rollTone > 0
        ? `rgba(242, 206, 118, ${(Math.abs(rollTone) * 0.92).toFixed(3)})`
        : `rgba(218, 66, 52, ${(Math.abs(rollTone) * 0.92).toFixed(3)})`;
    ctx.lineWidth = 4;
    ctx.strokeRect(innerX - 1, innerY - 1, innerW + 2, innerH + 2);
    ctx.restore();
  }

  // Bottom cost / incoming-damage forecast plaque (when active)
  if (preview) {
    ctx.fillStyle = params.isDanger ? '#85351C' : '#483421';
    ctx.fillRect(370, 104, 131, 45);
    ctx.fillStyle = '#FFF4D7';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 34px Georgia, serif';
    ctx.fillText((cost ? '−' : '↓') + preview, 435, 127);
  }
}

export function createPedestalPanelTexture(params: PedestalDisplayParams): {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  drawPedestalPanelCanvas(canvas, params);
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return { canvas, texture };
}
