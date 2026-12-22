import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Undo2 } from 'lucide-react';
import {
  getStageConfig,
  CARD_CATALOG,
  CORRALITO_GATE_TOKEN,
  computeCarryOverPreview,
  createInitialState,
  gameReducer,
  getSubturnBriefing,
  previewCardPlay,
  validatePlayCard,
} from './engine';
import type {
  APChartTab,
  APPreviewProjection,
  CardId,
  CountryId,
  LanguageMode,
  PlayTargetSelection,
  PlayValidation,
  StageNumber,
  StatKey,
  TransitionChoice,
} from './engine/types';
import { audioDirector, installInterfaceAudio, type AudioMode } from './audio/AudioDirector';
import { EntryScreen, SceneBoundary } from './components/EntryScreen';
import { COUNTRY_SCENARIOS, getCountryScenario } from './data/scenarios';
import { useActionSequencer, type ManualCameraView } from './sequencer';
import { ExhibitHome } from './components/ExhibitHome';
import { CountrySelectView } from './components/CountrySelectView';
import {
  APClipboard,
  resolveAffectedChartTarget,
  type ClipboardTab,
  type LinkedCardMeta,
  type MacroDualFocus,
} from './components/APClipboard';
import { ChartZoomModal } from './components/ChartZoomModal';
import {
  BattleHudOverlay,
  type LockedRejectFeedback,
  type UndoablePolicyItem,
} from './components/BattleHudOverlay';
import { RegimeReplaceModal } from './components/RegimeReplaceModal';
import { PhaseTransitionModal } from './components/PhaseTransitionModal';
import { OutcomeModal } from './components/OutcomeModal';
import { SubturnBriefingModal } from './components/SubturnBriefingModal';
import {
  QuotaLampOverlay,
  type QuotaLampExtinguishEvent,
} from './components/QuotaLampOverlay';
import { EnemyHqUpcomingOverlay } from './components/EnemyHqUpcomingOverlay';
import { SettingsModal } from './components/SettingsModal';
import { useBackgroundPause } from './hooks/useBackgroundPause';
import {
  loadGraphicsSettings,
  saveGraphicsSettings,
  type FpsCap,
  type GraphicsQuality,
  type GraphicsSettings,
} from './settings/graphicsSettings';

type AppView = 'start' | 'home' | 'country_select' | 'battle' | 'training';
type ViewTransitionPhase = 'idle' | 'leaving' | 'entering';
type ViewTransitionKind =
  | 'start_to_home'
  | 'dossier_forward'
  | 'dossier_back'
  | 'to_table'
  | 'from_table'
  | 'default';
interface ViewTransitionState {
  phase: ViewTransitionPhase;
  from: AppView;
  to: AppView;
  kind: ViewTransitionKind;
}
interface ViewTransitionSpec {
  leaveClass: string;
  enterClass: string;
  leaveMs: number;
  enterMs: number;
  veilMode: 'none' | 'to_table' | 'default';
}
const VIEW_TRANSITION_SPECS: Record<ViewTransitionKind, ViewTransitionSpec> = {
  start_to_home: {
    leaveClass: 'ekon-tx-start-leave',
    enterClass: 'ekon-tx-home-from-start',
    leaveMs: 140,
    enterMs: 300,
    veilMode: 'none',
  },
  dossier_forward: {
    leaveClass: 'ekon-tx-dossier-leave-forward',
    enterClass: 'ekon-tx-dossier-enter-forward',
    leaveMs: 150,
    enterMs: 290,
    veilMode: 'none',
  },
  dossier_back: {
    leaveClass: 'ekon-tx-dossier-leave-back',
    enterClass: 'ekon-tx-dossier-enter-back',
    leaveMs: 150,
    enterMs: 290,
    veilMode: 'none',
  },
  to_table: {
    leaveClass: 'ekon-tx-to-table-leave',
    enterClass: 'ekon-tx-to-table-enter',
    leaveMs: 160,
    enterMs: 280,
    veilMode: 'to_table',
  },
  from_table: {
    leaveClass: 'ekon-tx-from-table-leave',
    enterClass: 'ekon-tx-from-table-enter',
    leaveMs: 140,
    enterMs: 300,
    veilMode: 'none',
  },
  default: {
    leaveClass: 'ekon-page-leaving',
    enterClass: 'animate-page-enter',
    leaveMs: 140,
    enterMs: 280,
    veilMode: 'default',
  },
};
function resolveViewTransitionKind(from: AppView, to: AppView): ViewTransitionKind {
  if (from === 'start' && to === 'home') return 'start_to_home';
  if (from === 'home' && to === 'country_select') return 'dossier_forward';
  if (from === 'country_select' && to === 'home') return 'dossier_back';
  if (to === 'battle' || to === 'training') return 'to_table';
  if ((from === 'battle' || from === 'training') && (to === 'home' || to === 'country_select')) {
    return 'from_table';
  }
  return 'default';
}
type CampaignMode = 'historical' | 'random';
type RetainedInspectTarget =
  | { kind: 'hand'; uid: string }
  | { kind: 'board'; cardId: CardId; instanceId: string | null };
const TrainingGround = React.lazy(() => import('./components/TrainingGround').then(m => ({ default: m.TrainingGround })));
const loadDesk = () => import('./scene/BankerDeskScene');
const BankerDeskScene = React.lazy(() => loadDesk().then(m => ({ default: m.BankerDeskScene })));

function detectReducedMotion(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

function buildLinkedCardMeta(
  cardId: CardId | null,
  overrideTab?: APChartTab | null,
): LinkedCardMeta | null {
  if (!cardId) return null;
  if (cardId === 'ar2_corralito_gate') {
    return {
      cardId,
      nameZh: CORRALITO_GATE_TOKEN.name.zh,
      nameEn: CORRALITO_GATE_TOKEN.name.en,
      typeLabelZh: CORRALITO_GATE_TOKEN.typeLabel.zh,
      typeLabelEn: CORRALITO_GATE_TOKEN.typeLabel.en,
      frameType: 'unit',
      apChartTab: overrideTab ?? 't_account',
      apConceptTagZh: '提现管制与准备金护盾',
      apConceptTagEn: 'Deposit Freeze & Reserve Buffer',
    };
  }
  const def = CARD_CATALOG[cardId];
  if (!def) return null;
  return {
    cardId,
    nameZh: def.name.zh,
    nameEn: def.name.en,
    typeLabelZh: def.typeLabel.zh,
    typeLabelEn: def.typeLabel.en,
    frameType: def.frameType,
    apChartTab: overrideTab ?? def.apChartTab,
    apConceptTagZh: def.apConceptTag.zh,
    apConceptTagEn: def.apConceptTag.en,
  };
}

export const App: React.FC = () => {
  const [view, setView] = useState<AppView>('start');
  const viewRef = useRef<AppView>('start');
  viewRef.current = view;
  const [sceneReady, setSceneReady] = useState(false);
  const [stageInitNonce, setStageInitNonce] = useState(0);
  const handleSceneReady = useCallback(() => setSceneReady(true), []);
  const [viewTransition, setViewTransition] = useState<ViewTransitionState>({
    phase: 'idle',
    from: 'start',
    to: 'start',
    kind: 'default',
  });
  const viewTransitionPhaseRef = useRef<ViewTransitionPhase>('idle');
  viewTransitionPhaseRef.current = viewTransition.phase;
  const pageLeaveTimerRef = useRef<number | null>(null);
  const pageEnterTimerRef = useRef<number | null>(null);
  const [lang, setLang] = useState<LanguageMode>('bilingual');
  const [audioMode, setAudioMode] = useState<AudioMode>(() => audioDirector.getMode());
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => detectReducedMotion());
  const [graphicsSettings, setGraphicsSettings] = useState<GraphicsSettings>(() =>
    loadGraphicsSettings(),
  );
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const isBackgroundPaused = useBackgroundPause();

  // 4-view manual camera state ('overview' | 'tabletop' | 'statues' | 'enemy_hq')
  const [cameraMode, setCameraMode] = useState<ManualCameraView>('overview');
  const cameraModeRef = useRef<ManualCameraView>('overview');
  cameraModeRef.current = cameraMode;
  const manualTabletopLockRef = useRef<boolean>(false);
  const prevCameraBeforeUndoRef = useRef<ManualCameraView>('overview');

  // Floating AP Economic Modal state — COLLAPSED BY DEFAULT, opens ONLY on explicit user click!
  const [clipboardTab, setClipboardTab] = useState<ClipboardTab>('macro_dual');
  const [macroFocus, setMacroFocus] = useState<MacroDualFocus>('money_market');
  const [pinnedByUser, setPinnedByUser] = useState<boolean>(false);
  const pinnedByUserRef = useRef<boolean>(false);
  pinnedByUserRef.current = pinnedByUser;
  const [isHoveringApBoard, setIsHoveringApBoard] = useState<boolean>(false);
  const [isHoveringInspector, setIsHoveringInspector] = useState<boolean>(false);
  const [retainedInspect, setRetainedInspect] = useState<RetainedInspectTarget | null>(null);
  const [frozenPlayPreview, setFrozenPlayPreview] = useState<APPreviewProjection | null>(null);
  const [commitFlashNonce, setCommitFlashNonce] = useState<number>(0);
  const [lastCommitSummary, setLastCommitSummary] = useState<string | null>(null);
  const [lastCommittedCardMeta, setLastCommittedCardMeta] = useState<LinkedCardMeta | null>(null);
  const [zoomOpen, setZoomOpen] = useState<boolean>(false);
  const isHoveringApBoardRef = useRef<boolean>(false);
  isHoveringApBoardRef.current = isHoveringApBoard;
  const isHoveringInspectorRef = useRef<boolean>(false);
  isHoveringInspectorRef.current = isHoveringInspector;
  const retainedInspectRef = useRef<RetainedInspectTarget | null>(null);
  retainedInspectRef.current = retainedInspect;
  const lastAutoSwitchedInspectKeyRef = useRef<string | null>(null);

  // Authoritative game engine state
  const [state, dispatch] = useReducer(gameReducer, undefined, () =>
    createInitialState(1, 'historical'),
  );

  // Interactive selection & inspection states
  const [hoveredCardUid, setHoveredCardUid] = useState<string | null>(null);
  const [selectedCardUid, setSelectedCardUid] = useState<string | null>(null);
  const [undoSelecting, setUndoSelecting] = useState<boolean>(false);
  const [inspectedBoardCardId, setInspectedBoardCardId] = useState<CardId | null>(null);
  const [inspectedBoardInstanceId, setInspectedBoardInstanceId] = useState<string | null>(null);
  const [pendingReplace, setPendingReplace] = useState<{
    cardUid: string;
    targets?: PlayTargetSelection;
  } | null>(null);
  const [showTransitionModal, setShowTransitionModal] = useState<boolean>(false);
  const [outcomeDismissed, setOutcomeDismissed] = useState<boolean>(false);

  // Padlock Reject-Lock Shake feedback & 3D locking-regime highlight
  const [lockedRejectFeedback, setLockedRejectFeedback] = useState<LockedRejectFeedback | null>(
    null,
  );
  const [highlightedRegimeInstanceId, setHighlightedRegimeInstanceId] = useState<string | null>(
    null,
  );
  const lockedRejectNonceRef = useRef<number>(0);
  const lockedRejectTimerRef = useRef<number | null>(null);
  const regimeHighlightTimerRef = useRef<number | null>(null);
  const lastRejectAtRef = useRef<number>(0);

  const [manualBriefing, setManualBriefing] = useState(false);
  const [readBriefing, setReadBriefing] = useState('');
  const [hasEnteredBattleOnce, setHasEnteredBattleOnce] = useState(false);

  // Post-dispatch Quota Lamp Feedback & Cascaded-Undo Archival Toast state
  const [quotaLampEvent, setQuotaLampEvent] = useState<QuotaLampExtinguishEvent | null>(null);
  const quotaLampNonceRef = useRef<number>(0);
  const [undoCascadeNotice, setUndoCascadeNotice] = useState<{
    nonce: number;
    undoneTitleZh: string;
    undoneTitleEn: string;
    cascadedCount: number;
    cascadedNamesZh: string[];
    cascadedNamesEn: string[];
  } | null>(null);
  const undoCascadeNonceRef = useRef<number>(0);
  const undoCascadeTimerRef = useRef<number | null>(null);
  const prevEngineSnapRef = useRef({
    eventSeq: state.eventSeq,
    stage: state.stage,
    subturn: state.subturn,
    country: state.country,
    mode: state.mode,
    minionPlaysLeft: state.minionPlaysLeft,
    policyPlaysLeft: state.policyPlaysLeft,
    turnPlayedActions: state.turnPlayedActions,
  });

  // Timers for AP close grace & commit auto-retract (card hover open is instant 0ms!)
  const hoverCloseTimerRef = useRef<number | null>(null);
  const commitRetractTimerRef = useRef<number | null>(null);
  const lastPlayedShiftSummaryRef = useRef<{ en: string; zh: string } | null>(null);
  const lastPlayedCardMetaRef = useRef<LinkedCardMeta | null>(null);
  const lastPlayedMacroFocusRef = useRef<MacroDualFocus>('money_market');
  const langRef = useRef<LanguageMode>(lang);
  langRef.current = lang;

  const clearApTimers = useCallback(() => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    if (commitRetractTimerRef.current !== null) {
      window.clearTimeout(commitRetractTimerRef.current);
      commitRetractTimerRef.current = null;
    }
    if (lockedRejectTimerRef.current !== null) {
      window.clearTimeout(lockedRejectTimerRef.current);
      lockedRejectTimerRef.current = null;
    }
    if (regimeHighlightTimerRef.current !== null) {
      window.clearTimeout(regimeHighlightTimerRef.current);
      regimeHighlightTimerRef.current = null;
    }
    if (undoCascadeTimerRef.current !== null) {
      window.clearTimeout(undoCascadeTimerRef.current);
      undoCascadeTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const detachAudio = installInterfaceAudio();
    const unsubAudio = audioDirector.subscribe((next) => setAudioMode(next));

    let mq: MediaQueryList | null = null;
    const onMqChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    try {
      if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        mq = window.matchMedia('(prefers-reduced-motion: reduce)');
        mq.addEventListener?.('change', onMqChange);
      }
    } catch {
      // ignore
    }

    return () => {
      detachAudio();
      unsubAudio();
      mq?.removeEventListener?.('change', onMqChange);
      clearApTimers();
      if (pageLeaveTimerRef.current !== null) {
        window.clearTimeout(pageLeaveTimerRef.current);
        pageLeaveTimerRef.current = null;
      }
      if (pageEnterTimerRef.current !== null) {
        window.clearTimeout(pageEnterTimerRef.current);
        pageEnterTimerRef.current = null;
      }
    };
  }, [clearApTimers]);

  // Start GLB preloads while the player reads the dossier.
  useEffect(() => {
    if (view === 'country_select') void loadDesk().catch(() => {});
  }, [view]);

  const navigateToView = useCallback(
    (nextView: AppView, onBeforeSwap?: () => void) => {
      const fromView = viewRef.current;
      const kind = resolveViewTransitionKind(fromView, nextView);

      if (reducedMotion) {
        if (pageLeaveTimerRef.current !== null) {
          window.clearTimeout(pageLeaveTimerRef.current);
          pageLeaveTimerRef.current = null;
        }
        if (pageEnterTimerRef.current !== null) {
          window.clearTimeout(pageEnterTimerRef.current);
          pageEnterTimerRef.current = null;
        }
        viewTransitionPhaseRef.current = 'idle';
        viewRef.current = nextView;
        onBeforeSwap?.();
        setView(nextView);
        setViewTransition({ phase: 'idle', from: fromView, to: nextView, kind });
        return;
      }

      if (viewTransitionPhaseRef.current !== 'idle') {
        return;
      }

      const spec = VIEW_TRANSITION_SPECS[kind];
      viewTransitionPhaseRef.current = 'leaving';
      setViewTransition({ phase: 'leaving', from: fromView, to: nextView, kind });

      pageLeaveTimerRef.current = window.setTimeout(() => {
        pageLeaveTimerRef.current = null;
        viewTransitionPhaseRef.current = 'entering';
        viewRef.current = nextView;
        onBeforeSwap?.();
        setView(nextView);
        setViewTransition({ phase: 'entering', from: fromView, to: nextView, kind });

        pageEnterTimerRef.current = window.setTimeout(() => {
          pageEnterTimerRef.current = null;
          viewTransitionPhaseRef.current = 'idle';
          setViewTransition((prev) => ({ ...prev, phase: 'idle' }));
        }, spec.enterMs);
      }, spec.leaveMs);
    },
    [reducedMotion],
  );

  const handleApCommitFlash = useCallback((tab: APChartTab) => {
    setClipboardTab(tab);
    if (tab === 'macro_dual') {
      setMacroFocus(lastPlayedMacroFocusRef.current);
    }
    setFrozenPlayPreview(null);
    setCommitFlashNonce((n) => n + 1);

    const summary = lastPlayedShiftSummaryRef.current;
    if (summary) {
      setLastCommitSummary(langRef.current === 'en' ? summary.en : summary.zh);
    }
    if (lastPlayedCardMetaRef.current) {
      setLastCommittedCardMeta(lastPlayedCardMetaRef.current);
    }

    if (commitRetractTimerRef.current !== null) {
      window.clearTimeout(commitRetractTimerRef.current);
    }
    commitRetractTimerRef.current = window.setTimeout(() => {
      setLastCommitSummary(null);
      setLastCommittedCardMeta(null);
      commitRetractTimerRef.current = null;
    }, 1150);
  }, []);

  const handleTurnSequenceComplete = useCallback((recommendedView: ManualCameraView) => {
    if (recommendedView === 'overview' && !manualTabletopLockRef.current) {
      cameraModeRef.current = 'overview';
      setCameraMode('overview');
    } else if (recommendedView === 'tabletop') {
      cameraModeRef.current = 'tabletop';
      setCameraMode('tabletop');
    }
  }, []);

  const clearRetainedInspect = useCallback(() => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    isHoveringApBoardRef.current = false;
    setIsHoveringApBoard(false);
    isHoveringInspectorRef.current = false;
    setIsHoveringInspector(false);
    retainedInspectRef.current = null;
    setRetainedInspect(null);
    lastAutoSwitchedInspectKeyRef.current = null;
  }, []);

  const handleSequenceStart = useCallback(() => {
    setHoveredCardUid(null);
    setSelectedCardUid(null);
    setUndoSelecting(false);
    setInspectedBoardCardId(null);
    setInspectedBoardInstanceId(null);
    pinnedByUserRef.current = false;
    setPinnedByUser(false);
    clearRetainedInspect();
  }, [clearRetainedInspect]);

  // Full background pause for Web Audio (freezes AudioContext & BGM cleanly when tabbed away)
  useEffect(() => {
    audioDirector.setBackgroundPaused(isBackgroundPaused);
  }, [isBackgroundPaused]);

  // Sync user-controlled Reduced Motion preference to root CSS attribute
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.reducedMotion = reducedMotion ? 'true' : 'false';
    }
  }, [reducedMotion]);

  const handleChangeQuality = useCallback((quality: GraphicsQuality) => {
    setGraphicsSettings((prev) => {
      if (prev.quality === quality) return prev;
      const next: GraphicsSettings = { ...prev, quality };
      saveGraphicsSettings(next);
      return next;
    });
  }, []);

  const handleChangeFpsCap = useCallback((fpsCap: FpsCap) => {
    setGraphicsSettings((prev) => {
      if (prev.fpsCap === fpsCap) return prev;
      const next: GraphicsSettings = { ...prev, fpsCap };
      saveGraphicsSettings(next);
      return next;
    });
  }, []);

  const handleChangeAudioMode = useCallback((mode: AudioMode) => {
    audioDirector.setMode(mode);
  }, []);

  const handleOpenSettings = useCallback(() => {
    setSettingsOpen(true);
  }, []);

  const handleCloseSettings = useCallback(() => {
    setSettingsOpen(false);
  }, []);

  // V3.4 Causality Action Sequencer (localized floating deltas + speed-synced beats + full background pause)
  const sequencer = useActionSequencer({
    truthState: state,
    enabled: view === 'battle',
    paused: isBackgroundPaused,
    lang,
    reducedMotion,
    onApCommitFlash: handleApCommitFlash,
    onTurnSequenceComplete: handleTurnSequenceComplete,
    onSequenceStart: handleSequenceStart,
  });

  const { isAnimating } = sequencer;
  const presentedState = !sceneReady || state.stage !== sequencer.presentedState.stage
    ? state : sequencer.presentedState;
  const country = getCountryScenario(presentedState.country)!;
  const briefingKey = [presentedState.country, presentedState.mode, presentedState.stage, presentedState.subturn].join('-');
  const briefingOpen = view === 'battle' && !isAnimating && presentedState.outcome === 'ongoing' &&
    (manualBriefing || readBriefing !== briefingKey);
  const isInitialBriefing = !sceneReady || !hasEnteredBattleOnce;
  const dismissBriefing = useCallback(() => {
    setManualBriefing(false);
    setReadBriefing(briefingKey);
    setHasEnteredBattleOnce(true);
  }, [briefingKey]);

  // 4-Track BGM scene mode, briefing low-pass/ducking, and battle tension hooks
  useEffect(() => {
    const dir = audioDirector as unknown as {
      setSceneMode?: (mode: 'menu' | 'battle') => void;
    };
    dir.setSceneMode?.(view === 'battle' || view === 'training' ? 'battle' : 'menu');
  }, [view]);

  useEffect(() => {
    const dir = audioDirector as unknown as {
      setBriefingMuffled?: (active: boolean) => void;
    };
    dir.setBriefingMuffled?.(view === 'battle' && briefingOpen);
  }, [view, briefingOpen]);

  const highBattleTension =
    presentedState.stage === 2 ||
    presentedState.enemyNextAction?.crisisThreshold.status === 'uncontrolled' ||
    presentedState.boss.power >= presentedState.boss.maxControlP * 0.8;

  useEffect(() => {
    const dir = audioDirector as unknown as {
      setBattleTension?: (level: 'normal' | 'high') => void;
    };
    dir.setBattleTension?.(highBattleTension ? 'high' : 'normal');
  }, [highBattleTension]);

  // Current subturn's history-focused Thunder Briefing
  const activeBriefing = useMemo(() => {
    const modeKey = presentedState.mode === 'free' ? 'random' : presentedState.mode;
    return getSubturnBriefing(
      presentedState.stage,
      presentedState.subturn,
      modeKey,
      presentedState.routeBranch,
      presentedState.country,
    );
  }, [
    presentedState.stage,
    presentedState.subturn,
    presentedState.mode,
    presentedState.routeBranch,
    presentedState.country,
  ]);

  // Reset all transient battle UI state cleanly
  const clearInteraction = useCallback(
    () => {
      clearApTimers();
      sequencer.skipAll();
      setHoveredCardUid(null);
      setSelectedCardUid(null);
      setUndoSelecting(false);
      setInspectedBoardCardId(null);
      setInspectedBoardInstanceId(null);
      setPendingReplace(null);
      setLockedRejectFeedback(null);
      setHighlightedRegimeInstanceId(null);
      setOutcomeDismissed(false);
      setShowTransitionModal(false);
      setZoomOpen(false);
      pinnedByUserRef.current = false;
      setPinnedByUser(false);
      clearRetainedInspect();
      setFrozenPlayPreview(null);
      setLastCommitSummary(null);
      setLastCommittedCardMeta(null);
      setQuotaLampEvent(null);
      setUndoCascadeNotice(null);
      setCameraMode('overview');
      manualTabletopLockRef.current = false;
      prevCameraBeforeUndoRef.current = 'overview';
      setManualBriefing(false);
      setReadBriefing('');
      setClipboardTab('macro_dual');
      setMacroFocus('money_market');
    },
    [clearApTimers, clearRetainedInspect, sequencer],
  );

  // Derive QuotaLampOverlay (incl. POLICY_REFUNDED kill refunds) & cascaded-undo notice strictly from post-dispatch state & newEvents
  useEffect(() => {
    const prev = prevEngineSnapRef.current;
    const sameTurnContext =
      prev.stage === state.stage &&
      prev.subturn === state.subturn &&
      prev.country === state.country &&
      prev.mode === state.mode;
    const newEvents =
      sameTurnContext && state.eventSeq > prev.eventSeq
        ? state.lastEvents.filter((e) => e.seq > prev.eventSeq)
        : [];

    prevEngineSnapRef.current = {
      eventSeq: state.eventSeq,
      stage: state.stage,
      subturn: state.subturn,
      country: state.country,
      mode: state.mode,
      minionPlaysLeft: state.minionPlaysLeft,
      policyPlaysLeft: state.policyPlaysLeft,
      turnPlayedActions: state.turnPlayedActions,
    };

    if (view !== 'battle' || newEvents.length === 0) return;

    const cardPlayedEv = newEvents.find((e) => e.type === 'CARD_PLAYED');
    if (cardPlayedEv) {
      const cardId = cardPlayedEv.cardId;
      const def = cardId && cardId !== 'ar2_corralito_gate' ? CARD_CATALOG[cardId] : null;
      const isMinionCard =
        def?.category === 'entity_shield' || def?.category === 'entity_auto';
      const refundCount = newEvents.filter((e) => e.type === 'POLICY_REFUNDED').length;
      const afterSpendPolicyLeft = isMinionCard
        ? prev.policyPlaysLeft
        : Math.max(0, prev.policyPlaysLeft - 1);
      const refundedIndices: number[] = [];
      if (refundCount > 0) {
        for (
          let idx = Math.max(1, afterSpendPolicyLeft + 1);
          idx <= Math.min(3, state.policyPlaysLeft);
          idx++
        ) {
          refundedIndices.push(idx);
        }
      }
      const extinguishedIndex = isMinionCard
        ? 0
        : refundCount > 0
          ? -1
          : Math.max(1, Math.min(3, prev.policyPlaysLeft));

      setQuotaLampEvent({
        nonce: ++quotaLampNonceRef.current,
        extinguishedIndex,
        refundedIndices,
        refundCount,
        minionPlaysLeft: state.minionPlaysLeft,
        policyPlaysLeft: state.policyPlaysLeft,
        cardTitle: def ? (langRef.current === 'en' ? def.name.en : def.name.zh) : '',
      });
    }

    const undoEv = newEvents.find((e) => e.type === 'POLICY_UNDONE');
    if (undoEv?.detail?.startsWith('cascaded:')) {
      const cascadedIds = undoEv.detail
        .slice('cascaded:'.length)
        .split(',')
        .filter(Boolean);
      if (cascadedIds.length > 0) {
        const undoneDef =
          undoEv.cardId && undoEv.cardId !== 'ar2_corralito_gate'
            ? CARD_CATALOG[undoEv.cardId]
            : null;
        const cascadedNamesZh: string[] = [];
        const cascadedNamesEn: string[] = [];
        for (const pid of cascadedIds) {
          const rec = prev.turnPlayedActions.find((a) => a.playId === pid);
          const cDef = rec ? CARD_CATALOG[rec.cardId] : null;
          if (cDef) {
            cascadedNamesZh.push(cDef.name.zh);
            cascadedNamesEn.push(cDef.name.en);
          }
        }
        setUndoCascadeNotice({
          nonce: ++undoCascadeNonceRef.current,
          undoneTitleZh: undoneDef?.name.zh ?? '',
          undoneTitleEn: undoneDef?.name.en ?? '',
          cascadedCount: cascadedIds.length,
          cascadedNamesZh,
          cascadedNamesEn,
        });
        if (undoCascadeTimerRef.current !== null) {
          window.clearTimeout(undoCascadeTimerRef.current);
        }
        undoCascadeTimerRef.current = window.setTimeout(() => {
          setUndoCascadeNotice(null);
          undoCascadeTimerRef.current = null;
        }, 3400);
      }
    }
  }, [state, view]);

  // Precompute PlayValidation from authoritative engine `state` so multi-card turn locks & AP previews
  // stay 100% accurate even while 3D statue numbers hold for End-Turn unified 3-stage settlement!
  const validations = useMemo(() => {
    const map: Record<string, PlayValidation> = {};
    if (view !== 'battle') return map;
    for (const inst of state.hand) {
      map[inst.uid] = previewCardPlay(state, inst.uid);
    }
    return map;
  }, [state, view]);

  // Authoritative list of policy cards played this turn that can be selectively undone
  const undoableCards = useMemo<UndoablePolicyItem[]>(() => {
    if (view !== 'battle' || state.phase !== 'PLAYER_ACTION' || state.outcome !== 'ongoing') {
      return [];
    }
    const undoableIds = state.turnUndoablePlayIds;
    const undoableIdSet = undoableIds ? new Set(undoableIds) : null;
    return (state.turnPlayedActions ?? [])
      .filter((action) => action.undoable && (!undoableIdSet || undoableIdSet.has(action.playId)))
      .map((action) => {
        const def = CARD_CATALOG[action.cardId];
        return {
          playId: action.playId,
          cardId: action.cardId,
          isRegime: def?.category === 'ongoing_flat' || def?.category === 'ongoing_rate',
          isUnit: def?.category === 'entity_shield' || def?.category === 'entity_auto',
        };
      });
  }, [view, state.phase, state.outcome, state.turnPlayedActions, state.turnUndoablePlayIds]);

  // Auto-exit undo selection whenever animating, briefing opens, turn changes, or nothing remains undoable
  useEffect(() => {
    if (
      isAnimating ||
      briefingOpen ||
      state.phase !== 'PLAYER_ACTION' ||
      state.outcome !== 'ongoing'
    ) {
      setUndoSelecting(false);
    }
  }, [isAnimating, briefingOpen, state.phase, state.outcome]);

  useEffect(() => {
    setUndoSelecting(false);
  }, [state.stage, state.subturn, state.country, state.mode]);

  useEffect(() => {
    if (undoSelecting && undoableCards.length === 0) {
      setUndoSelecting(false);
      setCameraMode(manualTabletopLockRef.current ? 'tabletop' : prevCameraBeforeUndoRef.current);
    }
  }, [undoSelecting, undoableCards.length]);

  const isTargeting = selectedCardUid !== null;
  const suppressInspectAndAp = isTargeting || undoSelecting;

  // Economic board opens STRICTLY when explicitly expanded by user, and closes cleanly on
  // close button, right tab, Esc, card play, targeting/undo entry, or camera switch.
  const effectiveClipboardOpen =
    !isAnimating && !briefingOpen && !suppressInspectAndAp && pinnedByUser;

  // Validate retained/pinned card (hand or board) against current presented state so played/removed cards never linger.
  const validRetainedInspect = useMemo<RetainedInspectTarget | null>(() => {
    if (!retainedInspect) return null;
    if (retainedInspect.kind === 'hand') {
      return presentedState.hand.some((c) => c.uid === retainedInspect.uid)
        ? retainedInspect
        : null;
    }
    if (retainedInspect.instanceId) {
      const instId = retainedInspect.instanceId;
      const exists =
        presentedState.enemyMinions.some((m) => m.instanceId === instId) ||
        presentedState.playerMinions.some((m) => m.instanceId === instId) ||
        presentedState.playerOngoing.some((o) => o.instanceId === instId) ||
        presentedState.enemyOngoing.some((o) => o.instanceId === instId);
      return exists ? retainedInspect : null;
    }
    return retainedInspect;
  }, [
    retainedInspect,
    presentedState.hand,
    presentedState.enemyMinions,
    presentedState.playerMinions,
    presentedState.playerOngoing,
    presentedState.enemyOngoing,
  ]);

  const livePointerCardUid =
    isAnimating || briefingOpen || suppressInspectAndAp || cameraMode !== 'overview'
      ? null
      : hoveredCardUid && presentedState.hand.some((c) => c.uid === hoveredCardUid)
        ? hoveredCardUid
        : null;

  const liveBoardCardId: CardId | null =
    isAnimating || briefingOpen || suppressInspectAndAp || livePointerCardUid !== null
      ? null
      : inspectedBoardCardId;
  const liveBoardInstanceId: string | null =
    liveBoardCardId !== null ? inspectedBoardInstanceId : null;

  const retainedHandUid =
    !isAnimating &&
    !briefingOpen &&
    !suppressInspectAndAp &&
    cameraMode === 'overview' &&
    validRetainedInspect?.kind === 'hand'
      ? validRetainedInspect.uid
      : null;
  const retainedBoardCard =
    !isAnimating && !briefingOpen && !suppressInspectAndAp && validRetainedInspect?.kind === 'board'
      ? validRetainedInspect
      : null;

  // Preserve the hovered card (hand or board) while cursor travels onto CardInspectorLeft,
  // onto APClipboard, into ZoomModal, OR for as long as APClipboard stays pinned open!
  const effectiveHoveredUid =
    livePointerCardUid ?? (liveBoardCardId === null ? retainedHandUid : null);

  const effectiveBoardCardId: CardId | null =
    livePointerCardUid !== null
      ? null
      : (liveBoardCardId ?? (effectiveHoveredUid === null ? (retainedBoardCard?.cardId ?? null) : null));

  const effectiveBoardInstanceId: string | null =
    livePointerCardUid !== null
      ? null
      : liveBoardCardId !== null
        ? liveBoardInstanceId
        : effectiveHoveredUid === null
          ? (retainedBoardCard?.instanceId ?? null)
          : null;

  // Keep the 3D hand card lifted while hovered, while hovering CardInspectorLeft, or while pinned alongside APClipboard.
  // Releasing immediately when leaving CardInspectorLeft without pinning prevents stale-hover skipping in HandArc3D.
  const sceneHoveredCardUid =
    briefingOpen || suppressInspectAndAp || isAnimating
      ? null
      : (livePointerCardUid ??
          (liveBoardCardId === null && (effectiveClipboardOpen || isHoveringInspector)
            ? retainedHandUid
            : null));

  const activePreviewUid =
    isAnimating || briefingOpen || suppressInspectAndAp
      ? null
      : effectiveHoveredUid;
  const activePreviewValidation = activePreviewUid ? validations[activePreviewUid] ?? null : null;
  const activeApPreview = frozenPlayPreview ?? activePreviewValidation?.apPreview ?? null;

  const activeHandUidForInspect =
    briefingOpen || suppressInspectAndAp
      ? null
      : effectiveHoveredUid;
  const activeHandInstForInspect = activeHandUidForInspect
    ? presentedState.hand.find((c) => c.uid === activeHandUidForInspect) ?? null
    : null;
  const activeInspectedCardId: CardId | null =
    briefingOpen || suppressInspectAndAp
      ? null
      : (activeHandInstForInspect?.cardId ?? effectiveBoardCardId);

  const activeLinkedCardMeta = useMemo(
    () =>
      buildLinkedCardMeta(
        activeInspectedCardId,
        activeHandInstForInspect
          ? validations[activeHandInstForInspect.uid]?.recommendedChartTab ?? null
          : null,
      ),
    [activeInspectedCardId, activeHandInstForInspect, validations],
  );

  // Sync AP chart tab silently when hovering cards (NEVER auto-opens APClipboard!)
  // + keep paired card retained indefinitely while APClipboard is open, with clean hover-travel grace when closed.
  useEffect(() => {
    if (view !== 'battle' || isAnimating || briefingOpen || suppressInspectAndAp) {
      clearRetainedInspect();
      return;
    }

    if (livePointerCardUid) {
      if (hoverCloseTimerRef.current !== null) {
        window.clearTimeout(hoverCloseTimerRef.current);
        hoverCloseTimerRef.current = null;
      }
      const nextTarget: RetainedInspectTarget = { kind: 'hand', uid: livePointerCardUid };
      retainedInspectRef.current = nextTarget;
      setRetainedInspect((prev) =>
        prev?.kind === 'hand' && prev.uid === livePointerCardUid ? prev : nextTarget,
      );

      const inspectKey = `hand:${livePointerCardUid}`;
      const liveVal = validations[livePointerCardUid] ?? null;
      if (liveVal && lastAutoSwitchedInspectKeyRef.current !== inspectKey) {
        lastAutoSwitchedInspectKeyRef.current = inspectKey;
        const target = resolveAffectedChartTarget(liveVal.apPreview, liveVal.recommendedChartTab);
        setClipboardTab(target.tab);
        setMacroFocus(target.macroFocus);
      }
      return;
    }

    if (liveBoardCardId) {
      if (hoverCloseTimerRef.current !== null) {
        window.clearTimeout(hoverCloseTimerRef.current);
        hoverCloseTimerRef.current = null;
      }
      const nextTarget: RetainedInspectTarget = {
        kind: 'board',
        cardId: liveBoardCardId,
        instanceId: liveBoardInstanceId,
      };
      retainedInspectRef.current = nextTarget;
      setRetainedInspect((prev) =>
        prev?.kind === 'board' &&
        prev.cardId === liveBoardCardId &&
        prev.instanceId === liveBoardInstanceId
          ? prev
          : nextTarget,
      );

      const inspectKey = `board:${liveBoardCardId}:${liveBoardInstanceId ?? ''}`;
      if (lastAutoSwitchedInspectKeyRef.current !== inspectKey) {
        lastAutoSwitchedInspectKeyRef.current = inspectKey;
        const meta = buildLinkedCardMeta(liveBoardCardId);
        if (meta) {
          setClipboardTab(meta.apChartTab);
          if (meta.apChartTab === 'macro_dual') {
            setMacroFocus('money_market');
          }
        }
      }
      return;
    }

    if (effectiveClipboardOpen || isHoveringInspector || isHoveringApBoard || zoomOpen) {
      if (hoverCloseTimerRef.current !== null) {
        window.clearTimeout(hoverCloseTimerRef.current);
        hoverCloseTimerRef.current = null;
      }
      return;
    }

    if (retainedInspectRef.current !== null) {
      if (hoverCloseTimerRef.current === null) {
        hoverCloseTimerRef.current = window.setTimeout(() => {
          hoverCloseTimerRef.current = null;
          if (
            pinnedByUserRef.current ||
            isHoveringInspectorRef.current ||
            isHoveringApBoardRef.current
          ) {
            return;
          }
          retainedInspectRef.current = null;
          setRetainedInspect(null);
          lastAutoSwitchedInspectKeyRef.current = null;
        }, 280);
      }
    }
  }, [
    view,
    isAnimating,
    briefingOpen,
    settingsOpen,
    suppressInspectAndAp,
    effectiveClipboardOpen,
    livePointerCardUid,
    liveBoardCardId,
    liveBoardInstanceId,
    isHoveringInspector,
    isHoveringApBoard,
    zoomOpen,
    validations,
    clearRetainedInspect,
  ]);

  const isPairedWithCard = Boolean(activeInspectedCardId) && effectiveClipboardOpen;
  const cardPairAligned = effectiveClipboardOpen;
  const effectiveLinkedCardMeta = activeLinkedCardMeta ?? lastCommittedCardMeta;
  const effectiveLinkedCardKey = activeHandInstForInspect
    ? `hand:${activeHandInstForInspect.uid}`
    : activeInspectedCardId
      ? `board:${activeInspectedCardId}:${effectiveBoardInstanceId ?? ''}`
      : lastCommittedCardMeta
        ? `commit:${commitFlashNonce}:${lastCommittedCardMeta.cardId}`
        : null;

  const handleInspectorPointerEnter = useCallback(() => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    isHoveringInspectorRef.current = true;
    setIsHoveringInspector(true);
  }, []);

  const handleInspectorPointerLeave = useCallback(() => {
    isHoveringInspectorRef.current = false;
    setIsHoveringInspector(false);
  }, []);

  const handleBoardPointerEnter = useCallback(() => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    isHoveringApBoardRef.current = true;
    setIsHoveringApBoard(true);
  }, []);

  const handleBoardPointerLeave = useCallback(() => {
    isHoveringApBoardRef.current = false;
    setIsHoveringApBoard(false);
  }, []);

  const handleCloseClipboard = useCallback(() => {
    clearApTimers();
    pinnedByUserRef.current = false;
    setPinnedByUser(false);
    clearRetainedInspect();
    setFrozenPlayPreview(null);
    setLastCommitSummary(null);
    setLastCommittedCardMeta(null);
  }, [clearApTimers, clearRetainedInspect]);

  const handleToggleClipboard = useCallback(() => {
    clearApTimers();
    if (pinnedByUserRef.current) {
      handleCloseClipboard();
    } else {
      if (effectiveHoveredUid) {
        const nextTarget: RetainedInspectTarget = { kind: 'hand', uid: effectiveHoveredUid };
        retainedInspectRef.current = nextTarget;
        setRetainedInspect(nextTarget);
      } else if (effectiveBoardCardId) {
        const nextTarget: RetainedInspectTarget = {
          kind: 'board',
          cardId: effectiveBoardCardId,
          instanceId: effectiveBoardInstanceId,
        };
        retainedInspectRef.current = nextTarget;
        setRetainedInspect(nextTarget);
      }
      if (activePreviewValidation) {
        const target = resolveAffectedChartTarget(
          activePreviewValidation.apPreview,
          activePreviewValidation.recommendedChartTab,
        );
        setClipboardTab(target.tab);
        setMacroFocus(target.macroFocus);
      } else if (activeLinkedCardMeta) {
        setClipboardTab(activeLinkedCardMeta.apChartTab);
        if (activeLinkedCardMeta.apChartTab === 'macro_dual') {
          setMacroFocus('money_market');
        }
      }
      pinnedByUserRef.current = true;
      setPinnedByUser(true);
    }
  }, [
    clearApTimers,
    handleCloseClipboard,
    effectiveHoveredUid,
    effectiveBoardCardId,
    effectiveBoardInstanceId,
    activePreviewValidation,
    activeLinkedCardMeta,
  ]);

  const handleClipboardTabChange = useCallback((tab: ClipboardTab) => {
    setClipboardTab(tab);
  }, []);

  const handleCameraModeChange = useCallback(
    (next: ManualCameraView) => {
      const switched = cameraModeRef.current !== next;
      cameraModeRef.current = next;
      setCameraMode(next);
      manualTabletopLockRef.current = next === 'tabletop';
      if (next !== 'tabletop') {
        setUndoSelecting(false);
      }
      if (switched) {
        pinnedByUserRef.current = false;
        setPinnedByUser(false);
        clearRetainedInspect();
        setHoveredCardUid(null);
        setInspectedBoardCardId(null);
        setInspectedBoardInstanceId(null);
      } else if (next === 'tabletop' || next === 'statues' || next === 'enemy_hq') {
        setHoveredCardUid(null);
        clearRetainedInspect();
      }
      if (next === 'statues' || next === 'enemy_hq') {
        setSelectedCardUid(null);
        setInspectedBoardCardId(null);
        setInspectedBoardInstanceId(null);
      }
    },
    [clearRetainedInspect],
  );

  // Clicking a statue enters 'statues' close-up ONLY; clicking a statue while already in 'statues' stays in 'statues'.
  // Exiting 'statues' is handled by clicking empty canvas area outside the statues (via onCameraModeChange('overview')).
  const handleClickStatue = useCallback(
    (_stat: StatKey) => {
      if (isAnimating || briefingOpen) return;
      setHoveredCardUid(null);
      setSelectedCardUid(null);
      setInspectedBoardCardId(null);
      setInspectedBoardInstanceId(null);
      setUndoSelecting(false);
      pinnedByUserRef.current = false;
      setPinnedByUser(false);
      clearRetainedInspect();
      if (cameraModeRef.current !== 'statues') {
        cameraModeRef.current = 'statues';
        manualTabletopLockRef.current = false;
        setCameraMode('statues');
      }
    },
    [isAnimating, briefingOpen, clearRetainedInspect],
  );

  // Clicking Enemy HQ enters 'enemy_hq' close-up ONLY (mirroring 'statues' parity cleanly).
  const handleClickEnemyHq = useCallback(() => {
    if (isAnimating || briefingOpen) return;
    setHoveredCardUid(null);
    setSelectedCardUid(null);
    setInspectedBoardCardId(null);
    setInspectedBoardInstanceId(null);
    setUndoSelecting(false);
    pinnedByUserRef.current = false;
    setPinnedByUser(false);
    clearRetainedInspect();
    if (cameraModeRef.current !== 'enemy_hq') {
      cameraModeRef.current = 'enemy_hq';
      manualTabletopLockRef.current = false;
      setCameraMode('enemy_hq');
    }
  }, [isAnimating, briefingOpen, clearRetainedInspect]);

  const handleCancelUndo = useCallback(() => {
    setUndoSelecting(false);
    setCameraMode(manualTabletopLockRef.current ? 'tabletop' : prevCameraBeforeUndoRef.current);
  }, []);

  const handleClickUndoCard = useCallback(() => {
    if (
      isAnimating ||
      briefingOpen ||
      state.phase !== 'PLAYER_ACTION' ||
      state.outcome !== 'ongoing'
    ) {
      return;
    }
    audioDirector.unlock();
    if (undoSelecting) {
      handleCancelUndo();
      return;
    }
    if (undoableCards.length === 0) {
      audioDirector.playDangerPulse();
      return;
    }
    audioDirector.playFlipClick();
    prevCameraBeforeUndoRef.current =
      cameraMode === 'statues' || cameraMode === 'enemy_hq' ? 'overview' : cameraMode;
    setSelectedCardUid(null);
    setHoveredCardUid(null);
    setInspectedBoardCardId(null);
    setInspectedBoardInstanceId(null);
    pinnedByUserRef.current = false;
    setPinnedByUser(false);
    clearRetainedInspect();
    setUndoSelecting(true);
    setCameraMode('tabletop');
  }, [
    isAnimating,
    briefingOpen,
    state.phase,
    state.outcome,
    undoSelecting,
    handleCancelUndo,
    undoableCards.length,
    cameraMode,
    clearRetainedInspect,
  ]);

  const handleSelectUndoPolicy = useCallback(
    (playId: string) => {
      if (isAnimating || briefingOpen || state.phase !== 'PLAYER_ACTION') return;
      audioDirector.unlock();
      audioDirector.playFlipClick();
      clearApTimers();
      setUndoSelecting(false);
      setSelectedCardUid(null);
      setHoveredCardUid(null);
      setInspectedBoardCardId(null);
      setInspectedBoardInstanceId(null);
      setPendingReplace(null);
      setFrozenPlayPreview(null);
      setLastCommitSummary(null);
      setLastCommittedCardMeta(null);
      setQuotaLampEvent(null);
      setUndoCascadeNotice(null);
      pinnedByUserRef.current = false;
      setPinnedByUser(false);
      clearRetainedInspect();
      setCameraMode(manualTabletopLockRef.current ? 'tabletop' : prevCameraBeforeUndoRef.current);
      dispatch({ type: 'UNDO_PLAYED_POLICY', playId });
    },
    [isAnimating, briefingOpen, state.phase, clearApTimers, clearRetainedInspect],
  );

  const handleInspectBoardCard = useCallback(
    (cardId: CardId | null, instanceId?: string | null) => {
      if (selectedCardUid !== null || undoSelecting) {
        setInspectedBoardCardId(null);
        setInspectedBoardInstanceId(null);
        return;
      }
      if (cardId !== null) {
        if (hoverCloseTimerRef.current !== null) {
          window.clearTimeout(hoverCloseTimerRef.current);
          hoverCloseTimerRef.current = null;
        }
        if (commitRetractTimerRef.current !== null) {
          window.clearTimeout(commitRetractTimerRef.current);
          commitRetractTimerRef.current = null;
        }
        setFrozenPlayPreview(null);
        setHoveredCardUid(null);
        const nextTarget: RetainedInspectTarget = {
          kind: 'board',
          cardId,
          instanceId: instanceId ?? null,
        };
        retainedInspectRef.current = nextTarget;
        setRetainedInspect(nextTarget);
      }
      setInspectedBoardCardId(cardId);
      setInspectedBoardInstanceId(cardId ? (instanceId ?? null) : null);
    },
    [selectedCardUid, undoSelecting],
  );

  // Trigger Padlock Reject-Lock Shake + 3D locking regime highlight
  const triggerLockedCardFeedback = useCallback(
    (cardUid: string, validation: PlayValidation, lockingRegimeInstanceId?: string | null) => {
      const now = performance.now();
      if (now - lastRejectAtRef.current < 90) return;
      lastRejectAtRef.current = now;

      audioDirector.playDangerPulse();

      const inst = state.hand.find((c) => c.uid === cardUid);
      const def = inst ? CARD_CATALOG[inst.cardId] : null;
      const isEn = langRef.current === 'en';
      const cardTitle = def ? (isEn ? def.name.en : def.name.zh) : '';
      const reason = validation.reasonText
        ? isEn
          ? validation.reasonText.en
          : validation.reasonText.zh
        : isEn
          ? 'Card cannot be played right now.'
          : '当前无法打出该政策牌。';

      setLockedRejectFeedback({
        nonce: ++lockedRejectNonceRef.current,
        cardTitle,
        reason,
      });

      if (lockedRejectTimerRef.current !== null) {
        window.clearTimeout(lockedRejectTimerRef.current);
      }
      lockedRejectTimerRef.current = window.setTimeout(() => {
        setLockedRejectFeedback(null);
        lockedRejectTimerRef.current = null;
      }, 1750);

      let resolvedRegimeId = lockingRegimeInstanceId ?? null;
      if (!resolvedRegimeId && def) {
        const lockingRegime = state.playerOngoing.find((reg) => {
          const rDef = CARD_CATALOG[reg.cardId];
          return Boolean(rDef?.forbidTags?.some((tag) => def.tags.includes(tag)));
        });
        resolvedRegimeId = lockingRegime?.instanceId ?? null;
      }

      if (resolvedRegimeId) {
        setHighlightedRegimeInstanceId(resolvedRegimeId);
        if (regimeHighlightTimerRef.current !== null) {
          window.clearTimeout(regimeHighlightTimerRef.current);
        }
        regimeHighlightTimerRef.current = window.setTimeout(() => {
          setHighlightedRegimeInstanceId(null);
          regimeHighlightTimerRef.current = null;
        }, 1400);
      }
    },
    [state.hand, state.playerOngoing],
  );

  // Execute card play cleanly — shock cards fire immediately with full tactile weight (and remain undoable if misclicked)
  const executePlayCardNow = useCallback(
    (cardUid: string, targets?: PlayTargetSelection) => {
      if (isAnimating || briefingOpen) return;
      const check = validatePlayCard(state, cardUid, targets);
      if (
        (check.needsRegimeReplace || check.needsBoardSlotReplace) &&
        !targets?.replaceOngoingInstanceId &&
        !targets?.replacePersistentInstanceId
      ) {
        setPendingReplace({ cardUid, targets });
        return;
      }
      if (!check.playable) {
        triggerLockedCardFeedback(cardUid, check);
        return;
      }

      const inst = state.hand.find((c) => c.uid === cardUid);
      const preview = previewCardPlay(state, cardUid, targets);
      const affectedTarget = resolveAffectedChartTarget(
        preview.apPreview,
        preview.recommendedChartTab,
      );
      const playedCardMeta = inst
        ? buildLinkedCardMeta(inst.cardId, affectedTarget.tab)
        : null;
      lastPlayedCardMetaRef.current = playedCardMeta;
      lastPlayedMacroFocusRef.current = affectedTarget.macroFocus;
      if (preview.apPreview) {
        lastPlayedShiftSummaryRef.current = preview.apPreview.shiftSummary;
        setLastCommittedCardMeta(playedCardMeta);
        setFrozenPlayPreview(preview.apPreview);
        if (commitRetractTimerRef.current !== null) {
          window.clearTimeout(commitRetractTimerRef.current);
        }
        commitRetractTimerRef.current = window.setTimeout(() => {
          setFrozenPlayPreview(null);
          setLastCommittedCardMeta(null);
          commitRetractTimerRef.current = null;
        }, 1600);
      }
      setClipboardTab(affectedTarget.tab);
      setMacroFocus(affectedTarget.macroFocus);

      const handIdx = state.hand.findIndex((c) => c.uid === cardUid);
      if (handIdx >= 0) {
        const offset = handIdx - (state.hand.length - 1) / 2;
        sequencer.recordHandOrigin([offset * 1.12, 1.38, 6.25], { fallback: true });
      }

      setUndoCascadeNotice(null);
      dispatch({ type: 'PLAY_CARD', cardUid, targets });
      setUndoSelecting(false);
      setSelectedCardUid(null);
      setHoveredCardUid(null);
      setInspectedBoardCardId(null);
      setInspectedBoardInstanceId(null);
      pinnedByUserRef.current = false;
      setPinnedByUser(false);
      clearRetainedInspect();
      setPendingReplace(null);
    },
    [isAnimating, briefingOpen, state, sequencer, triggerLockedCardFeedback, clearRetainedInspect],
  );

  const handleClickHandCard = useCallback(
    (cardUid: string) => {
      if (isAnimating || briefingOpen) return;
      audioDirector.unlock();
      const inst = state.hand.find((c) => c.uid === cardUid);
      if (!inst) return;
      const val = validations[cardUid];
      if (!val || (!val.playable && !val.needsRegimeReplace && !val.needsBoardSlotReplace)) {
        if (val) triggerLockedCardFeedback(cardUid, val);
        else audioDirector.playDangerPulse();
        return;
      }

      const def = CARD_CATALOG[inst.cardId];

      if (def.targetMode === 'none') {
        executePlayCardNow(cardUid);
        return;
      }

      if (def.targetMode === 'player_shield' && val.validShieldTargetIds.length <= 1) {
        executePlayCardNow(cardUid, { shieldTargetId: val.validShieldTargetIds[0] });
        return;
      }

      if (def.targetMode === 'enemy_minion' && val.validEnemyTargetIds.length <= 1) {
        executePlayCardNow(cardUid, { enemyTargetId: val.validEnemyTargetIds[0] });
        return;
      }

      if (def.targetMode === 'enemy_or_boss') {
        const totalOpts = val.validEnemyTargetIds.length + (val.canTargetBoss ? 1 : 0);
        if (totalOpts === 1) {
          executePlayCardNow(
            cardUid,
            val.canTargetBoss
              ? { targetBoss: true }
              : { enemyTargetId: val.validEnemyTargetIds[0] },
          );
          return;
        }
      }

      if (
        def.targetMode === 'enemy_minion_and_shield' &&
        val.validEnemyTargetIds.length <= 1 &&
        val.validShieldTargetIds.length <= 1
      ) {
        executePlayCardNow(cardUid, {
          enemyTargetId: val.validEnemyTargetIds[0],
          shieldTargetId: val.validShieldTargetIds[0],
        });
        return;
      }

      if (def.targetMode === 'enemy_or_boss_and_shield') {
        const totalEnemyOpts = val.validEnemyTargetIds.length + (val.canTargetBoss ? 1 : 0);
        if (totalEnemyOpts === 1 && val.validShieldTargetIds.length <= 1) {
          executePlayCardNow(cardUid, {
            ...(val.canTargetBoss
              ? { targetBoss: true }
              : { enemyTargetId: val.validEnemyTargetIds[0] }),
            shieldTargetId: val.validShieldTargetIds[0],
          });
          return;
        }
      }

      const nextSelected = selectedCardUid === cardUid ? null : cardUid;
      if (nextSelected !== null) {
        setUndoSelecting(false);
        setHoveredCardUid(null);
        setInspectedBoardCardId(null);
        setInspectedBoardInstanceId(null);
        pinnedByUserRef.current = false;
        setPinnedByUser(false);
        clearRetainedInspect();
      }
      setSelectedCardUid(nextSelected);
    },
    [
      isAnimating,
      briefingOpen,
      state.hand,
      selectedCardUid,
      validations,
      triggerLockedCardFeedback,
      executePlayCardNow,
      clearRetainedInspect,
    ],
  );

  const handleTargetEnemy = useCallback(
    (enemyTargetId: string) => {
      if (!selectedCardUid || isAnimating) return;
      const val = validations[selectedCardUid];
      executePlayCardNow(selectedCardUid, {
        enemyTargetId,
        shieldTargetId: val?.validShieldTargetIds[0],
      });
    },
    [selectedCardUid, isAnimating, validations, executePlayCardNow],
  );

  const handleTargetBoss = useCallback(() => {
    if (!selectedCardUid || isAnimating) return;
    const val = validations[selectedCardUid];
    executePlayCardNow(selectedCardUid, {
      targetBoss: true,
      shieldTargetId: val?.validShieldTargetIds[0],
    });
  }, [selectedCardUid, isAnimating, validations, executePlayCardNow]);

  const handleTargetShield = useCallback(
    (shieldTargetId: string) => {
      if (!selectedCardUid || isAnimating) return;
      const val = validations[selectedCardUid];
      const def =
        CARD_CATALOG[
          state.hand.find((c) => c.uid === selectedCardUid)?.cardId ?? 'gl_ela_window'
        ];
      if (def.targetMode === 'player_shield') {
        executePlayCardNow(selectedCardUid, { shieldTargetId });
      } else {
        executePlayCardNow(selectedCardUid, {
          shieldTargetId,
          enemyTargetId: val?.validEnemyTargetIds[0],
          targetBoss: val?.validEnemyTargetIds.length === 0 && val?.canTargetBoss,
        });
      }
    },
    [selectedCardUid, isAnimating, validations, state.hand, executePlayCardNow],
  );

  const handleHoverCard = useCallback((uid: string | null) => {
    // Hand cards are hidden outside 'overview'; ignore late R3F pointerOver events during camera transitions.
    if (uid !== null && cameraModeRef.current !== 'overview') {
      return;
    }
    if (uid !== null) {
      if (hoverCloseTimerRef.current !== null) {
        window.clearTimeout(hoverCloseTimerRef.current);
        hoverCloseTimerRef.current = null;
      }
      if (commitRetractTimerRef.current !== null) {
        window.clearTimeout(commitRetractTimerRef.current);
        commitRetractTimerRef.current = null;
      }
      setFrozenPlayPreview(null);
      setInspectedBoardCardId(null);
      setInspectedBoardInstanceId(null);
      const nextTarget: RetainedInspectTarget = { kind: 'hand', uid };
      retainedInspectRef.current = nextTarget;
      setRetainedInspect(nextTarget);
    }
    setHoveredCardUid(uid);
  }, []);

  const launchBattle = (stage: StageNumber, countryId: CountryId, mode: CampaignMode = 'historical') => {
    void loadDesk().catch(() => {});
    audioDirector.unlock();
    navigateToView('battle', () => {
      setSceneReady(false);
      setHasEnteredBattleOnce(false);
      setStageInitNonce((n) => n + 1);
      dispatch({ type: 'INIT_STAGE', stage, country: countryId, mode,
        seed: mode === 'random' ? Math.floor(Math.random() * 0x100000000) : undefined });
      clearInteraction();
    });
  };

  const startRandom = () => {
    const nations = COUNTRY_SCENARIOS.filter(c => c.status === 'playable');
    const nation = nations[Math.floor(Math.random() * nations.length)];
    launchBattle(1, nation.id, 'random');
  };

  const handleResetStage = useCallback(() => {
    audioDirector.unlock();
    if (state.stage === 1) {
      setHasEnteredBattleOnce(false);
    }
    setStageInitNonce((n) => n + 1);
    dispatch({ type: 'INIT_STAGE', stage: state.stage, mode: state.mode, country: state.country,
      seed: state.mode === 'random' || state.mode === 'free' ? Date.now() >>> 0 : undefined });
    clearInteraction();
  }, [state.stage, state.mode, state.country, clearInteraction]);

  const handleEndTurn = useCallback(() => {
    if (isAnimating || briefingOpen) return;
    audioDirector.unlock();
    setUndoSelecting(false);
    setSelectedCardUid(null);
    setHoveredCardUid(null);
    setInspectedBoardCardId(null);
    setInspectedBoardInstanceId(null);
    pinnedByUserRef.current = false;
    setPinnedByUser(false);
    clearRetainedInspect();
    setUndoCascadeNotice(null);
    dispatch({ type: 'END_TURN' });
  }, [isAnimating, briefingOpen, clearRetainedInspect]);

  const handleConfirmTransition = useCallback(
    (choice: TransitionChoice) => {
      audioDirector.unlock();
      setStageInitNonce((n) => n + 1);
      dispatch({ type: 'TRANSITION_TO_STAGE_2', choice });
      clearInteraction();
    },
    [clearInteraction],
  );

  const handleTryRouteB = useCallback(() => {
    audioDirector.unlock();
    navigateToView('battle', () => {
      setStageInitNonce((n) => n + 1);
      dispatch({ type: 'JUMP_DEMO_POINT', country: 'argentina', stage: 2, subturn: 2, route: 'B' });
      clearInteraction();
    });
  }, [clearInteraction, navigateToView]);

  const handleMacroFocusChange = useCallback((focus: MacroDualFocus) => {
    setMacroFocus(focus);
  }, []);

  // Keyboard shortcuts (1-5 cards, Z undo toggle, R reset, Esc cancel, Space skip animation)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      if (briefingOpen || settingsOpen || (view === 'battle' && !sceneReady)) return;
      if (zoomOpen && e.key !== 'Escape') return;

      if (e.key === 'Escape') {
        if (zoomOpen) {
          setZoomOpen(false);
          return;
        }
        if (undoSelecting) {
          handleCancelUndo();
          return;
        }
        if (selectedCardUid) {
          setSelectedCardUid(null);
          return;
        }
        if (effectiveClipboardOpen) {
          handleCloseClipboard();
          return;
        }
        setPendingReplace(null);
        return;
      }

      if (view !== 'battle') return;

      if (e.code === 'Space' && isAnimating) {
        e.preventDefault();
        sequencer.skipAll();
        return;
      }

      if (
        (e.key === 'z' || e.key === 'Z') &&
        !e.repeat &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !isAnimating &&
        !pendingReplace &&
        !showTransitionModal &&
        state.phase === 'PLAYER_ACTION' &&
        state.outcome === 'ongoing' &&
        (undoSelecting || undoableCards.length > 0)
      ) {
        e.preventDefault();
        handleClickUndoCard();
        return;
      }

      if ((e.key === 'r' || e.key === 'R') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        handleResetStage();
        return;
      }

      if (
        !isAnimating &&
        !undoSelecting &&
        !pendingReplace &&
        !showTransitionModal &&
        !e.shiftKey &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        const idx = ['1', '2', '3', '4', '5'].indexOf(e.key);
        if (idx >= 0 && state.hand[idx]) {
          handleClickHandCard(state.hand[idx].uid);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    view,
    isAnimating,
    briefingOpen,
    settingsOpen,
    sceneReady,
    zoomOpen,
    pendingReplace,
    showTransitionModal,
    state.phase,
    state.outcome,
    undoableCards.length,
    handleClickUndoCard,
    navigateToView,
    handleCloseClipboard,
    effectiveClipboardOpen,
    undoSelecting,
    handleCancelUndo,
    selectedCardUid,
    state.hand,
    sequencer,
    handleResetStage,
    handleClickHandCard,
  ]);

  const carryOverPreview = useMemo(() => {
    if (
      presentedState.stage !== 1 ||
      presentedState.outcome === 'ongoing' ||
      presentedState.outcome === 'defeat'
    ) {
      return null;
    }
    return computeCarryOverPreview(state);
  }, [presentedState.stage, presentedState.outcome, state]);

  const pendingReplaceCardDef = useMemo(() => {
    if (!pendingReplace) return null;
    const inst = state.hand.find((c) => c.uid === pendingReplace.cardUid);
    return inst ? CARD_CATALOG[inst.cardId] : null;
  }, [pendingReplace, state.hand]);

  const stageHistoricalRef = getStageConfig(presentedState.stage, presentedState.country).historicalInflationRef;
  const toggleLang = useCallback(
    () => setLang((l) => (l === 'bilingual' ? 'en' : 'bilingual')),
    [],
  );
  const cycleAudio = useCallback(() => {
    audioDirector.cycleMode();
  }, []);

  const handleExitEnemyHq = useCallback(
    () => handleCameraModeChange('overview'),
    [handleCameraModeChange],
  );

  const isEn = lang === 'en';
  const activeTransitionSpec = VIEW_TRANSITION_SPECS[viewTransition.kind];
  const viewTransitionClass =
    reducedMotion || viewTransition.phase === 'idle'
      ? ''
      : viewTransition.phase === 'leaving'
        ? `${activeTransitionSpec.leaveClass} ekon-tx-lock`
        : `${activeTransitionSpec.enterClass} ekon-tx-lock`;
  const veilClass = reducedMotion
    ? 'ekon-veil-none opacity-0 pointer-events-none'
    : activeTransitionSpec.veilMode === 'to_table'
      ? viewTransition.phase === 'leaving'
        ? 'ekon-veil-to-table ekon-veil-active'
        : 'ekon-veil-to-table opacity-0 pointer-events-none'
      : activeTransitionSpec.veilMode === 'none'
        ? 'ekon-veil-none opacity-0 pointer-events-none'
        : `bg-[#0B1514] transition-opacity duration-[145ms] ease-out ${
            viewTransition.phase === 'leaving'
              ? 'opacity-100 pointer-events-auto'
              : 'opacity-0 pointer-events-none'
          }`;

  return (
    <div
      className="fixed inset-0 w-screen h-screen overflow-hidden bg-[#0E1A18]"
      data-page-transition={viewTransition.phase}
      data-transition-kind={viewTransition.kind}
      data-background-paused={isBackgroundPaused ? 'true' : 'false'}
    >
      {view === 'start' && (
        <div key="view-start" className={`fixed inset-0 ${viewTransitionClass}`}>
          <EntryScreen onEnter={() => {
            audioDirector.unlock();
            navigateToView('home');
          }} />
        </div>
      )}

      {view === 'training' && (
        <div key="training" className={`fixed inset-0 ${viewTransitionClass}`}>
          <SceneBoundary lang={lang}>
          <React.Suspense fallback={<div className="ekon-cover fixed inset-0 grid place-items-center font-times text-3xl">EKON</div>}>
          <TrainingGround lang={lang} onSettings={handleOpenSettings}
            audioTier={audioMode} onToggleLang={toggleLang} onCycleAudio={cycleAudio}
            paused={isBackgroundPaused} settingsOpen={settingsOpen}
            graphicsSettings={graphicsSettings} reducedMotion={reducedMotion}
            onExit={() => navigateToView('home')} onFinish={() => navigateToView('country_select')} />
          </React.Suspense>
          </SceneBoundary>
        </div>
      )}

      {/* Level-1 EKON Solid Matte Archival Main Menu (ZERO live 3D backdrop!) */}
      {view === 'home' && (
        <div key="view-home" className={`fixed inset-0 ${viewTransitionClass}`}>
          <ExhibitHome
            lang={lang}
            audioMode={audioMode}
            onToggleLang={toggleLang}
            onCycleAudio={cycleAudio}
            onOpenSettings={handleOpenSettings}
            onStartTutorial={() => navigateToView('training')}
            onStartRandom={startRandom}
            onOpenCountrySelect={() => navigateToView('country_select')}
          />
        </div>
      )}

      {/* Level-2 EKON Solid Matte Country Dossiers (ZERO live 3D backdrop!) */}
      {view === 'country_select' && (
        <div key="view-country" className={`fixed inset-0 ${viewTransitionClass}`}>
          <CountrySelectView
            lang={lang}
            audioMode={audioMode}
            onToggleLang={toggleLang}
            onCycleAudio={cycleAudio}
            onOpenSettings={handleOpenSettings}
            onBack={() => navigateToView('home')}
            initialCountry={state.country}
            onLaunchScenario={launchBattle}
          />
        </div>
      )}

      {/* In-Battle Live 3D Desk + Non-Reflow HUD + Compact AP Policy Board + Briefing */}
      {view === 'battle' && (
        <div key="view-battle" data-testid="battle-view" className={`fixed inset-0 ${viewTransitionClass}`}>
          <SceneBoundary lang={lang}>
          <div ref={node => { if (node) node.inert = briefingOpen || !sceneReady; }} className="absolute inset-0">
          <React.Suspense fallback={null}>
          <BankerDeskScene
            onReady={handleSceneReady}
            state={presentedState}
            lang={lang}
            attractMode={false}
            silentInit={!sceneReady}
            initNonce={stageInitNonce}
            clipboardOpen={effectiveClipboardOpen}
            cameraMode={cameraMode}
            onCameraModeChange={handleCameraModeChange}
            onClickStatue={handleClickStatue}
            onClickEnemyHq={handleClickEnemyHq}
            cameraOverride={sequencer.cameraOverride}
            isAnimating={isAnimating}
            sequencerSpeed={sequencer.speed}
            reducedMotion={reducedMotion}
            graphicsSettings={graphicsSettings}
            paused={isBackgroundPaused}
            hoveredCardUid={sceneHoveredCardUid}
            selectedCardUid={
              briefingOpen || undoSelecting ? null : selectedCardUid
            }
            validations={validations}
            choreography={sequencer.choreography}
            highlightedRegimeInstanceId={highlightedRegimeInstanceId}
            undoableCount={undoableCards.length}
            undoSelecting={undoSelecting}
            onClickUndoCard={handleClickUndoCard}
            onSelectUndoPolicy={handleSelectUndoPolicy}
            onHoverCard={handleHoverCard}
            onClickCard={handleClickHandCard}
            onClickLockedCard={triggerLockedCardFeedback}
            onPrepareCardOrigin={sequencer.recordHandOrigin}
            onTargetEnemy={handleTargetEnemy}
            onTargetBoss={handleTargetBoss}
            onTargetShield={handleTargetShield}
            onInspectBoardCard={handleInspectBoardCard}
            onStampImpact={sequencer.handleStampImpact}
          />

          </React.Suspense>

          <EnemyHqUpcomingOverlay state={presentedState} lang={lang} cameraMode={cameraMode} cameraOverride={sequencer.cameraOverride} isAnimating={isAnimating} reducedMotion={reducedMotion} onInspectBoardCard={handleInspectBoardCard} onExit={handleExitEnemyHq} />

          <BattleHudOverlay
            state={presentedState}
            lang={lang}
            audioTier={audioMode}
            cameraMode={cameraMode}
            isAnimating={isAnimating}
            sequencerSpeed={sequencer.speed}
            hoveredCardUid={
              briefingOpen || suppressInspectAndAp
                ? null
                : effectiveHoveredUid
            }
            selectedCardUid={
              briefingOpen || undoSelecting ? null : selectedCardUid
            }
            inspectedBoardCardId={
              briefingOpen || suppressInspectAndAp
                ? null
                : effectiveBoardCardId
            }
            inspectedBoardInstanceId={
              briefingOpen || suppressInspectAndAp
                ? null
                : effectiveBoardInstanceId
            }
            validations={validations}
            enemySpotlight={sequencer.choreography.enemySpotlight}
            apClipboardOpen={effectiveClipboardOpen}
            pairAligned={cardPairAligned}
            hasActiveApPreview={Boolean(activeApPreview)}
            paused={isBackgroundPaused}
            reducedMotion={reducedMotion}
            lockedRejectFeedback={lockedRejectFeedback}
            undoSelecting={undoSelecting}
            undoableCount={undoableCards.length}
            undoableCards={undoableCards}
            onClickUndoCard={handleClickUndoCard}
            onSelectUndoPolicy={handleSelectUndoPolicy}
            onCancelUndo={handleCancelUndo}
            onReturnHome={() => {
              navigateToView('home', () => {
                setHasEnteredBattleOnce(false);
                clearInteraction();
              });
            }}
            onOpenBriefing={() => setManualBriefing(true)}
            onOpenSettings={handleOpenSettings}
            onToggleLang={toggleLang}
            onCycleAudio={cycleAudio}
            onSelectCameraMode={handleCameraModeChange}
            onToggleSpeed={() => sequencer.setSpeed(sequencer.speed === 1 ? 2 : 1)}
            onSkipAnimation={sequencer.skipAll} onDismissSpotlight={sequencer.dismissSpotlight}
            onResetStage={handleResetStage}
            onEndTurn={handleEndTurn}
            onCancelSelection={() => setSelectedCardUid(null)}
            onTargetEnemy={handleTargetEnemy}
            onTargetBoss={handleTargetBoss}
            onTargetShield={handleTargetShield}
            onInspectBoardCard={handleInspectBoardCard}
            onToggleApClipboard={handleToggleClipboard}
            onInspectorPointerEnter={handleInspectorPointerEnter}
            onInspectorPointerLeave={handleInspectorPointerLeave}
          />

          {/* Compact Same-Height Zero-Scroll AP Economic Policy Board ("变化单") */}
          <div hidden={isAnimating || suppressInspectAndAp}>
          <APClipboard
            state={presentedState}
            lang={lang}
            activeTab={clipboardTab}
            macroFocus={macroFocus}
            collapsed={!effectiveClipboardOpen}
            hidden={isAnimating || suppressInspectAndAp}
            pinnedByUser={pinnedByUser}
            apPreview={activeApPreview}
            linkedCard={effectiveLinkedCardMeta}
            linkedCardKey={effectiveLinkedCardKey}
            pairedWithCard={isPairedWithCard}
            commitFlashNonce={commitFlashNonce}
            lastCommitSummary={lastCommitSummary}
            onToggleCollapse={handleToggleClipboard}
            onClose={handleCloseClipboard}
            onTabChange={handleClipboardTabChange}
            onMacroFocusChange={handleMacroFocusChange}
            onOpenZoom={() => setZoomOpen(true)}
            onBoardPointerEnter={handleBoardPointerEnter}
            onBoardPointerLeave={handleBoardPointerLeave}
            historicalRef={stageHistoricalRef}
          />

          </div>
          {/* Keep the center clear for the card and subsequent reactions. */}
          <QuotaLampOverlay event={quotaLampEvent} lang={lang} reducedMotion={reducedMotion} />

          {/* Archival Cascaded-Undo Toast when retracting an earlier policy also retracts dependent later cards */}
          {undoCascadeNotice && (
            <div
              key={undoCascadeNotice.nonce}
              role="status"
              aria-live="polite"
              data-testid="undo-cascade-toast"
              data-cascaded-count={undoCascadeNotice.cascadedCount}
              className={`pointer-events-none fixed top-[68px] left-1/2 -translate-x-1/2 z-30 max-w-[min(92vw,580px)] px-4 py-2 rounded bg-[#0F1C1E] border border-[#C8AA7A] text-[#F5EFE2] shadow-[0_14px_36px_rgba(0,0,0,0.88)] flex items-center gap-2.5 ${
                reducedMotion ? '' : 'animate-page-enter'
              }`}
            >
              <Undo2 className="w-4 h-4 text-[#DFB96B] shrink-0" />
              <div className="font-songti text-xs sm:text-sm font-bold leading-snug">
                {isEn ? (
                  <>
                    Retracted{' '}
                    {undoCascadeNotice.undoneTitleEn ? `"${undoCascadeNotice.undoneTitleEn}"` : 'policy'}
                    {' · '}
                    <span className="text-[#F2D593]">
                      {undoCascadeNotice.cascadedCount} dependent later{' '}
                      {undoCascadeNotice.cascadedCount === 1 ? 'policy' : 'policies'} also returned to hand
                    </span>
                    {undoCascadeNotice.cascadedNamesEn.length > 0 && (
                      <span className="text-[#C7D3D0] font-normal">
                        {' '}
                        ({undoCascadeNotice.cascadedNamesEn.join(', ')})
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    已撤回
                    {undoCascadeNotice.undoneTitleZh ? `「${undoCascadeNotice.undoneTitleZh}」` : '政策'}
                    ，
                    <span className="text-[#F2D593]">
                      连带退回 {undoCascadeNotice.cascadedCount} 张依赖后续牌至手牌
                    </span>
                    {undoCascadeNotice.cascadedNamesZh.length > 0 && (
                      <span className="text-[#C7D3D0] font-normal">
                        （{undoCascadeNotice.cascadedNamesZh.join('、')}）
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          </div>
          <SubturnBriefingModal
            key={briefingKey}
            open={briefingOpen}
            ready={sceneReady}
            isInitialLoad={isInitialBriefing}
            briefing={activeBriefing}
            country={country}
            state={presentedState}
            lang={lang}
            paused={isBackgroundPaused}
            onDismiss={dismissBriefing}
          />

          </SceneBoundary>

          {/* Fullscreen 4-Chart Analytical Modal */}
          <ChartZoomModal
            open={zoomOpen}
            onClose={() => setZoomOpen(false)}
            state={presentedState}
            lang={lang}
            apPreview={activeApPreview}
            historicalRef={stageHistoricalRef}
          />

          {/* Unified 5/5 Persistent Board Slot Replacement Modal (Institutions + Regimes/Projects) */}
          <RegimeReplaceModal
            open={Boolean(pendingReplace)}
            incomingCard={pendingReplaceCardDef}
            existingRegimes={state.playerOngoing}
            existingMinions={state.playerMinions}
            lang={lang}
            onSelectReplace={(instanceId) => {
              if (!pendingReplace) return;
              executePlayCardNow(pendingReplace.cardUid, {
                ...pendingReplace.targets,
                replaceOngoingInstanceId: instanceId,
                replacePersistentInstanceId: instanceId,
              });
            }}
            onCancel={() => setPendingReplace(null)}
          />

          {/* Stage 1 -> Stage 2 Transition Modal */}
          <PhaseTransitionModal
            open={showTransitionModal}
            country={state.country}
            preview={carryOverPreview}
            lang={lang}
            onConfirm={handleConfirmTransition}
          />

          {/* Outcome Verdict Modal */}
          <OutcomeModal
            open={
              presentedState.outcome !== 'ongoing' &&
              !isAnimating &&
              !outcomeDismissed &&
              !showTransitionModal
            }
            state={presentedState}
            lang={lang}
            onReplayStage={handleResetStage}
            onProceedStage2={() => setShowTransitionModal(true)}
            onTryRouteB={handleTryRouteB}
            onReturnHome={() => {
              navigateToView('home', () => {
                setHasEnteredBattleOnce(false);
                clearInteraction();
              });
            }}
            onReturnCountrySelect={() => {
              navigateToView('country_select', () => {
                setHasEnteredBattleOnce(false);
                clearInteraction();
              });
            }}
          />
        </div>
      )}

      {/* Global Vault-Emerald System Settings Modal (accessible from Home, Country Select, and Battle) */}
      <SettingsModal
        open={settingsOpen}
        lang={lang}
        audioMode={audioMode}
        reducedMotion={reducedMotion}
        graphicsSettings={graphicsSettings}
        onClose={handleCloseSettings}
        onChangeQuality={handleChangeQuality}
        onChangeFpsCap={handleChangeFpsCap}
        onChangeAudioMode={handleChangeAudioMode}
        onChangeLang={setLang}
        onChangeReducedMotion={setReducedMotion}
      />

      {/* Subtle Vault-Emerald Architectural Crossfade Veil during View Transitions */}
      <div
        aria-hidden="true"
        data-testid="page-transition-veil"
        className={`fixed inset-0 z-[70] flex items-center justify-center ${veilClass}`}
      >
        {activeTransitionSpec.veilMode === 'default' && (
          <div className="w-40 h-[1.5px] bg-gradient-to-r from-transparent via-[#C4A675] to-transparent" />
        )}
      </div>
    </div>
  );
};

export default App;
