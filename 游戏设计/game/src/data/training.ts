import {
  computeEnemyNextAction,
  createInitialState,
  resolvePracticeCombat,
} from '../engine/reducer';
import { CARD_CATALOG } from '../engine/cards';
import type {
  BilingualText,
  CatalogCardId,
  EnemyMinionCardId,
  GameEvent,
  GameState,
  StatKey,
  Stats,
} from '../engine/types';

// =============================================================================
// NEW CONTINUOUS 4-TURN FIELD TUTORIAL (DRIVEN 100% BY LIVE `gameReducer`)
// =============================================================================

export type TutorialTurn = 1 | 2 | 3 | 4;

export const TUTORIAL_TOTAL_TURNS = 4;
export const TUTORIAL_TARGET_P = 20;
export const TUTORIAL_MAX_CONTROL_P = 30;
export const TUTORIAL_INITIAL_P = 32;
export const TUTORIAL_BOSS_P_RAMPS: readonly number[] = [0, 16, 18, 20];
export const TUTORIAL_INITIAL_STATS: Stats = { CT: 55, FS: 55, RO: 55 };

/**
 * Deterministic 4-turn enemy waves covering:
 * - T1: Single concrete enemy card (`em_credit_downgrade`, 12 HP) for clean one-shot targeting + kill bonus demo
 * - T2: Single curse-injecting enemy (`em_flight_wave`, 14 HP) while practicing CT / FS / RO statue costs
 * - T3: Clean single enemy (`em_credit_downgrade`, 12 HP) while learning 10-card limit, shredder & multi-turn policies
 * - T4: Final 2-card reckoning wave whose kill bonuses combine with 2/2 project detonation for a crisp clean victory
 */
export const TUTORIAL_WAVES: readonly (readonly EnemyMinionCardId[])[] = [
  ['em_credit_downgrade'],
  ['em_flight_wave'],
  ['em_credit_downgrade'],
  ['em_vulture_fund', 'em_credit_downgrade'],
];

/** Turn 1 opening hand: targeted policy strikers, a shield unit, and CT-cost support cards. */
export const TUTORIAL_T1_HAND: readonly CatalogCardId[] = [
  'gl_fiscal_austerity', // RO -9, 13 dmg / P -10
  'gl_rate_hike', // RO -8, 10 dmg / P -8
  'gl_reserve_pool', // Unit, RO -6, FS 20 shield + retaliate
  'gl_ela_window', // CT -6, FS +10 / shield +12
  'gl_debt_restructure', // CT -6, 8 dmg / P -6, FS +4
];

/**
 * Ordered draw pile consumed 5 cards per turn by `runTurnStart` in random-mode deck order:
 * - T2 draw (5): showcases CT-cost, FS-cost, and RO-cost cards across all 3 statues
 * - T3 draw (5): brings multi-turn policy cards (2-step project + flat ongoing regime) + hold-penalty curse
 *                (duplicate curse is automatically skipped by `drawOneFromDeck` if T2 enemy already injected it)
 *                plus overflow buffer cards at the tail so retaining >= 6 cards demonstrates real 10-card overflow
 * - T4 draw (5): project accelerators (`gl_forward_guidance`, `intl_germany_dm_reform`) & payoff finishers
 */
export const TUTORIAL_DRAW_ORDER: readonly CatalogCardId[] = [
  // T2 draw batch (5)
  'gl_deficit_print', // CT -8, 10 dmg + reclaim RO
  'gl_fx_intervene', // FS -8, 12 dmg / P -7 + fortify shield
  'intl_brazil_urv', // FS -6, CT +10, P -5
  'ar1_price_commission', // Unit, RO -6, CT 16 shield + retaliate
  'gl_tax_bureau', // Unit, RO -8, auto strike 8
  // T3 draw batch (5) — core multi-turn cards come first so >10-card overflow drops tail buffers, never key lesson cards
  'intl_germany_rentenmark', // RO -8, 2-step project: turn-end CT +4; 2/2 clears curses, 10 ALL dmg, P -14
  'gl_capital_control', // RO -6, ongoing regime: blocks curses, halves pierce, turn-end FS +4 / RO -3
  'ar1_austral_plan', // RO -6, 2-step project: turn-end CT +4; 2/2 CT +12, P -12
  'curse_capital_flight', // CT -6, hold-penalty curse (skipped if already injected by em_flight_wave)
  'gl_price_control', // RO -4, overflow buffer / shred fodder 1
  'intl_swiss_ela', // CT -6, overflow buffer 2 (absorbs the skip when curse was already injected)
  // T4 draw batch (5) — guaranteed to arrive on Turn 4 after T3 overflow
  'gl_forward_guidance', // 0 cost, advance active project +1 step & next policy 50% off
  'gl_zero_deficit_anchor', // RO -8, scales with project steps + kill refunds 1 policy action
  'ar1_rodrigazo_adjust', // CT -10, sweeps all enemies for 10 dmg (triggers huge overkill + kill bonuses!)
  'intl_germany_dm_reform', // FS -8, advance all active projects +1
  'ar1_indep_charter_draft', // RO -8, 12 dmg / P -8
  'intl_chile_copper_fund', // RO -6, fallback compounding ongoing regime
];

export interface TutorialTurnTracker {
  playedCardsThisTurn: CatalogCardId[];
  shreddedThisTurn: number;
  shreddedTotal: number;
  playedOngoingTotal: number;
  costStatsUsedThisTurn: StatKey[];
}

export function createEmptyTurnTracker(prev?: TutorialTurnTracker): TutorialTurnTracker {
  return {
    playedCardsThisTurn: [],
    shreddedThisTurn: 0,
    shreddedTotal: prev?.shreddedTotal ?? 0,
    playedOngoingTotal: prev?.playedOngoingTotal ?? 0,
    costStatsUsedThisTurn: [],
  };
}

export interface TutorialObjectiveItem {
  id: string;
  done: boolean;
  zh: string;
  en: string;
}

export function getTutorialTurnObjectives(
  turn: TutorialTurn,
  state: GameState,
  tracker: TutorialTurnTracker,
): TutorialObjectiveItem[] {
  if (turn === 1) {
    const playedAny = tracker.playedCardsThisTurn.length > 0;
    const deployedShield = state.playerMinions.length > 0;
    return [
      {
        id: 't1_play',
        done: playedAny,
        zh: '打出一张指向敌方牌或压力钟的政策牌',
        en: 'Play a policy targeting an enemy card or the pressure clock',
      },
      {
        id: 't1_unit',
        done: deployedShield,
        zh: '（可选）消耗蓝灯部署「准备金池」护盾',
        en: '(Optional) Spend the blue lamp to deploy Reserve Pool',
      },
      {
        id: 't1_settle',
        done: false,
        zh: '拉动右侧结算刀闸（或按 E）进入第 2 回合',
        en: 'Pull the right switch (or press E) to enter Turn 2',
      },
    ];
  }
  if (turn === 2) {
    const distinctCosts = new Set(tracker.costStatsUsedThisTurn).size;
    return [
      {
        id: 't2_costs',
        done: distinctCosts >= 2,
        zh: `打出消耗不同指标雕像的卡牌（已体验 ${Math.min(distinctCosts, 2)}/2 种）`,
        en: `Play cards costing different statues (${Math.min(distinctCosts, 2)}/2 tried)`,
      },
      {
        id: 't2_settle',
        done: false,
        zh: '观察雕像滚轮与手牌数量，拉闸进入第 3 回合',
        en: 'Watch the statue dials and pull the switch for Turn 3',
      },
    ];
  }
  if (turn === 3) {
    const shredded = tracker.shreddedThisTurn > 0 || tracker.shreddedTotal > 0;
    const hasOngoing = state.playerOngoing.length > 0 || tracker.playedOngoingTotal > 0;
    const hasCurseInHand = state.hand.some((c) => CARD_CATALOG[c.cardId]?.category === 'curse');
    return [
      {
        id: 't3_shred',
        done: shredded,
        zh: '点击右翼碎纸机（或按 D）粉碎 1 张多余普通手牌',
        en: 'Click the right shredder (or press D) to shred 1 spare card',
      },
      {
        id: 't3_ongoing',
        done: hasOngoing,
        zh: '打出一张多回合政策卡（如地租马克/资本管制）入驻中央 5 槽',
        en: 'Play a multi-turn regime/project card into the 5 center slots',
      },
      ...(hasCurseInHand
        ? [
            {
              id: 't3_curse',
              done: false,
              zh: '打出黑色负面牌将其清除（碎纸机无法粉碎负面牌）',
              en: 'Play the dark hold-penalty card to purge it (cannot be shredded)',
            },
          ]
        : []),
      {
        id: 't3_settle',
        done: false,
        zh: '拉闸结算，观察多回合持续生效与工程推进',
        en: 'Pull the switch to see ongoing effects and project progress',
      },
    ];
  }
  return [
    {
      id: 't4_finish',
      done: state.boss.power <= TUTORIAL_TARGET_P,
      zh: `将危机压力压至 ${TUTORIAL_TARGET_P} 及以下（或清零提前胜出），当前 P = ${Math.max(0, state.boss.power)}`,
      en: `Bring Crisis Pressure to ${TUTORIAL_TARGET_P} or below (0 wins early) · Now P = ${Math.max(0, state.boss.power)}`,
    },
    {
      id: 't4_settle',
      done: false,
      zh: '确保三项指标大于 0，拉下刀闸完成实战教学',
      en: 'Keep all 3 gauges above 0 and pull the switch to finish',
    },
  ];
}

export function getSuggestedTutorialCards(
  turn: TutorialTurn,
  state: GameState,
  tracker: TutorialTurnTracker,
): CatalogCardId[] {
  const inHand = new Set(state.hand.map((c) => c.cardId));
  const pick = (ids: CatalogCardId[]) => ids.filter((id) => inHand.has(id));
  if (turn === 1) {
    if (tracker.playedCardsThisTurn.length === 0) {
      return pick(['gl_fiscal_austerity', 'gl_rate_hike']);
    }
    return pick(['gl_reserve_pool']);
  }
  if (turn === 2) {
    const used = new Set(tracker.costStatsUsedThisTurn);
    const out: CatalogCardId[] = [];
    if (!used.has('CT')) out.push(...pick(['gl_deficit_print', 'gl_ela_window', 'gl_debt_restructure']));
    if (!used.has('FS')) out.push(...pick(['gl_fx_intervene', 'intl_brazil_urv']));
    if (!used.has('RO')) out.push(...pick(['ar1_price_commission', 'gl_rate_hike', 'gl_tax_bureau']));
    return out.slice(0, 3);
  }
  if (turn === 3) {
    const out: CatalogCardId[] = [];
    if (state.playerOngoing.length === 0) {
      out.push(...pick(['intl_germany_rentenmark', 'gl_capital_control', 'ar1_austral_plan']));
    }
    out.push(...pick(['curse_capital_flight']));
    return out;
  }
  return pick([
    'gl_forward_guidance',
    'gl_zero_deficit_anchor',
    'ar1_rodrigazo_adjust',
    'intl_germany_dm_reform',
    'ar1_indep_charter_draft',
    'intl_brazil_urv',
  ]);
}

/**
 * Builds the live 4-turn continuous tutorial match state driven by the real `gameReducer`.
 * Runs in `'random'` mode so all production rules apply identically:
 * - No artificial tutorial Boss flat attack (`baseFactor = 0`)
 * - Real 5-slot shared player board (units + ongoing regimes + 2-step projects)
 * - Real 10-card hand limit with dealer overflow drop animation
 * - Real right-wing shredder (`DISCARD_CARD`) and chronological cascade `UNDO_PLAYED_POLICY`
 * - Real early P=0 shatter victory and final-turn P <= targetP / maxControlP evaluation
 */
export function createTutorialMatchState(): GameState {
  const base = createInitialState(1, 'random', 20260401, 'argentina', {
    totalStages: 1,
    stageTurnCounts: [TUTORIAL_TOTAL_TURNS],
  });
  let uid = Math.max(100, base.uidCounter);
  const nextId = (prefix: string) => `${prefix}_${++uid}`;

  const hand = TUTORIAL_T1_HAND.map((cardId) => ({ uid: nextId('tut_card'), cardId }));
  const openingEnemyId = TUTORIAL_WAVES[0][0];
  const openingDef = CARD_CATALOG[openingEnemyId];
  const openingEnemies = [
    {
      instanceId: nextId('tut_em'),
      cardId: openingEnemyId,
      side: 'enemy' as const,
      name: openingDef.name,
      hp: openingDef.minionSpec!.hp,
      baseMaxHp: openingDef.minionSpec!.hp,
      slotIndex: 2,
      tags: [...openingDef.tags],
      enemyRole: openingDef.minionSpec!.enemyRole,
    },
  ];

  const state: GameState = {
    ...base,
    stats: { ...TUTORIAL_INITIAL_STATS },
    turnStartStats: { ...TUTORIAL_INITIAL_STATS },
    turnPlayerStatCons: { CT: 0, FS: 0, RO: 0 },
    turnPlayerStatGains: { CT: 0, FS: 0, RO: 0 },
    stagedPolicyCards: [],
    turnPlayedActions: [],
    turnUndoablePlayIds: [],
    turnDiscards: [],
    turnWards: undefined,
    boss: {
      ...base.boss,
      power: TUTORIAL_INITIAL_P,
      targetP: TUTORIAL_TARGET_P,
      maxControlP: TUTORIAL_MAX_CONTROL_P,
      nextTurnPIncrease: TUTORIAL_BOSS_P_RAMPS[1],
      nextTurnSpawnId: TUTORIAL_WAVES[1][0],
    },
    minionPlaysLeft: 1,
    policyPlaysLeft: 3,
    hand,
    drawPile: [...TUTORIAL_DRAW_ORDER],
    discardPile: [],
    exhaustPile: [],
    enemyMinions: openingEnemies,
    playerMinions: [],
    playerOngoing: [],
    enemyOngoing: [],
    completedProjectTags: [],
    completedProjectIds: [],
    randomEnemyWaves: TUTORIAL_WAVES.map((wave) => [...wave]),
    tutorialBossPowerRamps: [...TUTORIAL_BOSS_P_RAMPS],
    lockEarlyCrisisShatterUntilTurn: TUTORIAL_TOTAL_TURNS,
    turnDeal: { uids: hand.map((h) => h.uid), overflow: [] },
    turnHeadline: { zh: '实战教学 · 初识危机', en: 'Field Tutorial · First Crisis' },
    turnYearLabel: 'T1 / 4',
    uidCounter: uid,
    lastEvents: [],
    eventSeq: 0,
    eventGroupSeq: 0,
    turnBaseSnapshot: null,
  };

  state.enemyNextAction = computeEnemyNextAction(state);
  state.nextEnemyWavePreview = state.enemyNextAction.nextEnemyWave ?? [];

  const { turnBaseSnapshot: _unused, ...snapshot } = structuredClone(state);
  state.turnBaseSnapshot = snapshot;
  return state;
}

// =============================================================================
// LEGACY PRACTICE EXPORTS (Kept for CardLibrary & edgeCases/blindClicker tests)
// =============================================================================

export type TrainingLesson = 1 | 2 | 3;
export type TrainingId =
  | 'practice_guidance'
  | 'practice_relief'
  | 'practice_hike'
  | 'practice_credit'
  | 'practice_reserves'
  | 'practice_flight';

export interface TrainingCard {
  id: TrainingId;
  lesson: TrainingLesson;
  kind: 'policy' | 'unit' | 'curse';
  name: BilingualText;
  cost: Partial<Stats>;
  effect: BilingualText;
  artPath: string;
  gain?: Partial<Stats>;
  guard?: Partial<Stats>;
  pressureCut?: number;
  retain?: { FS: number; pressure: number };
}

// Only the artwork is shared with the campaign. Practice IDs cannot enter a campaign deck.
export const TRAINING_CARDS: readonly TrainingCard[] = [
  {
    id: 'practice_guidance',
    lesson: 1,
    kind: 'policy',
    name: { zh: '稳价指引', en: 'Price Guidance' },
    artPath: CARD_CATALOG.ar1_indep_charter_draft.artPath,
    cost: {},
    gain: { CT: 6 },
    effect: { zh: '通胀控制（CT）+6', en: 'Inflation Control (CT) +6' },
  },
  {
    id: 'practice_relief',
    lesson: 1,
    kind: 'policy',
    name: { zh: '短期补贴', en: 'Price Relief' },
    artPath: CARD_CATALOG.gl_price_control.artPath,
    cost: { CT: 4 },
    guard: { CT: 8 },
    effect: { zh: '抵挡本回合 8 点 CT 扣减', en: 'Block 8 CT loss this turn' },
  },
  {
    id: 'practice_hike',
    lesson: 2,
    kind: 'policy',
    name: { zh: '小幅加息', en: 'Rate Increase' },
    artPath: CARD_CATALOG.gl_rate_hike.artPath,
    cost: { RO: 10 },
    gain: { CT: 8 },
    pressureCut: 6,
    effect: {
      zh: '通胀控制（CT）+8（第 3 局同时使 P -6）',
      en: 'Inflation Control (CT) +8 (also P -6 in Game 3)',
    },
  },
  {
    id: 'practice_credit',
    lesson: 2,
    kind: 'policy',
    name: { zh: '定向信贷', en: 'Targeted Credit' },
    artPath: CARD_CATALOG.gl_ela_window.artPath,
    cost: { CT: 3 },
    gain: { RO: 6 },
    effect: { zh: '实体产出（RO）+6', en: 'Real Output (RO) +6' },
  },
  {
    id: 'practice_reserves',
    lesson: 3,
    kind: 'unit',
    name: { zh: '应急准备金', en: 'Reserve Vault' },
    artPath: CARD_CATALOG.gl_reserve_pool.artPath,
    cost: { RO: 8 },
    guard: { FS: 20 },
    effect: { zh: '部署 20 点 FS 护盾，抵挡 FS 扣减', en: 'Deploy a 20 HP shield blocking FS loss' },
  },
  {
    id: 'practice_flight',
    lesson: 3,
    kind: 'curse',
    name: { zh: '资本外逃', en: 'Capital Flight' },
    artPath: CARD_CATALOG.curse_capital_flight.artPath,
    cost: { CT: 6 },
    retain: { FS: 10, pressure: 6 },
    effect: {
      zh: '留在手牌，回合末无视护盾 FS -10、P +6；打出即移出本局',
      en: 'If held: Turn End FS -10 (bypasses shields), P +6; play to remove',
    },
  },
];

interface Exercise {
  title: BilingualText;
  brief: BilingualText;
  attack: BilingualText;
  stats: Partial<Stats>;
  target: StatKey;
  enemy: EnemyMinionCardId;
  openingPressure: number;
  hand: TrainingId[];
}

export const TRAINING_LESSONS: Record<TrainingLesson, Exercise> = {
  1: {
    title: { zh: '稳住物价', en: 'Stabilize Prices' },
    brief: {
      zh: '通胀控制（CT）反映稳住物价的能力。出牌直接扣减对应指标，回合末还需承受冲击。请确保结算后 CT 大于 0。',
      en: 'Inflation Control (CT) measures price stability. Card costs are deducted from your indicators before end-of-turn impacts. Keep CT above 0.',
    },
    attack: { zh: '物价上涨', en: 'Price Surge' },
    stats: { CT: 12 },
    target: 'CT',
    enemy: 'em_wage_price_spiral',
    openingPressure: 6,
    hand: ['practice_guidance', 'practice_relief'],
  },
  2: {
    title: { zh: '兼顾产出', en: 'Protect Production' },
    brief: {
      zh: '实体产出（RO）反映生产与就业水平。加息有助于稳住物价，但会消耗产出。普通牌的费用不可使任一指标降至 0 或以下。',
      en: 'Real Output (RO) tracks production and jobs. Raising rates stabilizes prices at the cost of output. Ordinary card costs cannot take any indicator to 0 or below.',
    },
    attack: { zh: '通胀反弹', en: 'Inflation Rebound' },
    stats: { CT: 10, RO: 10 },
    target: 'CT',
    enemy: 'em_wage_price_spiral',
    openingPressure: 0,
    hand: ['practice_relief', 'practice_credit', 'practice_hike'],
  },
  3: {
    title: { zh: '应对挤兑', en: 'Contain a Bank Run' },
    brief: {
      zh: '金融稳定（FS）反映银行兑付提款的能力。本局每 1 点危机压力（P）造成 1 点 FS 扣减。滞留负面牌先于常规冲击结算且无视护盾，打出清除需消耗 1 次政策行动。',
      en: 'Financial Stability (FS) tracks banks’ ability to meet withdrawals. Each point of Crisis Pressure (P) deducts 1 FS here. Hold-penalty cards trigger first and bypass shields; playing to remove one uses 1 Policy Action.',
    },
    attack: { zh: '银行挤兑', en: 'Bank Run' },
    stats: { CT: 8, RO: 16, FS: 12 },
    target: 'FS',
    enemy: 'em_bank_run_mob',
    openingPressure: 15,
    hand: ['practice_reserves', 'practice_flight', 'practice_credit', 'practice_hike'],
  },
};

export const TRAINING_TARGET = 12;
export const TRAINING_LIMIT = 18;

export function trainingCard(id: TrainingId): TrainingCard {
  return TRAINING_CARDS.find((card) => card.id === id)!;
}

const sourceCards = new Map(Object.values(CARD_CATALOG).map((card) => [card.artPath, card]));
export const trainingSource = (card: TrainingCard) => sourceCards.get(card.artPath)!;

function position(lesson: TrainingLesson, played: TrainingId[]) {
  const exercise = TRAINING_LESSONS[lesson];
  const keys = Object.keys(exercise.stats) as StatKey[];
  const stats = { ...exercise.stats };
  let pressure = exercise.openingPressure;
  let policies = 3;
  let units = 1;
  const available = new Set(exercise.hand);
  const canPlay = (card: TrainingCard) =>
    available.has(card.id) &&
    (card.kind === 'unit' ? units : policies) > 0 &&
    keys.every((key) => stats[key]! > (card.cost[key] ?? 0));

  for (const id of played) {
    const card = trainingCard(id);
    if (!canPlay(card)) throw new Error('Illegal practice play: ' + id);
    available.delete(id);
    if (card.kind === 'unit') units--;
    else policies--;
    for (const key of keys) {
      stats[key] = stats[key]! - (card.cost[key] ?? 0) + (card.gain?.[key] ?? 0);
    }
    if (lesson === 3) pressure -= card.pressureCut ?? 0;
  }
  return { keys, stats, pressure, policies, units, available, canPlay };
}

function playEvents(state: GameState, lesson: TrainingLesson, played: TrainingId[]) {
  state.lastEvents = [];
  state.eventSeq = 0;
  state.eventGroupSeq = played.length;
  if (!played.length) return;
  const card = trainingCard(played[played.length - 1]);
  const cardId = trainingSource(card).id;
  const previous = position(lesson, played.slice(0, -1));
  state.eventSeq = (played.length - 1) * 10;
  function emit(event: Omit<GameEvent, 'seq'>) {
    state.lastEvents.push({
      groupId: played.length,
      phase: 'player_play',
      cardId,
      seq: ++state.eventSeq,
      ...event,
    });
  }
  emit({ type: 'CARD_PLAYED' });
  if (card.kind === 'curse') emit({ type: 'CURSE_PURGED' });
  const guard = state.playerMinions.find((m) => m.instanceId === card.id);
  if (guard) {
    emit({
      type: 'MINION_SUMMONED',
      targetId: guard.instanceId,
      target: {
        kind: 'player_minion',
        slotIndex: guard.slotIndex,
        instanceId: guard.instanceId,
        cardId,
      },
    });
  }
  for (const stat of previous.keys) {
    const amount = state.stats[stat] - previous.stats[stat]!;
    if (amount) emit({ type: 'STAT_CHANGE', stat, amount, cameraCue: 'statue_closeup' });
  }
  if (previous.pressure > state.boss.power) {
    emit({ type: 'BOSS_DAMAGED', amount: previous.pressure - state.boss.power });
  }
}

export function trainingTurn(lesson: TrainingLesson, played: TrainingId[]) {
  const exercise = TRAINING_LESSONS[lesson];
  const { keys, stats, policies, units, pressure, available, canPlay } = position(lesson, played);
  const state = createInitialState(1, 'tutorial');
  state.stats = { CT: 60, RO: 60, FS: 60, ...stats };
  state.enemyMinions = [];
  state.drawPile = [];
  state.boss = {
    ...state.boss,
    name: exercise.attack,
    power: pressure,
    targetStat: exercise.target,
    baseFactor: 1,
    targetP: TRAINING_TARGET,
    maxControlP: TRAINING_LIMIT,
  };
  state.minionPlaysLeft = lesson === 3 ? units : 0;
  state.policyPlaysLeft = policies;
  state.hand = Array.from(available, (uid) => ({
    uid,
    cardId: trainingSource(trainingCard(uid)).id,
  }));
  for (const id of played) {
    const card = trainingCard(id);
    const hp = card.guard?.[exercise.target];
    if (hp) {
      state.playerMinions.push({
        instanceId: id,
        cardId: trainingSource(card).id,
        side: 'player',
        name: card.name,
        hp,
        baseMaxHp: hp,
        guardStat: exercise.target,
        slotIndex: 2,
        tags: [],
        temporary: true,
      });
    }
  }
  playEvents(state, lesson, played);
  const resolved = resolvePracticeCombat(state, exercise.enemy);
  const events = resolved.lastEvents;
  const damage = resolved.boss.power;
  const absorbed = events.reduce((n, e) => n + (e.absorbedAmount ?? 0), 0);
  const loss = events.reduce((n, e) => (e.type === 'HQ_HIT' ? n + (e.amount ?? 0) : n), 0);
  const incoming = loss + absorbed;
  const curse = Array.from(available, trainingCard).find((card) => card.retain)?.retain;
  const final = resolved.stats;
  const won = keys.every((k) => final[k] > 0) && (lesson !== 3 || damage <= TRAINING_LIMIT);
  const clean = won && (lesson !== 3 || damage <= TRAINING_TARGET);
  const previewStats = (id: TrainingId) => position(lesson, [...played, id]).stats;
  return {
    keys,
    stats,
    final,
    policies,
    units,
    pressure,
    damage,
    incoming,
    absorbed,
    loss,
    curse,
    canPlay,
    won,
    clean,
    state,
    resolved,
    previewStats,
  };
}
