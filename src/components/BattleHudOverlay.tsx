import React from 'react';
import {
  ShieldAlert,
  Triangle,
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
} from 'lucide-react';
import type {
  CardId,
  GameState,
  LanguageMode,
  PlayValidation,
} from '../engine/types';
import { CARD_CATALOG } from '../engine/cards';
import { getEffectiveBossDamage, hasEnemyTaunt, isTrinityBreached } from '../engine/reducer';
import type { AudioMode } from '../audio/AudioDirector';
import type { ManualCameraView } from '../sequencer';
import { CardInspectorLeft } from './CardInspectorLeft';
import { OdometerNumber } from './OdometerNumber';
import { HoldConfirmButton } from './HoldConfirmButton';

export type BattleCameraView = ManualCameraView;

export interface LockedRejectFeedback {
  nonce: number;
  cardTitle: string;
  reason: string;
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
  state: GameState;
  lang: LanguageMode;
  audioTier: AudioMode;
  cameraMode: ManualCameraView;
  isAnimating: boolean;
  sequencerSpeed: 1 | 2;
  hoveredCardUid: string | null;
  selectedCardUid: string | null;
  inspectedBoardCardId: CardId | null;
  validations: Record<string, PlayValidation>;
  apClipboardOpen?: boolean;
  pairAligned?: boolean;
  hasActiveApPreview?: boolean;
  paused?: boolean;
  reducedMotion?: boolean;
  lockedRejectFeedback?: LockedRejectFeedback | null;
  onReturnHome: () => void;
  onOpenBriefing: () => void;
  onOpenSettings: () => void;
  onToggleLang: () => void;
  onCycleAudio: () => void;
  onSelectCameraMode: (next: ManualCameraView) => void;
  onToggleTrinityView: () => void;
  onToggleSpeed: () => void;
  onSkipAnimation: () => void;
  onResetStage: () => void;
  onEndTurn: () => void;
  onCancelSelection: () => void;
  onTargetEnemy: (instanceId: string) => void;
  onTargetBoss: () => void;
  onTargetShield: (instanceId: string) => void;
}

/**
 * V3.4 EKON Dignified Non-Reflow Battle HUD Overlay:
 * - ZERO glassmorphism (`backdrop-blur`), solid matte Deep Vault Emerald / Prussian-Blue panels
 * - 3-way Non-Jelly Segmented Control (`整体检视` / `落实牌桌` / `雕像特写`) + Trinity Close-Up toggle
 * - Mechanical OdometerNumber on Crisis Pressure & CT/FS/RO gauges
 * - Padlock Reject-Lock Shake plaque on blocked card clicks
 * - Hold-to-Publish confirmation strictly on lethal-danger END TURN (normal turns stay instant 1-click!)
 */
export const BattleHudOverlay: React.FC<BattleHudOverlayProps> = ({
  state,
  lang,
  audioTier,
  cameraMode,
  isAnimating,
  sequencerSpeed,
  hoveredCardUid,
  selectedCardUid,
  inspectedBoardCardId,
  validations,
  apClipboardOpen = false,
  pairAligned = false,
  hasActiveApPreview = false,
  paused = false,
  reducedMotion = false,
  lockedRejectFeedback = null,
  onReturnHome,
  onOpenBriefing,
  onOpenSettings,
  onToggleLang,
  onCycleAudio,
  onSelectCameraMode,
  onToggleTrinityView,
  onToggleSpeed,
  onSkipAnimation,
  onResetStage,
  onEndTurn,
  onCancelSelection,
  onTargetEnemy,
  onTargetBoss,
  onTargetShield,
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

  // Hide CardInspectorLeft during Trinity close-up so left half belongs cleanly to 3D TrinityPlaque3D
  const inspectCardId: CardId | null =
    cameraMode === 'trinity' ? null : (activeHandInst?.cardId ?? inspectedBoardCardId);

  const inspectedLiveMinion =
    !activeHandInst && inspectedBoardCardId
      ? state.enemyMinions.find((m) => m.cardId === inspectedBoardCardId) ??
        state.playerMinions.find((m) => m.cardId === inspectedBoardCardId) ??
        null
      : null;

  const upcomingDrop = state.enemyNextAction.upcomingDropCard;
  const upcomingBadge =
    !activeHandInst &&
    inspectedBoardCardId &&
    upcomingDrop &&
    upcomingDrop.cardId === inspectedBoardCardId
      ? isEn
        ? `NEXT TURN DROP · +${upcomingDrop.bossPowerSurge} Pressure (${upcomingDrop.yearLabel})`
        : `下回合拍落预告 · 危机压力 +${upcomingDrop.bossPowerSurge}（${upcomingDrop.yearLabel}）`
      : null;

  const bossDmg = getEffectiveBossDamage(state);
  const taunted = hasEnemyTaunt(state);
  const breached = isTrinityBreached(state.trinity);
  const costPreview = activeValidation?.costPreview ?? {};
  const projectedDmg = state.enemyNextAction.projectedTurnEndNetDamage;
  const threshold = state.enemyNextAction.crisisThreshold;
  const totalQuotaLeft = state.minionPlaysLeft + state.policyPlaysLeft;

  // Hold-to-Publish triggers ONLY when ending turn right now causes lethal defeat
  const isLethalEndTurn =
    state.phase === 'PLAYER_ACTION' &&
    !isAnimating &&
    (state.stats.CT - (projectedDmg.CT ?? 0) <= 0 ||
      state.stats.FS - (projectedDmg.FS ?? 0) <= 0 ||
      state.stats.RO - (projectedDmg.RO ?? 0) <= 0 ||
      (state.subturn === 3 && state.boss.power > state.boss.maxControlP));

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
    id: 'overview' | 'tabletop' | 'statues';
    labelZh: string;
    labelEn: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'overview',
      labelZh: '整体检视',
      labelEn: 'Overview',
      icon: <Eye className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />,
    },
    {
      id: 'tabletop',
      labelZh: '落实牌桌',
      labelEn: 'Tabletop',
      icon: <LayoutGrid className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />,
    },
    {
      id: 'statues',
      labelZh: '雕像特写',
      labelEn: 'Statues',
      icon: <Landmark className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />,
    },
  ];
  const activeCameraIdx = cameraOptions.findIndex((c) => c.id === cameraMode);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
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

            {/* Stage / Turn / Era */}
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
                {state.turnYearLabel}
              </span>
            </div>

            <span className="h-4 w-px bg-[#365054] shrink-0" />

            {/* Re-open Subturn Historical Briefing */}
            <button
              type="button"
              onClick={onOpenBriefing}
              data-testid="btn-open-briefing"
              title={isEn ? 'Historical Briefing' : '查看本回合历史简报'}
              className="ekon-btn-subtle p-1.5 sm:px-2 sm:py-1 rounded text-xs sm:text-sm font-songti font-bold text-[#EFE9DC] hover:bg-[#1B2F32] flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0"
            >
              <FileText className="w-4 h-4 text-[#C9AE7E]" />
              <span className="hidden xl:inline">{isEn ? 'Briefing' : '简报'}</span>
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

            {/* Animation Speed */}
            <button
              type="button"
              onClick={onToggleSpeed}
              data-testid="btn-toggle-speed"
              title={isEn ? 'Animation Speed (1x / 2x)' : '演播节奏（1x / 2x）'}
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
                      {isEn
                        ? `Turn-end -${bossDmg} ${state.boss.targetStat}`
                        : `回合末 -${bossDmg} ${targetStatZh}`}
                    </span>
                    <span className="hidden sm:inline mx-1.5 opacity-40">|</span>
                    <span className={thresholdColorClass}>
                      {isEn
                        ? `Safe ≤${threshold.targetP} · Collapse >${threshold.maxControlP}`
                        : `安全 ≤${threshold.targetP} · 崩盘 >${threshold.maxControlP}`}
                    </span>
                  </div>
                </div>

                <div
                  className={`px-2 sm:px-2.5 py-1 rounded border flex items-baseline gap-1.5 shrink-0 ${
                    threshold.status === 'uncontrolled'
                      ? 'bg-[#8E1B16] border-[#E88A80] text-[#FFF7E6] alarm-pulse'
                      : 'bg-[#2A1413] border-[#9A7D52] text-[#EFE9DC]'
                  }`}
                >
                  <span className="font-songti text-[11px] sm:text-xs font-bold opacity-90 whitespace-nowrap">
                    {isEn ? 'Pressure' : '危机压力'}
                  </span>
                  <OdometerNumber
                    value={String(state.boss.power)}
                    className="font-bold text-base sm:text-xl leading-none"
                  />
                </div>

                {taunted && (
                  <span className="px-1.5 sm:px-2 py-0.5 rounded bg-[#4D1613] border border-[#D46B62] text-[#F5DDD9] font-songti text-[11px] sm:text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0">
                    <ShieldAlert className="w-3.5 h-3.5 text-[#E87A70]" />
                    <span>{isEn ? 'TAUNT' : '嘲讽'}</span>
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

        {/* Row 2 (Left): 3-Way Camera Segmented Control + Museum-Archival Impossible Trinity Emblem */}
        <div className="pointer-events-auto self-start flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label={isEn ? 'Camera View Switcher' : '桌面镜头视角切换'}
            data-testid="btn-toggle-camera"
            data-active-camera={cameraMode}
            className="relative grid grid-cols-3 p-1 rounded ekon-hud-plaque"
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
                      : 'bg-[#EFE9DC]'
                }`}
                style={{
                  width: 'calc((100% - 8px) / 3)',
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
                      ? opt.id === 'tabletop'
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

          {/* Clickable Sovereign-Bond Impossible Trinity Emblem with Live 3-Pip Status Dots */}
          <button
            type="button"
            onClick={onToggleTrinityView}
            disabled={isAnimating}
            data-testid="hud-trinity-pill"
            aria-pressed={cameraMode === 'trinity'}
            className={`ekon-btn relative px-3.5 py-1.5 rounded text-xs sm:text-sm font-songti font-bold flex items-center gap-2 cursor-pointer disabled:opacity-55 ${
              breached || activeValidation?.willTriggerTrinityBreach
                ? 'bg-[#8E1B16] border border-[#E88A80] text-[#FFF7E6] alarm-pulse'
                : cameraMode === 'trinity'
                  ? 'bg-[#EFE9DC] border border-[#C4A675] text-[#0E1A18]'
                  : 'ekon-hud-plaque hover:border-[#D4BA8B] text-[#EFE9DC]'
            }`}
          >
            <BrassCornerFiligree />
            <Triangle
              className={`w-4 h-4 shrink-0 ${
                cameraMode === 'trinity' && !breached ? 'text-[#8E1B16]' : 'text-[#D4BA8B]'
              }`}
            />
            <span>
              {isEn ? 'Impossible Trinity' : '不可能三角'}{' '}
              <strong className="font-num">
                {[
                  state.trinity.fixedFX,
                  state.trinity.freeCapital,
                  state.trinity.independentMP,
                ].filter(Boolean).length}
                /3
              </strong>
            </span>
            <span className="inline-flex items-center gap-1 ml-0.5" aria-hidden="true">
              {[state.trinity.fixedFX, state.trinity.freeCapital, state.trinity.independentMP].map(
                (active, i) => (
                  <span
                    key={i}
                    className={`w-2 h-2 rotate-45 border ${
                      active
                        ? breached
                          ? 'bg-[#FFD6C4] border-[#FFF2EB]'
                          : 'bg-[#DFB96B] border-[#F5E0AE]'
                        : 'bg-[#122024] border-[#596D70]'
                    }`}
                  />
                ),
              )}
            </span>
            {state.trinityBreachStreak > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-black/40 text-[#F2D59B] font-num text-xs">
                L{state.trinityBreachStreak}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* ENLARGED, CENTER-PAIRED V3.5 BORDERLESS CARD INSPECTOR */}
      <CardInspectorLeft
        cardId={inspectCardId}
        lang={lang}
        validation={activeHandInst ? activeValidation : null}
        liveHp={inspectedLiveMinion?.hp ?? null}
        upcomingBadge={upcomingBadge}
        apOpen={apClipboardOpen}
        pairAligned={pairAligned}
        recommendedChartTab={activeHandInst ? activeValidation?.recommendedChartTab ?? null : null}
        hasActivePreview={hasActiveApPreview}
        paused={paused}
        reducedMotion={reducedMotion}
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

      {/* MULTI-TARGET SELECTION BANNER (solid matte, zero blur) */}
      {selectedInst && selectedValidation && (
        <div
          className="pointer-events-auto fixed top-[64px] left-1/2 -translate-x-1/2 px-4 py-2.5 rounded bg-[#0F1B1D] border border-[#9A7D52] text-[#EFE9DC] shadow-[0_18px_40px_rgba(0,0,0,0.88)] flex flex-wrap items-center gap-2.5 max-w-[92vw]"
          data-testid="targeting-banner"
        >
          <Target className="w-5 h-5 text-[#B5986A] shrink-0" />
          <span className="text-base font-songti font-bold">
            {isEn
              ? `Target for ${CARD_CATALOG[selectedInst.cardId].name.en}:`
              : `为「${CARD_CATALOG[selectedInst.cardId].name.zh}」选择目标：`}
          </span>

          {selectedValidation.canTargetBoss && (
            <button
              type="button"
              onClick={onTargetBoss}
              data-testid="quick-target-boss"
              className="ekon-btn px-3 py-1.5 rounded bg-[#8E1B16] hover:bg-[#A8201A] border border-[#D48A7E]/60 text-[#F7F2E7] text-sm font-songti font-bold cursor-pointer"
            >
              {isEn ? 'Reduce Crisis Pressure' : '直击危机本体'}
            </button>
          )}

          {selectedValidation.validEnemyTargetIds.map((id) => {
            const m = state.enemyMinions.find((e) => e.instanceId === id);
            if (!m) return null;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onTargetEnemy(id)}
                data-testid={`quick-target-enemy-${m.cardId}`}
                className="ekon-btn px-3 py-1.5 rounded bg-[#5E1A16] hover:bg-[#7A221D] border border-[#9A7D52] text-[#F5EFE2] text-sm font-songti font-bold cursor-pointer"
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
                className="ekon-btn px-3 py-1.5 rounded bg-[#183856] hover:bg-[#204B73] border border-[#9A7D52] text-[#F5EFE2] text-sm font-songti font-bold cursor-pointer"
              >
                {isEn ? m.name.en : m.name.zh} ({m.hp})
              </button>
            );
          })}

          <button
            type="button"
            onClick={onCancelSelection}
            className="ekon-btn-subtle ml-auto px-2.5 py-1.5 rounded bg-[#1A2B2E] hover:bg-[#253D42] text-sm font-songti font-bold flex items-center gap-1 cursor-pointer"
            title="Cancel (Esc)"
          >
            <X className="w-4 h-4" />
            <span>{isEn ? 'Cancel' : '取消'}</span>
          </button>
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
              barHex: '#DFC17B',
              Icon: Flame,
              sub: `π ${state.macro.inflationPct.toFixed(0)}%`,
            },
            {
              key: 'FS' as const,
              labelFull: isEn ? 'Stability (FS)' : '金融稳定（FS）',
              labelShort: isEn ? 'FS' : '金融 FS',
              val: state.stats.FS,
              color: 'text-[#89C3EE]',
              barHex: '#7CB8E6',
              Icon: Shield,
              sub: `RR ${state.macro.reserveRatioPct.toFixed(0)}%`,
            },
            {
              key: 'RO' as const,
              labelFull: isEn ? 'Output (RO)' : '实体产出（RO）',
              labelShort: isEn ? 'RO' : '实体 RO',
              val: state.stats.RO,
              color: 'text-[#E8A176]',
              barHex: '#DF9568',
              Icon: Factory,
              sub: `GDP ${state.macro.gdpGrowthPct >= 0 ? '+' : ''}${state.macro.gdpGrowthPct.toFixed(1)}%`,
            },
          ] as const
        ).map((item, idx) => {
          const cost = costPreview[item.key] ?? 0;
          const incDmg = projectedDmg[item.key] ?? 0;
          const pct = Math.max(0, Math.min(100, item.val));
          const previewDrop = cost > 0 ? cost : incDmg;
          const afterPct = Math.max(0, Math.min(100, item.val - previewDrop));
          const isLow = item.val <= 25;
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
                    className={`font-num font-bold text-lg sm:text-xl leading-none ${
                      isLow ? 'text-[#F07C73]' : item.color
                    }`}
                  >
                    <OdometerNumber value={String(item.val)} />
                  </strong>
                  <span className="hidden xl:inline font-num text-xs text-[#A3B6B3] ml-0.5 whitespace-nowrap">
                    {item.sub}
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
                      backgroundColor: isLow ? '#D9483E' : item.barHex,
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
        {isAnimating && (
          <button
            type="button"
            onClick={onSkipAnimation}
            data-testid="btn-skip-anim"
            className="ekon-btn px-3 py-1 rounded bg-[#142426] border border-[#9A7D52] text-[#EFE9DC] hover:bg-[#1E3437] text-xs sm:text-sm font-songti font-bold flex items-center gap-1.5 shadow-lg cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5 text-[#B5986A]" />
            <span>{isEn ? 'Skip Sequence' : '跳过演播'}</span>
          </button>
        )}

        <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1.5 sm:gap-2.5">
          {/* Unmistakable 4-Lamp Turn Quota Display */}
          <div
            className="relative px-3 py-2 rounded ekon-hud-plaque flex items-center gap-2.5 font-songti text-xs sm:text-sm font-bold text-[#EFE9DC]"
            data-testid="hud-quota-bar"
            data-total-quota={totalQuotaLeft}
            title={
              isEn
                ? 'Remaining Turn Quotas (1 Institution, 3 Policies)'
                : '本回合剩余行动配额（1 机构配额 + 3 政策配额）'
            }
          >
            <BrassCornerFiligree />
            <span className="flex items-center gap-1.5">
              <span
                className={`w-3.5 h-3.5 rounded-full border border-[#9A7D52] ${
                  state.minionPlaysLeft > 0
                    ? 'bg-[#6FA8DC] shadow-[0_0_8px_#6FA8DC]'
                    : 'bg-[#1A2629]'
                }`}
              />
              <span className="hidden sm:inline">{isEn ? 'Unit' : '机构'}</span>
            </span>
            <span className="h-4 w-px bg-[#2C4245]" />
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
              {totalQuotaLeft}/4
            </span>
          </div>

          {/* Sovereign Crimson END TURN Button (Hold-to-Publish ONLY when lethal danger!) */}
          {isLethalEndTurn ? (
            <HoldConfirmButton
              onConfirm={onEndTurn}
              holdDurationMs={650}
              disabled={state.phase !== 'PLAYER_ACTION' || isAnimating}
              testId="btn-end-turn"
              title={
                isEn
                  ? 'Lethal risk detected: press and hold to confirm ending turn'
                  : '高危提示：当前结束回合将触发崩盘，请长按确认'
              }
              fillClassName="bg-[#D93829]/60"
              className="ekon-btn px-5 py-2.5 rounded bg-[#6E120E] hover:bg-[#8A1812] border-2 border-[#E88A80] text-[#FFF7E6] shadow-[0_10px_28px_rgba(0,0,0,0.85)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <AlertTriangle className="w-4 h-4 text-[#F5D3A1] shrink-0" />
              <span className="font-songti font-bold text-sm sm:text-base tracking-[0.08em]">
                {isEn ? 'HOLD END TURN (LETHAL)' : '长按确认结束（高危）'}
              </span>
            </HoldConfirmButton>
          ) : (
            <button
              type="button"
              onClick={onEndTurn}
              disabled={state.phase !== 'PLAYER_ACTION' || isAnimating}
              data-testid="btn-end-turn"
              className="ekon-btn px-5 py-2.5 rounded bg-[#8E1B16] hover:bg-[#A8201A] border border-[#D4958A]/65 text-[#F7F2E7] shadow-[0_10px_26px_rgba(0,0,0,0.82)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer flex items-center gap-2"
            >
              <span className="font-songti font-bold text-base sm:text-lg tracking-[0.12em]">
                {isAnimating
                  ? isEn
                    ? 'RESOLVING...'
                    : '演播结算中...'
                  : isEn
                    ? 'END TURN'
                    : '结束回合'}
              </span>
              <FastForward className="w-4 h-4 text-[#EFE9DC]" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
