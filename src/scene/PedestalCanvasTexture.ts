import * as THREE from 'three';
import type { StatKey } from '../engine/types';

export interface PedestalDisplayParams {
  stat: StatKey;
  value: number;
  costPreview: number; // positive number if hovered card costs this stat
  isDanger: boolean; // value <= 25 or post-cost danger
}

const STAT_META: Record<
  StatKey,
  {
    code: string;
    fillHex: string;
    glowHex: string;
    emblem: 'flame' | 'vault' | 'gear';
  }
> = {
  CT: { code: 'CT', fillHex: '#F2B84B', glowHex: '#FFE299', emblem: 'flame' },
  FS: { code: 'FS', fillHex: '#63B3ED', glowHex: '#B8E1FF', emblem: 'vault' },
  RO: { code: 'RO', fillHex: '#E07A47', glowHex: '#FFC19E', emblem: 'gear' },
};

/**
 * Draws the exact A2 unified quantized industrial display panel (512x160):
 * - Left brass emblem plaque (CT / FS / RO)
 * - Split-flap mechanical 2-digit / 3-digit counter (00..100)
 * - Exact 10-segment quantized gauge bar with 25% red warning line
 * - Bright red-hatched COST PREVIEW segments when hovering a card that costs this stat!
 */
export function drawPedestalPanelCanvas(
  canvas: HTMLCanvasElement,
  params: PedestalDisplayParams,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = canvas.width; // 512
  const H = canvas.height; // 160
  const meta = STAT_META[params.stat];
  const val = Math.max(0, Math.min(100, Math.round(params.value)));
  const cost = Math.max(0, Math.round(params.costPreview));
  const afterVal = Math.max(0, val - cost);

  // Brushed dark aged-brass backing
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#5A4326');
  bgGrad.addColorStop(0.5, '#3C2A17');
  bgGrad.addColorStop(1, '#26190D');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Outer brass bezel frame
  ctx.strokeStyle = '#C49A45';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, W - 10, H - 10);

  // 1. Left Emblem Plaque (x: 16..106)
  ctx.fillStyle = '#B88F45';
  ctx.fillRect(16, 20, 88, 120);
  ctx.strokeStyle = '#4A3418';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 22, 84, 116);

  // Plaque rivets
  ctx.fillStyle = '#3B2812';
  for (const [rx, ry] of [
    [25, 29],
    [95, 29],
    [25, 131],
    [95, 131],
  ]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stat code text
  ctx.fillStyle = '#23160B';
  ctx.font = 'bold 44px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(meta.code, 60, 62);

  // Mini emblem icon underneath
  ctx.save();
  ctx.translate(60, 110);
  ctx.fillStyle = '#3B2310';
  if (meta.emblem === 'flame') {
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.bezierCurveTo(12, -4, 12, 12, 0, 16);
    ctx.bezierCurveTo(-12, 12, -12, -4, 0, -16);
    ctx.fill();
  } else if (meta.emblem === 'vault') {
    ctx.beginPath();
    ctx.moveTo(-14, -12);
    ctx.lineTo(14, -12);
    ctx.lineTo(14, 2);
    ctx.quadraticCurveTo(14, 14, 0, 18);
    ctx.quadraticCurveTo(-14, 14, -14, 2);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#B88F45';
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 2. Mechanical Split-Flap Digit Window (x: 118..244)
  ctx.fillStyle = '#141210';
  ctx.fillRect(118, 22, 126, 116);
  ctx.strokeStyle = '#A67F38';
  ctx.lineWidth = 3;
  ctx.strokeRect(118, 22, 126, 116);

  const digits = val >= 100 ? '100' : String(val).padStart(2, '0');
  const flapCount = digits.length;
  const flapW = flapCount === 3 ? 36 : 54;
  const startX = 118 + (126 - flapCount * flapW - (flapCount - 1) * 5) / 2;

  for (let i = 0; i < flapCount; i++) {
    const fx = startX + i * (flapW + 5);
    ctx.fillStyle = '#2B2825';
    ctx.fillRect(fx, 32, flapW, 96);
    ctx.fillStyle = '#1E1C1A';
    ctx.fillRect(fx, 80, flapW, 48);

    ctx.fillStyle = val <= 25 || (cost > 0 && afterVal <= 25) ? '#FF6B5B' : '#F8F1E1';
    ctx.font = flapCount === 3 ? 'bold 52px "Courier New", monospace' : 'bold 74px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(digits[i], fx + flapW / 2, 82);

    // Mechanical split-flap horizontal seam
    ctx.fillStyle = '#0A0908';
    ctx.fillRect(fx, 79, flapW, 3);
  }

  // 3. Exact 10-Segment Quantized Gauge Bar (x: 258..494)
  const barX = 258;
  const barY = 28;
  const barW = 236;
  const barH = 82;

  ctx.fillStyle = '#181410';
  ctx.fillRect(barX, barY, barW, barH);
  ctx.strokeStyle = '#B88F45';
  ctx.lineWidth = 3;
  ctx.strokeRect(barX, barY, barW, barH);

  const segCount = 10;
  const gap = 4;
  const innerPad = 6;
  const segW = (barW - innerPad * 2 - gap * (segCount - 1)) / segCount;
  const segH = barH - innerPad * 2;

  const filledSegs = Math.ceil(val / 10);
  const afterSegs = Math.ceil(afterVal / 10);

  for (let i = 0; i < segCount; i++) {
    const sx = barX + innerPad + i * (segW + gap);
    const sy = barY + innerPad;
    const isLit = i < filledSegs;
    const isCostPreview = cost > 0 && isLit && i >= afterSegs;

    if (isCostPreview) {
      // Bright crimson-hatched COST PREVIEW segment!
      ctx.fillStyle = '#C92A20';
      ctx.fillRect(sx, sy, segW, segH);

      ctx.save();
      ctx.beginPath();
      ctx.rect(sx, sy, segW, segH);
      ctx.clip();
      ctx.strokeStyle = '#FFD2C8';
      ctx.lineWidth = 3;
      for (let d = -segH; d < segW + segH; d += 10) {
        ctx.beginPath();
        ctx.moveTo(sx + d, sy + segH);
        ctx.lineTo(sx + d + 16, sy);
        ctx.stroke();
      }
      ctx.restore();
    } else if (isLit) {
      const segGrad = ctx.createLinearGradient(sx, sy, sx, sy + segH);
      if (val <= 25) {
        segGrad.addColorStop(0, '#FF7A6B');
        segGrad.addColorStop(1, '#C92A20');
      } else {
        segGrad.addColorStop(0, meta.glowHex);
        segGrad.addColorStop(1, meta.fillHex);
      }
      ctx.fillStyle = segGrad;
      ctx.fillRect(sx, sy, segW, segH);
    } else {
      ctx.fillStyle = '#2B2520';
      ctx.fillRect(sx, sy, segW, segH);
    }

    ctx.strokeStyle = '#0D0B09';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(sx, sy, segW, segH);
  }

  // Exact "25" Crimson Danger Threshold Marker Line (at 25% of bar width)
  const warnX = barX + innerPad + (barW - innerPad * 2) * 0.25;
  ctx.strokeStyle = '#FF3B2F';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(warnX, barY - 3);
  ctx.lineTo(warnX, barY + barH + 3);
  ctx.stroke();

  // Scale numbers + Cost preview badge beneath bar
  ctx.fillStyle = '#DFC48D';
  ctx.font = 'bold 20px "Courier New", monospace';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText('0', barX, 118);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FF6B5B';
  ctx.fillText('25', warnX, 118);
  ctx.fillStyle = '#DFC48D';
  ctx.fillText('50', barX + barW * 0.5, 118);
  ctx.textAlign = 'right';
  ctx.fillText('100', barX + barW, 118);

  if (cost > 0) {
    // Crisp high-contrast red cost delta badge in bottom-right of bar area
    ctx.fillStyle = '#B8241C';
    ctx.fillRect(barX + barW - 96, 114, 96, 30);
    ctx.strokeStyle = '#FFD27D';
    ctx.lineWidth = 2;
    ctx.strokeRect(barX + barW - 96, 114, 96, 30);
    ctx.fillStyle = '#FFF7E6';
    ctx.font = 'bold 22px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`-${cost}`, barX + barW - 48, 129);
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
