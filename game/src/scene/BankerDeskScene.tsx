import { audioDirector } from '../audio/AudioDirector';
import { EnemyExit3D } from './EnemyExit3D';
import { CurseExit3D, CurseCaption } from './CurseExit3D';
import type { PracticeView } from '../data/practiceDesk';
import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { warmOpeningCards } from './CardTextureCache';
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
import { CameraRig } from './CameraRig';
import { DeskEnvironment } from './DeskEnvironment';
import { BlackMistBoss } from './BlackMistBoss';
import { CrisisFlipBar3D } from './CrisisFlipBar3D';
import { EnemyHqUpcomingCards3D } from './EnemyHqUpcomingCards3D';
import { VitalPedestals } from './VitalPedestals';
import { BattlefieldSlots } from './BattlefieldSlots';
import { HandArc3D } from './HandArc3D';
import { TargetingArc3D, type HoveredTargetInfo } from './TargetingArc3D';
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
  bossAttackNonce: number;
  bossCurseNonce: number;
  bossDamageNonce: number;
  stampTrigger: StampTrigger | null;
  cardFlight: CardFlightTrigger | null;
  dustBurst: DustBurstTrigger | null;
  paperShatter: PaperShatterTrigger | null;
}

export interface BankerDeskSceneProps {
  practice?: PracticeView;
  state: GameState;
  lang: LanguageMode;
  attractMode?: boolean;
  /** True while loading/initializing stage so dials directly .set() without roll animation or ticks */
  silentInit?: boolean;
  /** Monotonic nonce bumped on explicit stage init/reset so dials snap cleanly */
  initNonce?: number;
  onReady?: () => void;
  /** True when right AP clipboard is slid open */
  clipboardOpen?: boolean;
  /** Manual Inscryption-style 4-view camera ('overview' | 'tabletop' | 'statues' | 'enemy_hq') */
  cameraMode?: ManualCameraView;
  /** Fires when user switches camera via desk edge, statue/HQ click, or W/S/Tab/Escape */
  onCameraModeChange?: (next: ManualCameraView) => void;
  /** Optional custom handler when clicking any 3D statue pedestal (defaults to opening 'statues' view) */
  onClickStatue?: (stat: StatKey) => void;
  /** Optional custom handler when clicking the 3D Enemy HQ instrument (defaults to opening 'enemy_hq' view) */
  onClickEnemyHq?: () => void;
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
  /** Number of enacted policies eligible for undo this turn (drives permanent rightmost Undo card) */
  undoableCount?: number;
  /** True while user is picking an enacted tabletop policy card to undo */
  undoSelecting?: boolean;
  onHoverCard: (uid: string | null) => void;
  onClickCard: (uid: string) => void;
  /** Fires when user clicks or drags up the permanent rightmost Undo card */
  onClickUndoCard?: () => void;
  /** Fires when user clicks a highlighted enacted policy / regime card on the desk in undoSelecting mode */
  onSelectUndoPolicy?: (playId: string) => void;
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
  onInspectBoardCard: (cardId: CardId | null, instanceId?: string | null) => void;
  onStampImpact?: () => void;
}

function detectWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    // This Three.js version requires WebGL 2. Release the probe before creating the real renderer.
    const gl = canvas.getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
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
  const savedElapsedRef = useRef(0);

  // Preserve monotonic clock.elapsedTime across R3F frameloop transitions (setFrameloop resets elapsedTime to 0)
  useFrame(({ clock: frameClock }, delta) => {
    const safeDelta = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), 0.05) : 0;
    if (!Number.isFinite(frameClock.elapsedTime) || frameClock.elapsedTime < savedElapsedRef.current) {
      frameClock.elapsedTime = savedElapsedRef.current + safeDelta;
    }
    savedElapsedRef.current = frameClock.elapsedTime;
  });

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

    // Prevent THREE.Clock.getDelta() from auto-calling clock.start() and resetting elapsedTime = 0
    clock.autoStart = false;

    if (paused) {
      if (clock.running) {
        clock.stop();
      }
      if (Number.isFinite(clock.elapsedTime) && clock.elapsedTime > savedElapsedRef.current) {
        savedElapsedRef.current = clock.elapsedTime;
      }
      clock.elapsedTime = savedElapsedRef.current;
      return;
    }

    // Resume Three.js clock without resetting elapsedTime or producing a giant background delta spike
    if (!Number.isFinite(clock.elapsedTime) || clock.elapsedTime < savedElapsedRef.current) {
      clock.elapsedTime = savedElapsedRef.current;
    } else {
      savedElapsedRef.current = clock.elapsedTime;
    }
    clock.oldTime = getNow();
    clock.running = true;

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

// Mounted inside Suspense. useFrame runs before drawing, so report on the following tick.
const SceneReadyProbe = ({ onReady }: { onReady: () => void }) => {
  const frame = useRef(0);
  useFrame(() => {
    if (frame.current < 2 && ++frame.current === 2) onReady();
  });
  return null;
};

const FallbackReady = ({ onReady }: { onReady: () => void }) => {
  useEffect(onReady, [onReady]);
  return null;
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
 * - 3-View Manual Camera (`overview` | tight `tabletop` | dedicated `statues`)
 *   + ALL 7 dynamic 1/2/3-Statue close-ups!
 * - Colossal >=5x Shadow Opponent looming beyond the far wooden edge
 * - Diagonal ornate low-plinth Left-Wing Statues (`CT`, `FS`, `RO`)
 * - Bright luminous Hand Fan with built-in Padlock reject-lock shake & locking-regime highlight
 * - Full V3.4 KARDS x Inscryption physical grammar & 4 rule-turning high-contrast moments
 */
export const BankerDeskScene: React.FC<BankerDeskSceneProps> = ({
  state,
  lang,
  practice,
  attractMode = false,
  silentInit = false,
  initNonce = 0,
  onReady,
  clipboardOpen = false,
  cameraMode = 'overview',
  onCameraModeChange,
  onClickStatue,
  onClickEnemyHq,
  cameraOverride = null,
  tutorialFocusTarget = null,
  isAnimating = false,
  sequencerSpeed = 1,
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
  undoableCount,
  undoSelecting = false,
  onHoverCard,
  onClickCard,
  onClickUndoCard,
  onSelectUndoPolicy,
  onClickLockedCard,
  onPrepareCardOrigin,
  onTargetEnemy,
  onTargetBoss,
  onTargetShield,
  onInspectBoardCard,
  onStampImpact,
}) => {
  const [webglReady] = useState(detectWebGLAvailable);
  const [contextLost, setContextLost] = useState(false);
  const [cardsReady, setCardsReady] = useState(false);
  const [localRegimeHighlight, setLocalRegimeHighlight] = useState<{
    instanceId: string;
    nonce: number;
  } | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const pointerDownRef = useRef<{ x: number; y: number; button: number }>({ x: 0, y: 0, button: 0 });
  const hoveredTargetRef = useRef<HoveredTargetInfo | null>(null);
  const handleHoverTarget = useCallback((target: HoveredTargetInfo | null) => {
    hoveredTargetRef.current = target;
  }, []);
  useEffect(() => {
    if (!selectedCardUid) {
      hoveredTargetRef.current = null;
    }
  }, [selectedCardUid]);
  const readyCallback = useRef(onReady);
  readyCallback.current = onReady;
  const ready = useRef(false);
  const [sceneReadyState, setSceneReadyState] = useState(false);
  const handleSceneReady = useCallback(() => {
    if (ready.current) return;
    ready.current = true;
    setSceneReadyState(true);
    readyCallback.current?.();
  }, []);

  const [lampOn, setLampOn] = useState(true);
  const pullChain = useCallback(() => {
    audioDirector.playFlipClick();
    setLampOn(v => !v);
  }, []);
  const openingState = useRef(state);
  useEffect(() => {
    if (!webglReady) return;
    let cancelled = false;
    void warmOpeningCards(openingState.current).then(() => {
      if (!cancelled) setCardsReady(true);
    });
    return () => { cancelled = true; };
  }, [webglReady]);

  useEffect(() => {
    if (paused || !webglReady || ready.current) return;
    // A hung request must never leave a player behind the loading screen.
    const timer = window.setTimeout(() => {
      if (!ready.current) setContextLost(true);
    }, 18000);
    return () => window.clearTimeout(timer);
  }, [paused, webglReady]);

  useEffect(() => () => {
    if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
  }, []);

  const toggleCameraMode = useCallback(() => {
    if (attractMode || isAnimating || !onCameraModeChange) return;
    if (cameraMode === 'statues' || cameraMode === 'enemy_hq') {
      onCameraModeChange('overview');
      return;
    }
    onCameraModeChange(cameraMode === 'overview' ? 'tabletop' : 'overview');
  }, [attractMode, isAnimating, cameraMode, onCameraModeChange]);

  // Clicking a statue outside 'statues' view silently enters 'statues' close-up (inspection SFX is strictly gated to 3 rapid clicks inside 'statues' view)
  const handleStatueClick = useCallback(
    (stat: StatKey) => {
      if (attractMode || isAnimating || cameraMode === 'statues') return;
      if (onClickStatue) {
        onClickStatue(stat);
      } else {
        onCameraModeChange?.('statues');
      }
    },
    [attractMode, isAnimating, cameraMode, onClickStatue, onCameraModeChange],
  );

  // Clicking Enemy HQ instrument outside 'enemy_hq' view enters dedicated Enemy HQ & upcoming-cards close-up
  const handleInspectEnemyHq = useCallback(() => {
    if (attractMode || isAnimating || cameraMode === 'enemy_hq') return;
    if (onClickEnemyHq) {
      onClickEnemyHq();
    } else {
      onCameraModeChange?.('enemy_hq');
    }
  }, [attractMode, isAnimating, cameraMode, onClickEnemyHq, onCameraModeChange]);

  // Exiting close-up views ('statues' or 'enemy_hq') happens on any non-drag primary click outside the subject
  const handleCanvasPointerMissed = useCallback(
    (e: MouseEvent) => {
      if (
        (cameraMode !== 'statues' && cameraMode !== 'enemy_hq') ||
        attractMode ||
        isAnimating ||
        !onCameraModeChange
      ) {
        return;
      }
      if (e.button !== 0) return;
      if (!(e.target instanceof HTMLCanvasElement)) return;
      const down = pointerDownRef.current;
      if (down.button !== 0) return;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) >= 6) return;
      onCameraModeChange('overview');
    },
    [cameraMode, attractMode, isAnimating, onCameraModeChange],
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
      if (isAnimating || e.defaultPrevented || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const target = e.target as HTMLElement | null;
      if (e.key === 'Tab' && target?.closest('button, a, [role="tab"]')) return;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Escape' && (cameraMode === 'statues' || cameraMode === 'enemy_hq')) {
        onCameraModeChange('overview');
      } else if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') {
        if (cameraMode !== 'tabletop') onCameraModeChange('tabletop');
      } else if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') {
        if (cameraMode !== 'overview') onCameraModeChange('overview');
      } else if (e.key === 'Tab') {
        e.preventDefault();
        if (cameraMode === 'statues' || cameraMode === 'enemy_hq') {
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

  // Merge V3.4 choreography with optional legacy effects gracefully
  const shakeTrigger = choreography?.shakeTrigger ?? null;
  const shakeNonce = effects?.shakeNonce ?? 0;
  const shockDimNonce = choreography?.shockDimNonce ?? 0;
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
  const sceneResetKey = `${state.country}-${state.mode}-${state.stage}-${practice?.lesson ?? 0}-${initNonce}-${attractMode ? 'attract' : 'play'}-${choreography?.dialSnapNonce ?? 0}`;

  const curseExit = choreography?.curseExit;
  const curseCaption = curseExit && <CurseCaption effect={curseExit} lang={lang} practice={practice}/>;
  const fallbackUI = (
    <>
      <FallbackReady onReady={handleSceneReady} />
      {curseCaption}
      <WebGLFallback
        practice={practice}
        state={state}
        lang={lang}
        reason={contextLost ? 'WebGL Context Lost' : 'WebGL Unavailable'}
        isAnimating={isAnimating}
        hoveredCardUid={hoveredCardUid}
        selectedCardUid={selectedCardUid}
        validations={validations}
        undoableCount={undoableCount ?? state.turnUndoablePlayIds?.length ?? 0}
        undoSelecting={undoSelecting}
        highlightedRegimeInstanceId={activeHighlightedRegimeId}
        onHoverCard={onHoverCard}
        onClickCard={onClickCard}
        onClickUndoCard={onClickUndoCard}
        onSelectUndoPolicy={onSelectUndoPolicy}
        onClickLockedCard={handleLockedHandCard}
        onTargetEnemy={onTargetEnemy}
        onTargetBoss={onTargetBoss}
        onTargetShield={onTargetShield}
        onInspectBoardCard={attractMode ? undefined : onInspectBoardCard}
      />
    </>
  );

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
        onPointerDown={(e) => {
          pointerDownRef.current = { x: e.clientX, y: e.clientY, button: e.button };
        }}
      >
        <Canvas
          key={qualityCfg.antialias ? 'canvas-aa-on' : 'canvas-aa-off'}
          frameloop={frameloop}
          shadows={qualityCfg.shadows}
          dpr={qualityCfg.dpr}
          camera={{ fov: 40, position: [0.0, 3.58, 10.05], near: 0.1, far: 78 }}
          onPointerMissed={handleCanvasPointerMissed}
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

          <color attach="background" args={['#040507']} />
          <fog attach="fog" args={['#040507', 20.0, 39.0]} />

          <CameraRig lampOn={lampOn}
            attractMode={attractMode}
            outcome={state.outcome}
            cameraMode={cameraMode}
            cameraOverride={cameraOverride}
            tutorialFocusTarget={tutorialFocusTarget}
            targetingActive={Boolean(selectedCardUid) || Boolean(undoSelecting)}
            isAnimating={isAnimating}
            reducedMotion={reducedMotion}
            parallaxLocked={parallaxLocked}
            quality={graphicsSettings.quality}
            shakeTrigger={shakeTrigger}
            shakeNonce={shakeNonce}
            shockDimNonce={shockDimNonce}
          />

          <Suspense fallback={null}>
            <DeskEnvironment lampOn={lampOn} onPull={attractMode || isAnimating || paused ? undefined : pullChain}
              hideUnitLamp={practice !== undefined && practice.lesson < 3}
              country={state.country}
              lang={lang}
              refundLamp={choreography?.refundLamp}
              minionPlaysLeft={state.minionPlaysLeft}
              policyPlaysLeft={state.policyPlaysLeft}
              stagedPolicyCards={state.stagedPolicyCards ?? []}
              turnPlayerStatCons={state.turnPlayerStatCons}
              turnPlayerStatGains={state.turnPlayerStatGains}
              undoSelecting={undoSelecting}
              cameraMode={cameraMode}
              canToggleCamera={!attractMode && !isAnimating && Boolean(onCameraModeChange)}
              onToggleCameraMode={toggleCameraMode}
              playerHqHit={choreography?.playerHqHit ?? null}
              projectedTurnEndNetDamage={
                attractMode || cameraOverride === 'policy_refund' ? undefined : state.enemyNextAction?.projectedTurnEndNetDamage
              }
            />

            <BlackMistBoss
              bossPower={state.boss.power}
              outcome={state.outcome}
              lang={lang}
              quality={graphicsSettings.quality}
              canTarget={Boolean(selectedVal?.canTargetBoss)}
              shattered={state.boss.power <= 0}
              reducedMotion={reducedMotion}
              practice={practice}
              enemyNextAction={attractMode || practice?.resolving ? undefined : state.enemyNextAction}
              hidePreviewCard={cameraMode === 'enemy_hq' || cameraOverride === 'enemy_hq_closeup'}
              attackNonce={bossAttackNonce}
              curseNonce={bossCurseNonce}
              damageNonce={bossDamageNonce}
              loomNonce={choreography?.bossLoomNonce ?? 0}
              handSlam={choreography?.bossHandSlam ?? null}
              handSlamWave={choreography?.bossHandSlamWave ?? null}
              curseFling={choreography?.bossCurseFling ?? null}
              onTargetBoss={onTargetBoss}
              onInspectBoardCard={attractMode ? undefined : onInspectBoardCard}
            />

            {(!practice || practice.lesson === 3) && (
            <CrisisFlipBar3D
              bossPower={state.boss.power}
              targetP={state.boss.targetP}
              maxControlP={state.boss.maxControlP}
              stage={state.stage}
              subturn={state.subturn}
              canTargetBoss={Boolean(selectedVal?.canTargetBoss)}
              shattered={state.boss.power <= 0}
              reducedMotion={reducedMotion}
              sequencerSpeed={sequencerSpeed}
              damageNonce={bossDamageNonce}
              flapTrigger={choreography?.enemyHqFlap ?? null}
              nixieTrigger={choreography?.enemyHqNixie ?? null}
              silentInit={silentInit || attractMode || !sceneReadyState}
              silentResetKey={`${state.country}-${state.mode}-${state.stage}-${practice?.lesson ?? 0}-${initNonce}-${attractMode ? 'attract' : 'play'}-${choreography?.dialSnapNonce ?? 0}`}
              isEnemyHqView={cameraMode === 'enemy_hq'}
              onInspectEnemyHq={attractMode || isAnimating ? undefined : handleInspectEnemyHq}
              deferMidTurnFlap={!attractMode}
              turnStartBossPower={choreography?.enemyHqTurnStartPower ?? state.boss.power}
              onTargetBoss={onTargetBoss}
              onHoverTarget={handleHoverTarget}
            />
            )}

            {/* Upcoming Enemy Cards Archival Showcase floating cleanly above the Enemy HQ during manual close-up */}
            {cameraMode === 'enemy_hq' &&
              !attractMode &&
              !cameraOverride &&
              !tutorialFocusTarget &&
              (!practice || practice.lesson === 3) && (
                <EnemyHqUpcomingCards3D
                  nextWave={
                    practice
                      ? []
                      : state.nextEnemyWavePreview && state.nextEnemyWavePreview.length > 0
                        ? state.nextEnemyWavePreview
                        : (state.enemyNextAction?.nextEnemyWave ?? [])
                  }
                  enemyNextAction={practice?.resolving ? undefined : state.enemyNextAction}
                  subturn={state.subturn}
                  shattered={state.boss.power <= 0}
                  lang={lang}
                  practice={practice}
                  reducedMotion={reducedMotion}
                  onInspectBoardCard={onInspectBoardCard}
                />
              )}

            {/* Invisible desk-level blank-area click catcher strictly in close-up views (statues/Enemy HQ/cards sit above & stopPropagation) */}
            {(cameraMode === 'statues' || cameraMode === 'enemy_hq') &&
              !attractMode &&
              !isAnimating &&
              onCameraModeChange && (
              <mesh
                position={[0, 0.008, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
                onClick={(e) => {
                  if (e.delta < 6) {
                    e.stopPropagation();
                    onCameraModeChange('overview');
                  }
                }}
              >
                <planeGeometry args={[28, 28]} />
                <meshBasicMaterial visible={false} side={THREE.DoubleSide} />
              </mesh>
            )}

            <VitalPedestals
              visibleStats={practice?.visibleStats}
              stats={state.stats}
              costPreview={costPreview}
              dangerStats={dangerStats}
              statuePulse={choreography?.statuePulse ?? null}
              statuePulses={choreography?.statuePulses ?? null}
              projectedTurnEndNetDamage={
                attractMode ? undefined : state.enemyNextAction?.projectedTurnEndNetDamage
              }
              reducedMotion={reducedMotion}
              sequencerSpeed={sequencerSpeed}
              dialMode={choreography?.dialMode ?? 'silent_quick'}
              isStatuesView={cameraMode === 'statues'}
              silentInit={silentInit || attractMode || !sceneReadyState}
              silentResetKey={`${state.country}-${state.mode}-${state.stage}-${practice?.lesson ?? 0}-${initNonce}-${attractMode ? 'attract' : 'play'}-${choreography?.dialSnapNonce ?? 0}`}
              onClickStatue={attractMode ? undefined : handleStatueClick}
            />

            <BattlefieldSlots
              practice={practice}
              enemyMinions={state.enemyMinions}
              playerMinions={state.playerMinions}
              playerOngoing={state.playerOngoing}
              enemyOngoing={state.enemyOngoing}
              stagedPolicyCards={state.stagedPolicyCards ?? []}
              undoSelecting={undoSelecting}
              statuesView={cameraMode === 'statues' || cameraMode === 'enemy_hq'}
              lang={lang}
              validEnemyTargetIds={selectedVal?.validEnemyTargetIds ?? []}
              validShieldTargetIds={selectedVal?.validShieldTargetIds ?? []}
              minionLunge={choreography?.minionLunge ?? null}
              minionHit={choreography?.minionHit ?? null}
              minionIncapacitate={choreography?.minionIncapacitate ?? null}
              ongoingPulse={choreography?.ongoingPulse ?? null}
              cardActivations={choreography?.cardActivations ?? []}
              stagedPolicyVanish={choreography?.stagedPolicyVanish ?? null}
              reducedMotion={reducedMotion}
              sceneResetKey={sceneResetKey}
              enemySpotlight={choreography?.enemySpotlight ?? null}
              highlightedRegimeInstanceId={activeHighlightedRegimeId}
              highlightedRegimeNonce={activeHighlightedRegimeNonce}
              onTargetEnemy={onTargetEnemy}
              onTargetShield={onTargetShield}
              onSelectUndoPolicy={onSelectUndoPolicy}
              onHoverTarget={handleHoverTarget}
              onInspectBoardCard={attractMode ? () => {} : onInspectBoardCard}
            />

            {!attractMode && (
              <HandArc3D
                practice={practice}
                hand={state.hand}
                lang={lang}
                cameraMode={cameraMode}
                clipboardOpen={clipboardOpen}
                isAnimating={isAnimating}
                hoveredUid={hoveredCardUid}
                selectedUid={selectedCardUid}
                reducedMotion={reducedMotion}
                validations={validations}
                suggestedCardIds={suggestedCardIds}
                undoableCount={undoableCount ?? state.turnUndoablePlayIds?.length ?? 0}
                undoSelecting={undoSelecting}
                onHoverCard={onHoverCard}
                onClickCard={onClickCard}
                onClickUndoCard={onClickUndoCard}
                onClickLockedCard={handleLockedHandCard}
                onPrepareCardOrigin={onPrepareCardOrigin}
              />
            )}

            {!attractMode && (
              <TargetingArc3D
                active={Boolean(selectedCardUid) && !isAnimating}
                hoveredTargetRef={hoveredTargetRef}
                defaultHostile={
                  Boolean(
                    selectedVal &&
                      ((selectedVal.validEnemyTargetIds?.length ?? 0) > 0 ||
                        selectedVal.canTargetBoss),
                  )
                }
                reducedMotion={reducedMotion}
              />
            )}

            <EnactedStamp3D trigger={stampTrigger} onImpact={onStampImpact} />

            <TutorialSpotlight3D focusTarget={attractMode ? null : tutorialFocusTarget} />

            <CardPlayFX3D
              practice={practice}
              lang={lang}
              flight={cardFlight}
              cardExit={cardExit}
              dustBurst={dustBurst}
              paperShatter={paperShatter}
              conduitArcs={choreography?.conduitArcs ?? []}
              shieldRipple={choreography?.shieldRipple ?? null}
              shieldFortify={choreography?.shieldFortify ?? null}
              cardActivations={choreography?.cardActivations ?? []}
              floatingNumbers={choreography?.floatingNumbers ?? []}
              reducedMotion={reducedMotion}
              sceneResetKey={sceneResetKey}
              hitstopNonce={choreography?.hitstopNonce ?? 0}
              hitstopDurationMs={choreography?.hitstopDurationMs ?? 0}
            />

            {choreography?.enemyExit && (
              <EnemyExit3D
                key={`${choreography.enemyExit.nonce ?? 0}_${choreography.enemyExit.instanceId}`}
                effect={choreography.enemyExit}
                lang={lang}
                practice={practice}
                reducedMotion={reducedMotion}
              />
            )}
            {curseExit && <CurseExit3D key={curseExit.nonce} effect={curseExit}
              lang={lang} practice={practice} reducedMotion={reducedMotion} />}
            {cardsReady && <SceneReadyProbe onReady={handleSceneReady} />}
          </Suspense>
        </Canvas>
        {curseCaption}
        {choreography?.refundLamp && <div role="status" data-testid="policy-refund"
          className="absolute rounded-sm border border-[#ae8f56] bg-[#172224] px-6 py-2 top-[19%] left-1/2 -translate-x-1/2 pointer-events-none font-songti text-2xl font-bold text-[#ffe1a0]"
          style={{textShadow:'0 2px 4px #140a00,0 0 14px #321501'}}>
          {lang==='en'?'Policy action +1':'政策行动 +1'}　{choreography.refundLamp} / 3
        </div>}
      </div>
    </CanvasErrorBoundary>
  );
};
