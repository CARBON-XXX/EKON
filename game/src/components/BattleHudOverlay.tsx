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
import type { EnemySpotlightTrigger, ManualCameraView } from '../sequencer';
import { HoldConfirmButton } from './HoldConfirmButton';
import { VitalReadout } from './BattleHudParts';
import { PointerLabel } from './PointerLabel';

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
  selectedCardUid: string | null;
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
  selectedCardUid,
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
  const nameOf = (id: CardId) => {
    const def = CARD_CATALOG[id as CatalogCardId];
    return def ? (isEn ? def.name.en : def.name.zh) : id;
  };

  const activeUid = hoveredCardUid ?? selectedCardUid;
  const activeValidation = activeUid ? validations[activeUid] : null;
  const costPreview = activeValidation?.costPreview ?? {};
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
  const blocked = state.phase !== 'PLAYER_ACTION' || Boolean(practice?.guiding) || isAnimating;
  const wards = state.turnWards;

  const hint = targeting && selectedInst
    ? isEn
      ? `Choose a target for ${nameOf(selectedInst.cardId)}`
      : `为「${nameOf(selectedInst.cardId)}」选择目标`
    : undoing
      ? undoableCards.length === 0
        ? isEn ? 'No card can be taken back' : '本回合没有可撤回的牌'
        : isEn ? 'Choose a card to take back' : '点击桌上要撤回的牌'
      : notice;
  const waysOut = targeting || undoing || (cameraMode !== 'overview' && !isAnimating && !enemySpotlight);

  return (
    <div className="hud-root pointer-events-none fixed inset-0 z-20 select-none" data-away={away || undefined}>
      {activeUid && !selectedCardUid && activeValidation?.playable && !isAnimating && !hint && (
        <div className="hud-ui hud-hint hud-tap">
          <p>{isEn ? 'Tap the card again to play' : '再点一次手牌打出'}</p>
        </div>
      )}

      {hint && (
        <div className="hud-ui hud-hint" role="status" data-testid={targeting ? 'targeting-banner' : undoing ? 'undo-banner' : undefined}>
          <p>{hint}</p>
        </div>
      )}
      {waysOut && (
        <button
          type="button"
          tabIndex={-1}
          className="hud-ui hud-back"
          data-testid="btn-step-back"
          onClick={() => (targeting ? onCancelSelection() : undoing ? onCancelUndo?.() : onSelectCameraMode('overview'))}
        >
          <kbd>{isEn ? 'Right click' : '右键'}</kbd>{' '}
          {targeting || undoing ? (isEn ? 'Cancel' : '取消') : isEn ? 'Back' : '返回'}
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
        {(wards?.halvePierce || wards?.halveBankRun) && !isAnimating && (
          <p data-testid="hud-turn-wards" className="hud-wards">
            {wards.halvePierce && <span>{isEn ? 'Direct hits halved' : '直击减半'}</span>}
            {wards.halveBankRun && <span>{isEn ? 'Bank runs halved' : '挤兑减半'}</span>}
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
            {onClickUndoCard && !practice && undoCount > 0 && !isAnimating && (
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
