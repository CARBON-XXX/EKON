import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { CardId, EnemyWavePreviewItem, LanguageMode } from '../engine/types';
import { Card3D } from './Card3D';

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};
/** Overhead steel rail positioned above the Banker's hat crown so nothing cuts across his face or hat. */
const RAIL_Y = 4.82;
const RAIL_Z = -1.98;
/** Top edge of the hanging cards' clip mount, suspended from RAIL_Y by thin steel wires on both flanks. */
const CARD_TOP_Y = 3.24;
const WIRE_LEN = RAIL_Y - CARD_TOP_Y;
const SCALE = 0.88;
const STEP = 1.18;
/** Middle to middle of the two cards flanking the opponent's head/face, keeping his silhouette unobstructed. */
const FACE_GAP = 2.52;
/** Reinforcement ticket sits cleanly between the Crisis clock roof and the Banker's chin. */
const TAG_Y = 1.56;
const TAG_W = 0.92;
const TAG_H = 0.1725;
const FONT = '"Avenir Next Condensed", "DIN Condensed", "Arial Narrow", "Roboto Condensed", "Helvetica Neue", Arial, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';

function ticket(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#b9a77f';
    ctx.fillRect(0, 0, 512, 96);
    ctx.strokeStyle = 'rgba(70, 36, 24, 0.75)';
    ctx.lineWidth = 5;
    ctx.strokeRect(9, 9, 494, 78);
    ctx.fillStyle = '#51180f';
    let px = 48;
    ctx.font = `800 ${px}px ${FONT}`;
    while (px > 24 && ctx.measureText(text).width > 456) {
      px -= 1;
      ctx.font = `800 ${px}px ${FONT}`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 51);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** The cards the opponent will play next, clipped to a wire above the clock. They come down when the player leans in. */
export const NextWaveCards3D: React.FC<{
  cards: EnemyWavePreviewItem[];
  lang: LanguageMode;
  reducedMotion?: boolean;
  onInspect?: (cardId: CardId | null) => void;
}> = ({ cards, lang, reducedMotion = false, onInspect }) => {
  const drop = useRef<THREE.Group>(null);
  const sway = useRef<THREE.Group[]>([]);
  const age = useRef(0);
  const label = cards.length
    ? lang === 'en'
      ? `NEXT  ·  TURN ${cards[0].nextSubturn}`
      : `第 ${cards[0].nextSubturn} 回合增援`
    : '';
  const tag = useMemo(() => (label ? ticket(label) : null), [label]);
  useEffect(() => () => tag?.dispose(), [tag]);
  const iron = useMemo(() => new THREE.MeshStandardMaterial({ color: '#3a3734', roughness: 0.5, metalness: 0.75 }), []);
  useEffect(() => () => iron.dispose(), [iron]);

  useFrame(({ clock }, rawDelta) => {
    age.current += Math.min(rawDelta, 0.05);
    const t = reducedMotion ? 9 : age.current;
    if (drop.current) drop.current.position.y = 1.9 * Math.exp(-t * 6.2) * Math.cos(t * 9);
    sway.current.forEach((g, i) => {
      if (g) g.rotation.z = reducedMotion ? 0 : 0.012 * Math.sin(clock.elapsedTime * 1.1 + i * 1.7) + 0.09 * Math.exp(-t * 2.4) * Math.sin(t * 7 + i);
    });
  });

  if (!cards.length) return null;
  // One more on the right when they are uneven
  const left = Math.floor(cards.length / 2);
  const across = (i: number) => (i < left ? -FACE_GAP / 2 - (left - 1 - i) * STEP : FACE_GAP / 2 + (i - left) * STEP);
  return (
    <group ref={drop} position={[0, 0, 0]}>
      <mesh position={[-0.1, RAIL_Y, RAIL_Z]} rotation={[0, 0, Math.PI / 2]} material={iron} raycast={NOOP_RAYCAST}>
        <cylinderGeometry args={[0.014, 0.014, 9, 8]} />
      </mesh>
      {cards.map((card, i) => (
        <group
          key={`${card.cardId}-${i}`}
          ref={(g) => {
            if (g) sway.current[i] = g;
          }}
          position={[-0.1 + across(i), RAIL_Y, RAIL_Z]}
        >
          <mesh position={[0, -WIRE_LEN / 2, 0]} material={iron} raycast={NOOP_RAYCAST}>
            <cylinderGeometry args={[0.007, 0.007, WIRE_LEN, 6]} />
          </mesh>
          <mesh position={[0, -WIRE_LEN - 0.04, 0.012]} material={iron} raycast={NOOP_RAYCAST}>
            <boxGeometry args={[0.2, 0.13, 0.05]} />
          </mesh>
          <Card3D
            cardId={card.cardId}
            lang={lang}
            hp={card.hp}
            position={[0, -WIRE_LEN - 0.08 - 0.92 * SCALE, 0]}
            scale={SCALE}
            isHandCard
            disableRaycast={!onInspect}
            onPointerOver={(e) => { e.stopPropagation(); onInspect?.(card.cardId); }}
            onPointerOut={() => onInspect?.(null)}
          />
        </group>
      ))}
      {tag && (
        <mesh position={[-0.1, TAG_Y, RAIL_Z + 0.02]} rotation={[0, 0, 0.015]} raycast={NOOP_RAYCAST}>
          <planeGeometry args={[TAG_W, TAG_H]} />
          <meshStandardMaterial map={tag} roughness={0.9} side={THREE.DoubleSide} emissive="#ffffff" emissiveMap={tag} emissiveIntensity={0.25} />
        </mesh>
      )}
    </group>
  );
};
