import type { PracticeView } from '../data/practiceDesk';
import { vitalColor } from '../data/vitalColor';
import { getCountryScenario } from '../data/scenarios';
import React from 'react';
import {
  ShieldAlert,
  Target,
  X,
  Home,
  Languages,
  Volume2,
  Volume1,
  VolumeX,
  RotateCcw,
  FastForward,
  Eye,
  LayoutGrid,
  Landmark,
  Gauge,
  SkipForward,
  FileText,
  Lock,
  AlertTriangle,
  Flame,
  Shield,
  Factory,
  Settings,
  Undo2,
} from 'lucide-react';
import type {
  CardId,
  CatalogCardId,
  GameState,
  LanguageMode,
  PlayValidation,
} from '../engine/types';
import { CARD_CATALOG } from '../engine/cards';
import { hasEnemyTaunt } from '../engine/reducer';
import type { AudioMode } from '../audio/AudioDirector';
import type { EnemySpotlightTrigger, ManualCameraView } from '../sequencer';
import { CardInspectorLeft } from './CardInspectorLeft';
import { OdometerNumber } from './OdometerNumber';
import { HoldConfirmButton } from './HoldConfirmButton';

export type BattleCameraView = ManualCameraView;

export interface LockedRejectFeedback {
  nonce: number;
  cardTitle: string;
  reason: string;
}

export interface UndoablePolicyItem {
  playId: string;
  cardId: CatalogCardId;
  isRegime?: boolean;
  isUnit?: boolean;
}

/** Subtle antique-brass corner filigree brackets for museum-archival left HUD plaques */
const BrassCornerFiligree: React.FC = () => (
  <>
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-[2px] left-[2px] w-1.5 h-1.5 border-t border-l border-[#DFC592]/75"
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-[2px] right-[2px] w-1.5 h-1.5 border-t border-r border-[#DFC592]/75"
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute bottom-[2px] left-[2px] w-1.5 h-1.5 border-b border-l border-[#DFC592]/75"
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute bottom-[2px] right-[2px] w-1.5 h-1.5 border-b border-r border-[#DFC592]/75"
    />
  </>
);

export interface BattleHudOverlayProps {
  practice?: PracticeView;
  state: GameState;
  lang: LanguageMode;
  audioTier: AudioMode;
  cameraMode: ManualCameraView;
  isAnimating: boolean;
  sequencerSpeed: 1 | 2;
  hoveredCardUid: string | null;
  selectedCardUid: string | null;
  inspectedBoardCardId: CardId | null;
  inspectedBoardInstanceId?: string | null;
  validations: Record<string, PlayValidation>;
  /** Active close-up spotlight whenever the opponent plays/drops a new enemy card */
  enemySpotlight?: EnemySpotlightTrigger | null;
  apClipboardOpen?: boolean;
  pairAligned?: boolean;
  hasActiveApPreview?: boolean;
  paused?: boolean;
  reducedMotion?: boolean;
  lockedRejectFeedback?: LockedRejectFeedback | null;
  undoableCount?: number;
  undoSelecting?: boolean;
  undoableCards?: UndoablePolicyItem[];
  onClickUndoCard?: () => void;
  onSelectUndoPolicy?: (playId: string) => void;
  onCancelUndo?: () => void;
  onReturnHome: () => void;
  onOpenBriefing: () => void;
  onOpenSettings: () => void;
  onToggleLang: () => void;
  onCycleAudio: () => void;
  onSelectCameraMode: (next: ManualCameraView) => void;
  onToggleSpeed: () => void;
  onSkipAnimation: () => void;
  onDismissSpotlight: () => void;
  onResetStage: () => void;
  onEndTurn: () => void;
  onCancelSelection: () => void;
  onTargetEnemy: (instanceId: string) => void;
  onTargetBoss: () => void;
  onTargetShield: (instanceId: string) => void;
  onInspectBoardCard?: (cardId: CardId | null, instanceId?: string | null) => void;
  onToggleApClipboard?: () => void;
  onInspectorPointerEnter?: () => void;
  onInspectorPointerLeave?: () => void;
}

/**
 * V3.4 EKON Dignified Non-Reflow Battle HUD Overlay:
 * - ZERO glassmorphism (`backdrop-blur`), solid matte Deep Vault Emerald / Prussian-Blue panels
 * - 3-way Non-Jelly Segmented Control (`整体检视` / `落实牌桌` / `雕像特写`)
 * - Mechanical OdometerNumber on Crisis Pressure & CT/FS/RO gauges
 * - Padlock Reject-Lock Shake plaque on blocked card clicks
 * - Hold-to-Publish confirmation strictly on lethal-danger END TURN (normal turns stay instant 1-click!)
 */
export const BattleHudOverlay: React.FC<BattleHudOverlayProps> = ({
  state,
  practice,
  lang,
  audioTier,
  cameraMode,
  isAnimating,
  sequencerSpeed,
  hoveredCardUid,
  selectedCardUid,
  inspectedBoardCardId,
  inspectedBoardInstanceId = null,
  validations,
  enemySpotlight = null,
  apClipboardOpen = false,
  pairAligned = false,
  hasActiveApPreview = false,
  paused = false,
  reducedMotion = false,
  lockedRejectFeedback = null,
  undoableCount,
  undoSelecting = false,
  undoableCards = [],
  onClickUndoCard,
  onSelectUndoPolicy,
  onCancelUndo,
  onReturnHome,
  onOpenBriefing,
  onOpenSettings,
  onToggleLang,
  onCycleAudio,
  onSelectCameraMode,
  onToggleSpeed,
  onSkipAnimation,
  onDismissSpotlight,
  onResetStage,
  onEndTurn,
  onCancelSelection,
  onTargetEnemy,
  onTargetBoss,
  onTargetShield,
  onInspectBoardCard,
  onToggleApClipboard,
  onInspectorPointerEnter,
  onInspectorPointerLeave,
}) => {
  const isEn = lang === 'en';

  const activeHandUid = hoveredCardUid ?? selectedCardUid;
  const activeHandInst = activeHandUid
    ? state.hand.find((c) => c.uid === activeHandUid) ?? null
    : null;
  const activeValidation = activeHandUid ? validations[activeHandUid] : null;
  const selectedValidation = selectedCardUid ? validations[selectedCardUid] : null;
  const selectedInst = selectedCardUid
    ? state.hand.find((c) => c.uid === selectedCardUid) ?? null
    : null;

  // Newly dropped enemy card close-up takes top priority over hover/board inspection.
  // While selecting a target or choosing a played policy to undo, keep CardInspectorLeft completely hidden
  // so 3D enemy/tabletop cards remain 100% unobstructed.
  const activeEnemySpotlight = enemySpotlight ?? null;
  const suppressInspectorForSelection = Boolean(selectedCardUid) || Boolean(undoSelecting);
  const inspectCardId: CardId | null = activeEnemySpotlight
    ? activeEnemySpotlight.cardId
    : suppressInspectorForSelection
      ? null
      : (activeHandInst?.cardId ?? inspectedBoardCardId);

  const nextWave = practice
    ? []
    : state.nextEnemyWavePreview && state.nextEnemyWavePreview.length > 0
      ? state.nextEnemyWavePreview
      : (state.enemyNextAction.nextEnemyWave ?? []);
  const upcomingDrop = state.enemyNextAction.upcomingDropCard;
  const matchedUpcomingWave =
    !activeEnemySpotlight && !activeHandInst && !inspectedBoardInstanceId && inspectedBoardCardId
      ? nextWave.find((item) => item.cardId === inspectedBoardCardId) ?? null
      : null;
  const matchedUpcomingDrop =
    !activeEnemySpotlight &&
    !activeHandInst &&
    !inspectedBoardInstanceId &&
    inspectedBoardCardId &&
    upcomingDrop &&
    upcomingDrop.cardId === inspectedBoardCardId
      ? upcomingDrop
      : null;
  const isEnemyHqUpcomingInspect =
    cameraMode === 'enemy_hq' && Boolean(matchedUpcomingWave || matchedUpcomingDrop);

  const inspectedLiveMinion =
    !activeEnemySpotlight &&
    !activeHandInst &&
    !isEnemyHqUpcomingInspect &&
    (inspectedBoardInstanceId || inspectedBoardCardId)
      ? (inspectedBoardInstanceId
          ? state.enemyMinions.find((m) => m.instanceId === inspectedBoardInstanceId) ??
            state.playerMinions.find((m) => m.instanceId === inspectedBoardInstanceId) ??
            null
          : null) ??
        (inspectedBoardCardId
          ? state.enemyMinions.find((m) => m.cardId === inspectedBoardCardId) ??
            state.playerMinions.find((m) => m.cardId === inspectedBoardCardId) ??
            null
          : null)
      : null;

  const inspectedLiveOngoing =
    !activeEnemySpotlight && !activeHandInst && !inspectedLiveMinion && (inspectedBoardInstanceId || inspectedBoardCardId)
      ? (inspectedBoardInstanceId
          ? state.playerOngoing.find((o) => o.instanceId === inspectedBoardInstanceId) ??
            state.enemyOngoing.find((o) => o.instanceId === inspectedBoardInstanceId) ??
            null
          : null) ??
        (inspectedBoardCardId
          ? state.playerOngoing.find((o) => o.cardId === inspectedBoardCardId) ??
            state.enemyOngoing.find((o) => o.cardId === inspectedBoardCardId) ??
            null
          : null)
      : null;

  const inspectedLiveHp = activeEnemySpotlight
    ? (activeEnemySpotlight.hp ??
        state.enemyMinions.find((m) => m.instanceId === activeEnemySpotlight.instanceId)?.hp ??
        (activeEnemySpotlight.cardId !== 'ar2_corralito_gate'
          ? CARD_CATALOG[activeEnemySpotlight.cardId]?.minionSpec?.hp
          : null) ??
        null)
    : isEnemyHqUpcomingInspect
      ? (matchedUpcomingWave?.hp ?? matchedUpcomingDrop?.hp ?? null)
      : inspectedLiveMinion
        ? inspectedLiveMinion.incapacitated
          ? 0
          : inspectedLiveMinion.hp
        : null;

  const spotlightTotal = activeEnemySpotlight?.total ?? 1;
  const spotlightIndex = activeEnemySpotlight?.index ?? 1;
  const hasMultiSpotlight = Boolean(activeEnemySpotlight && spotlightTotal > 1);
  const spotlightHasNext = hasMultiSpotlight && spotlightIndex < spotlightTotal;
  const compactSpotlightYear = activeEnemySpotlight?.yearLabel
    ? activeEnemySpotlight.yearLabel
        .replace(/^Dec\s+(\d{4})\s*[–-]\s*Jan\s+(\d{4})$/i, '$1–$2')
        .replace(/\s*\(([^)]+)\)/, ' $1')
    : '';

  const spotlightHeader = activeEnemySpotlight
    ? isEn
      ? `NEW ENEMY${hasMultiSpotlight ? ` ${spotlightIndex}/${spotlightTotal}` : ''}${compactSpotlightYear ? ` · ${compactSpotlightYear}` : ''}${activeEnemySpotlight.bossPowerSurge ? ` · P+${activeEnemySpotlight.bossPowerSurge}` : ''}`
      : `${hasMultiSpotlight ? `新增敌方 ${spotlightIndex}/${spotlightTotal}` : '新增敌方牌'}${compactSpotlightYear ? ` · ${compactSpotlightYear}` : ''}${activeEnemySpotlight.bossPowerSurge ? ` · 压力+${activeEnemySpotlight.bossPowerSurge}` : ''}`
    : null;

  const spotlightNotice = activeEnemySpotlight
    ? activeEnemySpotlight.tauntBoss
      ? isEn
        ? 'Taunt: Must be cleared before reducing Crisis Pressure directly.'
        : '嘲讽：须先清除此牌，方可直接降低危机压力。'
      : isEn
        ? 'Note its end-of-turn indicator losses and Crisis Pressure increase.'
        : '请留意其回合末扣减与危机压力增幅。'
    : null;

  const isUpcomingMatch = Boolean(
    !activeHandInst &&
      !inspectedBoardInstanceId &&
      inspectedBoardCardId &&
      (matchedUpcomingWave || (upcomingDrop && upcomingDrop.cardId === inspectedBoardCardId)),
  );
  const upcomingYearLabel = matchedUpcomingWave?.yearLabel ?? upcomingDrop?.yearLabel ?? '';
  const upcomingSubturn = matchedUpcomingWave?.nextSubturn ?? upcomingDrop?.nextSubturn ?? null;
  const upcomingSurge =
    upcomingDrop && upcomingDrop.cardId === inspectedBoardCardId
      ? upcomingDrop.bossPowerSurge
      : 0;
  const upcomingBadge = isUpcomingMatch
    ? isEn
      ? `NEXT WAVE ENEMY${upcomingSubturn ? ` · T${upcomingSubturn}` : ''}${upcomingSurge > 0 ? ` · +${upcomingSurge} Pressure` : ''}${upcomingYearLabel ? ` (${upcomingYearLabel})` : ''}`
      : `下波敌方牌${upcomingSubturn ? ` · 第 ${upcomingSubturn} 回合` : ''}${upcomingSurge > 0 ? ` · 压力 +${upcomingSurge}` : ''}${upcomingYearLabel ? `（${upcomingYearLabel}）` : ''}`
    : null;

  // In manual Tabletop and Enemy HQ close-up views, board/upcoming card inspection renders
  // strictly click-through (`pointer-events-none`) and docks to the far edge so cards and
  // the Enemy HQ instrument are never occluded or pointer-trapped.
  const isTabletopBoardInspect =
    (cameraMode === 'tabletop' || cameraMode === 'enemy_hq') &&
    !activeEnemySpotlight &&
    !activeHandInst &&
    Boolean(inspectCardId);

  const tabletopDockEdge: 'left' | 'right' | null = (() => {
    if (!isTabletopBoardInspect) return null;
    if (cameraMode === 'enemy_hq') return 'left';

    if (inspectedBoardInstanceId) {
      const enemyM = state.enemyMinions.find((m) => m.instanceId === inspectedBoardInstanceId);
      if (enemyM) return enemyM.slotIndex <= 2 ? 'right' : 'left';

      const playerM = state.playerMinions.find((m) => m.instanceId === inspectedBoardInstanceId);
      if (playerM) return playerM.slotIndex <= 2 ? 'right' : 'left';

      const playerOIdx = state.playerOngoing.findIndex(
        (o) => o.instanceId === inspectedBoardInstanceId,
      );
      if (playerOIdx >= 0) {
        const slotIdx = state.playerOngoing[playerOIdx].slotIndex ?? playerOIdx;
        return slotIdx <= 2 ? 'right' : 'left';
      }

      if (state.enemyOngoing.some((o) => o.instanceId === inspectedBoardInstanceId)) {
        return 'left';
      }
    }

    // Top-right next-wave chips, right-wing staging strip, and upper-right enemy ongoing dock far-left
    if (isUpcomingMatch) return 'left';
    if (
      inspectedBoardCardId &&
      ((state.stagedPolicyCards ?? []).some((s) => s.cardId === inspectedBoardCardId) ||
        state.enemyOngoing.some((o) => o.cardId === inspectedBoardCardId))
    ) {
      return 'left';
    }

    if (inspectedLiveMinion) {
      return inspectedLiveMinion.slotIndex <= 2 ? 'right' : 'left';
    }
    if (inspectedLiveOngoing) {
      const pIdx = state.playerOngoing.findIndex(
        (o) => o.instanceId === inspectedLiveOngoing.instanceId,
      );
      if (pIdx >= 0) {
        const slotIdx = inspectedLiveOngoing.slotIndex ?? pIdx;
        return slotIdx <= 2 ? 'right' : 'left';
      }
      return 'left';
    }

    return 'left';
  })();

  const bossDmg = state.enemyNextAction.bossAttack.netStatueDamage;
  const isBossShattered = state.boss.power <= 0;
  const taunted = hasEnemyTaunt(state);
  const costPreview = activeValidation?.costPreview ?? {};
  const projectedDmg = state.enemyNextAction.projectedTurnEndNetDamage;
  const threshold = state.enemyNextAction.crisisThreshold;
  const advanced = !practice || practice.lesson === 3;
  const totalQuotaLeft = state.minionPlaysLeft + state.policyPlaysLeft;

  // Hold-to-Publish triggers ONLY when settling right now causes lethal defeat.
  // state.stats is already synced in real time with presentedState.stats on card plays & undos.
  const isLethalEndTurn =
    state.phase === 'PLAYER_ACTION' &&
    !isAnimating &&
    (state.stats.CT - (projectedDmg.CT ?? 0) <= 0 ||
      state.stats.FS - (projectedDmg.FS ?? 0) <= 0 ||
      state.stats.RO - (projectedDmg.RO ?? 0) <= 0 ||
      (state.subturn === 3 && threshold.projectedFinalP > state.boss.maxControlP));

  const showTargetingBanner = Boolean(selectedInst && selectedValidation && !undoSelecting);
  const showUndoBanner = Boolean(undoSelecting && !isAnimating);
  const effectiveUndoableCount = undoableCount ?? undoableCards.length;

  const AudioIcon =
    audioTier === 'FULL' ? Volume2 : audioTier === 'TABLETOP' ? Volume1 : VolumeX;

  const thresholdColorClass =
    threshold.status === 'uncontrolled'
      ? 'text-[#F07C73]'
      : threshold.status === 'strained'
        ? 'text-[#DFB96B]'
        : 'text-[#84CF9F]';

  const targetStatZh =
    state.boss.targetStat === 'CT'
      ? '通胀控制'
      : state.boss.targetStat === 'FS'
        ? '金融稳定'
        : '实体产出';

  const cameraOptions: Array<{
    id: ManualCameraView;
    labelZh: string;
    labelEn: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'overview',
      labelZh: '全局视角',
      labelEn: 'Overview',
      icon: <Eye className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />,
    },
    {
      id: 'tabletop',
      labelZh: '牌桌俯视',
      labelEn: 'Tabletop',
      icon: <LayoutGrid className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />,
    },
    {
      id: 'statues',
      labelZh: '指标特写',
      labelEn: 'Indicators',
      icon: <Landmark className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />,
    },
    ...(advanced
      ? [
          {
            id: 'enemy_hq' as const,
            labelZh: '敌方特写',
            labelEn: 'Enemy HQ',
            icon: <ShieldAlert className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />,
          },
        ]
      : []),
  ];
  const activeCameraIdx = cameraOptions.findIndex((c) => c.id === cameraMode);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {activeHandInst && activeValidation?.playable && !selectedCardUid && !isAnimating && <div className="touch-commit">
        {isEn ? 'Tap the card again to play' : '再点一次手牌打出'}
      </div>}
      {/* TOP FIXED NON-REFLOW HUD CONTAINER */}
      <div className="fixed top-2.5 inset-x-2.5 sm:inset-x-3 flex flex-col gap-2">
        {/* Row 1: Top-Left Pure-Game Controls | Top-Right Self-Explanatory Crisis Status Crest */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-1.5">
          {/* Top-Left Pure-Game Controls Bar — Museum-Archival Sovereign-Bond Styling */}
          <div className="pointer-events-auto relative self-start flex items-center gap-0.5 sm:gap-1 pl-2 pr-1.5 sm:pl-2.5 sm:pr-2 py-1 sm:py-1.5 rounded ekon-hud-plaque max-w-full overflow-hidden">
            <BrassCornerFiligree />
            <span
              aria-hidden="true"
              className="w-[3px] h-5 rounded-full bg-gradient-to-b from-[#D4B782] via-[#8E1B16] to-[#D4B782] mr-1 shrink-0"
            />
            <button
              type="button"
              onClick={onReturnHome}
              data-testid="btn-return-home"
              title={isEn ? 'Main Menu' : '返回主界面'}
              className="ekon-btn-subtle p-1.5 sm:px-2 sm:py-1 rounded text-[#EFE9DC] hover:bg-[#1B2F32] text-sm font-songti font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0"
            >
              <Home className="w-4 h-4 text-[#C9AE7E]" />
              <span className="hidden lg:inline">{isEn ? 'Menu' : '主界面'}</span>
            </button>

            <span className="h-4 w-px bg-[#365054] shrink-0" />

            {practice ? <span className="px-2 py-1 bg-[#8e1b16] rounded text-sm font-bold">
              {isEn ? `Training · ${practice.lesson}/3` : `训练场 · 第 ${practice.lesson}/3 局`}
            </span> : <>
            <div className="px-0.5 sm:px-1 flex items-center gap-1.5 shrink-0">
              <span className="px-1.5 sm:px-2 py-0.5 rounded bg-[#8E1B16] border border-[#DFBE8F]/55 text-[#F7F2E7] font-num font-bold text-xs sm:text-sm tracking-wide whitespace-nowrap shrink-0 shadow-sm">
                <span className="sm:hidden">
                  S{state.stage}·{state.subturn}/3
                </span>
                <span className="hidden sm:inline">
                  {isEn
                    ? `S${state.stage}·T${state.subturn}/3`
                    : `阶段${state.stage}·第${state.subturn}/3回合`}
                </span>
              </span>
              <span className="hidden sm:inline font-num font-bold text-xs sm:text-sm text-[#D8C194] whitespace-nowrap shrink-0">
                {getCountryScenario(state.country)?.code} · {state.turnYearLabel}
              </span>
            </div>

            <span className="h-4 w-px bg-[#365054] shrink-0" />

            </>}
            {/* Re-open Subturn Historical Briefing */}
            <button
              type="button"
              onClick={onOpenBriefing}
              data-testid="btn-open-briefing"
              title={practice ? (isEn ? 'Replay tour' : '重看引导') : (isEn ? 'Historical Briefing' : '查看本回合历史简报')}
              className="ekon-btn-subtle p-1.5 sm:px-2 sm:py-1 rounded text-xs sm:text-sm font-songti font-bold text-[#EFE9DC] hover:bg-[#1B2F32] flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0"
            >
              <FileText className="w-4 h-4 text-[#C9AE7E]" />
              <span className={practice ? '' : 'hidden xl:inline'}>{practice ? (isEn ? 'Tour' : '重看引导') : (isEn ? 'Briefing' : '简报')}</span>
            </button>

            {/* Language Toggle */}
            <button
              type="button"
              onClick={onToggleLang}
              data-testid="btn-toggle-lang"
              className="ekon-btn-subtle px-1.5 sm:px-2 py-1 rounded text-xs sm:text-sm font-times font-bold text-[#EFE9DC] hover:bg-[#1B2F32] flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0"
            >
              <Languages className="w-4 h-4 text-[#C9AE7E] hidden sm:block" />
              <span>{isEn ? 'EN' : '中文'}</span>
            </button>

            {/* Audio Tier Toggle */}
            <button
              type="button"
              onClick={onCycleAudio}
              data-testid="btn-toggle-audio"
              title={`Audio: ${audioTier}`}
              aria-label={`Audio: ${audioTier}`}
              className="ekon-btn-subtle p-1.5 sm:px-2 sm:py-1 rounded text-xs sm:text-sm font-times font-bold text-[#EFE9DC] hover:bg-[#1B2F32] flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0"
            >
              <AudioIcon
                className={`w-4 h-4 ${audioTier === 'MUTE' ? 'text-[#D64940]' : 'text-[#C9AE7E]'}`}
              />
              <span className="hidden 2xl:inline">{audioTier}</span>
            </button>

            <button
              type="button"
              onClick={onToggleSpeed}
              data-testid="btn-toggle-speed"
              title={isEn ? 'Animation Speed (1x / 2x)' : '动画速度（1x / 2x）'}
              className={`ekon-btn-subtle px-1.5 sm:px-2 py-1 rounded text-xs sm:text-sm font-num font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0 ${
                sequencerSpeed === 2
                  ? 'bg-[#EFE9DC] text-[#0E1A18]'
                  : 'text-[#DDD5C5] hover:bg-[#1B2F32]'
              }`}
            >
              <Gauge className="w-3.5 h-3.5 sm:w-4 sm:h-4 hidden sm:block" />
              <span>{sequencerSpeed}x</span>
            </button>
            {/* Reset Stage */}
            <button
              type="button"
              onClick={onResetStage}
              data-testid="btn-reset-stage"
              title={isEn ? 'Reset Stage (R)' : '重开本阶段 (R)'}
              className="ekon-btn-subtle p-1.5 sm:px-2 sm:py-1 rounded text-xs sm:text-sm font-songti font-bold text-[#F2D5D2] hover:bg-[#3A1715] flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0"
            >
              <RotateCcw className="w-4 h-4 text-[#DC5E55]" />
              <span className="hidden lg:inline">{isEn ? 'Reset' : '重开'}</span>
            </button>
          </div>

          {/* Top-Right Self-Explanatory Crisis Status Crest + Settings Trigger */}
          <div className="pointer-events-auto self-start md:self-auto flex items-center gap-1.5 max-w-full shrink-0">
            <div className="max-w-full shrink-0" data-testid="hud-boss-bar">
              <div className="px-2.5 sm:px-3 py-1.5 rounded bg-[#0F1B1D] border border-[#9A7D52]/70 shadow-[0_8px_22px_rgba(0,0,0,0.72)] flex items-center gap-2 sm:gap-3 max-w-full overflow-hidden">
                <div className="text-left md:text-right min-w-0">
                  <div className="font-songti font-bold text-xs sm:text-base text-[#EFE9DC] leading-tight truncate">
                    {isEn ? state.boss.name.en : state.boss.name.zh}
                  </div>
                  <div className="text-[11px] sm:text-xs font-songti text-[#D4CEC0] whitespace-nowrap mt-0.5">
                    <span className="hidden sm:inline">
                      {isBossShattered
                        ? isEn
                          ? 'Crisis Shattered · P = 0'
                          : '危机已击溃 · P = 0'
                        : bossDmg > 0
                          ? isEn
                            ? `Turn-end -${bossDmg} ${state.boss.targetStat}`
                            : `回合末 -${bossDmg} ${targetStatZh}`
                          : isEn
                            ? 'Dealer · P=0 Shatters'
                            : '敌方牌手 · P=0 立即击溃'}
                    </span>
                    {advanced && <><span className="hidden sm:inline mx-1.5 opacity-40">|</span>
                    <span className={thresholdColorClass}>
                      {isEn
                        ? `Contain ≤${threshold.targetP} · Collapse >${threshold.maxControlP}`
                        : `化解 ≤${threshold.targetP} · 失控 >${threshold.maxControlP}`}
                    </span></>}
                  </div>
                </div>

                {advanced && <div
                  className={`px-2 sm:px-2.5 py-1 rounded border flex items-baseline gap-1.5 shrink-0 ${
                    isBossShattered
                      ? 'bg-[#123327] border-[#DFC17E] text-[#F7EBC6]'
                      : threshold.status === 'uncontrolled'
                        ? 'bg-[#8E1B16] border-[#E88A80] text-[#FFF7E6] alarm-pulse'
                        : 'bg-[#2A1413] border-[#9A7D52] text-[#EFE9DC]'
                  }`}
                >
                  <span className="font-songti text-[11px] sm:text-xs font-bold opacity-90 whitespace-nowrap">
                    {isBossShattered ? (isEn ? 'Shattered' : '已击溃') : isEn ? 'Pressure' : '危机压力'}
                  </span>
                  <OdometerNumber
                    value={String(Math.max(0, state.boss.power))}
                    className="font-bold text-base sm:text-xl leading-none"
                  />
                </div>}

                {taunted && (
                  <span
                    title={
                      isEn
                        ? 'Clear the Taunt enemy card before reducing Crisis Pressure directly'
                        : '须先清除带「嘲讽」的敌方牌，方可直接降低危机压力'
                    }
                    className="px-1.5 sm:px-2 py-0.5 rounded bg-[#4D1613] border border-[#D46B62] text-[#F5DDD9] font-songti text-[11px] sm:text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-[#E87A70]" />
                    <span>{isEn ? 'TAUNTED' : '受嘲讽阻挡'}</span>
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenSettings}
              data-testid="btn-open-settings"
              title={isEn ? 'Settings' : '系统设置'}
              aria-label={isEn ? 'Settings' : '系统设置'}
              className="ekon-btn relative px-2.5 sm:px-3 py-2 rounded ekon-hud-plaque hover:border-[#D4BA8B] text-[#EFE9DC] font-songti font-bold text-xs sm:text-sm flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 self-stretch"
            >
              <BrassCornerFiligree />
              <Settings className="w-4 h-4 text-[#C9AE7E] shrink-0" />
              <span className="hidden xl:inline">{isEn ? 'Settings' : '设置'}</span>
            </button>
          </div>
        </div>

        {/* Row 2: Left 3-Way Camera Control + Right Compact Next-Wave Enemy Preview */}
        {!practice?.guiding && !showTargetingBanner && !showUndoBanner && (
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="pointer-events-auto flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label={isEn ? 'Camera View Switcher' : '桌面镜头视角切换'}
                data-testid="btn-toggle-camera"
                data-active-camera={cameraMode}
                className={`relative grid p-1 rounded ekon-hud-plaque ${
                  cameraOptions.length === 4 ? 'grid-cols-4' : 'grid-cols-3'
                }`}
              >
                <BrassCornerFiligree />
                {/* Non-Jelly Flat-Slide Active Highlight Pill */}
                {activeCameraIdx >= 0 && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute top-1 bottom-1 left-1 rounded-sm transition-transform duration-200 ease-out will-change-transform ${
                      cameraMode === 'tabletop'
                        ? 'bg-[#8E1B16]'
                        : cameraMode === 'statues'
                          ? 'bg-[#A68857]'
                          : cameraMode === 'enemy_hq'
                            ? 'bg-[#7E241C]'
                            : 'bg-[#EFE9DC]'
                    }`}
                    style={{
                      width: `calc((100% - 8px) / ${cameraOptions.length})`,
                      transform: `translateX(${activeCameraIdx * 100}%)`,
                    }}
                  />
                )}

                {cameraOptions.map((opt) => {
                  const isActive = cameraMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isAnimating}
                      onClick={() => onSelectCameraMode(opt.id)}
                      data-testid={`btn-camera-${opt.id}`}
                      aria-pressed={isActive}
                      className={`ekon-btn-subtle relative z-10 px-2 sm:px-3 py-1 rounded-sm font-songti font-bold text-xs sm:text-sm flex items-center justify-center gap-1 whitespace-nowrap disabled:opacity-55 cursor-pointer ${
                        isActive
                          ? opt.id === 'tabletop' || opt.id === 'enemy_hq'
                            ? 'text-[#F7F2E7]'
                            : 'text-[#0E1A18]'
                          : 'text-[#C8D2CF] hover:text-[#F5EFE2]'
                      }`}
                    >
                      {opt.icon}
                      <span>{isEn ? opt.labelEn : opt.labelZh}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {!practice && nextWave.length > 0 && state.phase === 'PLAYER_ACTION' && (
              <div
                data-testid="hud-next-wave"
                className="pointer-events-auto relative px-2.5 py-1 rounded ekon-hud-plaque flex items-center gap-1.5 max-w-full overflow-x-auto whitespace-nowrap"
              >
                <BrassCornerFiligree />
                <span className="text-[11px] font-songti font-bold text-[#CBB286] shrink-0">
                  {isEn ? `Next Wave (T${nextWave[0].nextSubturn}):` : `下波增援（第${nextWave[0].nextSubturn}回合）：`}
                </span>
                {nextWave.map((item, idx) => (
                  <button
                    key={`${item.cardId}-${idx}`}
                    type="button"
                    onMouseEnter={() => onInspectBoardCard?.(item.cardId, null)}
                    onMouseLeave={() => onInspectBoardCard?.(null, null)}
                    onFocus={() => onInspectBoardCard?.(item.cardId, null)}
                    onBlur={() => onInspectBoardCard?.(null, null)}
                    onClick={() => {
                      if (!isAnimating && advanced && cameraMode !== 'enemy_hq') {
                        onSelectCameraMode('enemy_hq');
                      }
                    }}
                    data-testid={`next-wave-chip-${item.cardId}`}
                    className="px-1.5 py-0.5 rounded-sm bg-[#2D1211] hover:bg-[#491917] border border-[#9E5248]/80 text-[#F5E6DE] text-[11px] font-songti font-bold flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                  >
                    <span className="px-1 py-0 rounded-sm bg-[#5B1A16] text-[10px] text-[#F2C7A4]">
                      {isEn ? item.roleBadge.en : item.roleBadge.zh}
                    </span>
                    <span>{isEn ? item.name.en : item.name.zh}</span>
                    <span className="font-num text-[#DFC17E]">{item.hp}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Row 2 (Centered Ultra-Compact Single-Line): Targeting Banner — NEVER obstructs upper enemy row */}
        {showTargetingBanner && selectedInst && selectedValidation && (
          <div
            className="pointer-events-auto self-center px-3 py-1 rounded bg-[#0F1B1D] border border-[#9A7D52] text-[#EFE9DC] shadow-[0_12px_28px_rgba(0,0,0,0.84)] flex flex-nowrap items-center gap-1.5 max-w-[94vw] overflow-x-auto whitespace-nowrap"
            data-testid="targeting-banner"
          >
            <Target className="w-4 h-4 text-[#CBB286] shrink-0" />
            <span className="text-xs sm:text-[13px] font-songti font-bold shrink-0">
              {isEn
                ? `Target · ${CARD_CATALOG[selectedInst.cardId].name.en}:`
                : `选目标「${CARD_CATALOG[selectedInst.cardId].name.zh}」：`}
            </span>

            {selectedValidation.canTargetBoss && (
              <button
                type="button"
                onClick={onTargetBoss}
                data-testid="quick-target-boss"
                className="ekon-btn px-2 py-0.5 rounded bg-[#8E1B16] hover:bg-[#A8201A] border border-[#D48A7E]/60 text-[#F7F2E7] text-xs font-songti font-bold cursor-pointer shrink-0"
              >
                {isEn ? 'Reduce Crisis Pressure' : '降低危机压力'}
              </button>
            )}

            {selectedValidation.validEnemyTargetIds.map((id) => {
              const m = state.enemyMinions.find((e) => e.instanceId === id);
              if (!m || m.incapacitated) return null;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onTargetEnemy(id)}
                  data-testid={`quick-target-enemy-${m.cardId}`}
                  className="ekon-btn px-2 py-0.5 rounded bg-[#5E1A16] hover:bg-[#7A221D] border border-[#9A7D52] text-[#F5EFE2] text-xs font-songti font-bold cursor-pointer shrink-0"
                >
                  {isEn ? m.name.en : m.name.zh} ({m.hp})
                </button>
              );
            })}

            {selectedValidation.validShieldTargetIds.map((id) => {
              const m = state.playerMinions.find((p) => p.instanceId === id);
              if (!m) return null;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onTargetShield(id)}
                  data-testid={`quick-target-shield-${m.cardId}`}
                  className="ekon-btn px-2 py-0.5 rounded bg-[#183856] hover:bg-[#204B73] border border-[#9A7D52] text-[#F5EFE2] text-xs font-songti font-bold cursor-pointer shrink-0"
                >
                  {isEn ? m.name.en : m.name.zh} ({m.hp})
                </button>
              );
            })}

            <button
              type="button"
              onClick={onCancelSelection}
              data-testid="btn-cancel-targeting"
              className="ekon-btn-subtle ml-1 px-2 py-0.5 rounded bg-[#1A2B2E] hover:bg-[#253D42] text-xs font-songti font-bold flex items-center gap-1 cursor-pointer shrink-0"
              title="Cancel (Esc)"
            >
              <X className="w-3.5 h-3.5" />
              <span>{isEn ? 'Cancel' : '取消'}</span>
            </button>
          </div>
        )}

        {/* Row 2 (Centered Ultra-Compact Single-Line): Undo Policy Selection Banner */}
        {showUndoBanner && (
          <div
            className="pointer-events-auto self-center px-3 py-1 rounded bg-[#0F1B1D] border border-[#C8AA7A] text-[#EFE9DC] shadow-[0_12px_28px_rgba(0,0,0,0.84)] flex flex-nowrap items-center gap-1.5 max-w-[94vw] overflow-x-auto whitespace-nowrap"
            data-testid="undo-banner"
          >
            <Undo2 className="w-4 h-4 text-[#DFB96B] shrink-0" />
            <span className="text-xs sm:text-[13px] font-songti font-bold text-[#F5E6C8] shrink-0">
              {isEn
                ? 'Choose a card played this turn to retract (or click highlighted cards on the ledger/board):'
                : '请选择要撤回的本回合卡牌（可直接点击右侧羊皮纸或桌面高亮牌）：'}
            </span>

            {undoableCards.length === 0 ? (
              <span className="text-xs font-songti text-[#A3B6B3] shrink-0">
                {isEn ? 'No cards eligible for undo this turn' : '本回合暂无可撤回的卡牌'}
              </span>
            ) : (
              undoableCards.map((item) => {
                const def = CARD_CATALOG[item.cardId];
                const label = def ? (isEn ? def.name.en : def.name.zh) : item.cardId;
                return (
                  <button
                    key={item.playId}
                    type="button"
                    onClick={() => onSelectUndoPolicy?.(item.playId)}
                    data-testid={`quick-undo-policy-${item.cardId}`}
                    data-play-id={item.playId}
                    className={`ekon-btn px-2 py-0.5 rounded border text-xs font-songti font-bold cursor-pointer shrink-0 flex items-center gap-1 ${
                      item.isRegime
                        ? 'bg-[#1A3047] hover:bg-[#23415F] border-[#C4A675] text-[#F5EFE2]'
                        : item.isUnit
                          ? 'bg-[#18382F] hover:bg-[#224E41] border-[#C4A675] text-[#F5EFE2]'
                          : 'bg-[#5E1A16] hover:bg-[#7A221D] border-[#C8AA7A] text-[#F7F1E5]'
                    }`}
                  >
                    <span>{label}</span>
                    {item.isRegime && (
                      <span className="px-1 py-0 rounded-sm bg-black/35 text-[10px] text-[#DFC592]">
                        {isEn ? 'Regime' : '体制'}
                      </span>
                    )}
                    {item.isUnit && (
                      <span className="px-1 py-0 rounded-sm bg-black/35 text-[10px] text-[#B8E0C8]">
                        {isEn ? 'Unit' : '机构'}
                      </span>
                    )}
                  </button>
                );
              })
            )}

            <button
              type="button"
              onClick={onCancelUndo}
              data-testid="btn-cancel-undo"
              className="ekon-btn-subtle ml-1 px-2 py-0.5 rounded bg-[#1A2B2E] hover:bg-[#253D42] text-xs font-songti font-bold flex items-center gap-1 cursor-pointer shrink-0"
              title="Cancel (Esc)"
            >
              <X className="w-3.5 h-3.5" />
              <span>{isEn ? 'Cancel' : '取消'}</span>
            </button>
          </div>
        )}
      </div>

      {activeEnemySpotlight && (
        <button
          type="button"
          data-testid="dismiss-enemy-spotlight"
          data-spotlight-index={spotlightIndex}
          data-spotlight-total={spotlightTotal}
          className="pointer-events-auto fixed inset-0 z-[35] cursor-pointer bg-transparent"
          onClick={onDismissSpotlight}
        >
          <span className="absolute bottom-[6%] left-1/2 -translate-x-1/2 whitespace-nowrap rounded border border-[#967a52] bg-[#142426] px-4 py-2 text-[#efdfbd] font-songti text-sm shadow-lg flex items-center gap-2.5">
            {hasMultiSpotlight && (
              <span
                data-testid="enemy-spotlight-progress"
                className="px-1.5 py-0.5 rounded-sm bg-[#3A1412] border border-[#C84A3E]/85 text-[#F9E7DF] font-num font-bold text-xs leading-none"
              >
                {spotlightIndex} / {spotlightTotal}
              </span>
            )}
            <span>
              {spotlightHasNext
                ? isEn
                  ? 'Click for next · 2s'
                  : '点击查看下一张 · 2 秒后自动切换'
                : isEn
                  ? 'Click to continue · 2s'
                  : '点击继续 · 2 秒后自动继续'}
            </span>
          </span>
        </button>
      )}
      {/* ENLARGED, CENTER-PAIRED V3.5 BORDERLESS CARD INSPECTOR */}
      <CardInspectorLeft
        key={activeEnemySpotlight ? `spotlight-${activeEnemySpotlight.nonce}` : 'inspector'}
        cardId={inspectCardId}
        hidden={!activeEnemySpotlight && suppressInspectorForSelection}
        practiceFace={inspectCardId ? practice?.faces[inspectCardId] : undefined}
        lang={lang}
        validation={!activeEnemySpotlight && activeHandInst ? activeValidation : null}
        liveHp={inspectedLiveHp}
        liveIncapacitated={Boolean(!activeEnemySpotlight && inspectedLiveMinion?.incapacitated)}
        liveMinion={activeEnemySpotlight ? null : inspectedLiveMinion}
        liveOngoing={activeEnemySpotlight ? null : inspectedLiveOngoing}
        upcomingBadge={activeEnemySpotlight ? null : upcomingBadge}
        spotlightMode={Boolean(activeEnemySpotlight)}
        spotlightHeader={spotlightHeader}
        spotlightNotice={spotlightNotice}
        apOpen={activeEnemySpotlight ? false : apClipboardOpen}
        pairAligned={activeEnemySpotlight ? false : pairAligned}
        tabletopBoardInspect={isTabletopBoardInspect}
        tabletopDockEdge={tabletopDockEdge}
        hasApPullTab={!practice && Boolean(onToggleApClipboard)}
        recommendedChartTab={
          !activeEnemySpotlight && activeHandInst
            ? activeValidation?.recommendedChartTab ?? null
            : null
        }
        hasActivePreview={activeEnemySpotlight ? false : hasActiveApPreview}
        paused={paused}
        reducedMotion={reducedMotion}
        interactive={
          !activeEnemySpotlight &&
          !practice &&
          !selectedCardUid &&
          !isAnimating &&
          !isTabletopBoardInspect
        }
        onToggleApClipboard={
          activeEnemySpotlight || practice || isTabletopBoardInspect
            ? undefined
            : onToggleApClipboard
        }
        onInspectorPointerEnter={
          activeEnemySpotlight || practice || isTabletopBoardInspect
            ? undefined
            : onInspectorPointerEnter
        }
        onInspectorPointerLeave={
          activeEnemySpotlight || practice || isTabletopBoardInspect
            ? undefined
            : onInspectorPointerLeave
        }
      />

      {/* PADLOCK REJECT-LOCK SHAKE FEEDBACK BANNER (<=175ms shake when clicking locked card) */}
      {lockedRejectFeedback && (
        <div
          key={lockedRejectFeedback.nonce}
          data-testid="padlock-reject-badge"
          className="pointer-events-none fixed bottom-[92px] left-1/2 -translate-x-1/2 z-30 animate-padlock-shake px-4 py-2.5 rounded bg-[#2B100E] border-2 border-[#C9483E] text-[#F8E4E0] shadow-[0_14px_36px_rgba(0,0,0,0.88)] flex items-center gap-2.5 max-w-[90vw]"
        >
          <Lock className="w-5 h-5 text-[#F07C73] shrink-0" />
          <div className="font-songti text-sm sm:text-base font-bold leading-snug">
            <span className="text-[#F5D3A1] mr-1.5">「{lockedRejectFeedback.cardTitle}」</span>
            <span>{lockedRejectFeedback.reason}</span>
          </div>
        </div>
      )}

      {/* BOTTOM-LEFT MUSEUM-ARCHIVAL NATIONAL PILLARS LEDGER WITH ENGRAVED MICRO-GAUGE BARS */}
      <div
        className="fixed bottom-2 inset-x-2 sm:inset-x-auto sm:bottom-3 sm:left-3 flex items-center justify-between sm:justify-start gap-2.5 sm:gap-3.5 px-3.5 sm:px-4 py-2 rounded ekon-hud-plaque text-[#EFE9DC]"
        data-testid="hud-vital-tags"
      >
        <BrassCornerFiligree />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-4 right-4 h-[1.5px] bg-gradient-to-r from-transparent via-[#D4BA8B]/75 to-transparent"
        />
        {(
          [
            {
              key: 'CT' as const,
              labelFull: isEn ? 'Inflation (CT)' : '通胀控制（CT）',
              labelShort: isEn ? 'CT' : '通胀 CT',
              val: state.stats.CT,
              color: 'text-[#E7C983]',
              Icon: Flame,
              sub: `π ${state.macro.inflationPct.toFixed(0)}%`,
            },
            {
              key: 'FS' as const,
              labelFull: isEn ? 'Stability (FS)' : '金融稳定（FS）',
              labelShort: isEn ? 'FS' : '金融 FS',
              val: state.stats.FS,
              color: 'text-[#89C3EE]',
              Icon: Shield,
              sub: `RR ${state.macro.reserveRatioPct.toFixed(0)}%`,
            },
            {
              key: 'RO' as const,
              labelFull: isEn ? 'Output (RO)' : '实体产出（RO）',
              labelShort: isEn ? 'RO' : '实体 RO',
              val: state.stats.RO,
              color: 'text-[#E8A176]',
              Icon: Factory,
              sub: `GDP ${state.macro.gdpGrowthPct >= 0 ? '+' : ''}${state.macro.gdpGrowthPct.toFixed(1)}%`,
            },
          ] as const
        ).filter(item => !practice || practice.visibleStats.includes(item.key)).map((item, idx) => {
          const cost = costPreview[item.key] ?? 0;
          const incDmg = projectedDmg[item.key] ?? 0;
          const pct = Math.max(0, Math.min(100, item.val));
          const previewDrop = cost > 0 ? cost : incDmg;
          const afterPct = Math.max(0, Math.min(100, item.val - previewDrop));
          const levelColor = vitalColor(item.val);
          const PillarIcon = item.Icon;
          return (
            <React.Fragment key={item.key}>
              {idx > 0 && (
                <span
                  aria-hidden="true"
                  className="h-7 w-px bg-gradient-to-b from-transparent via-[#9A7D52]/55 to-transparent shrink-0"
                />
              )}
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <PillarIcon className={`w-3.5 h-3.5 shrink-0 ${item.color} opacity-90`} />
                  <span className="hidden lg:inline font-songti font-bold text-xs text-[#D2DBD8] whitespace-nowrap">
                    {item.labelFull}
                  </span>
                  <span className="lg:hidden font-songti font-bold text-xs text-[#D2DBD8] whitespace-nowrap">
                    {item.labelShort}
                  </span>
                  <strong
                    className="font-num font-bold text-lg sm:text-xl leading-none transition-colors"
                    style={{color: levelColor}}
                  >
                    <OdometerNumber value={String(item.val)} />
                  </strong>
                  <span className="hidden xl:inline font-num text-xs text-[#A3B6B3] ml-0.5 whitespace-nowrap">
                    {practice ? '' : item.sub}
                  </span>
                  {cost > 0 && (
                    <span className="px-1.5 py-0.5 rounded-sm bg-[#8E1B16] border border-[#E28F85]/55 text-[#F7F2E7] font-num font-bold text-xs leading-none">
                      -{cost}
                    </span>
                  )}
                  {cost === 0 && incDmg > 0 && (
                    <span
                      className="px-1.5 py-0.5 rounded-sm bg-[#3A1614] border border-[#C4443A]/80 text-[#F5BEB8] font-num font-bold text-xs leading-none"
                      title={isEn ? 'Projected turn-end damage' : '本回合末预计扣减'}
                    >
                      -{incDmg}
                    </span>
                  )}
                </div>

                {/* Engraved Sovereign-Bond Micro-Gauge Bar beneath each Pillar Readout */}
                <div
                  aria-hidden="true"
                  data-testid={`pillar-microbar-${item.key}`}
                  className="relative h-[4px] w-full min-w-[82px] rounded-full bg-[#091214] border border-[#2B4044] overflow-hidden"
                >
                  <div
                    className="h-full rounded-full transition-all duration-700 ease-out"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: levelColor,
                    }}
                  />
                  {previewDrop > 0 && (
                    <div
                      className="absolute top-0 bottom-0 bg-[#E04338]/85"
                      style={{
                        left: `${afterPct}%`,
                        width: `${Math.max(0, pct - afterPct)}%`,
                      }}
                    />
                  )}
                </div>
              </div>
            </React.Fragment>
          );
        })}
      </div>

      {/* BOTTOM-RIGHT PERSISTENT 4-LAMP QUOTA CLUSTER + END TURN LEVER */}
      <div className="pointer-events-auto fixed bottom-[56px] right-2 sm:bottom-3 sm:right-3 z-20 flex flex-col items-end gap-1.5">
        {isAnimating && !activeEnemySpotlight && (
          <button
            type="button"
            onClick={onSkipAnimation}
            data-testid="btn-skip-anim"
            className="ekon-btn px-3 py-1 rounded bg-[#142426] border border-[#9A7D52] text-[#EFE9DC] hover:bg-[#1E3437] text-xs sm:text-sm font-songti font-bold flex items-center gap-1.5 shadow-lg cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5 text-[#B5986A]" />
            <span>{isEn ? 'Skip Animation' : '跳过动画'}</span>
          </button>
        )}

        {!practice &&
          onClickUndoCard &&
          effectiveUndoableCount > 0 &&
          !undoSelecting &&
          !isAnimating && (
            <button
              type="button"
              onClick={onClickUndoCard}
              data-testid="btn-hud-undo"
              title={isEn ? 'Retract a played policy card (Z)' : '撤回本回合已出政策牌 (Z)'}
              className="ekon-btn relative px-3 py-1 rounded ekon-hud-plaque hover:border-[#D4BA8B] text-[#EFE9DC] hover:bg-[#192D30] text-xs sm:text-sm font-songti font-bold flex items-center gap-1.5 shadow-lg cursor-pointer"
            >
              <BrassCornerFiligree />
              <Undo2 className="w-3.5 h-3.5 text-[#DFC17E] shrink-0" />
              <span>{isEn ? 'Undo' : '撤回'}</span>
              <span className="px-1.5 py-0.5 rounded-sm bg-[#1F493A] border border-[#C4A675]/75 text-[#F7E7B8] font-num font-bold text-[11px] leading-none">
                {effectiveUndoableCount}
              </span>
            </button>
          )}

        {(state.turnWards?.halvePierce || state.turnWards?.halveBankRun) && !isAnimating && (
          <div
            data-testid="hud-turn-wards"
            className="flex items-center gap-1.5 text-[11px] font-songti font-bold text-[#DCE8F2]"
          >
            {state.turnWards?.halvePierce && (
              <span className="px-2 py-0.5 rounded bg-[#142B3E] border border-[#84BEEA]/75 flex items-center gap-1">
                <Shield className="w-3 h-3 text-[#84BEEA]" />
                <span>{isEn ? 'Direct -50%' : '直击减半'}</span>
              </span>
            )}
            {state.turnWards?.halveBankRun && (
              <span className="px-2 py-0.5 rounded bg-[#142B3E] border border-[#84BEEA]/75 flex items-center gap-1">
                <Shield className="w-3 h-3 text-[#84BEEA]" />
                <span>{isEn ? 'Bank Run -50%' : '挤兑减半'}</span>
              </span>
            )}
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1.5 sm:gap-2.5">
          {/* Unmistakable 4-Lamp Turn Quota Display */}
          <div
            className="relative px-3 py-2 rounded ekon-hud-plaque flex items-center gap-2.5 font-songti text-xs sm:text-sm font-bold text-[#EFE9DC]"
            data-testid="hud-quota-bar"
            data-total-quota={totalQuotaLeft}
            title={!advanced ? (isEn ? '3 Policy Actions' : '3 次政策行动') :
              isEn
                ? '1 Unit Action & 3 Policy Actions per turn; lethal overkill splashes into Crisis Pressure P.'
                : '每回合 1 次机构行动与 3 次政策行动；击倒敌方溢出伤害溅射危机压力 P'
            }
          >
            <BrassCornerFiligree />
            {advanced && <><span className="flex items-center gap-1.5">
              <span
                className={`w-3.5 h-3.5 rounded-full border border-[#9A7D52] ${
                  state.minionPlaysLeft > 0
                    ? 'bg-[#6FA8DC] shadow-[0_0_8px_#6FA8DC]'
                    : 'bg-[#1A2629]'
                }`}
              />
              <span className="hidden sm:inline">{isEn ? 'Unit' : '机构'}</span>
            </span>
            <span className="h-4 w-px bg-[#2C4245]" /></>}
            <span className="flex items-center gap-1.5">
              <span className="hidden sm:inline">{isEn ? 'Policy' : '政策'}</span>
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className={`w-3.5 h-3.5 rounded-full border border-[#9A7D52] ${
                    i < state.policyPlaysLeft
                      ? 'bg-[#DFAF5C] shadow-[0_0_8px_#DFAF5C]'
                      : 'bg-[#1A2629]'
                  }`}
                />
              ))}
            </span>
            <span className="font-num font-bold text-sm text-[#CBB286] pl-0.5">
              {totalQuotaLeft}/{advanced ? 4 : 3}
            </span>
          </div>

          {/* Sovereign Crimson SETTLE Button (Hold-to-Publish ONLY when lethal danger!) */}
          {isLethalEndTurn ? (
            <HoldConfirmButton
              onConfirm={onEndTurn}
              holdDurationMs={650}
              disabled={state.phase !== 'PLAYER_ACTION' || practice?.guiding || isAnimating}
              testId="btn-end-turn"
              title={
                isEn
                  ? 'Press and hold to confirm ending this turn.'
                  : '请长按确认结束本回合'
              }
              fillClassName="bg-[#D93829]/60"
              className="ekon-btn px-5 py-2.5 rounded bg-[#6E120E] hover:bg-[#8A1812] border-2 border-[#E88A80] text-[#FFF7E6] shadow-[0_10px_28px_rgba(0,0,0,0.85)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <AlertTriangle className="w-4 h-4 text-[#F5D3A1] shrink-0" />
              <span className="font-songti font-bold text-sm sm:text-base tracking-[0.08em]">
                {isEn ? 'HOLD TO END' : '长按确认结束'}
              </span>
            </HoldConfirmButton>
          ) : (
            <button
              type="button"
              onClick={onEndTurn}
              disabled={state.phase !== 'PLAYER_ACTION' || practice?.guiding || isAnimating}
              data-testid="btn-end-turn"
              className="ekon-btn px-5 py-2.5 rounded bg-[#8E1B16] hover:bg-[#A8201A] border border-[#D4958A]/65 text-[#F7F2E7] shadow-[0_10px_26px_rgba(0,0,0,0.82)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer flex items-center gap-2"
            >
              <span className="font-songti font-bold text-base sm:text-lg tracking-[0.12em]">
                {isAnimating
                  ? isEn
                    ? 'SETTLING...'
                    : '结算中...'
                  : isEn
                    ? 'SETTLE'
                    : '结算'}
              </span>
              <FastForward className="w-4 h-4 text-[#EFE9DC]" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
