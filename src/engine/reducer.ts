import { ARGENTINA_STAGES, getStageConfig } from './argentinaCampaign';
import {
  CARD_CATALOG,
  CORRALITO_GATE_TOKEN,
  getCardDef,
  isMinionPlayCard,
  isOngoingCard,
  isPolicyPlayCard,
} from './cards';
import {
  ARGENTINA_MAPPER,
  applyAPDelta,
  createInitialMacroState,
  round1,
  syncMacroWithStats,
} from './macroModels';
import type {
  APMacroModelState,
  APPreviewProjection,
  BilingualText,
  CameraCueKind,
  CardDef,
  CardId,
  CardInstance,
  CarryOverPreview,
  CatalogCardId,
  CurseCardId,
  EnemyMinionCardId,
  EnemyMinionIntent,
  EnemyNextActionPreview,
  EventBeatPhase,
  EventEntityRef,
  GameAction,
  GameEvent,
  GameEventType,
  GameMode,
  GameState,
  HistorySnapshot,
  MinionInstance,
  OngoingInstance,
  PlayTargetSelection,
  PlayValidation,
  StageNumber,
  StatKey,
  Stats,
  SubturnNumber,
  TransitionChoice,
  TrinityFlags,
  TutorialHint,
} from './types';

export const MAX_MINION_SLOTS = 5;
export const MAX_ONGOING_SLOTS = 3;
export const HAND_LIMIT = 5;
const STAT_KEYS: StatKey[] = ['CT', 'FS', 'RO'];

// Deterministic LCG RNG for Random / Free Mode deck shuffling
function nextRandom(seed: number): { value: number; nextSeed: number } {
  const nextSeed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return { value: nextSeed / 4294967296, nextSeed };
}

function shuffleDeterministic<T>(items: T[], seed: number): { items: T[]; nextSeed: number } {
  const arr = [...items];
  let currentSeed = seed;
  for (let i = arr.length - 1; i > 0; i--) {
    const r = nextRandom(currentSeed);
    currentSeed = r.nextSeed;
    const j = Math.floor(r.value * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return { items: arr, nextSeed: currentSeed };
}

function isScriptedHandMode(mode: GameMode): boolean {
  return mode === 'historical' || mode === 'tutorial';
}

function cloneState(state: GameState): GameState {
  return {
    ...state,
    stats: { ...state.stats },
    boss: { ...state.boss },
    trinity: { ...state.trinity },
    hand: state.hand.map((c) => ({ ...c })),
    drawPile: [...state.drawPile],
    discardPile: [...state.discardPile],
    exhaustPile: [...state.exhaustPile],
    playerMinions: state.playerMinions.map((m) => ({ ...m, tags: [...m.tags] })),
    enemyMinions: state.enemyMinions.map((m) => ({ ...m, tags: [...m.tags] })),
    playerOngoing: state.playerOngoing.map((o) => ({
      ...o,
      tags: [...o.tags],
      forbidTags: [...o.forbidTags],
      trinitySet: o.trinitySet ? { ...o.trinitySet } : undefined,
      grantsCurseImmunity: o.grantsCurseImmunity ? [...o.grantsCurseImmunity] : undefined,
    })),
    enemyOngoing: state.enemyOngoing.map((o) => ({
      ...o,
      tags: [...o.tags],
      forbidTags: [...o.forbidTags],
    })),
    macro: {
      ...state.macro,
      tAccount: { ...state.macro.tAccount },
    },
    historyTrace: state.historyTrace.map((h) => ({ ...h, stats: { ...h.stats } })),
    lastEvents: [],
    enemyNextAction: state.enemyNextAction,
    tutorialHint: state.tutorialHint,
  };
}

function nextUid(state: GameState, prefix: string): string {
  state.uidCounter += 1;
  return `${prefix}_${state.uidCounter}`;
}

function nextEventGroup(state: GameState): number {
  state.eventGroupSeq += 1;
  return state.eventGroupSeq;
}

function emitEvent(
  state: GameState,
  type: GameEventType,
  payload: Omit<GameEvent, 'seq' | 'type'> = {},
): void {
  state.eventSeq += 1;
  state.lastEvents.push({
    seq: state.eventSeq,
    type,
    ...payload,
  });
}

function firstOpenSlot(occupied: number[], maxSlots: number): number {
  for (let i = 0; i < maxSlots; i++) {
    if (!occupied.includes(i)) return i;
  }
  return -1;
}

export function isTrinityBreached(trinity: TrinityFlags): boolean {
  return trinity.fixedFX && trinity.freeCapital && trinity.independentMP;
}

export function hasEnemyTaunt(state: GameState): boolean {
  return state.enemyMinions.some((m) => m.tauntBoss && m.hp > 0);
}

export function getActiveForbidMap(state: GameState): Map<string, CatalogCardId> {
  const map = new Map<string, CatalogCardId>();
  for (const o of [...state.playerOngoing, ...state.enemyOngoing]) {
    for (const tag of o.forbidTags) {
      if (!map.has(tag)) map.set(tag, o.cardId);
    }
  }
  return map;
}

export function getBossDamageMultiplier(state: GameState): number {
  return state.playerMinions.reduce((acc, m) => acc * (m.dmgMultiplier ?? 1), 1);
}

export function getEffectiveBossDamage(state: GameState, bossPowerOverride?: number): number {
  const p = bossPowerOverride ?? state.boss.power;
  return Math.round(state.boss.baseFactor * p * getBossDamageMultiplier(state));
}

function isCurseCardId(cardId: CatalogCardId): cardId is CurseCardId {
  return CARD_CATALOG[cardId].category === 'curse';
}

function hasCurseImmunity(state: GameState, curseId: CurseCardId): boolean {
  return state.playerOngoing.some((o) => o.grantsCurseImmunity?.includes(curseId));
}

function buildTutorialHint(state: GameState): TutorialHint | null {
  if (state.mode !== 'tutorial') return null;
  const cfg = getStageConfig(state.stage);
  const script = cfg.subturns[state.subturn - 1];
  if (!script.tutorialHint) return null;
  return {
    stage: state.stage,
    subturn: state.subturn,
    ...script.tutorialHint,
  };
}

/**
 * Computes the Enemy's Next Action & End-of-Turn Attack Preview
 * for rendering on the Shadow Enemy's right side and Crisis Control HUD.
 */
export function computeEnemyNextAction(state: GameState): EnemyNextActionPreview {
  const cfg = getStageConfig(state.stage);

  // Simulate current shields left-to-right (accounting for player self-heal shields like Sweden Securum)
  const simShields = state.playerMinions
    .filter((m) => Boolean(m.guardStat) && m.hp > 0)
    .sort((a, b) => a.slotIndex - b.slotIndex)
    .map((m) => {
      const extraHeal =
        m.cardId !== 'ar2_corralito_gate'
          ? (getCardDef(m.cardId).minionSpec?.turnEnd?.selfHealOverShield ?? 0)
          : 0;
      return {
        guardStat: m.guardStat!,
        hp: m.hp + extraHeal,
      };
    });

  const simulateAbsorb = (stat: StatKey, raw: number): { absorbed: number; net: number } => {
    let remaining = raw;
    let absorbedTotal = 0;
    for (const s of simShields) {
      if (remaining <= 0) break;
      if (s.guardStat !== stat || s.hp <= 0) continue;
      const take = Math.min(s.hp, remaining);
      s.hp -= take;
      remaining -= take;
      absorbedTotal += take;
    }
    return { absorbed: absorbedTotal, net: remaining };
  };

  // Account for player ongoing & auto-minion Boss P changes before enemy attack step
  let projectedBossP = state.boss.power;
  for (const o of state.playerOngoing) {
    if (o.cardId === 'ar1_bcra_nationalize') projectedBossP += 4;
  }
  for (const pm of state.playerMinions) {
    if (pm.cardId === 'ar2_corralito_gate') continue;
    const te = getCardDef(pm.cardId).minionSpec?.turnEnd;
    if (te?.bossPowerDelta) {
      projectedBossP = Math.max(0, projectedBossP + te.bossPowerDelta);
    }
  }

  const netDamage: Stats = { CT: 0, FS: 0, RO: 0 };
  const activeMinionIntents: EnemyMinionIntent[] = [];

  const enemySorted = [...state.enemyMinions].sort((a, b) => a.slotIndex - b.slotIndex);
  for (const em of enemySorted) {
    if (em.cardId === 'ar2_corralito_gate') continue;
    const def = getCardDef(em.cardId);
    const te = def.minionSpec?.turnEnd;
    const damageHits = te?.damagePlayerStat ? te.damagePlayerStat.map((h) => ({ ...h })) : [];
    const bossPowerGain = te?.bossPowerDelta && te.bossPowerDelta > 0 ? te.bossPowerDelta : 0;

    for (const hit of damageHits) {
      const res = simulateAbsorb(hit.stat, hit.amount);
      netDamage[hit.stat] += res.net;
    }
    projectedBossP += bossPowerGain;

    activeMinionIntents.push({
      instanceId: em.instanceId,
      cardId: em.cardId as EnemyMinionCardId,
      slotIndex: em.slotIndex,
      name: em.name,
      hp: em.hp,
      damageHits,
      bossPowerGain,
    });
  }

  const bossRawDmg = getEffectiveBossDamage(state, projectedBossP);
  const bossHitResult = simulateAbsorb(state.boss.targetStat, bossRawDmg);
  netDamage[state.boss.targetStat] += bossHitResult.net;

  // Next subturn drop card (null on final subturn 3)
  let upcomingDropCard: EnemyNextActionPreview['upcomingDropCard'] = null;
  const nextScript =
    state.subturn === 1
      ? cfg.subturns[1]
      : state.subturn === 2
        ? cfg.subturns[2]
        : undefined;
  if (nextScript) {
    const nextDef = getCardDef(nextScript.spawnEnemyId);
    upcomingDropCard = {
      cardId: nextScript.spawnEnemyId,
      name: nextDef.name,
      subtitle: nextDef.subtitle,
      typeLabel: nextDef.typeLabel,
      effectLinesZh: nextDef.effectLinesZh,
      effectLinesEn: nextDef.effectLinesEn,
      effectSummary: nextDef.effectSummary,
      hp: nextDef.minionSpec?.hp ?? 0,
      tauntBoss: Boolean(nextDef.minionSpec?.tauntBoss),
      nextSubturn: nextScript.subturn,
      yearLabel: nextScript.yearLabel,
      bossPowerSurge: nextScript.bossPowerIncrease,
    };
  }

  const thresholdStatus =
    state.boss.power <= state.boss.targetP
      ? 'contained'
      : state.boss.power <= state.boss.maxControlP
        ? 'strained'
        : 'uncontrolled';

  return {
    bossAttack: {
      targetStat: state.boss.targetStat,
      rawDamage: bossRawDmg,
      shieldAbsorbed: bossHitResult.absorbed,
      netStatueDamage: bossHitResult.net,
      bossPowerNow: state.boss.power,
      bossPowerAfterMinions: projectedBossP,
    },
    activeMinionIntents,
    projectedTurnEndNetDamage: netDamage,
    upcomingDropCard,
    crisisThreshold: {
      currentP: state.boss.power,
      targetP: state.boss.targetP,
      maxControlP: state.boss.maxControlP,
      status: thresholdStatus,
    },
  };
}

function refreshDerivedPreviews(state: GameState): void {
  state.enemyNextAction = computeEnemyNextAction(state);
  state.tutorialHint = buildTutorialHint(state);
}

function findAutoReplacedOngoing(
  state: GameState,
  card: CardDef,
): OngoingInstance | undefined {
  if (card.id === 'intl_germany_rentenmark') {
    return state.playerOngoing.find((o) => o.cardId === 'ar1_bcra_nationalize');
  }
  if (!card.replacesTags || card.replacesTags.length === 0) return undefined;
  return state.playerOngoing.find(
    (o) =>
      o.tags.some((t) => card.replacesTags!.includes(t)) ||
      (card.replacesTags!.includes('fixed_fx') && o.trinitySet?.fixedFX === true),
  );
}

function removePlayerOngoingById(
  state: GameState,
  instanceId: string,
  meta?: { groupId?: number; phase?: EventBeatPhase; source?: EventEntityRef },
): OngoingInstance | undefined {
  const idx = state.playerOngoing.findIndex((o) => o.instanceId === instanceId);
  if (idx === -1) return undefined;
  const [removed] = state.playerOngoing.splice(idx, 1);

  // Clear Trinity flags exclusively provided by the removed regime
  if (removed.trinitySet?.fixedFX === true) {
    const stillHasFixed = state.playerOngoing.some((o) => o.trinitySet?.fixedFX === true);
    if (!stillHasFixed) state.trinity.fixedFX = false;
  }
  if (removed.trinitySet?.independentMP === true) {
    const stillHasIndep = state.playerOngoing.some((o) => o.trinitySet?.independentMP === true);
    if (!stillHasIndep) state.trinity.independentMP = false;
  }
  if (removed.trinitySet?.freeCapital === false) {
    const stillBlocksCap = state.playerOngoing.some((o) => o.trinitySet?.freeCapital === false);
    if (!stillBlocksCap && !state.tempFreeCapitalRestoredNextTurn) {
      state.trinity.freeCapital = true;
    }
  }

  if (!isTrinityBreached(state.trinity)) {
    state.trinityBreachStreak = 0;
  }

  emitEvent(state, 'REGIME_REMOVED', {
    groupId: meta?.groupId,
    phase: meta?.phase,
    source: meta?.source,
    target: {
      kind: 'player_ongoing',
      instanceId: removed.instanceId,
      slotIndex: removed.slotIndex,
      cardId: removed.cardId,
    },
    cardId: removed.cardId,
    targetId: removed.instanceId,
  });

  return removed;
}

function removePlayerOngoingByCardId(
  state: GameState,
  cardId: CatalogCardId,
  meta?: { groupId?: number; phase?: EventBeatPhase; source?: EventEntityRef },
): boolean {
  const target = state.playerOngoing.find((o) => o.cardId === cardId);
  if (!target) return false;
  removePlayerOngoingById(state, target.instanceId, meta);
  return true;
}

/**
 * Injects a curse into hand if hand.length < 5, else unshifts onto top of drawPile!
 * Exported so edge-case tests can verify full-hand overflow behavior cleanly.
 */
export function injectCurseToHandOrDeck(
  state: GameState,
  curseId: CurseCardId,
  meta?: { groupId?: number; phase?: EventBeatPhase; source?: EventEntityRef },
): 'hand' | 'draw_top' | 'immune' {
  if (hasCurseImmunity(state, curseId)) {
    return 'immune';
  }
  if (state.hand.length < HAND_LIMIT) {
    state.hand.push({
      uid: nextUid(state, 'card'),
      cardId: curseId,
    });
    emitEvent(state, 'CURSE_INJECTED', {
      groupId: meta?.groupId,
      phase: meta?.phase,
      source: meta?.source ?? { kind: 'shadow_enemy' },
      target: { kind: 'hand_card', cardId: curseId },
      cardId: curseId,
      detail: 'hand',
    });
    return 'hand';
  } else {
    state.drawPile.unshift(curseId);
    emitEvent(state, 'CURSE_INJECTED', {
      groupId: meta?.groupId,
      phase: meta?.phase,
      source: meta?.source ?? { kind: 'shadow_enemy' },
      target: { kind: 'hand_card', cardId: curseId },
      cardId: curseId,
      detail: 'draw_top',
    });
    return 'draw_top';
  }
}

function spawnEnemyMinion(
  state: GameState,
  enemyId: EnemyMinionCardId,
  meta?: { groupId?: number; phase?: EventBeatPhase; source?: EventEntityRef },
): MinionInstance | null {
  const slot = firstOpenSlot(
    state.enemyMinions.map((m) => m.slotIndex),
    MAX_MINION_SLOTS,
  );
  if (slot === -1) return null;

  const def = getCardDef(enemyId);
  const spec = def.minionSpec!;
  const minion: MinionInstance = {
    instanceId: nextUid(state, 'em'),
    cardId: enemyId,
    side: 'enemy',
    name: def.name,
    hp: spec.hp,
    baseMaxHp: spec.hp,
    tauntBoss: spec.tauntBoss,
    tags: [...(spec.tags ?? def.tags)],
    slotIndex: slot,
  };
  state.enemyMinions.push(minion);

  const sourceRef: EventEntityRef = meta?.source ?? { kind: 'shadow_enemy', cardId: enemyId };
  const targetRef: EventEntityRef = {
    kind: 'enemy_minion',
    instanceId: minion.instanceId,
    slotIndex: slot,
    cardId: enemyId,
  };

  emitEvent(state, 'ENEMY_CARD_DROP_IN', {
    groupId: meta?.groupId,
    phase: meta?.phase ?? 'turn_start',
    source: sourceRef,
    target: targetRef,
    cameraCue: 'auto_tabletop',
    cardId: enemyId,
    targetId: minion.instanceId,
  });

  emitEvent(state, 'MINION_SUMMONED', {
    groupId: meta?.groupId,
    phase: meta?.phase ?? 'turn_start',
    source: sourceRef,
    target: targetRef,
    cardId: enemyId,
    targetId: minion.instanceId,
  });

  return minion;
}

function summonPlayerMinionFromCard(
  state: GameState,
  card: CardDef,
  meta?: { groupId?: number; phase?: EventBeatPhase },
): MinionInstance | null {
  const slot = firstOpenSlot(
    state.playerMinions.map((m) => m.slotIndex),
    MAX_MINION_SLOTS,
  );
  if (slot === -1 || !card.minionSpec) return null;

  const minion: MinionInstance = {
    instanceId: nextUid(state, 'pm'),
    cardId: card.id,
    side: 'player',
    name: card.name,
    hp: card.minionSpec.hp,
    baseMaxHp: card.minionSpec.hp,
    guardStat: card.minionSpec.guardStat,
    dmgMultiplier: card.minionSpec.dmgMultiplier,
    tags: [...(card.minionSpec.tags ?? card.tags)],
    slotIndex: slot,
  };
  state.playerMinions.push(minion);
  emitEvent(state, 'MINION_SUMMONED', {
    groupId: meta?.groupId,
    phase: meta?.phase ?? 'player_play',
    source: { kind: 'hand_card', cardId: card.id },
    target: {
      kind: 'player_minion',
      instanceId: minion.instanceId,
      slotIndex: slot,
      cardId: card.id,
      stat: minion.guardStat,
    },
    cardId: card.id,
    targetId: minion.instanceId,
  });
  return minion;
}

function damageEnemyMinion(
  state: GameState,
  instanceId: string,
  amount: number,
  meta?: { groupId?: number; phase?: EventBeatPhase; source?: EventEntityRef },
): boolean {
  const idx = state.enemyMinions.findIndex((m) => m.instanceId === instanceId);
  if (idx === -1 || amount <= 0) return false;
  const enemy = state.enemyMinions[idx];
  enemy.hp -= amount;

  const enemyRef: EventEntityRef = {
    kind: 'enemy_minion',
    instanceId: enemy.instanceId,
    slotIndex: enemy.slotIndex,
    cardId: enemy.cardId,
  };

  emitEvent(state, 'MINION_DAMAGED', {
    groupId: meta?.groupId,
    phase: meta?.phase ?? 'player_play',
    source: meta?.source,
    target: enemyRef,
    cardId: enemy.cardId,
    targetId: enemy.instanceId,
    amount,
  });

  if (enemy.hp <= 0) {
    state.enemyMinions.splice(idx, 1);
    emitEvent(state, 'MINION_KILLED', {
      groupId: meta?.groupId,
      phase: meta?.phase ?? 'player_play',
      source: meta?.source,
      target: enemyRef,
      cardId: enemy.cardId,
      targetId: enemy.instanceId,
    });
    const prevP = state.boss.power;
    state.boss.power = Math.max(0, state.boss.power - 10);
    emitEvent(state, 'BOSS_DAMAGED', {
      groupId: meta?.groupId,
      phase: meta?.phase ?? 'player_play',
      source: enemyRef,
      target: { kind: 'enemy_hq' },
      amount: prevP - state.boss.power,
      detail: 'minion_kill_bonus',
    });
    return true;
  }
  return false;
}

function damageBossPower(
  state: GameState,
  amount: number,
  meta?: { groupId?: number; phase?: EventBeatPhase; source?: EventEntityRef; detail?: string },
): void {
  if (amount <= 0) return;
  const prev = state.boss.power;
  state.boss.power = Math.max(0, state.boss.power - amount);
  emitEvent(state, 'BOSS_DAMAGED', {
    groupId: meta?.groupId,
    phase: meta?.phase,
    source: meta?.source,
    target: { kind: 'enemy_hq' },
    amount: prev - state.boss.power,
    detail: meta?.detail,
  });
}

/**
 * Resolves incoming crisis damage targeting `stat`:
 * 1. Guarding player shields absorb left-to-right (emits SHIELD_BLOCK -> MINION_DAMAGED [-> MINION_KILLED])
 * 2. Remaining damage hits Player HQ (emits HQ_HIT) -> visually transmits to Stat Statue (HQ_TO_STATUE_TRANSFER + STAT_CHANGE with statue_closeup cue).
 */
function absorbPlayerDamage(
  state: GameState,
  stat: StatKey,
  amount: number,
  meta?: { groupId?: number; phase?: EventBeatPhase; source?: EventEntityRef },
): number {
  if (amount <= 0) return 0;
  let remaining = amount;

  const guards = state.playerMinions
    .filter((m) => m.guardStat === stat && m.hp > 0)
    .sort((a, b) => a.slotIndex - b.slotIndex);

  for (const guard of guards) {
    if (remaining <= 0) break;
    const incomingToGuard = remaining;
    const absorbed = Math.min(guard.hp, remaining);
    guard.hp -= absorbed;
    remaining -= absorbed;

    const guardRef: EventEntityRef = {
      kind: 'player_minion',
      instanceId: guard.instanceId,
      slotIndex: guard.slotIndex,
      cardId: guard.cardId,
      stat,
    };

    emitEvent(state, 'SHIELD_BLOCK', {
      groupId: meta?.groupId,
      phase: meta?.phase,
      source: meta?.source,
      target: guardRef,
      cardId: guard.cardId,
      targetId: guard.instanceId,
      stat,
      amount: incomingToGuard,
      absorbedAmount: absorbed,
      overflowAmount: remaining,
    });

    emitEvent(state, 'MINION_DAMAGED', {
      groupId: meta?.groupId,
      phase: meta?.phase,
      source: meta?.source,
      target: guardRef,
      cardId: guard.cardId,
      targetId: guard.instanceId,
      amount: absorbed,
      stat,
    });

    if (guard.hp <= 0) {
      const idx = state.playerMinions.findIndex((m) => m.instanceId === guard.instanceId);
      if (idx !== -1) state.playerMinions.splice(idx, 1);
      emitEvent(state, 'MINION_KILLED', {
        groupId: meta?.groupId,
        phase: meta?.phase,
        source: meta?.source,
        target: guardRef,
        cardId: guard.cardId,
        targetId: guard.instanceId,
      });
    }
  }

  if (remaining > 0) {
    const playerHqRef: EventEntityRef = { kind: 'player_hq', stat };
    const statueRef: EventEntityRef = { kind: 'stat_statue', stat };

    emitEvent(state, 'HQ_HIT', {
      groupId: meta?.groupId,
      phase: meta?.phase,
      source: meta?.source,
      target: playerHqRef,
      stat,
      amount: remaining,
      cameraCue: 'auto_tabletop',
    });

    emitEvent(state, 'HQ_TO_STATUE_TRANSFER', {
      groupId: meta?.groupId,
      phase: meta?.phase,
      source: playerHqRef,
      target: statueRef,
      stat,
      amount: remaining,
      cameraCue: 'statue_closeup',
    });

    state.stats[stat] -= remaining;

    emitEvent(state, 'STAT_CHANGE', {
      groupId: meta?.groupId,
      phase: meta?.phase,
      source: playerHqRef,
      target: statueRef,
      stat,
      amount: -remaining,
      cameraCue: 'statue_closeup',
      detail: 'hq_damage_transfer',
    });
  }
  return remaining;
}

function pickShieldTarget(
  state: GameState,
  guardStat: StatKey | 'ANY',
  explicitTargetId?: string,
): MinionInstance | undefined {
  const candidates = state.playerMinions.filter((m) =>
    guardStat === 'ANY' ? Boolean(m.guardStat) : m.guardStat === guardStat,
  );
  if (candidates.length === 0) return undefined;
  if (explicitTargetId) {
    const found = candidates.find((m) => m.instanceId === explicitTargetId);
    if (found) return found;
  }
  return [...candidates].sort((a, b) => b.hp - a.hp || b.slotIndex - a.slotIndex)[0];
}

function resolveTrinityBreachAfterCard(
  state: GameState,
  card: CardDef,
  wasBreachedBefore: boolean,
  groupId: number,
): void {
  if (!isTrinityBreached(state.trinity)) {
    state.trinityBreachStreak = 0;
    return;
  }
  if (state.trinityCurseInjectedThisTurn) return;

  const isTriggerCard =
    !wasBreachedBefore ||
    Boolean(card.trinityOverride) ||
    card.tags.includes('bcra_print') ||
    card.tags.includes('fiscal_monetization');

  if (!isTriggerCard) return;

  let curseId: CurseCardId;
  if (card.id === 'ar2_patacones') {
    curseId = 'curse_patacon';
  } else if (
    (card.tags.includes('bcra_print') ||
      card.tags.includes('fiscal_monetization') ||
      state.playerOngoing.some((o) => o.cardId === 'ar1_bcra_nationalize')) &&
    state.trinity.fixedFX
  ) {
    curseId = 'curse_black_fx';
  } else {
    curseId = 'curse_capital_flight';
  }

  const outcome = injectCurseToHandOrDeck(state, curseId, {
    groupId,
    phase: 'player_play',
    source: { kind: 'trinity_plaque' },
  });
  if (outcome !== 'immune') {
    state.trinityCurseInjectedThisTurn = true;
  }
}

function pullFromPilesIfPresent(
  state: GameState,
  cardId: CatalogCardId,
): boolean {
  const dIdx = state.drawPile.indexOf(cardId);
  if (dIdx !== -1) {
    state.drawPile.splice(dIdx, 1);
    return true;
  }
  const discIdx = state.discardPile.indexOf(cardId);
  if (discIdx !== -1) {
    state.discardPile.splice(discIdx, 1);
    return true;
  }
  return false;
}

function drawOneFromDeck(state: GameState): CatalogCardId | undefined {
  if (state.drawPile.length === 0) {
    if (state.discardPile.length === 0) return undefined;
    const shuffled = shuffleDeterministic(state.discardPile, state.rngSeed);
    state.drawPile = shuffled.items;
    state.discardPile = [];
    state.rngSeed = shuffled.nextSeed;
  }
  return state.drawPile.shift();
}

function pushHistorySnapshot(state: GameState, subturnIndex: 0 | 1 | 2 | 3): void {
  const cfg = getStageConfig(state.stage);
  const label =
    subturnIndex === 0
      ? `S${state.stage}.0`
      : `S${state.stage}.${subturnIndex}`;
  const snapshot: HistorySnapshot = {
    stage: state.stage,
    subturn: subturnIndex,
    label,
    stats: { ...state.stats },
    bossPower: state.boss.power,
    inflationPct: state.macro.inflationPct,
    historicalInflationPct: cfg.historicalInflationRef[subturnIndex],
    gdpGrowthPct: state.macro.gdpGrowthPct,
    reserveRatioPct: state.macro.reserveRatioPct,
    realRate: state.macro.realRate,
    exactRealRate: state.macro.exactRealRate,
    trinityBreachStreak: state.trinityBreachStreak,
  };
  state.historyTrace.push(snapshot);
}

/**
 * Step 1: TURN_START
 */
function runTurnStart(state: GameState): void {
  const cfg = getStageConfig(state.stage);
  const script = cfg.subturns[state.subturn - 1];
  const nextScript =
    state.subturn === 1
      ? cfg.subturns[1]
      : state.subturn === 2
        ? cfg.subturns[2]
        : undefined;

  const groupId = nextEventGroup(state);

  // Reset per-subturn quotas & Trinity injection flag
  state.minionPlaysLeft = 1;
  state.policyPlaysLeft = 3;
  state.trinityCurseInjectedThisTurn = false;
  state.turnHeadline = script.headline;
  state.turnYearLabel = script.yearLabel;

  // Remove temporary minions from previous turn (e.g., ar2_corralito_gate)
  state.playerMinions = state.playerMinions.filter((m) => !m.temporary);

  // Restore 1-turn temporary freeCapital lock (e.g. Corralito) unless Capital Controls regime holds it off
  if (state.tempFreeCapitalRestoredNextTurn) {
    state.tempFreeCapitalRestoredNextTurn = false;
    const blockedByCapitalControl = state.playerOngoing.some(
      (o) => o.trinitySet?.freeCapital === false,
    );
    if (!blockedByCapitalControl) {
      state.trinity.freeCapital = true;
    }
  }

  emitEvent(state, 'TURN_STARTED', {
    groupId,
    phase: 'turn_start',
    detail: `S${state.stage}.${state.subturn}`,
  });

  // Scripted Boss +P & enemy minion drop-in from shadows
  if (script.bossPowerIncrease > 0) {
    state.boss.power += script.bossPowerIncrease;
    emitEvent(state, 'BOSS_POWER_UP', {
      groupId,
      phase: 'turn_start',
      source: { kind: 'shadow_enemy' },
      target: { kind: 'enemy_hq' },
      cameraCue: 'boss_loom',
      amount: script.bossPowerIncrease,
      detail: 'scripted_crisis_surge',
    });
  }
  spawnEnemyMinion(state, script.spawnEnemyId, {
    groupId,
    phase: 'turn_start',
    source: { kind: 'shadow_enemy', cardId: script.spawnEnemyId },
  });

  // Set preview of next subturn intent
  state.boss.nextTurnPIncrease = nextScript ? nextScript.bossPowerIncrease : 0;
  state.boss.nextTurnSpawnId = nextScript ? nextScript.spawnEnemyId : undefined;

  // Deal 5 cards
  state.hand = [];
  if (isScriptedHandMode(state.mode)) {
    const isRouteB =
      state.stage === 2 &&
      state.subturn === 3 &&
      state.routeBranch === 'B' &&
      state.playerOngoing.some((o) => o.cardId === 'intl_chile_float') &&
      Boolean(script.historicalHandRouteB);

    const fixedIds = isRouteB ? script.historicalHandRouteB! : script.historicalHand;
    for (const cid of fixedIds) {
      if (isCurseCardId(cid)) {
        pullFromPilesIfPresent(state, cid);
      }
      state.hand.push({
        uid: nextUid(state, 'card'),
        cardId: cid,
      });
    }
  } else {
    // Random / Free mode: guaranteed milestone ★ card(s) + deterministic random draw from drawPile
    for (const milestoneId of script.milestoneCardIds) {
      if (state.hand.length >= HAND_LIMIT) break;
      const alreadyActiveOngoing = state.playerOngoing.some((o) => o.cardId === milestoneId);
      if (alreadyActiveOngoing) continue;
      pullFromPilesIfPresent(state, milestoneId);
      state.hand.push({
        uid: nextUid(state, 'card'),
        cardId: milestoneId,
      });
    }
    while (state.hand.length < HAND_LIMIT) {
      const drawn = drawOneFromDeck(state);
      if (!drawn) break;
      state.hand.push({
        uid: nextUid(state, 'card'),
        cardId: drawn,
      });
    }
  }

  refreshDerivedPreviews(state);
}

/**
 * Creates the initial GameState for Stage 1 or Stage 2 (and executes Subturn 1 TURN_START).
 */
export function createInitialState(
  stage: StageNumber = 1,
  mode: GameMode = 'historical',
  seed = 20011201,
): GameState {
  const cfg = getStageConfig(stage);
  const stats: Stats = { ...cfg.initialStats };
  const macro = createInitialMacroState(stage, stats, ARGENTINA_MAPPER);
  const shuffledDeck = shuffleDeterministic(cfg.freeDeckBase, seed);

  const placeholderNextAction: EnemyNextActionPreview = {
    bossAttack: {
      targetStat: cfg.boss.targetStat,
      rawDamage: 0,
      shieldAbsorbed: 0,
      netStatueDamage: 0,
      bossPowerNow: cfg.boss.power,
      bossPowerAfterMinions: cfg.boss.power,
    },
    activeMinionIntents: [],
    projectedTurnEndNetDamage: { CT: 0, FS: 0, RO: 0 },
    upcomingDropCard: null,
    crisisThreshold: {
      currentP: cfg.boss.power,
      targetP: cfg.boss.targetP,
      maxControlP: cfg.boss.maxControlP,
      status: 'strained',
    },
  };

  const state: GameState = {
    stage,
    subturn: 1,
    mode,
    phase: 'PLAYER_ACTION',
    outcome: 'ongoing',
    stats,
    boss: {
      ...cfg.boss,
      nextTurnPIncrease: cfg.subturns[1].bossPowerIncrease,
      nextTurnSpawnId: cfg.subturns[1].spawnEnemyId,
    },
    trinity: { ...cfg.initialTrinity },
    trinityBreachStreak: 0,
    trinityCurseInjectedThisTurn: false,
    tempFreeCapitalRestoredNextTurn: false,
    minionPlaysLeft: 1,
    policyPlaysLeft: 3,
    hand: [],
    drawPile: shuffledDeck.items,
    discardPile: [],
    exhaustPile: [],
    playerMinions: [],
    enemyMinions: [],
    playerOngoing: [],
    enemyOngoing: [],
    macro,
    historyTrace: [],
    lastEvents: [],
    eventSeq: 0,
    eventGroupSeq: 0,
    uidCounter: 0,
    rngSeed: shuffledDeck.nextSeed,
    routeBranch: 'A',
    turnHeadline: cfg.subturns[0].headline,
    turnYearLabel: cfg.subturns[0].yearLabel,
    enemyNextAction: placeholderNextAction,
    tutorialHint: null,
  };

  pushHistorySnapshot(state, 0);
  runTurnStart(state);
  return state;
}

/**
 * Predicts whether playing `card` would result in all 3 Impossible Trinity flags being true.
 */
function willCardTriggerTrinity(state: GameState, card: CardDef): boolean {
  const nextTrinity: TrinityFlags = { ...state.trinity };
  const autoReplaced = findAutoReplacedOngoing(state, card);
  if (autoReplaced?.trinitySet?.fixedFX === true) {
    nextTrinity.fixedFX = false;
  }
  if (card.id === 'ar2_pesification_shock') {
    nextTrinity.fixedFX = false;
  }
  if (card.id === 'ar2_corralito') {
    nextTrinity.freeCapital = false;
  }
  if (
    card.id === 'ar1_indep_charter_draft' ||
    card.id === 'intl_germany_rentenmark'
  ) {
    nextTrinity.independentMP = false;
  }
  if (card.trinitySet) {
    if (card.trinitySet.fixedFX !== undefined) nextTrinity.fixedFX = card.trinitySet.fixedFX;
    if (card.trinitySet.freeCapital !== undefined) {
      nextTrinity.freeCapital = card.trinitySet.freeCapital;
    }
    if (card.trinitySet.independentMP !== undefined) {
      nextTrinity.independentMP = card.trinitySet.independentMP;
    }
  }
  return isTrinityBreached(nextTrinity);
}

function buildShiftSummary(
  card: CardDef,
  before: APMacroModelState,
  after: APMacroModelState,
): BilingualText {
  const enParts: string[] = [];
  const zhParts: string[] = [];

  const dMs = round1(after.msShift - before.msShift);
  const dMd = round1(after.mdShift - before.mdShift);
  const dPi = round1(after.expectedInflation - before.expectedInflation);
  const dRes = round1(after.tAccount.reserves - before.tAccount.reserves);
  const dBad = round1(after.tAccount.badAssets - before.tAccount.badAssets);
  const dSlf = round1(after.slfShift - before.slfShift);
  const dDlf = round1(after.dlfShift - before.dlfShift);
  const dRp = round1(after.riskPremium - before.riskPremium);

  if (after.tAccount.depositsFrozen && !before.tAccount.depositsFrozen) {
    enParts.push('DEPOSITS FROZEN');
    zhParts.push('存款冻结');
  }
  if (dMs !== 0) {
    enParts.push(`MS ${dMs > 0 ? '+' : ''}${dMs}`);
    zhParts.push(`货币供给 ${dMs > 0 ? '右移' : '左移'}`);
  }
  if (dMd !== 0) {
    enParts.push(`MD ${dMd > 0 ? '+' : ''}${dMd}`);
    zhParts.push(`货币需求 ${dMd > 0 ? '右移' : '左移'}`);
  }
  if (dRes !== 0) {
    enParts.push(`Res ${dRes > 0 ? '+' : ''}${dRes}`);
    zhParts.push(`准备金 ${dRes > 0 ? '+' : ''}${dRes}`);
  }
  if (dBad !== 0) {
    enParts.push(`Bad Assets ${dBad > 0 ? '+' : ''}${dBad}`);
    zhParts.push(`不良资产 ${dBad > 0 ? '+' : ''}${dBad}`);
  }
  if (dSlf !== 0) {
    enParts.push(`S_LF ${dSlf > 0 ? '+' : ''}${dSlf}`);
    zhParts.push(`可贷供给 ${dSlf > 0 ? '右移' : '左移'}`);
  }
  if (dDlf !== 0) {
    enParts.push(`D_LF ${dDlf > 0 ? '+' : ''}${dDlf}`);
    zhParts.push(`可贷需求 ${dDlf > 0 ? '右移' : '左移'}`);
  }
  if (dRp !== 0) {
    enParts.push(`Risk ${dRp > 0 ? '+' : ''}${dRp}%`);
    zhParts.push(`风险溢价 ${dRp > 0 ? '+' : ''}${dRp}%`);
  }
  if (enParts.length === 0 && dPi !== 0) {
    enParts.push(`πᵉ ${dPi > 0 ? '+' : ''}${dPi}%`);
    zhParts.push(`通胀预期 ${dPi > 0 ? '+' : ''}${dPi}%`);
  }
  if (enParts.length === 0) {
    return card.apConceptTag;
  }

  return {
    en: enParts.slice(0, 3).join(' · '),
    zh: zhParts.slice(0, 3).join(' · '),
  };
}

function buildAPPreviewProjection(
  state: GameState,
  card: CardDef,
  cardUid: string,
  playable: boolean,
  afterCostStats: Stats,
  targets?: PlayTargetSelection,
): APPreviewProjection {
  const before = state.macro;
  let after: APMacroModelState;
  let projectedStats: Stats;
  let projectedBossPower: number;

  if (playable) {
    const simulated = executePlayCardUnchecked(state, cardUid, targets);
    after = simulated.macro;
    projectedStats = { ...simulated.stats };
    projectedBossPower = simulated.boss.power;
  } else {
    const clamped: Stats = {
      CT: Math.max(0, Math.min(100, afterCostStats.CT)),
      FS: Math.max(0, Math.min(100, afterCostStats.FS)),
      RO: Math.max(0, Math.min(100, afterCostStats.RO)),
    };
    after = applyAPDelta(before, clamped, card.apDelta, undefined, ARGENTINA_MAPPER);
    projectedStats = clamped;
    projectedBossPower = state.boss.power;
  }

  return {
    recommendedTab: card.apChartTab,
    before,
    after,
    projectedStats,
    projectedBossPower,
    deltas: {
      msShift: round1(after.msShift - before.msShift),
      mdShift: round1(after.mdShift - before.mdShift),
      expectedInflation: round1(after.expectedInflation - before.expectedInflation),
      moneyMarketRate: round1(after.moneyMarketRate - before.moneyMarketRate),
      realRate: round1(after.realRate - before.realRate),
      exactRealRate: round1(after.exactRealRate - before.exactRealRate),
      slfShift: round1(after.slfShift - before.slfShift),
      dlfShift: round1(after.dlfShift - before.dlfShift),
      riskPremium: round1(after.riskPremium - before.riskPremium),
      loanableFundsRealRate: round1(
        after.loanableFundsRealRate - before.loanableFundsRealRate,
      ),
      reserves: round1(after.tAccount.reserves - before.tAccount.reserves),
      loans: round1(after.tAccount.loans - before.tAccount.loans),
      badAssets: round1(after.tAccount.badAssets - before.tAccount.badAssets),
      deposits: round1(after.tAccount.deposits - before.tAccount.deposits),
      centralBankLoans: round1(
        after.tAccount.centralBankLoans - before.tAccount.centralBankLoans,
      ),
      inflationPct: round1(after.inflationPct - before.inflationPct),
      gdpGrowthPct: round1(after.gdpGrowthPct - before.gdpGrowthPct),
      reserveRatioPct: round1(after.reserveRatioPct - before.reserveRatioPct),
      depositsFrozenAfter: after.tAccount.depositsFrozen,
    },
    shiftSummary: buildShiftSummary(card, before, after),
  };
}

/**
 * Core play validation without AP preview dry-run (used internally by applyPlayCard to avoid recursion).
 */
function validatePlayCardCore(
  state: GameState,
  cardUid: string,
  targets?: PlayTargetSelection,
): Omit<PlayValidation, 'apPreview'> & { cardDef?: CardDef } {
  const cardInst = state.hand.find((c) => c.uid === cardUid);
  const emptyAfter = { ...state.stats };
  const validEnemyTargetIds = state.enemyMinions.map((m) => m.instanceId);
  const validShieldTargetIds = state.playerMinions
    .filter((m) => Boolean(m.guardStat))
    .map((m) => m.instanceId);

  if (!cardInst) {
    return {
      playable: false,
      reason: 'CARD_NOT_IN_HAND',
      reasonText: { en: 'Card not in hand.', zh: '该卡牌不在手牌中。' },
      needsRegimeReplace: false,
      costPreview: {},
      afterStats: emptyAfter,
      dangerStats: [],
      willTriggerTrinityBreach: false,
      validEnemyTargetIds,
      canTargetBoss: false,
      validShieldTargetIds,
      recommendedChartTab: 'macro_dual',
    };
  }

  const card = getCardDef(cardInst.cardId);
  const afterStats: Stats = { ...state.stats };
  let insufficientStat: StatKey | null = null;

  for (const k of STAT_KEYS) {
    const c = card.cost[k] ?? 0;
    if (c > 0) {
      if (card.isShock) {
        afterStats[k] = Math.max(1, state.stats[k] - c);
      } else {
        afterStats[k] = state.stats[k] - c;
        if (afterStats[k] <= 0) {
          insufficientStat = insufficientStat ?? k;
        }
      }
    }
  }

  const dangerStats = STAT_KEYS.filter((k) => afterStats[k] <= 25);
  const willTriggerTrinityBreach = willCardTriggerTrinity(state, card);
  const tauntActive = hasEnemyTaunt(state);
  const canTargetBoss =
    card.targetMode === 'enemy_or_boss' || card.targetMode === 'enemy_or_boss_and_shield'
      ? !tauntActive || Boolean(card.pierceTaunt)
      : false;

  const fsShieldIds = state.playerMinions
    .filter((m) => m.guardStat === 'FS')
    .map((m) => m.instanceId);
  const relevantShieldIds =
    card.id === 'gl_fx_intervene' ? validShieldTargetIds : fsShieldIds;

  const baseResult: Omit<PlayValidation, 'apPreview'> & { cardDef: CardDef } = {
    playable: true,
    needsRegimeReplace: false,
    costPreview: { ...card.cost },
    afterStats,
    dangerStats,
    willTriggerTrinityBreach,
    validEnemyTargetIds,
    canTargetBoss,
    validShieldTargetIds: relevantShieldIds,
    recommendedChartTab: card.apChartTab,
    cardDef: card,
  };

  if (state.phase !== 'PLAYER_ACTION' || state.outcome !== 'ongoing') {
    return {
      ...baseResult,
      playable: false,
      reason: 'NOT_IN_PHASE',
      reasonText: { en: 'Action phase is closed.', zh: '当前不在出牌阶段。' },
    };
  }

  // Quota check
  if (isMinionPlayCard(card) && state.minionPlaysLeft <= 0) {
    return {
      ...baseResult,
      playable: false,
      reason: 'NO_MINION_QUOTA',
      reasonText: {
        en: 'Minion play quota exhausted (1/turn).',
        zh: '本回合机构部署额度已用完（限 1 次）。',
      },
    };
  }

  if (isPolicyPlayCard(card) && state.policyPlaysLeft <= 0) {
    return {
      ...baseResult,
      playable: false,
      reason: 'NO_POLICY_QUOTA',
      reasonText: {
        en: 'Policy play quota exhausted (3/turn).',
        zh: '本回合政策出牌额度已用完（限 3 次）。',
      },
    };
  }

  // Board full check for minions
  if (isMinionPlayCard(card) && state.playerMinions.length >= MAX_MINION_SLOTS) {
    return {
      ...baseResult,
      playable: false,
      reason: 'BOARD_FULL',
      reasonText: {
        en: 'All 5 player battlefield slots are full.',
        zh: '我方 5 个战场槽位已满。',
      },
    };
  }

  // Forbid tags check (unless pierceForbid or trinityOverride)
  if (!card.pierceForbid && !card.trinityOverride) {
    const forbidMap = getActiveForbidMap(state);
    for (const tag of card.tags) {
      const blockerId = forbidMap.get(tag);
      if (blockerId) {
        const blocker = getCardDef(blockerId);
        return {
          ...baseResult,
          playable: false,
          reason: 'FORBIDDEN_BY_REGIME',
          blockedByCardId: blockerId,
          reasonText: {
            en: `Locked by ${blocker.name.en}.`,
            zh: `受《${blocker.name.zh}》体制锁禁用。`,
          },
        };
      }
    }
  }

  // LIFE = COST anti-suicide lock check
  if (insufficientStat) {
    return {
      ...baseResult,
      playable: false,
      reason: 'INSUFFICIENT_STAT',
      reasonText: {
        en: `Anti-suicide lock: ${insufficientStat} would drop to <= 0.`,
        zh: `安全底线保护：支付费用后 ${
          insufficientStat === 'CT'
            ? '通胀控制（CT）'
            : insufficientStat === 'FS'
              ? '金融稳定（FS）'
              : '实体产出（RO）'
        } 将跌破 0。`,
      },
    };
  }

  // Ongoing 3-slot replacement check
  if (isOngoingCard(card)) {
    const autoReplaced = findAutoReplacedOngoing(state, card);
    if (!autoReplaced && state.playerOngoing.length >= MAX_ONGOING_SLOTS) {
      const replaceId = targets?.replaceOngoingInstanceId;
      const validReplace =
        replaceId && state.playerOngoing.some((o) => o.instanceId === replaceId);
      if (!validReplace) {
        return {
          ...baseResult,
          playable: false,
          needsRegimeReplace: true,
          reason: 'NEEDS_REGIME_REPLACEMENT',
          reasonText: {
            en: 'All 3 regime slots full — choose an active regime to replace.',
            zh: '3 个长期体制槽已满，请选择要替换的旧体制。',
          },
        };
      }
    }
  }

  // Target validation (when targets object is explicitly passed for execution)
  if (targets) {
    if (targets.targetBoss && !canTargetBoss) {
      return {
        ...baseResult,
        playable: false,
        reason: 'TAUNT_BLOCKS_BOSS',
        reasonText: {
          en: 'Enemy Taunt unit blocks direct strikes on the Crisis Core.',
          zh: '敌方嘲讽单位阻挡了对危机主体的非穿透直击。',
        },
      };
    }

    if (targets.enemyTargetId) {
      const exists = state.enemyMinions.some((m) => m.instanceId === targets.enemyTargetId);
      if (!exists) {
        return {
          ...baseResult,
          playable: false,
          reason: 'INVALID_TARGET',
          reasonText: { en: 'Selected enemy target not found.', zh: '目标敌方随从不存在。' },
        };
      }
    }
  }

  return baseResult;
}

/**
 * Full validation + Hover Cost Preview + Dashed AP Economic Model Preview for any card in `state.hand`.
 */
export function validatePlayCard(
  state: GameState,
  cardUid: string,
  targets?: PlayTargetSelection,
): PlayValidation {
  const { cardDef, ...core } = validatePlayCardCore(state, cardUid, targets);
  if (!cardDef) {
    return core;
  }

  const apPreview = buildAPPreviewProjection(
    state,
    cardDef,
    cardUid,
    core.playable,
    core.afterStats,
    targets,
  );

  return {
    ...core,
    apPreview,
  };
}

export function previewCardPlay(
  state: GameState,
  cardUid: string,
  targets?: PlayTargetSelection,
): PlayValidation {
  return validatePlayCard(state, cardUid, targets);
}

/**
 * Internal unchecked execution of playing a validated card (shared by live reducer & preview dry-run).
 */
function executePlayCardUnchecked(
  prevState: GameState,
  cardUid: string,
  targets?: PlayTargetSelection,
): GameState {
  const state = cloneState(prevState);
  const handIdx = state.hand.findIndex((c) => c.uid === cardUid);
  if (handIdx === -1) return prevState;

  const [playedInst] = state.hand.splice(handIdx, 1);
  const card = getCardDef(playedInst.cardId);
  const wasBreachedBefore = isTrinityBreached(state.trinity);
  const groupId = nextEventGroup(state);
  const cardSource: EventEntityRef = { kind: 'hand_card', cardId: card.id };

  // Consume quota
  if (isMinionPlayCard(card)) {
    state.minionPlaysLeft -= 1;
  } else if (isPolicyPlayCard(card)) {
    state.policyPlaysLeft -= 1;
  }

  // Pay LIFE = COST
  for (const k of STAT_KEYS) {
    const costVal = card.cost[k] ?? 0;
    if (costVal > 0) {
      const before = state.stats[k];
      state.stats[k] = card.isShock ? Math.max(1, before - costVal) : before - costVal;
      const delta = state.stats[k] - before;
      const costCue: CameraCueKind =
        Math.abs(delta) >= 10 || state.stats[k] <= 25 ? 'statue_closeup' : 'auto_tabletop';
      emitEvent(state, 'STAT_CHANGE', {
        groupId,
        phase: 'player_play',
        source: cardSource,
        target: { kind: 'stat_statue', stat: k },
        cameraCue: costCue,
        cardId: card.id,
        stat: k,
        amount: delta,
        detail: 'card_cost',
      });
    }
  }

  emitEvent(state, 'CARD_PLAYED', {
    groupId,
    phase: 'player_play',
    source: cardSource,
    target: { kind: 'player_hq' },
    cameraCue: 'auto_tabletop',
    cardId: card.id,
  });
  if (card.category !== 'curse') {
    emitEvent(state, 'ENACTED_STAMP', {
      groupId,
      phase: 'player_play',
      source: cardSource,
      cardId: card.id,
    });
  }

  const pickEnemyTarget = (): MinionInstance | undefined => {
    if (targets?.enemyTargetId) {
      return state.enemyMinions.find((m) => m.instanceId === targets.enemyTargetId);
    }
    return [...state.enemyMinions].sort((a, b) => a.slotIndex - b.slotIndex)[0];
  };

  const emitCardStat = (stat: StatKey, amount: number): void => {
    state.stats[stat] += amount;
    emitEvent(state, 'STAT_CHANGE', {
      groupId,
      phase: 'player_play',
      source: cardSource,
      target: { kind: 'stat_statue', stat },
      cameraCue: Math.abs(amount) >= 12 ? 'statue_closeup' : 'none',
      cardId: card.id,
      stat,
      amount,
      detail: 'card_effect',
    });
  };

  const playMeta = { groupId, phase: 'player_play' as const, source: cardSource };

  // Resolve card-specific effects
  switch (card.id) {
    // --- CURSES (Active Purge -> Exhaust) ---
    case 'curse_patacon':
    case 'curse_black_fx':
    case 'curse_capital_flight': {
      state.exhaustPile.push(card.id);
      emitEvent(state, 'CURSE_PURGED', {
        groupId,
        phase: 'player_play',
        source: cardSource,
        cardId: card.id,
      });
      break;
    }

    // --- GLOBAL CARDS ---
    case 'gl_deficit_print': {
      emitCardStat('RO', 6);
      emitCardStat('FS', 2);
      state.boss.power += 4;
      emitEvent(state, 'BOSS_POWER_UP', {
        groupId,
        phase: 'player_play',
        source: cardSource,
        target: { kind: 'enemy_hq' },
        cardId: card.id,
        amount: 4,
      });
      const enemy = pickEnemyTarget();
      if (enemy) damageEnemyMinion(state, enemy.instanceId, 8, playMeta);
      break;
    }

    case 'gl_rate_hike': {
      emitCardStat('CT', 8);
      if (targets?.targetBoss || (!targets?.enemyTargetId && state.enemyMinions.length === 0)) {
        if (!hasEnemyTaunt(state)) {
          damageBossPower(state, 6, playMeta);
        }
      } else {
        const enemy = pickEnemyTarget();
        if (enemy) {
          damageEnemyMinion(state, enemy.instanceId, 10, playMeta);
        } else if (!hasEnemyTaunt(state)) {
          damageBossPower(state, 6, playMeta);
        }
      }
      break;
    }

    case 'gl_fiscal_austerity': {
      emitCardStat('CT', 9);
      const bossDmg = isTrinityBreached(state.trinity) ? 4 : 9;
      damageBossPower(state, bossDmg, playMeta);
      break;
    }

    case 'gl_fx_intervene': {
      emitCardStat('CT', 8);
      if (targets?.targetBoss || (!targets?.enemyTargetId && state.enemyMinions.length === 0)) {
        if (!hasEnemyTaunt(state)) {
          damageBossPower(state, 6, playMeta);
        }
      } else {
        const enemy = pickEnemyTarget();
        if (enemy) {
          damageEnemyMinion(state, enemy.instanceId, 10, playMeta);
        } else if (!hasEnemyTaunt(state)) {
          damageBossPower(state, 6, playMeta);
        }
      }
      const shield = pickShieldTarget(state, 'ANY', targets?.shieldTargetId);
      if (shield) {
        shield.hp += 4;
        emitEvent(state, 'SHIELD_FORTIFIED', {
          groupId,
          phase: 'player_play',
          source: cardSource,
          target: {
            kind: 'player_minion',
            instanceId: shield.instanceId,
            slotIndex: shield.slotIndex,
            cardId: shield.cardId,
            stat: shield.guardStat,
          },
          cardId: shield.cardId,
          targetId: shield.instanceId,
          amount: 4,
        });
      }
      break;
    }

    case 'gl_price_control': {
      emitCardStat('CT', 4);
      damageBossPower(state, 3, playMeta);
      injectCurseToHandOrDeck(state, 'curse_black_fx', playMeta);
      break;
    }

    case 'gl_reserve_pool': {
      summonPlayerMinionFromCard(state, card, playMeta);
      break;
    }

    case 'gl_ela_window': {
      const fsShield = pickShieldTarget(state, 'FS', targets?.shieldTargetId);
      if (fsShield) {
        emitCardStat('FS', 9);
        fsShield.hp += 8;
        emitEvent(state, 'SHIELD_FORTIFIED', {
          groupId,
          phase: 'player_play',
          source: cardSource,
          target: {
            kind: 'player_minion',
            instanceId: fsShield.instanceId,
            slotIndex: fsShield.slotIndex,
            cardId: fsShield.cardId,
            stat: fsShield.guardStat,
          },
          cardId: fsShield.cardId,
          targetId: fsShield.instanceId,
          amount: 8,
        });
      } else {
        emitCardStat('FS', 12);
      }
      break;
    }

    case 'gl_tax_bureau': {
      summonPlayerMinionFromCard(state, card, playMeta);
      break;
    }

    case 'gl_capital_control': {
      installPlayerOngoing(state, card, targets?.replaceOngoingInstanceId, undefined, playMeta);
      state.trinity.freeCapital = false;
      break;
    }

    case 'gl_debt_restructure': {
      emitCardStat('FS', 4);
      const enemy = pickEnemyTarget();
      if (enemy) {
        const dmg = enemy.tags.includes('debt') ? 16 : 8;
        damageEnemyMinion(state, enemy.instanceId, dmg, playMeta);
      }
      break;
    }

    // --- ARGENTINA STAGE 1 CARDS ---
    case 'ar1_bcra_nationalize': {
      installPlayerOngoing(state, card, targets?.replaceOngoingInstanceId, undefined, playMeta);
      state.trinity.independentMP = true;
      emitCardStat('RO', 8);
      break;
    }

    case 'ar1_rodrigazo_adjust': {
      emitCardStat('FS', 10);
      emitCardStat('RO', -8);
      const enemyIds = state.enemyMinions
        .slice()
        .sort((a, b) => a.slotIndex - b.slotIndex)
        .map((m) => m.instanceId);
      for (const id of enemyIds) {
        damageEnemyMinion(state, id, 10, playMeta);
      }
      if (state.enemyOngoing.length > 0) {
        const targetOngoingIdx = targets?.enemyOngoingInstanceId
          ? state.enemyOngoing.findIndex((o) => o.instanceId === targets.enemyOngoingInstanceId)
          : 0;
        const idxToRemove = targetOngoingIdx >= 0 ? targetOngoingIdx : 0;
        const [removed] = state.enemyOngoing.splice(idxToRemove, 1);
        emitEvent(state, 'REGIME_REMOVED', {
          groupId,
          phase: 'player_play',
          source: cardSource,
          target: {
            kind: 'enemy_ongoing',
            instanceId: removed.instanceId,
            slotIndex: removed.slotIndex,
            cardId: removed.cardId,
          },
          cardId: removed.cardId,
          targetId: removed.instanceId,
        });
      }
      break;
    }

    case 'ar1_austral_plan': {
      installPlayerOngoing(state, card, targets?.replaceOngoingInstanceId, undefined, playMeta);
      state.trinity.fixedFX = true;
      emitCardStat('CT', 14);
      damageBossPower(state, 9, playMeta);
      break;
    }

    case 'ar1_price_commission': {
      summonPlayerMinionFromCard(state, card, playMeta);
      damageBossPower(state, 4, playMeta);
      break;
    }

    case 'ar1_plan_bonex': {
      emitCardStat('CT', 16);
      const purged = exhaustAllCursesInHand(state, playMeta);
      damageBossPower(state, purged > 0 ? 14 : 8, playMeta);
      break;
    }

    case 'ar1_indep_charter_draft': {
      const dismantled = removePlayerOngoingByCardId(state, 'ar1_bcra_nationalize', playMeta);
      const hasReformSynergy =
        dismantled ||
        state.playerOngoing.some((o) => o.cardId === 'intl_germany_rentenmark') ||
        state.playerMinions.some((m) => m.cardId === 'gl_tax_bureau');
      emitCardStat('CT', 12);
      damageBossPower(state, hasReformSynergy ? 16 : 6, playMeta);
      break;
    }

    // --- ARGENTINA STAGE 2 CARDS ---
    case 'ar2_currency_board': {
      installPlayerOngoing(state, card, targets?.replaceOngoingInstanceId, undefined, playMeta);
      state.trinity.fixedFX = true;
      state.trinity.freeCapital = true;
      state.trinity.independentMP = false;
      emitCardStat('CT', 16);
      damageBossPower(state, 10, playMeta);
      break;
    }

    case 'ar2_imf_blindaje': {
      emitCardStat('FS', 8);
      const fsShield = pickShieldTarget(state, 'FS', targets?.shieldTargetId);
      if (fsShield) {
        fsShield.hp += 10;
        emitEvent(state, 'SHIELD_FORTIFIED', {
          groupId,
          phase: 'player_play',
          source: cardSource,
          target: {
            kind: 'player_minion',
            instanceId: fsShield.instanceId,
            slotIndex: fsShield.slotIndex,
            cardId: fsShield.cardId,
            stat: fsShield.guardStat,
          },
          cardId: fsShield.cardId,
          targetId: fsShield.instanceId,
          amount: 10,
        });
        damageBossPower(state, 9, playMeta);
      } else {
        damageBossPower(state, 2, playMeta);
      }
      break;
    }

    case 'ar2_patacones': {
      emitCardStat('RO', 12);
      emitCardStat('FS', 4);
      state.trinity.independentMP = true;
      if (state.stage === 2) {
        state.routeBranch = 'A';
      }
      break;
    }

    case 'ar2_corralito': {
      const fsShield = pickShieldTarget(state, 'FS', targets?.shieldTargetId);
      if (fsShield) {
        fsShield.hp += 14;
        emitEvent(state, 'SHIELD_FORTIFIED', {
          groupId,
          phase: 'player_play',
          source: cardSource,
          target: {
            kind: 'player_minion',
            instanceId: fsShield.instanceId,
            slotIndex: fsShield.slotIndex,
            cardId: fsShield.cardId,
            stat: fsShield.guardStat,
          },
          cardId: fsShield.cardId,
          targetId: fsShield.instanceId,
          amount: 14,
        });
      } else {
        const openSlot = firstOpenSlot(
          state.playerMinions.map((m) => m.slotIndex),
          MAX_MINION_SLOTS,
        );
        if (openSlot !== -1) {
          const gate: MinionInstance = {
            instanceId: nextUid(state, 'pm'),
            cardId: CORRALITO_GATE_TOKEN.cardId,
            side: 'player',
            name: CORRALITO_GATE_TOKEN.name,
            hp: CORRALITO_GATE_TOKEN.hp,
            baseMaxHp: CORRALITO_GATE_TOKEN.hp,
            guardStat: CORRALITO_GATE_TOKEN.guardStat,
            tags: [...CORRALITO_GATE_TOKEN.tags],
            slotIndex: openSlot,
            temporary: true,
          };
          state.playerMinions.push(gate);
          emitEvent(state, 'MINION_SUMMONED', {
            groupId,
            phase: 'player_play',
            source: cardSource,
            target: {
              kind: 'player_minion',
              instanceId: gate.instanceId,
              slotIndex: openSlot,
              cardId: gate.cardId,
              stat: gate.guardStat,
            },
            cardId: gate.cardId,
            targetId: gate.instanceId,
          });
        }
      }
      damageBossPower(state, 14, playMeta);
      if (state.trinity.freeCapital) {
        state.trinity.freeCapital = false;
        state.tempFreeCapitalRestoredNextTurn = true;
      }
      break;
    }

    case 'ar2_sovereign_default': {
      const enemy = pickEnemyTarget();
      if (enemy) {
        const dmg = enemy.tags.includes('debt') ? 24 : 10;
        damageEnemyMinion(state, enemy.instanceId, dmg, playMeta);
      }
      break;
    }

    case 'ar2_pesification_shock': {
      const exitedPeg = removePlayerOngoingByCardId(state, 'ar2_currency_board', playMeta);
      state.trinity.fixedFX = false;
      const enemyIds = state.enemyMinions
        .slice()
        .sort((a, b) => a.slotIndex - b.slotIndex)
        .map((m) => m.instanceId);
      for (const id of enemyIds) {
        damageEnemyMinion(state, id, 6, playMeta);
      }
      damageBossPower(state, exitedPeg ? 12 : 2, playMeta);
      break;
    }

    // --- CROSS-COUNTRY COMPARATORS ---
    case 'intl_chile_float': {
      const cleanBeforeExit = !wasBreachedBefore;
      const fixedRegimes = state.playerOngoing.filter(
        (o) => o.tags.includes('fixed_fx') || o.trinitySet?.fixedFX === true,
      );
      for (const r of fixedRegimes) {
        removePlayerOngoingById(state, r.instanceId, playMeta);
      }
      installPlayerOngoing(state, card, targets?.replaceOngoingInstanceId, undefined, playMeta);
      state.trinity.fixedFX = false;
      emitCardStat('RO', 4);
      const orderlyExit = cleanBeforeExit && fixedRegimes.length > 0;
      damageBossPower(state, orderlyExit ? 14 : 3, playMeta);
      if (state.stage === 2 && orderlyExit) {
        state.routeBranch = 'B';
      }
      break;
    }

    case 'intl_sweden_securum': {
      const breached = isTrinityBreached(state.trinity);
      const summoned = summonPlayerMinionFromCard(state, card, playMeta);
      if (summoned && breached) {
        summoned.hp = 14;
        summoned.baseMaxHp = 14;
      }
      emitCardStat('FS', 10);
      emitCardStat('CT', 6);
      damageBossPower(state, breached ? 4 : 12, playMeta);
      break;
    }

    case 'intl_brazil_urv': {
      emitCardStat('CT', 14);
      const purged = exhaustAllCursesInHand(state, playMeta);
      const coherent = !isTrinityBreached(state.trinity) || purged > 0;
      damageBossPower(state, coherent ? 12 : 5, playMeta);
      break;
    }

    case 'intl_germany_rentenmark': {
      removePlayerOngoingByCardId(state, 'ar1_bcra_nationalize', playMeta);
      installPlayerOngoing(
        state,
        card,
        targets?.replaceOngoingInstanceId,
        ['curse_patacon'],
        playMeta,
      );
      emitCardStat('CT', 14);
      damageBossPower(state, 10, playMeta);
      break;
    }

    case 'intl_swiss_ela': {
      emitCardStat('FS', 12);
      const fsShield = pickShieldTarget(state, 'FS', targets?.shieldTargetId);
      if (fsShield) {
        fsShield.hp += 12;
        emitEvent(state, 'SHIELD_FORTIFIED', {
          groupId,
          phase: 'player_play',
          source: cardSource,
          target: {
            kind: 'player_minion',
            instanceId: fsShield.instanceId,
            slotIndex: fsShield.slotIndex,
            cardId: fsShield.cardId,
            stat: fsShield.guardStat,
          },
          cardId: fsShield.cardId,
          targetId: fsShield.instanceId,
          amount: 12,
        });
      }
      const enemy = pickEnemyTarget();
      if (enemy) damageEnemyMinion(state, enemy.instanceId, 14, playMeta);
      break;
    }

    default:
      break;
  }

  // Instant cards move to discardPile
  if (card.category === 'instant') {
    state.discardPile.push(card.id);
  }

  // Clamp upper bound at 100 during player action (never lift <= 0)
  for (const k of STAT_KEYS) {
    if (state.stats[k] > 100) state.stats[k] = 100;
  }

  // Immediate Impossible Trinity check
  resolveTrinityBreachAfterCard(state, card, wasBreachedBefore, groupId);

  // Update AP 4-model state immediately after playing card and emit dashed -> solid commit event
  state.macro = applyAPDelta(state.macro, state.stats, card.apDelta, undefined, ARGENTINA_MAPPER);
  emitEvent(state, 'AP_MODEL_COMMITTED', {
    groupId,
    phase: 'player_play',
    source: cardSource,
    target: { kind: 'ap_board' },
    apChartTab: card.apChartTab,
    cardId: card.id,
  });

  refreshDerivedPreviews(state);
  return state;
}

/**
 * Step 2: PLAYER_ACTION — Execute playing a card from hand.
 */
function applyPlayCard(
  prevState: GameState,
  cardUid: string,
  targets?: PlayTargetSelection,
): GameState {
  const validation = validatePlayCardCore(prevState, cardUid, targets);
  if (!validation.playable) {
    return prevState;
  }
  return executePlayCardUnchecked(prevState, cardUid, targets);
}

function installPlayerOngoing(
  state: GameState,
  card: CardDef,
  replaceInstanceId?: string,
  grantsCurseImmunity?: CurseCardId[],
  meta?: { groupId?: number; phase?: EventBeatPhase; source?: EventEntityRef },
): OngoingInstance {
  const autoReplaced = findAutoReplacedOngoing(state, card);
  let targetSlot: number;

  if (autoReplaced) {
    targetSlot = autoReplaced.slotIndex;
    removePlayerOngoingById(state, autoReplaced.instanceId, meta);
  } else if (state.playerOngoing.length >= MAX_ONGOING_SLOTS && replaceInstanceId) {
    const old = state.playerOngoing.find((o) => o.instanceId === replaceInstanceId);
    targetSlot = old ? old.slotIndex : 0;
    removePlayerOngoingById(state, replaceInstanceId, meta);
  } else {
    targetSlot = firstOpenSlot(
      state.playerOngoing.map((o) => o.slotIndex),
      MAX_ONGOING_SLOTS,
    );
  }

  const inst: OngoingInstance = {
    instanceId: nextUid(state, 'ong'),
    cardId: card.id,
    side: 'player',
    name: card.name,
    tags: [...card.tags],
    forbidTags: [...(card.forbidTags ?? [])],
    trinitySet: card.trinitySet ? { ...card.trinitySet } : undefined,
    grantsCurseImmunity,
    slotIndex: targetSlot < 0 ? 0 : targetSlot,
  };
  state.playerOngoing.push(inst);
  emitEvent(state, 'REGIME_INSTALLED', {
    groupId: meta?.groupId,
    phase: meta?.phase ?? 'player_play',
    source: meta?.source ?? { kind: 'hand_card', cardId: card.id },
    target: {
      kind: 'player_ongoing',
      instanceId: inst.instanceId,
      slotIndex: inst.slotIndex,
      cardId: card.id,
    },
    cardId: card.id,
    targetId: inst.instanceId,
  });
  return inst;
}

function exhaustAllCursesInHand(
  state: GameState,
  meta?: { groupId?: number; phase?: EventBeatPhase; source?: EventEntityRef },
): number {
  const remaining: CardInstance[] = [];
  let purgedCount = 0;
  for (const c of state.hand) {
    if (isCurseCardId(c.cardId)) {
      state.exhaustPile.push(c.cardId);
      purgedCount += 1;
      emitEvent(state, 'CURSE_EXHAUSTED', {
        groupId: meta?.groupId,
        phase: meta?.phase ?? 'player_play',
        source: meta?.source,
        target: { kind: 'hand_card', cardId: c.cardId },
        cardId: c.cardId,
      });
    } else {
      remaining.push(c);
    }
  }
  state.hand = remaining;
  return purgedCount;
}

/**
 * Steps 3, 4, 5: HAND_CLEANUP -> TURN_END_COMBAT -> RESOLUTION_CHECK (-> next TURN_START)
 */
function applyEndTurn(prevState: GameState): GameState {
  if (prevState.phase !== 'PLAYER_ACTION' || prevState.outcome !== 'ongoing') {
    return prevState;
  }

  const state = cloneState(prevState);

  // =========================================================================
  // STEP 3: HAND_CLEANUP (Retained Curse Penalties)
  // =========================================================================
  for (const inst of state.hand) {
    const def = getCardDef(inst.cardId);
    if (def.category === 'curse' && def.curseSpec) {
      const groupId = nextEventGroup(state);
      const curseSource: EventEntityRef = { kind: 'hand_card', cardId: def.id };

      emitEvent(state, 'CURSE_RETAIN_PENALTY', {
        groupId,
        phase: 'hand_cleanup',
        source: curseSource,
        target: { kind: 'player_hq' },
        cameraCue: 'auto_tabletop',
        cardId: def.id,
      });

      if (def.curseSpec.retainStatDeltas) {
        for (const k of STAT_KEYS) {
          const d = def.curseSpec.retainStatDeltas[k] ?? 0;
          if (d !== 0) {
            state.stats[k] += d;
            emitEvent(state, 'STAT_CHANGE', {
              groupId,
              phase: 'hand_cleanup',
              source: curseSource,
              target: { kind: 'stat_statue', stat: k },
              cameraCue: 'statue_closeup',
              cardId: def.id,
              stat: k,
              amount: d,
              detail: 'curse_retain',
            });
          }
        }
      }
      if (def.curseSpec.retainBossPowerDelta) {
        state.boss.power += def.curseSpec.retainBossPowerDelta;
        emitEvent(state, 'BOSS_POWER_UP', {
          groupId,
          phase: 'hand_cleanup',
          source: curseSource,
          target: { kind: 'enemy_hq' },
          cardId: def.id,
          amount: def.curseSpec.retainBossPowerDelta,
          detail: 'curse_retain',
        });
      }
      if (def.curseSpec.retainAPDelta) {
        state.macro = applyAPDelta(
          state.macro,
          state.stats,
          def.curseSpec.retainAPDelta,
          def.id === 'curse_capital_flight' ? { reservePctDrain: 0.1 } : undefined,
          ARGENTINA_MAPPER,
        );
      }
    }
    state.discardPile.push(inst.cardId);
  }
  state.hand = [];

  // =========================================================================
  // STEP 4a: Player Ongoing & Auto/Aura Minions (left-to-right)
  // =========================================================================
  const playerOngoingSorted = [...state.playerOngoing].sort(
    (a, b) => a.slotIndex - b.slotIndex,
  );
  const hasBcraNat = state.playerOngoing.some((o) => o.cardId === 'ar1_bcra_nationalize');

  for (const o of playerOngoingSorted) {
    const groupId = nextEventGroup(state);
    const ongoingRef: EventEntityRef = {
      kind: 'player_ongoing',
      instanceId: o.instanceId,
      slotIndex: o.slotIndex,
      cardId: o.cardId,
    };

    const emitOngoingStat = (stat: StatKey, amount: number): void => {
      state.stats[stat] += amount;
      emitEvent(state, 'STAT_CHANGE', {
        groupId,
        phase: 'player_ongoing_tick',
        source: ongoingRef,
        target: { kind: 'stat_statue', stat },
        cardId: o.cardId,
        stat,
        amount,
        detail: 'ongoing_tick',
      });
    };

    switch (o.cardId) {
      case 'ar1_bcra_nationalize':
        emitEvent(state, 'ONGOING_TRIGGERED', {
          groupId,
          phase: 'player_ongoing_tick',
          source: ongoingRef,
          cardId: o.cardId,
          targetId: o.instanceId,
        });
        emitOngoingStat('CT', -7);
        emitOngoingStat('RO', -3);
        state.boss.power += 4;
        emitEvent(state, 'BOSS_POWER_UP', {
          groupId,
          phase: 'player_ongoing_tick',
          source: ongoingRef,
          target: { kind: 'enemy_hq' },
          amount: 4,
          cardId: o.cardId,
        });
        state.macro = applyAPDelta(state.macro, state.stats, { ms: 1, piE: 3 });
        break;
      case 'ar1_austral_plan':
        emitEvent(state, 'ONGOING_TRIGGERED', {
          groupId,
          phase: 'player_ongoing_tick',
          source: ongoingRef,
          cardId: o.cardId,
          targetId: o.instanceId,
        });
        emitOngoingStat('CT', 4);
        if (hasBcraNat) {
          emitOngoingStat('FS', -6);
        }
        break;
      case 'ar2_currency_board':
        emitEvent(state, 'ONGOING_TRIGGERED', {
          groupId,
          phase: 'player_ongoing_tick',
          source: ongoingRef,
          cardId: o.cardId,
          targetId: o.instanceId,
        });
        emitOngoingStat('CT', 6);
        emitOngoingStat('RO', -6);
        break;
      case 'gl_capital_control':
        emitEvent(state, 'ONGOING_TRIGGERED', {
          groupId,
          phase: 'player_ongoing_tick',
          source: ongoingRef,
          cardId: o.cardId,
          targetId: o.instanceId,
        });
        emitOngoingStat('FS', 5);
        emitOngoingStat('RO', -4);
        break;
      case 'intl_chile_float':
        emitEvent(state, 'ONGOING_TRIGGERED', {
          groupId,
          phase: 'player_ongoing_tick',
          source: ongoingRef,
          cardId: o.cardId,
          targetId: o.instanceId,
        });
        emitOngoingStat('CT', 4);
        emitOngoingStat('RO', 5);
        break;
      case 'intl_germany_rentenmark':
        emitEvent(state, 'ONGOING_TRIGGERED', {
          groupId,
          phase: 'player_ongoing_tick',
          source: ongoingRef,
          cardId: o.cardId,
          targetId: o.instanceId,
        });
        emitOngoingStat('CT', 5);
        emitOngoingStat('FS', 3);
        break;
      default:
        break;
    }
  }

  const playerMinionsSorted = [...state.playerMinions].sort(
    (a, b) => a.slotIndex - b.slotIndex,
  );
  for (const pm of playerMinionsSorted) {
    if (pm.cardId === 'ar2_corralito_gate') continue;
    const def = getCardDef(pm.cardId);
    const te = def.minionSpec?.turnEnd;
    if (!te) continue;

    const groupId = nextEventGroup(state);
    const pmRef: EventEntityRef = {
      kind: 'player_minion',
      instanceId: pm.instanceId,
      slotIndex: pm.slotIndex,
      cardId: pm.cardId,
      stat: pm.guardStat,
    };

    emitEvent(state, 'MINION_TRIGGERED', {
      groupId,
      phase: 'player_minion_tick',
      source: pmRef,
      cardId: pm.cardId,
      targetId: pm.instanceId,
    });

    if (te.statDeltas) {
      for (const k of STAT_KEYS) {
        const d = te.statDeltas[k] ?? 0;
        if (d !== 0) {
          state.stats[k] += d;
          emitEvent(state, 'STAT_CHANGE', {
            groupId,
            phase: 'player_minion_tick',
            source: pmRef,
            target: { kind: 'stat_statue', stat: k },
            stat: k,
            amount: d,
            cardId: pm.cardId,
          });
        }
      }
    }
    if (te.bossPowerDelta) {
      if (te.bossPowerDelta < 0) {
        damageBossPower(state, -te.bossPowerDelta, {
          groupId,
          phase: 'player_minion_tick',
          source: pmRef,
        });
      } else {
        state.boss.power += te.bossPowerDelta;
        emitEvent(state, 'BOSS_POWER_UP', {
          groupId,
          phase: 'player_minion_tick',
          source: pmRef,
          target: { kind: 'enemy_hq' },
          amount: te.bossPowerDelta,
          cardId: pm.cardId,
        });
      }
    }
    if (te.selfHealOverShield) {
      pm.hp += te.selfHealOverShield;
      emitEvent(state, 'SHIELD_FORTIFIED', {
        groupId,
        phase: 'player_minion_tick',
        source: pmRef,
        target: pmRef,
        cardId: pm.cardId,
        targetId: pm.instanceId,
        amount: te.selfHealOverShield,
      });
    }
    if (def.apDelta?.perTurn) {
      state.macro = applyAPDelta(state.macro, state.stats, def.apDelta.perTurn);
    }
  }

  // =========================================================================
  // STEP 4b: Enemy Ongoing & Enemy Minions (left-to-right)
  // =========================================================================
  const enemyMinionsSorted = [...state.enemyMinions].sort(
    (a, b) => a.slotIndex - b.slotIndex,
  );
  for (const em of enemyMinionsSorted) {
    if (em.cardId === 'ar2_corralito_gate') continue;
    const def = getCardDef(em.cardId);
    const te = def.minionSpec?.turnEnd;
    if (!te) continue;

    const emRef: EventEntityRef = {
      kind: 'enemy_minion',
      instanceId: em.instanceId,
      slotIndex: em.slotIndex,
      cardId: em.cardId,
    };

    if (te.damagePlayerStat) {
      for (const hit of te.damagePlayerStat) {
        const groupId = nextEventGroup(state);
        emitEvent(state, 'ENEMY_MINION_ATTACK', {
          groupId,
          phase: 'enemy_minion_attack',
          source: emRef,
          target: { kind: 'player_hq', stat: hit.stat },
          cameraCue: 'auto_tabletop',
          cardId: em.cardId,
          targetId: em.instanceId,
          stat: hit.stat,
          amount: hit.amount,
        });
        absorbPlayerDamage(state, hit.stat, hit.amount, {
          groupId,
          phase: 'enemy_minion_attack',
          source: emRef,
        });
      }
    }
    if (te.bossPowerDelta && te.bossPowerDelta > 0) {
      const groupId = nextEventGroup(state);
      state.boss.power += te.bossPowerDelta;
      emitEvent(state, 'BOSS_POWER_UP', {
        groupId,
        phase: 'enemy_minion_attack',
        source: emRef,
        target: { kind: 'enemy_hq' },
        amount: te.bossPowerDelta,
        cardId: em.cardId,
      });
    }
  }

  // =========================================================================
  // STEP 4c: Boss Attack
  // =========================================================================
  {
    const groupId = nextEventGroup(state);
    const bossDmg = getEffectiveBossDamage(state);
    const bossRef: EventEntityRef = { kind: 'enemy_hq' };
    emitEvent(state, 'BOSS_ATTACK', {
      groupId,
      phase: 'boss_attack',
      source: bossRef,
      target: { kind: 'player_hq', stat: state.boss.targetStat },
      cameraCue: 'auto_tabletop',
      stat: state.boss.targetStat,
      amount: bossDmg,
    });
    absorbPlayerDamage(state, state.boss.targetStat, bossDmg, {
      groupId,
      phase: 'boss_attack',
      source: bossRef,
    });
  }

  // =========================================================================
  // STEP 4d: Impossible Trinity End-of-Turn Escalation (Sharpened V3 Penalties)
  // =========================================================================
  if (isTrinityBreached(state.trinity)) {
    state.trinityBreachStreak += 1;
    const streak = state.trinityBreachStreak;
    const groupId = nextEventGroup(state);
    const trinityRef: EventEntityRef = { kind: 'trinity_plaque' };

    if (streak === 1) {
      emitEvent(state, 'TRINITY_WARN_PULSE', {
        groupId,
        phase: 'trinity_escalation',
        source: trinityRef,
        cameraCue: 'trinity_focus',
        streak: 1,
      });
      state.stats.FS -= 10;
      state.boss.power += 6;
      emitEvent(state, 'STAT_CHANGE', {
        groupId,
        phase: 'trinity_escalation',
        source: trinityRef,
        target: { kind: 'stat_statue', stat: 'FS' },
        cameraCue: 'statue_closeup',
        stat: 'FS',
        amount: -10,
        detail: 'trinity_breach_l1',
      });
      emitEvent(state, 'BOSS_POWER_UP', {
        groupId,
        phase: 'trinity_escalation',
        source: trinityRef,
        target: { kind: 'enemy_hq' },
        amount: 6,
        detail: 'trinity_breach_l1',
      });
      if (!state.trinityCurseInjectedThisTurn) {
        const curseId: CurseCardId = state.playerOngoing.some(
          (o) => o.cardId === 'ar1_bcra_nationalize',
        )
          ? 'curse_black_fx'
          : 'curse_capital_flight';
        if (!hasCurseImmunity(state, curseId)) {
          state.discardPile.push(curseId);
          emitEvent(state, 'CURSE_INJECTED', {
            groupId,
            phase: 'trinity_escalation',
            source: trinityRef,
            target: { kind: 'hand_card', cardId: curseId },
            cardId: curseId,
            detail: 'discard',
          });
        }
      }
    } else if (streak === 2) {
      emitEvent(state, 'TRINITY_CRACK_SHOCK', {
        groupId,
        phase: 'trinity_escalation',
        source: trinityRef,
        cameraCue: 'trinity_focus',
        streak: 2,
      });
      state.stats.FS -= 18;
      state.stats.CT -= 8;
      state.boss.power += 12;
      emitEvent(state, 'STAT_CHANGE', {
        groupId,
        phase: 'trinity_escalation',
        source: trinityRef,
        target: { kind: 'stat_statue', stat: 'FS' },
        cameraCue: 'statue_closeup',
        stat: 'FS',
        amount: -18,
        detail: 'trinity_breach_l2',
      });
      emitEvent(state, 'STAT_CHANGE', {
        groupId,
        phase: 'trinity_escalation',
        source: trinityRef,
        target: { kind: 'stat_statue', stat: 'CT' },
        cameraCue: 'statue_closeup',
        stat: 'CT',
        amount: -8,
        detail: 'trinity_breach_l2',
      });
      emitEvent(state, 'BOSS_POWER_UP', {
        groupId,
        phase: 'trinity_escalation',
        source: trinityRef,
        target: { kind: 'enemy_hq' },
        amount: 12,
        detail: 'trinity_breach_l2',
      });
      spawnEnemyMinion(state, 'em_speculative_attack', {
        groupId,
        phase: 'trinity_escalation',
        source: trinityRef,
      });
      if (!hasCurseImmunity(state, 'curse_capital_flight')) {
        state.discardPile.push('curse_capital_flight');
        emitEvent(state, 'CURSE_INJECTED', {
          groupId,
          phase: 'trinity_escalation',
          source: trinityRef,
          target: { kind: 'hand_card', cardId: 'curse_capital_flight' },
          cardId: 'curse_capital_flight',
          detail: 'discard',
        });
      }
    } else {
      // streak >= 3: TRINITY SHATTER
      emitEvent(state, 'TRINITY_SHATTER', {
        groupId,
        phase: 'trinity_escalation',
        source: trinityRef,
        cameraCue: 'trinity_focus',
        streak: 3,
      });
      state.stats.FS -= 24;
      state.stats.CT -= 18;
      state.boss.power += 16;
      emitEvent(state, 'STAT_CHANGE', {
        groupId,
        phase: 'trinity_escalation',
        source: trinityRef,
        target: { kind: 'stat_statue', stat: 'FS' },
        cameraCue: 'statue_closeup',
        stat: 'FS',
        amount: -24,
        detail: 'trinity_shatter',
      });
      emitEvent(state, 'STAT_CHANGE', {
        groupId,
        phase: 'trinity_escalation',
        source: trinityRef,
        target: { kind: 'stat_statue', stat: 'CT' },
        cameraCue: 'statue_closeup',
        stat: 'CT',
        amount: -18,
        detail: 'trinity_shatter',
      });
      emitEvent(state, 'BOSS_POWER_UP', {
        groupId,
        phase: 'trinity_escalation',
        source: trinityRef,
        target: { kind: 'enemy_hq' },
        amount: 16,
        detail: 'trinity_shatter',
      });

      const fixedRegimes = state.playerOngoing.filter(
        (o) => o.tags.includes('fixed_fx') || o.trinitySet?.fixedFX === true,
      );
      for (const r of fixedRegimes) {
        removePlayerOngoingById(state, r.instanceId, {
          groupId,
          phase: 'trinity_escalation',
          source: trinityRef,
        });
      }
      state.trinity.fixedFX = false;
      state.trinityBreachStreak = 0;
    }
  } else {
    state.trinityBreachStreak = 0;
  }

  // =========================================================================
  // STEP 5: RESOLUTION_CHECK (Dual Pressure: Stat Collapse OR Crisis Uncontrolled!)
  // =========================================================================
  for (const k of STAT_KEYS) {
    if (state.stats[k] > 100) state.stats[k] = 100;
  }

  state.macro = syncMacroWithStats(state.macro, state.stats, ARGENTINA_MAPPER);
  pushHistorySnapshot(state, state.subturn);

  // 5a. Defeat on any vital statue <= 0
  const deadStat = STAT_KEYS.find((k) => state.stats[k] <= 0);
  if (deadStat) {
    const groupId = nextEventGroup(state);
    state.outcome = 'defeat';
    state.defeatReason = deadStat;
    state.defeatDetail =
      deadStat === 'CT'
        ? {
            en: 'Currency Trust (CT) collapsed to 0 — hyperinflation destroyed domestic monetary order.',
            zh: '通胀控制（CT）跌穿归零，恶性通胀彻底摧毁本币体系。',
          }
        : deadStat === 'FS'
          ? {
              en: 'Financial Stability (FS) collapsed to 0 — systemic bank run exhausted all reserves.',
              zh: '金融稳定（FS）跌穿归零，挤兑海啸彻底击穿银行准备金。',
            }
          : {
              en: 'Real Output (RO) collapsed to 0 — severe depression forced policy collapse.',
              zh: '实体产出（RO）跌穿归零，深度大萧条迫使宏观政策全面中断。',
            };
    state.phase = 'OUTCOME';
    emitEvent(state, 'OUTCOME_REACHED', {
      groupId,
      phase: 'resolution',
      target: { kind: 'stat_statue', stat: deadStat },
      cameraCue: 'statue_closeup',
      outcome: 'defeat',
      stat: deadStat,
      defeatReason: deadStat,
      detail: 'stat_collapse',
    });
    refreshDerivedPreviews(state);
    return state;
  }

  // 5b. Final subturn verdict: Clean Victory vs. Pyrrhic Victory vs. TRUE FAILURE (Crisis Uncontrolled!)
  if (state.subturn === 3) {
    const groupId = nextEventGroup(state);
    if (state.boss.power > state.boss.maxControlP) {
      state.outcome = 'defeat';
      state.defeatReason = 'CRISIS_UNCONTROLLED';
      state.defeatDetail = {
        en: `Crisis Uncontrolled! Final Crisis Pressure (${state.boss.power}) exceeded the Collapse Red Line (${state.boss.maxControlP}). Surviving pillar stats alone cannot contain a runaway monetary crisis.`,
        zh: `危机全面失控！终局危机压力（${state.boss.power}）突破失控崩溃红线（${state.boss.maxControlP}），放任危机扩散导致宏观体系崩盘。`,
      };
      state.phase = 'OUTCOME';
      emitEvent(state, 'OUTCOME_REACHED', {
        groupId,
        phase: 'resolution',
        source: { kind: 'enemy_hq' },
        cameraCue: 'boss_loom',
        outcome: 'defeat',
        defeatReason: 'CRISIS_UNCONTROLLED',
        amount: state.boss.power,
        detail: 'crisis_uncontrolled',
      });
      refreshDerivedPreviews(state);
      return state;
    }

    state.outcome =
      state.boss.power <= state.boss.targetP ? 'clean_victory' : 'pyrrhic_victory';
    state.phase = 'OUTCOME';
    emitEvent(state, 'OUTCOME_REACHED', {
      groupId,
      phase: 'resolution',
      outcome: state.outcome,
      amount: state.boss.power,
    });
    refreshDerivedPreviews(state);
    return state;
  }

  // Otherwise advance to next subturn and execute Step 1 TURN_START
  state.subturn = (state.subturn + 1) as SubturnNumber;
  runTurnStart(state);
  return state;
}

/**
 * Computes exact R8 Phase 1 -> Phase 2 preview (Option 1 Historical Reset vs. Option 2 Carry-Over).
 */
export function computeCarryOverPreview(stage1EndState: GameState): CarryOverPreview {
  const s2Cfg = ARGENTINA_STAGES[2];

  const minionBonuses: Stats = {
    CT: 5 * stage1EndState.playerMinions.filter((m) => m.guardStat === 'CT').length,
    FS: 5 * stage1EndState.playerMinions.filter((m) => m.guardStat === 'FS').length,
    RO: 5 * stage1EndState.playerMinions.filter((m) => m.guardStat === 'RO').length,
  };

  const carriedStats: Stats = {
    CT: Math.min(100, Math.max(15, stage1EndState.stats.CT) + minionBonuses.CT),
    FS: Math.min(100, Math.max(15, stage1EndState.stats.FS) + minionBonuses.FS),
    RO: Math.min(100, Math.max(15, stage1EndState.stats.RO) + minionBonuses.RO),
  };

  const bossCarryPenalty =
    stage1EndState.outcome === 'pyrrhic_victory'
      ? Math.min(10, Math.ceil((stage1EndState.boss.power - stage1EndState.boss.targetP) / 2))
      : 0;
  const carriedBossPower = s2Cfg.boss.power + bossCarryPenalty;

  const carriedCurses: CurseCardId[] = [
    ...stage1EndState.drawPile,
    ...stage1EndState.discardPile,
    ...stage1EndState.hand.map((c) => c.cardId),
  ].filter(isCurseCardId);

  const retainedRegimes = stage1EndState.playerOngoing.map((o) => ({ ...o }));
  const carriedTrinity: TrinityFlags = {
    fixedFX: retainedRegimes.some((o) => o.trinitySet?.fixedFX === true),
    freeCapital: !retainedRegimes.some((o) => o.trinitySet?.freeCapital === false),
    independentMP: retainedRegimes.some((o) => o.trinitySet?.independentMP === true),
  };

  return {
    option1HistoricalReset: {
      stats: { ...s2Cfg.initialStats },
      bossPower: s2Cfg.boss.power,
      retainedRegimes: [],
      carriedCurses: [],
    },
    option2CarryOver: {
      stats: carriedStats,
      minionBonuses,
      bossPower: carriedBossPower,
      bossCarryPenalty,
      retainedRegimes,
      needsRegimeSelection: retainedRegimes.length >= MAX_ONGOING_SLOTS,
      carriedCurses,
      carriedTrinity,
    },
  };
}

/**
 * Executes the R8 Stage 1 -> Stage 2 transition (Historical Reset or Carry-Over).
 */
export function transitionToStage2(
  stage1EndState: GameState,
  choice: TransitionChoice,
  modeOverride?: GameMode,
): GameState {
  const mode = modeOverride ?? stage1EndState.mode;
  if (choice.type === 'historical_reset') {
    return createInitialState(2, mode, stage1EndState.rngSeed);
  }

  const preview = computeCarryOverPreview(stage1EndState);
  const s2Cfg = ARGENTINA_STAGES[2];
  const opt2 = preview.option2CarryOver;

  let keptRegimes = opt2.retainedRegimes;
  if (keptRegimes.length >= MAX_ONGOING_SLOTS) {
    if (choice.keepOngoingInstanceIds && choice.keepOngoingInstanceIds.length > 0) {
      keptRegimes = keptRegimes
        .filter((o) => choice.keepOngoingInstanceIds!.includes(o.instanceId))
        .slice(0, 2);
    } else {
      keptRegimes = keptRegimes.slice(0, 2);
    }
  }
  keptRegimes = keptRegimes.map((o, idx) => ({
    ...o,
    tags: [...o.tags],
    forbidTags: [...o.forbidTags],
    slotIndex: idx,
  }));

  const carriedTrinity: TrinityFlags = {
    fixedFX: keptRegimes.some((o) => o.trinitySet?.fixedFX === true),
    freeCapital: !keptRegimes.some((o) => o.trinitySet?.freeCapital === false),
    independentMP: keptRegimes.some((o) => o.trinitySet?.independentMP === true),
  };

  const deckPool: CatalogCardId[] = [...s2Cfg.freeDeckBase, ...opt2.carriedCurses];
  const shuffled = shuffleDeterministic(deckPool, stage1EndState.rngSeed);

  const stats: Stats = { ...opt2.stats };
  const macro = createInitialMacroState(2, stats, ARGENTINA_MAPPER);

  const state: GameState = {
    stage: 2,
    subturn: 1,
    mode,
    phase: 'PLAYER_ACTION',
    outcome: 'ongoing',
    stats,
    boss: {
      ...s2Cfg.boss,
      power: opt2.bossPower,
      nextTurnPIncrease: s2Cfg.subturns[1].bossPowerIncrease,
      nextTurnSpawnId: s2Cfg.subturns[1].spawnEnemyId,
    },
    trinity: carriedTrinity,
    trinityBreachStreak: 0,
    trinityCurseInjectedThisTurn: false,
    tempFreeCapitalRestoredNextTurn: false,
    minionPlaysLeft: 1,
    policyPlaysLeft: 3,
    hand: [],
    drawPile: shuffled.items,
    discardPile: [],
    exhaustPile: [],
    playerMinions: [],
    enemyMinions: [],
    playerOngoing: keptRegimes,
    enemyOngoing: [],
    macro,
    historyTrace: [],
    lastEvents: [],
    eventSeq: stage1EndState.eventSeq,
    eventGroupSeq: stage1EndState.eventGroupSeq,
    uidCounter: stage1EndState.uidCounter,
    rngSeed: shuffled.nextSeed,
    routeBranch: 'A',
    turnHeadline: s2Cfg.subturns[0].headline,
    turnYearLabel: s2Cfg.subturns[0].yearLabel,
    enemyNextAction: stage1EndState.enemyNextAction,
    tutorialHint: null,
  };

  pushHistorySnapshot(state, 0);
  runTurnStart(state);
  return state;
}

/**
 * Helper to jump cleanly to any Stage 1/2 subturn in Historical Mode.
 */
export function buildDemoJumpState(
  stage: StageNumber,
  subturn: SubturnNumber,
  route: 'A' | 'B' = 'A',
): GameState {
  let state = createInitialState(stage, 'historical');

  const playByCardId = (
    cardId: CatalogCardId,
    targets?: PlayTargetSelection,
  ): void => {
    const inst = state.hand.find((c) => c.cardId === cardId);
    if (!inst) return;
    state = applyPlayCard(state, inst.uid, targets);
  };

  const findEnemyId = (cardId: EnemyMinionCardId): string | undefined =>
    state.enemyMinions.find((m) => m.cardId === cardId)?.instanceId;

  const findShieldId = (cardId: CardId): string | undefined =>
    state.playerMinions.find((m) => m.cardId === cardId)?.instanceId;

  if (stage === 1) {
    if (subturn >= 2) {
      playByCardId('ar1_bcra_nationalize');
      playByCardId('gl_deficit_print', {
        enemyTargetId: findEnemyId('em_fiscal_deficit'),
      });
      playByCardId('ar1_price_commission');
      state = applyEndTurn(state);
    }
    if (subturn >= 3) {
      playByCardId('ar1_austral_plan');
      playByCardId('ar1_rodrigazo_adjust');
      playByCardId('intl_brazil_urv');
      state = applyEndTurn(state);
    }
  } else {
    if (subturn >= 2) {
      playByCardId('ar2_currency_board');
      playByCardId('gl_reserve_pool');
      playByCardId('ar2_imf_blindaje', {
        shieldTargetId: findShieldId('gl_reserve_pool'),
      });
      state = applyEndTurn(state);
    }
    if (subturn >= 3) {
      if (route === 'B') {
        playByCardId('intl_chile_float');
        playByCardId('intl_sweden_securum');
        playByCardId('gl_debt_restructure', {
          enemyTargetId: findEnemyId('em_sovereign_debt'),
        });
      } else {
        playByCardId('ar2_patacones');
        playByCardId('gl_fx_intervene', {
          enemyTargetId: findEnemyId('em_bank_run_mob'),
          shieldTargetId: findShieldId('gl_reserve_pool'),
        });
        playByCardId('gl_debt_restructure', {
          enemyTargetId: findEnemyId('em_sovereign_debt'),
        });
      }
      state = applyEndTurn(state);
    }
  }

  return state;
}

/**
 * Pure deterministic reducer for all game actions.
 */
export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'INIT_STAGE':
      return createInitialState(action.stage, action.mode, action.seed);

    case 'PLAY_CARD':
      return applyPlayCard(state, action.cardUid, action.targets);

    case 'END_TURN':
      return applyEndTurn(state);

    case 'TRANSITION_TO_STAGE_2':
      return transitionToStage2(state, action.choice);

    case 'SET_MODE': {
      const next = cloneState(state);
      next.mode = action.mode;
      refreshDerivedPreviews(next);
      return next;
    }

    case 'JUMP_DEMO_POINT':
      return buildDemoJumpState(action.stage, action.subturn, action.route ?? 'A');

    default:
      return state;
  }
}
