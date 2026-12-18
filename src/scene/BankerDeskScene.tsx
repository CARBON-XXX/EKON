import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useProgress } from '@react-three/drei';
import * as THREE from 'three';
import {
  DEFAULT_GRAPHICS_SETTINGS,
  getQualityConfig,
  type FpsCap,
  type GraphicsQuality,
  type GraphicsSettings,
} from '../settings/graphicsSettings';
import type {
  CardId,
  CatalogCardId,
  GameState,
  LanguageMode,
  PlayValidation,
  StatKey,
} from '../engine/types';
import { CARD_CATALOG } from '../engine/cards';
import { hasEnemyTaunt } from '../engine/reducer';
import { CameraRig } from './CameraRig';
import { DeskEnvironment } from './DeskEnvironment';
import { BlackMistBoss } from './BlackMistBoss';
import { CrisisFlipBar3D } from './CrisisFlipBar3D';
import { TrinityPlaque3D } from './TrinityPlaque3D';
import { VitalPedestals } from './VitalPedestals';
import { BattlefieldSlots } from './BattlefieldSlots';
import { HandArc3D } from './HandArc3D';
import { EnactedStamp3D, type StampTrigger } from './EnactedStamp3D';
import {
  CardPlayFX3D,
  type CardFlightTrigger,
  type DustBurstTrigger,
  type PaperShatterTrigger,
} from './CardPlayFX3D';
import { WebGLFallback } from '../components/WebGLFallback';
import { TutorialSpotlight3D } from './TutorialSpotlight3D';
import type {
  CameraPresetId,
  ManualCameraView,
  TutorialFocusTarget,
} from './spatialAnchors';
import type { SceneChoreographyState, SequencerSpeed } from '../sequencer/types';

export type { ManualCameraView, TutorialFocusTarget };

/**
 * Legacy V2 SceneEffectsState kept exported for backward compatibility during transition.
 */
export interface SceneEffectsState {
  shakeNonce: number;
  trinityPulseNonce: number;
  bossAttackNonce: number;
  bossCurseNonce: number;
  bossDamageNonce: number;
  trinityShatterNonce: number;
  stampTrigger: StampTrigger | null;
  cardFlight: CardFlightTrigger | null;
  dustBurst: DustBurstTrigger | null;
  paperShatter: PaperShatterTrigger | null;
}

export interface BankerDeskSceneProps {
  state: GameState;
  lang: LanguageMode;
  attractMode?: boolean;
  /** True when right AP clipboard is slid open */
  clipboardOpen?: boolean;
  /** Manual Inscryption-style 4-view camera ('overview' | 'tabletop' | 'statues' | 'trinity') */
  cameraMode?: ManualCameraView;
  /** Fires when user switches camera via desk edge, statue click, Trinity click, or W/S/Tab/Escape */
  onCameraModeChange?: (next: ManualCameraView) => void;
  /** Optional custom handler when clicking any 3D statue pedestal (defaults to opening 'statues' view) */
  onClickStatue?: (stat: StatKey) => void;
  /** ActionSequencer active camera preset override (e.g. 'tabletop', 'statue_ct_fs', 'boss_loom') */
  cameraOverride?: CameraPresetId | null;
  /** Camera-Guided 3D Tutorial focus target */
  tutorialFocusTarget?: TutorialFocusTarget | null;
  /** True while ActionSequencer is playing beats */
  isAnimating?: boolean;
  /** Active sequencer speed (1x / 2x) */
  sequencerSpeed?: SequencerSpeed;
  /** Reduced motion accessibility toggle */
  reducedMotion?: boolean;
  /** User graphics quality & FPS cap settings */
  graphicsSettings?: GraphicsSettings;
  /** Full background pause: halts WebGL frameloop and freezes Three.js clock */
  paused?: boolean;
  parallaxLocked?: boolean;
  hoveredCardUid: string | null;
  selectedCardUid: string | null;
  validations: Record<string, PlayValidation>;
  /** V3/V3.4 ActionSequencer Choreography State */
  choreography?: SceneChoreographyState;
  /** Optional legacy V2 effects fallback */
  effects?: SceneEffectsState;
  /** Optional tutorial suggested cards to softly pulse in hand */
  suggestedCardIds?: CatalogCardId[];
  /** Optional external right-wing regime highlight instanceId */
  highlightedRegimeInstanceId?: string | null;
  onHoverCard: (uid: string | null) => void;
  onClickCard: (uid: string) => void;
  /** Fires alongside built-in 3D Padlock shudder & locking-regime highlight when clicking a locked hand card */
  onClickLockedCard?: (
    uid: string,
    validation: PlayValidation,
    lockingRegimeInstanceId?: string | null,
  ) => void;
  onPrepareCardOrigin?: (pos: [number, number, number]) => void;
  onTargetEnemy: (instanceId: string) => void;
  onTargetBoss: () => void;
  onTargetShield: (instanceId: string) => void;
  onHoverTrinity: (hovered: boolean) => void;
  onClickTrinity: () => void;
  onInspectBoardCard: (cardId: CardId | null) => void;
  onStampImpact?: () => void;
}

function detectWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

/**
 * Attaches `webglcontextlost` / `webglcontextrestored` listeners directly to the active
 * R3F renderer inside `<Canvas>` and cleans them up immediately on unmount.
 * Prevents R3F's delayed `gl.forceContextLoss()` (500ms after intentional `<Canvas>`
 * remount when toggling anti-aliasing via `low <-> medium/high`) from falsely triggering
 * `<WebGLFallback reason="WebGL Context Lost" />`.
 */
const WebGLContextGuard: React.FC<{
  onContextLost: () => void;
  onContextRestored: () => void;
}> = ({ onContextLost, onContextRestored }) => {
  const gl = useThree((s) => s.gl);
  const lostRef = useRef(onContextLost);
  const restoredRef = useRef(onContextRestored);
  lostRef.current = onContextLost;
  restoredRef.current = onContextRestored;

  useEffect(() => {
    let disposed = false;
    const dom = gl.domElement;

    const handleLost = (e: Event) => {
      if (disposed || !dom.isConnected) return;
      e.preventDefault();
      lostRef.current();
    };

    const handleRestored = () => {
      if (disposed || !dom.isConnected) return;
      restoredRef.current();
    };

    dom.addEventListener('webglcontextlost', handleLost, false);
    dom.addEventListener('webglcontextrestored', handleRestored, false);

    return () => {
      disposed = true;
      dom.removeEventListener('webglcontextlost', handleLost, false);
      dom.removeEventListener('webglcontextrestored', handleRestored, false);
    };
  }, [gl]);

  return null;
};

/**
 * Controls the R3F render clock & FPS-capped demand invalidation loop inside `<Canvas>`:
 * - `paused === true`: stops `clock` (preventing huge delta / elapsedTime jumps on resume) and
 *   leaves `<Canvas frameloop="never" />` completely idle (0% GPU).
 * - `!paused && fpsCap === 'unlimited'`: restores `clock` seamlessly and lets `frameloop="always"` run natively.
 * - `!paused && (fpsCap === 60 || fpsCap === 30)`: drives `frameloop="demand"` via a single
 *   accumulator `requestAnimationFrame` calling `invalidate()` at exact `1000 / fpsCap` intervals.
 */
const FrameLoopController: React.FC<{
  fpsCap: FpsCap;
  quality: GraphicsQuality;
  paused: boolean;
}> = ({ fpsCap, quality, paused }) => {
  const { invalidate, clock, gl } = useThree();

  // Trigger an immediate re-render when quality changes (e.g. shadowMap type / DPR in demand mode)
  useEffect(() => {
    if (paused) return;
    if (gl.shadowMap) {
      gl.shadowMap.needsUpdate = true;
    }
    invalidate();
  }, [quality, paused, gl, invalidate]);

  useEffect(() => {
    const getNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

    if (paused) {
      clock.stop();
      return;
    }

    // Resume Three.js clock without resetting elapsedTime or producing a giant background delta spike
    if (!clock.running) {
      clock.oldTime = getNow();
      clock.running = true;
    }

    if (fpsCap === 'unlimited') {
      invalidate();
      return;
    }

    const frameIntervalMs = 1000 / fpsCap;
    const jitterToleranceMs = 1.5;
    let rafId = 0;
    let prevNow = getNow();
    let accumulator = 0;

    // Render one frame immediately on entering capped mode or returning from background
    invalidate();

    const tick = (now: number) => {
      const stepMs = Math.max(0, now - prevNow);
      prevNow = now;
      accumulator += Math.min(stepMs, frameIntervalMs * 2);

      if (accumulator >= frameIntervalMs - jitterToleranceMs) {
        accumulator = Math.max(0, accumulator - frameIntervalMs);
        // Guard against OS stall / wakeup delta spikes before R3F calls clock.getDelta()
        const perfNow = getNow();
        if (perfNow - clock.oldTime > 100) {
          clock.oldTime = perfNow - Math.min(frameIntervalMs, 50);
        }
        invalidate();
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [fpsCap, paused, clock, invalidate]);

  return null;
};

/**
 * Lightweight probe mounted INSIDE `<Suspense>`: waits until asset loading finishes
 * AND 6 rendered `useFrame` ticks pass (ensuring GLBs, textures, shadow maps, PMREM
 * `<Environment>`, and shaders compile cleanly) before lifting the battle entry curtain.
 */
const SceneReadyProbe: React.FC<{ onReady: () => void }> = ({ onReady }) => {
  const { active } = useProgress();
  const activeRef = useRef(active);
  activeRef.current = active;
  const framesRef = useRef(0);
  const firedRef = useRef(false);

  useFrame(() => {
    if (firedRef.current) return;
    if (activeRef.current) return;
    framesRef.current += 1;
    if (framesRef.current >= 6) {
      firedRef.current = true;
      onReady();
    }
  });

  return null;
};

/**
 * Dignified matte Vault-Emerald loading curtain masking Battle entry while 3D models,
 * PMREM reflections, and shaders settle. Keeps `useProgress()` isolated here so progress
 * updates never re-render `<Canvas>` or scene children.
 */
const BattleLoadingCurtain: React.FC<{
  phase: 'covering' | 'fading';
  lang: LanguageMode;
}> = ({ phase, lang }) => {
  const { progress } = useProgress();
  const barPct = phase === 'fading' ? 100 : Math.min(96, Math.max(24, Math.round(progress || 42)));

  return (
    <div
      data-testid="battle-loading-curtain"
      data-curtain-phase={phase}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0B1415] transition-opacity duration-[320ms] ease-out ${
        phase === 'fading' ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
      }`}
      style={{
        backgroundImage:
          'radial-gradient(circle at 50% 48%, rgba(22, 46, 44, 0.42) 0%, rgba(11, 20, 21, 0.98) 70%)',
      }}
    >
      <div className="flex flex-col items-center gap-4 select-none">
        <div className="flex items-center gap-4">
          <span className="h-px w-10 bg-gradient-to-r from-transparent to-[#C8A45D]/70" />
          <span className="h-1.5 w-1.5 rotate-45 bg-[#D8B46C]/85" />
          <span
            className="font-serif text-3xl font-semibold tracking-[0.38em] text-[#DEC07D]"
            style={{ textShadow: '0 2px 18px rgba(216, 180, 108, 0.22)' }}
          >
            EKON
          </span>
          <span className="h-1.5 w-1.5 rotate-45 bg-[#D8B46C]/85" />
          <span className="h-px w-10 bg-gradient-to-l from-transparent to-[#C8A45D]/70" />
        </div>

        <div className="h-[2px] w-48 overflow-hidden rounded-full bg-[#192B2B]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#8E6F36] via-[#E1BF76] to-[#B58F49] transition-[width] duration-200 ease-out"
            style={{ width: `${barPct}%` }}
          />
        </div>

        <span className="text-[11px] uppercase tracking-[0.26em] text-[#8FA49E]">
          {lang === 'en' ? 'PREPARING CENTRAL BANK WAR ROOM' : '正在布置央行档案牌桌'}
        </span>
      </div>
    </div>
  );
};

class CanvasErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  componentDidCatch(): void {
    // Gracefully switch to 2.5D tabletop fallback
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

/**
 * V3.4 Full-Viewport 100vw × 100vh Inscryption × KARDS 3D Banker Desk Scene:
 * - 4-View Manual Camera (`overview` | tight `tabletop` | dedicated `statues` | left-half `trinity`)
 *   + ALL 7 dynamic 1/2/3-Statue close-ups!
 * - Colossal >=5x Shadow Opponent looming beyond the far wooden edge
 * - Diagonal ornate low-plinth Left-Wing Statues (`CT`, `FS`, `RO`) + Front-Left Trinity Plaque
 * - Bright luminous Hand Fan with built-in Padlock reject-lock shake & locking-regime highlight
 * - Full V3.4 KARDS x Inscryption physical grammar & 4 rule-turning high-contrast moments
 */
export const BankerDeskScene: React.FC<BankerDeskSceneProps> = ({
  state,
  lang,
  attractMode = false,
  clipboardOpen = false,
  cameraMode = 'overview',
  onCameraModeChange,
  onClickStatue,
  cameraOverride = null,
  tutorialFocusTarget = null,
  isAnimating = false,
  reducedMotion = false,
  graphicsSettings = DEFAULT_GRAPHICS_SETTINGS,
  paused = false,
  parallaxLocked = false,
  hoveredCardUid,
  selectedCardUid,
  validations,
  choreography,
  effects,
  suggestedCardIds,
  highlightedRegimeInstanceId: externalRegimeHighlight = null,
  onHoverCard,
  onClickCard,
  onClickLockedCard,
  onPrepareCardOrigin,
  onTargetEnemy,
  onTargetBoss,
  onTargetShield,
  onHoverTrinity,
  onClickTrinity,
  onInspectBoardCard,
  onStampImpact,
}) => {
  const [webglReady, setWebglReady] = useState<boolean>(() => detectWebGLAvailable());
  const [contextLost, setContextLost] = useState(false);
  const [curtainPhase, setCurtainPhase] = useState<'covering' | 'fading' | 'gone'>('covering');
  const [localRegimeHighlight, setLocalRegimeHighlight] = useState<{
    instanceId: string;
    nonce: number;
  } | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const mountTimeRef = useRef<number>(performance.now());
  const curtainHoldTimerRef = useRef<number | null>(null);
  const curtainUnmountTimerRef = useRef<number | null>(null);
  const curtainTriggeredRef = useRef(false);

  const beginCurtainFade = useCallback(() => {
    if (curtainTriggeredRef.current) return;
    curtainTriggeredRef.current = true;
    if (curtainHoldTimerRef.current !== null) {
      window.clearTimeout(curtainHoldTimerRef.current);
      curtainHoldTimerRef.current = null;
    }
    setCurtainPhase('fading');
    curtainUnmountTimerRef.current = window.setTimeout(() => {
      curtainUnmountTimerRef.current = null;
      setCurtainPhase('gone');
    }, 340);
  }, []);

  const handleSceneReady = useCallback(() => {
    if (curtainTriggeredRef.current) return;
    const elapsed = performance.now() - mountTimeRef.current;
    const remain = Math.max(0, 380 - elapsed);
    if (remain <= 8) {
      beginCurtainFade();
    } else {
      if (curtainHoldTimerRef.current !== null) {
        window.clearTimeout(curtainHoldTimerRef.current);
      }
      curtainHoldTimerRef.current = window.setTimeout(() => {
        curtainHoldTimerRef.current = null;
        beginCurtainFade();
      }, remain);
    }
  }, [beginCurtainFade]);

  useEffect(() => {
    const failsafeId = window.setTimeout(() => {
      beginCurtainFade();
    }, 3500);
    return () => {
      window.clearTimeout(failsafeId);
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      if (curtainHoldTimerRef.current !== null) {
        window.clearTimeout(curtainHoldTimerRef.current);
        curtainHoldTimerRef.current = null;
      }
      if (curtainUnmountTimerRef.current !== null) {
        window.clearTimeout(curtainUnmountTimerRef.current);
        curtainUnmountTimerRef.current = null;
      }
    };
  }, [beginCurtainFade]);

  const toggleCameraMode = useCallback(() => {
    if (attractMode || isAnimating || !onCameraModeChange) return;
    if (cameraMode === 'statues' || cameraMode === 'trinity') {
      onCameraModeChange('overview');
      return;
    }
    onCameraModeChange(cameraMode === 'overview' ? 'tabletop' : 'overview');
  }, [attractMode, isAnimating, cameraMode, onCameraModeChange]);

  const handleStatueClick = useCallback(
    (stat: StatKey) => {
      if (attractMode || isAnimating) return;
      if (onClickStatue) {
        onClickStatue(stat);
      } else {
        onCameraModeChange?.(cameraMode === 'statues' ? 'overview' : 'statues');
      }
    },
    [attractMode, isAnimating, cameraMode, onClickStatue, onCameraModeChange],
  );

  // Resolve responsible right-wing locking Regime card on Padlock reject-lock click!
  const handleLockedHandCard = useCallback(
    (uid: string, validation: PlayValidation) => {
      const cardInst = state.hand.find((c) => c.uid === uid);
      let lockingRegimeInstanceId: string | null = null;
      if (cardInst && validation.reason === 'FORBIDDEN_BY_REGIME') {
        const cardTags = CARD_CATALOG[cardInst.cardId]?.tags ?? [];
        const culprit = state.playerOngoing.find((reg) =>
          reg.forbidTags.some((ft) => cardTags.includes(ft)),
        );
        if (culprit) {
          lockingRegimeInstanceId = culprit.instanceId;
          setLocalRegimeHighlight((prev) => ({
            instanceId: culprit.instanceId,
            nonce: (prev?.nonce ?? 0) + 1,
          }));
          if (highlightTimerRef.current !== null) {
            window.clearTimeout(highlightTimerRef.current);
          }
          highlightTimerRef.current = window.setTimeout(() => {
            highlightTimerRef.current = null;
            setLocalRegimeHighlight(null);
          }, 950);
        }
      }
      onClickLockedCard?.(uid, validation, lockingRegimeInstanceId);
    },
    [state.hand, state.playerOngoing, onClickLockedCard],
  );

  // Inscryption-style keyboard camera controls: W/ArrowUp -> Tabletop, S/ArrowDown -> Overview, Tab -> Toggle, Escape -> Exit Close-Up
  useEffect(() => {
    if (attractMode || !onCameraModeChange) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isAnimating) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Escape' && (cameraMode === 'statues' || cameraMode === 'trinity')) {
        onCameraModeChange('overview');
      } else if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') {
        if (cameraMode !== 'tabletop') onCameraModeChange('tabletop');
      } else if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') {
        if (cameraMode !== 'overview') onCameraModeChange('overview');
      } else if (e.key === 'Tab') {
        e.preventDefault();
        if (cameraMode === 'statues' || cameraMode === 'trinity') {
          onCameraModeChange('overview');
        } else {
          onCameraModeChange(cameraMode === 'overview' ? 'tabletop' : 'overview');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [attractMode, isAnimating, cameraMode, onCameraModeChange]);

  const previewUid = attractMode || isAnimating ? null : (hoveredCardUid ?? selectedCardUid);
  const previewVal = previewUid ? validations[previewUid] : null;
  const selectedVal = !attractMode && !isAnimating && selectedCardUid ? validations[selectedCardUid] : null;

  const costPreview = previewVal?.costPreview ?? {};
  const dangerStats = previewVal?.dangerStats ?? [];
  const hoverWillBreach = Boolean(previewVal?.willTriggerTrinityBreach);

  const alarmActive =
    state.stats.CT <= 25 ||
    state.stats.FS <= 25 ||
    state.stats.RO <= 25 ||
    (state.trinity.fixedFX && state.trinity.freeCapital && state.trinity.independentMP);

  const isTaunted = hasEnemyTaunt(state);

  // Merge V3.4 choreography with optional legacy effects gracefully
  const shakeTrigger = choreography?.shakeTrigger ?? null;
  const shakeNonce = effects?.shakeNonce ?? 0;
  const shockDimNonce = choreography?.shockDimNonce ?? 0;
  const trinityPulseNonce = choreography?.trinityPulseNonce ?? effects?.trinityPulseNonce ?? 0;
  const trinityShatterNonce = choreography?.trinityShatterNonce ?? effects?.trinityShatterNonce ?? 0;
  const bossAttackNonce = choreography?.bossAttackNonce ?? effects?.bossAttackNonce ?? 0;
  const bossCurseNonce = choreography?.bossCurseNonce ?? effects?.bossCurseNonce ?? 0;
  const bossDamageNonce = choreography?.bossDamageNonce ?? effects?.bossDamageNonce ?? 0;
  const stampTrigger = choreography?.stampTrigger ?? effects?.stampTrigger ?? null;
  const cardFlight = choreography?.cardFlight ?? effects?.cardFlight ?? null;
  const cardExit = choreography?.cardExit ?? null;
  const dustBurst = choreography?.dustBurst ?? effects?.dustBurst ?? null;
  const paperShatter = choreography?.paperShatter ?? effects?.paperShatter ?? null;

  const activeHighlightedRegimeId =
    externalRegimeHighlight ?? localRegimeHighlight?.instanceId ?? null;
  const activeHighlightedRegimeNonce = localRegimeHighlight?.nonce ?? (externalRegimeHighlight ? 1 : 0);

  const fallbackUI = (
    <WebGLFallback
      state={state}
      lang={lang}
      reason={contextLost ? 'WebGL Context Lost' : 'WebGL Unavailable'}
      hoveredCardUid={hoveredCardUid}
      selectedCardUid={selectedCardUid}
      validations={validations}
      onHoverCard={onHoverCard}
      onClickCard={onClickCard}
      onTargetEnemy={onTargetEnemy}
      onTargetBoss={onTargetBoss}
      onTargetShield={onTargetShield}
    />
  );

  useEffect(() => {
    setWebglReady(detectWebGLAvailable());
  }, []);

  const qualityCfg = getQualityConfig(graphicsSettings.quality);
  const frameloop: 'always' | 'demand' | 'never' = paused
    ? 'never'
    : graphicsSettings.fpsCap === 'unlimited'
      ? 'always'
      : 'demand';

  const handleWebGLContextLost = useCallback(() => {
    setContextLost(true);
  }, []);

  const handleWebGLContextRestored = useCallback(() => {
    setContextLost(false);
  }, []);

  if (!webglReady || contextLost) {
    return fallbackUI;
  }

  return (
    <CanvasErrorBoundary fallback={fallbackUI}>
      <div
        className="fixed inset-0 w-screen h-screen bg-[#0B0705]"
        data-testid="r3f-battlefield-canvas"
        data-quality={graphicsSettings.quality}
        data-fps-cap={String(graphicsSettings.fpsCap)}
        data-paused={paused ? 'true' : 'false'}
      >
        <Canvas
          key={qualityCfg.antialias ? 'canvas-aa-on' : 'canvas-aa-off'}
          frameloop={frameloop}
          shadows={qualityCfg.shadows}
          dpr={qualityCfg.dpr}
          camera={{ fov: 40, position: [0.0, 3.58, 10.05], near: 0.1, far: 78 }}
          gl={{
            antialias: qualityCfg.antialias,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 0.96,
          }}
        >
          <WebGLContextGuard
            onContextLost={handleWebGLContextLost}
            onContextRestored={handleWebGLContextRestored}
          />
          <FrameLoopController
            fpsCap={graphicsSettings.fpsCap}
            quality={graphicsSettings.quality}
            paused={paused}
          />

          <color attach="background" args={['#050404']} />
          <fog attach="fog" args={['#050404', 24.5, 48.0]} />

          <CameraRig
            attractMode={attractMode}
            clipboardOpen={clipboardOpen}
            cameraMode={cameraMode}
            cameraOverride={cameraOverride}
            tutorialFocusTarget={tutorialFocusTarget}
            targetingActive={Boolean(selectedCardUid)}
            isAnimating={isAnimating}
            reducedMotion={reducedMotion}
            parallaxLocked={parallaxLocked}
            quality={graphicsSettings.quality}
            shakeTrigger={shakeTrigger}
            shakeNonce={shakeNonce}
            shockDimNonce={shockDimNonce}
            trinityPulseNonce={trinityPulseNonce}
            ctHealth={state.stats.CT}
            alarmActive={alarmActive}
          />

          <Suspense fallback={null}>
            <DeskEnvironment
              minionPlaysLeft={state.minionPlaysLeft}
              policyPlaysLeft={state.policyPlaysLeft}
              cameraMode={cameraMode}
              canToggleCamera={!attractMode && !isAnimating && Boolean(onCameraModeChange)}
              onToggleCameraMode={toggleCameraMode}
              playerHqHit={choreography?.playerHqHit ?? null}
              projectedTurnEndNetDamage={
                attractMode ? undefined : state.enemyNextAction?.projectedTurnEndNetDamage
              }
            />

            <BlackMistBoss
              bossPower={state.boss.power}
              lang={lang}
              quality={graphicsSettings.quality}
              canTarget={Boolean(selectedVal?.canTargetBoss)}
              isTaunted={isTaunted}
              enemyNextAction={attractMode ? undefined : state.enemyNextAction}
              attackNonce={bossAttackNonce}
              curseNonce={bossCurseNonce}
              damageNonce={bossDamageNonce}
              loomNonce={choreography?.bossLoomNonce ?? 0}
              handSlam={choreography?.bossHandSlam ?? null}
              curseFling={choreography?.bossCurseFling ?? null}
              onTargetBoss={onTargetBoss}
              onInspectBoardCard={attractMode ? undefined : onInspectBoardCard}
            />

            <CrisisFlipBar3D
              bossPower={state.boss.power}
              targetP={state.boss.targetP}
              maxControlP={state.boss.maxControlP}
              stage={state.stage}
              subturn={state.subturn}
              canTargetBoss={Boolean(selectedVal?.canTargetBoss)}
              damageNonce={bossDamageNonce}
              onTargetBoss={onTargetBoss}
            />

            <TrinityPlaque3D
              trinity={state.trinity}
              breachStreak={state.trinityBreachStreak}
              hoverWillBreach={hoverWillBreach}
              shatterNonce={trinityShatterNonce}
              onHoverTrinity={attractMode ? () => {} : onHoverTrinity}
              onClickTrinity={attractMode ? () => {} : onClickTrinity}
            />

            <VitalPedestals
              stats={state.stats}
              costPreview={costPreview}
              dangerStats={dangerStats}
              statuePulse={choreography?.statuePulse ?? null}
              projectedTurnEndNetDamage={
                attractMode ? undefined : state.enemyNextAction?.projectedTurnEndNetDamage
              }
              onClickStatue={attractMode ? undefined : handleStatueClick}
            />

            <BattlefieldSlots
              enemyMinions={state.enemyMinions}
              playerMinions={state.playerMinions}
              playerOngoing={state.playerOngoing}
              enemyOngoing={state.enemyOngoing}
              lang={lang}
              validEnemyTargetIds={selectedVal?.validEnemyTargetIds ?? []}
              validShieldTargetIds={selectedVal?.validShieldTargetIds ?? []}
              minionLunge={choreography?.minionLunge ?? null}
              minionHit={choreography?.minionHit ?? null}
              ongoingPulse={choreography?.ongoingPulse ?? null}
              highlightedRegimeInstanceId={activeHighlightedRegimeId}
              highlightedRegimeNonce={activeHighlightedRegimeNonce}
              onTargetEnemy={onTargetEnemy}
              onTargetShield={onTargetShield}
              onInspectBoardCard={attractMode ? () => {} : onInspectBoardCard}
            />

            {!attractMode && (
              <HandArc3D
                hand={state.hand}
                lang={lang}
                cameraMode={cameraMode}
                clipboardOpen={clipboardOpen}
                isAnimating={isAnimating}
                hoveredUid={hoveredCardUid}
                selectedUid={selectedCardUid}
                validations={validations}
                suggestedCardIds={suggestedCardIds}
                onHoverCard={onHoverCard}
                onClickCard={onClickCard}
                onClickLockedCard={handleLockedHandCard}
                onPrepareCardOrigin={onPrepareCardOrigin}
              />
            )}

            <EnactedStamp3D trigger={stampTrigger} onImpact={onStampImpact} />

            <TutorialSpotlight3D focusTarget={attractMode ? null : tutorialFocusTarget} />

            <CardPlayFX3D
              lang={lang}
              flight={cardFlight}
              cardExit={cardExit}
              dustBurst={dustBurst}
              paperShatter={paperShatter}
              conduitArcs={choreography?.conduitArcs ?? []}
              shieldRipple={choreography?.shieldRipple ?? null}
              shieldFortify={choreography?.shieldFortify ?? null}
              floatingNumbers={choreography?.floatingNumbers ?? []}
              hitstopNonce={choreography?.hitstopNonce ?? 0}
              hitstopDurationMs={choreography?.hitstopDurationMs ?? 0}
            />

            <SceneReadyProbe onReady={handleSceneReady} />
          </Suspense>
        </Canvas>

        {curtainPhase !== 'gone' && <BattleLoadingCurtain phase={curtainPhase} lang={lang} />}
      </div>
    </CanvasErrorBoundary>
  );
};
