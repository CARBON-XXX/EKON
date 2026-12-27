import React, { useEffect, useRef } from 'react';
import { audioDirector } from '../audio/AudioDirector';
import type {
  CardDef,
  GameState,
  GuardStat,
  LanguageMode,
  MinionInstance,
  OngoingInstance,
  StatKey,
} from '../engine/types';
import { CARD_CATALOG } from '../engine/cards';
import { Hung, Ring, useLinger } from './Held';
import './allyTargetModal.css';

export type AllyTargetModalMode =
  | 'dual_enemy_and_shield'
  | 'swap_line'
  | 'forward_guidance'
  | 'project_select'
  | 'enemy_regime_select'
  | 'ally_shield_select';

export interface TargetDraftState {
  enemyTargetId?: string;
  targetBoss?: boolean;
  shieldTargetId?: string;
}

export interface AllyTargetModalProps {
  open: boolean;
  mode: AllyTargetModalMode | null;
  cardDef: CardDef | null;
  state: GameState;
  lang: LanguageMode;
  draft: TargetDraftState;
  validEnemyTargetIds: string[];
  canTargetBoss: boolean;
  validShieldTargetIds: string[];
  validProjectTargetIds: string[];
  validEnemyOngoingTargetIds: string[];
  canChooseForwardUnitQuota: boolean;
  onSelectEnemy: (instanceId: string) => void;
  onSelectBoss: () => void;
  onSelectShield: (instanceId: string) => void;
  onSelectSwapConfirm: (shieldInstanceId: string, swapToStat: StatKey) => void;
  onSelectForwardChoice: (choice: 'unit_quota' | 'advance_project', projectInstanceId?: string) => void;
  onSelectProject: (projectInstanceId: string) => void;
  onSelectEnemyOngoing: (enemyOngoingInstanceId: string) => void;
  onClearDraftStep: (which: 'enemy' | 'shield') => void;
  onStepBack: () => void;
  onCancel: () => void;
}

const STAT_META: Record<StatKey, { zh: string; en: string; short: string }> = {
  CT: { zh: '通胀控制', en: 'Inflation Control', short: 'CT' },
  FS: { zh: '金融稳定', en: 'Financial Stability', short: 'FS' },
  RO: { zh: '实体产出', en: 'Real Output', short: 'RO' },
};

const ZH_NUMS = ['一、', '二、', '三、', '四、', '五、', '六、', '七、', '八、'];

function itemMarker(index: number, isEn: boolean): string {
  if (isEn) return `${index + 1}.`;
  return ZH_NUMS[index] ?? `${index + 1}.`;
}

function guardLabel(stat: GuardStat | undefined, isEn: boolean): string {
  if (!stat) return isEn ? 'UNIT' : '机构';
  if (stat === 'ALL') return isEn ? 'ALL' : '全属';
  return stat;
}

function getStatTransferPreview(state: GameState, isEn: boolean): string {
  const keys: StatKey[] = ['CT', 'FS', 'RO'];
  const sorted = [...keys].sort((a, b) => state.stats[b] - state.stats[a]);
  const maxStat = sorted[0];
  const minStat = sorted[2];
  if (state.stats[maxStat] <= state.stats[minStat]) {
    return isEn
      ? 'Stat transfer: all three gauges tied (no deduction)'
      : '附带指标转补：三项指标持平，不扣减指标';
  }
  const deduct = Math.min(6, Math.max(0, state.stats[maxStat] - 1));
  return isEn
    ? `Stat transfer: ${maxStat} -${deduct} -> ${minStat} +8`
    : `附带指标转补：${maxStat} -${deduct} → ${minStat} +8`;
}

interface Snapshot {
  mode: AllyTargetModalMode;
  cardDef: CardDef;
}

export const AllyTargetModal: React.FC<AllyTargetModalProps> = ({
  open,
  mode,
  cardDef,
  state,
  lang,
  draft,
  validEnemyTargetIds,
  canTargetBoss,
  validShieldTargetIds,
  validProjectTargetIds,
  validEnemyOngoingTargetIds,
  canChooseForwardUnitQuota,
  onSelectEnemy,
  onSelectBoss,
  onSelectShield,
  onSelectSwapConfirm,
  onSelectForwardChoice,
  onSelectProject,
  onSelectEnemyOngoing,
  onClearDraftStep,
  onStepBack,
  onCancel,
}) => {
  const active = Boolean(open && mode && cardDef);
  const leaving = useLinger(active);
  const lastRef = useRef<Snapshot | null>(null);
  if (active && mode && cardDef) {
    lastRef.current = { mode, cardDef };
  }

  const rootRef = useRef<HTMLDivElement>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const onStepBackRef = useRef(onStepBack);
  onStepBackRef.current = onStepBack;

  const hasEnemyLocked = Boolean(draft.enemyTargetId || draft.targetBoss);
  const hasShieldLocked = Boolean(draft.shieldTargetId);

  const activeMode = active && mode ? mode : lastRef.current?.mode ?? null;
  const activeCard = active && cardDef ? cardDef : lastRef.current?.cardDef ?? null;

  const shieldOptions: MinionInstance[] = validShieldTargetIds
    .map((id) => state.playerMinions.find((m) => m.instanceId === id))
    .filter((m): m is MinionInstance => Boolean(m));

  const hasAnyLockedStep =
    (activeMode === 'dual_enemy_and_shield' && (hasEnemyLocked || hasShieldLocked)) ||
    (activeMode === 'swap_line' && hasShieldLocked && shieldOptions.length > 1);
  const hasAnyLockedStepRef = useRef(hasAnyLockedStep);
  hasAnyLockedStepRef.current = hasAnyLockedStep;

  useEffect(() => {
    if (!active) return;
    audioDirector.playPaperSlide(true);
    const firstBtn = rootRef.current?.querySelector<HTMLButtonElement>(
      '.choice-item:not(:disabled)',
    );
    firstBtn?.focus({ preventScroll: true });
    return () => {
      audioDirector.playPaperSlide(false);
    };
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) {
          if (hasAnyLockedStepRef.current) onStepBackRef.current();
          else onCancelRef.current();
        }
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Tab') {
        const items = Array.from(
          rootRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
        );
        if (!items.length) return;
        e.preventDefault();
        e.stopPropagation();
        const at = items.indexOf(document.activeElement as HTMLButtonElement);
        const back = e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey);
        const nextIdx = at < 0 ? 0 : (at + (back ? -1 : 1) + items.length) % items.length;
        items[nextIdx].focus();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [active]);

  if ((!active && !leaving) || !activeMode || !activeCard) return null;

  const isEn = lang === 'en';
  const cardName = isEn ? activeCard.name.en : activeCard.name.zh;
  const cardSub = isEn ? activeCard.subtitle.en : activeCard.name.en;

  const enemyOptions: MinionInstance[] = validEnemyTargetIds
    .map((id) => state.enemyMinions.find((m) => m.instanceId === id))
    .filter((m): m is MinionInstance => Boolean(m && !m.incapacitated));

  const projectOptions: OngoingInstance[] = validProjectTargetIds
    .map((id) => state.playerOngoing.find((o) => o.instanceId === id))
    .filter((o): o is OngoingInstance => Boolean(o));

  const enemyOngoingOptions: OngoingInstance[] = validEnemyOngoingTargetIds
    .map((id) => state.enemyOngoing.find((o) => o.instanceId === id))
    .filter((o): o is OngoingInstance => Boolean(o));

  const lockedEnemyMinion = draft.enemyTargetId
    ? state.enemyMinions.find((m) => m.instanceId === draft.enemyTargetId) ?? null
    : null;
  const lockedShieldMinion = draft.shieldTargetId
    ? state.playerMinions.find((m) => m.instanceId === draft.shieldTargetId) ?? null
    : null;

  const selectedSwapShield: MinionInstance | null =
    activeMode === 'swap_line'
      ? lockedShieldMinion ?? (shieldOptions.length === 1 ? shieldOptions[0] : null)
      : null;

  const dualNeedsEnemy =
    activeMode === 'dual_enemy_and_shield' &&
    !hasEnemyLocked &&
    enemyOptions.length + (canTargetBoss ? 1 : 0) > 0;
  const dualNeedsShield =
    activeMode === 'dual_enemy_and_shield' && !hasShieldLocked && shieldOptions.length > 0;

  const isReserveRelease = activeCard.id === 'gl_reserve_release';
  const isFxIntervene = activeCard.id === 'gl_fx_intervene';

  // Letterhead metadata & clear guidance sentence per mode
  let kicker = isEn ? 'POLICY DISPATCH' : '政策批示单';
  let stepTag = isEn ? 'CHOOSE 1' : '请择一项';
  let leadText = '';

  if (activeMode === 'forward_guidance') {
    kicker = isEn ? 'POLICY CHOICE' : '政策批示 · 二选一';
    stepTag = isEn ? '1 / 1' : '择一签发';
    leadText = isEn
      ? 'Costs 1 Policy Action. Choose +1 Unit Deployment (blue lamp) or advance 1 project (also halves next policy cost if anchored):'
      : '本牌消耗 1 次政策行动，请选择生效方向（若有护盾/体制在场，下张政策牌费用减半）：';
  } else if (activeMode === 'swap_line') {
    kicker = isEn ? 'SHIELD REASSIGNMENT' : '护盾改写批件';
    const totalSteps = shieldOptions.length > 1 ? 2 : 1;
    const curStep = !selectedSwapShield ? 1 : totalSteps;
    stepTag = isEn ? `STEP ${curStep} / ${totalSteps}` : `第 ${curStep} / ${totalSteps} 步`;
    leadText = !selectedSwapShield
      ? isEn
        ? 'Step 1: Choose which allied shield on the desk to reinforce (+8 HP) and convert.'
        : '第一步：先从中央槽位中选择要加固（+8）并改造守护属性的我方护盾。'
      : selectedSwapShield.guardStat === 'ALL'
        ? isEn
          ? 'Confirm reinforcing this omni-shield by +8 HP (its ALL-stat guard stays intact).'
          : '全属护盾不会降级，确认后直接加固 +8 点耐久。'
        : isEn
          ? 'Choose the new indicator this shield will guard (and reinforce it by +8 HP):'
          : '请为已选护盾指定新的守护指标（同时加固 +8 点护盾耐久）：';
  } else if (activeMode === 'dual_enemy_and_shield') {
    kicker = isEn ? 'DUAL DIRECTIVE' : '双目标调令';
    const doneSteps = (hasEnemyLocked ? 1 : 0) + (hasShieldLocked ? 1 : 0);
    stepTag = isEn ? `LOCKED ${doneSteps} / 2` : `已选 ${doneSteps} / 2`;
    leadText =
      !hasEnemyLocked && !hasShieldLocked
        ? isReserveRelease
          ? isEn
            ? 'Pick one hostile target and one allied shield to release (in either order).'
            : '请依次指定「敌方打击目标」与「要释储牺牲的我方护盾」（先后不限）。'
          : isEn
            ? 'Pick one hostile target to strike and one allied shield to reinforce (+6 HP), in either order.'
            : '请依次指定「敌方打击目标」与「要加固（+6）的我方护盾」（先后不限）。'
        : dualNeedsShield
          ? isReserveRelease
            ? isEn
              ? 'Target A locked. Now choose which allied shield to release:'
              : '目标 A 已锁定，请继续选择要释储的我方护盾：'
            : isEn
              ? 'Target A locked. Now choose which allied shield to reinforce (+6 HP):'
              : '目标 A 已锁定，请继续选择要加固（+6）的我方护盾：'
          : isEn
            ? 'Shield locked. Now choose the hostile target to strike:'
            : '护盾已锁定，请继续选择要打击的敌方目标：';
  } else if (activeMode === 'project_select') {
    kicker = isEn ? 'PROJECT ACCELERATION' : '工程推进批件';
    stepTag = isEn ? `${projectOptions.length} PROJECTS` : `${projectOptions.length} 项进行中`;
    leadText = isEn
      ? 'Select an active multi-turn project to advance by +1 step immediately:'
      : '请选择 1 项进行中的长期工程，立即推进 +1 步进度：';
  } else if (activeMode === 'enemy_regime_select') {
    kicker = isEn ? 'REPEAL ORDER' : '体制拆除令';
    stepTag = isEn ? `${enemyOngoingOptions.length} ACTIVE` : `${enemyOngoingOptions.length} 项敌方体制`;
    leadText = isEn
      ? 'Select which active enemy regime to repeal from the desk immediately:'
      : '请选择要立即拆除的敌方持续体制牌：';
  } else if (activeMode === 'ally_shield_select') {
    kicker = isEn ? 'SHIELD REINFORCEMENT' : '护盾加固令';
    stepTag = isEn ? `${shieldOptions.length} SHIELDS` : `${shieldOptions.length} 面护盾`;
    leadText = isEn
      ? 'Select which allied shield in your 5 center slots receives this reinforcement:'
      : '请选择中央 5 槽位中要接受加固的我方护盾：';
  }

  return (
    <div
      ref={rootRef}
      role={active ? 'dialog' : undefined}
      aria-modal={active || undefined}
      aria-label={cardName}
      tabIndex={-1}
      className="choice-backdrop"
      data-testid={active ? 'ally-target-modal' : undefined}
      data-target-mode={activeMode}
      data-leaving={leaving || undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (hasAnyLockedStep) onStepBack();
        else onCancel();
      }}
    >
      <Hung of="page" loose className="choice-sheet" body="choice-words">
        {/* Letterhead */}
        <p className="choice-head">
          <span className="choice-kicker">{kicker}</span>
          <span className="choice-step-tag">{stepTag}</span>
        </p>

        {/* Card title & guidance */}
        <div className="choice-title-row">
          <h2>{cardName}</h2>
          {cardSub && <span className="choice-subtitle">{cardSub}</span>}
        </div>
        <p className="choice-lead">{leadText}</p>

        {/* Scrollable decision body */}
        <div className="choice-body">
          {/* ================================================================= */}
          {/* MODE 1: DUAL TARGET (enemy_or_boss_and_shield)                    */}
          {/* ================================================================= */}
          {activeMode === 'dual_enemy_and_shield' && (
            <div data-testid="dual-target-panel">
              <div className="choice-ledger">
                <div className="choice-ledger-row" data-testid="dual-step-enemy">
                  <span className={hasEnemyLocked ? 'choice-ledger-done' : 'choice-ledger-pending'}>
                    {hasEnemyLocked
                      ? draft.targetBoss
                        ? isEn
                          ? '☑ Target A: Crisis Pressure (P)'
                          : '☑ 目标 A：已锁定「危机压力（P）」'
                        : isEn
                          ? `☑ Target A: ${lockedEnemyMinion?.name.en ?? 'Enemy'}`
                          : `☑ 目标 A：已锁定「${lockedEnemyMinion?.name.zh ?? '敌方目标'}」`
                      : isEn
                        ? '☐ Target A: Choose enemy card or Crisis Pressure'
                        : '☐ 目标 A：待选择敌方牌或危机压力'}
                  </span>
                  {hasEnemyLocked && enemyOptions.length + (canTargetBoss ? 1 : 0) > 1 && (
                    <button
                      type="button"
                      className="choice-inline-link"
                      onClick={() => onClearDraftStep('enemy')}
                    >
                      {isEn ? 'Change' : '改选'}
                    </button>
                  )}
                </div>

                <div className="choice-ledger-row" data-testid="dual-step-shield">
                  <span className={hasShieldLocked ? 'choice-ledger-done' : 'choice-ledger-pending'}>
                    {hasShieldLocked
                      ? isEn
                        ? `☑ Target B: ${lockedShieldMinion?.name.en ?? 'Shield'} (${lockedShieldMinion?.hp ?? 0})`
                        : `☑ 目标 B：已锁定「${lockedShieldMinion?.name.zh ?? '我方护盾'}」（${lockedShieldMinion?.hp ?? 0}）`
                      : isReserveRelease
                        ? isEn
                          ? '☐ Target B: Choose allied shield to release'
                          : '☐ 目标 B：待选择要释储的我方护盾'
                        : isEn
                          ? '☐ Target B: Choose allied shield to reinforce (+6)'
                          : '☐ 目标 B：待选择要加固（+6）的我方护盾'}
                  </span>
                  {hasShieldLocked && shieldOptions.length > 1 && (
                    <button
                      type="button"
                      className="choice-inline-link"
                      onClick={() => onClearDraftStep('shield')}
                    >
                      {isEn ? 'Change' : '改选'}
                    </button>
                  )}
                </div>
              </div>

              {dualNeedsEnemy && (
                <section className="choice-section">
                  <p className="choice-section-label">
                    <span>{isEn ? 'A · Hostile Targets' : '目标 A · 选择敌方目标'}</span>
                  </p>
                  <div className="choice-list">
                    {canTargetBoss && (
                      <button
                        type="button"
                        className="choice-item"
                        data-testid="ally-modal-target-boss"
                        onClick={onSelectBoss}
                      >
                        <div className="choice-item-top">
                          <span className="choice-item-left">
                            <span className="choice-item-num">{itemMarker(0, isEn)}</span>
                            <span className="choice-item-label">
                              <Ring />
                              {isEn ? 'Crisis Pressure (P)' : '直击敌台「危机压力（P）」'}
                            </span>
                          </span>
                          <span className="choice-item-badge" data-tone="hot">
                            {isEn ? `NOW P ${state.boss.power}` : `当前 P ${state.boss.power}`}
                          </span>
                        </div>
                        <p className="choice-item-desc">
                          {isFxIntervene
                            ? isEn
                              ? 'Directly reduce Crisis Pressure by 7'
                              : '无视阻挡，直接使危机压力（P）-7'
                            : lockedShieldMinion
                              ? isEn
                                ? `Directly reduce Crisis Pressure by ${Math.round(lockedShieldMinion.hp * 0.6)}`
                                : `按所选护盾 60% 直接使危机压力（P）-${Math.round(lockedShieldMinion.hp * 0.6)}`
                              : isEn
                                ? 'Directly reduce Crisis Pressure by 60% of released shield HP'
                                : '按所选护盾耐久的 60% 直接降低危机压力（P）'}
                        </p>
                      </button>
                    )}

                    {enemyOptions.map((m, idx) => (
                      <button
                        key={m.instanceId}
                        type="button"
                        className="choice-item"
                        data-testid={`ally-modal-target-enemy-${m.cardId}`}
                        onClick={() => onSelectEnemy(m.instanceId)}
                      >
                        <div className="choice-item-top">
                          <span className="choice-item-left">
                            <span className="choice-item-num">
                              {itemMarker(idx + (canTargetBoss ? 1 : 0), isEn)}
                            </span>
                            <span className="choice-item-label">
                              <Ring />
                              {isEn ? m.name.en : m.name.zh}
                            </span>
                          </span>
                          <span className="choice-item-badge" data-tone="hot">
                            HP {m.hp}
                          </span>
                        </div>
                        <p className="choice-item-desc">
                          {isFxIntervene
                            ? isEn
                              ? 'Deal 12 damage to this enemy card'
                              : '对该敌方牌造成 12 点伤害'
                            : lockedShieldMinion
                              ? isEn
                                ? `Deal ${lockedShieldMinion.hp} damage to this enemy card`
                                : `对该敌方牌造成 ${lockedShieldMinion.hp} 点伤害`
                              : isEn
                                ? 'Deal damage equal to 100% of released shield HP'
                                : '按所选护盾 100% 耐久对该敌方牌造成伤害'}
                        </p>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {dualNeedsShield && (
                <section className="choice-section">
                  <p className="choice-section-label">
                    <span>
                      {isReserveRelease
                        ? isEn
                          ? 'B · Allied Shield to Release'
                          : '目标 B · 选择要释储的我方护盾'
                        : isEn
                          ? 'B · Allied Shield to Reinforce'
                          : '目标 B · 选择要加固的我方护盾'}
                    </span>
                  </p>
                  <div className="choice-list">
                    {shieldOptions.map((m, idx) => {
                      const restoreAmt = Math.ceil(m.hp * 0.5);
                      return (
                        <button
                          key={m.instanceId}
                          type="button"
                          className="choice-item"
                          data-testid={`ally-modal-target-shield-${m.cardId}`}
                          onClick={() => onSelectShield(m.instanceId)}
                        >
                          <div className="choice-item-top">
                            <span className="choice-item-left">
                              <span className="choice-item-num">{itemMarker(idx, isEn)}</span>
                              <span className="choice-item-label">
                                <Ring />
                                {isEn ? m.name.en : m.name.zh}
                              </span>
                            </span>
                            <span className="choice-item-badge" data-tone="ok">
                              {guardLabel(m.guardStat, isEn)} · {m.hp}
                              {isFxIntervene ? ` → ${m.hp + 6}` : ''}
                            </span>
                          </div>
                          <p className="choice-item-desc">
                            {isFxIntervene
                              ? isEn
                                ? `Reinforce shield durability: ${m.hp} -> ${m.hp + 6} HP`
                                : `加固该护盾 +6 点，耐久升至 ${m.hp + 6}`
                              : isEn
                                ? `Release for ${m.hp} dmg & restore ${guardLabel(m.guardStat, true)} +${restoreAmt}`
                                : `释储造成 ${m.hp} 伤，并回复 ${guardLabel(m.guardStat, false)} +${restoreAmt}`}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* MODE 2: SWISS FX SWAP LINE (Shield + New Guard Stat)              */}
          {/* ================================================================= */}
          {activeMode === 'swap_line' && (
            <div data-testid="swap-line-choices">
              <div className="choice-ledger">
                <div className="choice-ledger-row">
                  <span className="typed">{getStatTransferPreview(state, isEn)}</span>
                  {selectedSwapShield && shieldOptions.length > 1 && (
                    <button
                      type="button"
                      className="choice-inline-link"
                      onClick={() => onClearDraftStep('shield')}
                    >
                      {isEn ? 'Switch shield' : '改选护盾'}
                    </button>
                  )}
                </div>
              </div>

              {!selectedSwapShield ? (
                <section className="choice-section">
                  <p className="choice-section-label">
                    <span>{isEn ? 'Step 1 · Select Allied Shield' : '第一步 · 选择目标护盾'}</span>
                  </p>
                  <div className="choice-list">
                    {shieldOptions.map((m, idx) => (
                      <button
                        key={m.instanceId}
                        type="button"
                        className="choice-item"
                        data-testid={`swap-pick-shield-${m.cardId}`}
                        onClick={() => onSelectShield(m.instanceId)}
                      >
                        <div className="choice-item-top">
                          <span className="choice-item-left">
                            <span className="choice-item-num">{itemMarker(idx, isEn)}</span>
                            <span className="choice-item-label">
                              <Ring />
                              {isEn ? m.name.en : m.name.zh}
                            </span>
                          </span>
                          <span className="choice-item-badge" data-tone="ok">
                            {guardLabel(m.guardStat, isEn)} · {m.hp} → {m.hp + 8}
                          </span>
                        </div>
                        <p className="choice-item-desc">
                          {m.guardStat === 'ALL'
                            ? isEn
                              ? 'Omni-shield keeps ALL guard and gains +8 HP'
                              : '全属护盾保持「全属」不降级，耐久 +8'
                            : isEn
                              ? 'Select to choose its new guarded indicator (CT / FS / RO)'
                              : '点选后指定新的守护指标（CT / FS / RO）'}
                        </p>
                      </button>
                    ))}
                  </div>
                </section>
              ) : (
                <section className="choice-section">
                  <div className="choice-picked-box">
                    <strong>
                      {isEn ? selectedSwapShield.name.en : selectedSwapShield.name.zh}
                    </strong>
                    <span className="choice-item-badge" data-tone="ok">
                      {guardLabel(selectedSwapShield.guardStat, isEn)} · {selectedSwapShield.hp} →{' '}
                      {selectedSwapShield.hp + 8}
                    </span>
                  </div>

                  {selectedSwapShield.guardStat === 'ALL' ? (
                    <div className="choice-list">
                      <button
                        type="button"
                        className="choice-item"
                        data-testid={`choice-swap-${selectedSwapShield.cardId}-ALL`}
                        onClick={() => onSelectSwapConfirm(selectedSwapShield.instanceId, 'FS')}
                      >
                        <div className="choice-item-top">
                          <span className="choice-item-left">
                            <span className="choice-item-num">{itemMarker(0, isEn)}</span>
                            <span className="choice-item-label">
                              <Ring />
                              {isEn ? 'Confirm Reinforce ALL Shield' : '确认加固全属护盾'}
                            </span>
                          </span>
                          <span className="choice-item-badge" data-tone="ok">
                            {selectedSwapShield.hp} → {selectedSwapShield.hp + 8}
                          </span>
                        </div>
                        <p className="choice-item-desc">
                          {isEn
                            ? 'Keep ALL-stat guard intact and add +8 durability'
                            : '保留全属共用护盾属性，并将耐久提升 +8'}
                        </p>
                      </button>
                    </div>
                  ) : (
                    <div className="choice-list">
                      {(['CT', 'FS', 'RO'] as const).map((stKey, idx) => {
                        const meta = STAT_META[stKey];
                        const isCurrent = selectedSwapShield.guardStat === stKey;
                        return (
                          <button
                            key={stKey}
                            type="button"
                            className="choice-item"
                            data-testid={`choice-swap-${selectedSwapShield.cardId}-${stKey}`}
                            onClick={() => onSelectSwapConfirm(selectedSwapShield.instanceId, stKey)}
                          >
                            <div className="choice-item-top">
                              <span className="choice-item-left">
                                <span className="choice-item-num">{itemMarker(idx, isEn)}</span>
                                <span className="choice-item-label">
                                  <Ring />
                                  {isEn
                                    ? `Guard ${stKey} · ${meta.en}`
                                    : `转为守护 ${stKey}（${meta.zh}）`}
                                </span>
                              </span>
                              <span className="choice-item-badge">
                                {isEn ? `NOW ${state.stats[stKey]}` : `当前 ${state.stats[stKey]}`}
                              </span>
                            </div>
                            <p className="choice-item-desc">
                              {isCurrent
                                ? isEn
                                  ? `Keep guarding ${stKey} and reinforce shield to ${selectedSwapShield.hp + 8} HP`
                                  : `保持守护 ${stKey}，并将护盾耐久加固至 ${selectedSwapShield.hp + 8}`
                                : isEn
                                  ? `Switch shield guard to ${stKey} and reinforce to ${selectedSwapShield.hp + 8} HP`
                                  : `将护盾改写为守护 ${stKey}，同时耐久加固至 ${selectedSwapShield.hp + 8}`}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* MODE 3: FORWARD GUIDANCE (Unit Quota vs Advance Active Project)   */}
          {/* ================================================================= */}
          {activeMode === 'forward_guidance' && (
            <div className="choice-list" data-testid="forward-guidance-choices">
              <button
                type="button"
                disabled={!canChooseForwardUnitQuota}
                className="choice-item"
                data-testid="choice-forward-unit"
                onClick={() => onSelectForwardChoice('unit_quota')}
              >
                <div className="choice-item-top">
                  <span className="choice-item-left">
                    <span className="choice-item-num">{itemMarker(0, isEn)}</span>
                    <span className="choice-item-label">
                      <Ring />
                      {isEn ? '+1 Unit Deployment This Turn' : '本回合机构部署次数 +1'}
                    </span>
                  </span>
                  <span className="choice-item-badge" data-tone={canChooseForwardUnitQuota ? 'ok' : undefined}>
                    {canChooseForwardUnitQuota
                      ? `${state.minionPlaysLeft} → ${state.minionPlaysLeft + 1}`
                      : isEn
                        ? 'LOCKED'
                        : '已锁定'}
                  </span>
                </div>
                <p className="choice-item-desc">
                  {canChooseForwardUnitQuota
                    ? isEn
                      ? 'Gain 1 extra blue Unit Action this turn, plus 50% off your next policy cost'
                      : '额外获得 1 盏蓝灯（可再部署 1 张机构/护盾牌），且下张政策费用减半'
                    : isEn
                      ? 'Unit actions stay locked at 0 while MPC Charter is active'
                      : '「货币政策委员会」在场时机构次数固定为 0，无法选择此项'}
                </p>
              </button>

              {projectOptions.map((proj, idx) => {
                const cur = proj.projectProgress ?? 0;
                const target = proj.projectTarget ?? 2;
                const nextStep = Math.min(target, cur + 1);
                const def = CARD_CATALOG[proj.cardId];
                const payoff = def?.projectSpec?.payoffSummary;
                const completesNow = nextStep >= target;
                return (
                  <button
                    key={proj.instanceId}
                    type="button"
                    className="choice-item"
                    data-testid={`choice-forward-project-${proj.cardId}`}
                    onClick={() => onSelectForwardChoice('advance_project', proj.instanceId)}
                  >
                    <div className="choice-item-top">
                      <span className="choice-item-left">
                        <span className="choice-item-num">{itemMarker(idx + 1, isEn)}</span>
                        <span className="choice-item-label">
                          <Ring />
                          {isEn ? `Advance ${proj.name.en}` : `推进工程「${proj.name.zh}」`}
                        </span>
                      </span>
                      <span
                        className="choice-item-badge"
                        data-tone={completesNow ? 'hot' : 'ok'}
                      >
                        {cur}/{target} → {nextStep}/{target}
                      </span>
                    </div>
                    {payoff && (
                      <p className="choice-item-desc" data-emphasis={completesNow || undefined}>
                        {completesNow
                          ? isEn
                            ? `Completes now: ${payoff.en}`
                            : `立即达成 2/2 爆发：${payoff.zh}`
                          : isEn
                            ? `Completion payoff: ${payoff.en}`
                            : `完成爆发收益：${payoff.zh}`}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* ================================================================= */}
          {/* MODE 4: MULTI-PROJECT SELECT (e.g. intl_germany_kfw)              */}
          {/* ================================================================= */}
          {activeMode === 'project_select' && (
            <div className="choice-list" data-testid="project-target-choices">
              {projectOptions.map((proj, idx) => {
                const cur = proj.projectProgress ?? 0;
                const target = proj.projectTarget ?? 2;
                const nextStep = Math.min(target, cur + 1);
                const def = CARD_CATALOG[proj.cardId];
                const payoff = def?.projectSpec?.payoffSummary;
                const completesNow = nextStep >= target;
                return (
                  <button
                    key={proj.instanceId}
                    type="button"
                    className="choice-item"
                    data-testid={`choice-project-${proj.cardId}`}
                    onClick={() => onSelectProject(proj.instanceId)}
                  >
                    <div className="choice-item-top">
                      <span className="choice-item-left">
                        <span className="choice-item-num">{itemMarker(idx, isEn)}</span>
                        <span className="choice-item-label">
                          <Ring />
                          {isEn ? proj.name.en : proj.name.zh}
                        </span>
                      </span>
                      <span className="choice-item-badge" data-tone={completesNow ? 'hot' : 'ok'}>
                        {cur}/{target} → {nextStep}/{target}
                      </span>
                    </div>
                    {payoff && (
                      <p className="choice-item-desc" data-emphasis={completesNow || undefined}>
                        {completesNow
                          ? isEn
                            ? `Completes now: ${payoff.en}`
                            : `立即完成爆发：${payoff.zh}`
                          : isEn
                            ? payoff.en
                            : payoff.zh}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* ================================================================= */}
          {/* MODE 5: MULTI ENEMY REGIME SELECT (Rodrigazo / DM Reform)         */}
          {/* ================================================================= */}
          {activeMode === 'enemy_regime_select' && (
            <div className="choice-list" data-testid="enemy-regime-choices">
              {enemyOngoingOptions.map((reg, idx) => {
                const def = CARD_CATALOG[reg.cardId];
                const line = def
                  ? isEn
                    ? def.effectLinesEn[0] ?? def.effectSummary.en
                    : def.effectLinesZh[0] ?? def.effectSummary.zh
                  : '';
                return (
                  <button
                    key={reg.instanceId}
                    type="button"
                    className="choice-item"
                    data-testid={`choice-enemy-regime-${reg.cardId}`}
                    onClick={() => onSelectEnemyOngoing(reg.instanceId)}
                  >
                    <div className="choice-item-top">
                      <span className="choice-item-left">
                        <span className="choice-item-num">{itemMarker(idx, isEn)}</span>
                        <span className="choice-item-label">
                          <Ring />
                          {isEn ? reg.name.en : reg.name.zh}
                        </span>
                      </span>
                      <span className="choice-item-badge" data-tone="hot">
                        {isEn ? 'REPEAL' : '拆除'}
                      </span>
                    </div>
                    {line && <p className="choice-item-desc">{line}</p>}
                  </button>
                );
              })}
            </div>
          )}

          {/* ================================================================= */}
          {/* MODE 6: SINGLE ALLIED SHIELD SELECT (2+ shields, e.g. Blindaje)   */}
          {/* ================================================================= */}
          {activeMode === 'ally_shield_select' && (
            <div className="choice-list" data-testid="ally-shield-choices">
              {shieldOptions.map((m, idx) => {
                const bonus =
                  activeCard.id === 'ar2_imf_blindaje'
                    ? 14
                    : activeCard.id === 'ar2_corralito'
                      ? 18
                      : 0;
                return (
                  <button
                    key={m.instanceId}
                    type="button"
                    className="choice-item"
                    data-testid={`choice-ally-shield-${m.cardId}`}
                    onClick={() => onSelectShield(m.instanceId)}
                  >
                    <div className="choice-item-top">
                      <span className="choice-item-left">
                        <span className="choice-item-num">{itemMarker(idx, isEn)}</span>
                        <span className="choice-item-label">
                          <Ring />
                          {isEn ? m.name.en : m.name.zh}
                        </span>
                      </span>
                      <span className="choice-item-badge" data-tone="ok">
                        {guardLabel(m.guardStat, isEn)} · {m.hp}
                        {bonus > 0 ? ` → ${m.hp + bonus}` : ''}
                      </span>
                    </div>
                    <p className="choice-item-desc">
                      {bonus > 0
                        ? isEn
                          ? `Reinforce this shield by +${bonus} durability`
                          : `为该护盾加固 +${bonus} 点耐久`
                        : isEn
                          ? 'Select this allied shield'
                          : '选中此我方护盾'}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Paper footer controls */}
        <footer className="choice-foot">
          {hasAnyLockedStep ? (
            <button
              type="button"
              className="choice-foot-btn"
              data-testid="btn-target-step-back"
              onClick={onStepBack}
            >
              {isEn ? '← Previous step' : '← 回退上一步'}
            </button>
          ) : (
            <span className="choice-foot-hint">
              {isEn ? '↑↓ / Click to endorse' : '点选或 ↑↓ 批示'}
            </span>
          )}
          <button
            type="button"
            className="choice-foot-btn"
            data-testid="btn-ally-modal-cancel"
            onClick={onCancel}
          >
            {isEn ? 'Cancel' : '暂不出此牌'} <kbd>Esc</kbd>
          </button>
        </footer>
      </Hung>
    </div>
  );
};
