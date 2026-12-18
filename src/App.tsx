import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import {
  ARGENTINA_STAGES,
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
  CatalogCardId,
  GameMode,
  LanguageMode,
  PlayTargetSelection,
  PlayValidation,
  StageNumber,
  StatKey,
  TransitionChoice,
} from './engine/types';
import { audioDirector, type AudioMode } from './audio/AudioDirector';
import { preloadAllCardAssets } from './scene/CardTextureCache';
import { BankerDeskScene } from './scene/BankerDeskScene';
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
} from './components/BattleHudOverlay';
import { RegimeReplaceModal } from './components/RegimeReplaceModal';
import { PhaseTransitionModal } from './components/PhaseTransitionModal';
import { OutcomeModal } from './components/OutcomeModal';
import { SubturnBriefingModal } from './components/SubturnBriefingModal';
import { TrinityCloseUpPanel } from './components/TrinityCloseUpPanel';
import { HoldConfirmButton } from './components/HoldConfirmButton';
import {
  QuotaLampOverlay,
  type QuotaLampExtinguishEvent,
} from './components/QuotaLampOverlay';
import {
  TUTORIAL_STEPS,
  TutorialOverlay,
  type TutorialFocusTarget,
} from './components/TutorialOverlay';
import { SettingsModal } from './components/SettingsModal';
import { useBackgroundPause } from './hooks/useBackgroundPause';
import {
  loadGraphicsSettings,
  saveGraphicsSettings,
  type FpsCap,
  type GraphicsQuality,
  type GraphicsSettings,
} from './settings/graphicsSettings';

type AppView = 'home' | 'country_select' | 'battle';

/** Irreversible high-risk sovereign shocks requiring Hold-to-Publish confirmation */
const IRREVERSIBLE_SHOCK_CARD_IDS = new Set<CatalogCardId>([
  'ar2_sovereign_default',
  'ar2_pesification_shock',
]);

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
  const [view, setView] = useState<AppView>('home');
  const [pageTransitionPhase, setPageTransitionPhase] = useState<'idle' | 'leaving' | 'entering'>(
    'entering',
  );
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

  // 4-view manual camera state ('overview' | 'tabletop' | 'statues' | 'trinity')
  const [cameraMode, setCameraMode] = useState<ManualCameraView>('overview');
  const manualTabletopLockRef = useRef<boolean>(false);
  const prevCameraBeforeTrinityRef = useRef<ManualCameraView>('overview');

  // Floating AP Economic Modal state — COLLAPSED BY DEFAULT, ZERO HUD/camera reflow!
  const [clipboardTab, setClipboardTab] = useState<ClipboardTab>('macro_dual');
  const [macroFocus, setMacroFocus] = useState<MacroDualFocus>('money_market');
  const [pinnedByUser, setPinnedByUser] = useState<boolean>(false);
  const [autoPreviewOpen, setAutoPreviewOpen] = useState<boolean>(false);
  const [isHoveringApBoard, setIsHoveringApBoard] = useState<boolean>(false);
  const [retainedHoveredUid, setRetainedHoveredUid] = useState<string | null>(null);
  const [commitHoldOpen, setCommitHoldOpen] = useState<boolean>(false);
  const [frozenPlayPreview, setFrozenPlayPreview] = useState<APPreviewProjection | null>(null);
  const [commitFlashNonce, setCommitFlashNonce] = useState<number>(0);
  const [lastCommitSummary, setLastCommitSummary] = useState<string | null>(null);
  const [lastCommittedCardMeta, setLastCommittedCardMeta] = useState<LinkedCardMeta | null>(null);
  const [zoomOpen, setZoomOpen] = useState<boolean>(false);
  const autoPreviewOpenRef = useRef<boolean>(false);
  autoPreviewOpenRef.current = autoPreviewOpen;
  const isHoveringApBoardRef = useRef<boolean>(false);
  isHoveringApBoardRef.current = isHoveringApBoard;
  const retainedHoveredUidRef = useRef<string | null>(null);
  retainedHoveredUidRef.current = retainedHoveredUid;
  const lastAutoSwitchedPreviewUidRef = useRef<string | null>(null);

  // Authoritative game engine state
  const [state, dispatch] = useReducer(gameReducer, undefined, () =>
    createInitialState(1, 'historical'),
  );

  // Interactive selection & inspection states
  const [hoveredCardUid, setHoveredCardUid] = useState<string | null>(null);
  const [selectedCardUid, setSelectedCardUid] = useState<string | null>(null);
  const [inspectedBoardCardId, setInspectedBoardCardId] = useState<CardId | null>(null);
  const [pendingReplace, setPendingReplace] = useState<{
    cardUid: string;
    targets?: PlayTargetSelection;
  } | null>(null);
  const [pendingIrreversible, setPendingIrreversible] = useState<{
    cardUid: string;
    cardId: CatalogCardId;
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

  // Per-subturn Floating Historical Briefing state (auto-shows every subturn, dynamic 7 chars/sec!)
  const [briefingOpen, setBriefingOpen] = useState<boolean>(false);
  const lastShownBriefingKeyRef = useRef<string>('');

  // Camera-Guided 3D Spotlight Tutorial state (`-1` = inactive, `0..3` = active spotlight tour)
  const [tutorialStepIndex, setTutorialStepIndex] = useState<number>(-1);

  // Center-Screen Ceremonial Quota Lamp-Extinguish Feedback state
  const [quotaLampEvent, setQuotaLampEvent] = useState<QuotaLampExtinguishEvent | null>(null);
  const quotaLampNonceRef = useRef<number>(0);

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
  }, []);

  useEffect(() => {
    preloadAllCardAssets();
    audioDirector.preloadThemes();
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

  // Initial mount architectural entrance settles back to 'idle' cleanly (140ms)
  useEffect(() => {
    if (reducedMotion) {
      setPageTransitionPhase('idle');
      return;
    }
    const t = window.setTimeout(() => setPageTransitionPhase('idle'), 140);
    return () => window.clearTimeout(t);
  }, [reducedMotion]);

  /** Crisp 250ms architectural view transition (110ms leave + 140ms enter) */
  const navigateToView = useCallback(
    (nextView: AppView, onBeforeSwap?: () => void) => {
      if (pageLeaveTimerRef.current !== null) {
        window.clearTimeout(pageLeaveTimerRef.current);
        pageLeaveTimerRef.current = null;
      }
      if (pageEnterTimerRef.current !== null) {
        window.clearTimeout(pageEnterTimerRef.current);
        pageEnterTimerRef.current = null;
      }

      if (reducedMotion) {
        onBeforeSwap?.();
        setView(nextView);
        setPageTransitionPhase('idle');
        return;
      }

      setPageTransitionPhase('leaving');
      pageLeaveTimerRef.current = window.setTimeout(() => {
        pageLeaveTimerRef.current = null;
        onBeforeSwap?.();
        setView(nextView);
        setPageTransitionPhase('entering');
        pageEnterTimerRef.current = window.setTimeout(() => {
          pageEnterTimerRef.current = null;
          setPageTransitionPhase('idle');
        }, 140);
      }, 110);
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
    setCommitHoldOpen(true);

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
      setCommitHoldOpen(false);
      setLastCommitSummary(null);
      setLastCommittedCardMeta(null);
      commitRetractTimerRef.current = null;
    }, 1550);
  }, []);

  const handleTurnSequenceComplete = useCallback((recommendedView: ManualCameraView) => {
    if (recommendedView === 'overview' && !manualTabletopLockRef.current) {
      setCameraMode('overview');
    } else if (recommendedView === 'tabletop') {
      setCameraMode('tabletop');
    }
  }, []);

  const handleSequenceStart = useCallback(() => {
    setHoveredCardUid(null);
    setSelectedCardUid(null);
    isHoveringApBoardRef.current = false;
    setIsHoveringApBoard(false);
    retainedHoveredUidRef.current = null;
    setRetainedHoveredUid(null);
    lastAutoSwitchedPreviewUidRef.current = null;
  }, []);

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

  const { presentedState, isAnimating } = sequencer;

  // 4-Track BGM scene mode, briefing low-pass/ducking, and battle tension hooks
  useEffect(() => {
    const dir = audioDirector as unknown as {
      setSceneMode?: (mode: 'menu' | 'battle') => void;
    };
    dir.setSceneMode?.(view === 'battle' ? 'battle' : 'menu');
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
    );
  }, [
    presentedState.stage,
    presentedState.subturn,
    presentedState.mode,
    presentedState.routeBranch,
  ]);

  // Automatically display floating Subturn Briefing at the start of EVERY subturn
  useEffect(() => {
    if (view !== 'battle' || isAnimating || presentedState.outcome !== 'ongoing') return;
    if (tutorialStepIndex >= 0) return;
    const uniqueKey = `${presentedState.mode}_${presentedState.stage}_${presentedState.subturn}_${presentedState.routeBranch}`;
    if (lastShownBriefingKeyRef.current !== uniqueKey) {
      lastShownBriefingKeyRef.current = uniqueKey;
      setBriefingOpen(true);
    }
  }, [
    view,
    isAnimating,
    tutorialStepIndex,
    presentedState.mode,
    presentedState.stage,
    presentedState.subturn,
    presentedState.routeBranch,
    presentedState.outcome,
  ]);

  // Reset all transient battle UI state cleanly
  const clearInteraction = useCallback(
    (startTutorialTour = false) => {
      clearApTimers();
      sequencer.skipAll();
      setHoveredCardUid(null);
      setSelectedCardUid(null);
      setInspectedBoardCardId(null);
      setPendingReplace(null);
      setPendingIrreversible(null);
      setLockedRejectFeedback(null);
      setHighlightedRegimeInstanceId(null);
      setOutcomeDismissed(false);
      setShowTransitionModal(false);
      setZoomOpen(false);
      setPinnedByUser(false);
      setAutoPreviewOpen(false);
      isHoveringApBoardRef.current = false;
      setIsHoveringApBoard(false);
      retainedHoveredUidRef.current = null;
      setRetainedHoveredUid(null);
      lastAutoSwitchedPreviewUidRef.current = null;
      setCommitHoldOpen(false);
      setFrozenPlayPreview(null);
      setLastCommitSummary(null);
      setLastCommittedCardMeta(null);
      setQuotaLampEvent(null);
      setCameraMode('overview');
      manualTabletopLockRef.current = false;
      prevCameraBeforeTrinityRef.current = 'overview';
      if (startTutorialTour) {
        lastShownBriefingKeyRef.current = 'tutorial_1_1_A';
        setBriefingOpen(false);
        setTutorialStepIndex(0);
      } else {
        lastShownBriefingKeyRef.current = '';
        setTutorialStepIndex(-1);
      }
    },
    [clearApTimers, sequencer],
  );

  // Precompute PlayValidation for every card in hand
  const validations = useMemo(() => {
    const map: Record<string, PlayValidation> = {};
    for (const inst of presentedState.hand) {
      map[inst.uid] = previewCardPlay(presentedState, inst.uid);
    }
    return map;
  }, [presentedState]);

  const tutorialActive =
    view === 'battle' && tutorialStepIndex >= 0 && tutorialStepIndex < TUTORIAL_STEPS.length;
  const tutorialFocusTarget: TutorialFocusTarget | null = tutorialActive
    ? TUTORIAL_STEPS[tutorialStepIndex].focusTarget
    : null;

  const isTrinityCloseUp = cameraMode === 'trinity';

  // Preserve the hovered card while cursor moves onto APClipboard (or into ZoomModal) so both panels stay locked & interactive
  const validRetainedUid =
    retainedHoveredUid && presentedState.hand.some((c) => c.uid === retainedHoveredUid)
      ? retainedHoveredUid
      : null;
  const effectiveHoveredUid =
    hoveredCardUid ??
    (isHoveringApBoard || autoPreviewOpen || zoomOpen ? validRetainedUid : null);

  const livePointerCardUid =
    isAnimating || briefingOpen || tutorialActive || isTrinityCloseUp
      ? null
      : (selectedCardUid ?? hoveredCardUid);

  const activePreviewUid =
    isAnimating || briefingOpen || tutorialActive || isTrinityCloseUp
      ? null
      : (selectedCardUid ?? effectiveHoveredUid);
  const activePreviewValidation = activePreviewUid ? validations[activePreviewUid] ?? null : null;
  const activeApPreview = frozenPlayPreview ?? activePreviewValidation?.apPreview ?? null;

  const activeHandUidForInspect =
    briefingOpen || tutorialActive || isTrinityCloseUp
      ? null
      : (effectiveHoveredUid ?? selectedCardUid);
  const activeHandInstForInspect = activeHandUidForInspect
    ? presentedState.hand.find((c) => c.uid === activeHandUidForInspect) ?? null
    : null;
  const activeInspectedCardId: CardId | null =
    briefingOpen || tutorialActive || isTrinityCloseUp
      ? null
      : (activeHandInstForInspect?.cardId ?? inspectedBoardCardId);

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

  // Instant 0ms AP Modal auto-open on hover + interactive hover-lock when cursor moves onto APClipboard!
  useEffect(() => {
    if (view !== 'battle' || isAnimating || briefingOpen || tutorialActive || isTrinityCloseUp) {
      if (hoverCloseTimerRef.current !== null) {
        window.clearTimeout(hoverCloseTimerRef.current);
        hoverCloseTimerRef.current = null;
      }
      isHoveringApBoardRef.current = false;
      setIsHoveringApBoard(false);
      retainedHoveredUidRef.current = null;
      setRetainedHoveredUid(null);
      lastAutoSwitchedPreviewUidRef.current = null;
      setAutoPreviewOpen(false);
      return;
    }

    if (livePointerCardUid) {
      if (hoverCloseTimerRef.current !== null) {
        window.clearTimeout(hoverCloseTimerRef.current);
        hoverCloseTimerRef.current = null;
      }
      retainedHoveredUidRef.current = livePointerCardUid;
      setRetainedHoveredUid(livePointerCardUid);

      const liveVal = validations[livePointerCardUid] ?? null;
      if (liveVal) {
        if (lastAutoSwitchedPreviewUidRef.current !== livePointerCardUid) {
          lastAutoSwitchedPreviewUidRef.current = livePointerCardUid;
          const target = resolveAffectedChartTarget(liveVal.apPreview, liveVal.recommendedChartTab);
          setClipboardTab(target.tab);
          setMacroFocus(target.macroFocus);
        }
        setAutoPreviewOpen(true);
      }
      return;
    }

    if (isHoveringApBoard || zoomOpen) {
      if (hoverCloseTimerRef.current !== null) {
        window.clearTimeout(hoverCloseTimerRef.current);
        hoverCloseTimerRef.current = null;
      }
      return;
    }

    if (autoPreviewOpenRef.current || retainedHoveredUidRef.current !== null) {
      if (hoverCloseTimerRef.current === null) {
        hoverCloseTimerRef.current = window.setTimeout(() => {
          hoverCloseTimerRef.current = null;
          if (isHoveringApBoardRef.current) return;
          setAutoPreviewOpen(false);
          retainedHoveredUidRef.current = null;
          setRetainedHoveredUid(null);
          lastAutoSwitchedPreviewUidRef.current = null;
        }, 220);
      }
    }
  }, [
    view,
    isAnimating,
    briefingOpen,
    settingsOpen,
    tutorialActive,
    isTrinityCloseUp,
    livePointerCardUid,
    isHoveringApBoard,
    zoomOpen,
    validations,
  ]);

  const effectiveClipboardOpen =
    !briefingOpen &&
    !tutorialActive &&
    !isTrinityCloseUp &&
    (pinnedByUser || autoPreviewOpen || commitHoldOpen || isHoveringApBoard);

  const isPairedWithCard = Boolean(activeInspectedCardId) && effectiveClipboardOpen;
  const cardPairAligned =
    effectiveClipboardOpen || Boolean(activePreviewUid && activePreviewValidation);
  const effectiveLinkedCardMeta =
    activeLinkedCardMeta ?? (commitHoldOpen ? lastCommittedCardMeta : null);
  const effectiveLinkedCardKey = activeHandInstForInspect
    ? `hand:${activeHandInstForInspect.uid}`
    : activeInspectedCardId
      ? `board:${activeInspectedCardId}`
      : commitHoldOpen && lastCommittedCardMeta
        ? `commit:${commitFlashNonce}:${lastCommittedCardMeta.cardId}`
        : null;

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

  const handleToggleClipboard = useCallback(() => {
    clearApTimers();
    if (cameraMode === 'trinity') {
      setCameraMode(prevCameraBeforeTrinityRef.current);
    }
    if (effectiveClipboardOpen) {
      setPinnedByUser(false);
      setAutoPreviewOpen(false);
      isHoveringApBoardRef.current = false;
      setIsHoveringApBoard(false);
      retainedHoveredUidRef.current = null;
      setRetainedHoveredUid(null);
      lastAutoSwitchedPreviewUidRef.current = null;
      setCommitHoldOpen(false);
    } else {
      setPinnedByUser(true);
    }
  }, [clearApTimers, cameraMode, effectiveClipboardOpen]);

  const handleClipboardTabChange = useCallback((tab: ClipboardTab) => {
    setClipboardTab(tab);
  }, []);

  const handleCameraModeChange = useCallback((next: ManualCameraView) => {
    setCameraMode((prev) => {
      if (next === 'trinity' && prev !== 'trinity') {
        prevCameraBeforeTrinityRef.current = prev;
      }
      return next;
    });
    manualTabletopLockRef.current = next === 'tabletop';
    if (next === 'tabletop' || next === 'statues' || next === 'trinity') {
      setHoveredCardUid(null);
      isHoveringApBoardRef.current = false;
      setIsHoveringApBoard(false);
      retainedHoveredUidRef.current = null;
      setRetainedHoveredUid(null);
      lastAutoSwitchedPreviewUidRef.current = null;
    }
    if (next === 'trinity') {
      setSelectedCardUid(null);
      setInspectedBoardCardId(null);
    }
  }, []);

  const handleToggleTrinityView = useCallback(() => {
    if (isAnimating) return;
    setCameraMode((prev) => {
      if (prev === 'trinity') {
        const restored = prevCameraBeforeTrinityRef.current;
        manualTabletopLockRef.current = restored === 'tabletop';
        return restored;
      }
      prevCameraBeforeTrinityRef.current = prev;
      manualTabletopLockRef.current = false;
      setHoveredCardUid(null);
      setSelectedCardUid(null);
      setInspectedBoardCardId(null);
      isHoveringApBoardRef.current = false;
      setIsHoveringApBoard(false);
      retainedHoveredUidRef.current = null;
      setRetainedHoveredUid(null);
      lastAutoSwitchedPreviewUidRef.current = null;
      return 'trinity';
    });
  }, [isAnimating]);

  const handleCloseTrinityView = useCallback(() => {
    setCameraMode((prev) => {
      if (prev !== 'trinity') return prev;
      const restored = prevCameraBeforeTrinityRef.current;
      manualTabletopLockRef.current = restored === 'tabletop';
      return restored;
    });
  }, []);

  const handleClickStatue = useCallback(
    (_stat: StatKey) => {
      if (isAnimating || briefingOpen || tutorialActive) return;
      setHoveredCardUid(null);
      isHoveringApBoardRef.current = false;
      setIsHoveringApBoard(false);
      retainedHoveredUidRef.current = null;
      setRetainedHoveredUid(null);
      lastAutoSwitchedPreviewUidRef.current = null;
      setCameraMode((prev) => {
        const next: ManualCameraView = prev === 'statues' ? 'overview' : 'statues';
        manualTabletopLockRef.current = false;
        return next;
      });
    },
    [isAnimating, briefingOpen, tutorialActive],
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
          ? 'Card cannot be enacted right now.'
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

  // Execute card play + fire prominent Center-Screen Quota Lamp-Extinguish Feedback!
  const executePlayCardNow = useCallback(
    (cardUid: string, targets?: PlayTargetSelection) => {
      if (isAnimating || briefingOpen || tutorialActive) return;
      const check = validatePlayCard(state, cardUid, targets);
      if (check.needsRegimeReplace && !targets?.replaceOngoingInstanceId) {
        setPendingReplace({ cardUid, targets });
        return;
      }
      if (!check.playable) {
        triggerLockedCardFeedback(cardUid, check);
        return;
      }

      const inst = state.hand.find((c) => c.uid === cardUid);
      const def = inst ? CARD_CATALOG[inst.cardId] : null;
      const isMinionCard = def?.category === 'entity_shield' || def?.category === 'entity_auto';

      const nextMinionLeft = isMinionCard
        ? Math.max(0, state.minionPlaysLeft - 1)
        : state.minionPlaysLeft;
      const nextPolicyLeft = isMinionCard
        ? state.policyPlaysLeft
        : Math.max(0, state.policyPlaysLeft - 1);
      const extinguishedIndex = isMinionCard ? 0 : Math.max(1, Math.min(3, state.policyPlaysLeft));
      setQuotaLampEvent({
        nonce: ++quotaLampNonceRef.current,
        extinguishedIndex,
        minionPlaysLeft: nextMinionLeft,
        policyPlaysLeft: nextPolicyLeft,
        cardTitle: def ? (langRef.current === 'en' ? def.name.en : def.name.zh) : '',
      });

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
        setCommitHoldOpen(true);
        if (commitRetractTimerRef.current !== null) {
          window.clearTimeout(commitRetractTimerRef.current);
        }
        commitRetractTimerRef.current = window.setTimeout(() => {
          setFrozenPlayPreview(null);
          setCommitHoldOpen(false);
          setLastCommittedCardMeta(null);
          commitRetractTimerRef.current = null;
        }, 3600);
      }
      setClipboardTab(affectedTarget.tab);
      setMacroFocus(affectedTarget.macroFocus);

      const handIdx = state.hand.findIndex((c) => c.uid === cardUid);
      if (handIdx >= 0) {
        const offset = handIdx - (state.hand.length - 1) / 2;
        sequencer.recordHandOrigin([offset * 1.12, 1.38, 6.25]);
      }

      dispatch({ type: 'PLAY_CARD', cardUid, targets });
      setSelectedCardUid(null);
      setHoveredCardUid(null);
      isHoveringApBoardRef.current = false;
      setIsHoveringApBoard(false);
      retainedHoveredUidRef.current = null;
      setRetainedHoveredUid(null);
      lastAutoSwitchedPreviewUidRef.current = null;
      if (hoverCloseTimerRef.current !== null) {
        window.clearTimeout(hoverCloseTimerRef.current);
        hoverCloseTimerRef.current = null;
      }
      setPendingReplace(null);
      setPendingIrreversible(null);
    },
    [isAnimating, briefingOpen, tutorialActive, state, sequencer, triggerLockedCardFeedback],
  );

  // Intercepts irreversible high-risk shocks for Hold-to-Publish confirmation ONLY
  const attemptPlayCard = useCallback(
    (cardUid: string, targets?: PlayTargetSelection) => {
      if (isAnimating || briefingOpen || tutorialActive) return;
      const check = validatePlayCard(state, cardUid, targets);
      if (!check.playable && !check.needsRegimeReplace) {
        triggerLockedCardFeedback(cardUid, check);
        return;
      }
      const inst = state.hand.find((c) => c.uid === cardUid);
      if (inst && IRREVERSIBLE_SHOCK_CARD_IDS.has(inst.cardId)) {
        setPendingIrreversible({ cardUid, cardId: inst.cardId, targets });
        setSelectedCardUid(null);
        return;
      }
      executePlayCardNow(cardUid, targets);
    },
    [
      isAnimating,
      briefingOpen,
      tutorialActive,
      state,
      triggerLockedCardFeedback,
      executePlayCardNow,
    ],
  );

  const handleClickHandCard = useCallback(
    (cardUid: string) => {
      if (isAnimating || briefingOpen || tutorialActive) return;
      audioDirector.unlock();
      if (cameraMode === 'trinity') {
        handleCloseTrinityView();
      }
      const inst = state.hand.find((c) => c.uid === cardUid);
      if (!inst) return;
      const val = validations[cardUid];
      if (!val || !val.playable) {
        if (val) triggerLockedCardFeedback(cardUid, val);
        else audioDirector.playDangerPulse();
        return;
      }

      const def = CARD_CATALOG[inst.cardId];

      if (def.targetMode === 'none') {
        attemptPlayCard(cardUid);
        return;
      }

      if (def.targetMode === 'player_shield' && val.validShieldTargetIds.length <= 1) {
        attemptPlayCard(cardUid, { shieldTargetId: val.validShieldTargetIds[0] });
        return;
      }

      if (def.targetMode === 'enemy_minion' && val.validEnemyTargetIds.length === 1) {
        attemptPlayCard(cardUid, { enemyTargetId: val.validEnemyTargetIds[0] });
        return;
      }

      if (def.targetMode === 'enemy_or_boss') {
        const totalOpts = val.validEnemyTargetIds.length + (val.canTargetBoss ? 1 : 0);
        if (totalOpts === 1) {
          attemptPlayCard(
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
        attemptPlayCard(cardUid, {
          enemyTargetId: val.validEnemyTargetIds[0],
          shieldTargetId: val.validShieldTargetIds[0],
        });
        return;
      }

      if (def.targetMode === 'enemy_or_boss_and_shield') {
        const totalEnemyOpts = val.validEnemyTargetIds.length + (val.canTargetBoss ? 1 : 0);
        if (totalEnemyOpts === 1 && val.validShieldTargetIds.length <= 1) {
          attemptPlayCard(cardUid, {
            ...(val.canTargetBoss
              ? { targetBoss: true }
              : { enemyTargetId: val.validEnemyTargetIds[0] }),
            shieldTargetId: val.validShieldTargetIds[0],
          });
          return;
        }
      }

      setSelectedCardUid((prev) => (prev === cardUid ? null : cardUid));
    },
    [
      isAnimating,
      briefingOpen,
      tutorialActive,
      cameraMode,
      handleCloseTrinityView,
      state.hand,
      validations,
      triggerLockedCardFeedback,
      attemptPlayCard,
    ],
  );

  const handleTargetEnemy = useCallback(
    (enemyTargetId: string) => {
      if (!selectedCardUid || isAnimating) return;
      const val = validations[selectedCardUid];
      attemptPlayCard(selectedCardUid, {
        enemyTargetId,
        shieldTargetId: val?.validShieldTargetIds[0],
      });
    },
    [selectedCardUid, isAnimating, validations, attemptPlayCard],
  );

  const handleTargetBoss = useCallback(() => {
    if (!selectedCardUid || isAnimating) return;
    const val = validations[selectedCardUid];
    attemptPlayCard(selectedCardUid, {
      targetBoss: true,
      shieldTargetId: val?.validShieldTargetIds[0],
    });
  }, [selectedCardUid, isAnimating, validations, attemptPlayCard]);

  const handleTargetShield = useCallback(
    (shieldTargetId: string) => {
      if (!selectedCardUid || isAnimating) return;
      const val = validations[selectedCardUid];
      const def =
        CARD_CATALOG[
          state.hand.find((c) => c.uid === selectedCardUid)?.cardId ?? 'gl_ela_window'
        ];
      if (def.targetMode === 'player_shield') {
        attemptPlayCard(selectedCardUid, { shieldTargetId });
      } else {
        attemptPlayCard(selectedCardUid, {
          shieldTargetId,
          enemyTargetId: val?.validEnemyTargetIds[0],
          targetBoss: val?.validEnemyTargetIds.length === 0 && val?.canTargetBoss,
        });
      }
    },
    [selectedCardUid, isAnimating, validations, state.hand, attemptPlayCard],
  );

  const handleHoverCard = useCallback((uid: string | null) => {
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
      setCommitHoldOpen(false);
      retainedHoveredUidRef.current = uid;
      setRetainedHoveredUid(uid);
    }
    setHoveredCardUid((prev) => {
      if (uid && uid !== prev) {
        audioDirector.playHover();
      }
      return uid;
    });
  }, []);

  // Entry Mode Launchers (with smooth architectural view transition)
  const launchBattle = useCallback(
    (stage: StageNumber, mode: GameMode, seed?: number) => {
      audioDirector.unlock();
      navigateToView('battle', () => {
        dispatch({ type: 'INIT_STAGE', stage, mode, seed });
        clearInteraction(mode === 'tutorial');
      });
    },
    [clearInteraction, navigateToView],
  );

  const handleStartTutorial = useCallback(() => {
    launchBattle(1, 'tutorial');
  }, [launchBattle]);

  const handleStartRandom = useCallback(() => {
    const freshSeed = ((Date.now() & 0x7fffffff) ^ 0x51a7c3) >>> 0;
    launchBattle(1, 'random', freshSeed || 1337);
  }, [launchBattle]);

  const handleLaunchHistoricalStage = useCallback(
    (stage: StageNumber) => {
      launchBattle(stage, 'historical');
    },
    [launchBattle],
  );

  const handleResetStage = useCallback(() => {
    audioDirector.unlock();
    const freshSeed =
      state.mode === 'random' || state.mode === 'free'
        ? ((Date.now() & 0x7fffffff) ^ 0x29f1a7) >>> 0
        : undefined;
    dispatch({ type: 'INIT_STAGE', stage: state.stage, mode: state.mode, seed: freshSeed });
    clearInteraction(state.mode === 'tutorial');
  }, [state.stage, state.mode, clearInteraction]);

  const handleEndTurn = useCallback(() => {
    if (isAnimating || briefingOpen || tutorialActive) return;
    audioDirector.unlock();
    if (cameraMode === 'trinity') {
      handleCloseTrinityView();
    }
    setSelectedCardUid(null);
    setHoveredCardUid(null);
    isHoveringApBoardRef.current = false;
    setIsHoveringApBoard(false);
    retainedHoveredUidRef.current = null;
    setRetainedHoveredUid(null);
    lastAutoSwitchedPreviewUidRef.current = null;
    setPendingIrreversible(null);
    dispatch({ type: 'END_TURN' });
  }, [isAnimating, briefingOpen, tutorialActive, cameraMode, handleCloseTrinityView]);

  const handleConfirmTransition = useCallback(
    (choice: TransitionChoice) => {
      audioDirector.unlock();
      dispatch({ type: 'TRANSITION_TO_STAGE_2', choice });
      clearInteraction(false);
    },
    [clearInteraction],
  );

  const handleTryRouteB = useCallback(() => {
    audioDirector.unlock();
    navigateToView('battle', () => {
      dispatch({ type: 'JUMP_DEMO_POINT', stage: 2, subturn: 2, route: 'B' });
      clearInteraction(false);
    });
  }, [clearInteraction, navigateToView]);

  const handleMacroFocusChange = useCallback((focus: MacroDualFocus) => {
    setMacroFocus(focus);
  }, []);

  const handleTutorialNext = useCallback(() => {
    setTutorialStepIndex((prev) => {
      if (prev + 1 >= TUTORIAL_STEPS.length) return -1;
      return prev + 1;
    });
  }, []);

  const handleTutorialSkip = useCallback(() => {
    setTutorialStepIndex(-1);
  }, []);

  // Keyboard shortcuts (1-5 cards, R reset, Esc cancel/exit Trinity, Space skip animation)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      if (briefingOpen || settingsOpen) return;

      if (e.key === 'Escape') {
        if (pendingIrreversible) {
          setPendingIrreversible(null);
          return;
        }
        if (tutorialActive) {
          setTutorialStepIndex(-1);
          return;
        }
        if (cameraMode === 'trinity') {
          handleCloseTrinityView();
          return;
        }
        setSelectedCardUid(null);
        setZoomOpen(false);
        setPendingReplace(null);
        return;
      }

      if (view !== 'battle') return;

      if (e.code === 'Space' && isAnimating) {
        e.preventDefault();
        sequencer.skipAll();
        return;
      }

      if ((e.key === 'r' || e.key === 'R') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        handleResetStage();
        return;
      }

      if (
        !isAnimating &&
        !tutorialActive &&
        !pendingIrreversible &&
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
    tutorialActive,
    pendingIrreversible,
    cameraMode,
    handleCloseTrinityView,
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

  const pendingIrreversibleDef = pendingIrreversible
    ? CARD_CATALOG[pendingIrreversible.cardId]
    : null;

  const stageHistoricalRef = ARGENTINA_STAGES[presentedState.stage].historicalInflationRef;
  const toggleLang = useCallback(
    () => setLang((l) => (l === 'bilingual' ? 'en' : 'bilingual')),
    [],
  );
  const cycleAudio = useCallback(() => {
    audioDirector.cycleMode();
  }, []);

  const isEn = lang === 'en';
  const viewTransitionClass =
    pageTransitionPhase === 'leaving'
      ? 'ekon-page-leaving'
      : pageTransitionPhase === 'entering'
        ? 'animate-page-enter'
        : '';

  return (
    <div
      className="fixed inset-0 w-screen h-screen overflow-hidden bg-[#0E1A18]"
      data-page-transition={pageTransitionPhase}
      data-background-paused={isBackgroundPaused ? 'true' : 'false'}
    >
      {/* Level-1 EKON Solid Matte Archival Main Menu (ZERO live 3D backdrop!) */}
      {view === 'home' && (
        <div key="view-home" className={`fixed inset-0 ${viewTransitionClass}`}>
          <ExhibitHome
            lang={lang}
            audioMode={audioMode}
            onToggleLang={toggleLang}
            onCycleAudio={cycleAudio}
            onOpenSettings={handleOpenSettings}
            onStartTutorial={handleStartTutorial}
            onStartRandom={handleStartRandom}
            onOpenCountrySelect={() => {
              audioDirector.unlock();
              navigateToView('country_select');
            }}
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
            onLaunchScenario={handleLaunchHistoricalStage}
          />
        </div>
      )}

      {/* In-Battle Live 3D Desk + Non-Reflow HUD + Compact AP Policy Board + Trinity + Briefing */}
      {view === 'battle' && (
        <div key="view-battle" data-testid="battle-view" className={`fixed inset-0 ${viewTransitionClass}`}>
          <BankerDeskScene
            state={presentedState}
            lang={lang}
            attractMode={false}
            clipboardOpen={effectiveClipboardOpen}
            cameraMode={cameraMode}
            onCameraModeChange={handleCameraModeChange}
            onClickStatue={handleClickStatue}
            cameraOverride={sequencer.cameraOverride}
            tutorialFocusTarget={tutorialFocusTarget}
            isAnimating={isAnimating}
            sequencerSpeed={sequencer.speed}
            reducedMotion={reducedMotion}
            graphicsSettings={graphicsSettings}
            paused={isBackgroundPaused}
            hoveredCardUid={
              briefingOpen || tutorialActive || isTrinityCloseUp ? null : hoveredCardUid
            }
            selectedCardUid={
              briefingOpen || tutorialActive || isTrinityCloseUp ? null : selectedCardUid
            }
            validations={validations}
            choreography={sequencer.choreography}
            suggestedCardIds={
              presentedState.mode === 'tutorial'
                ? presentedState.tutorialHint?.suggestedCardIds
                : undefined
            }
            highlightedRegimeInstanceId={highlightedRegimeInstanceId}
            onHoverCard={handleHoverCard}
            onClickCard={handleClickHandCard}
            onClickLockedCard={triggerLockedCardFeedback}
            onPrepareCardOrigin={sequencer.recordHandOrigin}
            onTargetEnemy={handleTargetEnemy}
            onTargetBoss={handleTargetBoss}
            onTargetShield={handleTargetShield}
            onHoverTrinity={() => undefined}
            onClickTrinity={handleToggleTrinityView}
            onInspectBoardCard={setInspectedBoardCardId}
            onStampImpact={sequencer.handleStampImpact}
          />

          <BattleHudOverlay
            state={presentedState}
            lang={lang}
            audioTier={audioMode}
            cameraMode={cameraMode}
            isAnimating={isAnimating}
            sequencerSpeed={sequencer.speed}
            hoveredCardUid={
              briefingOpen || tutorialActive || isTrinityCloseUp ? null : effectiveHoveredUid
            }
            selectedCardUid={
              briefingOpen || tutorialActive || isTrinityCloseUp ? null : selectedCardUid
            }
            inspectedBoardCardId={
              briefingOpen || tutorialActive || isTrinityCloseUp ? null : inspectedBoardCardId
            }
            validations={validations}
            apClipboardOpen={effectiveClipboardOpen}
            pairAligned={cardPairAligned}
            hasActiveApPreview={Boolean(activeApPreview)}
            paused={isBackgroundPaused}
            reducedMotion={reducedMotion}
            lockedRejectFeedback={lockedRejectFeedback}
            onReturnHome={() => {
              navigateToView('home', () => clearInteraction(false));
            }}
            onOpenBriefing={() => setBriefingOpen(true)}
            onOpenSettings={handleOpenSettings}
            onToggleLang={toggleLang}
            onCycleAudio={cycleAudio}
            onSelectCameraMode={handleCameraModeChange}
            onToggleTrinityView={handleToggleTrinityView}
            onToggleSpeed={() => sequencer.setSpeed(sequencer.speed === 1 ? 2 : 1)}
            onSkipAnimation={sequencer.skipAll}
            onResetStage={handleResetStage}
            onEndTurn={handleEndTurn}
            onCancelSelection={() => setSelectedCardUid(null)}
            onTargetEnemy={handleTargetEnemy}
            onTargetBoss={handleTargetBoss}
            onTargetShield={handleTargetShield}
          />

          {/* Dedicated Impossible Trinity Close-Up Right-Side Large Archival Explanation Panel */}
          <TrinityCloseUpPanel
            open={isTrinityCloseUp && !briefingOpen && !tutorialActive}
            state={presentedState}
            lang={lang}
            onClose={handleCloseTrinityView}
          />

          {/* Compact Same-Height Zero-Scroll AP Economic Policy Board ("变化单") */}
          <APClipboard
            state={presentedState}
            lang={lang}
            activeTab={clipboardTab}
            macroFocus={macroFocus}
            collapsed={!effectiveClipboardOpen}
            pinnedByUser={pinnedByUser}
            apPreview={activeApPreview}
            linkedCard={effectiveLinkedCardMeta}
            linkedCardKey={effectiveLinkedCardKey}
            pairedWithCard={isPairedWithCard}
            commitFlashNonce={commitFlashNonce}
            lastCommitSummary={lastCommitSummary}
            onToggleCollapse={handleToggleClipboard}
            onTabChange={handleClipboardTabChange}
            onMacroFocusChange={handleMacroFocusChange}
            onOpenZoom={() => setZoomOpen(true)}
            onBoardPointerEnter={handleBoardPointerEnter}
            onBoardPointerLeave={handleBoardPointerLeave}
            historicalRef={stageHistoricalRef}
          />

          {/* Prominent Center-Screen Ceremonial Quota Lamp-Extinguish Overlay */}
          <QuotaLampOverlay event={quotaLampEvent} lang={lang} />

          {/* Upper-Docked 8-Year-Old-Friendly Camera-Guided Tutorial Panel */}
          <TutorialOverlay
            active={tutorialActive && !briefingOpen}
            stepIndex={tutorialStepIndex}
            lang={lang}
            onNext={handleTutorialNext}
            onSkip={handleTutorialSkip}
          />

          {/* Per-Subturn Punchy Transparent History Briefing Overlay (Dynamic 7 chars/sec!) */}
          <SubturnBriefingModal
            open={briefingOpen}
            briefing={activeBriefing}
            lang={lang}
            paused={isBackgroundPaused}
            onDismiss={() => setBriefingOpen(false)}
          />

          {/* Fullscreen 4-Chart Analytical Modal */}
          <ChartZoomModal
            open={zoomOpen}
            onClose={() => setZoomOpen(false)}
            state={presentedState}
            lang={lang}
            apPreview={activeApPreview}
            historicalRef={stageHistoricalRef}
          />

          {/* Irreversible High-Risk Shock Hold-to-Publish Confirmation Modal */}
          {pendingIrreversible && pendingIrreversibleDef && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#081012]/90 p-4"
              data-testid="irreversible-confirm-modal"
              onClick={() => setPendingIrreversible(null)}
            >
              <div
                className="w-full max-w-lg rounded-lg bg-[#0F1C1E] border-2 border-[#C4443A] p-6 text-[#EFE9DC] shadow-[0_28px_72px_rgba(0,0,0,0.92)]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-3 border-b border-[#2D4448] pb-3.5">
                  <div className="flex items-center gap-2.5">
                    <AlertTriangle className="w-6 h-6 text-[#F07C73] shrink-0" />
                    <div>
                      <div className="font-times text-xs font-bold tracking-[0.2em] uppercase text-[#E88A80]">
                        {isEn ? 'IRREVERSIBLE SOVEREIGN ACTION' : '不可逆主权冲击确认'}
                      </div>
                      <h3 className="font-songti font-bold text-2xl text-[#EFE9DC] mt-0.5">
                        {isEn ? pendingIrreversibleDef.name.en : pendingIrreversibleDef.name.zh}
                      </h3>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingIrreversible(null)}
                    className="ekon-btn-subtle p-1.5 rounded bg-[#16272A] hover:bg-[#233D42] text-[#EFE9DC] cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <ul className="mt-4 space-y-1.5 text-sm sm:text-base font-songti text-[#F2ECE0]">
                  {(isEn
                    ? pendingIrreversibleDef.effectLinesEn
                    : pendingIrreversibleDef.effectLinesZh
                  ).map((line, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-[#E07C73] font-bold">·</span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>

                <p className="mt-3 text-xs sm:text-sm font-kaiti text-[#CBB286] leading-relaxed">
                  {isEn
                    ? pendingIrreversibleDef.historyNote.en
                    : pendingIrreversibleDef.historyNote.zh}
                </p>

                <div className="mt-5 pt-4 border-t border-[#2D4448] flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setPendingIrreversible(null)}
                    className="ekon-btn px-4 py-2.5 rounded bg-[#16272A] hover:bg-[#21383D] border border-[#344E54] text-[#EFE9DC] font-songti font-bold text-sm sm:text-base cursor-pointer"
                  >
                    {isEn ? 'Cancel' : '取消'}
                  </button>
                  <HoldConfirmButton
                    onConfirm={() =>
                      executePlayCardNow(
                        pendingIrreversible.cardUid,
                        pendingIrreversible.targets,
                      )
                    }
                    holdDurationMs={650}
                    testId="irreversible-hold-confirm-btn"
                    fillClassName="bg-[#D93829]/60"
                    className="ekon-btn px-5 py-2.5 rounded bg-[#8E1B16] hover:bg-[#A8201A] border border-[#E88A80] text-[#FFF7E6] font-songti font-bold text-sm sm:text-base cursor-pointer"
                  >
                    <span>{isEn ? 'HOLD TO ENACT' : '长按确认颁布'}</span>
                  </HoldConfirmButton>
                </div>
              </div>
            </div>
          )}

          {/* 3/3 Regime Slot Replacement Modal (with Shred/Dust delete animation) */}
          <RegimeReplaceModal
            open={Boolean(pendingReplace)}
            incomingCard={pendingReplaceCardDef}
            existingRegimes={state.playerOngoing}
            lang={lang}
            onSelectReplace={(instanceId) => {
              if (!pendingReplace) return;
              executePlayCardNow(pendingReplace.cardUid, {
                ...pendingReplace.targets,
                replaceOngoingInstanceId: instanceId,
              });
            }}
            onCancel={() => setPendingReplace(null)}
          />

          {/* Stage 1 -> Stage 2 Transition Modal */}
          <PhaseTransitionModal
            open={showTransitionModal}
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
              navigateToView('home', () => clearInteraction(false));
            }}
            onReturnCountrySelect={() => {
              navigateToView('country_select', () => clearInteraction(false));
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
        className={`pointer-events-none fixed inset-0 z-[70] bg-[#0B1514] flex items-center justify-center transition-opacity duration-[110ms] ease-out ${
          pageTransitionPhase === 'leaving' ? 'opacity-90' : 'opacity-0'
        }`}
      >
        <div className="w-40 h-[1.5px] bg-gradient-to-r from-transparent via-[#C4A675] to-transparent" />
      </div>
    </div>
  );
};

export default App;
