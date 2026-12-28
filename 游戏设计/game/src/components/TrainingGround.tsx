import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { audioDirector, type AudioMode } from '../audio/AudioDirector';
import {
  pickRandomCountryTrack,
  resolveBattleTension,
  type BgmCountryTrack,
} from '../audio/BgmEngine';
import {
  createEmptyTurnTracker,
  createTutorialMatchState,
  getSuggestedTutorialCards,
  getTutorialTurnObjectives,
  TUTORIAL_MAX_CONTROL_P,
  TUTORIAL_TARGET_P,
  TUTORIAL_TOTAL_TURNS,
  type TutorialTurn,
  type TutorialTurnTracker,
} from '../data/training';
import { TUTORIAL_CAMPAIGN_GUIDE } from '../data/trainingGuide';
import { CARD_CATALOG, isMinionPlayCard } from '../engine/cards';
import { gameReducer, HAND_LIMIT, validatePlayCard, type GameReducerAction } from '../engine/reducer';
import type {
  CardId,
  GameState,
  LanguageMode,
  PlayTargetSelection,
  PlayValidation,
  StatKey,
} from '../engine/types';
import { BankerDeskScene, type ManualCameraView } from '../scene/BankerDeskScene';
import { getHandSlotPose } from '../scene/spatialAnchors';
import type { GraphicsSettings } from '../settings/graphicsSettings';
import { useActionSequencer } from '../sequencer/useActionSequencer';
import { useShredderController } from '../scene/useShredderController';
import { BattleHudOverlay, type LockedRejectFeedback, type UndoablePolicyItem } from './BattleHudOverlay';
import {
  AllyTargetModal,
  type AllyTargetModalMode,
  type TargetDraftState,
} from './AllyTargetModal';
import { fetchHeldPictures, Held, Hung, Print, PushButton } from './Held';
import { ManualPage, Gauges } from './ManualPage';
import { PauseMenu } from './PauseMenu';
import { settlingLoses } from './settlingLoses';
import { TutorialOverlay } from './TutorialOverlay';
import './battleHud.css';
import './training.css';

interface TrainingProps {
  lang: LanguageMode;
  audioTier: AudioMode;
  graphicsSettings: GraphicsSettings;
  paused: boolean;
  reducedMotion: boolean;
  settingsOpen: boolean;
  onToggleLang: () => void;
  onCycleAudio: () => void;
  onEntered?: () => void;
  onExit: () => void;
  onFinish: () => void;
  onSettings: () => void;
}

type TutorialAction = GameReducerAction | { type: 'RESET_TUTORIAL' };

function tutorialStateReducer(state: GameState, action: TutorialAction): GameState {
  if (action.type === 'RESET_TUTORIAL') {
    return createTutorialMatchState();
  }
  return gameReducer(state, action);
}

/** When the stamp comes down on the report: it starts on its way 130 ms before */
const STAMP_MS = 480;
const noop = () => {};

export function TrainingGround({
  lang: mode,
  onExit,
  onFinish,
  onSettings,
  audioTier,
  graphicsSettings,
  paused,
  reducedMotion,
  settingsOpen,
  onToggleLang,
  onCycleAudio,
  onEntered,
}: TrainingProps) {
  const lang = mode === 'en' ? 'en' : 'zh';
  const isEn = lang === 'en';

  const [state, dispatch] = useReducer(tutorialStateReducer, undefined, createTutorialMatchState);
  const [trainingBgmTrack, setTrainingBgmTrack] = useState<BgmCountryTrack>(() =>
    pickRandomCountryTrack(),
  );
  const [resetNonce, setResetNonce] = useState(0);
  const [ready, setReady] = useState(false);
  const [entered, setEntered] = useState(false);
  const [settling, setSettling] = useState(false);
  const [camera, setCamera] = useState<ManualCameraView>('overview');
  const [hover, setHover] = useState<string | null>(null);
  const [selectedCardUid, setSelectedCardUid] = useState<string | null>(null);
  const [targetDraft, setTargetDraft] = useState<TargetDraftState>({});
  const [inspected, setInspected] = useState<CardId | null>(null);
  const [inspectedInstanceId, setInspectedInstanceId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [flat, setFlat] = useState(false);
  const shredResetRef = useRef<(() => void) | null>(null);
  const [undoSelecting, setUndoSelecting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [lockedRejectFeedback, setLockedRejectFeedback] = useState<LockedRejectFeedback | null>(null);
  const [pendingReplace, setPendingReplace] = useState<{
    cardUid: string;
    targets?: PlayTargetSelection;
  } | null>(null);

  // Per-turn guided tour state (runs automatically at the start of Turns 1..4 unless skipped)
  const [guideTurnShown, setGuideTurnShown] = useState<number>(0);
  const [guideStep, setGuideStep] = useState<number>(0);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [guideSkippedAll, setGuideSkippedAll] = useState<boolean>(false);
  const [tracker, setTracker] = useState<TutorialTurnTracker>(() => createEmptyTurnTracker());

  const noticeTimerRef = useRef<number | null>(null);
  const lastTrackedSubturnRef = useRef<number>(1);
  const outcomeReportedRef = useRef<boolean>(false);

  const showTransientNotice = useCallback((msg: string, ms = 2800) => {
    setNotice(msg);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      noticeTimerRef.current = null;
      setNotice(null);
    }, ms);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const sequence = useActionSequencer({
    truthState: state,
    paused: paused || settingsOpen || menuOpen,
    reducedMotion,
    lang: mode,
  });

  const presented = sequence.presentedState;
  const isAnimating = sequence.isAnimating;
  const currentTurn = Math.min(TUTORIAL_TOTAL_TURNS, Math.max(1, presented.subturn)) as TutorialTurn;
  const outcomeReady = presented.outcome !== 'ongoing' && !isAnimating;
  const won = presented.outcome === 'clean_victory' || presented.outcome === 'pyrrhic_victory';
  const cleanWin = presented.outcome === 'clean_victory';

  // Release settling lever once turn-end choreography settles
  useEffect(() => {
    if (settling && !isAnimating && presented === state) {
      setSettling(false);
    }
  }, [settling, isAnimating, presented, state]);

  // Reset turn-local tracker whenever a new turn begins
  useEffect(() => {
    if (state.subturn !== lastTrackedSubturnRef.current) {
      lastTrackedSubturnRef.current = state.subturn;
      setTracker((prev) => createEmptyTurnTracker(prev));
    }
  }, [state.subturn]);

  // Automatically open each turn's guided steps when the desk is calm and ready
  useEffect(() => {
    if (!entered || isAnimating || presented.outcome !== 'ongoing') return;
    if (guideSkippedAll) return;
    if (guideTurnShown < currentTurn) {
      setGuideTurnShown(currentTurn);
      setGuideStep(0);
      setGuideOpen(true);
      setHover(null);
      setSelectedCardUid(null);
      setUndoSelecting(false);
      shredResetRef.current?.();
      setCamera('overview');
    }
  }, [entered, isAnimating, presented.outcome, guideSkippedAll, guideTurnShown, currentTurn]);

  // Outcome report fanfare & stamp slam
  useEffect(() => {
    if (!outcomeReady) {
      outcomeReportedRef.current = false;
      return;
    }
    if (outcomeReportedRef.current) return;
    outcomeReportedRef.current = true;
    audioDirector.playTrainingCue(won ? 'win' : 'fail');
    const stamp = window.setTimeout(() => audioDirector.playStampSlam(), reducedMotion ? 0 : STAMP_MS);
    return () => window.clearTimeout(stamp);
  }, [outcomeReady, won, reducedMotion]);

  useEffect(() => {
    void fetchHeldPictures();
  }, []);

  useEffect(() => {
    audioDirector.setCountryTrack(trainingBgmTrack);
  }, [trainingBgmTrack]);

  const tensionSettling = settling || isAnimating;
  const battlePhase = outcomeReady ? 'over' : tensionSettling ? 'settle' : 'think';
  useEffect(() => {
    audioDirector.setBattlePhase(battlePhase);
    const nextTension = resolveBattleTension(
      audioDirector.getBattleTension(),
      presented.boss.power,
      presented.stats,
      { settling: tensionSettling, outcome: presented.outcome },
    );
    audioDirector.setBattleTension(nextTension);
  }, [battlePhase, tensionSettling, presented.outcome, presented.boss.power, presented.stats]);

  // Precompute live play validations for every card in hand
  const validations = useMemo<Record<string, PlayValidation>>(() => {
    const map: Record<string, PlayValidation> = {};
    for (const inst of state.hand) {
      map[inst.uid] = validatePlayCard(state, inst.uid);
    }
    return map;
  }, [state]);

  const undoableCards = useMemo<UndoablePolicyItem[]>(() => {
    if (state.phase !== 'PLAYER_ACTION' || state.outcome !== 'ongoing') return [];
    const allowed = new Set(state.turnUndoablePlayIds ?? []);
    return (state.turnPlayedActions ?? [])
      .filter((a) => allowed.has(a.playId))
      .map((a) => {
        const def = CARD_CATALOG[a.cardId];
        return {
          playId: a.playId,
          cardId: a.cardId,
          isRegime: def?.category === 'ongoing_flat' || def?.category === 'ongoing_rate',
          isUnit: def ? isMinionPlayCard(def) : false,
        };
      });
  }, [state]);

  const turnGuideSteps = TUTORIAL_CAMPAIGN_GUIDE[currentTurn];
  const activeStep = entered && !outcomeReady && guideOpen ? turnGuideSteps[guideStep] : undefined;
  const focus = activeStep?.focusTarget ?? null;
  const guiding = Boolean(activeStep);

  const blocked =
    !entered ||
    guiding ||
    outcomeReady ||
    settling ||
    isAnimating ||
    settingsOpen ||
    menuOpen ||
    Boolean(pendingReplace);

  const canDiscard =
    !blocked &&
    state.phase === 'PLAYER_ACTION' &&
    state.outcome === 'ongoing' &&
    state.hand.length > 0 &&
    !selectedCardUid &&
    !undoSelecting &&
    (flat || camera === 'overview');

  const commitSingleTutorialDiscard = useCallback((uid: string) => {
    dispatch({ type: 'DISCARD_CARD', cardUid: uid });
    setTracker((prev) => ({
      ...prev,
      shreddedThisTurn: prev.shreddedThisTurn + 1,
      shreddedTotal: prev.shreddedTotal + 1,
    }));
  }, []);

  const rejectTutorialCurse = useCallback(() => {
    audioDirector.playForbiddenBuzz();
    showTransientNotice(
      isEn
        ? 'Hold-penalty cards cannot be shredded — play them to purge.'
        : '滞留负面牌无法送入碎纸机粉碎，须消耗政策行动与费用打出清除。',
      3200,
    );
  }, [isEn, showTransientNotice]);

  const shredder = useShredderController({
    hand: state.hand,
    canDiscard,
    reducedMotion,
    sequencerSpeed: sequence.speed,
    onCommitSingleDiscard: commitSingleTutorialDiscard,
    onRejectCurseCard: rejectTutorialCurse,
    onClearHoverAndInspect: () => setHover(null),
  });
  const { discarding } = shredder;
  const sceneAnimating = isAnimating || shredder.shredding;

  shredResetRef.current = () => {
    shredder.skipShredSequence(true);
    shredder.setDiscarding(false);
  };

  const lethal = !blocked && !discarding && !shredder.shredding && presented.outcome === 'ongoing' && settlingLoses(state);

  const suggestedCardIds = useMemo(
    () => (guiding || outcomeReady ? [] : getSuggestedTutorialCards(currentTurn, state, tracker)),
    [guiding, outcomeReady, currentTurn, state, tracker],
  );

  const turnObjectives = useMemo(
    () => getTutorialTurnObjectives(currentTurn, presented, tracker),
    [currentTurn, presented, tracker],
  );

  const clearInteraction = useCallback(() => {
    setHover(null);
    setSelectedCardUid(null);
    setTargetDraft({});
    setUndoSelecting(false);
    shredResetRef.current?.();
    setPendingReplace(null);
    setInspected(null);
    setInspectedInstanceId(null);
    setCamera('overview');
  }, []);

  const resetTutorial = useCallback(
    (skipIntroGuides = false) => {
      clearInteraction();
      setNotice(null);
      setSettling(false);
      setResetNonce((n) => n + 1);
      setTrainingBgmTrack((prev) => pickRandomCountryTrack(prev));
      lastTrackedSubturnRef.current = 1;
      outcomeReportedRef.current = false;
      setTracker(createEmptyTurnTracker());
      setGuideSkippedAll(skipIntroGuides);
      setGuideTurnShown(skipIntroGuides ? TUTORIAL_TOTAL_TURNS : 0);
      setGuideStep(0);
      setGuideOpen(!skipIntroGuides);
      dispatch({ type: 'RESET_TUTORIAL' });
      audioDirector.playTrainingCue('draw');
    },
    [clearInteraction],
  );

  const triggerLockedFeedback = useCallback(
    (cardUid: string, val: PlayValidation) => {
      const inst = state.hand.find((c) => c.uid === cardUid);
      const def = inst ? CARD_CATALOG[inst.cardId] : undefined;
      audioDirector.playForbiddenBuzz();
      setLockedRejectFeedback((prev) => ({
        nonce: (prev?.nonce ?? 0) + 1,
        cardTitle: def ? (isEn ? def.name.en : def.name.zh) : '',
        reason: val.reasonText ? (isEn ? val.reasonText.en : val.reasonText.zh) : isEn ? 'Cannot play' : '当前无法打出',
      }));
    },
    [state.hand, isEn],
  );

  const executePlayCard = useCallback(
    (cardUid: string, targets?: PlayTargetSelection) => {
      if (blocked) return;
      const inst = state.hand.find((c) => c.uid === cardUid);
      if (!inst) return;
      const val = validatePlayCard(state, cardUid, targets);
      if (!val.playable) {
        if (val.needsBoardSlotReplace || val.needsRegimeReplace) {
          setPendingReplace({ cardUid, targets });
          setSelectedCardUid(null);
          return;
        }
        triggerLockedFeedback(cardUid, val);
        return;
      }

      const handIdx = state.hand.findIndex((c) => c.uid === cardUid);
      if (handIdx >= 0) {
        sequence.recordHandOrigin(getHandSlotPose(handIdx, state.hand.length + 1).position, {
          fallback: true,
        });
      }

      const def = CARD_CATALOG[inst.cardId];
      const costKeys = Object.keys(val.costPreview ?? def.cost) as StatKey[];
      const isOngoing = def.category === 'ongoing_flat' || def.category === 'ongoing_rate';
      setTracker((prev) => ({
        ...prev,
        playedCardsThisTurn: [...prev.playedCardsThisTurn, inst.cardId],
        playedOngoingTotal: prev.playedOngoingTotal + (isOngoing ? 1 : 0),
        costStatsUsedThisTurn: Array.from(new Set([...prev.costStatsUsedThisTurn, ...costKeys])),
      }));

      dispatch({ type: 'PLAY_CARD', cardUid, targets, deferCrisisShatter: true });
      setSelectedCardUid(null);
      setTargetDraft({});
      setUndoSelecting(false);
      setHover(null);
      setInspected(null);
      setInspectedInstanceId(null);
      setPendingReplace(null);
    },
    [blocked, state, sequence, triggerLockedFeedback],
  );

  const toggleDiscard = useCallback(() => {
    setSelectedCardUid(null);
    setUndoSelecting(false);
    shredder.toggleDiscard(true);
  }, [shredder]);

  const handleClickHandCard = useCallback(
    (cardUid: string, options?: { shiftKey?: boolean }) => {
      if (blocked || shredder.shredding) return;
      audioDirector.unlock();
      const inst = state.hand.find((c) => c.uid === cardUid);
      if (!inst) return;
      const def = CARD_CATALOG[inst.cardId];

      // Shredder mode: mark crimson 'X', support multi-select, and confirm close-up sequential shredding
      if (discarding) {
        if (!canDiscard) return;
        shredder.handleShredCardClick(cardUid, options);
        return;
      }

      const val = validations[cardUid];
      if (!val || (!val.playable && !val.needsRegimeReplace && !val.needsBoardSlotReplace)) {
        if (val) triggerLockedFeedback(cardUid, val);
        else audioDirector.playDangerPulse();
        return;
      }

      // Forward Guidance choice: advance active project vs +1 Unit Deployment
      if (def.id === 'gl_forward_guidance') {
        const activeProjects = state.playerOngoing.filter((o) =>
          Boolean(o.projectTarget && !o.projectCompleted && !o.projectStalled),
        );
        if (activeProjects.length === 0) {
          executePlayCard(cardUid, { forwardChoice: 'unit_quota' });
          return;
        }
        setSelectedCardUid((cur) => (cur === cardUid ? null : cardUid));
        setHover(null);
        return;
      }

      // FX Swap Line choice
      if (def.id === 'intl_swiss_swap_line' && val.validShieldTargetIds.length >= 1) {
        setSelectedCardUid((cur) => (cur === cardUid ? null : cardUid));
        setHover(null);
        return;
      }

      if (def.targetMode === 'none') {
        executePlayCard(cardUid);
        return;
      }

      if (def.targetMode === 'player_shield' && val.validShieldTargetIds.length <= 1) {
        executePlayCard(cardUid, { shieldTargetId: val.validShieldTargetIds[0] });
        return;
      }

      if (def.targetMode === 'enemy_minion' && val.validEnemyTargetIds.length <= 1) {
        executePlayCard(cardUid, { enemyTargetId: val.validEnemyTargetIds[0] });
        return;
      }

      if (def.targetMode === 'enemy_or_boss') {
        const totalOpts = val.validEnemyTargetIds.length + (val.canTargetBoss ? 1 : 0);
        if (totalOpts === 1) {
          executePlayCard(
            cardUid,
            val.canTargetBoss ? { targetBoss: true } : { enemyTargetId: val.validEnemyTargetIds[0] },
          );
          return;
        }
      }

      if (
        def.targetMode === 'enemy_minion_and_shield' &&
        val.validEnemyTargetIds.length <= 1 &&
        val.validShieldTargetIds.length <= 1
      ) {
        executePlayCard(cardUid, {
          enemyTargetId: val.validEnemyTargetIds[0],
          shieldTargetId: val.validShieldTargetIds[0],
        });
        return;
      }

      if (def.targetMode === 'enemy_or_boss_and_shield') {
        const totalEnemyOpts = val.validEnemyTargetIds.length + (val.canTargetBoss ? 1 : 0);
        if (totalEnemyOpts === 1 && val.validShieldTargetIds.length <= 1) {
          executePlayCard(cardUid, {
            ...(val.canTargetBoss
              ? { targetBoss: true }
              : { enemyTargetId: val.validEnemyTargetIds[0] }),
            shieldTargetId: val.validShieldTargetIds[0],
          });
          return;
        }
      }

      setUndoSelecting(false);
      setHover(null);
      setTargetDraft({});
      setSelectedCardUid((cur) => (cur === cardUid ? null : cardUid));
    },
    [
      blocked,
      state.hand,
      state.playerOngoing,
      discarding,
      canDiscard,
      validations,
      isEn,
      showTransientNotice,
      triggerLockedFeedback,
      executePlayCard,
    ],
  );

  const tutorialTargetModal = useMemo(() => {
    const empty = {
      open: false,
      mode: null as AllyTargetModalMode | null,
      cardDef: null as (typeof CARD_CATALOG)[keyof typeof CARD_CATALOG] | null,
      validEnemyTargetIds: [] as string[],
      canTargetBoss: false,
      validShieldTargetIds: [] as string[],
      validProjectTargetIds: [] as string[],
      validEnemyOngoingTargetIds: [] as string[],
      canChooseForwardUnitQuota: true,
    };
    if (!selectedCardUid || blocked || undoSelecting) return empty;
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
      (def.targetMode === 'enemy_or_boss_and_shield' ||
        def.targetMode === 'enemy_minion_and_shield') &&
      validShieldTargetIds.length >= 1
    ) {
      modalMode = 'dual_enemy_and_shield';
    } else if (def.targetMode === 'player_shield' && validShieldTargetIds.length >= 2) {
      modalMode = 'ally_shield_select';
    }

    return {
      open: modalMode !== null,
      mode: modalMode,
      cardDef: def,
      validEnemyTargetIds,
      canTargetBoss,
      validShieldTargetIds,
      validProjectTargetIds,
      validEnemyOngoingTargetIds,
      canChooseForwardUnitQuota,
    };
  }, [selectedCardUid, blocked, undoSelecting, state.hand, state.playerOngoing, state.enemyOngoing, validations]);

  const handleTargetEnemy = useCallback(
    (enemyTargetId: string) => {
      if (!selectedCardUid || blocked) return;
      const val = validations[selectedCardUid];
      const inst = state.hand.find((c) => c.uid === selectedCardUid);
      const def = inst ? CARD_CATALOG[inst.cardId] : undefined;
      if (
        def &&
        (def.targetMode === 'enemy_or_boss_and_shield' ||
          def.targetMode === 'enemy_minion_and_shield') &&
        (val?.validShieldTargetIds.length ?? 0) >= 2 &&
        !targetDraft.shieldTargetId
      ) {
        setTargetDraft((prev) => ({ ...prev, enemyTargetId, targetBoss: false }));
        return;
      }
      executePlayCard(selectedCardUid, {
        enemyTargetId,
        shieldTargetId: targetDraft.shieldTargetId ?? val?.validShieldTargetIds[0],
      });
    },
    [selectedCardUid, blocked, validations, state.hand, targetDraft.shieldTargetId, executePlayCard],
  );

  const handleTargetBoss = useCallback(() => {
    if (!selectedCardUid || blocked) return;
    const val = validations[selectedCardUid];
    const inst = state.hand.find((c) => c.uid === selectedCardUid);
    const def = inst ? CARD_CATALOG[inst.cardId] : undefined;
    if (
      def &&
      (def.targetMode === 'enemy_or_boss_and_shield' ||
        def.targetMode === 'enemy_minion_and_shield') &&
      (val?.validShieldTargetIds.length ?? 0) >= 2 &&
      !targetDraft.shieldTargetId
    ) {
      setTargetDraft((prev) => ({ ...prev, enemyTargetId: undefined, targetBoss: true }));
      return;
    }
    executePlayCard(selectedCardUid, {
      targetBoss: true,
      shieldTargetId: targetDraft.shieldTargetId ?? val?.validShieldTargetIds[0],
    });
  }, [selectedCardUid, blocked, validations, state.hand, targetDraft.shieldTargetId, executePlayCard]);

  const handleTargetShield = useCallback(
    (shieldTargetId: string) => {
      if (!selectedCardUid || blocked) return;
      const val = validations[selectedCardUid];
      const inst = state.hand.find((c) => c.uid === selectedCardUid);
      const def = inst ? CARD_CATALOG[inst.cardId] : undefined;
      if (def?.id === 'intl_swiss_swap_line') {
        setTargetDraft((prev) => ({ ...prev, shieldTargetId }));
        return;
      }
      if (def?.targetMode === 'player_shield') {
        executePlayCard(selectedCardUid, { shieldTargetId });
        return;
      }
      const totalEnemyOpts = (val?.validEnemyTargetIds.length ?? 0) + (val?.canTargetBoss ? 1 : 0);
      if (totalEnemyOpts >= 2 && !targetDraft.enemyTargetId && !targetDraft.targetBoss) {
        setTargetDraft((prev) => ({ ...prev, shieldTargetId }));
        return;
      }
      executePlayCard(selectedCardUid, {
        shieldTargetId,
        enemyTargetId: targetDraft.enemyTargetId ?? val?.validEnemyTargetIds[0],
        targetBoss:
          targetDraft.targetBoss ??
          ((val?.validEnemyTargetIds.length ?? 0) === 0 && Boolean(val?.canTargetBoss)),
      });
    },
    [selectedCardUid, blocked, validations, state.hand, targetDraft, executePlayCard],
  );

  const handleSelectForwardChoice = useCallback(
    (choice: 'unit_quota' | 'advance_project', projectInstanceId?: string) => {
      if (!selectedCardUid || blocked) return;
      executePlayCard(selectedCardUid, { forwardChoice: choice, projectInstanceId });
    },
    [selectedCardUid, blocked, executePlayCard],
  );

  const handleSelectSwapTarget = useCallback(
    (shieldInstanceId: string, swapToStat: StatKey) => {
      if (!selectedCardUid || blocked) return;
      executePlayCard(selectedCardUid, { shieldTargetId: shieldInstanceId, swapToStat });
    },
    [selectedCardUid, blocked, executePlayCard],
  );

  const handleSelectProject = useCallback(
    (projectInstanceId: string) => {
      if (!selectedCardUid || blocked) return;
      executePlayCard(selectedCardUid, { projectInstanceId });
    },
    [selectedCardUid, blocked, executePlayCard],
  );

  const handleSelectEnemyOngoing = useCallback(
    (enemyOngoingInstanceId: string) => {
      if (!selectedCardUid || blocked) return;
      executePlayCard(selectedCardUid, { enemyOngoingInstanceId });
    },
    [selectedCardUid, blocked, executePlayCard],
  );

  const handleClearDraftStep = useCallback((which: 'enemy' | 'shield') => {
    setTargetDraft((prev) =>
      which === 'enemy'
        ? { ...prev, enemyTargetId: undefined, targetBoss: undefined }
        : { ...prev, shieldTargetId: undefined },
    );
  }, []);

  const handleClickUndoCard = useCallback(() => {
    if (blocked || discarding || undoableCards.length === 0) return;
    setSelectedCardUid(null);
    setHover(null);
    setUndoSelecting((cur) => !cur);
  }, [blocked, discarding, undoableCards.length]);

  const handleSelectUndoPolicy = useCallback(
    (playId: string) => {
      if (blocked) return;
      dispatch({ type: 'UNDO_PLAYED_POLICY', playId });
      setUndoSelecting(false);
      setHover(null);
    },
    [blocked],
  );

  const handleEndTurn = useCallback(() => {
    if (blocked || discarding || selectedCardUid || undoSelecting) return;
    clearInteraction();
    setSettling(true);
    dispatch({ type: 'END_TURN' });
  }, [blocked, discarding, selectedCardUid, undoSelecting, clearInteraction]);

  const changeCamera = useCallback(
    (next: ManualCameraView) => {
      if (blocked || discarding) return;
      setHover(null);
      setInspected(null);
      setInspectedInstanceId(null);
      setCamera(next);
    },
    [blocked, discarding],
  );

  /** Esc and the right mouse button: cancel active mode or return to overview before opening menu */
  const stepBack = useCallback((): boolean => {
    if (pendingReplace) {
      setPendingReplace(null);
      return true;
    }
    if (shredder.shredding) {
      return true;
    }
    if (discarding) {
      shredder.cancelDiscard();
      return true;
    }
    if (selectedCardUid) {
      if (targetDraft.enemyTargetId || targetDraft.targetBoss || targetDraft.shieldTargetId) {
        setTargetDraft({});
        return true;
      }
      setSelectedCardUid(null);
      return true;
    }
    if (undoSelecting) {
      setUndoSelecting(false);
      return true;
    }
    if (!blocked && (camera !== 'overview' || inspected)) {
      clearInteraction();
      return true;
    }
    return false;
  }, [pendingReplace, shredder, discarding, selectedCardUid, targetDraft, undoSelecting, blocked, camera, inspected, clearInteraction]);

  useEffect(() => {
    if (!entered || outcomeReady || settingsOpen || menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (event.key === 'Escape') {
        if (guiding) return; // TutorialOverlay captures Escape to skip guide
        if (!stepBack()) setMenuOpen(true);
        return;
      }
      if (event.code === 'Space' && (isAnimating || shredder.shredding)) {
        event.preventDefault();
        sequence.skipAll();
        shredder.skipShredSequence();
        return;
      }
      if (blocked || shredder.shredding) return;
      const lower = event.key.toLowerCase();
      if (lower === 'd') {
        if (canDiscard || discarding) {
          event.preventDefault();
          shredder.toggleDiscard(false);
        }
        return;
      }
      if (discarding && event.key === 'Enter' && shredder.markedUids.length > 0) {
        event.preventDefault();
        shredder.confirmMarkedShred();
        return;
      }
      if (lower === 'z' && !discarding && undoableCards.length > 0) {
        event.preventDefault();
        handleClickUndoCard();
        return;
      }
      if (lower === 'r' && !discarding) {
        resetTutorial(false);
        return;
      }
      if (/^[0-9]$/.test(event.key)) {
        const idx = event.key === '0' ? 9 : Number(event.key) - 1;
        const card = state.hand[idx];
        if (card) handleClickHandCard(card.uid, { shiftKey: event.shiftKey });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    entered,
    outcomeReady,
    settingsOpen,
    menuOpen,
    guiding,
    stepBack,
    isAnimating,
    sequence,
    blocked,
    canDiscard,
    discarding,
    shredder,
    undoableCards.length,
    handleClickUndoCard,
    resetTutorial,
    state.hand,
    handleClickHandCard,
  ]);

  const resultLabel = !won
    ? isEn
      ? 'Not Passed'
      : '教学未通过'
    : cleanWin
      ? isEn
        ? 'Training Complete'
        : '危机化解 · 通关'
      : isEn
        ? 'Narrow Victory'
        : '险胜通关';

  const activeNotice = discarding
    ? shredder.markedUids.length > 0
      ? isEn
        ? `${shredder.markedUids.length} card(s) marked [✕] · Click a marked card again, click the shredder, or press Enter to shred`
        : `已标记 ${shredder.markedUids.length} 张待粉碎手牌 · 再点打叉手牌 / 点击碎纸机 / 按 Enter 统一特写粉碎（按住 Shift 或连点可多选）`
      : isEn
        ? 'Hover cards to aim [✕], click to mark (multi-click, drag-sweep, or Shift+click), click again to shred · Esc to cancel'
        : '移至手牌出现打叉 [✕]，点击标记（可连点、点住横扫或按住 Shift 多选），再点一次统一特写粉碎 · Esc 取消'
    : notice;

  const showTaskSlip =
    entered &&
    !guiding &&
    !outcomeReady &&
    !isAnimating &&
    !selectedCardUid &&
    !undoSelecting &&
    !discarding &&
    !pendingReplace &&
    camera === 'overview';

  const persistentSlots = useMemo(() => {
    const units = state.playerMinions.map((m) => ({
      instanceId: m.instanceId,
      name: m.name,
      badgeZh: `机构 · 护盾 ${m.hp}`,
      badgeEn: `Unit · ${m.hp} HP`,
    }));
    const ongoing = state.playerOngoing.map((o) => ({
      instanceId: o.instanceId,
      name: o.name,
      badgeZh: o.projectTarget ? `工程 ${o.projectProgress ?? 0}/${o.projectTarget}` : '持续体制',
      badgeEn: o.projectTarget ? `Project ${o.projectProgress ?? 0}/${o.projectTarget}` : 'Ongoing',
    }));
    return [...units, ...ongoing];
  }, [state.playerMinions, state.playerOngoing]);

  return (
    <div
      className="fixed inset-0"
      data-testid="training-ground"
      data-turn={currentTurn}
      onContextMenu={(e) => {
        e.preventDefault();
        if (entered && !menuOpen && !settingsOpen && !guiding) stepBack();
      }}
    >
      <div
        className="absolute inset-0"
        ref={(node) => {
          if (node) node.inert = !entered || outcomeReady || menuOpen;
        }}
      >
        <BankerDeskScene
          state={presented}
          lang={mode}
          onReady={() => setReady(true)}
          silentInit={!ready || !entered}
          initNonce={resetNonce}
          dealHold={!entered}
          paused={paused || settingsOpen}
          graphicsSettings={graphicsSettings}
          reducedMotion={reducedMotion}
          choreography={sequence.choreography}
          isAnimating={sceneAnimating}
          sequencerSpeed={sequence.speed}
          cameraMode={camera}
          cameraOverride={sequence.cameraOverride}
          onCameraModeChange={blocked || discarding ? undefined : changeCamera}
          tutorialFocusTarget={focus}
          parallaxLocked={blocked}
          hoveredCardUid={blocked ? null : hover}
          selectedCardUid={blocked ? null : selectedCardUid}
          validations={validations}
          suggestedCardIds={suggestedCardIds}
          undoableCount={undoableCards.length}
          undoSelecting={undoSelecting}
          onClickUndoCard={blocked || discarding ? undefined : handleClickUndoCard}
          onSelectUndoPolicy={blocked ? undefined : handleSelectUndoPolicy}
          onHoverCard={blocked ? noop : setHover}
          onClickCard={blocked ? noop : handleClickHandCard}
          onSweepMarkCard={blocked ? undefined : shredder.sweepMarkCard}
          onUnmarkDiscardCard={blocked ? undefined : shredder.unmarkCard}
          onClickLockedCard={blocked ? noop : triggerLockedFeedback}
          onPrepareCardOrigin={sequence.recordHandOrigin}
          onTargetEnemy={handleTargetEnemy}
          onTargetBoss={handleTargetBoss}
          onTargetShield={handleTargetShield}
          onInspectBoardCard={(cardId, instanceId) => {
            if (blocked) return;
            setInspected(cardId);
            setInspectedInstanceId(cardId ? (instanceId ?? null) : null);
          }}
          onStampImpact={sequence.handleStampImpact}
          lethal={lethal}
          settling={settling}
          onEndTurn={blocked || discarding || selectedCardUid || undoSelecting ? undefined : handleEndTurn}
          canDiscard={canDiscard}
          onToggleDiscard={canDiscard || discarding ? toggleDiscard : undefined}
          discarding={discarding}
          discardMarkedOrderMap={shredder.markedOrderMap}
          discardMarkedCount={shredder.markedUids.length}
          shredSequence={shredder.activeSequence}
          onFlat={setFlat}
          boardCard={!blocked && !discarding && !hover && inspected ? { cardId: inspected, instanceId: inspectedInstanceId } : null}
        />

        <BattleHudOverlay
          state={presented}
          lang={mode}
          flat={flat}
          cameraMode={camera}
          isAnimating={sceneAnimating}
          hoveredCardUid={blocked || discarding ? null : hover}
          inspectedBoardCardId={blocked || discarding ? null : inspected}
          inspectedBoardInstanceId={inspectedInstanceId}
          paused={paused || settingsOpen}
          reducedMotion={reducedMotion}
          selectedCardUid={blocked ? null : selectedCardUid}
          suppressTargetingBanner={tutorialTargetModal.open}
          validations={validations}
          lethal={lethal}
          enemySpotlight={sequence.choreography.enemySpotlight}
          lockedRejectFeedback={lockedRejectFeedback}
          notice={activeNotice}
          discarding={discarding}
          discardMarkedCount={shredder.markedUids.length}
          onToggleDiscard={canDiscard || discarding ? () => shredder.toggleDiscard(false) : undefined}
          onConfirmDiscard={shredder.confirmMarkedShred}
          onCancelDiscard={shredder.cancelDiscard}
          undoSelecting={undoSelecting}
          undoableCount={undoableCards.length}
          undoableCards={undoableCards}
          onClickUndoCard={blocked || discarding ? undefined : handleClickUndoCard}
          onSelectUndoPolicy={blocked ? undefined : handleSelectUndoPolicy}
          onCancelUndo={() => setUndoSelecting(false)}
          onOpenMenu={() => setMenuOpen(true)}
          onOpenBriefing={() => {
            setGuideSkippedAll(false);
            setGuideStep(0);
            setGuideOpen(true);
            clearInteraction();
          }}
          onSelectCameraMode={changeCamera}
          onSkipAnimation={() => {
            sequence.skipAll();
            shredder.skipShredSequence();
          }}
          onDismissSpotlight={sequence.dismissSpotlight}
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
          open={tutorialTargetModal.open}
          mode={tutorialTargetModal.mode}
          cardDef={tutorialTargetModal.cardDef}
          state={state}
          lang={mode}
          draft={targetDraft}
          validEnemyTargetIds={tutorialTargetModal.validEnemyTargetIds}
          canTargetBoss={tutorialTargetModal.canTargetBoss}
          validShieldTargetIds={tutorialTargetModal.validShieldTargetIds}
          validProjectTargetIds={tutorialTargetModal.validProjectTargetIds}
          validEnemyOngoingTargetIds={tutorialTargetModal.validEnemyOngoingTargetIds}
          canChooseForwardUnitQuota={tutorialTargetModal.canChooseForwardUnitQuota}
          onSelectEnemy={handleTargetEnemy}
          onSelectBoss={handleTargetBoss}
          onSelectShield={handleTargetShield}
          onSelectSwapConfirm={handleSelectSwapTarget}
          onSelectForwardChoice={handleSelectForwardChoice}
          onSelectProject={handleSelectProject}
          onSelectEnemyOngoing={handleSelectEnemyOngoing}
          onClearDraftStep={handleClearDraftStep}
          onStepBack={() => {
            stepBack();
          }}
          onCancel={() => {
            setSelectedCardUid(null);
            setTargetDraft({});
          }}
        />

        {showTaskSlip && (
          <Hung
            of="slip"
            className="training-tip"
            body="training-words"
            aria-live="polite"
            data-testid="training-turn-objectives"
          >
            <b>
              {isEn
                ? `Turn ${currentTurn} / ${TUTORIAL_TOTAL_TURNS} · Field Tasks`
                : `第 ${currentTurn} / ${TUTORIAL_TOTAL_TURNS} 回合 · 实操要点`}
            </b>
            <ul className="space-y-1">
              {turnObjectives.map((item) => (
                <li key={item.id} style={{ opacity: item.done ? 0.58 : 1 }}>
                  {item.done ? '✓ ' : '○ '}
                  {isEn ? item.en : item.zh}
                </li>
              ))}
            </ul>
          </Hung>
        )}

        {pendingReplace && (
          <div
            role="dialog"
            aria-modal="true"
            className="pointer-events-auto fixed inset-0 z-40 grid place-items-center bg-black/65 p-4"
            data-testid="training-replace-modal"
          >
            <div className="hud-panel max-w-md w-full p-5 text-[#E8DEC8]">
              <h3 className="text-base font-bold mb-2">
                {isEn ? '5 Center Slots Full — Choose a Slot to Replace' : '中央 5 槽位已满 — 请选择要替换的在场牌'}
              </h3>
              <div className="flex flex-col gap-2 my-3">
                {persistentSlots.map((slot) => (
                  <button
                    key={slot.instanceId}
                    type="button"
                    className="flex items-center justify-between px-3 py-2 rounded border border-[#9E875E] bg-[#1B1714] hover:bg-[#2A221B] text-left text-sm cursor-pointer"
                    onClick={() => {
                      const req = pendingReplace;
                      setPendingReplace(null);
                      executePlayCard(req.cardUid, {
                        ...req.targets,
                        replacePersistentInstanceId: slot.instanceId,
                        replaceOngoingInstanceId: slot.instanceId,
                      });
                    }}
                  >
                    <span className="font-bold">{isEn ? slot.name.en : slot.name.zh}</span>
                    <span className="text-xs text-[#C7B38B]">
                      {isEn ? slot.badgeEn : slot.badgeZh}
                    </span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="px-3 py-1.5 text-xs rounded border border-[#75654D] hover:border-[#C7B38B] cursor-pointer"
                onClick={() => setPendingReplace(null)}
              >
                {isEn ? 'Cancel' : '取消'}
              </button>
            </div>
          </div>
        )}
      </div>

      <PauseMenu
        open={menuOpen}
        lang={mode}
        place={
          isEn
            ? `Field Tutorial · Turn ${currentTurn} / ${TUTORIAL_TOTAL_TURNS}`
            : `实战教学 · 第 ${currentTurn} / ${TUTORIAL_TOTAL_TURNS} 回合`
        }
        audioTier={audioTier}
        speed={sequence.speed}
        inert={settingsOpen}
        onClose={() => setMenuOpen(false)}
        briefingLabel={isEn ? 'Replay this turn guide' : '重看本回合引导'}
        onOpenBriefing={() => {
          setMenuOpen(false);
          setGuideSkippedAll(false);
          setGuideStep(0);
          setGuideOpen(true);
          clearInteraction();
        }}
        onReset={() => {
          setMenuOpen(false);
          resetTutorial(false);
        }}
        onCycleAudio={onCycleAudio}
        onToggleLang={onToggleLang}
        onToggleSpeed={() => sequence.setSpeed(sequence.speed === 1 ? 2 : 1)}
        onOpenSettings={onSettings}
        onReturnHome={onExit}
      />

      <Held open={!entered} label={isEn ? 'Tutorial' : '实战教学'} picture="book" onClose={onExit}>
        {!entered && (
          <>
            <ManualPage
              side="left"
              folio={4}
              run={isEn ? ['EKON Operating Manual', 'Field Tutorial'] : ['EKON 操作手册', '实战教学']}
              lang={lang}
            >
              <p className="book-lead">{isEn ? '4-Turn Continuous Drill' : '一局四回合连贯实战'}</p>
              <h2>{isEn ? 'Desk Operations' : '牌桌全流程教学'}</h2>
              <p>
                {isEn
                  ? 'Learn every live rule in one four-turn match: your headquarters, the crisis pressure clock, card targeting, action lamps, all three gauges, the 10-card shredder, and multi-turn policies.'
                  : '用一局连贯的四回合真实对局掌握全部核心规则：我方大本营与敌台压力钟、出牌选目标与行动次数、三座雕像费用调度、10 张手牌上限碎纸机与多回合体制工程卡。'}
              </p>
              <Gauges lang={lang} />
            </ManualPage>
            <ManualPage
              side="right"
              folio={5}
              run={isEn ? ['Desk Operations', 'EKON Operating Manual'] : ['牌桌全流程教学', 'EKON 操作手册']}
              lang={lang}
            >
              <h3>{isEn ? 'Four Turns, Four Modules' : '四回合递进安排'}</h3>
              <ol>
                <li>
                  <b>1</b>
                  {isEn
                    ? 'Headquarters, Pressure Clock, Targeting & Switch'
                    : '大本营、压力钟、出牌选目标与拉闸'}
                </li>
                <li>
                  <b>2</b>
                  {isEn
                    ? 'CT, FS & RO Statues and Matching Costs'
                    : '依次详解 CT / FS / RO 三雕像与对应费用牌'}
                </li>
                <li>
                  <b>3</b>
                  {isEn
                    ? '10-Card Limit, Card Shredder & Multi-Turn Policies'
                    : '10 张手牌溢出、碎纸机实操与多回合政策卡'}
                </li>
                <li>
                  <b>4</b>
                  {isEn
                    ? '2-Step Project Payoff & Final Containment'
                    : '长期工程 2/2 爆发与终局危机化解通关'}
                </li>
              </ol>
              <table>
                <tbody>
                  <tr>
                    <th scope="row">{isEn ? 'Actions' : '每回合行动'}</th>
                    <td>{isEn ? '3 Policy + 1 Unit' : '3 次政策（琥珀灯）+ 1 次机构（蓝灯）'}</td>
                  </tr>
                  <tr>
                    <th scope="row">{isEn ? 'Hand Cap' : '手牌上限'}</th>
                    <td>{isEn ? `${HAND_LIMIT} cards (Shredder [D])` : `${HAND_LIMIT} 张（右翼碎纸机 [D]）`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{isEn ? 'Victory' : '过关线'}</th>
                    <td>
                      {isEn
                        ? `All gauges > 0 · P ≤ ${TUTORIAL_TARGET_P} (or P = 0)`
                        : `三指标 > 0 · 末回合 P ≤ ${TUTORIAL_MAX_CONTROL_P}（≤ ${TUTORIAL_TARGET_P} 化解）`}
                    </td>
                  </tr>
                </tbody>
              </table>
            </ManualPage>
            <Print on="table" ink="chalk" box={[-60, 41, 60, 10]}>
              <button type="button" className="chalk-word" onClick={onExit}>
                {isEn ? 'Back' : '返回主界面'}
              </button>
            </Print>
            <PushButton
              first
              testId="training-enter"
              disabled={!ready}
              onPush={() => {
                setEntered(true);
                onEntered?.();
                audioDirector.playTrainingCue('draw');
              }}
            >
              {ready ? (isEn ? 'Begin' : '开始') : isEn ? 'Wait…' : '请稍候'}
            </PushButton>
            {!ready && (
              <p className="hud-sr" role="status">
                {isEn ? 'Laying the table…' : '正在布置牌桌…'}
              </p>
            )}
          </>
        )}
      </Held>

      <TutorialOverlay
        active={guiding}
        turn={currentTurn}
        totalTurns={TUTORIAL_TOTAL_TURNS}
        stepIndex={guideStep}
        lang={mode}
        onPrev={() => setGuideStep((s) => Math.max(0, s - 1))}
        onNext={() => {
          if (guideStep + 1 >= turnGuideSteps.length) {
            setGuideOpen(false);
          } else {
            setGuideStep((s) => s + 1);
          }
        }}
        onSkip={() => setGuideOpen(false)}
        onSkipAll={() => {
          setGuideSkippedAll(true);
          setGuideOpen(false);
        }}
      />

      <Held
        open={outcomeReady}
        label={isEn ? 'Tutorial report' : '教学成绩'}
        picture="report"
        testId="training-result"
        data={{ 'data-won': won }}
        paper
      >
        {outcomeReady && (
          <>
            <Print on="a" className="form report" lang={lang}>
              <p className="form-head">
                <b>{isEn ? 'Report' : '成绩单'}</b>
                <span>
                  {isEn
                    ? `Field Tutorial · Turn ${presented.subturn} / ${TUTORIAL_TOTAL_TURNS}`
                    : `实战教学 · 第 ${presented.subturn} / ${TUTORIAL_TOTAL_TURNS} 回合`}
                </span>
              </p>
              <div className="report-gap" />
              <table>
                <tbody>
                  {(['CT', 'FS', 'RO'] as const).map((key, i) => (
                    <tr
                      key={key}
                      data-red={presented.stats[key] <= 0 || undefined}
                      data-sum={i === 0 || undefined}
                    >
                      <th>
                        {key}{' '}
                        {
                          {
                            CT: isEn ? 'Inflation Control' : '通胀控制',
                            FS: isEn ? 'Financial Stability' : '金融稳定',
                            RO: isEn ? 'Real Output' : '实体产出',
                          }[key]
                        }
                      </th>
                      <td className="typed">{Math.max(0, presented.stats[key])}</td>
                    </tr>
                  ))}
                  <tr data-red={presented.boss.power > TUTORIAL_MAX_CONTROL_P || undefined}>
                    <th>P {isEn ? 'Crisis Pressure' : '危机压力'}</th>
                    <td className="typed">
                      {Math.max(0, presented.boss.power)} / {TUTORIAL_TARGET_P}
                    </td>
                  </tr>
                </tbody>
              </table>
              {!won ? (
                <p className="form-note">
                  {presented.defeatDetail
                    ? isEn
                      ? presented.defeatDetail.en
                      : presented.defeatDetail.zh
                    : isEn
                      ? 'An indicator fell to 0 or Crisis Pressure exceeded the collapse threshold.'
                      : '有指标降至 0，或终局危机压力超过失控红线。'}
                </p>
              ) : (
                <p className="form-note">
                  {isEn
                    ? 'You have completed all four modules: HQ & pressure clock, targeting & action lamps, all three gauges, the 10-card shredder, and multi-turn policies. Formal campaigns run 3 to 6 turns per stage with the exact same rules.'
                    : '你已完成全部四大核心教学：大本营与压力钟、出牌选目标与行动灯、三座雕像费用调度、10 张手牌碎纸机及中央 5 槽多回合政策卡。正式国家战役每阶段 3 至 6 回合，规则与此完全一致。'}
                </p>
              )}
            </Print>
            <Print
              on="a"
              box={[-15, -30, 30, 11]}
              ink="stamp"
              className="stamp report-stamp"
              lean={-3.6}
              data-bad={!won || undefined}
            >
              <span>{resultLabel}</span>
            </Print>
            <Print on="table" ink="chalk" box={[-66, 41, 70, 10]}>
              <button type="button" className="chalk-word" onClick={onExit}>
                {isEn ? 'Back' : '返回主界面'}
              </button>
              <button type="button" className="chalk-word" onClick={() => resetTutorial(false)}>
                {isEn ? 'Retry' : '重练教学'}
              </button>
            </Print>
            <PushButton
              first
              testId="training-next"
              onPush={() => (won ? onFinish() : resetTutorial(false))}
            >
              {won ? (isEn ? 'Countries' : '选择国家') : isEn ? 'Try again' : '重试教学'}
            </PushButton>
          </>
        )}
      </Held>
    </div>
  );
}
