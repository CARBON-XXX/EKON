import type { PracticeView } from '../data/practiceDesk';
import React from 'react';
import { AlertTriangle, Menu, Target, Undo2, X } from 'lucide-react';
import type {
  CardId,
  CatalogCardId,
  GameState,
  LanguageMode,
  PlayValidation,
} from '../engine/types';
import { CARD_CATALOG } from '../engine/cards';
import { HAND_LIMIT } from '../engine/reducer';
import { isHistoricalEventCard } from '../engine/argentinaCampaign';
import type { EnemySpotlightTrigger, ManualCameraView } from '../sequencer';
import { HoldConfirmButton } from './HoldConfirmButton';
import { VitalReadout } from './BattleHudParts';
import { CardInspectorLeft } from './CardInspectorLeft';
import { PointerLabel } from './PointerLabel';
import { useVisualStyle } from '../settings/useVisualStyle';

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

export interface BattleHudOverlayProps {
  practice?: PracticeView;
  state: GameState;
  lang: LanguageMode;
  cameraMode: ManualCameraView;
  isAnimating: boolean;
  hoveredCardUid: string | null;
  inspectedBoardCardId: CardId | null;
  inspectedBoardInstanceId: string | null;
  apClipboardOpen?: boolean;
  paused?: boolean;
  reducedMotion?: boolean;
  onInspectorPointerEnter?: () => void;
  onInspectorPointerLeave?: () => void;
  selectedCardUid: string | null;
  /** Suppresses the top targeting banner while the centered paper dispatch sheet (AllyTargetModal) is open */
  suppressTargetingBanner?: boolean;
  validations: Record<string, PlayValidation>;
  /** Settling now would lose the game */
  lethal: boolean;
  /** The opponent has just put this card down */
  enemySpotlight?: EnemySpotlightTrigger | null;
  lockedRejectFeedback?: LockedRejectFeedback | null;
  /** One line at the top of the picture, e.g. which cards an undo took along */
  notice?: string | null;
  undoableCount?: number;
  undoSelecting?: boolean;
  undoableCards?: UndoablePolicyItem[];
  /** Without WebGL there is no lever, no telegram and no clock to click: every control is a button */
  /** The opening film still covers the table: the readouts come up once it has gone */
  away?: boolean;
  flat?: boolean;
  discarding?: boolean;
  discardMarkedCount?: number;
  onToggleDiscard?: () => void;
  onConfirmDiscard?: () => void;
  onCancelDiscard?: () => void;
  onClickUndoCard?: () => void;
  onSelectUndoPolicy?: (playId: string) => void;
  onCancelUndo?: () => void;
  onOpenMenu: () => void;
  onOpenBriefing?: () => void;
  onToggleCharts?: () => void;
  onSelectCameraMode: (next: ManualCameraView) => void;
  onSkipAnimation: () => void;
  onDismissSpotlight: () => void;
  onEndTurn: () => void;
  onCancelSelection: () => void;
  onTargetEnemy: (instanceId: string) => void;
  onTargetBoss: () => void;
  onTargetShield: (instanceId: string) => void;
}

const VITALS = [
  { key: 'CT', zh: '通胀控制', en: 'Inflation' },
  { key: 'FS', zh: '金融稳定', en: 'Stability' },
  { key: 'RO', zh: '实体产出', en: 'Output' },
] as const;

const CAMERAS: ReadonlyArray<{ id: ManualCameraView; zh: string; en: string }> = [
  { id: 'overview', zh: '全局', en: 'Room' },
  { id: 'tabletop', zh: '牌桌', en: 'Table' },
  { id: 'statues', zh: '指标', en: 'Gauges' },
  { id: 'enemy_hq', zh: '敌方', en: 'Enemy' },
];

/**
 * What little lies over the picture: the three national indicators, one key for the menu, and a line of plain words
 * when the game waits for a choice. Turn, pressure, actions left, the next wave and the end of the turn are things on
 * the table (SettleConsole3D, CrisisFlipBar3D, Telegram3D, NextWaveCards3D).
 *
 * `.hud-access` holds the same controls as ordinary buttons. They are out of sight, appear when reached with Tab, and
 * stay up without WebGL.
 */
export const BattleHudOverlay: React.FC<BattleHudOverlayProps> = ({
  state,
  practice,
  lang,
  cameraMode,
  isAnimating,
  hoveredCardUid,
  inspectedBoardCardId,
  inspectedBoardInstanceId,
  apClipboardOpen = false,
  paused,
  reducedMotion,
  onInspectorPointerEnter,
  onInspectorPointerLeave,
  selectedCardUid,
  suppressTargetingBanner = false,
  validations,
  lethal,
  enemySpotlight = null,
  lockedRejectFeedback = null,
  notice = null,
  undoableCount,
  undoSelecting = false,
  undoableCards = [],
  away = false,
  flat = false,
  discarding = false,
  discardMarkedCount = 0,
  onToggleDiscard,
  onConfirmDiscard,
  onCancelDiscard,
  onClickUndoCard,
  onSelectUndoPolicy,
  onCancelUndo,
  onOpenMenu,
  onOpenBriefing,
  onToggleCharts,
  onSelectCameraMode,
  onSkipAnimation,
  onDismissSpotlight,
  onEndTurn,
  onCancelSelection,
  onTargetEnemy,
  onTargetBoss,
  onTargetShield,
}) => {
  const isEn = lang === 'en';
  const heldUp = useVisualStyle() === 'gritty';
  const nameOf = (id: CardId) => {
    const def = CARD_CATALOG[id as CatalogCardId];
    return def ? (isEn ? def.name.en : def.name.zh) : id;
  };

  const activeUid = hoveredCardUid ?? selectedCardUid;
  const activeValidation = activeUid ? validations[activeUid] : null;
  const costPreview = discarding ? {} : (activeValidation?.costPreview ?? {});
  const projected = state.enemyNextAction.projectedTurnEndNetDamage;
  const threshold = state.enemyNextAction.crisisThreshold;
  const advanced = !practice || practice.lesson === 3;

  const selectedInst = selectedCardUid ? state.hand.find((c) => c.uid === selectedCardUid) ?? null : null;
  const selectedValidation = selectedCardUid ? validations[selectedCardUid] : null;
  const targeting = Boolean(selectedInst && selectedValidation && !undoSelecting && !isAnimating);
  const undoing = Boolean(undoSelecting && !isAnimating);
  const undoCount = undoableCount ?? undoableCards.length;
  const nextWave = practice
    ? []
    : state.nextEnemyWavePreview?.length
      ? state.nextEnemyWavePreview
      : (state.enemyNextAction.nextEnemyWave ?? []);
  const blocked = discarding || state.phase !== 'PLAYER_ACTION' || Boolean(practice?.guiding) || isAnimating;
  const wards = state.turnWards;

  // A preview of the next wave must never inherit damage from a matching card already on the table.
  const handCard = state.hand.find(c => c.uid === hoveredCardUid);
  const inspectId = handCard?.cardId ?? inspectedBoardCardId;
  const upcoming = !handCard && !inspectedBoardInstanceId && inspectedBoardCardId
    ? nextWave.find(w => w.cardId === inspectedBoardCardId) ??
      (state.enemyNextAction.upcomingDropCard?.cardId === inspectedBoardCardId
        ? state.enemyNextAction.upcomingDropCard : null)
    : null;
  const matches = (card: { instanceId: string; cardId: CardId }) =>
    inspectedBoardInstanceId ? card.instanceId === inspectedBoardInstanceId : card.cardId === inspectedBoardCardId;
  const live = !handCard && !upcoming && inspectedBoardCardId;
  const minion = live ? state.enemyMinions.find(matches) ?? state.playerMinions.find(matches) : null;
  const ongoing = live && !minion ? state.playerOngoing.find(matches) ?? state.enemyOngoing.find(matches) : null;
  const docked = !handCard && (cameraMode === 'tabletop' || cameraMode === 'enemy_hq');
  const slot = minion?.slotIndex ?? ongoing?.slotIndex;
  const interactive = !practice && !docked;
  const upcomingBadge = upcoming
    ? isEn ? `NEXT WAVE · T${upcoming.nextSubturn} · ${upcoming.yearLabel}`
      : `下波敌方牌 · 第 ${upcoming.nextSubturn} 回合 · ${upcoming.yearLabel}`
    : null;

  const inspectHistoricalEvent = Boolean(
    !practice &&
      inspectId &&
      !upcoming &&
      (handCard
        ? isHistoricalEventCard(state, handCard.cardId, 'hand')
        : minion
          ? minion.side === 'player' && isHistoricalEventCard(state, minion.cardId, 'board')
          : ongoing
            ? ongoing.side === 'player' && isHistoricalEventCard(state, ongoing.cardId, 'board')
            : state.stagedPolicyCards.some((s) => s.cardId === inspectId) &&
              isHistoricalEventCard(state, inspectId, 'board')),
  );

  const hint =
    targeting && selectedInst
      ? suppressTargetingBanner
        ? null
        : isEn
          ? `Choose a target for ${nameOf(selectedInst.cardId)}`
          : `为「${nameOf(selectedInst.cardId)}」选择目标`
      : undoing
        ? undoableCards.length === 0
          ? isEn ? 'No card can be taken back' : '本回合没有可撤回的牌'
          : isEn ? 'Choose a card to take back' : '点击桌上要撤回的牌'
        : notice;
  const waysOut =
    (targeting && !suppressTargetingBanner) ||
    undoing ||
    discarding ||
    (cameraMode !== 'overview' && !isAnimating && !enemySpotlight);

  return (
    <div className="hud-root pointer-events-none fixed inset-0 z-20 select-none" data-away={away || undefined}>
      {/* In the full version the card itself is held up instead: scene/HeldCard3D.tsx and the raised card of the hand */}
      {(flat || !heldUp) && <CardInspectorLeft
        cardId={inspectId}
        hidden={away || isAnimating || Boolean(selectedCardUid || undoSelecting || enemySpotlight)}
        lang={lang}
        practiceFace={inspectId ? practice?.faces[inspectId] : undefined}
        validation={handCard && !discarding ? activeValidation : null}
        liveMinion={minion}
        liveOngoing={ongoing}
        liveHp={upcoming?.hp ?? (minion?.incapacitated ? 0 : minion?.hp)}
        liveIncapacitated={minion?.incapacitated}
        upcomingBadge={upcomingBadge}
        historicalEvent={inspectHistoricalEvent}
        apOpen={apClipboardOpen}
        pairAligned={apClipboardOpen}
        tabletopBoardInspect={docked}
        tabletopDockEdge={cameraMode === 'tabletop' && slot != null && slot <= 2 ? 'right' : 'left'}
        hasApPullTab={Boolean(onToggleCharts) && !discarding}
        recommendedChartTab={handCard ? activeValidation?.recommendedChartTab : null}
        hasActivePreview={Boolean(handCard && !discarding && activeValidation?.apPreview)}
        paused={paused}
        reducedMotion={reducedMotion}
        interactive={interactive}
        onToggleApClipboard={interactive && !discarding ? onToggleCharts : undefined}
        onInspectorPointerEnter={onInspectorPointerEnter}
        onInspectorPointerLeave={onInspectorPointerLeave}
      />}
      {activeUid && !selectedCardUid && !discarding && activeValidation?.playable && !isAnimating && !hint && (
        <div className="hud-ui hud-hint hud-tap">
          <p>{isEn ? 'Tap the card again to play' : '再点一次手牌打出'}</p>
        </div>
      )}

      {hint && (
        <div className="hud-ui hud-hint" role="status" data-testid={targeting ? 'targeting-banner' : undoing ? 'undo-banner' : discarding ? 'shred-banner' : undefined}>
          <p>{hint}</p>
          {discarding && discardMarkedCount > 0 && onConfirmDiscard && (
            <div className="pointer-events-auto mt-2 flex flex-wrap items-center justify-center gap-2" data-testid="shred-confirm-controls">
              <button
                type="button"
                data-testid="btn-confirm-shred"
                className="px-3.5 py-1 rounded border border-[#D4AF6A] bg-[#7A1812]/95 text-[#FAF0DC] text-xs font-bold hover:bg-[#99221A] cursor-pointer"
                onClick={onConfirmDiscard}
              >
                {isEn
                  ? `Confirm Shred (${discardMarkedCount}) · Enter`
                  : `确认统一粉碎（已选 ${discardMarkedCount} 张）· Enter`}
              </button>
              {onCancelDiscard && (
                <button
                  type="button"
                  data-testid="btn-cancel-shred"
                  className="px-2.5 py-1 rounded border border-[#8C7A5B] bg-[#1A1714]/90 text-[#DFD4BE] text-xs hover:bg-[#2A2520] cursor-pointer"
                  onClick={onCancelDiscard}
                >
                  {isEn ? 'Cancel · Esc' : '取消 · Esc'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {waysOut && (
        <button
          type="button"
          tabIndex={-1}
          className="hud-ui hud-back"
          data-testid="btn-step-back"
          onClick={() =>
            targeting
              ? onCancelSelection()
              : undoing
                ? onCancelUndo?.()
                : discarding
                  ? (onCancelDiscard ?? onToggleDiscard)?.()
                  : onSelectCameraMode('overview')
          }
        >
          <kbd>{isEn ? 'Right click' : '右键'}</kbd>{' '}
          {targeting || undoing || discarding ? (isEn ? 'Cancel' : '取消') : isEn ? 'Back' : '返回'}
        </button>
      )}

      {/* The opponent's new card lies on the table in front of the camera; a click moves on */}
      {enemySpotlight && (
        <button
          type="button"
          data-testid="dismiss-enemy-spotlight"
          data-spotlight-index={enemySpotlight.index ?? 1}
          data-spotlight-total={enemySpotlight.total ?? 1}
          data-sound="off"
          className="pointer-events-auto fixed inset-0 z-[35] cursor-pointer bg-transparent"
          onClick={onDismissSpotlight}
        >
          <span className="hud-sr">
            {isEn ? 'New enemy card: ' : '新增敌方牌：'}
            {nameOf(enemySpotlight.cardId)}
            {(enemySpotlight.total ?? 1) > 1 && (
              <span data-testid="enemy-spotlight-progress"> {enemySpotlight.index} / {enemySpotlight.total}</span>
            )}
          </span>
        </button>
      )}

      <PointerLabel
        hidden={isAnimating || targeting || undoing}
        reject={
          lockedRejectFeedback && {
            nonce: lockedRejectFeedback.nonce,
            title: lockedRejectFeedback.cardTitle,
            reason: lockedRejectFeedback.reason,
          }
        }
      />

      <div className="hud-ui hud-vitals" data-testid="hud-vital-tags">
        {wards &&
          (wards.halvePierce ||
            wards.halveBankRun ||
            wards.nextPolicyHalfCost ||
            (wards.tempPolicyDmgBonus ?? 0) > 0 ||
            wards.emergencyDecreeActive) &&
          !isAnimating && (
            <p data-testid="hud-turn-wards" className="hud-wards">
              {wards.halvePierce && <span>{isEn ? 'Direct hits halved' : '直击减半'}</span>}
              {wards.halveBankRun && <span>{isEn ? 'Bank runs halved' : '挤兑减半'}</span>}
              {wards.nextPolicyHalfCost && <span>{isEn ? 'Next policy 50% off' : '下张政策半价'}</span>}
              {(wards.tempPolicyDmgBonus ?? 0) > 0 && (
                <span>
                  {isEn
                    ? `Policy dmg +${wards.tempPolicyDmgBonus}`
                    : `政策伤 +${wards.tempPolicyDmgBonus}`}
                </span>
              )}
              {wards.emergencyDecreeActive && (
                <span>
                  {wards.killedEnemyThisTurn
                    ? isEn
                      ? 'Decree met (P -5)'
                      : '行政令达标 (P -5)'
                    : isEn
                      ? 'Decree wager (clear 1 enemy)'
                      : '行政令对赌 (需斩杀)'}
                </span>
              )}
            </p>
          )}
        {VITALS.filter((v) => !practice || practice.visibleStats.includes(v.key)).map((v) => (
          <VitalReadout
            key={v.key}
            code={v.key}
            label={isEn ? v.en : v.zh}
            value={state.stats[v.key]}
            cost={costPreview[v.key] ?? 0}
            forecast={projected[v.key] ?? 0}
            forecastTitle={isEn ? 'Projected turn-end damage' : '本回合末预计扣减'}
          />
        ))}
      </div>

      <button
        type="button"
        className="hud-ui hud-menu"
        onClick={onOpenMenu}
        data-testid="btn-open-menu"
        title={isEn ? 'Menu (Esc)' : '菜单 (Esc)'}
        aria-label={isEn ? 'Menu' : '菜单'}
      >
        <Menu />
      </button>

      {isAnimating && !enemySpotlight && (
        <button type="button" onClick={onSkipAnimation} data-testid="btn-skip-anim" className="hud-ui hud-skip">
          <kbd>{isEn ? 'Space' : '空格'}</kbd> {isEn ? 'Skip' : '跳过'}
        </button>
      )}

      <div className="hud-ui hud-access" data-flat={flat || undefined} role="group" aria-label={isEn ? 'Controls' : '操作'}>
        {advanced && (
          <span data-testid="hud-boss-bar" data-status={threshold.status} className="hud-access-text">
            {isEn ? state.boss.name.en : state.boss.name.zh} · {isEn ? 'Pressure' : '危机压力'} {Math.max(0, state.boss.power)}
            {isEn ? ` · Contain ≤${threshold.targetP} · Collapse >${threshold.maxControlP}` : ` · 化解 ≤${threshold.targetP} · 失控 >${threshold.maxControlP}`}
          </span>
        )}
        {targeting && selectedValidation && (
          <span className="hud-access-group">
            <Target />
            {selectedValidation.canTargetBoss && (
              <button type="button" onClick={onTargetBoss} data-testid="quick-target-boss">
                {isEn ? 'Reduce Crisis Pressure' : '降低危机压力'}
              </button>
            )}
            {selectedValidation.validEnemyTargetIds.map((id) => {
              const m = state.enemyMinions.find((e) => e.instanceId === id);
              return m && !m.incapacitated ? (
                <button key={id} type="button" onClick={() => onTargetEnemy(id)} data-testid={`quick-target-enemy-${m.cardId}`}>
                  {isEn ? m.name.en : m.name.zh} {m.hp}
                </button>
              ) : null;
            })}
            {selectedValidation.validShieldTargetIds.map((id) => {
              const m = state.playerMinions.find((e) => e.instanceId === id);
              return m ? (
                <button key={id} type="button" onClick={() => onTargetShield(id)} data-testid={`quick-target-shield-${m.cardId}`}>
                  {isEn ? m.name.en : m.name.zh} {m.hp}
                </button>
              ) : null;
            })}
            <button type="button" onClick={onCancelSelection} data-testid="btn-cancel-targeting">
              <X />{isEn ? 'Cancel' : '取消'}
            </button>
          </span>
        )}
        {undoing && (
          <span className="hud-access-group">
            <Undo2 />
            {undoableCards.map((item) => (
              <button key={item.playId} type="button" onClick={() => onSelectUndoPolicy?.(item.playId)}
                data-testid={`quick-undo-policy-${item.cardId}`} data-play-id={item.playId}>
                {nameOf(item.cardId)}
              </button>
            ))}
            <button type="button" onClick={onCancelUndo} data-testid="btn-cancel-undo">
              <X />{isEn ? 'Cancel' : '取消'}
            </button>
          </span>
        )}
        {!targeting && !undoing && !practice?.guiding && (
          <span className="hud-access-group">
            <span data-testid="hud-quota-bar" data-total-quota={state.minionPlaysLeft + state.policyPlaysLeft} className="hud-access-text">
              {advanced && `${isEn ? 'Institutions' : '机构'} ${state.minionPlaysLeft} · `}
              {isEn ? 'Policies' : '政策'} {state.policyPlaysLeft}
            </span>
            {nextWave.length > 0 && state.phase === 'PLAYER_ACTION' && (
              <span data-testid="hud-next-wave" className="hud-access-text">
                {isEn ? `Next, turn ${nextWave[0].nextSubturn}: ` : `第 ${nextWave[0].nextSubturn} 回合增援：`}
                {nextWave.map((w, i) => (
                  <span key={`${w.cardId}-${i}`} data-testid={`next-wave-chip-${w.cardId}`}>
                    {i > 0 && (isEn ? ', ' : '、')}{isEn ? w.name.en : w.name.zh} {w.hp}
                  </span>
                ))}
              </span>
            )}
            <span role="group" aria-label={isEn ? 'Camera' : '镜头'} data-testid="btn-toggle-camera" data-active-camera={cameraMode} className="hud-access-group">
              {CAMERAS.filter((c) => advanced || c.id !== 'enemy_hq').map((c) => (
                <button key={c.id} type="button" disabled={isAnimating} aria-pressed={cameraMode === c.id}
                  onClick={() => onSelectCameraMode(c.id)} data-testid={`btn-camera-${c.id}`}>
                  {isEn ? c.en : c.zh}
                </button>
              ))}
            </span>
            {onOpenBriefing && (
              <button type="button" onClick={onOpenBriefing} disabled={isAnimating} data-testid="btn-read-telegram">
                {practice ? (isEn ? 'Tour' : '重看引导') : isEn ? 'Telegram' : '简报'}
              </button>
            )}
            {onToggleCharts && !practice && (
              <button type="button" onClick={onToggleCharts} disabled={isAnimating} data-testid="btn-toggle-charts">
                {isEn ? 'Charts' : '图表'}
              </button>
            )}
            {onToggleDiscard && (
              <button
                type="button"
                data-testid="discard-toggle"
                aria-pressed={discarding}
                onClick={onToggleDiscard}
                title={isEn ? 'Shred an unwanted hand card permanently without spending an action [D]' : '将不需要的手牌送入碎纸机粉碎（不可撤回），不消耗行动次数 [D]'}
              >
                {discarding ? (isEn ? 'Cancel shred' : '取消碎牌') : (isEn ? 'Shred' : '碎牌')} · {state.hand.length}/{HAND_LIMIT}
              </button>
            )}
            {onClickUndoCard && !discarding && !practice && undoCount > 0 && !isAnimating && (
              <button type="button" onClick={onClickUndoCard} data-testid="btn-hud-undo">
                {isEn ? 'Undo' : '撤回'} {undoCount}
              </button>
            )}
            {lethal ? (
              <HoldConfirmButton
                onConfirm={onEndTurn}
                holdDurationMs={650}
                disabled={blocked}
                testId="btn-end-turn"
                title={isEn ? 'Press and hold to confirm ending this turn.' : '请长按确认结束本回合'}
                fillClassName="bg-[#ffb070]/55"
                className="hud-access-settle"
              >
                <AlertTriangle />
                <span>{isEn ? 'Hold to end' : '长按确认结束'}</span>
              </HoldConfirmButton>
            ) : (
              <button type="button" onClick={onEndTurn} disabled={blocked} data-testid="btn-end-turn" className="hud-access-settle">
                {isAnimating ? (isEn ? 'Settling' : '结算中') : isEn ? 'Settle' : '结算'}
              </button>
            )}
          </span>
        )}
      </div>
    </div>
  );
};
