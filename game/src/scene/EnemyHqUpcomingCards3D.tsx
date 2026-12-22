import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { PracticeView } from '../data/practiceDesk';
import type {
  CardId,
  EnemyNextActionPreview,
  EnemyWavePreviewItem,
  LanguageMode,
  SubturnNumber,
} from '../engine/types';
import { CARD_CATALOG, getEnemyRoleShortLabel } from '../engine/cards';
import { ANCHOR_POSITIONS } from './spatialAnchors';
import { Card3D } from './Card3D';
import { getOrCreateFinalReckoningTexture } from './CardTextureCache';

export interface EnemyHqUpcomingCards3DProps {
  nextWave: EnemyWavePreviewItem[];
  enemyNextAction?: EnemyNextActionPreview;
  subturn: SubturnNumber;
  shattered: boolean;
  lang: LanguageMode;
  practice?: PracticeView;
  reducedMotion?: boolean;
  onInspectBoardCard?: (cardId: CardId | null, instanceId?: string | null) => void;
}

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};
const FONT_SONGTI =
  '"Songti SC", "STSong", "Noto Serif SC", "Source Han Serif SC", "Kaiti SC", Georgia, serif';
const FONT_KAITI = '"Kaiti SC", "STKaiti", "KaiTi", "Songti SC", Georgia, serif';
const FONT_TIMES = '"Times New Roman", Georgia, serif';

/**
 * Generates a high-DPI museum-archival brass-bordered header plaque texture
 * displayed directly above the upcoming enemy cards in Enemy HQ close-up view.
 */
function createHeaderPlaqueTexture(
  title: string,
  subtitle: string,
  tone: 'wave' | 'final' | 'shattered',
): THREE.CanvasTexture {
  const W = 860;
  const H = 132;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Deep matte vault-obsidian / oxblood-espresso archival plate
    const bg = ctx.createLinearGradient(0, 0, W, H);
    if (tone === 'shattered') {
      bg.addColorStop(0, '#0F221B');
      bg.addColorStop(0.5, '#173026');
      bg.addColorStop(1, '#0C1B15');
    } else if (tone === 'final') {
      bg.addColorStop(0, '#2B1010');
      bg.addColorStop(0.5, '#3A1414');
      bg.addColorStop(1, '#210B0B');
    } else {
      bg.addColorStop(0, '#191410');
      bg.addColorStop(0.5, '#251D16');
      bg.addColorStop(1, '#14100C');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle horizontal grain sheen
    const topSheen = ctx.createLinearGradient(0, 0, 0, H * 0.5);
    topSheen.addColorStop(0, 'rgba(232, 206, 158, 0.10)');
    topSheen.addColorStop(1, 'rgba(232, 206, 158, 0)');
    ctx.fillStyle = topSheen;
    ctx.fillRect(6, 6, W - 12, H * 0.45);

    // Outer patinated antique-brass double frame
    const outerStroke =
      tone === 'shattered' ? '#9EC7A8' : tone === 'final' ? '#C47B68' : '#B5945E';
    ctx.strokeStyle = outerStroke;
    ctx.lineWidth = 4.5;
    ctx.strokeRect(4, 4, W - 8, H - 8);

    ctx.strokeStyle = 'rgba(218, 194, 148, 0.44)';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(13, 13, W - 26, H - 26);

    // Architectural corner rivets / filigree ticks
    const tick = 10;
    ctx.fillStyle = outerStroke;
    for (const [cx, cy] of [
      [22, 22],
      [W - 22, 22],
      [22, H - 22],
      [W - 22, H - 22],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Center decorative side hairlines flanking title
    ctx.strokeStyle = 'rgba(196, 166, 114, 0.36)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(36, 48);
    ctx.lineTo(36 + tick * 3.5, 48);
    ctx.moveTo(W - 36 - tick * 3.5, 48);
    ctx.lineTo(W - 36, 48);
    ctx.stroke();

    // Primary archival headline
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 6;
    ctx.fillStyle =
      tone === 'shattered' ? '#E9F5E8' : tone === 'final' ? '#F7DFD6' : '#F3EBD8';
    const isAsciiOnly = /^[\x20-\x7E·•—–]+$/.test(title);
    ctx.font = isAsciiOnly
      ? `bold 32px ${FONT_TIMES}`
      : `bold 36px ${FONT_SONGTI}`;
    ctx.fillText(title, W * 0.5, 49, W - 120);

    // Fine hairline rule separating title and subtitle
    ctx.shadowBlur = 0;
    ctx.strokeStyle =
      tone === 'final'
        ? 'rgba(198, 108, 92, 0.42)'
        : tone === 'shattered'
          ? 'rgba(146, 200, 160, 0.38)'
          : 'rgba(194, 164, 112, 0.34)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(140, 77);
    ctx.lineTo(W - 140, 77);
    ctx.stroke();

    // Secondary detail line
    ctx.fillStyle =
      tone === 'shattered' ? '#B9D9C2' : tone === 'final' ? '#E4B5A7' : '#D5C097';
    ctx.font = isAsciiOnly
      ? `600 22px ${FONT_TIMES}`
      : `bold 24px ${FONT_KAITI}`;
    ctx.fillText(subtitle, W * 0.5, 102, W - 96);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a slim archival brass/crimson caption badge tucked cleanly underneath
 * each upcoming enemy card (showing role & HP / taunt status).
 */
function createCardSlotBadgeTexture(
  label: string,
  isTaunt: boolean,
): THREE.CanvasTexture {
  const W = 320;
  const H = 60;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = isTaunt ? '#3C1211' : '#181410';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = isTaunt ? '#C45A4C' : '#A68957';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(3, 3, W - 6, H - 6);

    ctx.strokeStyle = 'rgba(220, 198, 156, 0.34)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(9, 9, W - 18, H - 18);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isTaunt ? '#F7D3CA' : '#EFE5D0';
    const isAscii = /^[\x20-\x7E·•—–]+$/.test(label);
    ctx.font = isAscii ? `bold 22px ${FONT_TIMES}` : `bold 25px ${FONT_SONGTI}`;
    ctx.fillText(label, W * 0.5, H * 0.52, W - 30);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a centered archival status plaque used when the Boss is shattered (P = 0)
 * or when no upcoming enemy cards remain and no Final Reckoning card data is present.
 */
function createCenterStatusPlaqueTexture(
  headline: string,
  detail: string,
  shattered: boolean,
): THREE.CanvasTexture {
  const W = 820;
  const H = 200;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const bg = ctx.createRadialGradient(W * 0.5, H * 0.45, 28, W * 0.5, H * 0.5, W * 0.58);
    if (shattered) {
      bg.addColorStop(0, '#1B382C');
      bg.addColorStop(0.65, '#11251D');
      bg.addColorStop(1, '#091410');
    } else {
      bg.addColorStop(0, '#331514');
      bg.addColorStop(0.65, '#200D0D');
      bg.addColorStop(1, '#120707');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = shattered ? '#A4CCA9' : '#B58D5B';
    ctx.lineWidth = 5;
    ctx.strokeRect(5, 5, W - 10, H - 10);
    ctx.strokeStyle = 'rgba(220, 198, 156, 0.42)';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(16, 16, W - 32, H - 32);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = shattered ? '#EBF7EC' : '#F4E9D6';
    const isAscii = /^[\x20-\x7E·•—–=]+$/.test(headline);
    ctx.font = isAscii ? `bold 38px ${FONT_TIMES}` : `bold 44px ${FONT_SONGTI}`;
    ctx.fillText(headline, W * 0.5, 78, W - 90);

    ctx.strokeStyle = shattered
      ? 'rgba(154, 206, 166, 0.4)'
      : 'rgba(196, 162, 108, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(150, 118);
    ctx.lineTo(W - 150, 118);
    ctx.stroke();

    ctx.fillStyle = shattered ? '#BEDBC4' : '#D9C39E';
    ctx.font = isAscii ? `600 24px ${FONT_TIMES}` : `bold 27px ${FONT_KAITI}`;
    ctx.fillText(detail, W * 0.5, 154, W - 90);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Museum-Archival Upcoming Enemy Cards Showcase arrayed cleanly directly above the Enemy HQ
 * instrument (`ANCHOR_POSITIONS.enemyHq`) whenever the player enters manual `'enemy_hq'` close-up.
 *
 * Vertical layout calibrated against exact `card_entity_3d.glb` bounds (1.22m × 1.83m),
 * `CrisisFlipBar3D` `scale=1.08` roof crest (Y ≈ 1.104m @ Z = -1.916m), and
 * `enemy_hq_inspect` camera (`[-0.1, 1.68, 4.24]` -> `[-0.1, 1.46, -2.20]`, FOV 34°):
 * - Slim antique-brass gallery rail & per-card role tags sit at Y = 1.255m (>=15.8px clear of roof crest)
 * - Upcoming enemy cards sit at Y ∈ [1.345, 2.352]
 * - Archival brass-bordered header plaque sits at Y ∈ [2.437, 2.652] (>=139px @ 1280x720, >=174px @ 1440x900)
 */
export const EnemyHqUpcomingCards3D: React.FC<EnemyHqUpcomingCards3DProps> = ({
  nextWave,
  enemyNextAction,
  subturn,
  shattered,
  lang,
  practice,
  reducedMotion = false,
  onInspectBoardCard,
}) => {
  const isEn = lang === 'en';
  const stageGroupRef = useRef<THREE.Group>(null);
  const entranceRef = useRef<number>(reducedMotion ? 1 : 0);
  const headerMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const centerPlaqueMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const hoveredKeyRef = useRef<string | null>(null);
  const lockedKeyRef = useRef<string | null>(null);

  const effectiveWave = useMemo<EnemyWavePreviewItem[]>(() => {
    if (shattered) return [];
    // In Training Ground (`practice`), state.nextEnemyWavePreview inherits Argentina Stage 1's campaign wave,
    // while enemyNextAction.upcomingDropCard carries the lesson's actual enemy card (e.g. Lesson 3 银行挤兑).
    if (!practice && nextWave.length > 0) return nextWave;
    const up = enemyNextAction?.upcomingDropCard;
    if (!up) return [];
    const face = practice?.faces[up.cardId] ?? CARD_CATALOG[up.cardId];
    const resolvedRole =
      face?.enemyRole ?? face?.minionSpec?.enemyRole ?? (up.tauntBoss ? 'guard' : 'striker');
    return [
      {
        cardId: up.cardId,
        name: face?.name ?? up.name,
        enemyRole: resolvedRole,
        roleBadge: getEnemyRoleShortLabel(resolvedRole, up.tauntBoss),
        hp: up.hp,
        tauntBoss: up.tauntBoss,
        effectSummary: face?.effectSummary ?? up.effectSummary,
        nextSubturn: up.nextSubturn,
        yearLabel: up.yearLabel,
      },
    ];
  }, [shattered, practice, nextWave, enemyNextAction]);

  const count = effectiveWave.length;

  // Layout parameters calibrated for 1..N cards directly crowning the 1.08x Enemy HQ instrument
  const layout = useMemo(() => {
    const cardScale =
      count <= 1
        ? 0.56
        : count === 2
          ? 0.56
          : count === 3
            ? 0.55
            : Math.max(0.44, Math.min(0.51, 2.55 / (count * 1.32)));
    const cardStep =
      count <= 1
        ? 0
        : count === 2
          ? 0.90
          : count === 3
            ? 0.82
            : cardScale * 1.36;
    const cardH = 1.83 * cardScale;
    const cardW = 1.22 * cardScale;
    const tagH = 0.112;
    const railY = 1.255;
    const tagY = 1.255;
    const cardBottomY = count > 0 ? 1.345 : 1.30;
    const cardCenterY = cardBottomY + cardH * 0.5;
    const cardTopY = cardBottomY + cardH;
    const plaqueH = 0.215;
    const rowWidth = count > 0 ? (count - 1) * cardStep + cardW : 1.5;
    const plaqueW = Math.min(2.44, Math.max(1.66, rowWidth + 0.10));
    const plaqueCenterY = cardTopY + 0.085 + plaqueH * 0.5;
    const railWidth = Math.min(2.48, Math.max(1.36, rowWidth + 0.12));

    return {
      cardScale,
      cardStep,
      cardH,
      cardW,
      cardCenterY,
      cardTopY,
      plaqueW,
      plaqueH,
      plaqueCenterY,
      railWidth,
      railY,
      tagY,
      tagH,
    };
  }, [count]);

  // Shared procedural geometries & antique-brass rail materials (cleanly disposed on unmount)
  const sharedResources = useMemo(() => {
    const planeGeo = new THREE.PlaneGeometry(1, 1);
    const railGeo = new THREE.BoxGeometry(1, 0.012, 0.012);
    const finialGeo = new THREE.SphereGeometry(0.022, 12, 10);
    const diamondGeo = new THREE.OctahedronGeometry(0.026, 0);
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#B89760',
      roughness: 0.36,
      metalness: 0.78,
      envMapIntensity: 0.75,
    });
    const darkBrassMat = new THREE.MeshStandardMaterial({
      color: '#765D36',
      roughness: 0.46,
      metalness: 0.72,
      envMapIntensity: 0.55,
    });
    return {
      planeGeo,
      railGeo,
      finialGeo,
      diamondGeo,
      brassMat,
      darkBrassMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      sharedResources.planeGeo.dispose();
      sharedResources.railGeo.dispose();
      sharedResources.finialGeo.dispose();
      sharedResources.diamondGeo.dispose();
      sharedResources.brassMat.dispose();
      sharedResources.darkBrassMat.dispose();
    };
  }, [sharedResources]);

  // Clean up pointer cursor & hover inspection when unmounting
  useEffect(() => {
    return () => {
      if (hoveredKeyRef.current !== null || lockedKeyRef.current !== null) {
        hoveredKeyRef.current = null;
        lockedKeyRef.current = null;
        if (document.body.style.cursor === 'pointer') {
          document.body.style.cursor = 'auto';
        }
      }
    };
  }, []);

  // Reset hover lock when wave changes
  useEffect(() => {
    hoveredKeyRef.current = null;
    lockedKeyRef.current = null;
    setHoveredKey(null);
  }, [effectiveWave, shattered]);

  // Header plaque texture for Wave or Final Wave (Turn 3)
  const headerPlaqueTex = useMemo(() => {
    if (shattered) return null;
    if (effectiveWave.length > 0) {
      const lead = effectiveWave[0];
      const upcomingDrop = enemyNextAction?.upcomingDropCard;
      const surge = upcomingDrop?.bossPowerSurge ?? 0;
      const title = practice
        ? isEn
          ? 'INCOMING ENEMY CARD'
          : '本局对手将打出'
        : isEn
          ? `UPCOMING ENEMY WAVE · T${lead.nextSubturn}/3`
          : `下波敌方将打出 · 第 ${lead.nextSubturn}/3 回合`;
      const subtitle = practice
        ? isEn
          ? `${lead.yearLabel}${surge > 0 ? ` · PRESSURE +${surge}` : ''} · HOVER TO INSPECT`
          : `${lead.yearLabel}${surge > 0 ? ` · 危机压力 +${surge}` : ''} · 悬停或点击查牌`
        : isEn
          ? `${effectiveWave.length} ${effectiveWave.length === 1 ? 'CARD' : 'CARDS'} · ${lead.yearLabel}${surge > 0 ? ` · PRESSURE +${surge}` : ''} · HOVER TO INSPECT`
          : `共 ${effectiveWave.length} 张 · ${lead.yearLabel}${surge > 0 ? ` · 危机压力 +${surge}` : ''} · 悬停或点击查牌`;
      return createHeaderPlaqueTexture(title, subtitle, 'wave');
    }
    if (enemyNextAction) {
      const title = isEn
        ? 'FINAL WAVE · NO FURTHER ENEMY CARDS'
        : '终局波次 · 无后续敌方出牌';
      const ct = enemyNextAction.crisisThreshold;
      const subtitle = isEn
        ? `TURN ${subturn}/3 · END-OF-TURN RECKONING · LIMIT ≤ ${ct.maxControlP}`
        : `第 ${subturn}/3 回合 · 回合末压力判定 · 失控红线 > ${ct.maxControlP}`;
      return createHeaderPlaqueTexture(title, subtitle, 'final');
    }
    return null;
  }, [shattered, effectiveWave, enemyNextAction, subturn, isEn, practice]);

  useEffect(() => {
    return () => {
      headerPlaqueTex?.dispose();
    };
  }, [headerPlaqueTex]);

  // Per-card slim archival badges beneath each upcoming card
  const cardBadgeTextures = useMemo(() => {
    if (shattered || effectiveWave.length === 0) return [];
    return effectiveWave.map((item) => {
      const roleText = isEn ? item.roleBadge.en : item.roleBadge.zh;
      const label = isEn
        ? `${roleText.toUpperCase()} · HP ${item.hp}`
        : `${roleText} · 耐久 ${item.hp}`;
      return createCardSlotBadgeTexture(label, item.tauntBoss);
    });
  }, [shattered, effectiveWave, isEn]);

  useEffect(() => {
    return () => {
      for (const tex of cardBadgeTextures) {
        tex.dispose();
      }
    };
  }, [cardBadgeTextures]);

  // Center status plaque for Boss Shattered (or Final Wave fallback without enemyNextAction)
  const centerStatusTex = useMemo(() => {
    if (shattered) {
      return createCenterStatusPlaqueTexture(
        isEn ? 'CRISIS SHATTERED · P = 0' : '危机已击溃 · 压力归零',
        isEn
          ? 'ENEMY HQ NEUTRALIZED · NO FURTHER ENEMY CARDS'
          : '敌方大本营已瘫痪 · 无后续敌方出牌',
        true,
      );
    }
    if (effectiveWave.length === 0 && !enemyNextAction) {
      return createCenterStatusPlaqueTexture(
        isEn ? 'FINAL WAVE · NO FURTHER ENEMY CARDS' : '终局波次 · 无后续敌方出牌',
        isEn
          ? `TURN ${subturn}/3 · NO MORE REINFORCEMENTS SCHEDULED`
          : `第 ${subturn}/3 回合 · 本阶段已无后续增援`,
        false,
      );
    }
    return null;
  }, [shattered, effectiveWave.length, enemyNextAction, subturn, isEn]);

  useEffect(() => {
    return () => {
      centerStatusTex?.dispose();
    };
  }, [centerStatusTex]);

  // Turn 3 Final Reckoning card texture (cached globally in CardTextureCache — do NOT dispose here!)
  const finalReckoningTex = useMemo(() => {
    if (shattered || effectiveWave.length > 0 || !enemyNextAction) return null;
    return getOrCreateFinalReckoningTexture(
      enemyNextAction.crisisThreshold,
      enemyNextAction.bossAttack,
      lang,
    );
  }, [shattered, effectiveWave.length, enemyNextAction, lang]);

  // Smooth spring-damped glide-up entrance & subtle museum float (zero allocations per frame)
  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    if (reducedMotion) {
      entranceRef.current = 1;
    } else if (entranceRef.current < 0.999) {
      entranceRef.current = THREE.MathUtils.lerp(
        entranceRef.current,
        1,
        1 - Math.exp(-8.5 * dt),
      );
    } else {
      entranceRef.current = 1;
    }

    const u = entranceRef.current;
    const ease = 1 - Math.pow(1 - u, 3);
    const gentleFloat = reducedMotion ? 0 : Math.sin(clock.elapsedTime * 1.45) * 0.008;

    if (stageGroupRef.current) {
      stageGroupRef.current.position.y = (1 - ease) * -0.22 + gentleFloat;
      const sc = 0.93 + 0.07 * ease;
      stageGroupRef.current.scale.setScalar(sc);
    }
    if (headerMatRef.current) {
      headerMatRef.current.opacity = ease;
    }
    if (centerPlaqueMatRef.current) {
      centerPlaqueMatRef.current.opacity = ease;
    }
  });

  const anchorX = ANCHOR_POSITIONS.enemyHq[0];
  const anchorZ = ANCHOR_POSITIONS.enemyHq[2];
  const showcaseLocalZ = 0.06;

  const finalReckoningHighlight =
    enemyNextAction?.crisisThreshold.status === 'uncontrolled' ? 'target_red' : 'target_gold';

  return (
    <group position={[anchorX, 0, anchorZ]}>
      <group ref={stageGroupRef}>
        {/* Case A: Turns 1 & 2 — Upcoming Enemy Cards Neatly Arrayed Above the Enemy HQ Instrument */}
        {!shattered && effectiveWave.length > 0 && (
          <>
            {/* Slim Antique-Brass Archival Gallery Rail Uniting Cards Above the Instrument */}
            <group position={[0, layout.railY, showcaseLocalZ - 0.045]}>
              <mesh
                geometry={sharedResources.railGeo}
                material={sharedResources.darkBrassMat}
                scale={[layout.railWidth, 1, 1]}
                raycast={NOOP_RAYCAST}
              />
              <mesh
                position={[-layout.railWidth * 0.5, 0, 0]}
                geometry={sharedResources.finialGeo}
                material={sharedResources.brassMat}
                raycast={NOOP_RAYCAST}
              />
              <mesh
                position={[layout.railWidth * 0.5, 0, 0]}
                geometry={sharedResources.finialGeo}
                material={sharedResources.brassMat}
                raycast={NOOP_RAYCAST}
              />
              <mesh
                position={[0, 0, 0.008]}
                geometry={sharedResources.diamondGeo}
                material={sharedResources.brassMat}
                scale={[1.1, 0.65, 0.65]}
                raycast={NOOP_RAYCAST}
              />
            </group>

            {/* Archival Brass-Bordered Header Plaque Centered Above the Upcoming Cards */}
            {headerPlaqueTex && (
              <mesh
                position={[0, layout.plaqueCenterY, showcaseLocalZ]}
                rotation={[-0.04, 0, 0]}
                scale={[layout.plaqueW, layout.plaqueH, 1]}
                geometry={sharedResources.planeGeo}
                renderOrder={6}
                onClick={(e) => e.stopPropagation()}
              >
                <meshBasicMaterial
                  ref={headerMatRef}
                  map={headerPlaqueTex}
                  transparent
                  opacity={reducedMotion ? 1 : 0}
                  side={THREE.DoubleSide}
                />
              </mesh>
            )}

            {/* Symmetric Horizontal Gallery Row/Arc of Upcoming Enemy Cards */}
            {effectiveWave.map((item, idx) => {
              const itemKey = `hq-upcoming-${item.cardId}-${idx}`;
              const offset = idx - (effectiveWave.length - 1) / 2;
              const baseX = offset * layout.cardStep;
              const baseZ = showcaseLocalZ + Math.abs(offset) * 0.045;
              const isHovered = hoveredKey === itemKey;
              const posY = layout.cardCenterY + (isHovered ? 0.045 : 0);
              const posZ = baseZ + (isHovered ? 0.11 : 0);
              const rotY = isHovered ? 0 : -offset * 0.055;
              const cardScale = isHovered ? layout.cardScale * 1.055 : layout.cardScale;
              const badgeTex = cardBadgeTextures[idx];

              return (
                <group key={itemKey}>
                  <Card3D
                    cardId={item.cardId}
                    practiceFace={practice?.faces[item.cardId]}
                    lang={lang}
                    position={[baseX, posY, posZ]}
                    rotation={[-0.04, rotY, 0]}
                    scale={cardScale}
                    hp={item.hp}
                    baseMaxHp={item.hp}
                    highlightMode={
                      isHovered ? 'selected' : item.tauntBoss ? 'target_red' : 'playable'
                    }
                    smoothLambda={14}
                    onPointerOver={(e) => {
                      e.stopPropagation();
                      hoveredKeyRef.current = itemKey;
                      lockedKeyRef.current = null;
                      setHoveredKey(itemKey);
                      onInspectBoardCard?.(item.cardId, null);
                      document.body.style.cursor = 'pointer';
                    }}
                    onPointerOut={(e) => {
                      e.stopPropagation();
                      if (hoveredKeyRef.current === itemKey) {
                        hoveredKeyRef.current = null;
                        if (lockedKeyRef.current !== itemKey) {
                          setHoveredKey(null);
                          onInspectBoardCard?.(null, null);
                        }
                        if (document.body.style.cursor === 'pointer') {
                          document.body.style.cursor = 'auto';
                        }
                      }
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      lockedKeyRef.current = itemKey;
                      setHoveredKey(itemKey);
                      onInspectBoardCard?.(item.cardId, null);
                    }}
                  />

                  {/* Compact Archival Role & HP Slot Plaque Anchored on the Gallery Rail Beneath Card */}
                  {badgeTex && (
                    <mesh
                      position={[baseX, layout.tagY, baseZ + 0.012]}
                      rotation={[-0.04, -offset * 0.04, 0]}
                      scale={[Math.min(0.61, layout.cardW * 0.9), layout.tagH, 1]}
                      geometry={sharedResources.planeGeo}
                      renderOrder={6}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <meshBasicMaterial
                        map={badgeTex}
                        transparent
                        side={THREE.DoubleSide}
                      />
                    </mesh>
                  )}
                </group>
              );
            })}
          </>
        )}

        {/* Case B1: Turn 3 Non-Shattered — Final Wave Plaque + Iconic Final Reckoning Card */}
        {!shattered && effectiveWave.length === 0 && enemyNextAction && finalReckoningTex && (
          <>
            <group position={[0, layout.railY, showcaseLocalZ - 0.045]}>
              <mesh
                geometry={sharedResources.railGeo}
                material={sharedResources.darkBrassMat}
                scale={[1.48, 1, 1]}
                raycast={NOOP_RAYCAST}
              />
              <mesh
                position={[-0.74, 0, 0]}
                geometry={sharedResources.finialGeo}
                material={sharedResources.brassMat}
                raycast={NOOP_RAYCAST}
              />
              <mesh
                position={[0.74, 0, 0]}
                geometry={sharedResources.finialGeo}
                material={sharedResources.brassMat}
                raycast={NOOP_RAYCAST}
              />
            </group>

            {headerPlaqueTex && (
              <mesh
                position={[0, layout.plaqueCenterY, showcaseLocalZ]}
                rotation={[-0.04, 0, 0]}
                scale={[2.12, layout.plaqueH, 1]}
                geometry={sharedResources.planeGeo}
                renderOrder={6}
                onClick={(e) => e.stopPropagation()}
              >
                <meshBasicMaterial
                  ref={headerMatRef}
                  map={headerPlaqueTex}
                  transparent
                  opacity={reducedMotion ? 1 : 0}
                  side={THREE.DoubleSide}
                />
              </mesh>
            )}

            <Card3D
              key="enemy-hq-final-reckoning"
              cardId="em_sovereign_debt"
              lang={lang}
              position={[0, layout.cardCenterY, showcaseLocalZ]}
              rotation={[-0.04, 0, 0]}
              scale={layout.cardScale}
              textureOverride={finalReckoningTex}
              highlightMode={finalReckoningHighlight}
              smoothLambda={12}
              onClick={(e) => e.stopPropagation()}
            />
          </>
        )}

        {/* Case B2: Boss Shattered (P = 0) or Fallback No-Wave Status Plaque */}
        {centerStatusTex && (
          <mesh
            position={[0, 1.76, showcaseLocalZ]}
            rotation={[-0.04, 0, 0]}
            scale={[2.08, 0.50, 1]}
            geometry={sharedResources.planeGeo}
            renderOrder={6}
            onClick={(e) => e.stopPropagation()}
          >
            <meshBasicMaterial
              ref={centerPlaqueMatRef}
              map={centerStatusTex}
              transparent
              opacity={reducedMotion ? 1 : 0}
              side={THREE.DoubleSide}
            />
          </mesh>
        )}
      </group>
    </group>
  );
};
