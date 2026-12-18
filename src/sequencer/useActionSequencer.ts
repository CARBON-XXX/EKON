import { useCallback, useEffect, useRef, useState } from 'react';
import type { APChartTab, CardId, GameState, LanguageMode } from '../engine/types';
import { ANCHOR_POSITIONS } from '../scene/spatialAnchors';
import { compileChoreographyBeats } from './beatCompiler';
import {
  createInitialChoreographyState,
  type BeatRuntimeContext,
  type BeatTimingSnapshot,
  type CameraPresetId,
  type ChoreographyBeat,
  type ChoreographyBeatKind,
  type ConduitStyle,
  type FloatingNumberTone,
  type ManualCameraView,
  type SceneChoreographyState,
  type SequencerSpeed,
} from './types';

export interface UseActionSequencerOptions {
  truthState: GameState;
  /** Disable sequencer playback while on home screen / attract mode */
  enabled?: boolean;
  /** Pause all pending beat & transient FX timers cleanly when tabbed away */
  paused?: boolean;
  /** Active display language for localized 3D floating delta text */
  lang?: LanguageMode;
  reducedMotion?: boolean;
  initialSpeed?: SequencerSpeed;
  /** Fires when a card's macro shift commits (for right-side AP board highlight pulse) */
  onApCommitFlash?: (tab: APChartTab, cardId?: CardId) => void;
  /** Fires after a full End-Turn enemy/ongoing resolution finishes so camera can return to overview */
  onTurnSequenceComplete?: (recommendedView: ManualCameraView) => void;
  /** Fires when sequencer begins a player-play or turn-resolution beat chain */
  onSequenceStart?: (kind: 'play' | 'turn') => void;
}

export interface UseActionSequencerResult {
  presentedState: GameState;
  choreography: SceneChoreographyState;
  cameraOverride: CameraPresetId | null;
  isAnimating: boolean;
  activeBeatKind: ChoreographyBeatKind | null;
  speed: SequencerSpeed;
  setSpeed: (s: SequencerSpeed) => void;
  skipAll: () => void;
  recordHandOrigin: (pos: [number, number, number]) => void;
  handleStampImpact: () => void;
}

interface PausableTimerEntry {
  id: number;
  group: 'sequence' | 'transient';
  fn: () => void;
  remainingMs: number;
  startedAt: number | null;
  timerId: number | null;
}

const WATCHDOG_TIMEOUT_MS = 16500;
/** Guaranteed >= 250ms animation buffers so visual events never blur together */
const LEAD_IN_BUFFER_MS = 280;
const BETWEEN_BEAT_BUFFER_MS = 260;
const FINAL_SETTLE_BUFFER_MS = 320;

function getLastEventSeq(state: GameState): number {
  if (state.lastEvents.length === 0) return state.eventSeq ?? 0;
  return state.lastEvents[state.lastEvents.length - 1].seq;
}

/**
 * V3.4 Master Action Sequencer:
 * - Decouples instant engine `truthState` from step-by-step `presentedState`.
 * - Passes speed-scaled `durationMs` & `impactRatio` into every 3D beat for exact 1-frame AV sync.
 * - Eliminates duplicate stamp audio/shake triggers (handled cleanly inside beat.onImpact).
 * - Guarantees >= 250ms buffers, clean trigger teardown on settle/remount, and watchdog anti-soft-lock.
 */
export function useActionSequencer({
  truthState,
  enabled = true,
  paused = false,
  lang = 'bilingual',
  reducedMotion = false,
  initialSpeed = 1,
  onApCommitFlash,
  onTurnSequenceComplete,
  onSequenceStart,
}: UseActionSequencerOptions): UseActionSequencerResult {
  const [presentedState, setPresentedState] = useState<GameState>(truthState);
  const [isAnimating, setIsAnimating] = useState(false);
  const [activeBeatKind, setActiveBeatKind] = useState<ChoreographyBeatKind | null>(null);
  const [cameraOverride, setCameraOverride] = useState<CameraPresetId | null>(null);
  const [speed, setSpeed] = useState<SequencerSpeed>(initialSpeed);
  const [choreography, setChoreography] = useState<SceneChoreographyState>(() =>
    createInitialChoreographyState(),
  );

  const prevTruthRef = useRef<GameState>(truthState);
  const latestTruthRef = useRef<GameState>(truthState);
  const prevEnabledRef = useRef<boolean>(enabled);
  const lastConsumedSeqRef = useRef<number>(getLastEventSeq(truthState));
  const lastHandOriginRef = useRef<[number, number, number]>(ANCHOR_POSITIONS.defaultHandOrigin);
  const speedRef = useRef<SequencerSpeed>(speed);
  speedRef.current = speed;
  const langRef = useRef<LanguageMode>(lang);
  langRef.current = lang;

  const activeBeatTimingRef = useRef<BeatTimingSnapshot>({
    durationMs: 650,
    impactRatio: 0.56,
    speed: initialSpeed,
  });

  const callbacksRef = useRef({ onApCommitFlash, onTurnSequenceComplete, onSequenceStart });
  callbacksRef.current = { onApCommitFlash, onTurnSequenceComplete, onSequenceStart };

  const pausableTimersRef = useRef<Map<number, PausableTimerEntry>>(new Map());
  const timerSeqRef = useRef(0);
  const pausedRef = useRef<boolean>(paused);
  const runIdRef = useRef(0);
  const uniqueIdRef = useRef(0);

  const armTimerEntry = useCallback((entry: PausableTimerEntry) => {
    if (entry.timerId !== null) {
      window.clearTimeout(entry.timerId);
      entry.timerId = null;
    }
    entry.startedAt = performance.now();
    entry.timerId = window.setTimeout(() => {
      entry.timerId = null;
      entry.startedAt = null;
      pausableTimersRef.current.delete(entry.id);
      entry.fn();
    }, Math.max(0, entry.remainingMs));
  }, []);

  const clearTimerGroup = useCallback((group?: 'sequence' | 'transient') => {
    for (const [id, entry] of Array.from(pausableTimersRef.current.entries())) {
      if (group && entry.group !== group) continue;
      if (entry.timerId !== null) {
        window.clearTimeout(entry.timerId);
        entry.timerId = null;
      }
      entry.startedAt = null;
      pausableTimersRef.current.delete(id);
    }
  }, []);

  const clearAllTimers = useCallback(() => {
    clearTimerGroup();
  }, [clearTimerGroup]);

  const clearSequenceTimers = useCallback(() => {
    clearTimerGroup('sequence');
  }, [clearTimerGroup]);

  const scheduleTimer = useCallback(
    (fn: () => void, ms: number, group: 'sequence' | 'transient' = 'sequence') => {
      const id = ++timerSeqRef.current;
      const entry: PausableTimerEntry = {
        id,
        group,
        fn,
        remainingMs: Math.max(0, ms),
        startedAt: null,
        timerId: null,
      };
      pausableTimersRef.current.set(id, entry);
      if (!pausedRef.current) {
        armTimerEntry(entry);
      }
      return id;
    },
    [armTimerEntry],
  );

  // Freeze/resume every active beat, watchdog, floating-number, and conduit cleanup timer on background pause
  useEffect(() => {
    const prevPaused = pausedRef.current;
    pausedRef.current = paused;
    if (prevPaused === paused) return;

    if (paused) {
      const now = performance.now();
      for (const entry of pausableTimersRef.current.values()) {
        if (entry.timerId !== null) {
          window.clearTimeout(entry.timerId);
          entry.timerId = null;
          const elapsed = entry.startedAt !== null ? Math.max(0, now - entry.startedAt) : 0;
          entry.remainingMs = Math.max(0, entry.remainingMs - elapsed);
          entry.startedAt = null;
        }
      }
    } else {
      for (const entry of Array.from(pausableTimersRef.current.values())) {
        if (entry.timerId === null) {
          armTimerEntry(entry);
        }
      }
    }
  }, [paused, armTimerEntry]);

  const runtimeCtxRef = useRef<BeatRuntimeContext | null>(null);
  if (!runtimeCtxRef.current) {
    runtimeCtxRef.current = {
      updateChoreography: (updater) => setChoreography(updater),
      emitFloatingNumber: (pos, text, tone: FloatingNumberTone) => {
        const id = `fn_${++uniqueIdRef.current}`;
        const createdAt = performance.now();
        setChoreography((prev) => ({
          ...prev,
          floatingNumbers: [...prev.floatingNumbers.slice(-7), { id, pos, text, tone, createdAt }],
        }));
        scheduleTimer(
          () => {
            setChoreography((prev) => ({
              ...prev,
              floatingNumbers: prev.floatingNumbers.filter((f) => f.id !== id),
            }));
          },
          1250,
          'transient',
        );
      },
      emitConduit: (from, to, colorA, colorB, durationMs, style: ConduitStyle) => {
        const id = `arc_${++uniqueIdRef.current}`;
        const nonce = uniqueIdRef.current;
        const scaledDur = Math.max(180, Math.round(durationMs / speedRef.current));
        setChoreography((prev) => ({
          ...prev,
          conduitArcs: [
            ...prev.conduitArcs.slice(-4),
            { id, nonce, from, to, colorA, colorB, durationMs: scaledDur, style },
          ],
        }));
        scheduleTimer(
          () => {
            setChoreography((prev) => ({
              ...prev,
              conduitArcs: prev.conduitArcs.filter((a) => a.id !== id),
            }));
          },
          scaledDur + 180,
          'transient',
        );
      },
      triggerShake: (amp, durationMs, fovPunchDeg) => {
        setChoreography((prev) => ({
          ...prev,
          shakeTrigger: {
            nonce: (prev.shakeTrigger?.nonce ?? 0) + 1,
            amp,
            durationMs,
            fovPunchDeg,
          },
        }));
      },
      triggerHitstop: (ms) => {
        setChoreography((prev) => ({
          ...prev,
          hitstopNonce: prev.hitstopNonce + 1,
          hitstopDurationMs: ms,
        }));
      },
      fireApCommitFlash: (tab, cardId) => {
        callbacksRef.current.onApCommitFlash?.(tab, cardId);
      },
      getBeatTiming: () => activeBeatTimingRef.current,
    };
  }

  const clearTransientChoreography = useCallback(() => {
    setChoreography(createInitialChoreographyState());
  }, []);

  const skipAll = useCallback(() => {
    runIdRef.current += 1;
    clearAllTimers();
    clearTransientChoreography();
    setPresentedState(latestTruthRef.current);
    setIsAnimating(false);
    setActiveBeatKind(null);
    setCameraOverride(null);
  }, [clearAllTimers, clearTransientChoreography]);

  const recordHandOrigin = useCallback((pos: [number, number, number]) => {
    lastHandOriginRef.current = pos;
  }, []);

  /**
   * V3.4 P0-1 Fix: Stamp impact audio & camera shake are now triggered EXCLUSIVELY once
   * inside beat.onImpact at the exact frame `EnactedStamp3D` lands (zero double-slam!).
   */
  const handleStampImpact = useCallback(() => {
    // Intentionally kept as backward-compatible no-op hook so audio/shake never double-fire.
  }, []);

  useEffect(() => {
    latestTruthRef.current = truthState;
    const prevTruth = prevTruthRef.current;
    const currentSeq = getLastEventSeq(truthState);

    // Immediate snap when disabled (home screen), re-entering from Home (!prevEnabled && enabled),
    // fresh stage init, mode reset, or seq rewind
    const justEnabled = !prevEnabledRef.current && enabled;
    prevEnabledRef.current = enabled;

    const isFreshInitOrJump =
      !enabled ||
      justEnabled ||
      truthState.stage !== prevTruth.stage ||
      currentSeq <= lastConsumedSeqRef.current ||
      (truthState.subturn === 1 &&
        truthState.lastEvents.some((e) => e.type === 'TURN_STARTED') &&
        prevTruth.subturn === 1 &&
        prevTruth.hand.length > 0 &&
        !truthState.lastEvents.some((e) => e.type === 'CARD_PLAYED'));

    if (isFreshInitOrJump) {
      runIdRef.current += 1;
      clearAllTimers();
      clearTransientChoreography();
      prevTruthRef.current = truthState;
      lastConsumedSeqRef.current = currentSeq;
      setPresentedState(truthState);
      setIsAnimating(false);
      setActiveBeatKind(null);
      setCameraOverride(null);
      return;
    }

    const newEvents = truthState.lastEvents.filter((e) => e.seq > lastConsumedSeqRef.current);
    prevTruthRef.current = truthState;
    lastConsumedSeqRef.current = currentSeq;

    if (newEvents.length === 0) {
      setPresentedState(truthState);
      return;
    }

    // Compile causality beats from preState -> truthState
    const compiled = compileChoreographyBeats(
      prevTruth,
      truthState,
      newEvents,
      lastHandOriginRef.current,
      reducedMotion,
      langRef.current,
    );

    if (compiled.beats.length === 0) {
      setPresentedState(truthState);
      setIsAnimating(false);
      setCameraOverride(null);
      return;
    }

    // Cancel any prior in-flight sequence timers and launch new sequence
    runIdRef.current += 1;
    const myRunId = runIdRef.current;
    clearSequenceTimers();

    setPresentedState(compiled.initialPresented);
    setIsAnimating(true);
    callbacksRef.current.onSequenceStart?.(compiled.isTurnSequence ? 'turn' : 'play');

    const ctx = runtimeCtxRef.current!;
    const speedDiv = speedRef.current;

    const finishSequence = () => {
      if (runIdRef.current !== myRunId) return;
      clearSequenceTimers();
      setChoreography((prev) => ({
        ...prev,
        stampTrigger: null,
        cardFlight: null,
        cardExit: null,
        dustBurst: null,
        paperShatter: null,
        shieldRipple: null,
        shieldFortify: null,
        playerHqHit: null,
        bossHandSlam: null,
        bossCurseFling: null,
        minionLunge: null,
        minionHit: null,
        ongoingPulse: null,
      }));
      setPresentedState(latestTruthRef.current);
      setIsAnimating(false);
      setActiveBeatKind(null);
      setCameraOverride(null);
      if (compiled.hasTurnStarted && latestTruthRef.current.outcome === 'ongoing') {
        callbacksRef.current.onTurnSequenceComplete?.('overview');
      }
    };

    const runBeat = (idx: number) => {
      if (runIdRef.current !== myRunId) return;
      if (idx >= compiled.beats.length) {
        const finalSettle = Math.max(250, Math.round(FINAL_SETTLE_BUFFER_MS / speedDiv));
        scheduleTimer(finishSequence, finalSettle);
        return;
      }

      const beat: ChoreographyBeat = compiled.beats[idx];
      const scaledDuration = Math.max(300, Math.round(beat.durationMs / speedDiv));
      const preDelay =
        idx === 0
          ? Math.max(250, Math.round(LEAD_IN_BUFFER_MS / speedDiv))
          : Math.max(250, Math.round(BETWEEN_BEAT_BUFFER_MS / speedDiv));
      const impactDelay = preDelay + Math.round(scaledDuration * beat.impactRatio);

      setActiveBeatKind(beat.kind);
      // Sequencer overrides use dedicated choreography presets (`action_demo`, `boss_loom`, `statue_*`, `trinity_focus`)
      // and release cleanly back to the user's selected manual view (`overview` / top-down `tabletop`) on settle.
      if (beat.cameraHint) {
        setCameraOverride(beat.cameraHint);
      }

      // Start action after deliberate pre-beat buffer so camera & player eye settle cleanly
      scheduleTimer(() => {
        if (runIdRef.current !== myRunId) return;
        activeBeatTimingRef.current = {
          durationMs: scaledDuration,
          impactRatio: beat.impactRatio,
          speed: speedDiv,
        };
        beat.onStart?.(ctx);
      }, preDelay);

      scheduleTimer(() => {
        if (runIdRef.current !== myRunId) return;
        if (beat.applyToPresented) {
          const patchFn = beat.applyToPresented;
          setPresentedState((prev) => patchFn(prev, latestTruthRef.current));
        }
        beat.onImpact?.(ctx);
      }, impactDelay);

      scheduleTimer(() => {
        if (runIdRef.current !== myRunId) return;
        runBeat(idx + 1);
      }, preDelay + scaledDuration);
    };

    // Watchdog anti-soft-lock guarantee
    scheduleTimer(finishSequence, WATCHDOG_TIMEOUT_MS);

    runBeat(0);
  }, [
    truthState,
    enabled,
    reducedMotion,
    clearAllTimers,
    clearSequenceTimers,
    clearTransientChoreography,
    scheduleTimer,
  ]);

  // Space / Escape fast-forward shortcut while animating
  useEffect(() => {
    if (!isAnimating || paused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Escape') {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
        e.preventDefault();
        skipAll();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isAnimating, paused, skipAll]);

  useEffect(() => clearAllTimers, [clearAllTimers]);

  return {
    presentedState,
    choreography,
    cameraOverride,
    isAnimating,
    activeBeatKind,
    speed,
    setSpeed,
    skipAll,
    recordHandOrigin,
    handleStampImpact,
  };
}
