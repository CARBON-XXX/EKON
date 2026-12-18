import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { CardInstance, CatalogCardId, LanguageMode, PlayValidation } from '../engine/types';
import { audioDirector } from '../audio/AudioDirector';
import { Card3D } from './Card3D';
import type { ManualCameraView } from './spatialAnchors';

export interface HandArc3DProps {
  hand: CardInstance[];
  lang: LanguageMode;
  cameraMode: ManualCameraView;
  clipboardOpen?: boolean;
  isAnimating: boolean;
  hoveredUid: string | null;
  selectedUid: string | null;
  validations: Record<string, PlayValidation>;
  suggestedCardIds?: CatalogCardId[];
  onHoverCard: (uid: string | null) => void;
  onClickCard: (uid: string) => void;
  /** Fires on clicking a locked/unplayable card alongside 3D Padlock <=180ms shudder */
  onClickLockedCard?: (uid: string, validation: PlayValidation) => void;
  onPrepareCardOrigin?: (pos: [number, number, number]) => void;
}

// Instant card-to-card hover switching (0ms) + smooth 0.5s pull-out / put-back motion
const HOVER_FRESH_ENTER_MS = 0;
const HOVER_SWITCH_DELAY_MS = 0;
const HOVER_OUT_HYSTERESIS_MS = 220;
const HAND_SMOOTH_LAMBDA = 6.2; // 1 - e^(-6.2 * 0.5) ≈ 95.5% over 0.5s
const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};
const DEFAULT_MESH_RAYCAST: THREE.Object3D['raycast'] = THREE.Mesh.prototype.raycast;

/**
 * V3.4 Luminous Jitter-Free Interactive Bottom Hand Fan:
 * - Req #1: Every hand card renders with `isHandCard` warm self-illumination + local Hand Key Light!
 * - Hides cleanly (cards tucked below viewport + hitboxes disabled) in `tabletop`, `statues`, `trinity`,
 *   and card-targeting (`selectedUid !== null`) views!
 * - P1 Padlock Reject-Lock Shake: clicking a locked/unplayable hand card triggers a <=180ms metallic
 *   shudder + dull latch sound and reports to BankerDeskScene to highlight the responsible right-wing Regime!
 */
export const HandArc3D: React.FC<HandArc3DProps> = ({
  hand,
  lang,
  cameraMode,
  isAnimating,
  hoveredUid,
  selectedUid,
  validations,
  suggestedCardIds,
  onHoverCard,
  onClickCard,
  onClickLockedCard,
  onPrepareCardOrigin,
}) => {
  const [rejectMap, setRejectMap] = useState<Record<string, number>>({});

  const dragRef = useRef<{
    uid: string;
    startY: number;
    worldPos: [number, number, number];
    triggered: boolean;
  } | null>(null);

  const hoverEnterTimerRef = useRef<number | null>(null);
  const hoverOutTimerRef = useRef<number | null>(null);
  const pendingEnterUidRef = useRef<string | null>(null);
  const activeHoverUidRef = useRef<string | null>(hoveredUid);
  activeHoverUidRef.current = hoveredUid;

  const clearHoverTimers = useCallback(() => {
    if (hoverEnterTimerRef.current !== null) {
      window.clearTimeout(hoverEnterTimerRef.current);
      hoverEnterTimerRef.current = null;
    }
    if (hoverOutTimerRef.current !== null) {
      window.clearTimeout(hoverOutTimerRef.current);
      hoverOutTimerRef.current = null;
    }
    pendingEnterUidRef.current = null;
  }, []);

  const isHandHidden =
    cameraMode === 'tabletop' ||
    cameraMode === 'statues' ||
    cameraMode === 'trinity' ||
    selectedUid !== null;

  useEffect(() => {
    if (isAnimating || isHandHidden) {
      clearHoverTimers();
      dragRef.current = null;
      if (
        document.body.style.cursor === 'pointer' ||
        document.body.style.cursor === 'not-allowed'
      ) {
        document.body.style.cursor = 'auto';
      }
    }
  }, [isAnimating, isHandHidden, clearHoverTimers]);

  useEffect(() => {
    return () => {
      clearHoverTimers();
    };
  }, [clearHoverTimers]);

  const handleEnterSlot = useCallback(
    (uid: string, isPlayable: boolean) => {
      if (isAnimating || isHandHidden) return;
      if (hoverOutTimerRef.current !== null) {
        window.clearTimeout(hoverOutTimerRef.current);
        hoverOutTimerRef.current = null;
      }
      document.body.style.cursor = isPlayable ? 'pointer' : 'not-allowed';

      if (activeHoverUidRef.current === uid) {
        if (hoverEnterTimerRef.current !== null) {
          window.clearTimeout(hoverEnterTimerRef.current);
          hoverEnterTimerRef.current = null;
        }
        pendingEnterUidRef.current = null;
        return;
      }

      if (hoverEnterTimerRef.current !== null) {
        window.clearTimeout(hoverEnterTimerRef.current);
        hoverEnterTimerRef.current = null;
      }

      const delayMs =
        activeHoverUidRef.current !== null ? HOVER_SWITCH_DELAY_MS : HOVER_FRESH_ENTER_MS;
      if (delayMs <= 0) {
        pendingEnterUidRef.current = null;
        activeHoverUidRef.current = uid;
        onHoverCard(uid);
        return;
      }

      if (pendingEnterUidRef.current === uid) return;
      pendingEnterUidRef.current = uid;
      hoverEnterTimerRef.current = window.setTimeout(() => {
        hoverEnterTimerRef.current = null;
        const targetUid = pendingEnterUidRef.current;
        pendingEnterUidRef.current = null;
        if (targetUid === uid && activeHoverUidRef.current !== uid) {
          activeHoverUidRef.current = uid;
          onHoverCard(uid);
        }
      }, delayMs);
    },
    [isAnimating, isHandHidden, onHoverCard],
  );

  const handleLeaveSlot = useCallback(
    (uid: string) => {
      if (isHandHidden) {
        clearHoverTimers();
        return;
      }
      if (pendingEnterUidRef.current === uid) {
        if (hoverEnterTimerRef.current !== null) {
          window.clearTimeout(hoverEnterTimerRef.current);
          hoverEnterTimerRef.current = null;
        }
        pendingEnterUidRef.current = null;
      }
      if (hoverOutTimerRef.current !== null) {
        window.clearTimeout(hoverOutTimerRef.current);
      }
      hoverOutTimerRef.current = window.setTimeout(() => {
        hoverOutTimerRef.current = null;
        if (pendingEnterUidRef.current === null) {
          if (activeHoverUidRef.current !== null) {
            onHoverCard(null);
          }
          document.body.style.cursor = 'auto';
        }
      }, HOVER_OUT_HYSTERESIS_MS);
    },
    [isHandHidden, clearHoverTimers, onHoverCard],
  );

  const triggerLockedReject = useCallback(
    (uid: string, val: PlayValidation) => {
      audioDirector.playFlipClick();
      setRejectMap((prev) => ({ ...prev, [uid]: (prev[uid] ?? 0) + 1 }));
      onClickLockedCard?.(uid, val);
    },
    [onClickLockedCard],
  );

  const count = hand.length;
  if (count === 0) return null;

  const centerIdx = (count - 1) / 2;
  const activeIdx = hand.findIndex((c) => c.uid === (hoveredUid ?? selectedUid));

  const centerX = 0.0;
  const spacing = count >= 5 ? 0.84 : 0.94;
  const baseScale = 0.72;
  const liftedScale = 0.94;

  return (
    <group>
      {hand.map((card, idx) => {
        const offset = idx - centerIdx;
        const isHovered = !isAnimating && !isHandHidden && hoveredUid === card.uid;
        const isSelected = !isAnimating && !isHandHidden && selectedUid === card.uid;
        const active = isHovered || isSelected;

        const val = validations[card.uid];
        const isPlayable = val ? val.playable : true;
        const isRegimeForbidden = Boolean(val && !val.playable && val.reason === 'FORBIDDEN_BY_REGIME');
        const isLocked = val
          ? !val.playable &&
            (val.reason === 'FORBIDDEN_BY_REGIME' ||
              val.reason === 'INSUFFICIENT_STAT' ||
              val.reason === 'NO_MINION_QUOTA' ||
              val.reason === 'NO_POLICY_QUOTA')
          : false;
        const hasDanger = Boolean(val && val.dangerStats.length > 0);
        const isTutorialSuggested = Boolean(
          isPlayable && suggestedCardIds && suggestedCardIds.includes(card.cardId),
        );

        const staticX = centerX + offset * spacing;

        let spreadX = 0;
        if (!isAnimating && !isHandHidden && activeIdx >= 0 && idx !== activeIdx) {
          const dist = idx - activeIdx;
          const sign = dist > 0 ? 1 : -1;
          const falloff = Math.abs(dist) === 1 ? 1.0 : 0.45;
          spreadX = sign * 0.22 * falloff;
        }
        const visualX = staticX + spreadX;

        let visualPos: [number, number, number];
        let visualRot: [number, number, number];
        let cardScale: number;
        let hitPos: [number, number, number];
        let hitRot: [number, number, number];

        if (isAnimating || isHandHidden) {
          visualPos = [visualX, -1.65, 7.8];
          visualRot = [-0.45, 0, -offset * 0.05];
          cardScale = 0.7;
          hitPos = [staticX, -6.0, 7.8];
          hitRot = [-0.36, 0, 0];
        } else {
          // Lower eye-level Inscryption Overview bottom fan (calibrated for C=[0, 3.58, 10.05])
          const restY = 1.32 - offset * offset * 0.04;
          const restZ = 5.75 + Math.abs(offset) * 0.05;
          visualPos = active
            ? [visualX, restY + 0.46, restZ - 0.24]
            : [visualX, restY, restZ];
          visualRot = active
            ? [-0.26, 0, 0]
            : [-0.29, -offset * 0.028, -offset * 0.056];
          cardScale = active ? liftedScale : baseScale;
          hitPos = [staticX, restY + 0.22, restZ + 0.06];
          hitRot = [-0.28, 0, 0];
        }

        const highlightMode = isSelected
          ? 'selected'
          : isHovered
            ? isPlayable
              ? 'target_gold'
              : 'target_red'
            : isTutorialSuggested
              ? 'tutorial'
              : isPlayable
                ? 'playable'
                : 'none';

        const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
          if (isAnimating || isHandHidden) return;
          e.stopPropagation();
          clearHoverTimers();
          onPrepareCardOrigin?.(visualPos);
          dragRef.current = {
            uid: card.uid,
            startY: e.clientY,
            worldPos: visualPos,
            triggered: false,
          };

          const onWinMove = (ev: PointerEvent) => {
            const d = dragRef.current;
            if (!d || d.triggered || d.uid !== card.uid) return;
            if (d.startY - ev.clientY > 48) {
              d.triggered = true;
              if (isPlayable) {
                onPrepareCardOrigin?.(d.worldPos);
                onClickCard(card.uid);
              } else if (val) {
                triggerLockedReject(card.uid, val);
              }
            }
          };

          const onWinUp = () => {
            dragRef.current = null;
            window.removeEventListener('pointermove', onWinMove);
            window.removeEventListener('pointerup', onWinUp);
          };

          window.addEventListener('pointermove', onWinMove, { passive: true });
          window.addEventListener('pointerup', onWinUp, { passive: true });
        };

        const hitWidth = Math.max(0.76, spacing * 0.96);
        const hitHeight = 1.74;
        const hitboxDisabled = isAnimating || isHandHidden;

        return (
          <group key={card.uid}>
            {/* Stationary Invisible Raycast Hitbox (explicitly restores Mesh.prototype.raycast when re-enabled!) */}
            <mesh
              position={hitPos}
              rotation={hitRot}
              visible={!hitboxDisabled}
              raycast={hitboxDisabled ? NOOP_RAYCAST : DEFAULT_MESH_RAYCAST}
              onPointerOver={(e) => {
                if (hitboxDisabled) return;
                e.stopPropagation();
                handleEnterSlot(card.uid, isPlayable);
              }}
              onPointerOut={(e) => {
                if (hitboxDisabled) return;
                e.stopPropagation();
                handleLeaveSlot(card.uid);
              }}
              onPointerDown={handlePointerDown}
              onClick={(e) => {
                if (hitboxDisabled) return;
                e.stopPropagation();
                clearHoverTimers();
                if (!isPlayable && val) {
                  triggerLockedReject(card.uid, val);
                  return;
                }
                onPrepareCardOrigin?.(visualPos);
                onClickCard(card.uid);
              }}
            >
              <planeGeometry args={[hitWidth, hitHeight]} />
              <meshBasicMaterial
                transparent
                opacity={0}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>

            {/* Smoothly Animated Luminous Visual Card Mesh (disableRaycast prevents feedback loop!) */}
            <Card3D
              cardId={card.cardId}
              lang={lang}
              position={visualPos}
              rotation={visualRot}
              scale={cardScale}
              isHandCard
              isLocked={isRegimeForbidden || isLocked}
              rejectNonce={rejectMap[card.uid] ?? 0}
              costDanger={hasDanger}
              highlightMode={highlightMode}
              smoothLambda={HAND_SMOOTH_LAMBDA}
              disableRaycast
            />
          </group>
        );
      })}
    </group>
  );
};
