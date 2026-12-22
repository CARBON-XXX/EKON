import type {
  CardId,
  EnemyRole,
  GameEvent,
  GameState,
  KillVariant,
  LanguageMode,
  MinionInstance,
  OngoingInstance,
  StagedPolicyCard,
  StatKey,
  Stats,
} from '../engine/types';
import { CARD_CATALOG } from '../engine/cards';
import { audioDirector } from '../audio/AudioDirector';
import { computeDialRollDurationMs } from '../scene/PedestalCanvasTexture';
import {
  ANCHOR_POSITIONS,
  PARCHMENT_LEDGER_BOUNDS,
  STATUE_LAYOUT,
  getEnemyKillCameraPreset,
  getEnemySlotCameraPreset,
  getEnemySlotPos,
  getPlayerOngoingAnchor,
  getPlayerSlotPos,
  getStagedPolicyAnchor,
  getStatueCameraPreset,
  resolveEntityWorldPos,
} from '../scene/spatialAnchors';
import {
  createZeroStats,
  type BeatRuntimeContext,
  type CardActivationTrigger,
  type CardFlightStyle,
  type ChoreographyBeat,
  type ChoreographyBeatKind,
  type CurseExit,
  type StagedPolicyVanishItem,
  type StagedPolicyVanishReason,
} from './types';

/**
 * V3.4 Three Solemn Archival Conduit Tones (P0-2: Zero neon / mobile-magic hues!)
 * - Crimson Ink: crisis damage, attacks, HQ->statue drain
 * - Matte Antique Gold: fiscal/domestic buffs, shields, Enemy HQ suppression
 * - Prussian Steel Blue: liquidity, 5 INTL comparator cards, orderly unchaining
 */
const CONDUIT_CRIMSON: readonly [string, string] = ['#8E1E1A', '#4A0D0B'];
const CONDUIT_GOLD: readonly [string, string] = ['#B59352', '#6B5329'];
const CONDUIT_PRUSSIAN: readonly [string, string] = ['#2B5878', '#19354B'];

const SHOCK_POLICY_IDS = new Set<string>([
  'ar1_rodrigazo_adjust',
  'ar1_plan_bonex',
  'ar2_pesification_shock',
]);

/** Monotonic global nonces so cleared triggers NEVER collide back to 1 across turns or resets */
let enemyExitNonceSeq = 0;
let nextEnemyHqFlapNonce = 0;
let nextEnemyHqNixieNonce = 0;
let nextTriggerNonceSeq = 0;
const allocTriggerNonce = (): number => ++nextTriggerNonceSeq;

function fireCardActivation(
  ctx: BeatRuntimeContext,
  params: Omit<CardActivationTrigger, 'id' | 'nonce'>,
): void {
  if (ctx.emitCardActivation) {
    ctx.emitCardActivation(params);
    return;
  }
  const nonce = allocTriggerNonce();
  ctx.updateChoreography((p) => ({
    ...p,
    cardActivations: [
      ...(p.cardActivations ?? []).slice(-7),
      { ...params, id: `act_${nonce}`, nonce },
    ],
  }));
}

function buildStagedPolicyVanishItems(
  stagedList: StagedPolicyCard[],
  reason: StagedPolicyVanishReason,
  nonce: number,
  staggerMs: number,
  durationMs: number,
): StagedPolicyVanishItem[] {
  const total = stagedList.length;
  const compactStack = total >= 4;
  const scale = compactStack ? 0.64 : 0.66;
  return stagedList.map((staged, idx) => ({
    id: `vanish_${reason}_${nonce}_${staged.playId}`,
    playId: staged.playId,
    cardId: staged.cardId,
    pos: getStagedPolicyAnchor(idx, total),
    scale,
    tiltZ: (idx % 2 === 0 ? -1 : 1) * 0.014,
    isIntl: isIntlCardId(staged.cardId),
    reason,
    delayMs: Math.round(idx * staggerMs),
    durationMs: Math.round(durationMs),
  }));
}

/** Extra close-up reaction hold after every enemy death animation finishes (0.5s at 1x) */
const DEATH_POST_HOLD_MS = 500;

/** Crisp staggered launch interval between cards in a cohesive multi-card enemy drop wave (ms @ 1x) */
const ENEMY_WAVE_STAGGER_MS = 160;

/** Dedicated rotating spotlight reading time for each newly dropped enemy card (2s @ 1x) */
const ENEMY_SPOTLIGHT_DURATION_MS = 2000;

function isIntlCardId(cardId: CardId | undefined): boolean {
  if (!cardId || cardId === 'ar2_corralito_gate') return false;
  const def = CARD_CATALOG[cardId];
  return Boolean(def?.origin?.startsWith('intl_'));
}

function isPierceCardId(cardId: CardId | undefined): boolean {
  if (!cardId || cardId === 'ar2_corralito_gate') return false;
  return Boolean(CARD_CATALOG[cardId]?.pierceTaunt);
}

/** Dignified localized 3D floating delta labels (P0-3: zero raw "+10 SHIELD" / "-6 P" / "HQ -9") */
function formatStatDelta(stat: StatKey, amt: number, lang: LanguageMode): string {
  const sign = amt > 0 ? `+${amt}` : `${amt}`;
  if (lang === 'en') {
    const label = stat === 'CT' ? 'Inflation Control' : stat === 'FS' ? 'Financial Stability' : 'Real Output';
    return `${label} ${sign}`;
  }
  const label = stat === 'CT' ? '通胀控制' : stat === 'FS' ? '金融稳定' : '实体产出';
  return `${label} ${sign}`;
}

function formatCrisisDelta(amt: number, lang: LanguageMode): string {
  const sign = amt > 0 ? `+${amt}` : `${amt}`;
  return lang === 'en' ? `Crisis ${sign}` : `危机压力 ${sign}`;
}

function formatShieldDelta(amt: number, blocked: boolean, lang: LanguageMode): string {
  if (blocked) {
    return lang === 'en' ? `Blocked -${amt}` : `格挡 -${amt}`;
  }
  return lang === 'en' ? `Shield +${amt}` : `护盾 +${amt}`;
}

function formatHqHit(amt: number, lang: LanguageMode): string {
  return lang === 'en' ? `Indicator -${amt}` : `指标扣减 -${amt}`;
}

function formatMinionDmg(amt: number, lang: LanguageMode): string {
  return lang === 'en' ? `Damage -${amt}` : `伤害 -${amt}`;
}

function shallowCloneState(s: GameState): GameState {
  return {
    ...s,
    stats: { ...s.stats },
    turnStartStats: s.turnStartStats ? { ...s.turnStartStats } : { ...s.stats },
    turnPlayerStatCons: s.turnPlayerStatCons ? { ...s.turnPlayerStatCons } : createZeroStats(),
    turnPlayerStatGains: s.turnPlayerStatGains ? { ...s.turnPlayerStatGains } : createZeroStats(),
    stagedPolicyCards: (s.stagedPolicyCards ?? []).map((p) => ({ ...p })),
    turnPlayedActions: [...(s.turnPlayedActions ?? [])],
    turnUndoablePlayIds: [...(s.turnUndoablePlayIds ?? [])],
    boss: { ...s.boss },
    hand: [...s.hand],
    playerMinions: s.playerMinions.map((m) => ({ ...m })),
    enemyMinions: s.enemyMinions.map((m) => ({ ...m })),
    playerOngoing: s.playerOngoing.map((o) => ({ ...o })),
    enemyOngoing: s.enemyOngoing.map((o) => ({ ...o })),
  };
}

// Statue stat-change feedback is driven progressively by VitalPedestals' rolling mechanical wheel audio.

function setStatsExplicit(prev: GameState, targetValues: Partial<Stats>): GameState {
  const next = shallowCloneState(prev);
  for (const key of ['CT', 'FS', 'RO'] as const) {
    const val = targetValues[key];
    if (val !== undefined) {
      next.stats[key] = prev.mode === 'tutorial' ? Math.max(0, val) : val;
    }
  }
  return next;
}

function fireMultiStatuePulses(
  ctx: BeatRuntimeContext,
  entries: Array<{ stat: StatKey; delta: number; afterValue: number }>,
): void {
  if (entries.length === 0) return;
  const stamped = entries.map((item) => ({
    ...item,
    statNonce: allocTriggerNonce(),
    pulseNonce: allocTriggerNonce(),
  }));
  ctx.updateChoreography((p) => {
    const nextPulses = { ...p.statuePulses };
    let lastPulse = p.statuePulse;
    for (const item of stamped) {
      nextPulses[item.stat] = {
        nonce: item.statNonce,
        delta: item.delta,
        afterValue: item.afterValue,
      };
      lastPulse = {
        nonce: item.pulseNonce,
        stat: item.stat,
        delta: item.delta,
        afterValue: item.afterValue,
      };
    }
    return {
      ...p,
      statuePulse: lastPulse,
      statuePulses: nextPulses,
    };
  });
}

function patchBossPower(prev: GameState, delta: number): GameState {
  const next = shallowCloneState(prev);
  next.boss.power = Math.max(0, prev.boss.power + delta);
  return next;
}

function upsertMinionFromTruth(
  prev: GameState,
  truth: GameState,
  side: 'player' | 'enemy',
  instanceId?: string,
  cardId?: string,
): GameState {
  const next = shallowCloneState(prev);
  const srcList: MinionInstance[] =
    side === 'player' ? truth.playerMinions : truth.enemyMinions;
  const dstList: MinionInstance[] =
    side === 'player' ? next.playerMinions : next.enemyMinions;

  const found =
    (instanceId ? srcList.find((m) => m.instanceId === instanceId) : undefined) ??
    (cardId
      ? srcList.find(
          (m) => m.cardId === cardId && !dstList.some((d) => d.instanceId === m.instanceId),
        )
      : undefined);

  if (found) {
    const existingIdx = dstList.findIndex((m) => m.instanceId === found.instanceId);
    if (existingIdx >= 0) {
      dstList[existingIdx] = { ...found };
    } else {
      dstList.push({ ...found });
    }
  }
  return next;
}

function patchMinionHp(
  prev: GameState,
  side: 'player' | 'enemy',
  instanceId: string | undefined,
  deltaHp: number,
): GameState {
  if (!instanceId) return prev;
  const next = shallowCloneState(prev);
  const list = side === 'player' ? next.playerMinions : next.enemyMinions;
  const idx = list.findIndex((m) => m.instanceId === instanceId);
  if (idx >= 0) {
    list[idx] = { ...list[idx], hp: Math.max(0, list[idx].hp + deltaHp) };
  }
  return next;
}

function incapacitateMinion(
  prev: GameState,
  instanceId: string | undefined,
): GameState {
  if (!instanceId) return prev;
  const next = shallowCloneState(prev);
  const idx = next.enemyMinions.findIndex((m) => m.instanceId === instanceId);
  if (idx >= 0) {
    next.enemyMinions[idx] = {
      ...next.enemyMinions[idx],
      hp: 0,
      incapacitated: true,
    };
  }
  return next;
}

function removeMinion(
  prev: GameState,
  side: 'player' | 'enemy',
  instanceId: string | undefined,
): GameState {
  if (!instanceId) return prev;
  const next = shallowCloneState(prev);
  if (side === 'player') {
    next.playerMinions = next.playerMinions.filter((m) => m.instanceId !== instanceId);
  } else {
    next.enemyMinions = next.enemyMinions.filter((m) => m.instanceId !== instanceId);
  }
  return next;
}

function upsertOngoingFromTruth(
  prev: GameState,
  truth: GameState,
  instanceId?: string,
  cardId?: string,
): GameState {
  const next = shallowCloneState(prev);
  const found: OngoingInstance | undefined =
    (instanceId ? truth.playerOngoing.find((o) => o.instanceId === instanceId) : undefined) ??
    (cardId ? truth.playerOngoing.find((o) => o.cardId === cardId) : undefined);

  if (found) {
    const idx = next.playerOngoing.findIndex((o) => o.instanceId === found.instanceId);
    if (idx >= 0) next.playerOngoing[idx] = { ...found };
    else next.playerOngoing.push({ ...found });
  }
  return next;
}

function removePersistent(prev: GameState, instanceId?: string): GameState {
  if (!instanceId) return prev;
  const next = shallowCloneState(prev);
  next.playerOngoing = next.playerOngoing.filter((o) => o.instanceId !== instanceId);
  next.playerMinions = next.playerMinions.filter((m) => m.instanceId !== instanceId);
  return next;
}

function syncOngoingFromTruth(prev: GameState, truth: GameState, instanceId?: string): GameState {
  if (!instanceId) return prev;
  const found = truth.playerOngoing.find((o) => o.instanceId === instanceId);
  if (!found) return prev;
  const next = shallowCloneState(prev);
  const idx = next.playerOngoing.findIndex((o) => o.instanceId === instanceId);
  if (idx >= 0) next.playerOngoing[idx] = { ...found };
  else next.playerOngoing.push({ ...found });
  return next;
}

function groupEventsByCausality(events: GameEvent[]): GameEvent[][] {
  const groups: GameEvent[][] = [];
  let currentGroup: GameEvent[] = [];
  let currentGroupId: number | undefined;

  for (const ev of events) {
    if (ev.groupId !== undefined && ev.groupId === currentGroupId && currentGroup.length > 0) {
      currentGroup.push(ev);
    } else {
      if (currentGroup.length > 0) groups.push(currentGroup);
      currentGroup = [ev];
      currentGroupId = ev.groupId;
    }
  }
  if (currentGroup.length > 0) groups.push(currentGroup);
  return groups;
}

function getTurnEndGroupPriority(
  group: GameEvent[],
  hasTurnStarted: boolean,
  hasSequenceOutcome: boolean,
): number {
  // TrainingGround opening enemy drop-in precedes combat resolution
  if (
    !hasTurnStarted &&
    !hasSequenceOutcome &&
    group.some((e) => e.type === 'ENEMY_CARD_DROP_IN' && e.phase === 'turn_start')
  ) {
    return 0;
  }
  // 1. 我方政策 (player ongoing regimes / 2-step projects)
  if (group.some((e) => e.phase === 'player_ongoing_tick')) return 15;
  // 2. 我方单位 (player institutions: auto-strike, healing)
  if (group.some((e) => e.phase === 'player_minion_tick')) return 20;
  // 2.5 统一敌方退场清算 (all player-action + project + institution kills liquidated together before enemy turn!)
  if (
    group.some(
      (e) =>
        e.phase === 'incapacitated_cleanup' &&
        e.detail !== 'retaliation_death' &&
        e.detail !== 'retaliation_mother_collapse',
    )
  ) {
    return 25;
  }
  // 3. 敌方政策 (retained enemy curses / enemy ongoing effects)
  if (
    group.some(
      (e) =>
        e.phase === 'hand_cleanup' ||
        e.source?.kind === 'enemy_ongoing' ||
        e.target?.kind === 'enemy_ongoing',
    )
  ) {
    return 30;
  }
  // 4. 敌方单位 (surviving enemy minions & tutorial direct crisis attack)
  if (group.some((e) => e.phase === 'enemy_minion_attack')) return 40;
  if (group.some((e) => e.phase === 'boss_attack')) return 45;
  // 4.5 反击退场清算 (shield-retaliation kills liquidated together with full close-ups after enemy attacks)
  if (group.some((e) => e.phase === 'incapacitated_cleanup')) return 47;
  // 7a. Next turn start & incoming wave drop-in (strictly after Step 5 Statues & Step 6 Enemy HQ Close-Up)
  if (group.some((e) => e.type === 'TURN_STARTED' || e.phase === 'turn_start')) return 70;
  // 7b. Final resolution / outcome
  if (group.some((e) => e.phase === 'resolution' || e.type === 'OUTCOME_REACHED')) return 80;
  return 50;
}

function orderTurnEndGroups(
  rawGroups: GameEvent[][],
  hasTurnStarted: boolean,
  hasSequenceOutcome: boolean,
): GameEvent[][] {
  return rawGroups
    .map((group, idx) => ({
      group,
      idx,
      priority: getTurnEndGroupPriority(group, hasTurnStarted, hasSequenceOutcome),
    }))
    .sort((a, b) => a.priority - b.priority || a.idx - b.idx)
    .map((item) => item.group);
}

export interface CompileSequenceResult {
  beats: ChoreographyBeat[];
  initialPresented: GameState;
  isTurnSequence: boolean;
  hasTurnStarted: boolean;
}

/**
 * V3.4 KARDS x Inscryption Causality Beat Compiler:
 * - P0-1: Passes exact sequencer timing into flight/stamp triggers (single synchronized impact!)
 * - P0-2: Matte paper/ink/brass VFX & 3 solemn conduit tones (Crimson Ink / Antique Gold / Prussian Blue)
 * - P0-3: Vertical shred/ash & wax-fracture exits + dignified Chinese/English floating deltas
 * - P1: Four distinct physical grammars (POLICY / UNIT / REGIME / ENEMY)
 * - P2: Four rule-turning high-contrast moments (Shock Slam, Regime Lock/Unchain, Curse Exile, INTL Prussian Blue)
 * - Req #12: Dynamic 1 / 2 / 3-Statue subset camera framing across all 7 non-empty subsets
 */
export function compileChoreographyBeats(
  preState: GameState,
  truthState: GameState,
  newEvents: GameEvent[],
  lastHandOrigin: [number, number, number],
  reducedMotion = false,
  lang: LanguageMode = 'bilingual',
  turnStartBossPower?: number,
): CompileSequenceResult {
  const beats: ChoreographyBeat[] = [];
  let beatCounter = 0;
  const nextId = (prefix: string) => `${prefix}_${++beatCounter}`;

  const isTurnSequence = newEvents.some(
    (e) =>
      e.phase === 'incapacitated_cleanup' ||
      e.phase === 'enemy_minion_attack' ||
      e.phase === 'boss_attack' ||
      e.phase === 'player_ongoing_tick' ||
      e.phase === 'player_minion_tick' ||
      e.phase === 'hand_cleanup' ||
      e.phase === 'turn_start' ||
      e.type === 'TURN_STARTED',
  );
  const hasTurnStarted = newEvents.some((e) => e.type === 'TURN_STARTED');
  const hasSequenceOutcome =
    truthState.outcome !== 'ongoing' || newEvents.some((e) => e.type === 'OUTCOME_REACHED');
  const settlesStatsThisRun = isTurnSequence || hasTurnStarted || hasSequenceOutcome;
  const hasEnemyHqVisible =
    truthState.mode !== 'tutorial' || truthState.boss.targetStat !== 'CT';
  const deferEnemyHqVisuals = isTurnSequence && hasEnemyHqVisible;
  const applyBossPowerForBeat = (prev: GameState, delta: number): GameState =>
    deferEnemyHqVisuals ? prev : patchBossPower(prev, delta);

  // Player actions already updated HUD & 3D statues live during the turn; NEVER rewind presented stats
  // back to turn-start baseline at END_TURN. Only settle actual new deltas (ongoing ticks, curses, attacks).
  const initialPresented = shallowCloneState(preState);
  initialPresented.stats = { ...preState.stats };
  const playedEv = newEvents.find((e) => e.type === 'CARD_PLAYED');
  if (playedEv?.cardId) {
    const idx = initialPresented.hand.findIndex(
      (c) => c.cardId === playedEv.cardId && !truthState.hand.some((t) => t.uid === c.uid),
    );
    if (idx >= 0) {
      initialPresented.hand.splice(idx, 1);
    }
  }
  if (isTurnSequence && !playedEv) {
    initialPresented.hand = [];
  }

  const simStateForPos = shallowCloneState(preState);
  const simStats: Stats = { ...initialPresented.stats };

  // Accumulators strictly for new deltas emitted in THIS run (end-of-turn ongoing/minion ticks,
  // retained curses, enemy/boss attacks, or fatal/winning play-card outcomes).
  const accPlayerCons: Stats = createZeroStats();
  const accPlayerGains: Stats = createZeroStats();
  const accEnemyCons: Stats = createZeroStats();
  const enemyHitSources = new Map<StatKey, [number, number, number]>();
  const playerConsSources = new Map<StatKey, [number, number, number]>();
  const playerGainsSources = new Map<StatKey, [number, number, number]>();
  let playerSettlementsEmitted = false;
  let enemySettlementEmitted = false;
  let enemyHqCloseUpEmitted = false;
  let hadEnemyActionThisRun = false;
  let bossShatterEmitted = false;
  let outcomeRevealEmitted = false;
  let pendingBossShatter = false;
  let pendingBossShatterOrigin: [number, number, number] | undefined;
  let pendingOutcomeEv: GameEvent | null = null;
  let ledgerSwept = false;

  // Pre-scan enemy/crisis & player-side stat changes in this run so Settlement ② reconciles cleanly
  const totalEnemyEventsNet: Stats = createZeroStats();
  const playerPhaseEventsNet: Stats = createZeroStats();
  if (settlesStatsThisRun) {
    for (const ev of newEvents) {
      if (ev.type !== 'STAT_CHANGE' || !ev.stat || !ev.amount) continue;
      if (
        ev.phase === 'player_play' ||
        ev.phase === 'player_ongoing_tick' ||
        ev.phase === 'player_minion_tick'
      ) {
        playerPhaseEventsNet[ev.stat] += ev.amount;
      } else {
        totalEnemyEventsNet[ev.stat] += ev.amount;
      }
    }
  }

  // Non-numerical tabletop statue contact feedback: conduits arrive -> statue vibrates + 3D prop reacts!
  // All attack beams, impact shakes, and statue recoil animations complete strictly inside overview (`action_demo`).
  const emitStatueFeedbackBeat = (opts: {
    idPrefix: string;
    changes: Array<{ stat: StatKey; amount: number; sourcePos: [number, number, number] }>;
    positiveTone: readonly [string, string];
    isIntl: boolean;
    conduitStyleForLoss?: 'hq_conduit' | 'lightning';
    showFloating?: boolean;
  }) => {
    if (opts.changes.length === 0) return;
    const agg = new Map<StatKey, { amount: number; sourcePos: [number, number, number] }>();
    for (const item of opts.changes) {
      if (!item.amount) continue;
      const prev = agg.get(item.stat);
      if (prev) {
        prev.amount += item.amount;
      } else {
        agg.set(item.stat, { amount: item.amount, sourcePos: item.sourcePos });
      }
    }
    const entries = Array.from(agg.entries()).filter(([, v]) => v.amount !== 0);
    if (entries.length === 0) return;

    const hasLoss = entries.some(([, info]) => info.amount < 0);

    beats.push({
      id: nextId(opts.idPrefix),
      kind: 'STATUE_FEEDBACK',
      durationMs: reducedMotion ? 300 : 540,
      impactRatio: 0.42,
      cameraHint: 'action_demo',
      onStart: (ctx) => {
        for (const [s, info] of entries) {
          const isLoss = info.amount < 0;
          const tone = isLoss ? CONDUIT_CRIMSON : opts.positiveTone;
          ctx.emitConduit(
            info.sourcePos,
            STATUE_LAYOUT[s].anchorPos,
            tone[0],
            tone[1],
            340,
            isLoss ? (opts.conduitStyleForLoss ?? 'hq_conduit') : 'card_link',
          );
        }
      },
      onImpact: (ctx) => {
        if (hasLoss) {
          ctx.triggerShake(0.085, 110);
        }
        fireMultiStatuePulses(
          ctx,
          entries.map(([s, info]) => ({
            stat: s,
            delta: info.amount,
            afterValue: simStats[s],
          })),
        );
        for (const [s, info] of entries) {
          audioDirector.playStatueTouch(s, info.amount < 0);
          if (opts.showFloating !== false) {
            ctx.emitFloatingNumber(
              STATUE_LAYOUT[s].floatPos,
              formatStatDelta(s, info.amount, lang),
              info.amount < 0 ? 'stat_loss' : opts.isIntl ? 'intl' : 'stat_gain',
            );
          }
        }
      },
    });
  };

  // Unified Statue Close-Up Wheel Settlement beat (1 of the 3 turn settlements: player cons / player gains / enemy cons)
  // Pure numerical presentation: all conduit beams, hit shakes, and statue recoil already finished in overview (`action_demo`).
  const emitUnifiedWheelSettlement = (opts: {
    idPrefix: string;
    kind: Extract<
      ChoreographyBeatKind,
      'STATUE_SETTLE_CONS' | 'STATUE_SETTLE_GAINS' | 'STATUE_SETTLE_ENEMY'
    >;
    targetValues: Partial<Stats>;
    displayDeltas: Partial<Stats>;
    sources: Map<StatKey, [number, number, number]>;
    defaultSource: [number, number, number];
    positiveTone: readonly [string, string];
    isLossBatch: boolean;
    triggerShakeOnImpact?: boolean;
  }): boolean => {
    const entries: Array<{ stat: StatKey; delta: number; afterValue: number }> = [];
    let maxAbsDelta = 0;
    for (const s of ['CT', 'FS', 'RO'] as const) {
      const targetVal = opts.targetValues[s];
      if (targetVal === undefined) continue;
      const actualDelta = targetVal - simStats[s];
      const shownDelta = opts.displayDeltas[s] ?? actualDelta;
      if (actualDelta === 0 && shownDelta === 0) continue;
      entries.push({ stat: s, delta: shownDelta !== 0 ? shownDelta : actualDelta, afterValue: targetVal });
      maxAbsDelta = Math.max(maxAbsDelta, Math.abs(actualDelta || shownDelta));
      simStats[s] = targetVal;
    }
    if (entries.length === 0) return false;

    const focusStats = entries.map((e) => e.stat);
    const isEnemySettlement = opts.kind === 'STATUE_SETTLE_ENEMY';
    // Snappy camera frame-in lead (paired with inter-beat buffer -> ~520ms total glide at 1x, ~99% settled before dial rolls)
    const cameraLeadMs = reducedMotion ? 160 : 320;
    const wheelMs = reducedMotion ? 0 : computeDialRollDurationMs(Math.max(1, maxAbsDelta));
    // Extra +500ms savor hold right after enemy settlement wheels lock so the player can absorb enemy impacts
    const postLatchHoldMs = reducedMotion
      ? isEnemySettlement
        ? 520
        : 260
      : isEnemySettlement
        ? 1080
        : 580;
    const totalMs = cameraLeadMs + wheelMs + postLatchHoldMs;
    const impactRatio = cameraLeadMs / totalMs;
    const camPreset = reducedMotion ? 'action_demo' : getStatueCameraPreset(focusStats);
    const patchMap: Partial<Stats> = {};
    for (const e of entries) patchMap[e.stat] = e.afterValue;

    beats.push({
      id: nextId(opts.idPrefix),
      kind: opts.kind,
      durationMs: totalMs,
      impactRatio,
      cameraHint: camPreset,
      statueTargets: focusStats,
      onImpact: (ctx) => {
        for (const e of entries) {
          ctx.emitFloatingNumber(
            STATUE_LAYOUT[e.stat].floatPos,
            formatStatDelta(e.stat, e.delta, lang),
            e.delta < 0 ? 'stat_loss' : 'stat_gain',
          );
        }
      },
      applyToPresented: (prev) => setStatsExplicit(prev, patchMap),
    });
    return true;
  };

  // Flush Settlement ① (玩家牌 cons) and Settlement ② (玩家牌 gains) right before enemy attacks!
  const flushPlayerSettlements = () => {
    if (playerSettlementsEmitted) return;
    playerSettlementsEmitted = true;

    // ① 玩家端负向结算（回合末持续体制/机构负向触发或致胜/致败出牌）
    const consTargets: Partial<Stats> = {};
    const consDeltas: Partial<Stats> = {};
    for (const s of ['CT', 'FS', 'RO'] as const) {
      if (accPlayerCons[s] < 0) {
        const raw = simStats[s] + accPlayerCons[s];
        const netAfterPlayer = preState.stats[s] + playerPhaseEventsNet[s];
        // Prevent surviving stats from falsely flashing 0 mid-settlement when gains offset costs
        const minFloor =
          raw <= 0 && netAfterPlayer >= 1
            ? 1
            : preState.mode === 'tutorial'
              ? 0
              : Math.min(raw, 0);
        const clamped = raw <= 0 ? Math.max(minFloor, raw) : raw;
        const finalTarget = Math.min(100, clamped);
        if (finalTarget !== simStats[s]) {
          consTargets[s] = finalTarget;
          consDeltas[s] = finalTarget - simStats[s];
        }
      }
    }
    emitUnifiedWheelSettlement({
      idPrefix: 'settle_player_cons',
      kind: 'STATUE_SETTLE_CONS',
      targetValues: consTargets,
      displayDeltas: consDeltas,
      sources: playerConsSources,
      defaultSource: ANCHOR_POSITIONS.centerPolicyCast,
      positiveTone: CONDUIT_GOLD,
      isLossBatch: true,
      triggerShakeOnImpact: true,
    });

    // ② 玩家端增益结算（与回合末持续体制/机构触发精确对齐，无回跳）
    const gainsTargets: Partial<Stats> = {};
    const gainsDeltas: Partial<Stats> = {};
    for (const s of ['CT', 'FS', 'RO'] as const) {
      const rawAfterPlayer = preState.stats[s] + playerPhaseEventsNet[s];
      const exactAfterPlayer =
        preState.mode === 'tutorial'
          ? Math.max(0, Math.min(100, rawAfterPlayer))
          : Math.min(100, rawAfterPlayer);
      if (accPlayerGains[s] > 0) {
        const expected =
          totalEnemyEventsNet[s] === 0 ? truthState.stats[s] : exactAfterPlayer;
        if (expected !== simStats[s]) {
          gainsTargets[s] = expected;
          gainsDeltas[s] = expected - simStats[s];
        }
      } else if (totalEnemyEventsNet[s] === 0 && simStats[s] !== truthState.stats[s]) {
        gainsTargets[s] = truthState.stats[s];
        gainsDeltas[s] = truthState.stats[s] - simStats[s];
      } else if (simStats[s] !== exactAfterPlayer) {
        gainsTargets[s] = exactAfterPlayer;
        gainsDeltas[s] = exactAfterPlayer - simStats[s];
      }
    }
    emitUnifiedWheelSettlement({
      idPrefix: 'settle_player_gains',
      kind: 'STATUE_SETTLE_GAINS',
      targetValues: gainsTargets,
      displayDeltas: gainsDeltas,
      sources: playerGainsSources,
      defaultSource: ANCHOR_POSITIONS.centerPolicyCast,
      positiveTone: CONDUIT_GOLD,
      isLossBatch: false,
    });
  };

  // Flush Settlement ③ (敌人牌 cons) right after enemy/Boss/curse impacts!
  const flushEnemySettlement = () => {
    if (!playerSettlementsEmitted) flushPlayerSettlements();
    if (enemySettlementEmitted) return;
    enemySettlementEmitted = true;

    const enemyTargets: Partial<Stats> = {};
    const enemyDeltas: Partial<Stats> = {};
    for (const s of ['CT', 'FS', 'RO'] as const) {
      const actualDiff = truthState.stats[s] - simStats[s];
      if (actualDiff !== 0) {
        enemyTargets[s] = truthState.stats[s];
        enemyDeltas[s] = actualDiff;
      } else if (accEnemyCons[s] < 0 && truthState.stats[s] !== simStats[s]) {
        enemyTargets[s] = truthState.stats[s];
        enemyDeltas[s] = accEnemyCons[s];
      }
    }
    const emittedEnemyWheel = emitUnifiedWheelSettlement({
      idPrefix: 'settle_enemy_cons',
      kind: 'STATUE_SETTLE_ENEMY',
      targetValues: enemyTargets,
      displayDeltas: enemyDeltas,
      sources: enemyHitSources,
      defaultSource: ANCHOR_POSITIONS.playerHqConduitPort,
      positiveTone: CONDUIT_GOLD,
      isLossBatch: true,
      triggerShakeOnImpact: true,
    });
    // Even if shields absorbed 100% of enemy damage (zero wheel change), pause briefly when no Enemy HQ close-up follows
    if (!emittedEnemyWheel && hadEnemyActionThisRun && !deferEnemyHqVisuals) {
      beats.push({
        id: nextId('enemy_settle_pause'),
        kind: 'ENEMY_SETTLE_PAUSE',
        durationMs: reducedMotion ? 220 : 420,
        impactRatio: 0.5,
        cameraHint: 'action_demo',
      });
    }
  };

  /**
   * Step 6 (敌方大本营特写): Dedicated close-up framing the swapped V4.2 Enemy HQ instrument.
   * Strictly plays ONE overall turn-start -> turn-end Left Solari Split-Flap waterfall + SFX FIRST,
   * followed by an unmistakable ~820ms dramatic pause,
   * then Right Half-Enclosed Burroughs Nixie slot-machine sweep & HV ignition + SFX SECOND!
   */
  const emitEnemyHqCloseUpBeats = () => {
    if (!deferEnemyHqVisuals || enemyHqCloseUpEmitted) return;
    enemyHqCloseUpEmitted = true;

    const fromP = Math.max(0, Math.min(99, Math.round(turnStartBossPower ?? preState.boss.power)));
    const toP = Math.max(0, Math.min(99, Math.round(truthState.boss.power)));
    const deltaP = toP - fromP;
    const camPreset = reducedMotion ? 'action_demo' : 'enemy_hq_closeup';

    // 6a. LEFT MODULE — Authentic Forward-Only Solari Split-Flap Waterfall + SFX (先翻页钟)
    const flapLeadMs = reducedMotion ? 160 : 420;
    const fromT = Math.floor(fromP / 10);
    const toT = Math.floor(toP / 10);
    const fromO = fromP % 10;
    const toO = toP % 10;
    const forwardDT = (toT - fromT + 10) % 10;
    const forwardDO = (toO - fromO + 10) % 10;
    const onesCards =
      deltaP === 0
        ? 0
        : forwardDO === 0
          ? 10
          : Math.abs(deltaP) >= 10 && forwardDO < 5
            ? 10 + forwardDO
            : forwardDO;
    const cardSteps = Math.max(forwardDT, onesCards);
    const flapWindowMs = reducedMotion
      ? 200
      : deltaP === 0
        ? 380
        : Math.min(1780, Math.max(1150, 420 + cardSteps * 105));
    const flapPostHoldMs = reducedMotion ? 180 : 480;
    const flapTotalMs = flapLeadMs + flapWindowMs + flapPostHoldMs;

    beats.push({
      id: nextId('enemy_hq_flap_settle'),
      kind: 'ENEMY_HQ_FLAP_SETTLE',
      durationMs: flapTotalMs,
      impactRatio: flapLeadMs / flapTotalMs,
      cameraHint: camPreset,
      onImpact: (ctx) => {
        const timing = ctx.getBeatTiming();
        const scaledFlapMs = Math.max(
          160,
          Math.round(flapWindowMs / timing.speed),
        );
        const flapNonce = ++nextEnemyHqFlapNonce;
        ctx.updateChoreography((p) => ({
          ...p,
          enemyHqFlap: {
            nonce: flapNonce,
            fromPower: fromP,
            toPower: toP,
            durationMs: scaledFlapMs,
            checkPulseOnly: deltaP === 0,
          },
        }));
      },
      applyToPresented: (prev, truth) => {
        const next = shallowCloneState(prev);
        next.boss.power = truth.boss.power;
        return next;
      },
    });

    // 6b. RIGHT MODULE — Burroughs IN-18 Wave Nixie Slot-Machine Sweep & HV Ignition + SFX (后辉光管动画)
    // Dramatic stillness between split-flap latch lock and Nixie relay ignition:
    // flapPostHoldMs (480ms) + tightBufferMs (220ms) + nixieLeadMs (120ms) = 820ms!
    const fromSub = preState.subturn;
    const toSub = truthState.subturn;
    const subturnChanged = toSub !== fromSub;
    const nixieLeadMs = reducedMotion ? 80 : 120;
    const nixieWindowMs = reducedMotion ? 260 : subturnChanged ? 1560 : 1160;
    const nixiePostHoldMs = reducedMotion ? 200 : 520;
    const nixieTotalMs = nixieLeadMs + nixieWindowMs + nixiePostHoldMs;

    beats.push({
      id: nextId('enemy_hq_nixie_advance'),
      kind: 'ENEMY_HQ_NIXIE_ADVANCE',
      durationMs: nixieTotalMs,
      impactRatio: nixieLeadMs / nixieTotalMs,
      tightBufferMs: reducedMotion ? 80 : 220,
      cameraHint: camPreset,
      onImpact: (ctx) => {
        const timing = ctx.getBeatTiming();
        const scaledNixieMs = Math.max(
          220,
          Math.round(nixieWindowMs / timing.speed),
        );
        const nixieNonce = ++nextEnemyHqNixieNonce;
        ctx.updateChoreography((p) => ({
          ...p,
          enemyHqTurnStartPower: truthState.boss.power,
          enemyHqNixie: {
            nonce: nixieNonce,
            fromSubturn: fromSub,
            toSubturn: toSub,
            stageChanged: truthState.stage !== preState.stage,
            surgeOnly: !subturnChanged,
            durationMs: scaledNixieMs,
          },
        }));
      },
      applyToPresented: (prev, truth) => {
        const next = shallowCloneState(prev);
        next.subturn = truth.subturn;
        next.turnYearLabel = truth.turnYearLabel;
        next.turnHeadline = truth.turnHeadline;
        return next;
      },
    });
  };

  /**
   * Waiting-Area Turn-End Settlement Activation + Chronological Top-to-Bottom Staggered Vanish:
   * Runs strictly inside `action_demo` before zooming away to Statues / Enemy HQ / Next Wave so
   * every enacted short-term policy visibly activates on the right parchment strip and dissolves
   * smoothly top-to-bottom instead of abruptly blinking out in 1 frame.
   */
  const emitStagedPolicySettleAndVanishBeats = () => {
    if (ledgerSwept || !isTurnSequence) return;
    const stagedList = preState.stagedPolicyCards ?? [];
    if (stagedList.length === 0) return;
    ledgerSwept = true;

    const total = stagedList.length;
    const settleStaggerMs = reducedMotion ? 55 : 95;
    const settleTotalMs = (reducedMotion ? 180 : 270) + (total - 1) * settleStaggerMs;

    // 1. Crisp chronological top-to-bottom activation pulse across waiting-area cards
    beats.push({
      id: nextId('staged_policy_settle'),
      kind: 'STAGED_POLICY_SETTLE',
      durationMs: settleTotalMs,
      impactRatio: 0.25,
      tightBufferMs: reducedMotion ? 24 : 45,
      cameraHint: 'action_demo',
      staggeredImpacts: stagedList.map((staged, idx) => {
        const anchor = getStagedPolicyAnchor(idx, total);
        const intl = isIntlCardId(staged.cardId);
        const shock = SHOCK_POLICY_IDS.has(staged.cardId);
        return {
          offsetMs: idx * settleStaggerMs,
          onImpact: (ctx) => {
            if (idx === 0) {
              audioDirector.playComboChime('tick');
            } else {
              audioDirector.playCardHover(total > 1 ? idx / (total - 1) : 0.5);
            }
            fireCardActivation(ctx, {
              zone: 'staged_policy',
              targetId: staged.playId,
              pos: [anchor[0], anchor[1] + 0.012, anchor[2]],
              tone: shock ? 'crimson' : intl ? 'prussian' : 'ivory',
              compact: true,
              intensity: 1.04,
              durationMs: reducedMotion ? 240 : 480,
            });
          },
        };
      }),
    });

    // 2. Smooth chronological top-to-bottom staggered vanish dissolve sequence
    const vanishStaggerMs = reducedMotion ? 60 : 115;
    const perCardVanishMs = reducedMotion ? 260 : 540;
    const vanishTailMs = reducedMotion ? 40 : 80;
    const vanishTotalMs = (total - 1) * vanishStaggerMs + perCardVanishMs + vanishTailMs;

    beats.push({
      id: nextId('staged_policy_vanish'),
      kind: 'STAGED_POLICY_VANISH',
      durationMs: vanishTotalMs,
      impactRatio: 0.14,
      tightBufferMs: reducedMotion ? 20 : 36,
      cameraHint: 'action_demo',
      onStart: (ctx) => {
        const timing = ctx.getBeatTiming();
        const timeScale = vanishTotalMs > 0 ? timing.durationMs / vanishTotalMs : 1 / timing.speed;
        const vanishNonce = allocTriggerNonce();
        audioDirector.playPaperSlide(false);
        const items = buildStagedPolicyVanishItems(
          stagedList,
          'turn_end',
          vanishNonce,
          vanishStaggerMs * timeScale,
          Math.max(150, perCardVanishMs * timeScale),
        );
        ctx.updateChoreography((p) => ({
          ...p,
          stagedPolicyVanish: {
            nonce: vanishNonce,
            reason: 'turn_end',
            items,
          },
        }));
      },
      applyToPresented: (prev) => {
        const next = shallowCloneState(prev);
        next.stagedPolicyCards = [];
        return next;
      },
    });
  };

  /**
   * Flushes Waiting-Area Settle/Vanish (in `action_demo`), followed by Step 5 (我方3雕像)
   * and Step 6 (敌方大本营特写: 先翻页钟，后辉光管).
   */
  const flushTurnEndFinale = () => {
    emitStagedPolicySettleAndVanishBeats();
    if (settlesStatsThisRun) flushEnemySettlement();
    if (deferEnemyHqVisuals) emitEnemyHqCloseUpBeats();
  };

  const deferOrEmitTerminal = (
    hasShatter: boolean,
    shatterOrigin?: [number, number, number],
    outEv?: GameEvent,
  ) => {
    if (deferEnemyHqVisuals) {
      if (hasShatter) {
        pendingBossShatter = true;
        if (shatterOrigin) pendingBossShatterOrigin = shatterOrigin;
      }
      if (outEv) {
        pendingOutcomeEv = outEv;
      }
      return;
    }
    if (hasShatter) emitBossShatterBeat(shatterOrigin);
    if (outEv) emitOutcomeRevealBeat(outEv, hasShatter);
  };

  // Dedicated close-up spotlight whenever the opponent plays/drops a new enemy card onto the table
  const emitEnemySpotlightBeat = (opts: {
    idPrefix: string;
    cardId: CardId;
    targetId?: string;
    fallbackSlotIndex?: number;
    bossPowerSurge?: number;
    yearLabel?: string;
    source: 'turn_start';
    index?: number;
    total?: number;
    tightBufferMs?: number;
  }) => {
    const spawnedMinion =
      (opts.targetId
        ? truthState.enemyMinions.find((m) => m.instanceId === opts.targetId)
        : undefined) ??
      truthState.enemyMinions.find(
        (m) =>
          m.cardId === opts.cardId &&
          (opts.fallbackSlotIndex === undefined || m.slotIndex === opts.fallbackSlotIndex),
      ) ??
      truthState.enemyMinions.find((m) => m.cardId === opts.cardId);
    const cardDef = opts.cardId !== 'ar2_corralito_gate' ? CARD_CATALOG[opts.cardId] : undefined;
    const slotIndex = spawnedMinion?.slotIndex ?? opts.fallbackSlotIndex ?? 2;
    const hp = spawnedMinion?.hp ?? cardDef?.minionSpec?.hp;
    const tauntBoss = Boolean(spawnedMinion?.tauntBoss ?? cardDef?.minionSpec?.tauntBoss);
    const camPreset = reducedMotion ? 'action_demo' : getEnemySlotCameraPreset(slotIndex);

    beats.push({
      id: nextId(opts.idPrefix),
      kind: 'ENEMY_CARD_SPOTLIGHT',
      durationMs: ENEMY_SPOTLIGHT_DURATION_MS,
      impactRatio: 0.14,
      tightBufferMs: opts.tightBufferMs,
      cameraHint: camPreset,
      onStart: (ctx) => {
        audioDirector.playEnemyReveal(tauntBoss);
        const spotlightNonce = allocTriggerNonce();
        ctx.updateChoreography((p) => ({
          ...p,
          enemySpotlight: {
            nonce: spotlightNonce,
            cardId: opts.cardId,
            instanceId: spawnedMinion?.instanceId ?? opts.targetId,
            slotIndex,
            hp,
            tauntBoss,
            bossPowerSurge: opts.bossPowerSurge,
            yearLabel: opts.yearLabel,
            source: opts.source,
            index: opts.index,
            total: opts.total,
          },
        }));
      },
    });
  };
  const resolvePos = (ref: GameEvent['source']): [number, number, number] => {
    if (!ref) return ANCHOR_POSITIONS.centerPolicyCast;
    if (ref.kind === 'enemy_minion' && ref.slotIndex !== undefined) {
      return getEnemySlotPos(ref.slotIndex, 0.16);
    }
    if (ref.kind === 'player_minion' && ref.slotIndex !== undefined) {
      return getPlayerSlotPos(ref.slotIndex, 0.16);
    }
    if (ref.kind === 'player_ongoing' && ref.slotIndex !== undefined) {
      return getPlayerOngoingAnchor(ref.slotIndex, 0.16);
    }
    const inSim = resolveEntityWorldPos(ref, simStateForPos, lastHandOrigin);
    if (ref.instanceId) {
      if (ref.kind === 'enemy_minion') {
        const m =
          simStateForPos.enemyMinions.find((x) => x.instanceId === ref.instanceId) ??
          truthState.enemyMinions.find((x) => x.instanceId === ref.instanceId);
        if (m) return getEnemySlotPos(m.slotIndex, 0.16);
      } else if (ref.kind === 'player_minion') {
        const m =
          simStateForPos.playerMinions.find((x) => x.instanceId === ref.instanceId) ??
          truthState.playerMinions.find((x) => x.instanceId === ref.instanceId);
        if (m) return getPlayerSlotPos(m.slotIndex, 0.16);
      } else if (ref.kind === 'player_ongoing') {
        const o =
          simStateForPos.playerOngoing.find((x) => x.instanceId === ref.instanceId) ??
          truthState.playerOngoing.find((x) => x.instanceId === ref.instanceId);
        if (o) return getPlayerOngoingAnchor(o.slotIndex, 0.16);
      }
    }
    return inSim;
  };

  const rawGroups = groupEventsByCausality(newEvents);
  const groups = isTurnSequence
    ? orderTurnEndGroups(rawGroups, hasTurnStarted, hasSequenceOutcome)
    : rawGroups;
  const hand: CardId[] = preState.hand.map(c => c.cardId);
  if (playedEv?.cardId && playedEv.cardId !== 'ar2_corralito_gate' && CARD_CATALOG[playedEv.cardId].category !== 'curse') {
    const i = hand.indexOf(playedEv.cardId);
    if (i >= 0) hand.splice(i,1);
  }
  function showCurse(
    cardId: CardId,
    action: CurseExit['action'],
    events: GameEvent[],
    chainIndex = 0,
  ) {
    const slot = hand.indexOf(cardId);
    const visibleHand = hand.slice();
    if (slot >= 0) hand.splice(slot, 1);
    const changes = events.flatMap((event) => {
      if (event.type === 'STAT_CHANGE' && event.stat && event.amount)
        return [`${event.stat} −${Math.abs(event.amount)}`];
      if (event.type === 'BOSS_POWER_UP') return [`P +${event.amount}`];
      return [];
    });
    const cost = action === 'cleanse' ? '' : changes.join(' · ');
    const nonce = allocTriggerNonce();
    // Crisp Inscryption incineration / ash-strip burn (<=400ms burn window across all modes)
    const durationMs =
      action === 'retain'
        ? reducedMotion
          ? 560
          : 760
        : action === 'cleanse'
          ? reducedMotion
            ? 340
            : chainIndex === 0
              ? 500
              : 400
          : reducedMotion
            ? 360
            : 520;
    const burnStartRatio =
      action === 'retain'
        ? reducedMotion
          ? 0.34
          : 0.44
        : reducedMotion
          ? 0.16
          : 0.22;
    beats.push({
      id: nextId('curse_' + action),
      kind: 'CURSE_EXILE',
      durationMs,
      impactRatio: burnStartRatio,
      cameraHint: 'tutorial_hand_hq',
      onStart: (ctx) => {
        const { durationMs: scaledMs } = ctx.getBeatTiming();
        if (action === 'retain') audioDirector.playCardTheme(cardId);
        ctx.updateChoreography((prev) => ({
          ...prev,
          cardFlight: null,
          stampTrigger: null,
          curseExit: {
            nonce,
            cardId,
            action,
            durationMs: scaledMs,
            burnStartRatio,
            slot: Math.max(0, slot),
            hand: visibleHand,
            cost,
          },
        }));
      },
      onImpact: (ctx) => {
        audioDirector.playCurseExit(action === 'cleanse', {
          chainIndex,
          somber: action === 'retain',
        });
        ctx.triggerShake(action === 'retain' ? 0.065 : 0.042, action === 'retain' ? 95 : 72);
      },
      applyToPresented: (prev, truth) =>
        action === 'cleanse' ? { ...prev, hand: [...truth.hand] } : prev,
    });
  }

  const emitOverkillSplashBeat = (
    srcPos: [number, number, number],
    amt: number,
    applyBossDelta = true,
  ) => {
    if (amt <= 0) return;
    beats.push({
      id: nextId('overkill_splash'),
      kind: 'CARD_TO_CARD_LINK',
      durationMs: reducedMotion ? 220 : 340,
      impactRatio: 0.44,
      hitstopMs: 42,
      tightBufferMs: 22,
      cameraHint: 'action_demo',
      onStart: (ctx) => {
        ctx.emitConduit(
          srcPos,
          ANCHOR_POSITIONS.enemyHqBeam,
          '#C93822',
          CONDUIT_GOLD[0],
          260,
          'golden_surge',
        );
      },
      onImpact: (ctx) => {
        ctx.triggerHitstop(42);
        ctx.triggerShake(0.135, 155, 1.2);
        audioDirector.playComboChime('gold');
        ctx.updateChoreography((p) => ({
          ...p,
          bossDamageNonce: p.bossDamageNonce + 1,
          dustBurst: {
            nonce: allocTriggerNonce(),
            pos: ANCHOR_POSITIONS.enemyHqBeam,
            mode: 'crimson_ink',
            dark: true,
            inkWave: true,
          },
        }));
        ctx.emitFloatingNumber(
          [ANCHOR_POSITIONS.enemyHq[0], 1.22, ANCHOR_POSITIONS.enemyHq[2]],
          applyBossDelta
            ? lang === 'en'
              ? `Overkill P −${amt}`
              : `溢出溅射 危机压力 −${amt}`
            : lang === 'en'
              ? 'Overkill Shock'
              : '溢出余波',
          'boss_down',
        );
      },
      applyToPresented: applyBossDelta ? (prev) => applyBossPowerForBeat(prev, -amt) : undefined,
    });
  };

  const emitDamageReclaimBeats = (
    reclaims: GameEvent[],
    fallbackOrigin: [number, number, number],
    isIntl: boolean,
  ) => {
    for (const rc of reclaims) {
      if (!rc.stat || !rc.amount || rc.amount <= 0) continue;
      const stat = rc.stat;
      const amt = rc.amount;
      const srcPos = rc.source ? resolvePos(rc.source) : fallbackOrigin;
      const statNameZh = stat === 'CT' ? '通胀控制' : stat === 'FS' ? '金融稳定' : '实体产出';
      beats.push({
        id: nextId('damage_reclaim'),
        kind: 'DAMAGE_RECLAIM',
        durationMs: reducedMotion ? 200 : 300,
        impactRatio: 0.48,
        tightBufferMs: 22,
        cameraHint: 'action_demo',
        onStart: (ctx) => {
          ctx.emitConduit(
            srcPos,
            STATUE_LAYOUT[stat].anchorPos,
            isIntl ? CONDUIT_PRUSSIAN[0] : '#A8522E',
            isIntl ? CONDUIT_PRUSSIAN[1] : CONDUIT_GOLD[0],
            240,
            'card_link',
          );
        },
        onImpact: (ctx) => {
          audioDirector.playDamageRecovery();
          fireMultiStatuePulses(ctx, [{ stat, delta: amt, afterValue: truthState.stats[stat] }]);
          ctx.emitFloatingNumber(
            STATUE_LAYOUT[stat].floatPos,
            lang === 'en' ? `Reclaim ${stat} +${amt}` : `回流 ${statNameZh} +${amt}`,
            isIntl ? 'intl' : 'stat_gain',
          );
        },
      });
    }
  };

  const emitBossShatterBeat = (originPos?: [number, number, number]) => {
    if (bossShatterEmitted) return;
    bossShatterEmitted = true;
    const shatterStagedList =
      !ledgerSwept && (preState.stagedPolicyCards?.length ?? 0) > 0
        ? preState.stagedPolicyCards
        : [];
    if (shatterStagedList.length > 0) ledgerSwept = true;
    const remainingEnemyPositions = simStateForPos.enemyMinions
      .filter((m) => !m.incapacitated && m.hp > 0)
      .map((m) => getEnemySlotPos(m.slotIndex, 0.16));

    beats.push({
      id: nextId('boss_shatter'),
      kind: 'BOSS_SHATTER',
      durationMs: reducedMotion ? 520 : 1080,
      impactRatio: 0.30,
      hitstopMs: 85,
      cameraHint: reducedMotion ? 'action_demo' : 'boss_loom',
      onStart: (ctx) => {
        ctx.updateChoreography((p) => ({
          ...p,
          shockDimNonce: p.shockDimNonce + 1,
          bossLoomNonce: p.bossLoomNonce + 1,
        }));
        if (originPos) {
          ctx.emitConduit(
            originPos,
            ANCHOR_POSITIONS.enemyHqBeam,
            CONDUIT_GOLD[0],
            '#C93822',
            320,
            'golden_surge',
          );
        }
      },
      onImpact: (ctx) => {
        ctx.triggerHitstop(85);
        ctx.triggerShake(0.24, 280, 2.6);
        audioDirector.playBossShatter();
        for (const ePos of remainingEnemyPositions) {
          ctx.emitConduit(
            ANCHOR_POSITIONS.enemyHqBeam,
            ePos,
            CONDUIT_GOLD[0],
            CONDUIT_CRIMSON[0],
            300,
            'golden_surge',
          );
        }
        ctx.updateChoreography((p) => ({
          ...p,
          bossDamageNonce: p.bossDamageNonce + 1,
          stagedPolicyVanish:
            shatterStagedList.length > 0
              ? (() => {
                  const vanishNonce = allocTriggerNonce();
                  return {
                    nonce: vanishNonce,
                    reason: 'shatter' as const,
                    items: buildStagedPolicyVanishItems(
                      shatterStagedList,
                      'shatter',
                      vanishNonce,
                      reducedMotion ? 45 : 75,
                      reducedMotion ? 220 : 440,
                    ),
                  };
                })()
              : p.stagedPolicyVanish,
          dustBurst: {
            nonce: allocTriggerNonce(),
            pos: ANCHOR_POSITIONS.enemyHqBeam,
            mode: 'paper_dust',
            inkWave: true,
          },
          paperShatter: {
            nonce: allocTriggerNonce(),
            pos: ANCHOR_POSITIONS.enemyHqBeam,
            burning: true,
            metallic: true,
          },
        }));
        ctx.emitFloatingNumber(
          [ANCHOR_POSITIONS.enemyHq[0], 1.25, ANCHOR_POSITIONS.enemyHq[2]],
          lang === 'en' ? 'CRISIS SHATTERED' : '危机击溃',
          'boss_down',
        );
      },
      applyToPresented: (prev, truth) => {
        const next = shallowCloneState(prev);
        next.boss.power = 0;
        next.enemyMinions = [];
        next.stagedPolicyCards = [];
        next.outcome = truth.outcome;
        next.victoryReason = truth.victoryReason;
        return next;
      },
    });
    simStateForPos.enemyMinions = [];
  };

  const emitOutcomeRevealBeat = (outEv: GameEvent, groupHasBossShatter = false) => {
    if (outcomeRevealEmitted) return;
    outcomeRevealEmitted = true;
    const isCrisisShattered =
      outEv.victoryReason === 'CRISIS_SHATTERED' ||
      truthState.victoryReason === 'CRISIS_SHATTERED' ||
      groupHasBossShatter;
    emitStagedPolicySettleAndVanishBeats();
    if (settlesStatsThisRun) flushEnemySettlement();
    if (deferEnemyHqVisuals) emitEnemyHqCloseUpBeats();
    if (isCrisisShattered) {
      emitBossShatterBeat();
    }
    const isCrisisUncontrolled = outEv.defeatReason === 'CRISIS_UNCONTROLLED';
    const deadStat =
      outEv.defeatReason === 'CT' ||
      outEv.defeatReason === 'FS' ||
      outEv.defeatReason === 'RO'
        ? outEv.defeatReason
        : null;

    beats.push({
      id: nextId('outcome_reveal'),
      kind: 'OUTCOME_REVEAL',
      durationMs: reducedMotion ? 420 : 880,
      impactRatio: 0.35,
      cameraHint: reducedMotion
        ? 'action_demo'
        : isCrisisUncontrolled || isCrisisShattered
          ? 'boss_loom'
          : deadStat
            ? STATUE_LAYOUT[deadStat].preset
            : 'overview',
      onStart: (ctx) => {
        if (isCrisisUncontrolled) {
          ctx.updateChoreography((p) => ({
            ...p,
            bossLoomNonce: p.bossLoomNonce + 1,
            bossAttackNonce: p.bossAttackNonce + 1,
          }));
        }
      },
      onImpact: () => {
        if (outEv.outcome === 'defeat') {
          audioDirector.playDefeat();
        } else {
          audioDirector.playVictory();
        }
      },
      applyToPresented: (_prev, truth) => truth,
    });
  };

  /**
   * Unified Enemy Death Close-Up Liquidation Emitter:
   * - Plays ONE dedicated sequential `enemy_kill_${slotIndex}` close-up beat for EVERY killed enemy
   *   (including player-turn kills, 2/2 project kills, institution auto-attack kills, retaliation kills,
   *   and mother-collapsed domino tokens).
   * - Strictly ZERO death text overlays (`emitFloatingNumber` is never called during `ENEMY_DEATH`).
   * - Strictly preserves each enemy's true `killVariant` (`overkill`, `chain_break`, `precision`, `multi_sweep`, `boss_shatter`).
   * - Aligns `EnemyExit` `durationMs = animDurationMs + holdMs` (`500ms` post-death reaction hold at 1x,
   *   proportionally scaled for 2x / reducedMotion) with `EnemyExit3D.tsx`'s `computeTimingPhases`.
   * - Removes ONLY each beat's own enemy from `presentedState` at its `impactRatio` so remaining doomed
   *   enemies stay visibly incapacitated on the desk until their own close-up beat arrives.
   */
  const emitEnemyDeathCloseUpBeats = (
    killEvents: GameEvent[],
    opts?: {
      overkillEvents?: GameEvent[];
      hasBossShatter?: boolean;
    },
  ): [number, number, number] => {
    if (killEvents.length === 0) return ANCHOR_POSITIONS.centerPolicyCast;

    const overkillEvents = opts?.overkillEvents ?? [];
    const hasBossShatter = Boolean(opts?.hasBossShatter);

    const collapsedTokenIds = new Set<string>();
    for (const k of killEvents) {
      if (k.collapsedTokenIds) {
        for (const tid of k.collapsedTokenIds) collapsedTokenIds.add(tid);
      }
      if (
        (k.detail === 'mother_collapse' || k.detail === 'retaliation_mother_collapse') &&
        k.targetId
      ) {
        collapsedTokenIds.add(k.targetId);
      }
    }

    const slotOf = (ev: GameEvent): number => {
      if (ev.target?.slotIndex !== undefined) return ev.target.slotIndex;
      const found =
        simStateForPos.enemyMinions.find((m) => m.instanceId === ev.targetId) ??
        preState.enemyMinions.find((m) => m.instanceId === ev.targetId);
      return found?.slotIndex ?? 2;
    };

    const primaryKills = killEvents
      .filter((k) => !k.targetId || !collapsedTokenIds.has(k.targetId))
      .sort((a, b) => slotOf(a) - slotOf(b));
    const collapsedKills = killEvents
      .filter((k) => Boolean(k.targetId && collapsedTokenIds.has(k.targetId)))
      .sort((a, b) => slotOf(a) - slotOf(b));

    type PlannedDeathItem = {
      killEv: GameEvent;
      isCollapsedToken: boolean;
      motherPos?: [number, number, number];
      dominoIdx: number;
    };

    const orderedDeaths: PlannedDeathItem[] = [];
    const consumedCollapsed = new Set<string>();
    let lastPos: [number, number, number] = ANCHOR_POSITIONS.centerPolicyCast;

    for (const primary of primaryKills) {
      const pPos = resolvePos(primary.target);
      lastPos = pPos;
      orderedDeaths.push({
        killEv: primary,
        isCollapsedToken: false,
        dominoIdx: 0,
      });

      const myCollapsedIds = new Set(primary.collapsedTokenIds ?? []);
      const myTokens = collapsedKills.filter((ck) => {
        if (!ck.targetId || consumedCollapsed.has(ck.targetId)) return false;
        if (myCollapsedIds.has(ck.targetId)) return true;
        if (ck.source?.instanceId && ck.source.instanceId === primary.targetId) return true;
        const preTok = preState.enemyMinions.find((m) => m.instanceId === ck.targetId);
        return Boolean(preTok?.collapsedByMotherId && preTok.collapsedByMotherId === primary.targetId);
      });
      myTokens.forEach((tokEv, dIdx) => {
        if (tokEv.targetId) consumedCollapsed.add(tokEv.targetId);
        orderedDeaths.push({
          killEv: tokEv,
          isCollapsedToken: true,
          motherPos: pPos,
          dominoIdx: dIdx,
        });
      });
    }

    let orphanIdx = 0;
    for (const tokEv of collapsedKills) {
      if (tokEv.targetId && consumedCollapsed.has(tokEv.targetId)) continue;
      if (tokEv.targetId) consumedCollapsed.add(tokEv.targetId);
      orderedDeaths.push({
        killEv: tokEv,
        isCollapsedToken: true,
        motherPos: tokEv.source ? resolvePos(tokEv.source) : lastPos,
        dominoIdx: orphanIdx++,
      });
    }

    const allDoomedIds = new Set(
      orderedDeaths.map((d) => d.killEv.targetId).filter((id): id is string => Boolean(id)),
    );
    let multiSweepCounter = 0;

    orderedDeaths.forEach((entry, seqIdx) => {
      const { killEv, isCollapsedToken, motherPos, dominoIdx } = entry;
      const victim =
        simStateForPos.enemyMinions.find((m) => m.instanceId === killEv.targetId) ??
        preState.enemyMinions.find((m) => m.instanceId === killEv.targetId);
      const slotIndex = killEv.target?.slotIndex ?? victim?.slotIndex ?? 2;
      const targetPos = resolvePos(killEv.target);
      lastPos = targetPos;

      const deadCardId = victim?.cardId ?? killEv.cardId ?? killEv.target?.cardId;
      const cardDef =
        deadCardId && deadCardId !== 'ar2_corralito_gate' ? CARD_CATALOG[deadCardId] : undefined;
      const rawRole: EnemyRole | undefined =
        killEv.killedRole ?? victim?.enemyRole ?? cardDef?.enemyRole ?? cardDef?.minionSpec?.enemyRole;
      const matchedSplash = overkillEvents.find(
        (ov) =>
          (ov.source?.instanceId && ov.source.instanceId === killEv.targetId) ||
          (ov.targetId && ov.targetId === killEv.targetId),
      );
      const overkillDamage =
        killEv.overkillDamage ?? victim?.overkillDamage ?? matchedSplash?.amount ?? 0;

      let variant: KillVariant;
      let vfxRole: EnemyRole | undefined = rawRole;
      if (isCollapsedToken) {
        variant = 'chain_break';
        // Spawner-collapsed tokens implode via vortex collapse (`chain_spawner`) instead of Guard iron rails
        vfxRole = 'spawner';
      } else {
        const explicitVariant = killEv.killVariant ?? victim?.killVariant;
        if (explicitVariant) {
          variant = explicitVariant;
        } else if (hasBossShatter && seqIdx === orderedDeaths.length - 1) {
          variant = 'boss_shatter';
        } else if (rawRole === 'guard' || rawRole === 'booster' || rawRole === 'spawner') {
          variant = 'chain_break';
        } else if (overkillDamage > 0) {
          variant = 'overkill';
        } else {
          variant = 'precision';
        }
      }

      const sweepIdx = variant === 'multi_sweep' ? multiSweepCounter++ : seqIdx;

      // Timing strictly paired with EnemyExit3D.tsx computeTimingPhases:
      // totalDurationMs = baseAnimMs (pre-impact lead + active destruction) + 500ms post-death close-up hold!
      const baseAnimMs = reducedMotion
        ? variant === 'overkill' || variant === 'boss_shatter'
          ? 600
          : 560
        : variant === 'overkill'
          ? 900
          : variant === 'boss_shatter'
            ? 880
            : variant === 'chain_break'
              ? isCollapsedToken
                ? 720
                : 820
              : 720;
      const baseHoldMs = DEATH_POST_HOLD_MS;
      const baseTotalMs = baseAnimMs + baseHoldMs;
      const impactRatio = reducedMotion
        ? 0.14
        : variant === 'overkill' || variant === 'boss_shatter'
          ? 0.18
          : 0.17;
      const hitstopMs = isCollapsedToken
        ? 36
        : variant === 'overkill' || variant === 'boss_shatter'
          ? 75
          : variant === 'chain_break'
            ? 58
            : variant === 'multi_sweep'
              ? 48
              : 42;

      const survivingEnemyPositions = simStateForPos.enemyMinions
        .filter(
          (m) =>
            m.instanceId !== killEv.targetId &&
            !m.incapacitated &&
            m.hp > 0 &&
            !allDoomedIds.has(m.instanceId),
        )
        .map((m) => getEnemySlotPos(m.slotIndex, 0.16));

      beats.push({
        id: nextId(isCollapsedToken ? 'enemy_death_domino' : `enemy_death_${variant}`),
        kind: 'ENEMY_DEATH',
        durationMs: baseTotalMs,
        impactRatio,
        hitstopMs,
        tightBufferMs: seqIdx > 0 ? 120 : undefined,
        cameraHint: reducedMotion ? 'action_demo' : getEnemyKillCameraPreset(slotIndex),
        onStart: (ctx) => {
          const timing = ctx.getBeatTiming();
          const exitNonce = ++enemyExitNonceSeq;
          const scaledDurationMs = Math.max(360, timing.durationMs);
          const scaledAnimMs = Math.max(
            220,
            Math.min(scaledDurationMs, Math.round(scaledDurationMs * (baseAnimMs / baseTotalMs))),
          );
          const scaledHoldMs = Math.max(0, scaledDurationMs - scaledAnimMs);

          if (isCollapsedToken && motherPos) {
            ctx.emitConduit(
              motherPos,
              targetPos,
              CONDUIT_CRIMSON[0],
              CONDUIT_GOLD[0],
              Math.max(180, Math.round(scaledDurationMs * timing.impactRatio) + 90),
              'lightning',
            );
          }

          ctx.updateChoreography((p) => ({
            ...p,
            shockDimNonce:
              variant === 'overkill' || variant === 'boss_shatter'
                ? p.shockDimNonce + 1
                : p.shockDimNonce,
            enemyExit:
              deadCardId && killEv.targetId
                ? {
                    nonce: exitNonce,
                    instanceId: killEv.targetId,
                    cardId: deadCardId,
                    origin: targetPos,
                    durationMs: scaledDurationMs,
                    animDurationMs: scaledAnimMs,
                    holdMs: scaledHoldMs,
                    impactRatio: timing.impactRatio,
                    killVariant: variant,
                    killedRole: vfxRole,
                    overkillDamage,
                    sweepIndex: sweepIdx,
                  }
                : null,
          }));
        },
        onImpact: (ctx) => {
          ctx.triggerHitstop(hitstopMs);
          if (isCollapsedToken) {
            ctx.triggerShake(0.09, 130, 0.65);
            audioDirector.playChainBreak('spawned', dominoIdx);
          } else if (variant === 'overkill' || variant === 'boss_shatter') {
            ctx.triggerShake(0.165, 210, 1.65);
            audioDirector.playOverkillSlam(overkillDamage || 6);
          } else if (variant === 'chain_break') {
            ctx.triggerShake(
              rawRole === 'spawner' ? 0.135 : 0.12,
              175,
              rawRole === 'spawner' ? 1.05 : 0.9,
            );
            const breakRole =
              rawRole === 'booster'
                ? 'booster'
                : rawRole === 'spawner'
                  ? 'spawner'
                  : 'guard';
            audioDirector.playChainBreak(breakRole, seqIdx);
            if (rawRole === 'booster') {
              for (const ePos of survivingEnemyPositions) {
                ctx.emitConduit(
                  targetPos,
                  ePos,
                  CONDUIT_CRIMSON[0],
                  CONDUIT_GOLD[0],
                  260,
                  'lightning',
                );
              }
            }
          } else if (variant === 'multi_sweep') {
            ctx.triggerShake(0.105, 155, 0.78);
            audioDirector.playKillImpact(sweepIdx);
          } else {
            ctx.triggerShake(0.09, 155, 0.6);
            audioDirector.playKillImpact(undefined);
          }

          ctx.updateChoreography((p) => ({
            ...p,
            dustBurst: {
              nonce: allocTriggerNonce(),
              pos: targetPos,
              mode: variant === 'overkill' || variant === 'boss_shatter' ? 'crimson_ink' : 'ash',
              dark: true,
              inkWave: variant !== 'precision' && !isCollapsedToken,
            },
            paperShatter:
              variant === 'overkill' ||
              variant === 'boss_shatter' ||
              (variant === 'chain_break' && !isCollapsedToken && rawRole === 'guard')
                ? {
                    nonce: allocTriggerNonce(),
                    pos: targetPos,
                    burning: variant === 'overkill' || variant === 'boss_shatter',
                    metallic: true,
                  }
                : p.paperShatter,
          }));
        },
        applyToPresented: (prev) => removeMinion(prev, 'enemy', killEv.targetId),
      });

      simStateForPos.enemyMinions = simStateForPos.enemyMinions.filter(
        (m) => m.instanceId !== killEv.targetId,
      );
    });

    return lastPos;
  };

  for (const group of groups) {
    const hasIncapacitatedCleanup = group.some(
      (e) =>
        e.type === 'MINION_KILLED' &&
        e.phase === 'incapacitated_cleanup' &&
        e.target?.kind === 'enemy_minion',
    );
    const hasCardPlayed = group.some((e) => e.type === 'CARD_PLAYED');
    const hasEnemyAttack = group.some(
      (e) => e.type === 'ENEMY_MINION_ATTACK' || e.type === 'BOSS_ATTACK',
    );
    const hasOngoingTick = group.some(
      (e) =>
        e.type === 'ONGOING_TRIGGERED' ||
        e.type === 'MINION_TRIGGERED' ||
        e.type === 'PROJECT_ADVANCED' ||
        e.type === 'PROJECT_COMPLETED' ||
        e.type === 'MINION_AUTO_ATTACK',
    );
    const hasTurnStartedInGroup = group.some((e) => e.type === 'TURN_STARTED');
    const hasEnemySupport =
      !hasEnemyAttack &&
      !hasCardPlayed &&
      !hasOngoingTick &&
      !hasTurnStartedInGroup &&
      group.some(
        (e) =>
          e.type === 'ENEMY_HEALED' ||
          e.type === 'ENEMY_ESCALATED' ||
          (e.type === 'MINION_SUMMONED' &&
            e.target?.kind === 'enemy_minion' &&
            e.phase === 'enemy_minion_attack') ||
          (e.type === 'CURSE_INJECTED' && e.phase === 'enemy_minion_attack'),
      );
    const hasEnemyDrop = group.some((e) => e.type === 'ENEMY_CARD_DROP_IN');
    const hasOutcome = group.some((e) => e.type === 'OUTCOME_REACHED');
    const standaloneBossShatter =
      !hasIncapacitatedCleanup &&
      !hasCardPlayed &&
      !hasEnemyAttack &&
      !hasOngoingTick &&
      !hasEnemySupport &&
      !hasOutcome &&
      group.some((e) => e.type === 'BOSS_SHATTERED');

    // =========================================================================
    // UNIFIED END-OF-TURN DEATH LIQUIDATION BLOCK (CONTIGUOUS INDIVIDUAL CLOSE-UPS)
    // =========================================================================
    if (hasIncapacitatedCleanup) {
      const cleanupBossShatter = group.find((e) => e.type === 'BOSS_SHATTERED');
      const cleanupKills = group.filter(
        (e) =>
          e.type === 'MINION_KILLED' &&
          e.target?.kind === 'enemy_minion' &&
          (!cleanupBossShatter || e.detail !== 'boss_shatter'),
      );
      const overkillEvents = group.filter((e) => e.type === 'OVERKILL_SPLASH');
      const cleanupBossDmgs = group.filter(
        (e) => e.type === 'BOSS_DAMAGED' && e.detail !== 'overkill_splash',
      );
      const cleanupStats = group.filter((e) => e.type === 'STAT_CHANGE' && e.stat && e.amount);

      const isMultiKillBlock = cleanupKills.length >= 2;
      const lastKillPos = emitEnemyDeathCloseUpBeats(cleanupKills, {
        overkillEvents,
        hasBossShatter: Boolean(cleanupBossShatter),
      });

      // Emit any overkill splash / bonus P / stat deltas actually emitted inside this cleanup group AFTER all death close-ups finish
      for (const ov of overkillEvents) {
        emitOverkillSplashBeat(resolvePos(ov.source), ov.amount ?? 0, true);
      }

      const totalBonusP = cleanupBossDmgs.reduce((acc, ev) => acc + (ev.amount ?? 0), 0);
      if (totalBonusP > 0) {
        beats.push({
          id: nextId('liquidation_pressure_slam'),
          kind: 'CARD_TO_CARD_LINK',
          durationMs: reducedMotion ? 240 : 380,
          impactRatio: 0.46,
          hitstopMs: 45,
          tightBufferMs: 28,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            ctx.emitConduit(
              lastKillPos,
              ANCHOR_POSITIONS.enemyHqBeam,
              CONDUIT_GOLD[0],
              CONDUIT_GOLD[1],
              270,
              'golden_surge',
            );
          },
          onImpact: (ctx) => {
            ctx.triggerHitstop(45);
            ctx.triggerShake(isMultiKillBlock ? 0.14 : 0.10, 175, isMultiKillBlock ? 1.2 : 0.8);
            audioDirector.playComboChime('gold');
            ctx.updateChoreography((p) => ({
              ...p,
              bossDamageNonce: p.bossDamageNonce + 1,
              dustBurst: {
                nonce: allocTriggerNonce(),
                pos: ANCHOR_POSITIONS.enemyHqBeam,
                mode: 'paper_dust',
                inkWave: isMultiKillBlock || totalBonusP >= 10,
              },
            }));
            ctx.emitFloatingNumber(
              [ANCHOR_POSITIONS.enemyHq[0], 1.18, ANCHOR_POSITIONS.enemyHq[2]],
              formatCrisisDelta(-totalBonusP, lang),
              'boss_down',
            );
          },
          applyToPresented: (prev) => applyBossPowerForBeat(prev, -totalBonusP),
        });
      }

      if (cleanupStats.length > 0) {
        for (const sc of cleanupStats) {
          const s = sc.stat!;
          const amt = sc.amount ?? 0;
          if (amt > 0) {
            accPlayerGains[s] += amt;
            playerGainsSources.set(s, resolvePos(sc.source));
          } else if (amt < 0) {
            accPlayerCons[s] += amt;
            playerConsSources.set(s, resolvePos(sc.source));
          }
        }
        emitStatueFeedbackBeat({
          idPrefix: 'kill_bonus_stat',
          changes: cleanupStats.map((sc) => ({
            stat: sc.stat!,
            amount: sc.amount ?? 0,
            sourcePos: resolvePos(sc.source),
          })),
          positiveTone: CONDUIT_GOLD,
          isIntl: false,
          showFloating: true,
        });
      }

      const cleanupOutcome = group.find((e) => e.type === 'OUTCOME_REACHED');
      if (cleanupBossShatter || cleanupOutcome) {
        deferOrEmitTerminal(Boolean(cleanupBossShatter), lastKillPos, cleanupOutcome);
      }
      continue;
    }

    // =========================================================================
    // SEQUENCE B: PLAYER CARD PLAY — CRISP STAGED LANDING + SILENT DIAL UPDATE
    // =========================================================================
    if (hasCardPlayed) {
      const refunds = group.filter(e => e.type === 'POLICY_REFUNDED');
      const remainingAfterPlay = truthState.policyPlaysLeft - refunds.length;
      const cardEv = group.find((e) => e.type === 'CARD_PLAYED')!;
      const cardId = cardEv.cardId!;
      const cardDef = cardId !== 'ar2_corralito_gate' ? CARD_CATALOG[cardId] : undefined;
      const isIntl = isIntlCardId(cardId);
      const isShock = SHOCK_POLICY_IDS.has(cardId);
      const isPierce = isPierceCardId(cardId);
      const isCursePurgePlay = cardDef?.category === 'curse';

      const summonEv = group.find(
        (e) => e.type === 'MINION_SUMMONED' && e.target?.kind === 'player_minion',
      );
      const installEv = group.find((e) => e.type === 'REGIME_INSTALLED');
      const removedRegimes = group.filter((e) => e.type === 'REGIME_REMOVED');
      const purgedCurses = group.filter(
        (e) => e.type === 'CURSE_PURGED' || e.type === 'CURSE_EXHAUSTED',
      );
      const apCommitEv = group.find((e) => e.type === 'AP_MODEL_COMMITTED');

      const isUnit = Boolean(summonEv);
      const isRegime = Boolean(installEv);
      const positiveConduit = isIntl ? CONDUIT_PRUSSIAN : CONDUIT_GOLD;
      const stagedCountTruth = truthState.stagedPolicyCards?.length ?? 0;
      const stagedCountPre = preState.stagedPolicyCards?.length ?? 0;
      const landedInStagedZone = !isUnit && !isRegime && stagedCountTruth > stagedCountPre;
      const newlyStagedCard =
        stagedCountTruth > stagedCountPre
          ? truthState.stagedPolicyCards[stagedCountTruth - 1]
          : null;
      const summonedPlayerMinionId =
        summonEv?.targetId ??
        summonEv?.target?.instanceId ??
        (summonEv?.cardId
          ? truthState.playerMinions.find(
              (m) =>
                m.cardId === summonEv.cardId &&
                !preState.playerMinions.some((pm) => pm.instanceId === m.instanceId),
            )?.instanceId
          : undefined);
      const installedOngoingId =
        installEv?.targetId ??
        installEv?.target?.instanceId ??
        (installEv?.cardId
          ? truthState.playerOngoing.find(
              (o) =>
                o.cardId === installEv.cardId &&
                !preState.playerOngoing.some((po) => po.instanceId === o.instanceId),
            )?.instanceId
          : undefined);

      let destPos: [number, number, number] = ANCHOR_POSITIONS.centerPolicyCast;
      if (summonEv) {
        destPos = resolvePos(summonEv.target);
      } else if (installEv) {
        destPos = resolvePos(installEv.target);
      } else if (landedInStagedZone) {
        const sPos = getStagedPolicyAnchor(stagedCountTruth - 1, stagedCountTruth);
        destPos = [sPos[0], sPos[1] + 0.04, sPos[2]];
      }

      // 1) Old Regime Replacement / Unchaining (P0-3 & P2-2: Pesification violent snap vs Chile Float orderly retract)
      for (const rem of removedRegimes) {
        const remPos = resolvePos(rem.target);
        const isViolentUnchain = cardId === 'ar2_pesification_shock';
        const isOrderlyRetract = cardId === 'intl_chile_float';
        const exitMode = isViolentUnchain
          ? 'violent_unchain'
          : isOrderlyRetract
            ? 'orderly_retract'
            : 'wax_fracture';
        const linkTone = isOrderlyRetract
          ? CONDUIT_PRUSSIAN
          : isViolentUnchain
            ? CONDUIT_CRIMSON
            : CONDUIT_GOLD;

        beats.push({
          id: nextId('regime_replace'),
          kind: 'CARD_TO_CARD_LINK',
          durationMs: isViolentUnchain ? 340 : 260,
          impactRatio: 0.5,
          hitstopMs: isViolentUnchain ? 65 : 0,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            ctx.emitConduit(lastHandOrigin, remPos, linkTone[0], linkTone[1], 240, 'card_link');
          },
          onImpact: (ctx) => {
            if (isOrderlyRetract) {
              audioDirector.playFlipClick();
            } else {
              audioDirector.playWaxCrack(true);
            }
            if (isViolentUnchain) {
              ctx.triggerHitstop(65);
              ctx.triggerShake(0.17, 165, 1.55);
            }
            ctx.updateChoreography((p) => ({
              ...p,
              cardExit: {
                nonce: allocTriggerNonce(),
                pos: remPos,
                cardId: rem.cardId,
                mode: exitMode,
                isIntl: isOrderlyRetract,
              },
              paperShatter: isViolentUnchain
                ? { nonce: allocTriggerNonce(), pos: remPos, metallic: true }
                : p.paperShatter,
              dustBurst: {
                nonce: allocTriggerNonce(),
                pos: remPos,
                mode: isOrderlyRetract
                  ? 'prussian_ink'
                  : isViolentUnchain
                    ? 'crimson_ink'
                    : 'ash',
                dark: !isOrderlyRetract,
              },
            }));
          },
          applyToPresented: (prev) => removePersistent(prev, rem.targetId),
        });
      }

      // Self-purging is a normal paid play, followed by the curse burning.
      {
        // 3) Main Card Play using strict KARDS x Inscryption Physical Grammar:
        //    - SHOCK: ambient dip -> hover tension -> direct heavy tabletop slam (skip stamp, 75ms hitstop + FOV pulse + crimson ink wave)
        //    - UNIT: low heavy damped slide (easeOutQuart) -> landing thud (skip wood stamp!)
        //    - REGIME: flat tabletop slide into right slot -> latch click + wax seal
        //    - POLICY: center 0.25s display -> drop -> single synchronized wood stamp -> matte paper dust (pierceTaunt uses high arched trajectory)
        const flightStyle: CardFlightStyle = isShock
          ? 'shock'
          : isUnit
            ? 'unit'
            : isRegime
              ? 'regime'
              : isPierce
                ? 'pierce'
                : 'policy';
        const useWoodStamp = !isShock && !isUnit && !isCursePurgePlay;
        const baseDuration = isCursePurgePlay
          ? reducedMotion
            ? 160
            : 180
          : isShock
            ? 560
            : isUnit
              ? 360
              : isRegime
                ? 400
                : 400;
        const impactRatio = isShock ? 0.58 : isCursePurgePlay ? 0.45 : 0.54;

        beats.push({
          id: nextId('play_card'),
          kind: 'PLAYER_CARD_CAST',
          durationMs: baseDuration,
          impactRatio,
          hitstopMs: isShock ? 75 : isCursePurgePlay ? 18 : isUnit ? 26 : 38,
          cameraHint: isCursePurgePlay ? 'tutorial_hand_hq' : 'action_demo',
          onStart: (ctx) => {
            const timing = ctx.getBeatTiming();
            audioDirector.playCardDeploy(isCursePurgePlay ? 'curse' : flightStyle);
            if (truthState.mode === 'tutorial') audioDirector.playPracticeCard(cardId);
            audioDirector.playCardTheme(cardId);
            ctx.updateChoreography((p) => ({
              ...p,
              shockDimNonce: isShock ? p.shockDimNonce + 1 : p.shockDimNonce,
              cardFlight: isCursePurgePlay
                ? null
                : {
                    nonce: allocTriggerNonce(),
                    cardId,
                    fromPos: lastHandOrigin,
                    toPos: destPos,
                    dwellMs: isShock ? 180 : isUnit ? 30 : isRegime ? 60 : 140,
                    durationMs: timing.durationMs,
                    impactRatio: timing.impactRatio,
                    speed: timing.speed,
                    flightStyle,
                    isIntl,
                  },
              stampTrigger: useWoodStamp
                ? {
                    nonce: allocTriggerNonce(),
                    targetPos: [destPos[0], 0.08, destPos[2]],
                    durationMs: timing.durationMs,
                    impactRatio: timing.impactRatio,
                    speed: timing.speed,
                    isIntl,
                  }
                : null,
            }));
          },
          onImpact: (ctx) => {
            if (isShock) {
              // P2-1 Shock Slam: 75ms hitstop + FOV pulse + heavy sub-slam + dark crimson ink wave
              ctx.triggerHitstop(75);
              ctx.triggerShake(0.21, 220, 2.15);
              audioDirector.playStampSlam(true, true);
              audioDirector.playDangerPulse();
              ctx.updateChoreography((p) => ({
                ...p,
                dustBurst: {
                  nonce: allocTriggerNonce(),
                  pos: [destPos[0], 0.1, destPos[2]],
                  mode: 'crimson_ink',
                  dark: true,
                  inkWave: true,
                },
              }));
            } else if (isCursePurgePlay) {
              // Purged curse: crisp dry wax snap (no ENACTED wood stamp); hands immediately into CurseExit3D burn
              ctx.triggerShake(0.04, 70);
              audioDirector.playWaxCrack(true);
            } else if (isUnit) {
              // P1 UNIT: KARDS heavy damped thud, zero wood stamp
              ctx.triggerHitstop(26);
              ctx.triggerShake(0.068, 92, 0.55);
              audioDirector.playFlipClick();
              ctx.updateChoreography((p) => ({
                ...p,
                dustBurst: {
                  nonce: allocTriggerNonce(),
                  pos: [destPos[0], 0.08, destPos[2]],
                  mode: isIntl ? 'prussian_ink' : 'paper_dust',
                },
              }));
              // Passive/shield unit thin bronze anchor thread to guarded statue
              const guardStat = cardDef?.minionSpec?.guardStat;
              if (guardStat) {
                ctx.emitConduit(
                  destPos,
                  STATUE_LAYOUT[guardStat].anchorPos,
                  positiveConduit[0],
                  positiveConduit[1],
                  280,
                  'card_link',
                );
              }
            } else if (isRegime) {
              // P1 REGIME: crisp latch + wax seal
              ctx.triggerHitstop(40);
              ctx.triggerShake(cardId === 'ar2_currency_board' ? 0.12 : 0.085, 115, 0.8);
              audioDirector.playStampSlam(true);
              audioDirector.playGoldClink(true);
              ctx.updateChoreography((p) => ({
                ...p,
                dustBurst: {
                  nonce: allocTriggerNonce(),
                  pos: [destPos[0], 0.09, destPos[2]],
                  mode: isIntl ? 'prussian_ink' : 'paper_dust',
                  inkWave: cardId === 'ar2_currency_board',
                },
              }));
            } else {
              // P1 POLICY: synchronized single stamp impact + matte paper dust
              ctx.triggerHitstop(38);
              ctx.triggerShake(0.088, 108, 0.65);
              audioDirector.playStampSlam(true);
              ctx.updateChoreography((p) => ({
                ...p,
                dustBurst: {
                  nonce: allocTriggerNonce(),
                  pos: [destPos[0], 0.1, destPos[2]],
                  mode: isIntl ? 'prussian_ink' : 'paper_dust',
                },
              }));
            }

            if (apCommitEv?.apChartTab) {
              ctx.fireApCommitFlash(apCommitEv.apChartTab, cardId);
            }

            // Trigger unmistakable 3D activation pulse + tabletop ripple/motes for newly landed 5-slot & waiting-area cards
            if (summonedPlayerMinionId) {
              const unitAnchor = summonEv ? resolvePos(summonEv.target) : destPos;
              fireCardActivation(ctx, {
                zone: 'player_minion',
                targetId: summonedPlayerMinionId,
                pos: [unitAnchor[0], 0.045, unitAnchor[2]],
                tone: isIntl ? 'prussian' : 'emerald',
                intensity: 1.05,
                durationMs: reducedMotion ? 280 : 620,
              });
            }
            if (installedOngoingId) {
              const regAnchor = installEv ? resolvePos(installEv.target) : destPos;
              fireCardActivation(ctx, {
                zone: 'player_ongoing',
                targetId: installedOngoingId,
                pos: [regAnchor[0], 0.045, regAnchor[2]],
                tone: isIntl ? 'prussian' : 'gold',
                intensity: cardId === 'ar2_currency_board' ? 1.22 : 1.06,
                durationMs: reducedMotion ? 280 : 640,
              });
            }
            if (newlyStagedCard) {
              const stagedAnchor = getStagedPolicyAnchor(stagedCountTruth - 1, stagedCountTruth);
              fireCardActivation(ctx, {
                zone: 'staged_policy',
                targetId: newlyStagedCard.playId,
                pos: [stagedAnchor[0], stagedAnchor[1] + 0.012, stagedAnchor[2]],
                tone: isShock ? 'crimson' : isIntl ? 'prussian' : 'ivory',
                compact: true,
                intensity: isShock ? 1.12 : 0.98,
                durationMs: reducedMotion ? 260 : 560,
              });
            }
          },
          applyToPresented: (prev, truth) => {
            let next = shallowCloneState(prev);
            next.minionPlaysLeft = truth.minionPlaysLeft;
            next.policyPlaysLeft = remainingAfterPlay;
            // Immediately update real stats (VitalPedestals glides silently in 'silent_quick' mode!)
            if (!settlesStatsThisRun) {
              next.stats = { ...truth.stats };
            }
            // Keep newly enacted short-term policy card stamped in the tabletop staged zone
            next.stagedPolicyCards = (truth.stagedPolicyCards ?? []).map((p) => ({ ...p }));
            next.turnPlayedActions = [...(truth.turnPlayedActions ?? [])];
            next.turnUndoablePlayIds = [...(truth.turnUndoablePlayIds ?? [])];
            next.turnPlayerStatCons = truth.turnPlayerStatCons
              ? { ...truth.turnPlayerStatCons }
              : next.turnPlayerStatCons;
            next.turnPlayerStatGains = truth.turnPlayerStatGains
              ? { ...truth.turnPlayerStatGains }
              : next.turnPlayerStatGains;
            if (apCommitEv) {
              next.macro = { ...truth.macro, tAccount: { ...truth.macro.tAccount } };
            }
            if (summonEv) {
              next = upsertMinionFromTruth(
                next,
                truth,
                'player',
                summonEv.targetId,
                summonEv.cardId,
              );
            }
            if (installEv) {
              next = upsertOngoingFromTruth(next, truth, installEv.targetId, installEv.cardId);
            }
            return next;
          },
        });
      }

      // Track player cons/gains for ceremonial End-Turn replay; skip slow statue-beam feedback beats during snappy play!
      const statChanges = group.filter((e) => e.type === 'STAT_CHANGE' && e.stat && e.amount);
      const costStatChanges = statChanges.filter((e) => (e.amount ?? 0) < 0);
      const gainStatChanges = statChanges.filter((e) => (e.amount ?? 0) > 0);
      for (const sc of costStatChanges) {
        accPlayerCons[sc.stat!] += sc.amount!;
        playerConsSources.set(sc.stat!, destPos);
      }
      for (const sc of gainStatChanges) {
        accPlayerGains[sc.stat!] += sc.amount!;
        playerGainsSources.set(sc.stat!, destPos);
      }

      if (isCursePurgePlay) {
        showCurse(cardId, 'play', group, 0);
      } else {
        purgedCurses.forEach((event, idx) => {
          if (event.cardId) showCurse(event.cardId, 'cleanse', [], idx);
        });
      }

      // 5) Shield fortifies inside card play (matte brass heraldic guard frame!)
      const fortifies = group.filter((e) => e.type === 'SHIELD_FORTIFIED');
      for (const fEv of fortifies) {
        const shieldPos = resolvePos(fEv.target);
        const amt = fEv.amount ?? 0;
        beats.push({
          id: nextId('shield_fortify'),
          kind: 'SHIELD_FORTIFY',
          durationMs: 320,
          impactRatio: 0.45,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            ctx.emitConduit(
              destPos,
              shieldPos,
              positiveConduit[0],
              positiveConduit[1],
              220,
              'card_link',
            );
          },
          onImpact: (ctx) => {
            audioDirector.playGoldClink(true);
            ctx.triggerShake(0.045, 75, 0.35);
            ctx.updateChoreography((p) => ({
              ...p,
              shieldFortify: {
                nonce: allocTriggerNonce(),
                pos: shieldPos,
                amount: amt,
              },
            }));
            if (fEv.targetId) {
              fireCardActivation(ctx, {
                zone: 'player_minion',
                targetId: fEv.targetId,
                pos: [shieldPos[0], 0.045, shieldPos[2]],
                tone: isIntl ? 'prussian' : 'emerald',
                intensity: 1.08,
                durationMs: reducedMotion ? 260 : 560,
              });
            }
            ctx.emitFloatingNumber(
              [shieldPos[0], shieldPos[1] + 0.85, shieldPos[2]],
              formatShieldDelta(amt, false, lang),
              isIntl ? 'intl' : 'shield',
            );
          },
          applyToPresented: (prev) => patchMinionHp(prev, 'player', fEv.targetId, amt),
        });
      }

      // 6) Enemy minion damage & incapacitation (violent shudder -> ash-gray; formal liquidation happens at END_TURN)
      const damagedEnemies = group.filter(
        (e) => e.type === 'MINION_DAMAGED' && e.target?.kind === 'enemy_minion',
      );
      const incapacitatedSet = new Set(
        group.filter((e) => e.type === 'MINION_INCAPACITATED').map((e) => e.targetId ?? ''),
      );
      const lethalIncapHits = new Map(
        damagedEnemies
          .filter((e) => e.targetId && incapacitatedSet.has(e.targetId))
          .map((e) => [e.targetId, e]),
      );
      for (const dmgEv of damagedEnemies) {
        const targetPos = resolvePos(dmgEv.target);
        const amt = dmgEv.amount ?? 0;
        const isIncap = lethalIncapHits.get(dmgEv.targetId) === dmgEv;

        if (isIncap) {
          beats.push({
            id: nextId('incapacitate_enemy'),
            kind: 'MINION_INCAPACITATE',
            durationMs: reducedMotion ? 260 : 420,
            impactRatio: 0.34,
            hitstopMs: 52,
            cameraHint: 'action_demo',
            onStart: (ctx) => {
              ctx.emitConduit(
                destPos,
                targetPos,
                positiveConduit[0],
                positiveConduit[1],
                220,
                'attack_beam',
              );
            },
            onImpact: (ctx) => {
              ctx.triggerHitstop(52);
              ctx.triggerShake(0.115, 145, 0.78);
              audioDirector.playIncapacitateImpact();
              ctx.updateChoreography((p) => ({
                ...p,
                minionHit: null,
                minionIncapacitate: dmgEv.targetId
                  ? {
                      nonce: allocTriggerNonce(),
                      instanceId: dmgEv.targetId,
                    }
                  : null,
                dustBurst: {
                  nonce: allocTriggerNonce(),
                  pos: targetPos,
                  mode: 'ash',
                  dark: true,
                },
              }));
              ctx.emitFloatingNumber(
                [targetPos[0], targetPos[1] + 0.9, targetPos[2]],
                lang === 'en' ? 'Incapacitated' : '失能',
                'damage',
              );
            },
            applyToPresented: (prev) => incapacitateMinion(prev, dmgEv.targetId),
          });
          continue;
        }

        beats.push({
          id: nextId('clash_enemy'),
          kind: 'MINION_CLASH',
          durationMs: 320,
          impactRatio: 0.36,
          hitstopMs: 36,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            ctx.emitConduit(
              destPos,
              targetPos,
              positiveConduit[0],
              positiveConduit[1],
              240,
              'attack_beam',
            );
          },
          onImpact: (ctx) => {
            ctx.triggerHitstop(36);
            ctx.triggerShake(0.085, 105, 0.6);
            audioDirector.playHitImpact();
            ctx.updateChoreography((p) => ({
              ...p,
              minionHit: dmgEv.targetId
                ? { nonce: allocTriggerNonce(), instanceId: dmgEv.targetId, damage: amt }
                : null,
            }));
            ctx.emitFloatingNumber(
              [targetPos[0], targetPos[1] + 0.9, targetPos[2]],
              formatMinionDmg(amt, lang),
              'damage',
            );
          },
          applyToPresented: (prev) => patchMinionHp(prev, 'enemy', dmgEv.targetId, -amt),
        });
      }

      // 6a) Mother-collapse spawned token incapacitations during player action (no MINION_DAMAGED on token)
      const damagedEnemyIdSet = new Set(damagedEnemies.map((e) => e.targetId ?? ''));
      const motherCollapseIncaps = group.filter(
        (e) =>
          e.type === 'MINION_INCAPACITATED' &&
          e.targetId &&
          !damagedEnemyIdSet.has(e.targetId),
      );
      motherCollapseIncaps.forEach((mcEv, mcIdx) => {
        const tokPos = resolvePos(mcEv.target);
        const motherPos = mcEv.source ? resolvePos(mcEv.source) : destPos;
        beats.push({
          id: nextId('play_mother_collapse'),
          kind: 'MINION_INCAPACITATE',
          durationMs: reducedMotion ? 180 : 250,
          impactRatio: 0.42,
          hitstopMs: 28,
          tightBufferMs: 18,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            ctx.emitConduit(motherPos, tokPos, CONDUIT_CRIMSON[0], CONDUIT_GOLD[0], 190, 'lightning');
          },
          onImpact: (ctx) => {
            ctx.triggerHitstop(28);
            ctx.triggerShake(0.075, 95, 0.5);
            audioDirector.playChainBreak('spawned', mcIdx);
            ctx.updateChoreography((p) => ({
              ...p,
              minionIncapacitate: mcEv.targetId
                ? { nonce: allocTriggerNonce(), instanceId: mcEv.targetId }
                : p.minionIncapacitate,
              dustBurst: { nonce: allocTriggerNonce(), pos: tokPos, mode: 'ash', dark: true },
            }));
            ctx.emitFloatingNumber(
              [tokPos[0], tokPos[1] + 0.88, tokPos[2]],
              lang === 'en' ? 'Collapsed' : '衍生失能',
              'damage',
            );
          },
          applyToPresented: (prev) => incapacitateMinion(prev, mcEv.targetId),
        });
      });

      // 6b) Damage-to-Recovery (`打击回流`: crimson/amber or Prussian filament curving back to healed statue)
      const reclaims = group.filter((e) => e.type === 'DAMAGE_RECLAIMED');
      if (reclaims.length > 0) {
        const lastHitPos =
          damagedEnemies.length > 0
            ? resolvePos(damagedEnemies[damagedEnemies.length - 1].target)
            : destPos;
        emitDamageReclaimBeats(reclaims, lastHitPos, isIntl);
      }

      // 6c) Overkill Splash if emitted during player action
      const playOverkills = group.filter((e) => e.type === 'OVERKILL_SPLASH');
      for (const ov of playOverkills) {
        emitOverkillSplashBeat(resolvePos(ov.source), ov.amount ?? 0, true);
      }

      // 6d) Project advance on play (e.g. Chile Float +1 step on peg exit)
      const playProjAdv = group.filter((e) => e.type === 'PROJECT_ADVANCED');
      for (const pa of playProjAdv) {
        const projPos = resolvePos(pa.target ?? pa.source);
        const stepLabel =
          pa.projectProgress && pa.projectTarget
            ? lang === 'en'
              ? `Project ${pa.projectProgress}/${pa.projectTarget}`
              : `进度 ${pa.projectProgress}/${pa.projectTarget}`
            : lang === 'en'
              ? 'Project +1'
              : '工程推进 +1';
        beats.push({
          id: nextId('play_project_advance'),
          kind: 'ONGOING_PULSE',
          durationMs: 260,
          impactRatio: 0.45,
          tightBufferMs: 24,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            if (pa.targetId) {
              ctx.updateChoreography((p) => ({
                ...p,
                ongoingPulse: {
                  nonce: allocTriggerNonce(),
                  instanceId: pa.targetId!,
                  isIntl,
                },
              }));
              fireCardActivation(ctx, {
                zone: 'player_ongoing',
                targetId: pa.targetId,
                pos: [projPos[0], 0.045, projPos[2]],
                tone: isIntl ? 'prussian' : 'gold',
                intensity: 1.12,
                durationMs: reducedMotion ? 260 : 580,
              });
            }
          },
          onImpact: (ctx) => {
            audioDirector.playGoldClink(true);
            ctx.emitFloatingNumber(
              [projPos[0], projPos[1] + 0.88, projPos[2]],
              stepLabel,
              isIntl ? 'intl' : 'stat_gain',
            );
          },
          applyToPresented: (prev, truth) => syncOngoingFromTruth(prev, truth, pa.targetId),
        });
      }

      // Stay on the HQ for consecutive refunds instead of flying back and forth.
      refunds.forEach((_, i) => {
        const count = remainingAfterPlay + i + 1;
        beats.push({
          id: nextId('policy_refund'), kind: 'POLICY_REFUND',
          durationMs: i === 0 ? 540 : 380, impactRatio: i === 0 ? .38 : .2,
          cameraHint: 'policy_refund',
          onImpact: ctx => {
            audioDirector.playComboChime('gold');
            ctx.updateChoreography(p => ({...p, refundLamp: count}));
          },
          applyToPresented: prev => ({...prev, policyPlaysLeft: count}),
        });
      });

      // 7) Boss damage surge beam to Enemy HQ (exclude overkill_splash already rendered by 6c!)
      const bossDmgs = group.filter(
        (e) => e.type === 'BOSS_DAMAGED' && e.detail !== 'overkill_splash',
      );
      for (const bdEv of bossDmgs) {
        const srcPos =
          bdEv.detail === 'minion_kill_bonus' && bdEv.source
            ? resolvePos(bdEv.source)
            : destPos;
        const amt = bdEv.amount ?? 0;
        if (amt <= 0) continue;
        beats.push({
          id: nextId('boss_surge'),
          kind: 'CARD_TO_CARD_LINK',
          durationMs: 320,
          impactRatio: 0.45,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            ctx.emitConduit(
              srcPos,
              ANCHOR_POSITIONS.enemyHqBeam,
              positiveConduit[0],
              positiveConduit[1],
              230,
              'golden_surge',
            );
          },
          onImpact: (ctx) => {
            audioDirector.playComboChime('gold');
            ctx.triggerShake(amt >= 10 ? 0.105 : 0.08, 105, amt >= 10 ? 0.9 : 0.55);
            ctx.updateChoreography((p) => ({
              ...p,
              bossDamageNonce: p.bossDamageNonce + 1,
              dustBurst: {
                nonce: allocTriggerNonce(),
                pos: ANCHOR_POSITIONS.enemyHqBeam,
                mode: isIntl ? 'prussian_ink' : 'paper_dust',
                inkWave: amt >= 10,
              },
            }));
            ctx.emitFloatingNumber(
              [ANCHOR_POSITIONS.enemyHq[0], 1.15, ANCHOR_POSITIONS.enemyHq[2]],
              formatCrisisDelta(-amt, lang),
              isIntl ? 'intl' : 'boss_down',
            );
          },
          applyToPresented: (prev) => patchBossPower(prev, -amt),
        });
      }

      // 8) Boss power up from card side-effect
      const bossUps = group.filter((e) => e.type === 'BOSS_POWER_UP');
      for (const buEv of bossUps) {
        const amt = buEv.amount ?? 0;
        if (amt <= 0) continue;
        beats.push({
          id: nextId('boss_up'),
          kind: 'CARD_TO_CARD_LINK',
          durationMs: 300,
          impactRatio: 0.45,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            ctx.emitConduit(
              destPos,
              ANCHOR_POSITIONS.enemyHqBeam,
              CONDUIT_CRIMSON[0],
              CONDUIT_CRIMSON[1],
              220,
              'attack_beam',
            );
          },
          onImpact: (ctx) => {
            audioDirector.playFlipClick();
            ctx.emitFloatingNumber(
              [ANCHOR_POSITIONS.enemyHq[0], 1.15, ANCHOR_POSITIONS.enemyHq[2]],
              formatCrisisDelta(amt, lang),
              'boss_up',
            );
          },
          applyToPresented: (prev) => patchBossPower(prev, amt),
        });
      }

      // 10) Curse injected inside card play
      const curses = group.filter((e) => e.type === 'CURSE_INJECTED');
      for (const cEv of curses) {
        const dest = (cEv.detail as 'hand' | 'draw_top' | 'discard') ?? 'hand';
        const targetPos =
          dest === 'hand'
            ? ANCHOR_POSITIONS.defaultHandOrigin
            : ANCHOR_POSITIONS.deckDiscardCorner;
        beats.push({
          id: nextId('curse_fling'),
          kind: 'CURSE_DROP',
          durationMs: 380,
          impactRatio: 0.6,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            const timing = ctx.getBeatTiming();
            audioDirector.playCardTheme(cEv.cardId ?? 'curse_black_fx');
            ctx.updateChoreography((p) => ({
              ...p,
              bossCurseNonce: p.bossCurseNonce + 1,
              bossCurseFling: {
                nonce: allocTriggerNonce(),
                cardId: cEv.cardId ?? 'curse_black_fx',
                targetPos,
                dest,
                durationMs: timing.durationMs,
              },
            }));
          },
          onImpact: (ctx) => {
            audioDirector.playCardDeploy('curse');
            ctx.triggerShake(0.06, 90);
          },
          applyToPresented: (prev, truth) => {
            const next = shallowCloneState(prev);
            next.hand = [...truth.hand];
            return next;
          },
        });
      }

      // 11) Immediate Boss Shatter (P <= 0 early victory during player turn!)
      const playBossShatter = group.some((e) => e.type === 'BOSS_SHATTERED');
      if (playBossShatter) {
        emitBossShatterBeat(destPos);
      }
      const playOutcome = group.find((e) => e.type === 'OUTCOME_REACHED');
      if (playOutcome) {
        emitOutcomeRevealBeat(playOutcome, playBossShatter);
      }

      continue;
    }

    // =========================================================================
    // SEQUENCE D + E: ENEMY / BOSS ATTACK -> SHIELD -> PLAYER HQ -> STATUE PHYSICAL FEEDBACK
    // =========================================================================
    if (hasEnemyAttack) {
      hadEnemyActionThisRun = true;
      // During turn-end sequences, keep tabletop uninterrupted through Steps 1-4; statues flush together in Step 5!
      if (settlesStatsThisRun && !isTurnSequence) flushPlayerSettlements();
      const bossAtk = group.find((e) => e.type === 'BOSS_ATTACK');
      const minionAtk = group.find((e) => e.type === 'ENEMY_MINION_ATTACK');
      const attackerPos = bossAtk
        ? ANCHOR_POSITIONS.enemyHqBeam
        : resolvePos(minionAtk?.source);
      const shieldBlocks = group.filter((e) => e.type === 'SHIELD_BLOCK');
      const killedShieldIds = new Set(
        group
          .filter((e) => e.type === 'MINION_KILLED' && e.target?.kind === 'player_minion')
          .map((e) => e.targetId ?? ''),
      );
      const hqHit = group.find((e) => e.type === 'HQ_HIT');
      const transfers = group.filter((e) => e.type === 'HQ_TO_STATUE_TRANSFER');
      const statChanges = group.filter((e) => e.type === 'STAT_CHANGE' && e.stat && e.amount);

      const retaliations = group.filter((e) => e.type === 'MINION_RETALIATE');
      const retalBossDmgs = group.filter(
        (e) => e.type === 'BOSS_DAMAGED' && e.detail !== 'overkill_splash',
      );
      const retalShieldBossDmgs = retalBossDmgs.filter((e) => e.detail === 'shield_retaliate');
      const retalKillBonusBossDmgs = retalBossDmgs.filter((e) => e.detail !== 'shield_retaliate');
      const retalOverkills = group.filter((e) => e.type === 'OVERKILL_SPLASH');
      const retalKilledEnemies = group.filter(
        (e) =>
          e.type === 'MINION_KILLED' &&
          e.target?.kind === 'enemy_minion' &&
          e.detail !== 'boss_shatter',
      );
      const retalKilledIds = new Set(retalKilledEnemies.map((e) => e.targetId ?? ''));
      const retalIncaps = new Set(
        group.filter((e) => e.type === 'MINION_INCAPACITATED').map((e) => e.targetId ?? ''),
      );
      const enemyInjectedCurses = group.filter((e) => e.type === 'CURSE_INJECTED');
      const enemyEscalated = group.filter((e) => e.type === 'ENEMY_ESCALATED');
      const enemyHeals = group.filter((e) => e.type === 'ENEMY_HEALED');
      const enemySpawns = group.filter(
        (e) => e.type === 'MINION_SUMMONED' && e.target?.kind === 'enemy_minion',
      );
      const enemyBossUps = group.filter((e) => e.type === 'BOSS_POWER_UP');
      const handledRetalKills = new Set<string>();

      if (shieldBlocks.length > 0) {
        for (let i = 0; i < shieldBlocks.length; i++) {
          const sb = shieldBlocks[i];
          const shieldPos = resolvePos(sb.target);
          const absorbed = sb.absorbedAmount ?? sb.amount ?? 0;
          const isBroken = Boolean(sb.targetId && killedShieldIds.has(sb.targetId));

          beats.push({
            id: nextId('shield_block'),
            kind: 'SHIELD_INTERCEPT',
            durationMs: isBroken ? 540 : 440,
            impactRatio: 0.44,
            hitstopMs: isBroken ? 54 : 36,
            cameraHint: 'action_demo',
            onStart: (ctx) => {
              if (i === 0) {
                if (bossAtk) {
                  audioDirector.playDangerPulse();
                  audioDirector.playTheme('mist_whisper');
                  ctx.updateChoreography((p) => ({
                    ...p,
                    bossAttackNonce: p.bossAttackNonce + 1,
                  }));
                } else if (minionAtk?.targetId) {
                  ctx.updateChoreography((p) => ({
                    ...p,
                    minionLunge: {
                      nonce: allocTriggerNonce(),
                      instanceId: minionAtk.targetId!,
                      side: 'enemy',
                      targetPos: shieldPos,
                    },
                  }));
                }
              }
              ctx.emitConduit(
                attackerPos,
                shieldPos,
                CONDUIT_CRIMSON[0],
                CONDUIT_CRIMSON[1],
                220,
                'attack_beam',
              );
            },
            onImpact: (ctx) => {
              ctx.triggerHitstop(isBroken ? 54 : 36);
              ctx.triggerShake(isBroken ? 0.12 : 0.075, isBroken ? 120 : 90, isBroken ? 0.95 : 0.45);
              audioDirector.playGoldClink(true);
              if (isBroken) audioDirector.playWaxCrack(true);
              ctx.updateChoreography((p) => ({
                ...p,
                shieldRipple: {
                  nonce: allocTriggerNonce(),
                  pos: shieldPos,
                  broken: isBroken,
                  blockedAmount: absorbed,
                },
                paperShatter: isBroken
                  ? { nonce: allocTriggerNonce(), pos: shieldPos }
                  : p.paperShatter,
              }));
              if (sb.targetId) {
                fireCardActivation(ctx, {
                  zone: 'player_minion',
                  targetId: sb.targetId,
                  pos: [shieldPos[0], 0.045, shieldPos[2]],
                  tone: isBroken ? 'crimson' : 'emerald',
                  intensity: isBroken ? 1.15 : 1.05,
                  durationMs: reducedMotion ? 240 : 520,
                });
              }
              ctx.emitFloatingNumber(
                [shieldPos[0], shieldPos[1] + 0.9, shieldPos[2]],
                formatShieldDelta(absorbed, true, lang),
                'shield',
              );
            },
            applyToPresented: (prev) =>
              isBroken
                ? removeMinion(prev, 'player', sb.targetId)
                : patchMinionHp(prev, 'player', sb.targetId, -absorbed),
          });

          // Crisp KARDS-style shield counter-attack (`gl_reserve_pool` / `ar1_price_commission`, <=240ms)
          const myRetals = retaliations.filter(
            (r) =>
              (r.source?.instanceId && r.source.instanceId === sb.targetId) ||
              (retaliations.length === 1 && i === 0),
          );
          for (const ret of myRetals) {
            const retAmt = ret.amount ?? 0;
            const retTargetId = ret.targetId ?? ret.target?.instanceId ?? minionAtk?.targetId;
            const retTargetPos = ret.target ? resolvePos(ret.target) : attackerPos;
            const retKilled = Boolean(retTargetId && retalKilledIds.has(retTargetId));
            const retIncap = Boolean(retTargetId && retalIncaps.has(retTargetId));
            const linkedBossDmg = retalShieldBossDmgs.find(
              (bd) => !bd.source?.instanceId || bd.source.instanceId === sb.targetId,
            );
            beats.push({
              id: nextId('shield_retaliate'),
              kind: 'INSTITUTION_RETALIATE',
              durationMs: reducedMotion ? 170 : 240,
              impactRatio: 0.42,
              hitstopMs: 26,
              tightBufferMs: 22,
              cameraHint: 'action_demo',
              onStart: (ctx) => {
                if (sb.targetId && !isBroken) {
                  ctx.updateChoreography((p) => ({
                    ...p,
                    minionLunge: {
                      nonce: allocTriggerNonce(),
                      instanceId: sb.targetId!,
                      side: 'player',
                      targetPos: retTargetPos,
                    },
                  }));
                  fireCardActivation(ctx, {
                    zone: 'player_minion',
                    targetId: sb.targetId,
                    pos: [shieldPos[0], 0.045, shieldPos[2]],
                    tone: 'gold',
                    intensity: 1.15,
                    durationMs: reducedMotion ? 240 : 520,
                  });
                }
                ctx.emitConduit(
                  shieldPos,
                  retTargetPos,
                  CONDUIT_GOLD[0],
                  CONDUIT_GOLD[1],
                  180,
                  'golden_surge',
                );
                if (linkedBossDmg && (linkedBossDmg.amount ?? 0) > 0) {
                  ctx.emitConduit(
                    shieldPos,
                    ANCHOR_POSITIONS.enemyHqBeam,
                    CONDUIT_GOLD[0],
                    CONDUIT_GOLD[1],
                    200,
                    'golden_surge',
                  );
                }
              },
              onImpact: (ctx) => {
                ctx.triggerHitstop(26);
                ctx.triggerShake(0.072, 90, 0.5);
                audioDirector.playInstitutionStrike(true);
                if (retIncap) audioDirector.playIncapacitateImpact();
                ctx.updateChoreography((p) => ({
                  ...p,
                  minionHit:
                    !retIncap && retTargetId
                      ? { nonce: allocTriggerNonce(), instanceId: retTargetId, damage: retAmt }
                      : p.minionHit,
                  minionIncapacitate:
                    retIncap && retTargetId
                      ? { nonce: allocTriggerNonce(), instanceId: retTargetId }
                      : p.minionIncapacitate,
                  bossDamageNonce:
                    linkedBossDmg && (linkedBossDmg.amount ?? 0) > 0
                      ? p.bossDamageNonce + 1
                      : p.bossDamageNonce,
                  dustBurst: {
                    nonce: allocTriggerNonce(),
                    pos: retTargetPos,
                    mode: retIncap || retKilled ? 'ash' : 'paper_dust',
                    dark: retIncap || retKilled,
                  },
                }));
                ctx.emitFloatingNumber(
                  [retTargetPos[0], retTargetPos[1] + 0.9, retTargetPos[2]],
                  retKilled
                    ? lang === 'en'
                      ? 'Counter Kill'
                      : '反击肃清'
                    : retIncap
                      ? lang === 'en'
                        ? 'Counter KO'
                        : '反击失能'
                      : lang === 'en'
                        ? `Counter −${retAmt}`
                        : `反击 −${retAmt}`,
                  'shield',
                );
                if (linkedBossDmg && (linkedBossDmg.amount ?? 0) > 0) {
                  ctx.emitFloatingNumber(
                    [ANCHOR_POSITIONS.enemyHq[0], 1.15, ANCHOR_POSITIONS.enemyHq[2]],
                    formatCrisisDelta(-(linkedBossDmg.amount ?? 0), lang),
                    'boss_down',
                  );
                }
              },
              applyToPresented: (prev) => {
                let next = retIncap
                  ? incapacitateMinion(prev, retTargetId)
                  : patchMinionHp(prev, 'enemy', retTargetId, -retAmt);
                for (const incapId of retalIncaps) {
                  if (incapId) next = incapacitateMinion(next, incapId);
                }
                if (linkedBossDmg && (linkedBossDmg.amount ?? 0) > 0) {
                  next = applyBossPowerForBeat(next, -(linkedBossDmg.amount ?? 0));
                }
                return next;
              },
            });

            if (retKilled && retTargetId && !handledRetalKills.has(retTargetId)) {
              handledRetalKills.add(retTargetId);
              const myKills = retalKilledEnemies.filter(
                (k) =>
                  k.targetId === retTargetId ||
                  k.detail === 'mother_collapse' ||
                  k.detail === 'retaliation_mother_collapse',
              );
              for (const mk of myKills) {
                if (mk.targetId) handledRetalKills.add(mk.targetId);
              }
              emitEnemyDeathCloseUpBeats(myKills);
            }
          }
        }
        // Any remaining retaliation kills (fallback if emitted directly), kill-bonus Boss P drain, and overkill splashes
        const unrenderedRetalKills = retalKilledEnemies.filter(
          (k) => !k.targetId || !handledRetalKills.has(k.targetId),
        );
        emitEnemyDeathCloseUpBeats(unrenderedRetalKills);
        for (const kb of retalKillBonusBossDmgs) {
          const amt = kb.amount ?? 0;
          if (amt <= 0) continue;
          const kbPos = kb.source ? resolvePos(kb.source) : attackerPos;
          beats.push({
            id: nextId('retal_kill_bonus_p'),
            kind: 'CARD_TO_CARD_LINK',
            durationMs: reducedMotion ? 200 : 280,
            impactRatio: 0.45,
            tightBufferMs: 22,
            cameraHint: 'action_demo',
            onStart: (ctx) => {
              ctx.emitConduit(kbPos, ANCHOR_POSITIONS.enemyHqBeam, CONDUIT_GOLD[0], CONDUIT_GOLD[1], 210, 'golden_surge');
            },
            onImpact: (ctx) => {
              audioDirector.playComboChime('gold');
              ctx.updateChoreography((p) => ({ ...p, bossDamageNonce: p.bossDamageNonce + 1 }));
              ctx.emitFloatingNumber(
                [ANCHOR_POSITIONS.enemyHq[0], 1.16, ANCHOR_POSITIONS.enemyHq[2]],
                formatCrisisDelta(-amt, lang),
                'boss_down',
              );
            },
            applyToPresented: (prev) => applyBossPowerForBeat(prev, -amt),
          });
        }
        for (const ov of retalOverkills) {
          emitOverkillSplashBeat(resolvePos(ov.source), ov.amount ?? 0, true);
        }
      }

      if (hqHit) {
        const hitStat: StatKey = hqHit.stat ?? bossAtk?.stat ?? 'FS';
        const hitAmt = hqHit.amount ?? 0;
        const beamStart =
          shieldBlocks.length > 0
            ? resolvePos(shieldBlocks[shieldBlocks.length - 1].target)
            : attackerPos;

        beats.push({
          id: nextId('hq_hit'),
          kind: 'HQ_IMPACT',
          durationMs: 480,
          impactRatio: 0.46,
          hitstopMs: 48,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            if (shieldBlocks.length === 0) {
              if (bossAtk) {
                audioDirector.playDangerPulse();
                audioDirector.playTheme('mist_whisper');
                ctx.updateChoreography((p) => ({
                  ...p,
                  bossAttackNonce: p.bossAttackNonce + 1,
                }));
              } else if (minionAtk?.targetId) {
                ctx.updateChoreography((p) => ({
                  ...p,
                  minionLunge: {
                    nonce: allocTriggerNonce(),
                    instanceId: minionAtk.targetId!,
                    side: 'enemy',
                    targetPos: ANCHOR_POSITIONS.playerHqBeam,
                  },
                }));
              }
            }
            ctx.emitConduit(
              beamStart,
              ANCHOR_POSITIONS.playerHqBeam,
              CONDUIT_CRIMSON[0],
              CONDUIT_CRIMSON[1],
              240,
              'attack_beam',
            );
          },
          onImpact: (ctx) => {
            ctx.triggerHitstop(48);
            ctx.triggerShake(0.145, 155, 1.15);
            audioDirector.playStampSlam();
            ctx.updateChoreography((p) => ({
              ...p,
              playerHqHit: {
                nonce: allocTriggerNonce(),
                amount: hitAmt,
                stat: hitStat,
              },
              dustBurst: {
                nonce: allocTriggerNonce(),
                pos: ANCHOR_POSITIONS.playerHqBeam,
                mode: 'crimson_ink',
                dark: true,
              },
            }));
            ctx.emitFloatingNumber(
              [ANCHOR_POSITIONS.playerHq[0], 0.95, ANCHOR_POSITIONS.playerHq[2]],
              formatHqHit(hitAmt, lang),
              'damage',
            );
          },
        });

        // Causality Conduit from Player HQ -> Left Statue (physical vibration & prop reaction only;
        // all enemy stat damage rolls DOWN together in Settlement ③ 敌人牌 cons!)
        const affectedStats: StatKey[] =
          transfers.length > 0 ? transfers.map((t) => t.stat ?? hitStat) : [hitStat];
        const hqDamageStats = statChanges.filter(
          (sc) => sc.detail !== 'enemy_kill_bonus' && (sc.amount ?? 0) < 0,
        );
        const hqChanges: Array<{ stat: StatKey; amount: number; sourcePos: [number, number, number] }> =
          hqDamageStats.length > 0
            ? hqDamageStats.map((sc) => ({
                stat: sc.stat!,
                amount: sc.amount!,
                sourcePos: ANCHOR_POSITIONS.playerHqConduitPort,
              }))
            : affectedStats.map((s) => ({
                stat: s,
                amount: -hitAmt,
                sourcePos: ANCHOR_POSITIONS.playerHqConduitPort,
              }));
        for (const item of hqChanges) {
          if (item.amount < 0) accEnemyCons[item.stat] += item.amount;
          enemyHitSources.set(item.stat, item.sourcePos);
        }
        emitStatueFeedbackBeat({
          idPrefix: 'hq_to_statue_touch',
          changes: hqChanges,
          positiveTone: CONDUIT_GOLD,
          isIntl: false,
          conduitStyleForLoss: 'hq_conduit',
          showFloating: false,
        });
      }

      // Positive stat kill bonuses from shield retaliation kills (`enemy_kill_bonus`)
      const retalKillBonusStats = statChanges.filter((sc) => sc.detail === 'enemy_kill_bonus');
      if (retalKillBonusStats.length > 0) {
        emitStatueFeedbackBeat({
          idPrefix: 'retal_kill_stat_bonus',
          changes: retalKillBonusStats.map((sc) => ({
            stat: sc.stat!,
            amount: sc.amount ?? 0,
            sourcePos: resolvePos(sc.source),
          })),
          positiveTone: CONDUIT_GOLD,
          isIntl: false,
          showFloating: true,
        });
      }

      // Enemy minion bundled turn-end traits (curse infiltration, escalation, heal, token spawn, P gain)
      for (const cEv of enemyInjectedCurses) {
        const dest = (cEv.detail as 'hand' | 'draw_top' | 'discard') ?? 'hand';
        const targetPos =
          dest === 'hand' ? ANCHOR_POSITIONS.defaultHandOrigin : ANCHOR_POSITIONS.deckDiscardCorner;
        beats.push({
          id: nextId('enemy_curse_inject'),
          kind: 'CURSE_DROP',
          durationMs: reducedMotion ? 220 : 340,
          impactRatio: 0.56,
          tightBufferMs: 28,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            const timing = ctx.getBeatTiming();
            audioDirector.playCardTheme(cEv.cardId ?? 'curse_black_fx');
            ctx.updateChoreography((p) => ({
              ...p,
              bossCurseNonce: p.bossCurseNonce + 1,
              bossCurseFling: {
                nonce: allocTriggerNonce(),
                cardId: cEv.cardId ?? 'curse_black_fx',
                targetPos,
                dest,
                durationMs: timing.durationMs,
              },
            }));
          },
          onImpact: (ctx) => {
            audioDirector.playCardDeploy('curse');
            ctx.triggerShake(0.055, 80);
          },
          applyToPresented: (prev, truth) => {
            const next = shallowCloneState(prev);
            next.hand = [...truth.hand];
            return next;
          },
        });
      }
      for (const escEv of enemyEscalated) {
        const escPos = resolvePos(escEv.target ?? escEv.source);
        const amt = escEv.amount ?? 4;
        beats.push({
          id: nextId('enemy_escalate'),
          kind: 'CARD_TO_CARD_LINK',
          durationMs: 240,
          impactRatio: 0.45,
          tightBufferMs: 22,
          cameraHint: 'action_demo',
          onImpact: (ctx) => {
            audioDirector.playFlipClick();
            ctx.emitFloatingNumber(
              [escPos[0], escPos[1] + 0.88, escPos[2]],
              lang === 'en' ? `Grows +${amt}` : `递增 +${amt}`,
              'boss_up',
            );
          },
          applyToPresented: (prev, truth) =>
            upsertMinionFromTruth(prev, truth, 'enemy', escEv.targetId, escEv.cardId),
        });
      }
      for (const hEv of enemyHeals) {
        const hPos = resolvePos(hEv.target);
        const amt = hEv.amount ?? 0;
        if (amt <= 0) continue;
        beats.push({
          id: nextId('enemy_heal'),
          kind: 'CARD_TO_CARD_LINK',
          durationMs: 240,
          impactRatio: 0.45,
          tightBufferMs: 20,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            ctx.emitConduit(attackerPos, hPos, CONDUIT_CRIMSON[0], CONDUIT_GOLD[0], 190, 'card_link');
          },
          onImpact: (ctx) => {
            audioDirector.playFlipClick();
            ctx.emitFloatingNumber(
              [hPos[0], hPos[1] + 0.85, hPos[2]],
              lang === 'en' ? `HP +${amt}` : `稳固 +${amt}`,
              'boss_up',
            );
          },
          applyToPresented: (prev) => patchMinionHp(prev, 'enemy', hEv.targetId, amt),
        });
      }
      for (const spEv of enemySpawns) {
        const spPos = resolvePos(spEv.target);
        beats.push({
          id: nextId('enemy_token_spawn'),
          kind: 'ENEMY_CARD_DROP_IN',
          durationMs: reducedMotion ? 180 : 280,
          impactRatio: 0.52,
          tightBufferMs: 24,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            ctx.emitConduit(attackerPos, spPos, CONDUIT_CRIMSON[0], '#2A1816', 210, 'attack_beam');
          },
          onImpact: (ctx) => {
            audioDirector.playCardDeploy('enemy');
            ctx.triggerShake(0.065, 90);
            ctx.updateChoreography((p) => ({
              ...p,
              dustBurst: {
                nonce: allocTriggerNonce(),
                pos: spPos,
                mode: 'dark_ink',
                dark: true,
              },
            }));
          },
          applyToPresented: (prev, truth) =>
            upsertMinionFromTruth(prev, truth, 'enemy', spEv.targetId, spEv.cardId),
        });
      }
      for (const buEv of enemyBossUps) {
        const amt = buEv.amount ?? 0;
        if (amt <= 0) continue;
        beats.push({
          id: nextId('enemy_boss_up'),
          kind: 'CARD_TO_CARD_LINK',
          durationMs: 260,
          impactRatio: 0.45,
          tightBufferMs: 22,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            ctx.emitConduit(attackerPos, ANCHOR_POSITIONS.enemyHqBeam, CONDUIT_CRIMSON[0], CONDUIT_CRIMSON[1], 200, 'attack_beam');
          },
          onImpact: (ctx) => {
            audioDirector.playFlipClick();
            ctx.emitFloatingNumber(
              [ANCHOR_POSITIONS.enemyHq[0], 1.15, ANCHOR_POSITIONS.enemyHq[2]],
              formatCrisisDelta(amt, lang),
              'boss_up',
            );
          },
          applyToPresented: (prev) => applyBossPowerForBeat(prev, amt),
        });
      }
      const atkBossShatter = group.some((e) => e.type === 'BOSS_SHATTERED');
      const atkOutcome = group.find((e) => e.type === 'OUTCOME_REACHED');
      if (atkBossShatter || atkOutcome) {
        deferOrEmitTerminal(atkBossShatter, attackerPos, atkOutcome);
      }
      continue;
    }

    // =========================================================================
    // SEQUENCE G1: ONGOING / MANHATTAN PROJECT / AUTO-ATTACK INSTITUTION PULSES
    // =========================================================================
    if (hasOngoingTick) {
      const projCompleted = group.find((e) => e.type === 'PROJECT_COMPLETED');
      const projAdvanced = group.find((e) => e.type === 'PROJECT_ADVANCED');
      const autoAttack = group.find((e) => e.type === 'MINION_AUTO_ATTACK');
      const trigEv =
        group.find((e) => e.type === 'ONGOING_TRIGGERED' || e.type === 'MINION_TRIGGERED') ??
        projCompleted ??
        projAdvanced ??
        autoAttack!;
      const srcPos = resolvePos(trigEv.source ?? trigEv.target);
      const isIntl = isIntlCardId(trigEv.cardId);
      const positiveTone = isIntl ? CONDUIT_PRUSSIAN : CONDUIT_GOLD;
      const statChanges = group.filter((e) => e.type === 'STAT_CHANGE' && e.stat && e.amount);
      const bossChanges = group.filter(
        (e) =>
          (e.type === 'BOSS_DAMAGED' && e.detail !== 'overkill_splash') ||
          e.type === 'BOSS_POWER_UP',
      );
      const selfHeals = group.filter((e) => e.type === 'SHIELD_FORTIFIED');
      const groupDamagedEnemies = group.filter(
        (e) => e.type === 'MINION_DAMAGED' && e.target?.kind === 'enemy_minion',
      );
      const groupKilledEnemies = group.filter(
        (e) =>
          e.type === 'MINION_KILLED' &&
          e.target?.kind === 'enemy_minion' &&
          e.detail !== 'boss_shatter',
      );
      const groupKilledIds = new Set(groupKilledEnemies.map((e) => e.targetId ?? ''));
      const groupIncaps = new Set(
        group.filter((e) => e.type === 'MINION_INCAPACITATED').map((e) => e.targetId ?? ''),
      );
      const groupPurgedCurses = group.filter(
        (e) => e.type === 'CURSE_PURGED' || e.type === 'CURSE_EXHAUSTED',
      );
      const groupOverkills = group.filter((e) => e.type === 'OVERKILL_SPLASH');
      const groupBossShatter = group.some((e) => e.type === 'BOSS_SHATTERED');
      const groupOutcome = group.find((e) => e.type === 'OUTCOME_REACHED');

      for (const sc of statChanges) {
        const s = sc.stat!;
        const amt = sc.amount ?? 0;
        if (amt < 0) {
          accPlayerCons[s] += amt;
          playerConsSources.set(s, srcPos);
        } else if (amt > 0) {
          accPlayerGains[s] += amt;
          playerGainsSources.set(s, srcPos);
        }
      }

      // A) Player Institution Auto-Attack (`gl_tax_bureau`, quick KARDS lunge + brass bolt <=250ms)
      if (autoAttack) {
        const atkTargetId = autoAttack.targetId ?? autoAttack.target?.instanceId;
        const atkTargetPos = resolvePos(autoAttack.target);
        const atkAmt = autoAttack.amount ?? groupDamagedEnemies[0]?.amount ?? 6;
        const isKilled = Boolean(atkTargetId && groupKilledIds.has(atkTargetId));
        const isIncap = Boolean(atkTargetId && groupIncaps.has(atkTargetId));
        const instId = autoAttack.source?.instanceId;

        beats.push({
          id: nextId('inst_auto_strike'),
          kind: 'INSTITUTION_STRIKE',
          durationMs: reducedMotion ? 180 : 250,
          impactRatio: 0.44,
          hitstopMs: 28,
          tightBufferMs: 32,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            if (instId) {
              ctx.updateChoreography((p) => ({
                ...p,
                minionLunge: {
                  nonce: allocTriggerNonce(),
                  instanceId: instId,
                  side: 'player',
                  targetPos: atkTargetPos,
                },
              }));
              fireCardActivation(ctx, {
                zone: 'player_minion',
                targetId: instId,
                pos: [srcPos[0], 0.045, srcPos[2]],
                tone: isIntl ? 'prussian' : 'gold',
                intensity: 1.16,
                durationMs: reducedMotion ? 260 : 560,
              });
            }
            ctx.emitConduit(
              srcPos,
              atkTargetPos,
              positiveTone[0],
              positiveTone[1],
              190,
              'attack_beam',
            );
          },
          onImpact: (ctx) => {
            ctx.triggerHitstop(28);
            ctx.triggerShake(isIncap || isKilled ? 0.10 : 0.068, 95, isIncap || isKilled ? 0.7 : 0.45);
            audioDirector.playInstitutionStrike(false);
            if (isIncap) audioDirector.playIncapacitateImpact();
            ctx.updateChoreography((p) => ({
              ...p,
              minionHit:
                !isIncap && atkTargetId
                  ? { nonce: allocTriggerNonce(), instanceId: atkTargetId, damage: atkAmt }
                  : p.minionHit,
              minionIncapacitate:
                isIncap && atkTargetId
                  ? { nonce: allocTriggerNonce(), instanceId: atkTargetId }
                  : p.minionIncapacitate,
              dustBurst: {
                nonce: allocTriggerNonce(),
                pos: atkTargetPos,
                mode: isIncap || isKilled ? 'ash' : 'paper_dust',
                dark: isIncap || isKilled,
              },
            }));
            ctx.emitFloatingNumber(
              [atkTargetPos[0], atkTargetPos[1] + 0.9, atkTargetPos[2]],
              isKilled
                ? lang === 'en'
                  ? 'Audit Purge'
                  : '稽查肃清'
                : isIncap
                  ? lang === 'en'
                    ? 'Incapacitated'
                    : '稽查失能'
                  : formatMinionDmg(atkAmt, lang),
              'damage',
            );
          },
          applyToPresented: (prev) => {
            let next = isIncap
              ? incapacitateMinion(prev, atkTargetId)
              : patchMinionHp(prev, 'enemy', atkTargetId, -atkAmt);
            for (const incapId of groupIncaps) {
              if (incapId) next = incapacitateMinion(next, incapId);
            }
            return next;
          },
        });
        emitEnemyDeathCloseUpBeats(groupKilledEnemies);
        if (statChanges.length > 0) {
          emitStatueFeedbackBeat({
            idPrefix: 'inst_strike_kill_stat',
            changes: statChanges.map((sc) => ({
              stat: sc.stat!,
              amount: sc.amount ?? 0,
              sourcePos: sc.source ? resolvePos(sc.source) : atkTargetPos,
            })),
            positiveTone,
            isIntl,
            showFloating: true,
          });
        }
        for (const bc of bossChanges) {
          const amt = bc.amount ?? 0;
          if (amt <= 0) continue;
          const isDown = bc.type === 'BOSS_DAMAGED';
          const bcPos = bc.source ? resolvePos(bc.source) : atkTargetPos;
          beats.push({
            id: nextId('inst_strike_boss_p'),
            kind: 'CARD_TO_CARD_LINK',
            durationMs: reducedMotion ? 200 : 280,
            impactRatio: 0.45,
            tightBufferMs: 22,
            cameraHint: 'action_demo',
            onStart: (ctx) => {
              ctx.emitConduit(
                bcPos,
                ANCHOR_POSITIONS.enemyHqBeam,
                isDown ? positiveTone[0] : CONDUIT_CRIMSON[0],
                isDown ? positiveTone[1] : CONDUIT_CRIMSON[1],
                210,
                isDown ? 'golden_surge' : 'attack_beam',
              );
            },
            onImpact: (ctx) => {
              audioDirector.playComboChime('gold');
              if (isDown) {
                ctx.updateChoreography((p) => ({ ...p, bossDamageNonce: p.bossDamageNonce + 1 }));
              }
              ctx.emitFloatingNumber(
                [ANCHOR_POSITIONS.enemyHq[0], 1.16, ANCHOR_POSITIONS.enemyHq[2]],
                formatCrisisDelta(isDown ? -amt : amt, lang),
                isDown ? 'boss_down' : 'boss_up',
              );
            },
            applyToPresented: (prev) => applyBossPowerForBeat(prev, isDown ? -amt : amt),
          });
        }
        for (const ov of groupOverkills) {
          emitOverkillSplashBeat(atkTargetPos, ov.amount ?? 0, true);
        }
        if (groupBossShatter || groupOutcome) {
          deferOrEmitTerminal(groupBossShatter, atkTargetPos, groupOutcome);
        }
        continue;
      }

      // B) Manhattan Project 2/2 Ceremonial Golden-Wax Detonation (`PROJECT_COMPLETED`)
      if (projCompleted) {
        const projDef =
          projCompleted.cardId && projCompleted.cardId !== 'ar2_corralito_gate'
            ? CARD_CATALOG[projCompleted.cardId]
            : undefined;
        const payoffBanner = projDef?.projectSpec
          ? lang === 'en'
            ? projDef.projectSpec.payoffName.en
            : projDef.projectSpec.payoffName.zh
          : lang === 'en'
            ? 'Regime Complete!'
            : '体制已完成';
        const enemyTargetPositions = groupDamagedEnemies.map((ev) => resolvePos(ev.target));

        beats.push({
          id: nextId('project_detonate'),
          kind: 'PROJECT_DETONATE',
          durationMs: reducedMotion ? 460 : 760,
          impactRatio: 0.36,
          hitstopMs: 68,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            ctx.updateChoreography((p) => ({
              ...p,
              shockDimNonce: p.shockDimNonce + 1,
              ongoingPulse: projCompleted.targetId
                ? {
                    nonce: allocTriggerNonce(),
                    instanceId: projCompleted.targetId,
                    isIntl,
                  }
                : p.ongoingPulse,
            }));
            if (projCompleted.targetId) {
              fireCardActivation(ctx, {
                zone: 'player_ongoing',
                targetId: projCompleted.targetId,
                pos: [srcPos[0], 0.045, srcPos[2]],
                tone: isIntl ? 'prussian' : 'gold',
                intensity: 1.38,
                durationMs: reducedMotion ? 340 : 780,
              });
            }
            for (const ePos of enemyTargetPositions) {
              ctx.emitConduit(srcPos, ePos, positiveTone[0], positiveTone[1], 320, 'golden_surge');
            }
            for (const bc of bossChanges) {
              if (bc.type === 'BOSS_DAMAGED') {
                ctx.emitConduit(
                  srcPos,
                  ANCHOR_POSITIONS.enemyHqBeam,
                  positiveTone[0],
                  positiveTone[1],
                  340,
                  'golden_surge',
                );
              }
            }
            for (const sc of statChanges) {
              if ((sc.amount ?? 0) > 0) {
                ctx.emitConduit(
                  srcPos,
                  STATUE_LAYOUT[sc.stat!].anchorPos,
                  positiveTone[0],
                  positiveTone[1],
                  300,
                  'card_link',
                );
              }
            }
          },
          onImpact: (ctx) => {
            ctx.triggerHitstop(68);
            ctx.triggerShake(0.16, 200, 1.55);
            audioDirector.playProjectComplete();
            ctx.updateChoreography((p) => ({
              ...p,
              bossDamageNonce: bossChanges.some((b) => b.type === 'BOSS_DAMAGED')
                ? p.bossDamageNonce + 1
                : p.bossDamageNonce,
              dustBurst: {
                nonce: allocTriggerNonce(),
                pos: srcPos,
                mode: isIntl ? 'prussian_ink' : 'paper_dust',
                inkWave: true,
              },
            }));
            ctx.emitFloatingNumber(
              [srcPos[0], srcPos[1] + 0.96, srcPos[2]],
              payoffBanner,
              isIntl ? 'intl' : 'stat_gain',
            );
            for (const dmgEv of groupDamagedEnemies) {
              const ePos = resolvePos(dmgEv.target);
              const isIncap = Boolean(dmgEv.targetId && groupIncaps.has(dmgEv.targetId));
              const isKilled = Boolean(dmgEv.targetId && groupKilledIds.has(dmgEv.targetId));
              ctx.emitFloatingNumber(
                [ePos[0], ePos[1] + 0.85, ePos[2]],
                isKilled
                  ? lang === 'en'
                    ? 'Purged'
                    : '肃清'
                  : isIncap
                    ? lang === 'en'
                      ? 'Incapacitated'
                      : '失能'
                    : formatMinionDmg(dmgEv.amount ?? 0, lang),
                'damage',
              );
            }
            const totalPDown = bossChanges
              .filter((b) => b.type === 'BOSS_DAMAGED')
              .reduce((acc, b) => acc + (b.amount ?? 0), 0);
            if (totalPDown > 0) {
              ctx.emitFloatingNumber(
                [ANCHOR_POSITIONS.enemyHq[0], 1.18, ANCHOR_POSITIONS.enemyHq[2]],
                formatCrisisDelta(-totalPDown, lang),
                isIntl ? 'intl' : 'boss_down',
              );
            }
            if (statChanges.length > 0) {
              fireMultiStatuePulses(
                ctx,
                statChanges.map((sc) => ({
                  stat: sc.stat!,
                  delta: sc.amount ?? 0,
                  afterValue: simStats[sc.stat!],
                })),
              );
              for (const sc of statChanges) {
                ctx.emitFloatingNumber(
                  STATUE_LAYOUT[sc.stat!].floatPos,
                  formatStatDelta(sc.stat!, sc.amount ?? 0, lang),
                  (sc.amount ?? 0) < 0 ? 'stat_loss' : isIntl ? 'intl' : 'stat_gain',
                );
              }
            }
          },
          applyToPresented: (prev, truth) => {
            let next = syncOngoingFromTruth(prev, truth, projCompleted.targetId);
            for (const dmgEv of groupDamagedEnemies) {
              next =
                dmgEv.targetId && groupIncaps.has(dmgEv.targetId)
                  ? incapacitateMinion(next, dmgEv.targetId)
                  : patchMinionHp(next, 'enemy', dmgEv.targetId, -(dmgEv.amount ?? 0));
            }
            for (const incapId of groupIncaps) {
              if (incapId) next = incapacitateMinion(next, incapId);
            }
            for (const bc of bossChanges) {
              next = applyBossPowerForBeat(
                next,
                bc.type === 'BOSS_DAMAGED' ? -(bc.amount ?? 0) : bc.amount ?? 0,
              );
            }
            return next;
          },
        });

        emitEnemyDeathCloseUpBeats(groupKilledEnemies);
        groupPurgedCurses.forEach((cEv, idx) => {
          if (cEv.cardId) showCurse(cEv.cardId, 'cleanse', [], idx);
        });
        for (const ov of groupOverkills) {
          emitOverkillSplashBeat(resolvePos(ov.source), ov.amount ?? 0, true);
        }
        if (groupBossShatter || groupOutcome) {
          deferOrEmitTerminal(groupBossShatter, srcPos, groupOutcome);
        }
        continue;
      }

      // C) Regular Ongoing / Project-Advance / Healing Institution turn-end pulse
      beats.push({
        id: nextId('ongoing_tick'),
        kind: 'ONGOING_PULSE',
        durationMs: 460,
        impactRatio: 0.44,
        cameraHint: 'action_demo',
        onStart: (ctx) => {
          const pulseId = projAdvanced?.targetId ?? trigEv.targetId ?? trigEv.source?.instanceId;
          const isMinionTick =
            trigEv.type === 'MINION_TRIGGERED' || trigEv.source?.kind === 'player_minion';
          if (pulseId) {
            if (!isMinionTick && (trigEv.type === 'ONGOING_TRIGGERED' || projAdvanced)) {
              ctx.updateChoreography((p) => ({
                ...p,
                ongoingPulse: {
                  nonce: allocTriggerNonce(),
                  instanceId: pulseId,
                  isIntl,
                },
              }));
            }
            fireCardActivation(ctx, {
              zone: isMinionTick ? 'player_minion' : 'player_ongoing',
              targetId: pulseId,
              pos: [srcPos[0], 0.045, srcPos[2]],
              tone: isIntl ? 'prussian' : isMinionTick ? 'emerald' : 'gold',
              intensity: projAdvanced ? 1.18 : 1.06,
              durationMs: reducedMotion ? 280 : 620,
            });
          }
          for (const sc of statChanges) {
            const s = sc.stat!;
            const isLoss = (sc.amount ?? 0) < 0;
            const tone = isLoss ? CONDUIT_CRIMSON : positiveTone;
            ctx.emitConduit(srcPos, STATUE_LAYOUT[s].anchorPos, tone[0], tone[1], 240, 'card_link');
          }
          for (const bc of bossChanges) {
            const tone = bc.type === 'BOSS_DAMAGED' ? positiveTone : CONDUIT_CRIMSON;
            ctx.emitConduit(
              srcPos,
              ANCHOR_POSITIONS.enemyHqBeam,
              tone[0],
              tone[1],
              240,
              bc.type === 'BOSS_DAMAGED' ? 'golden_surge' : 'attack_beam',
            );
          }
        },
        onImpact: (ctx) => {
          audioDirector.playComboChime('tick');
          if (projAdvanced) {
            audioDirector.playGoldClink(true);
            const prog = projAdvanced.projectProgress ?? 1;
            const tgt = projAdvanced.projectTarget ?? 2;
            ctx.emitFloatingNumber(
              [srcPos[0], srcPos[1] + 0.88, srcPos[2]],
              lang === 'en' ? `Progress ${prog}/${tgt}` : `进度 ${prog}/${tgt}`,
              isIntl ? 'intl' : 'stat_gain',
            );
          }
          if (statChanges.length > 0) {
            fireMultiStatuePulses(
              ctx,
              statChanges.map((sc) => ({
                stat: sc.stat!,
                delta: sc.amount ?? 0,
                afterValue: simStats[sc.stat!],
              })),
            );
            for (const sc of statChanges) {
              audioDirector.playStatueTouch(sc.stat!, (sc.amount ?? 0) < 0);
              ctx.emitFloatingNumber(
                STATUE_LAYOUT[sc.stat!].floatPos,
                formatStatDelta(sc.stat!, sc.amount ?? 0, lang),
                (sc.amount ?? 0) < 0 ? 'stat_loss' : isIntl ? 'intl' : 'stat_gain',
              );
            }
          }
          for (const bc of bossChanges) {
            const amt = bc.amount ?? 0;
            const isDown = bc.type === 'BOSS_DAMAGED';
            ctx.emitFloatingNumber(
              [ANCHOR_POSITIONS.enemyHq[0], 1.15, ANCHOR_POSITIONS.enemyHq[2]],
              formatCrisisDelta(isDown ? -amt : amt, lang),
              isDown ? (isIntl ? 'intl' : 'boss_down') : 'boss_up',
            );
          }
          for (const sh of selfHeals) {
            const amt = sh.amount ?? 0;
            ctx.updateChoreography((p) => ({
              ...p,
              shieldFortify: {
                nonce: allocTriggerNonce(),
                pos: srcPos,
                amount: amt,
              },
            }));
            ctx.emitFloatingNumber(
              [srcPos[0], srcPos[1] + 0.85, srcPos[2]],
              formatShieldDelta(amt, false, lang),
              'shield',
            );
          }
        },
        applyToPresented: (prev, truth) => {
          let next = projAdvanced ? syncOngoingFromTruth(prev, truth, projAdvanced.targetId) : prev;
          for (const bc of bossChanges) {
            next = applyBossPowerForBeat(
              next,
              bc.type === 'BOSS_DAMAGED' ? -(bc.amount ?? 0) : bc.amount ?? 0,
            );
          }
          for (const sh of selfHeals) {
            next = patchMinionHp(next, 'player', sh.targetId, sh.amount ?? 0);
          }
          return next;
        },
      });
      if (groupBossShatter || groupOutcome) {
        deferOrEmitTerminal(groupBossShatter, srcPos, groupOutcome);
      }
      continue;
    }

    // =========================================================================
    // SEQUENCE G2: NON-ATTACKING ENEMY SUPPORT / HEAL / SPAWN / ESCALATION / CURSE INFILTRATION
    // =========================================================================
    if (hasEnemySupport) {
      hadEnemyActionThisRun = true;
      if (settlesStatsThisRun && !isTurnSequence) flushPlayerSettlements();
      const heals = group.filter((e) => e.type === 'ENEMY_HEALED');
      const spawns = group.filter((e) => e.type === 'MINION_SUMMONED' && e.target?.kind === 'enemy_minion');
      const escs = group.filter((e) => e.type === 'ENEMY_ESCALATED');
      const supCurses = group.filter((e) => e.type === 'CURSE_INJECTED');
      const bUps = group.filter((e) => e.type === 'BOSS_POWER_UP');
      const srcPos = resolvePos(group[0]?.source);

      for (const cEv of supCurses) {
        const dest = (cEv.detail as 'hand' | 'draw_top' | 'discard') ?? 'hand';
        const targetPos =
          dest === 'hand' ? ANCHOR_POSITIONS.defaultHandOrigin : ANCHOR_POSITIONS.deckDiscardCorner;
        beats.push({
          id: nextId('enemy_support_curse_inject'),
          kind: 'CURSE_DROP',
          durationMs: reducedMotion ? 220 : 340,
          impactRatio: 0.56,
          tightBufferMs: 28,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            const timing = ctx.getBeatTiming();
            audioDirector.playCardTheme(cEv.cardId ?? 'curse_black_fx');
            ctx.updateChoreography((p) => ({
              ...p,
              bossCurseNonce: p.bossCurseNonce + 1,
              bossCurseFling: {
                nonce: allocTriggerNonce(),
                cardId: cEv.cardId ?? 'curse_black_fx',
                targetPos,
                dest,
                durationMs: timing.durationMs,
              },
            }));
          },
          onImpact: (ctx) => {
            audioDirector.playCardDeploy('curse');
            ctx.triggerShake(0.055, 80);
          },
          applyToPresented: (prev, truth) => {
            const next = shallowCloneState(prev);
            next.hand = [...truth.hand];
            return next;
          },
        });
      }

      for (const hEv of heals) {
        const hPos = resolvePos(hEv.target);
        const amt = hEv.amount ?? 0;
        if (amt <= 0) continue;
        beats.push({
          id: nextId('enemy_support_heal'),
          kind: 'CARD_TO_CARD_LINK',
          durationMs: 260,
          impactRatio: 0.45,
          tightBufferMs: 24,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            ctx.emitConduit(srcPos, hPos, CONDUIT_CRIMSON[0], CONDUIT_GOLD[0], 200, 'card_link');
          },
          onImpact: (ctx) => {
            audioDirector.playFlipClick();
            ctx.emitFloatingNumber(
              [hPos[0], hPos[1] + 0.85, hPos[2]],
              lang === 'en' ? `HP +${amt}` : `稳固 +${amt}`,
              'boss_up',
            );
          },
          applyToPresented: (prev) => patchMinionHp(prev, 'enemy', hEv.targetId, amt),
        });
      }
      for (const spEv of spawns) {
        const spPos = resolvePos(spEv.target);
        beats.push({
          id: nextId('enemy_support_spawn'),
          kind: 'ENEMY_CARD_DROP_IN',
          durationMs: reducedMotion ? 180 : 280,
          impactRatio: 0.52,
          tightBufferMs: 24,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            ctx.emitConduit(srcPos, spPos, CONDUIT_CRIMSON[0], '#2A1816', 210, 'attack_beam');
          },
          onImpact: (ctx) => {
            audioDirector.playCardDeploy('enemy');
            ctx.triggerShake(0.065, 90);
            ctx.updateChoreography((p) => ({
              ...p,
              dustBurst: { nonce: allocTriggerNonce(), pos: spPos, mode: 'dark_ink', dark: true },
            }));
          },
          applyToPresented: (prev, truth) =>
            upsertMinionFromTruth(prev, truth, 'enemy', spEv.targetId, spEv.cardId),
        });
      }
      for (const escEv of escs) {
        const escPos = resolvePos(escEv.target ?? escEv.source);
        const amt = escEv.amount ?? 4;
        beats.push({
          id: nextId('enemy_support_escalate'),
          kind: 'CARD_TO_CARD_LINK',
          durationMs: 240,
          impactRatio: 0.45,
          tightBufferMs: 22,
          cameraHint: 'action_demo',
          onImpact: (ctx) => {
            audioDirector.playFlipClick();
            ctx.emitFloatingNumber(
              [escPos[0], escPos[1] + 0.88, escPos[2]],
              lang === 'en' ? `Grows +${amt}` : `递增 +${amt}`,
              'boss_up',
            );
          },
          applyToPresented: (prev, truth) =>
            upsertMinionFromTruth(prev, truth, 'enemy', escEv.targetId, escEv.cardId),
        });
      }
      for (const buEv of bUps) {
        const amt = buEv.amount ?? 0;
        if (amt <= 0) continue;
        beats.push({
          id: nextId('enemy_support_boss_up'),
          kind: 'CARD_TO_CARD_LINK',
          durationMs: 260,
          impactRatio: 0.45,
          tightBufferMs: 22,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            ctx.emitConduit(srcPos, ANCHOR_POSITIONS.enemyHqBeam, CONDUIT_CRIMSON[0], CONDUIT_CRIMSON[1], 200, 'attack_beam');
          },
          onImpact: (ctx) => {
            audioDirector.playFlipClick();
            ctx.emitFloatingNumber(
              [ANCHOR_POSITIONS.enemyHq[0], 1.15, ANCHOR_POSITIONS.enemyHq[2]],
              formatCrisisDelta(amt, lang),
              'boss_up',
            );
          },
          applyToPresented: (prev) => applyBossPowerForBeat(prev, amt),
        });
      }
      continue;
    }

    // =========================================================================
    // STANDALONE BOSS SHATTER (P <= 0)
    // =========================================================================
    if (standaloneBossShatter) {
      deferOrEmitTerminal(true);
      continue;
    }

    // =========================================================================
    // SEQUENCE A: TURN START -> STEP 5 STATUES -> STEP 6 ENEMY HQ CLOSEUP -> NEXT WAVE DROP-IN
    // =========================================================================
    if (hasEnemyDrop || group.some((e) => e.type === 'TURN_STARTED')) {
      // Flush Step 5 (我方3雕像) and Step 6 (敌方大本营特写: 先翻页钟后辉光管) strictly when transitioning into next turn!
      const isNextTurnTransition =
        group.some((e) => e.type === 'TURN_STARTED') || hadEnemyActionThisRun;
      if (isNextTurnTransition) flushTurnEndFinale();
      const bossSurge = group.find((e) => e.type === 'BOSS_POWER_UP');
      const dropEvs = group.filter((e) => e.type === 'ENEMY_CARD_DROP_IN');
      const shouldSweepLedger =
        isNextTurnTransition && !ledgerSwept && (preState.stagedPolicyCards?.length ?? 0) > 0;
      if (shouldSweepLedger) ledgerSwept = true;

      // Only play legacy boss_loom_surge when Enemy HQ close-up did NOT already showcase the score & wave transition
      if (!deferEnemyHqVisuals && bossSurge && (bossSurge.amount ?? 0) > 0) {
        const amt = bossSurge.amount ?? 0;
        beats.push({
          id: nextId('boss_loom_surge'),
          kind: 'BOSS_LOOM',
          durationMs: reducedMotion ? 340 : 540,
          impactRatio: 0.45,
          cameraHint: reducedMotion ? 'action_demo' : 'boss_loom',
          onStart: (ctx) => {
            ctx.updateChoreography((p) => ({
              ...p,
              bossLoomNonce: p.bossLoomNonce + 1,
            }));
          },
          onImpact: (ctx) => {
            audioDirector.playFlipClick();
            ctx.emitFloatingNumber(
              [ANCHOR_POSITIONS.enemyHq[0], 1.2, ANCHOR_POSITIONS.enemyHq[2]],
              formatCrisisDelta(amt, lang),
              'boss_up',
            );
          },
          applyToPresented: (prev, truth) => {
            const next = patchBossPower(prev, amt);
            next.subturn = truth.subturn;
            next.turnYearLabel = truth.turnYearLabel;
            next.turnHeadline = truth.turnHeadline;
            return next;
          },
        });
      }

      if (dropEvs.length > 0) {
        const isMultiWave = dropEvs.length >= 2;
        const staggerMs = isMultiWave ? (reducedMotion ? 100 : ENEMY_WAVE_STAGGER_MS) : 0;
        const perCardDurationMs = isMultiWave
          ? reducedMotion
            ? 260
            : 540
          : reducedMotion
            ? 320
            : 620;
        const waveImpactRatio = 0.56;
        const perCardImpactMs = Math.round(perCardDurationMs * waveImpactRatio);
        const waveTailMs = reducedMotion ? 60 : isMultiWave ? 120 : 80;
        const waveTotalMs = (dropEvs.length - 1) * staggerMs + perCardDurationMs + waveTailMs;
        const firstSlot = dropEvs[0]?.target?.slotIndex ?? 2;
        const startWithLeft = firstSlot <= 2;

        const waveEntries = dropEvs.map((dropEv, waveIdx) => {
          const slotIndex = dropEv.target?.slotIndex ?? 2;
          const cardId = dropEv.cardId ?? 'em_fiscal_deficit';
          const targetPos = resolvePos(dropEv.target);
          const delayMs = waveIdx * staggerMs;
          const impactOffsetMs = delayMs + perCardImpactMs;
          const useLeftHand = isMultiWave
            ? waveIdx % 2 === 0
              ? startWithLeft
              : !startWithLeft
            : slotIndex <= 2;
          return {
            dropEv,
            waveIdx,
            isLastDrop: waveIdx === dropEvs.length - 1,
            cardId,
            slotIndex,
            targetPos,
            delayMs,
            impactOffsetMs,
            useLeftHand,
          };
        });

        const applyTurnStartMetadata = (base: GameState, truth: GameState): GameState => {
          base.subturn = truth.subturn;
          base.turnYearLabel = truth.turnYearLabel;
          base.turnHeadline = truth.turnHeadline;
          base.enemyNextAction = truth.enemyNextAction;
          base.nextEnemyWavePreview = truth.nextEnemyWavePreview;
          base.hand = [...truth.hand];
          base.stagedPolicyCards = [];
          base.turnPlayedActions = [];
          base.turnUndoablePlayIds = [];
          base.minionPlaysLeft = truth.minionPlaysLeft;
          base.policyPlaysLeft = truth.policyPlaysLeft;
          return base;
        };

        // Cohesive single-beat staggered wave landing: ALL dropped cards sweep onto the desk in order
        // with crisp short stagger (~160ms @ 1x) and alternating two-handed Boss dealer choreography.
        beats.push({
          id: nextId('enemy_drop_wave'),
          kind: 'ENEMY_CARD_DROP_IN',
          durationMs: waveTotalMs,
          impactRatio: Math.min(0.92, Math.max(0.1, waveEntries[0].impactOffsetMs / waveTotalMs)),
          hitstopMs: 42,
          tightBufferMs: isMultiWave ? 60 : undefined,
          cameraHint: 'action_demo',
          onStart: (ctx) => {
            const timing = ctx.getBeatTiming();
            const timeScale = waveTotalMs > 0 ? timing.durationMs / waveTotalMs : 1 / timing.speed;
            audioDirector.playCardTheme(waveEntries[0].cardId);
            if (shouldSweepLedger) {
              audioDirector.playPaperSlide(false);
            }
            ctx.updateChoreography((p) => ({
              ...p,
              dustBurst: shouldSweepLedger
                ? {
                    nonce: allocTriggerNonce(),
                    pos: [PARCHMENT_LEDGER_BOUNDS.centerX, 0.1, PARCHMENT_LEDGER_BOUNDS.centerZ],
                    mode: 'paper_dust',
                  }
                : p.dustBurst,
              bossHandSlam: null,
              bossHandSlamWave: {
                nonce: allocTriggerNonce(),
                items: waveEntries.map((entry) => ({
                  cardId: entry.cardId,
                  instanceId: entry.dropEv.targetId,
                  targetPos: entry.targetPos,
                  slotIndex: entry.slotIndex,
                  delayMs: Math.round(entry.delayMs * timeScale),
                  durationMs: Math.max(120, Math.round(perCardDurationMs * timeScale)),
                  impactRatio: waveImpactRatio,
                  useLeftHand: entry.useLeftHand,
                })),
              },
            }));
          },
          staggeredImpacts: waveEntries.map((entry) => ({
            offsetMs: entry.impactOffsetMs,
            onImpact: (ctx) => {
              ctx.triggerHitstop(entry.isLastDrop ? 42 : 18);
              ctx.triggerShake(
                entry.isLastDrop ? 0.105 : 0.064 + Math.min(0.024, entry.waveIdx * 0.012),
                entry.isLastDrop ? 135 : 82,
                entry.isLastDrop ? 0.78 : 0.42,
              );
              if (isMultiWave) {
                audioDirector.playWaveCardSlam(entry.waveIdx);
              } else {
                audioDirector.playCardDeploy('enemy');
              }
              ctx.updateChoreography((p) => ({
                ...p,
                dustBurst: {
                  nonce: allocTriggerNonce(),
                  pos: entry.targetPos,
                  mode: 'dark_ink',
                  dark: true,
                  inkWave: entry.isLastDrop,
                },
              }));
            },
            applyToPresented: (prev, truth) => {
              let next = upsertMinionFromTruth(
                prev,
                truth,
                'enemy',
                entry.dropEv.targetId,
                entry.dropEv.cardId,
              );
              if (entry.waveIdx === 0 && shouldSweepLedger) {
                next.stagedPolicyCards = [];
              }
              if (entry.isLastDrop) {
                for (const w of waveEntries) {
                  next = upsertMinionFromTruth(
                    next,
                    truth,
                    'enemy',
                    w.dropEv.targetId,
                    w.dropEv.cardId,
                  );
                }
                next = applyTurnStartMetadata(next, truth);
              }
              return next;
            },
          })),
          applyToPresented: (prev, truth) => {
            let next = shallowCloneState(prev);
            for (const w of waveEntries) {
              next = upsertMinionFromTruth(next, truth, 'enemy', w.dropEv.targetId, w.dropEv.cardId);
            }
            return applyTurnStartMetadata(next, truth);
          },
        });

        // Rotating 2s detailed spotlight close-up for EVERY dropped enemy card in order (1/N -> 2/N -> ... -> N/N)
        const totalDrops = waveEntries.length;
        waveEntries.forEach((entry) => {
          emitEnemySpotlightBeat({
            idPrefix: 'enemy_card_spotlight',
            cardId: entry.cardId,
            targetId: entry.dropEv.targetId,
            fallbackSlotIndex: entry.slotIndex,
            bossPowerSurge: entry.waveIdx === 0 ? bossSurge?.amount : undefined,
            yearLabel: truthState.turnYearLabel,
            source: 'turn_start',
            index: entry.waveIdx + 1,
            total: totalDrops,
            tightBufferMs: entry.waveIdx === 0 ? (reducedMotion ? 80 : 160) : 0,
          });
        });
      } else if (shouldSweepLedger) {
        // Turn started with zero new drops but staged policies need crisp archival sweep
        beats.push({
          id: nextId('ledger_sweep'),
          kind: 'CARD_TO_CARD_LINK',
          durationMs: 200,
          impactRatio: 0.45,
          tightBufferMs: 20,
          cameraHint: 'action_demo',
          onStart: () => {
            audioDirector.playPaperSlide(false);
          },
          onImpact: (ctx) => {
            ctx.updateChoreography((p) => ({
              ...p,
              dustBurst: {
                nonce: allocTriggerNonce(),
                pos: [PARCHMENT_LEDGER_BOUNDS.centerX, 0.1, PARCHMENT_LEDGER_BOUNDS.centerZ],
                mode: 'paper_dust',
              },
            }));
          },
          applyToPresented: (prev, truth) => {
            const next = shallowCloneState(prev);
            next.stagedPolicyCards = [];
            next.hand = [...truth.hand];
            next.subturn = truth.subturn;
            next.minionPlaysLeft = truth.minionPlaysLeft;
            next.policyPlaysLeft = truth.policyPlaysLeft;
            return next;
          },
        });
      }
      continue;
    }

    // =========================================================================
    // OUTCOME REVEAL
    // =========================================================================
    if (hasOutcome) {
      const outEv = group.find((e) => e.type === 'OUTCOME_REACHED')!;
      emitOutcomeRevealBeat(outEv, group.some((e) => e.type === 'BOSS_SHATTERED'));
      continue;
    }

    // =========================================================================
    // FALLBACK: CURSE RETAIN PENALTY / LOOSE BOSS POWER UP / LOOSE STAT CHANGE
    // =========================================================================
    const looseCursePen = group.find((e) => e.type === 'CURSE_RETAIN_PENALTY');
    const looseStats = group.filter((e) => e.type === 'STAT_CHANGE' && e.stat && e.amount);
    const looseBossUp = group.find((e) => e.type === 'BOSS_POWER_UP');
    const looseCurses = group.filter((e) => e.type === 'CURSE_INJECTED');

    if (looseCursePen?.cardId) {
      hadEnemyActionThisRun = true;
      showCurse(looseCursePen.cardId,'retain',group);
    }
    for (const cEv of looseCurses) {
      hadEnemyActionThisRun = true;
      const dest = (cEv.detail as 'hand' | 'draw_top' | 'discard') ?? 'hand';
      const targetPos =
        dest === 'hand' ? ANCHOR_POSITIONS.defaultHandOrigin : ANCHOR_POSITIONS.deckDiscardCorner;
      beats.push({
        id: nextId('misc_curse_inject'),
        kind: 'CURSE_DROP',
        durationMs: reducedMotion ? 220 : 340,
        impactRatio: 0.56,
        tightBufferMs: 28,
        cameraHint: 'action_demo',
        onStart: (ctx) => {
          const timing = ctx.getBeatTiming();
          audioDirector.playCardTheme(cEv.cardId ?? 'curse_black_fx');
          ctx.updateChoreography((p) => ({
            ...p,
            bossCurseNonce: p.bossCurseNonce + 1,
            bossCurseFling: {
              nonce: allocTriggerNonce(),
              cardId: cEv.cardId ?? 'curse_black_fx',
              targetPos,
              dest,
              durationMs: timing.durationMs,
            },
          }));
        },
        onImpact: (ctx) => {
          audioDirector.playCardDeploy('curse');
          ctx.triggerShake(0.055, 80);
        },
        applyToPresented: (prev, truth) => {
          const next = shallowCloneState(prev);
          next.hand = [...truth.hand];
          return next;
        },
      });
    }
    if (looseStats.length > 0) {
      for (const sc of looseStats) {
        const s = sc.stat!;
        const amt = sc.amount ?? 0;
        const src = resolvePos(sc.source);
        if (amt < 0) {
          accEnemyCons[s] += amt;
          enemyHitSources.set(s, src);
        } else if (amt > 0) {
          accPlayerGains[s] += amt;
          playerGainsSources.set(s, src);
        }
      }
      emitStatueFeedbackBeat({
        idPrefix: 'misc_stat_touch',
        changes: looseStats.map((sc) => ({
          stat: sc.stat!,
          amount: sc.amount ?? 0,
          sourcePos: resolvePos(sc.source),
        })),
        positiveTone: CONDUIT_GOLD,
        isIntl: false,
        showFloating: false,
      });
    }
    if (looseBossUp && looseBossUp.amount) {
      if (looseBossUp.phase === 'enemy_minion_attack') {
        hadEnemyActionThisRun = true;
      }
      const amt = looseBossUp.amount;
      const surgeOrigin = looseBossUp.source ? resolvePos(looseBossUp.source) : null;
      beats.push({
        id: nextId('misc_boss_up'),
        kind: 'CARD_TO_CARD_LINK',
        durationMs: 320,
        impactRatio: 0.45,
        tightBufferMs: looseBossUp.phase === 'enemy_minion_attack' ? 24 : undefined,
        cameraHint: 'action_demo',
        onStart: (ctx) => {
          if (looseCursePen) ctx.triggerShake(0.08, 110);
          if (surgeOrigin && looseBossUp.source?.kind === 'enemy_minion') {
            ctx.emitConduit(
              surgeOrigin,
              ANCHOR_POSITIONS.enemyHqBeam,
              CONDUIT_CRIMSON[0],
              CONDUIT_CRIMSON[1],
              220,
              'attack_beam',
            );
          }
        },
        onImpact: (ctx) => {
          audioDirector.playFlipClick();
          if (!(truthState.mode === 'tutorial' && truthState.boss.targetStat === 'CT')) {
            ctx.emitFloatingNumber(
              [ANCHOR_POSITIONS.enemyHq[0], 1.15, ANCHOR_POSITIONS.enemyHq[2]],
              formatCrisisDelta(amt, lang),
              'boss_up',
            );
          }
        },
        applyToPresented: (prev) => applyBossPowerForBeat(prev, amt),
      });
    }
  }

  // Ensure Step 5 (我方3雕像) and Step 6 (敌方大本营特写) always flush cleanly at turn end
  flushTurnEndFinale();
  if (pendingBossShatter) {
    emitBossShatterBeat(pendingBossShatterOrigin);
  }
  if (pendingOutcomeEv) {
    emitOutcomeRevealBeat(pendingOutcomeEv, pendingBossShatter);
  }

  // Keep full unhurried statue wheel showcases, Enemy HQ Solari/Nixie ceremonies, enemy death close-ups (+500ms hold), staggered enemy waves, 2s rotating spotlights & visual impacts intact (soft cap <= 28s at 1x)
  const timedBeats = beats.filter(
    (b) =>
      b.kind !== 'ENEMY_CARD_SPOTLIGHT' &&
      b.kind !== 'ENEMY_CARD_DROP_IN' &&
      b.kind !== 'ENEMY_DEATH' &&
      b.kind !== 'STAGED_POLICY_VANISH' &&
      b.kind !== 'ENEMY_HQ_FLAP_SETTLE' &&
      b.kind !== 'ENEMY_HQ_NIXIE_ADVANCE',
  );
  const rawTotal = timedBeats.reduce((acc, b) => acc + b.durationMs, 0);
  if (rawTotal > 28000) {
    const scale = Math.max(0.84, 28000 / rawTotal);
    for (const b of timedBeats) {
      b.durationMs = Math.max(Math.min(b.durationMs, 150), Math.round(b.durationMs * scale));
    }
  }

  return {
    beats,
    initialPresented,
    isTurnSequence,
    hasTurnStarted,
  };
}
