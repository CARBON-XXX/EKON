import * as THREE from 'three';
import type { CountryId } from '../engine/types';
import { plates } from './CountryMapData';

const WIDTH = 1480;
const HEIGHT = 1080;
const INK = '#59452e';

function paper(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.scale(WIDTH, HEIGHT);
  const tint = ctx.createRadialGradient(.51, .44, .12, .5, .48, .72);
  tint.addColorStop(0, '#f6efdd');
  tint.addColorStop(.64, '#f0e8d1');
  tint.addColorStop(.88, '#e8d8b4');
  tint.addColorStop(1, '#d3b681');
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, 1, 1);
  ctx.restore();

  // A small deterministic grain tile avoids reading back the full map canvas.
  const tile = document.createElement('canvas');
  tile.width = tile.height = 192;
  const grain = tile.getContext('2d')!;
  const pixels = grain.createImageData(tile.width, tile.height);
  let seed = 571;
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const shade = seed & 0x80000000 ? 255 : 57;
    pixels.data[i] = shade;
    pixels.data[i + 1] = shade - 11;
    pixels.data[i + 2] = shade - 23;
    pixels.data[i + 3] = (seed >>> 24) & 13;
  }
  grain.putImageData(pixels, 0, 0);
  const pattern = ctx.createPattern(tile, 'repeat');
  if (pattern) {
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }
}

function compass(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.translate(WIDTH - 121, HEIGHT - 112);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  ctx.globalAlpha = .82;
  const circle = (radius: number) => {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();
  };
  ctx.fillStyle = '#eee3c7';
  circle(60);
  ctx.fill();
  circle(55);
  circle(44);
  ctx.beginPath();
  for (let i = 0; i < 96; i++) {
    ctx.moveTo(0, -55);
    ctx.lineTo(0, i % 4 === 0 ? -45 : -51);
    ctx.rotate(Math.PI / 48);
  }
  ctx.lineWidth = .85;
  ctx.stroke();
  for (let i = 0; i < 16; i++) {
    const cardinal = i % 4 === 0;
    const radius = cardinal ? 73 : i % 2 === 0 ? 52 : 39;
    const halfWidth = cardinal ? 10 : 5;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(halfWidth * side, -10);
      ctx.lineTo(0, -radius);
      ctx.closePath();
      ctx.fillStyle = side > 0 ? '#735532' : '#f6eed9';
      ctx.fill();
      ctx.stroke();
    }
    ctx.rotate(Math.PI / 8);
  }
  ctx.fillStyle = '#efe3c4';
  circle(12);
  ctx.fill();
  circle(8);
  ctx.fillStyle = INK;
  ctx.font = 'bold 19px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', 0, -84);
  ctx.restore();
}

/** One offline atlas sheet per game. The desk mesh owns orientation and disposal. */
export function createCountryMap(country: CountryId): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d')!;
  const plate = plates[country];
  paper(ctx);

  const territory = new Path2D(plate.land);
  const neighbors = new Path2D(plate.neighbors);
  const lakes = new Path2D(plate.lakes);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const trace = (path: Path2D, color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke(path);
  };

  ctx.fillStyle = '#a8844110';
  ctx.fill(neighbors, 'evenodd');
  ctx.fillStyle = '#bc90472c';
  ctx.fill(territory, 'evenodd');
  trace(new Path2D(plate.grid), '#7257374d', 1.1);
  trace(new Path2D(plate.rivers), '#524f406d', 1.2);
  ctx.fillStyle = '#efe9d7';
  ctx.fill(lakes, 'evenodd');
  trace(lakes, '#5a4a3987', 1.2);
  ctx.save();
  ctx.clip(territory, 'evenodd');
  trace(new Path2D(plate.provinces), '#694d3273', 1.1);
  ctx.restore();
  trace(neighbors, '#533b2370', 1.8);
  trace(territory, '#9f76441e', 11);
  trace(territory, '#68482844', 5);
  trace(territory, '#4a3724de', 2.5);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = '#f2e8d0ca';
  ctx.lineWidth = 4;
  for (const [i, [name, x, y]] of plate.nations.entries()) {
    ctx.font = i === 0 ? 'bold 27px Georgia, serif' : '19px Georgia, serif';
    ctx.fillStyle = i === 0 ? '#563a20e6' : '#634b32a0';
    const title = [...name].join(' ');
    ctx.strokeText(title, x, y);
    ctx.fillText(title, x, y);
  }
  for (const [i, [name, x, y, side]] of plate.cities.entries()) {
    const capital = i === 0;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(x, y, capital ? 5 : 3.4, 0, 2 * Math.PI);
    ctx.fill();
    if (capital) {
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, 2 * Math.PI);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.font = capital ? 'bold 24px Georgia, serif' : 'italic 20px Georgia, serif';
    ctx.textAlign = side > 0 ? 'left' : 'right';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#f4ead1dc';
    const offset = x + side * (capital ? 14 : 9);
    ctx.strokeText(name, offset, y);
    ctx.fillText(name, offset, y);
  }
  compass(ctx);

  const texture = new THREE.CanvasTexture(canvas);
  texture.name = `desk-map-${country}`;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

