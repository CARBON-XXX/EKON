import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  getStageConfig,
  isRandomMode,
  CARD_CATALOG,
  CORRALITO_GATE_TOKEN,
  computeCarryOverPreview,
  createInitialState,
  gameReducer,
  getSubturnBriefing,
  hasNextStage,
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
import { turnsInStage } from './engine/reducer';
import { audioDirector, installInterfaceAudio, type AudioMode } from './audio/AudioDirector';
import {
  pickRandomCountryTrack,
  resolveBattleCountryTrack,
  resolveBattleTension,
  type BgmCountryTrack,
} from './audio/BgmEngine';
import { EntryScreen, SceneBoundary } from './components/EntryScreen';
import { getCountryScenario } from './data/scenarios';
import { useActionSequencer, type ManualCameraView } from './sequencer';
import { useShredderController } from './scene/useShredderController';
import { ExhibitHome } from './components/ExhibitHome';
import { Grain, SiteBackdrop } from './components/SiteBackdrop';
import { CountrySelectView } from './components/CountrySelectView';
import {
  APClipboard,
  resolveAffectedChartTarget,
  type ClipboardTab,
  type LinkedCardMeta,
  type MacroDualFocus,
} from './components/APClipboard';
import {
  BattleHudOverlay,
  type LockedRejectFeedback,
  type UndoablePolicyItem,
} from './components/BattleHudOverlay';
import {
  AllyTargetModal,
  type AllyTargetModalMode,
  type TargetDraftState,
} from './components/AllyTargetModal';
import { ChartZoomModal } from './components/ChartZoomModal';
import { RegimeReplaceModal } from './components/RegimeReplaceModal';
import { PhaseTransitionModal } from './components/PhaseTransitionModal';
import { OutcomeModal } from './components/OutcomeModal';
import { OpeningFilm } from './components/OpeningFilm';
import { PauseMenu } from './components/PauseMenu';
import { TelegramReader } from './components/TelegramReader';
import { TypedCaption } from './components/TypedCaption';
import { settlingLoses } from './components/settlingLoses';
import { CAPITAL, RANDOM_CAPITAL, getFilmScript, type FilmAct } from './data/openingFilm';
import {
  ANCHOR_POSITIONS,
  getEnemySlotPos,
  getHandSlotPose,
  getPlayerOngoingAnchor,
  getPlayerSlotPos,
} from './scene/spatialAnchors';
import type { AllyBuffFxTrigger } from './scene/CardPlayFX3D';
import type { TelegramText } from './components/telegramFace';
import { fetchHeldPictures } from './components/Held';
import { coverIsHere, fetchFilm } from './net/delivery';
import { SettingsModal } from './components/SettingsModal';
import { useBackgroundPause } from './hooks/useBackgroundPause';
import {
  loadGraphicsSettings,
  saveGraphicsSettings,
  setActiveVisualStyle,
  type FpsCap,
  type GraphicsQuality,
  type GraphicsSettings,
  type VisualStyle,
} from './settings/graphicsSettings';

/** From the first move over the telegram until its photograph begins to show, in the last moment of the move (LEAN_SEC in scene/CameraRig.tsx) */
const LEAN_MS = 385;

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
  /** What the picture is cut on: brown card between the main menu and the case files, black before and after the table */
  veilMode: 'none' | 'card' | 'black';
}
const VIEW_TRANSITION_SPECS: Record<ViewTransitionKind, ViewTransitionSpec> = {
  start_to_home: {
    leaveClass: 'ekon-tx-start-leave',
    enterClass: 'ekon-tx-home-from-start',
    leaveMs: 90,
    enterMs: 680,
    veilMode: 'none',
  },
  dossier_forward: {
    leaveClass: 'ekon-tx-dossier-leave-forward',
    enterClass: 'ekon-tx-dossier-enter-forward',
    leaveMs: 430,
    enterMs: 640,
    veilMode: 'card',
  },
  dossier_back: {
    leaveClass: 'ekon-tx-dossier-leave-back',
    enterClass: 'ekon-tx-dossier-enter-back',
    leaveMs: 300,
    enterMs: 620,
    veilMode: 'card',
  },
  to_table: {
    leaveClass: 'ekon-tx-to-table-leave',
    enterClass: 'ekon-tx-to-table-enter',
    leaveMs: 460,
    enterMs: 280,
    veilMode: 'black',
  },
  from_table: {
    leaveClass: 'ekon-tx-from-table-leave',
    enterClass: 'ekon-tx-from-table-enter',
    leaveMs: 200,
    enterMs: 620,
    veilMode: 'black',
  },
  default: {
    leaveClass: 'ekon-page-leaving',
    enterClass: 'animate-page-enter',
    leaveMs: 200,
    enterMs: 280,
    veilMode: 'black',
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

let appRandomSeedNonce = 0;
function nextFreshRandomSeed(): number {
  appRandomSeedNonce = (appRandomSeedNonce + 1) >>> 0;
  let entropy = ((Date.now() & 0xffffffff) ^ Math.imul(appRandomSeedNonce, 0x9e3779b1)) >>> 0;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    entropy = (entropy ^ buf[0]) >>> 0;
  } else {
    entropy = (entropy ^ ((Math.random() * 0x100000000) >>> 0)) >>> 0;
  }
  return entropy || 0x5a17f3c9;
}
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
  const lastRandomBgmTrackRef = useRef<BgmCountryTrack | undefined>(undefined);
  const [randomBgmTrack, setRandomBgmTrack] = useState<BgmCountryTrack>('argentina');
  const rerollRandomBgmTrack = useCallback(() => {
    const next = pickRandomCountryTrack(lastRandomBgmTrackRef.current);
    lastRandomBgmTrackRef.current = next;
    setRandomBgmTrack(next);
    return next;
  }, []);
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

  // The parchment stays closed until the player pulls it out.
  const [clipboardTab, setClipboardTab] = useState<ClipboardTab>('macro_dual');
  const [macroFocus, setMacroFocus] = useState<MacroDualFocus>('money_market');
  const [pinnedByUser, setPinnedByUser] = useState<boolean>(false);
  const [zoomOpen, setZoomOpen] = useState<boolean>(false);
  const pinnedByUserRef = useRef<boolean>(false);
  pinnedByUserRef.current = pinnedByUser;
  const [isHoveringPaper, setIsHoveringPaper] = useState<boolean>(false);
  const [retainedInspect, setRetainedInspect] = useState<RetainedInspectTarget | null>(null);
  const [frozenPlayPreview, setFrozenPlayPreview] = useState<APPreviewProjection | null>(null);
  const [commitFlashNonce, setCommitFlashNonce] = useState<number>(0);
  const [lastCommitSummary, setLastCommitSummary] = useState<string | null>(null);
  const [lastCommittedCardMeta, setLastCommittedCardMeta] = useState<LinkedCardMeta | null>(null);
  const isHoveringPaperRef = useRef<boolean>(false);
  isHoveringPaperRef.current = isHoveringPaper;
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
  const [targetDraft, setTargetDraft] = useState<TargetDraftState>({});
  const [allyBuffFx, setAllyBuffFx] = useState<AllyBuffFxTrigger | null>(null);
  const allyBuffFxNonceRef = useRef<number>(0);
  const shredResetRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!selectedCardUid) {
      setTargetDraft({});
    }
  }, [selectedCardUid]);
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

  // The way into a stage: the date while the table is set, a film, its last picture, a telegram, then the table itself
  const [film, setFilm] = useState<{ id: number; country: CountryId; stage: StageNumber; mode: CampaignMode; act: FilmAct } | null>(null);
  const filmCount = useRef(0);
  const act = view === 'battle' && film ? film.act : null;
  /** The table is there, but nobody has seen it yet */
  const filmRunning = act !== null && act !== 'table';
  /** Bent over the telegram on the table. A moment later its photograph takes over, and nobody sees the table any more. */
  const [leaning, setLeaning] = useState(false);
  const [leant, setLeant] = useState<'no' | 'over' | 'covered'>('no');
  /** Telegram whose date has been typed across the corner of the picture */
  const [captioned, setCaptioned] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  /** No WebGL: the flat table has neither lever nor telegram, so the briefing comes back as a sheet over it */
  const [flat, setFlat] = useState(false);
  // Before the film and after it, wait until the table has been drawn. In between it stands still.
  const waitsForTable = act === 'card' || act === 'holding';
  const tableWatch = useMemo(
    () => (film && waitsForTable ? { id: `${film.id}-${act}`, thorough: act === 'card' } : null),
    [film?.id, act, waitsForTable],
  );
  const [drawnWatch, setDrawnWatch] = useState('');
  const tableDrawn = flat ? sceneReady : tableWatch !== null && drawnWatch === tableWatch.id;
  const [manualBriefing, setManualBriefing] = useState(false);
  const [readBriefing, setReadBriefing] = useState('');
  const [trainingEntered, setTrainingEntered] = useState(false);
  /** The turn the player has ended with the lever */
  const [settleKey, setSettleKey] = useState<string | null>(null);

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

  // The case files are laid out after the cover arrives so the first paint stays fast and lightweight
  const [deskLaid, setDeskLaid] = useState(false);
  useEffect(() => {
    if (view === 'country_select') setDeskLaid(true);
    else if (view !== 'home') setDeskLaid(false);
    else if (viewTransition.phase === 'idle') {
      let gone = false;
      const later = window.setTimeout(() => void coverIsHere.then(() => { if (!gone) setDeskLaid(true); }), 220);
      return () => {
        gone = true;
        window.clearTimeout(later);
      };
    }
  }, [view, viewTransition.phase]);

  // Prioritized loading: cover -> table code/assets -> opening film (skipped on slow lines)
  useEffect(() => {
    if (view !== 'home' && view !== 'country_select') return;
    let gone = false;
    const later = window.setTimeout(() => {
      void fetchHeldPictures().then(() => {
        if (!gone) void loadDesk().catch(() => {});
      });
      if (!detectReducedMotion() && !gone) void fetchFilm();
    }, view === 'home' ? 900 : 400);
    return () => {
      gone = true;
      window.clearTimeout(later);
    };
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
    isHoveringPaperRef.current = false;
    setIsHoveringPaper(false);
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
  useEffect(() => {
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  }, [lang]);

  useEffect(() => {
    setActiveVisualStyle(graphicsSettings.visualStyle);
  }, [graphicsSettings.visualStyle]);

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

  const handleChangeVisualStyle = useCallback((visualStyle: VisualStyle) => {
    setActiveVisualStyle(visualStyle);
    setGraphicsSettings((prev) => {
      if (prev.visualStyle === visualStyle) return prev;
      const next: GraphicsSettings = { ...prev, visualStyle };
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
    paused: isBackgroundPaused || menuOpen || filmRunning,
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
  const calm = !isAnimating && presentedState.outcome === 'ongoing';
  const readingTelegram = view === 'battle' && !flat && !filmRunning && calm && leaning;
  const sheetOpen = view === 'battle' && flat && !filmRunning && calm && (manualBriefing || readBriefing !== briefingKey);
  /** Something is held in front of the table */
  const briefingOpen = filmRunning || readingTelegram || sheetOpen;
  const dismissBriefing = useCallback(() => {
    setManualBriefing(false);
    setReadBriefing(briefingKey);
  }, [briefingKey]);
  useEffect(() => {
    if (!readingTelegram) return;
    audioDirector.playTelegramLift();
    const over = window.setTimeout(() => setLeant('over'), reducedMotion ? 0 : LEAN_MS);
    const covered = window.setTimeout(() => setLeant('covered'), LEAN_MS + 300);
    return () => {
      window.clearTimeout(over);
      window.clearTimeout(covered);
      setLeant('no');
      audioDirector.playTelegramLand(0);
    };
  }, [readingTelegram, reducedMotion]);
  const settling = settleKey !== null && (settleKey === briefingKey || isAnimating);

  // The film brings its own sound, and the training entrance is silent
  const coverSilent = waitsForTable || act === 'playing' || (view === 'training' && !trainingEntered);

  const activeBattleBgmTrack = useMemo(
    () =>
      resolveBattleCountryTrack(
        presentedState.country,
        isRandomMode(presentedState.mode),
        randomBgmTrack,
      ),
    [presentedState.country, presentedState.mode, randomBgmTrack],
  );

  // What the score and the room know about the game.
  // Order matters: silence first when a cover goes up, country track before scene mode when it comes down.
  useEffect(() => {
    if (view !== 'training') setTrainingEntered(false);
    if (coverSilent) audioDirector.setCoverSilence(true);
    if (view === 'battle') audioDirector.setCountryTrack(activeBattleBgmTrack);
    audioDirector.setSceneMode(view === 'battle' || view === 'training' ? 'battle' : 'menu');
    if (!coverSilent) audioDirector.setCoverSilence(false);
  }, [view, coverSilent, activeBattleBgmTrack]);

  useEffect(() => {
    // Also behind the film's telegram: the score opens up when it goes down
    audioDirector.setBriefingMuffled(view === 'battle' && (briefingOpen || menuOpen));
  }, [view, briefingOpen, menuOpen]);

  const battlePhase = filmRunning ? 'arrive' : presentedState.outcome !== 'ongoing' ? 'over' : settling ? 'settle' : 'think';
  useEffect(() => {
    if (view === 'battle') audioDirector.setBattlePhase(battlePhase);
  }, [view, battlePhase]);

  /**
   * Strictly > 65% crisis (boss pressure > 65 or any vital stat < 35) switches into Climax.
   * Hold music tension steady while numeric settlement / split-flap animations are in flight
   * (so a rise-then-drop flap never triggers a brief false climax) and only update once settled.
   */
  const tensionSettling = settling || isAnimating;
  const settledBossPower = presentedState.boss.power;
  const settledCT = presentedState.stats.CT;
  const settledFS = presentedState.stats.FS;
  const settledRO = presentedState.stats.RO;
  const settledOutcome = presentedState.outcome;

  useEffect(() => {
    if (view !== 'battle') return;
    const nextTension = resolveBattleTension(
      audioDirector.getBattleTension(),
      settledBossPower,
      { CT: settledCT, FS: settledFS, RO: settledRO },
      { settling: tensionSettling, outcome: settledOutcome },
    );
    audioDirector.setBattleTension(nextTension);
  }, [view, tensionSettling, settledOutcome, settledBossPower, settledCT, settledFS, settledRO]);

  // Current subturn's history-focused Thunder Briefing
  const activeBriefing = useMemo(() => {
    const modeKey = presentedState.mode === 'free' ? 'random' : presentedState.mode;
    return getSubturnBriefing(
      presentedState.stage,
      presentedState.subturn,
      modeKey,
      presentedState.routeBranch,
      presentedState.country,
      presentedState.randomCampaign,
    );
  }, [
    presentedState.stage,
    presentedState.subturn,
    presentedState.mode,
    presentedState.routeBranch,
    presentedState.country,
    presentedState.randomCampaign,
  ]);

  const telegramText = useMemo<TelegramText>(() => {
    const { boss, subturn, stage, turnYearLabel, mode, randomCampaign } = presentedState;
    const en = lang === 'en';
    const randomMode = isRandomMode(mode);
    const headline = activeBriefing.headlineEn;
    const turns = turnsInStage(presentedState);
    const randomTotalStages = randomCampaign?.totalStages;
    const place = randomMode
      ? en
        ? `Ekon Land, turn ${subturn} of ${turns}`
        : `Ekon Land · 第 ${subturn}/${turns} 回合`
      : en
        ? `${country.name.en}, turn ${subturn} of ${turns}`
        : `${country.name.zh} · 第 ${subturn}/${turns} 回合`;
    const yearText = randomMode
      ? en
        ? randomTotalStages
          ? `Stage ${stage}/${randomTotalStages} · Turn ${subturn}`
          : `Stage ${stage} · Turn ${subturn}`
        : randomTotalStages
          ? `第 ${stage}/${randomTotalStages} 阶段 · 第 ${subturn} 期`
          : `第 ${stage} 阶段 · 第 ${subturn} 期`
      : turnYearLabel;
    return {
      key: `${stageInitNonce}-${stage}-${subturn}`,
      year: yearText,
      place,
      from: randomMode
        ? en
          ? 'Ekon Land Central Bank'
          : 'Ekon Land 央行'
        : country.name[en ? 'en' : 'zh'],
      town: randomMode ? RANDOM_CAPITAL : CAPITAL[country.id],
      turn: `${subturn}/${turns}`,
      headline: activeBriefing.headlineZh,
      headlineEn: headline.includes(' · ') ? headline.slice(headline.indexOf(' · ') + 3) : headline,
      body: activeBriefing.bodyZh,
      bodyEn: activeBriefing.bodyEn,
      threat: boss.name[en ? 'en' : 'zh'],
      marks: en ? `contain ≤${boss.targetP}, collapse >${boss.maxControlP}` : `化解 ≤${boss.targetP}　失控 >${boss.maxControlP}`,
    };
    // The numbers on it are those of the turn it came with
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBriefing, country, lang, presentedState.mode, presentedState.stage, presentedState.subturn, presentedState.turnYearLabel, presentedState.randomCampaign, stageInitNonce]);
  const captionLines = useMemo(
    () => [{ text: telegramText.year }, { text: lang === 'en' ? telegramText.headlineEn : telegramText.headline }],
    [telegramText, lang],
  );
  const captionDue =
    view === 'battle' && sceneReady && !flat && film === null && calm && !menuOpen && captioned !== telegramText.key;

  const lethal = !isAnimating && settlingLoses(presentedState);

  const startFilm = useCallback(
    (filmCountry: CountryId, stage: StageNumber, mode: CampaignMode = 'historical') => {
      filmCount.current += 1;
      setFilm({ id: filmCount.current, country: filmCountry, stage, mode, act: 'card' });
      setLeaning(false);
    },
    [],
  );
  const handleFilmAct = useCallback((next: FilmAct) => {
    setFilm((f) => f && { ...f, act: next });
    if (next === 'table') audioDirector.playHouseLights();
  }, []);
  const handleFilmGone = useCallback(() => {
    setFilm(null);
    // The film has just told where and when this is
    setCaptioned(telegramText.key);
  }, [telegramText.key]);

  const openBriefing = useCallback(() => {
    if (!calm) return;
    if (flat) setManualBriefing(true);
    else {
      setHoveredCardUid(null);
      setInspectedBoardCardId(null);
      setInspectedBoardInstanceId(null);
      setLeaning(true);
    }
  }, [calm, flat]);
  const putTelegramDown = useCallback(() => setLeaning(false), []);
  useEffect(() => {
    if (!calm) putTelegramDown();
  }, [calm, putTelegramDown]);

  const openMenu = useCallback(() => {
    setHoveredCardUid(null);
    setMenuOpen(true);
  }, []);
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  // Reset all transient battle UI state cleanly
  const clearInteraction = useCallback(
    () => {
      clearApTimers();
      sequencer.skipAll();
      shredResetRef.current?.();
      setHoveredCardUid(null);
      setSelectedCardUid(null);
      setTargetDraft({});
      setAllyBuffFx(null);
      setUndoSelecting(false);
      setInspectedBoardCardId(null);
      setInspectedBoardInstanceId(null);
      setPendingReplace(null);
      setLockedRejectFeedback(null);
      setHighlightedRegimeInstanceId(null);
      setOutcomeDismissed(false);
      setShowTransitionModal(false);
      pinnedByUserRef.current = false;
      setPinnedByUser(false);
      clearRetainedInspect();
      setFrozenPlayPreview(null);
      setLastCommitSummary(null);
      setLastCommittedCardMeta(null);
      setUndoCascadeNotice(null);
      setSettleKey(null);
      setMenuOpen(false);
      setLeaning(false);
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

  // Tell which later cards an undo took back along with the chosen one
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
      turnPlayedActions: state.turnPlayedActions,
    };

    if (view !== 'battle' || newEvents.length === 0) return;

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
  // onto APClipboard, OR for as long as APClipboard stays pinned open!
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

  // Keep the 3D hand card lifted while hovered, or while pinned alongside APClipboard.
  const sceneHoveredCardUid =
    briefingOpen || suppressInspectAndAp || isAnimating
      ? null
      : (livePointerCardUid ??
          (liveBoardCardId === null && (effectiveClipboardOpen || isHoveringPaper)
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

    if (effectiveClipboardOpen || isHoveringPaper || zoomOpen) {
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
          if (pinnedByUserRef.current || isHoveringPaperRef.current) {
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
    isHoveringPaper,
    zoomOpen,
    validations,
    clearRetainedInspect,
  ]);

  const isPairedWithCard = Boolean(activeInspectedCardId) && effectiveClipboardOpen;
  const effectiveLinkedCardMeta = activeLinkedCardMeta ?? lastCommittedCardMeta;
  const effectiveLinkedCardKey = activeHandInstForInspect
    ? `hand:${activeHandInstForInspect.uid}`
    : activeInspectedCardId
      ? `board:${activeInspectedCardId}:${effectiveBoardInstanceId ?? ''}`
      : lastCommittedCardMeta
        ? `commit:${commitFlashNonce}:${lastCommittedCardMeta.cardId}`
        : null;

  const handlePaperPointerEnter = useCallback(() => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    isHoveringPaperRef.current = true;
    setIsHoveringPaper(true);
  }, []);

  const handlePaperPointerLeave = useCallback(() => {
    isHoveringPaperRef.current = false;
    setIsHoveringPaper(false);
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
      audioDirector.playForbiddenBuzz();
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
        sequencer.recordHandOrigin(getHandSlotPose(handIdx, state.hand.length + 1).position, { fallback: true });
      }

      // Emit 3D allied empowerment particle stream & ground energy ripple when targeting an allied slot
      if (inst) {
        const playedDef = CARD_CATALOG[inst.cardId];
        const isIntlPlay = Boolean(playedDef?.origin?.startsWith('intl_'));
        if (targets?.shieldTargetId) {
          const shieldInst = state.playerMinions.find((m) => m.instanceId === targets.shieldTargetId);
          if (shieldInst) {
            setAllyBuffFx({
              nonce: ++allyBuffFxNonceRef.current,
              pos: getPlayerSlotPos(shieldInst.slotIndex, 0.06),
              kind: playedDef?.id === 'intl_swiss_swap_line' ? 'swap' : 'shield',
              isIntl: isIntlPlay,
            });
          }
        } else if (
          targets?.projectInstanceId ||
          targets?.forwardChoice === 'advance_project' ||
          playedDef?.id === 'intl_germany_dm_reform' ||
          playedDef?.id === 'intl_germany_kfw'
        ) {
          const targetProj =
            (targets?.projectInstanceId
              ? state.playerOngoing.find((o) => o.instanceId === targets.projectInstanceId)
              : undefined) ??
            state.playerOngoing.find(
              (o) => Boolean(o.projectTarget && !o.projectCompleted && !o.projectStalled),
            );
          if (targetProj) {
            setAllyBuffFx({
              nonce: ++allyBuffFxNonceRef.current,
              pos: getPlayerOngoingAnchor(targetProj.slotIndex, 0.06),
              kind: 'project',
              isIntl: isIntlPlay,
            });
          }
        }
      }

      setUndoCascadeNotice(null);
      dispatch({ type: 'PLAY_CARD', cardUid, targets, deferCrisisShatter: true });
      setUndoSelecting(false);
      setSelectedCardUid(null);
      setTargetDraft({});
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

  const rejectCurseForShredder = useCallback((discardDef: (typeof CARD_CATALOG)[keyof typeof CARD_CATALOG]) => {
    audioDirector.playForbiddenBuzz();
    audioDirector.playDangerPulse();
    const isEnNow = langRef.current === 'en';
    setLockedRejectFeedback({
      nonce: ++lockedRejectNonceRef.current,
      cardTitle: isEnNow ? discardDef.name.en : discardDef.name.zh,
      reason: isEnNow
        ? 'Penalty cards cannot be shredded — play them to purge.'
        : '滞留负面牌无法被碎纸机粉碎，须消耗行动与指标打出清除。',
    });
    if (lockedRejectTimerRef.current !== null) {
      window.clearTimeout(lockedRejectTimerRef.current);
    }
    lockedRejectTimerRef.current = window.setTimeout(() => {
      setLockedRejectFeedback(null);
      lockedRejectTimerRef.current = null;
    }, 1850);
  }, []);

  const commitSingleDiscard = useCallback((uid: string) => {
    dispatch({ type: 'DISCARD_CARD', cardUid: uid });
  }, []);

  const clearShredHoverAndInspect = useCallback(() => {
    setHoveredCardUid(null);
    clearRetainedInspect();
  }, [clearRetainedInspect]);

  const canDiscard =
    view === 'battle' &&
    sceneReady &&
    calm &&
    state.phase === 'PLAYER_ACTION' &&
    state.hand.length > 0 &&
    !briefingOpen &&
    !pendingReplace &&
    !selectedCardUid &&
    !undoSelecting &&
    !menuOpen &&
    !settingsOpen &&
    !showTransitionModal &&
    !filmRunning &&
    (flat || cameraMode === 'overview') &&
    !effectiveClipboardOpen;

  const shredder = useShredderController({
    hand: state.hand,
    canDiscard,
    reducedMotion,
    sequencerSpeed: sequencer.speed,
    onCommitSingleDiscard: commitSingleDiscard,
    onRejectCurseCard: rejectCurseForShredder,
    onClearHoverAndInspect: clearShredHoverAndInspect,
  });
  const { discarding } = shredder;
  const sceneAnimating = isAnimating || shredder.shredding;

  shredResetRef.current = () => {
    shredder.skipShredSequence(true);
    shredder.setDiscarding(false);
  };

  const toggleDiscard = useCallback(() => {
    shredder.toggleDiscard(true);
  }, [shredder]);

  const enterCardSelection = useCallback(
    (cardUid: string, initialDraft: TargetDraftState = {}) => {
      const nextSelected = selectedCardUid === cardUid ? null : cardUid;
      if (nextSelected !== null) {
        setUndoSelecting(false);
        setHoveredCardUid(null);
        setInspectedBoardCardId(null);
        setInspectedBoardInstanceId(null);
        pinnedByUserRef.current = false;
        setPinnedByUser(false);
        clearRetainedInspect();
        setTargetDraft(initialDraft);
      } else {
        setTargetDraft({});
      }
      setSelectedCardUid(nextSelected);
    },
    [selectedCardUid, clearRetainedInspect],
  );

  const handleClickHandCard = useCallback(
    (cardUid: string, options?: { shiftKey?: boolean }) => {
      if (isAnimating || shredder.shredding || briefingOpen) return;
      audioDirector.unlock();
      const inst = state.hand.find((c) => c.uid === cardUid);
      if (!inst) return;
      if (discarding) {
        if (!canDiscard) return;
        shredder.handleShredCardClick(cardUid, options);
        return;
      }
      const val = validations[cardUid];
      if (!val || (!val.playable && !val.needsRegimeReplace && !val.needsBoardSlotReplace)) {
        if (val) triggerLockedCardFeedback(cardUid, val);
        else audioDirector.playDangerPulse();
        return;
      }

      const def = CARD_CATALOG[inst.cardId];
      const validProjects =
        val.validProjectTargetIds ??
        state.playerOngoing
          .filter((o) => Boolean(o.projectTarget && !o.projectCompleted && !o.projectStalled))
          .map((o) => o.instanceId);
      const validEnemyRegimes =
        val.validEnemyOngoingTargetIds ?? state.enemyOngoing.map((o) => o.instanceId);

      // 1. Forward Guidance: choose +1 Unit Deployment or advance a specific non-stalled project
      if (def.id === 'gl_forward_guidance') {
        if (validProjects.length === 0) {
          executePlayCardNow(cardUid, { forwardChoice: 'unit_quota' });
          return;
        }
        enterCardSelection(cardUid);
        return;
      }

      // 2. Swiss FX Swap Line: always keep stat-choice UI whenever >=1 shield exists (never auto-skip!)
      if (def.id === 'intl_swiss_swap_line') {
        if (val.validShieldTargetIds.length === 0) {
          executePlayCardNow(cardUid);
          return;
        }
        enterCardSelection(
          cardUid,
          val.validShieldTargetIds.length === 1
            ? { shieldTargetId: val.validShieldTargetIds[0] }
            : {},
        );
        return;
      }

      // 3. Multi-project choice on deploy (KfW Bank when 2+ active non-stalled projects exist)
      if (def.id === 'intl_germany_kfw') {
        if (validProjects.length >= 2) {
          enterCardSelection(cardUid);
          return;
        }
        executePlayCardNow(
          cardUid,
          validProjects.length === 1 ? { projectInstanceId: validProjects[0] } : undefined,
        );
        return;
      }

      // 4. Multi-enemy-regime repeal choice (Rodrigazo / DM Reform when 2+ enemy regimes exist)
      if (def.id === 'ar1_rodrigazo_adjust' || def.id === 'intl_germany_dm_reform') {
        if (validEnemyRegimes.length >= 2) {
          enterCardSelection(cardUid);
          return;
        }
        executePlayCardNow(
          cardUid,
          validEnemyRegimes.length === 1
            ? { enemyOngoingInstanceId: validEnemyRegimes[0] }
            : undefined,
        );
        return;
      }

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

      if (def.targetMode === 'enemy_minion_and_shield') {
        if (val.validEnemyTargetIds.length <= 1 && val.validShieldTargetIds.length <= 1) {
          executePlayCardNow(cardUid, {
            enemyTargetId: val.validEnemyTargetIds[0],
            shieldTargetId: val.validShieldTargetIds[0],
          });
          return;
        }
        const initDraft: TargetDraftState = {};
        if (val.validEnemyTargetIds.length === 1) {
          initDraft.enemyTargetId = val.validEnemyTargetIds[0];
        }
        if (val.validShieldTargetIds.length === 1) {
          initDraft.shieldTargetId = val.validShieldTargetIds[0];
        }
        enterCardSelection(cardUid, initDraft);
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
        const initDraft: TargetDraftState = {};
        if (totalEnemyOpts === 1) {
          if (val.canTargetBoss) initDraft.targetBoss = true;
          else if (val.validEnemyTargetIds[0]) initDraft.enemyTargetId = val.validEnemyTargetIds[0];
        }
        if (val.validShieldTargetIds.length === 1) {
          initDraft.shieldTargetId = val.validShieldTargetIds[0];
        }
        enterCardSelection(cardUid, initDraft);
        return;
      }

      enterCardSelection(cardUid);
    },
    [
      isAnimating,
      briefingOpen,
      state.hand,
      state.playerOngoing,
      state.enemyOngoing,
      discarding,
      canDiscard,
      shredder,
      validations,
      triggerLockedCardFeedback,
      executePlayCardNow,
      enterCardSelection,
    ],
  );

  // Derived targeting context (B8 dual-target, swap-line, multi-project, multi-regime & ally camera/aura cues)
  const targetingContext = useMemo(() => {
    const empty = {
      active: false,
      modalMode: null as AllyTargetModalMode | null,
      cardDef: null as (typeof CARD_CATALOG)[keyof typeof CARD_CATALOG] | null,
      validEnemyTargetIds: [] as string[],
      canTargetBoss: false,
      validShieldTargetIds: [] as string[],
      validProjectTargetIds: [] as string[],
      validEnemyOngoingTargetIds: [] as string[],
      canChooseForwardUnitQuota: true,
      sceneEnemyTargetIds: [] as string[],
      sceneCanTargetBoss: false,
      sceneShieldTargetIds: [] as string[],
      sceneProjectTargetIds: [] as string[],
      sceneEnemyOngoingTargetIds: [] as string[],
      lockedTargetId: null as string | null,
      lockedTargetPos: null as [number, number, number] | null,
      targetingAllyPhase: false,
    };

    if (!selectedCardUid || briefingOpen || undoSelecting || isAnimating) return empty;
    const inst = state.hand.find((c) => c.uid === selectedCardUid);
    const val = validations[selectedCardUid];
    if (!inst || !val) return empty;
    const def = CARD_CATALOG[inst.cardId];
    if (!def) return empty;

    const validEnemyTargetIds = val.validEnemyTargetIds ?? [];
    const canTargetBoss = Boolean(val.canTargetBoss);
    const validShieldTargetIds = val.validShieldTargetIds ?? [];
    const validProjectTargetIds =
      val.validProjectTargetIds ??
      state.playerOngoing
        .filter((o) => Boolean(o.projectTarget && !o.projectCompleted && !o.projectStalled))
        .map((o) => o.instanceId);
    const validEnemyOngoingTargetIds =
      val.validEnemyOngoingTargetIds ?? state.enemyOngoing.map((o) => o.instanceId);
    const canChooseForwardUnitQuota =
      val.canChooseForwardUnitQuota ??
      !state.playerOngoing.some((o) => Boolean(o.setsMinionQuotaZero));

    let modalMode: AllyTargetModalMode | null = null;
    if (def.id === 'gl_forward_guidance') {
      modalMode = 'forward_guidance';
    } else if (def.id === 'intl_swiss_swap_line' && validShieldTargetIds.length >= 1) {
      modalMode = 'swap_line';
    } else if (def.id === 'intl_germany_kfw' && validProjectTargetIds.length >= 2) {
      modalMode = 'project_select';
    } else if (
      (def.id === 'ar1_rodrigazo_adjust' || def.id === 'intl_germany_dm_reform') &&
      validEnemyOngoingTargetIds.length >= 2
    ) {
      modalMode = 'enemy_regime_select';
    } else if (
      def.targetMode === 'enemy_or_boss_and_shield' ||
      def.targetMode === 'enemy_minion_and_shield'
    ) {
      modalMode = 'dual_enemy_and_shield';
    } else if (def.targetMode === 'player_shield' && validShieldTargetIds.length >= 2) {
      modalMode = 'ally_shield_select';
    }

    let sceneEnemyTargetIds = validEnemyTargetIds;
    let sceneCanTargetBoss = canTargetBoss;
    let sceneShieldTargetIds = validShieldTargetIds;
    let sceneProjectTargetIds: string[] = [];
    let sceneEnemyOngoingTargetIds: string[] = [];
    let lockedTargetId: string | null = null;
    let lockedTargetPos: [number, number, number] | null = null;
    let targetingAllyPhase = false;

    if (modalMode === 'dual_enemy_and_shield') {
      const hasEnemyLocked = Boolean(targetDraft.enemyTargetId || targetDraft.targetBoss);
      const hasShieldLocked = Boolean(targetDraft.shieldTargetId);
      sceneEnemyTargetIds = hasEnemyLocked ? [] : validEnemyTargetIds;
      sceneCanTargetBoss = hasEnemyLocked ? false : canTargetBoss;
      sceneShieldTargetIds = hasShieldLocked ? [] : validShieldTargetIds;
      targetingAllyPhase = hasEnemyLocked && !hasShieldLocked;

      if (targetDraft.enemyTargetId) {
        lockedTargetId = targetDraft.enemyTargetId;
        const m = state.enemyMinions.find((e) => e.instanceId === targetDraft.enemyTargetId);
        if (m) lockedTargetPos = getEnemySlotPos(m.slotIndex, 0.22);
      } else if (targetDraft.targetBoss) {
        lockedTargetPos = ANCHOR_POSITIONS.enemyHqBeam;
      } else if (targetDraft.shieldTargetId) {
        lockedTargetId = targetDraft.shieldTargetId;
        const sh = state.playerMinions.find((p) => p.instanceId === targetDraft.shieldTargetId);
        if (sh) lockedTargetPos = getPlayerSlotPos(sh.slotIndex, 0.22);
      }
    } else if (modalMode === 'swap_line') {
      targetingAllyPhase = true;
      sceneEnemyTargetIds = [];
      sceneCanTargetBoss = false;
      sceneShieldTargetIds = validShieldTargetIds;
      const activeSwapShieldId =
        targetDraft.shieldTargetId ??
        (validShieldTargetIds.length === 1 ? validShieldTargetIds[0] : null);
      if (activeSwapShieldId) {
        lockedTargetId = activeSwapShieldId;
        const sh = state.playerMinions.find((p) => p.instanceId === activeSwapShieldId);
        if (sh) lockedTargetPos = getPlayerSlotPos(sh.slotIndex, 0.22);
      }
    } else if (modalMode === 'forward_guidance' || modalMode === 'project_select') {
      targetingAllyPhase = true;
      sceneEnemyTargetIds = [];
      sceneCanTargetBoss = false;
      sceneShieldTargetIds = [];
      sceneProjectTargetIds = validProjectTargetIds;
    } else if (modalMode === 'ally_shield_select') {
      targetingAllyPhase = true;
      sceneEnemyTargetIds = [];
      sceneCanTargetBoss = false;
      sceneShieldTargetIds = validShieldTargetIds;
    } else if (modalMode === 'enemy_regime_select') {
      targetingAllyPhase = false;
      sceneEnemyTargetIds = [];
      sceneCanTargetBoss = false;
      sceneShieldTargetIds = [];
      sceneEnemyOngoingTargetIds = validEnemyOngoingTargetIds;
    }

    return {
      active: true,
      modalMode,
      cardDef: def,
      validEnemyTargetIds,
      canTargetBoss,
      validShieldTargetIds,
      validProjectTargetIds,
      validEnemyOngoingTargetIds,
      canChooseForwardUnitQuota,
      sceneEnemyTargetIds,
      sceneCanTargetBoss,
      sceneShieldTargetIds,
      sceneProjectTargetIds,
      sceneEnemyOngoingTargetIds,
      lockedTargetId,
      lockedTargetPos,
      targetingAllyPhase,
    };
  }, [
    selectedCardUid,
    briefingOpen,
    undoSelecting,
    isAnimating,
    state.hand,
    state.playerOngoing,
    state.enemyOngoing,
    state.enemyMinions,
    state.playerMinions,
    validations,
    targetDraft,
  ]);

  const handleTargetEnemy = useCallback(
    (enemyTargetId: string) => {
      if (!selectedCardUid || isAnimating) return;
      const inst = state.hand.find((c) => c.uid === selectedCardUid);
      const def = inst ? CARD_CATALOG[inst.cardId] : null;
      const val = validations[selectedCardUid];
      if (!def || !val) return;

      const isDual =
        def.targetMode === 'enemy_or_boss_and_shield' ||
        def.targetMode === 'enemy_minion_and_shield';
      if (isDual) {
        const resolvedShieldId =
          targetDraft.shieldTargetId ??
          (val.validShieldTargetIds.length <= 1 ? val.validShieldTargetIds[0] : undefined);
        if (resolvedShieldId !== undefined || val.validShieldTargetIds.length === 0) {
          executePlayCardNow(selectedCardUid, {
            enemyTargetId,
            shieldTargetId: resolvedShieldId,
          });
        } else {
          audioDirector.playTargetLock();
          setTargetDraft((prev) => ({
            ...prev,
            enemyTargetId,
            targetBoss: false,
          }));
        }
        return;
      }

      executePlayCardNow(selectedCardUid, { enemyTargetId });
    },
    [selectedCardUid, isAnimating, state.hand, validations, targetDraft, executePlayCardNow],
  );

  const handleTargetBoss = useCallback(() => {
    if (!selectedCardUid || isAnimating) return;
    const inst = state.hand.find((c) => c.uid === selectedCardUid);
    const def = inst ? CARD_CATALOG[inst.cardId] : null;
    const val = validations[selectedCardUid];
    if (!def || !val) return;

    const isDual = def.targetMode === 'enemy_or_boss_and_shield';
    if (isDual) {
      const resolvedShieldId =
        targetDraft.shieldTargetId ??
        (val.validShieldTargetIds.length <= 1 ? val.validShieldTargetIds[0] : undefined);
      if (resolvedShieldId !== undefined || val.validShieldTargetIds.length === 0) {
        executePlayCardNow(selectedCardUid, {
          targetBoss: true,
          shieldTargetId: resolvedShieldId,
        });
      } else {
        audioDirector.playTargetLock();
        setTargetDraft((prev) => ({
          ...prev,
          targetBoss: true,
          enemyTargetId: undefined,
        }));
      }
      return;
    }

    executePlayCardNow(selectedCardUid, { targetBoss: true });
  }, [selectedCardUid, isAnimating, state.hand, validations, targetDraft, executePlayCardNow]);

  const handleTargetShield = useCallback(
    (shieldTargetId: string) => {
      if (!selectedCardUid || isAnimating) return;
      const inst = state.hand.find((c) => c.uid === selectedCardUid);
      const def = inst ? CARD_CATALOG[inst.cardId] : null;
      const val = validations[selectedCardUid];
      if (!def || !val) return;

      // Swiss FX Swap Line: clicking a 3D desk shield locks it and opens stat conversion choices (NEVER skips!)
      if (def.id === 'intl_swiss_swap_line') {
        audioDirector.playTargetLock();
        setTargetDraft({ shieldTargetId });
        return;
      }

      if (def.targetMode === 'player_shield') {
        executePlayCardNow(selectedCardUid, { shieldTargetId });
        return;
      }

      // Two-step dual-target mode: either complete with locked/unique enemy target, or lock shield first
      const totalEnemyOpts = val.validEnemyTargetIds.length + (val.canTargetBoss ? 1 : 0);
      if (targetDraft.enemyTargetId || targetDraft.targetBoss) {
        executePlayCardNow(selectedCardUid, {
          shieldTargetId,
          ...(targetDraft.targetBoss
            ? { targetBoss: true }
            : { enemyTargetId: targetDraft.enemyTargetId }),
        });
      } else if (totalEnemyOpts <= 1) {
        executePlayCardNow(selectedCardUid, {
          shieldTargetId,
          ...(val.canTargetBoss
            ? { targetBoss: true }
            : { enemyTargetId: val.validEnemyTargetIds[0] }),
        });
      } else {
        audioDirector.playTargetLock();
        setTargetDraft((prev) => ({ ...prev, shieldTargetId }));
      }
    },
    [selectedCardUid, isAnimating, state.hand, validations, targetDraft, executePlayCardNow],
  );

  const handleTargetProject = useCallback(
    (projectInstanceId: string) => {
      if (!selectedCardUid || isAnimating) return;
      const inst = state.hand.find((c) => c.uid === selectedCardUid);
      const def = inst ? CARD_CATALOG[inst.cardId] : null;
      if (!def) return;
      if (def.id === 'gl_forward_guidance') {
        executePlayCardNow(selectedCardUid, {
          forwardChoice: 'advance_project',
          projectInstanceId,
        });
      } else {
        executePlayCardNow(selectedCardUid, { projectInstanceId });
      }
    },
    [selectedCardUid, isAnimating, state.hand, executePlayCardNow],
  );

  const handleTargetEnemyOngoing = useCallback(
    (enemyOngoingInstanceId: string) => {
      if (!selectedCardUid || isAnimating) return;
      executePlayCardNow(selectedCardUid, { enemyOngoingInstanceId });
    },
    [selectedCardUid, isAnimating, executePlayCardNow],
  );

  const handleClearDraftStep = useCallback((which: 'enemy' | 'shield') => {
    audioDirector.playFlipClick();
    setTargetDraft((prev) =>
      which === 'enemy'
        ? { ...prev, enemyTargetId: undefined, targetBoss: undefined }
        : { ...prev, shieldTargetId: undefined },
    );
  }, []);

  const handleSelectForwardChoice = useCallback(
    (choice: 'unit_quota' | 'advance_project', projectInstanceId?: string) => {
      if (!selectedCardUid || isAnimating) return;
      executePlayCardNow(selectedCardUid, {
        forwardChoice: choice,
        projectInstanceId,
      });
    },
    [selectedCardUid, isAnimating, executePlayCardNow],
  );

  const handleSelectSwapTarget = useCallback(
    (shieldInstanceId: string, swapToStat: StatKey) => {
      if (!selectedCardUid || isAnimating) return;
      executePlayCardNow(selectedCardUid, {
        shieldTargetId: shieldInstanceId,
        swapToStat,
      });
    },
    [selectedCardUid, isAnimating, executePlayCardNow],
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
      setStageInitNonce((n) => n + 1);
      if (isRandomMode(mode)) rerollRandomBgmTrack();
      dispatch({
        type: 'INIT_STAGE',
        stage,
        country: countryId,
        mode,
        seed: mode === 'random' ? nextFreshRandomSeed() : undefined,
      });
      clearInteraction();
      startFilm(countryId, stage, mode);
    });
  };

  const startRandom = () => {
    launchBattle(1, 'argentina', 'random');
  };

  const handleResetStage = useCallback(() => {
    audioDirector.unlock();
    setStageInitNonce((n) => n + 1);
    if (isRandomMode(state.mode)) rerollRandomBgmTrack();
    dispatch({
      type: 'INIT_STAGE',
      stage: state.stage,
      mode: state.mode,
      country: state.country,
      seed: isRandomMode(state.mode) ? nextFreshRandomSeed() : undefined,
      randomCampaign:
        isRandomMode(state.mode) && state.stage > 1 ? state.randomCampaign : undefined,
    });
    clearInteraction();
  }, [state.stage, state.mode, state.country, state.randomCampaign, clearInteraction, rerollRandomBgmTrack]);

  const handleEndTurn = useCallback(() => {
    if (isAnimating || shredder.shredding || briefingOpen) return;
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
    setSettleKey(briefingKey);
    dispatch({ type: 'END_TURN' });
  }, [isAnimating, shredder.shredding, briefingOpen, briefingKey, clearRetainedInspect]);

  const handleConfirmTransition = useCallback(
    (choice: TransitionChoice) => {
      audioDirector.unlock();
      setFilm(null);
      setStageInitNonce((n) => n + 1);
      if (isRandomMode(state.mode)) rerollRandomBgmTrack();
      dispatch({ type: 'TRANSITION_TO_NEXT_STAGE', choice });
      clearInteraction();
    },
    [clearInteraction, rerollRandomBgmTrack, state.mode],
  );

  const handleTryRouteB = useCallback(() => {
    audioDirector.unlock();
    navigateToView('battle', () => {
      setStageInitNonce((n) => n + 1);
      dispatch({ type: 'JUMP_DEMO_POINT', country: 'argentina', stage: 2, subturn: 4, route: 'B' });
      clearInteraction();
    });
  }, [clearInteraction, navigateToView]);

  const handleMacroFocusChange = useCallback((focus: MacroDualFocus) => {
    setMacroFocus(focus);
  }, []);

  /** Esc and the right mouse button take back the last thing that was opened. False when there is nothing left to close. */
  const handleStepBack = useCallback((): boolean => {
    if (shredder.shredding) return true;
    if (zoomOpen) setZoomOpen(false);
    else if (discarding) shredder.cancelDiscard();
    else if (undoSelecting) handleCancelUndo();
    else if (selectedCardUid) {
      const canRollBackDraft =
        (targetingContext.modalMode === 'dual_enemy_and_shield' &&
          Boolean(targetDraft.enemyTargetId || targetDraft.targetBoss || targetDraft.shieldTargetId)) ||
        (targetingContext.modalMode === 'swap_line' &&
          Boolean(targetDraft.shieldTargetId) &&
          targetingContext.validShieldTargetIds.length > 1);
      if (canRollBackDraft) {
        audioDirector.playFlipClick();
        setTargetDraft({});
      } else {
        setSelectedCardUid(null);
        setTargetDraft({});
      }
    } else if (effectiveClipboardOpen) handleCloseClipboard();
    else if (pendingReplace) setPendingReplace(null);
    else if (cameraMode !== 'overview' && !isAnimating) handleCameraModeChange('overview');
    else return false;
    return true;
  }, [
    zoomOpen,
    discarding,
    undoSelecting,
    handleCancelUndo,
    selectedCardUid,
    targetingContext.modalMode,
    targetingContext.validShieldTargetIds.length,
    targetDraft,
    effectiveClipboardOpen,
    handleCloseClipboard,
    pendingReplace,
    cameraMode,
    isAnimating,
    shredder,
    handleCameraModeChange,
  ]);

  // Keyboard shortcuts (1–9/0 cards, D discard, Z undo, C charts, B telegram, R reset, Esc back or menu, Space skips; E and the arrows live in the scene)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      if (briefingOpen || settingsOpen || menuOpen || (view === 'battle' && !sceneReady)) return;
      if (zoomOpen && e.key !== 'Escape') return;

      if (e.key === 'Escape') {
        if (e.defaultPrevented || e.repeat || view !== 'battle') return;
        const covered = showTransitionModal || (presentedState.outcome !== 'ongoing' && !isAnimating);
        if (!handleStepBack() && !covered) openMenu();
        return;
      }

      if (view !== 'battle') return;

      if (e.code === 'Space' && (isAnimating || shredder.shredding)) {
        e.preventDefault();
        sequencer.skipAll();
        shredder.skipShredSequence();
        return;
      }

      if (!e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'd' && !shredder.shredding && (canDiscard || discarding)) {
        e.preventDefault();
        shredder.toggleDiscard(false);
        return;
      }

      if (discarding && e.key === 'Enter' && shredder.markedUids.length > 0 && !e.repeat) {
        e.preventDefault();
        shredder.confirmMarkedShred();
        return;
      }
      if (discarding && !/^[0-9]$/.test(e.key)) return;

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

      if (!e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && calm && !pendingReplace && !showTransitionModal) {
        if ((e.key === 'c' || e.key === 'C') && !undoSelecting && !selectedCardUid) {
          audioDirector.playPaperSlide(!pinnedByUserRef.current);
          handleToggleClipboard();
          return;
        }
        if (e.key === 'b' || e.key === 'B') {
          openBriefing();
          return;
        }
      }

      if (
        !isAnimating &&
        !shredder.shredding &&
        !undoSelecting &&
        !pendingReplace &&
        !showTransitionModal &&
        (!e.shiftKey || discarding) &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        if (e.repeat) return;
        const idx = '1234567890'.indexOf(e.key);
        if (idx >= 0 && state.hand[idx]) {
          handleClickHandCard(state.hand[idx].uid, { shiftKey: e.shiftKey });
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
    menuOpen,
    calm,
    sceneReady,
    pendingReplace,
    showTransitionModal,
    presentedState.outcome,
    state.phase,
    state.outcome,
    undoableCards.length,
    handleClickUndoCard,
    handleStepBack,
    handleToggleClipboard,
    openBriefing,
    openMenu,
    undoSelecting,
    selectedCardUid,
    state.hand,
    sequencer,
    handleResetStage,
    discarding,
    canDiscard,
    shredder,
    handleClickHandCard,
    zoomOpen,
  ]);

  const carryOverPreview = useMemo(() => {
    if (
      !hasNextStage(
        presentedState.country,
        presentedState.stage,
        presentedState.mode,
        presentedState.randomCampaign,
      ) ||
      presentedState.outcome === 'ongoing' ||
      presentedState.outcome === 'defeat'
    ) {
      return null;
    }
    return computeCarryOverPreview(state);
  }, [
    presentedState.country,
    presentedState.mode,
    presentedState.randomCampaign,
    presentedState.stage,
    presentedState.outcome,
    state,
  ]);

  const pendingReplaceCardDef = useMemo(() => {
    if (!pendingReplace) return null;
    const inst = state.hand.find((c) => c.uid === pendingReplace.cardUid);
    return inst ? CARD_CATALOG[inst.cardId] : null;
  }, [pendingReplace, state.hand]);

  const stageHistoricalRef = getStageConfig(
    presentedState.stage,
    presentedState.country,
    presentedState.mode,
    presentedState.randomCampaign,
  ).historicalInflationRef;
  const toggleLang = useCallback(
    () => setLang((l) => (l === 'bilingual' ? 'en' : 'bilingual')),
    [],
  );
  const cycleAudio = useCallback(() => {
    audioDirector.cycleMode();
  }, []);

  const handleReturnHome = useCallback(() => {
    navigateToView('home', () => {
      setFilm(null);
      clearInteraction();
    });
  }, [navigateToView, clearInteraction]);

  const isEn = lang === 'en';
  const refundLamp = sequencer.choreography.refundLamp;
  const notice = refundLamp
    ? isEn ? `Policy action +1 (${refundLamp} / 3)` : `政策行动 +1（${refundLamp} / 3）`
    : undoCascadeNotice
      ? isEn
        ? `Took back ${undoCascadeNotice.undoneTitleEn || 'the policy'} and ${undoCascadeNotice.cascadedNamesEn.join(', ') || `${undoCascadeNotice.cascadedCount} later cards`}`
        : `已撤回「${undoCascadeNotice.undoneTitleZh || '政策'}」，连带退回${undoCascadeNotice.cascadedNamesZh.map((n) => `「${n}」`).join('') || ` ${undoCascadeNotice.cascadedCount} 张牌`}`
      : null;
  const activeTransitionSpec = VIEW_TRANSITION_SPECS[viewTransition.kind];
  const viewTransitionClass =
    reducedMotion || viewTransition.phase === 'idle'
      ? ''
      : viewTransition.phase === 'leaving'
        ? `${activeTransitionSpec.leaveClass} ekon-tx-lock`
        : `${activeTransitionSpec.enterClass} ekon-tx-lock`;
  const onSite = view === 'start' || view === 'home' || view === 'country_select';

  return (
    <div
      className="fixed inset-0 w-screen h-screen overflow-hidden bg-[#060304]"
      data-page-transition={viewTransition.phase}
      data-transition-kind={viewTransition.kind}
      data-transition-from={viewTransition.from}
      data-transition-to={viewTransition.to}
      data-background-paused={isBackgroundPaused ? 'true' : 'false'}
    >
      {/* The room of the cover and the main menu stays while its pages come and go */}
      {onSite && (
        <>
          <SiteBackdrop
            lit={view !== 'start' || viewTransition.phase === 'leaving'}
            striking={viewTransition.kind === 'start_to_home' && viewTransition.phase !== 'idle'}
            className={view === 'home' && viewTransition.kind !== 'start_to_home' ? viewTransitionClass : ''}
          />
          <Grain fine={view === 'country_select'} />
        </>
      )}

      {view === 'start' && (
        <div key="view-start" className={`site-page fixed inset-0 ${viewTransitionClass}`}>
          <EntryScreen onEnter={() => {
            audioDirector.unlock();
            audioDirector.playHouseLights();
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
            onEntered={() => setTrainingEntered(true)}
            onExit={() => navigateToView('home')} onFinish={() => navigateToView('country_select')} />
          </React.Suspense>
          </SceneBoundary>
        </div>
      )}

      {view === 'home' && (
        <div key="view-home" className={`site-page fixed inset-0 ${viewTransitionClass}`}>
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

      {(view === 'country_select' || (view === 'home' && deskLaid)) && (
        <div
          key="view-country"
          className={`site-page fixed inset-0 ${view === 'country_select' ? viewTransitionClass : ''}`}
          {...(view === 'home' ? { inert: '', 'aria-hidden': true, 'data-under': true } : {})}
        >
          <CountrySelectView
            lang={lang}
            audioMode={audioMode}
            onToggleLang={toggleLang}
            onCycleAudio={cycleAudio}
            onOpenSettings={handleOpenSettings}
            onBack={() => navigateToView('home')}
            initialCountry={state.country}
            onLaunchScenario={launchBattle}
            paused={settingsOpen || view !== 'country_select'}
            arriving={viewTransition.phase !== 'idle'}
          />
        </div>
      )}

      {/* In-Battle Live 3D Desk + Non-Reflow HUD + Compact AP Policy Board + Briefing */}
      {view === 'battle' && (
        <div
          key="view-battle"
          data-testid="battle-view"
          className={`fixed inset-0 ${viewTransitionClass}`}
          onContextMenu={(e) => {
            e.preventDefault();
            if (sceneReady && !briefingOpen && !menuOpen && !settingsOpen) handleStepBack();
          }}
        >
          <SceneBoundary lang={lang}>
          <div ref={node => { if (node) node.inert = briefingOpen || menuOpen || !sceneReady; }} className="absolute inset-0">
          <React.Suspense fallback={null}>
          <BankerDeskScene
            onReady={handleSceneReady}
            state={presentedState}
            lang={lang}
            attractMode={false}
            silentInit={!sceneReady}
            initNonce={stageInitNonce}
            dealHold={film !== null || sheetOpen}
            arrival={film ? (film.act === 'table' ? 'lit' : 'dark') : null}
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
            paused={isBackgroundPaused || act === 'playing' || act === 'telegram' || (readingTelegram && leant === 'covered')}
            watch={tableWatch}
            onDrawn={setDrawnWatch}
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
            onSweepMarkCard={shredder.sweepMarkCard}
            onUnmarkDiscardCard={shredder.unmarkCard}
            onClickLockedCard={triggerLockedCardFeedback}
            onPrepareCardOrigin={sequencer.recordHandOrigin}
            onTargetEnemy={handleTargetEnemy}
            onTargetBoss={handleTargetBoss}
            onTargetShield={handleTargetShield}
            activeEnemyTargetIds={targetingContext.active ? targetingContext.sceneEnemyTargetIds : undefined}
            activeShieldTargetIds={targetingContext.active ? targetingContext.sceneShieldTargetIds : undefined}
            activeCanTargetBoss={targetingContext.active ? targetingContext.sceneCanTargetBoss : undefined}
            activeProjectTargetIds={targetingContext.active ? targetingContext.sceneProjectTargetIds : undefined}
            activeEnemyOngoingTargetIds={targetingContext.active ? targetingContext.sceneEnemyOngoingTargetIds : undefined}
            lockedTargetId={targetingContext.lockedTargetId}
            lockedTargetPos={targetingContext.lockedTargetPos}
            targetingAllyPhase={targetingContext.targetingAllyPhase}
            onTargetProject={handleTargetProject}
            onTargetEnemyOngoing={handleTargetEnemyOngoing}
            allyBuffFx={allyBuffFx}
            onInspectBoardCard={handleInspectBoardCard}
            onStampImpact={sequencer.handleStampImpact}
            lethal={lethal}
            settling={settling}
            onEndTurn={handleEndTurn}
            telegram={telegramText}
            leaning={readingTelegram}
            onPickTelegram={openBriefing}
            boardCard={liveBoardCardId ? { cardId: liveBoardCardId, instanceId: liveBoardInstanceId } : null}
            canDiscard={canDiscard}
            onToggleDiscard={canDiscard || discarding ? toggleDiscard : undefined}
            discarding={discarding}
            discardMarkedOrderMap={shredder.markedOrderMap}
            discardMarkedCount={shredder.markedUids.length}
            shredSequence={shredder.activeSequence}
            onFlat={setFlat}
          />

          </React.Suspense>

          <BattleHudOverlay
            state={presentedState}
            lang={lang}
            cameraMode={cameraMode}
            isAnimating={sceneAnimating}
            hoveredCardUid={briefingOpen || suppressInspectAndAp || discarding ? null : effectiveHoveredUid}
            inspectedBoardCardId={discarding ? null : effectiveBoardCardId}
            inspectedBoardInstanceId={effectiveBoardInstanceId}
            apClipboardOpen={effectiveClipboardOpen}
            paused={isBackgroundPaused || menuOpen}
            reducedMotion={reducedMotion}
            onInspectorPointerEnter={handlePaperPointerEnter}
            onInspectorPointerLeave={handlePaperPointerLeave}
            selectedCardUid={briefingOpen || undoSelecting ? null : selectedCardUid}
            suppressTargetingBanner={targetingContext.active && targetingContext.modalMode !== null}
            validations={validations}
            lethal={lethal}
            enemySpotlight={sequencer.choreography.enemySpotlight}
            lockedRejectFeedback={lockedRejectFeedback}
            discarding={discarding}
            discardMarkedCount={shredder.markedUids.length}
            onToggleDiscard={canDiscard || discarding ? () => shredder.toggleDiscard(false) : undefined}
            onConfirmDiscard={shredder.confirmMarkedShred}
            onCancelDiscard={shredder.cancelDiscard}
            notice={
              discarding
                ? shredder.markedUids.length > 0
                  ? isEn
                    ? `${shredder.markedUids.length} card(s) marked [✕] · Click a marked card again, click the shredder, or press Enter to shred (Shift/click for multi-select)`
                    : `已标记 ${shredder.markedUids.length} 张待粉碎手牌 · 再点一次打叉手牌 / 点击碎纸机 / 按 Enter 统一特写粉碎（按住 Shift 或连点可多选）`
                  : isEn
                    ? 'Hover cards to aim [✕], click to mark (multi-click, drag-sweep, or Shift+click), click again to shred · Esc to cancel'
                    : '移至手牌出现打叉 [✕]，点击标记（可连点、点住横扫或按住 Shift 多选），再点一次统一特写粉碎 · Esc 取消'
                : notice
            }
            undoSelecting={undoSelecting}
            undoableCount={undoableCards.length}
            undoableCards={undoableCards}
            flat={flat}
            away={film !== null}
            onClickUndoCard={handleClickUndoCard}
            onSelectUndoPolicy={handleSelectUndoPolicy}
            onCancelUndo={handleCancelUndo}
            onOpenMenu={openMenu}
            onOpenBriefing={openBriefing}
            onToggleCharts={handleToggleClipboard}
            onSelectCameraMode={handleCameraModeChange}
            onSkipAnimation={() => {
              sequencer.skipAll();
              shredder.skipShredSequence();
            }}
            onDismissSpotlight={sequencer.dismissSpotlight}
            onEndTurn={handleEndTurn}
            onCancelSelection={() => {
              setSelectedCardUid(null);
              setTargetDraft({});
            }}
            onTargetEnemy={handleTargetEnemy}
            onTargetBoss={handleTargetBoss}
            onTargetShield={handleTargetShield}
          />

          <AllyTargetModal
            open={targetingContext.active && targetingContext.modalMode !== null}
            mode={targetingContext.modalMode}
            cardDef={targetingContext.cardDef}
            state={state}
            lang={lang}
            draft={targetDraft}
            validEnemyTargetIds={targetingContext.validEnemyTargetIds}
            canTargetBoss={targetingContext.canTargetBoss}
            validShieldTargetIds={targetingContext.validShieldTargetIds}
            validProjectTargetIds={targetingContext.validProjectTargetIds}
            validEnemyOngoingTargetIds={targetingContext.validEnemyOngoingTargetIds}
            canChooseForwardUnitQuota={targetingContext.canChooseForwardUnitQuota}
            onSelectEnemy={handleTargetEnemy}
            onSelectBoss={handleTargetBoss}
            onSelectShield={handleTargetShield}
            onSelectSwapConfirm={handleSelectSwapTarget}
            onSelectForwardChoice={handleSelectForwardChoice}
            onSelectProject={handleTargetProject}
            onSelectEnemyOngoing={handleTargetEnemyOngoing}
            onClearDraftStep={handleClearDraftStep}
            onStepBack={() => {
              handleStepBack();
            }}
            onCancel={() => {
              setSelectedCardUid(null);
              setTargetDraft({});
            }}
          />

          {captionDue && (
            <TypedCaption
              key={telegramText.key}
              lines={captionLines}
              hold={2.2}
              instant={reducedMotion}
              className="hud-turn-caption"
              testId="turn-caption"
              onDone={() => setCaptioned(telegramText.key)}
            />
          )}

          <APClipboard
            state={presentedState}
            lang={lang}
            activeTab={clipboardTab}
            macroFocus={macroFocus}
            collapsed={!effectiveClipboardOpen}
            hidden={!sceneReady || briefingOpen || isAnimating || suppressInspectAndAp || discarding || Boolean(pendingReplace)}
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
            onBoardPointerEnter={handlePaperPointerEnter}
            onBoardPointerLeave={handlePaperPointerLeave}
            historicalRef={stageHistoricalRef}
          />

          </div>
          <TelegramReader
            open={flat ? sheetOpen : readingTelegram && leant !== 'no'}
            text={telegramText}
            lang={lang}
            flat={flat}
            onPutDown={flat ? dismissBriefing : putTelegramDown}
          />

          </SceneBoundary>

          {film && (
            <OpeningFilm
              key={film.id}
              script={getFilmScript(film.country, film.stage, film.mode)}
              lang={lang}
              drawn={tableDrawn}
              paused={isBackgroundPaused || settingsOpen}
              reducedMotion={reducedMotion}
              visualStyle={graphicsSettings.visualStyle}
              flat={flat}
              telegram={telegramText}
              onAct={handleFilmAct}
              onGone={handleFilmGone}
            />
          )}

          <PauseMenu
            open={menuOpen}
            lang={lang}
            place={`${telegramText.place}　${telegramText.year}`}
            audioTier={audioMode}
            speed={sequencer.speed}
            inert={settingsOpen}
            onClose={closeMenu}
            onOpenBriefing={calm ? () => { closeMenu(); openBriefing(); } : undefined}
            onOpenCharts={calm ? () => { closeMenu(); if (!effectiveClipboardOpen) handleToggleClipboard(); } : undefined}
            onReset={() => { closeMenu(); handleResetStage(); }}
            onCycleAudio={cycleAudio}
            onToggleLang={toggleLang}
            onToggleSpeed={() => sequencer.setSpeed(sequencer.speed === 1 ? 2 : 1)}
            onOpenSettings={handleOpenSettings}
            onReturnHome={handleReturnHome}
          />

          {/* All the charts at once */}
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

          {/* Stage N -> Stage N+1 Transition Modal */}
          <PhaseTransitionModal
            open={showTransitionModal}
            country={state.country}
            currentStage={state.stage}
            mode={state.mode}
            randomCampaign={state.randomCampaign}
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
            onReturnHome={handleReturnHome}
            onReturnCountrySelect={() => {
              navigateToView('country_select', () => {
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
        onChangeVisualStyle={handleChangeVisualStyle}
        onChangeAudioMode={handleChangeAudioMode}
        onChangeLang={setLang}
        onChangeReducedMotion={setReducedMotion}
      />

      {/* What the pages are cut on (components/site.css) */}
      <div
        aria-hidden="true"
        data-testid="page-transition-veil"
        className="ekon-veil fixed inset-0 z-[70]"
        data-veil={reducedMotion ? 'none' : activeTransitionSpec.veilMode}
        data-active={(!reducedMotion && viewTransition.phase === 'leaving') || undefined}
      />
    </div>
  );
};

export default App;
