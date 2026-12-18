export type StatKey = 'CT' | 'FS' | 'RO';

export interface Stats {
  CT: number;
  FS: number;
  RO: number;
}

export type LanguageMode = 'bilingual' | 'en';

export interface BilingualText {
  en: string;
  zh: string;
}

/**
 * Level-1 Entry Modes for V3:
 * - 'tutorial': 快速上手 (guided tactical cues + curated hands)
 * - 'random': 随机模拟 (seeded shuffled deck with milestone crisis events)
 * - 'historical': 史实模拟 (authentic 1946–2002 Argentina hands & Route A/B fork)
 */
export type EntryMode = 'tutorial' | 'random' | 'historical';

/**
 * Engine GameMode (keeps 'free' as a backward-compatible alias for 'random').
 */
export type GameMode = EntryMode | 'free';

export type StageNumber = 1 | 2;
export type SubturnNumber = 1 | 2 | 3;

export type APChartTab = 'macro_dual' | 't_account' | 'fisher_lf';

export type APChartId =
  | APChartTab
  | 'money_market'
  | 'inflation_gdp'
  | 'loanable_funds'
  | 'fisher';

export type SocialImpactTone = 'danger' | 'warn' | 'calm' | 'positive';

export interface ChartSocialImpact {
  titleZh: string;
  titleEn: string;
  summaryZh: string;
  summaryEn: string;
  tone: SocialImpactTone;
}

export interface SubturnBriefing {
  /** Stable briefing key (e.g. 's1_t1', 's2_t3_b', 'tutorial_s1_t1', 'random_s1_t1') */
  key: string;
  stage: StageNumber;
  subturn: SubturnNumber;
  mode?: EntryMode;
  /** Optional legacy tag (display removed in V3.4 Thunder Briefing) */
  nodeTagZh?: string;
  /** Optional English legacy tag */
  nodeTagEn?: string;
  /** Monumental white Songti headline, strictly <= 7 Chinese chars, zero adjectives */
  headlineZh: string;
  /** English event title in Times New Roman */
  headlineEn: string;
  /** History-focused Chinese briefing body (~45–90 CJK chars for 7 chars/sec timing) */
  bodyZh: string;
  /** Matching concise English historical briefing body */
  bodyEn: string;
  /** Dynamic display duration in seconds at 7 chars/sec, strictly clamped to [6, 15] */
  durationSec: number;
  /** Concise opponent action note (retained for backward compatibility) */
  enemyActionExplainZh: string;
  /** Concise real-world historical context (retained for backward compatibility) */
  historyExplainZh: string;
  /** Concise English summary (retained for backward compatibility) */
  detailEn: string;
}

export type TutorialSpotlightId =
  | 'enemy'
  | 'statues_trinity'
  | 'hand_hq'
  | 'tabletop_ongoing';

export interface TutorialStepDef {
  step: 1 | 2 | 3 | 4;
  focusTarget: TutorialSpotlightId;
  /** Adjective-free noun title */
  titleZh: string;
  titleEn: string;
  /** 8-year-old-friendly warm narration using everyday analogies */
  bodyZh: string;
  bodyEn: string;
  /** Short actionable tip line */
  tipZh: string;
  tipEn: string;
}

export type CardCategory =
  | 'instant'
  | 'entity_shield'
  | 'entity_auto'
  | 'ongoing_flat'
  | 'ongoing_rate'
  | 'enemy_minion'
  | 'curse';

export type CardFrameType =
  | 'policy'
  | 'unit'
  | 'regime'
  | 'enemy_unit'
  | 'enemy_crisis'
  | 'curse';

export type CardOrigin =
  | 'global'
  | 'argentina_s1'
  | 'argentina_s2'
  | 'intl_chile'
  | 'intl_sweden'
  | 'intl_brazil'
  | 'intl_germany'
  | 'intl_swiss'
  | 'enemy'
  | 'curse';

export type CardPolarity = 'positive' | 'negative';

export type TargetMode =
  | 'none'
  | 'enemy_minion'
  | 'enemy_or_boss'
  | 'player_shield'
  | 'enemy_or_boss_and_shield'
  | 'enemy_minion_and_shield';

export type GlobalCardId =
  | 'gl_deficit_print'
  | 'gl_rate_hike'
  | 'gl_fiscal_austerity'
  | 'gl_fx_intervene'
  | 'gl_price_control'
  | 'gl_reserve_pool'
  | 'gl_ela_window'
  | 'gl_tax_bureau'
  | 'gl_capital_control'
  | 'gl_debt_restructure';

export type ArgentinaS1CardId =
  | 'ar1_bcra_nationalize'
  | 'ar1_rodrigazo_adjust'
  | 'ar1_austral_plan'
  | 'ar1_price_commission'
  | 'ar1_plan_bonex'
  | 'ar1_indep_charter_draft';

export type ArgentinaS2CardId =
  | 'ar2_currency_board'
  | 'ar2_imf_blindaje'
  | 'ar2_patacones'
  | 'ar2_corralito'
  | 'ar2_sovereign_default'
  | 'ar2_pesification_shock';

export type IntlCardId =
  | 'intl_chile_float'
  | 'intl_sweden_securum'
  | 'intl_brazil_urv'
  | 'intl_germany_rentenmark'
  | 'intl_swiss_ela';

export type EnemyMinionCardId =
  | 'em_fiscal_deficit'
  | 'em_wage_price_spiral'
  | 'em_parallel_dollar'
  | 'em_sovereign_debt'
  | 'em_bank_run_mob'
  | 'em_speculative_attack';

export type CurseCardId =
  | 'curse_patacon'
  | 'curse_black_fx'
  | 'curse_capital_flight';

export type TokenCardId = 'ar2_corralito_gate';

export type CatalogCardId =
  | GlobalCardId
  | ArgentinaS1CardId
  | ArgentinaS2CardId
  | IntlCardId
  | EnemyMinionCardId
  | CurseCardId;

export type CardId = CatalogCardId | TokenCardId;

export interface TrinityFlags {
  fixedFX: boolean;
  freeCapital: boolean;
  independentMP: boolean;
}

export interface CardAPDelta {
  ms?: number;
  md?: number;
  piE?: number;
  res?: number;
  loan?: number;
  bad?: number;
  dep?: number;
  cbl?: number;
  slf?: number;
  dlf?: number;
  rp?: number;
  depositsFrozen?: boolean;
  clearBadAssets?: boolean;
  perTurn?: {
    ms?: number;
    piE?: number;
    dlf?: number;
  };
}

export interface MinionTurnEndEffect {
  statDeltas?: Partial<Stats>;
  bossPowerDelta?: number;
  selfHealOverShield?: number;
  damagePlayerStat?: Array<{ stat: StatKey; amount: number }>;
}

export interface MinionSpec {
  hp: number;
  guardStat?: StatKey;
  tauntBoss?: boolean;
  dmgMultiplier?: number;
  tags?: string[];
  turnEnd?: MinionTurnEndEffect;
}

export interface CurseSpec {
  retainSummary: BilingualText;
  purgeSummary: BilingualText;
  retainStatDeltas?: Partial<Stats>;
  retainBossPowerDelta?: number;
  retainAPDelta?: CardAPDelta;
}

export interface CardSocketPreview {
  leftBadge?: string;
  rightHp?: number;
  guardStat?: StatKey;
  tauntBoss?: boolean;
}

export interface CardDef {
  id: CatalogCardId;
  /** Concise adjective-free archival noun title (<= 5 chars wherever clear, max 7 Chinese chars) */
  name: BilingualText;
  subtitle: BilingualText;
  /** Top-left Type badge metadata (e.g. 政策/POLICY, 体制/REGIME, 机构/UNIT, 休克/SHOCK, 危机/CRISIS, 诅咒/CURSE) */
  typeLabel: BilingualText;
  year?: string;
  origin: CardOrigin;
  originLabel: BilingualText;
  category: CardCategory;
  frameType: CardFrameType;
  polarity: CardPolarity;
  cost: Partial<Stats>;
  isShock?: boolean;
  isMilestone?: boolean;
  pierceTaunt?: boolean;
  pierceForbid?: boolean;
  trinityOverride?: keyof TrinityFlags;
  trinitySet?: Partial<TrinityFlags>;
  replacesTags?: string[];
  forbidTags?: string[];
  tags: string[];
  targetMode: TargetMode;
  /** Unique artwork asset key (1-to-1 per distinct card, zero reuse) */
  artKey: string;
  /** Unique verified WebP artwork path under ./assets/art/ (zero reuse) */
  artPath: string;
  /** Structured one-effect-per-line Chinese mechanical effects using strict `中文名称（缩写）` format */
  effectLinesZh: string[];
  /** Structured one-effect-per-line English mechanical effects */
  effectLinesEn: string[];
  /** Crisp single-language mechanical effect detail (newline-joined from effectLines for backward compatibility) */
  effectSummary: BilingualText;
  /** Brief historical / real-world background note (rendered muted gray below effectSummary in V3) */
  historyNote: BilingualText;
  /** Legacy alias kept in sync with `historyNote` for backward compatibility */
  historicalNote: BilingualText;
  apConceptTag: BilingualText;
  apTopicCode: string;
  /** Primary AP economic chart tab auto-opened when previewing/playing this card */
  apChartTab: APChartTab;
  socketPreview?: CardSocketPreview;
  apDelta?: CardAPDelta;
  minionSpec?: MinionSpec;
  curseSpec?: CurseSpec;
}

export interface CardInstance {
  uid: string;
  cardId: CatalogCardId;
}

export interface MinionInstance {
  instanceId: string;
  cardId: CardId;
  side: 'player' | 'enemy';
  name: BilingualText;
  hp: number;
  baseMaxHp: number;
  guardStat?: StatKey;
  tauntBoss?: boolean;
  dmgMultiplier?: number;
  tags: string[];
  slotIndex: number;
  temporary?: boolean;
}

export interface OngoingInstance {
  instanceId: string;
  cardId: CatalogCardId;
  side: 'player' | 'enemy';
  name: BilingualText;
  tags: string[];
  forbidTags: string[];
  trinitySet?: Partial<TrinityFlags>;
  grantsCurseImmunity?: CurseCardId[];
  slotIndex: number;
}

export interface BossState {
  id: string;
  name: BilingualText;
  subtitle: BilingualText;
  targetStat: StatKey;
  baseFactor: number;
  power: number;
  /** Clean Victory threshold: Boss Power <= targetP at end of Subturn 3 */
  targetP: number;
  /** Crisis Control threshold: Boss Power > maxControlP at end of Subturn 3 triggers DEFEAT (Crisis Uncontrolled) */
  maxControlP: number;
  nextTurnPIncrease: number;
  nextTurnSpawnId?: EnemyMinionCardId;
}

export interface TAccountState {
  reserves: number;
  loans: number;
  badAssets: number;
  deposits: number;
  centralBankLoans: number;
  depositsFrozen: boolean;
}

export interface APMacroModelState {
  inflationPct: number;
  hyperinflationAlert: boolean;
  gdpGrowthPct: number;
  reserveRatioPct: number;
  msShift: number;
  mdShift: number;
  moneyMarketRate: number;
  expectedInflation: number;
  realRate: number;
  exactRealRate: number;
  slfShift: number;
  dlfShift: number;
  riskPremium: number;
  loanableFundsRealRate: number;
  tAccount: TAccountState;
}

export interface HistorySnapshot {
  stage: StageNumber;
  subturn: 0 | 1 | 2 | 3;
  label: string;
  stats: Stats;
  bossPower: number;
  inflationPct: number;
  historicalInflationPct: number;
  gdpGrowthPct: number;
  reserveRatioPct: number;
  realRate: number;
  exactRealRate: number;
  trinityBreachStreak: number;
}

export type OutcomeStatus =
  | 'ongoing'
  | 'clean_victory'
  | 'pyrrhic_victory'
  | 'defeat';

export type DefeatReason = StatKey | 'CRISIS_UNCONTROLLED';

export type EntityRefKind =
  | 'hand_card'
  | 'player_hq'
  | 'enemy_hq'
  | 'stat_statue'
  | 'player_minion'
  | 'enemy_minion'
  | 'player_ongoing'
  | 'enemy_ongoing'
  | 'trinity_plaque'
  | 'shadow_enemy'
  | 'ap_board';

export interface EventEntityRef {
  kind: EntityRefKind;
  slotIndex?: number;
  instanceId?: string;
  cardId?: CardId;
  stat?: StatKey;
}

export type EventBeatPhase =
  | 'turn_start'
  | 'player_play'
  | 'hand_cleanup'
  | 'player_ongoing_tick'
  | 'player_minion_tick'
  | 'enemy_minion_attack'
  | 'boss_attack'
  | 'trinity_escalation'
  | 'resolution';

export type CameraCueKind =
  | 'none'
  | 'auto_tabletop'
  | 'statue_closeup'
  | 'boss_loom'
  | 'trinity_focus';

export type GameEventType =
  | 'TURN_STARTED'
  | 'CARD_PLAYED'
  | 'ENACTED_STAMP'
  | 'ENEMY_CARD_DROP_IN'
  | 'MINION_SUMMONED'
  | 'ONGOING_TRIGGERED'
  | 'MINION_TRIGGERED'
  | 'ENEMY_MINION_ATTACK'
  | 'SHIELD_BLOCK'
  | 'MINION_DAMAGED'
  | 'MINION_KILLED'
  | 'SHIELD_FORTIFIED'
  | 'HQ_HIT'
  | 'HQ_TO_STATUE_TRANSFER'
  | 'BOSS_DAMAGED'
  | 'BOSS_POWER_UP'
  | 'BOSS_ATTACK'
  | 'STAT_CHANGE'
  | 'AP_MODEL_COMMITTED'
  | 'REGIME_INSTALLED'
  | 'REGIME_REMOVED'
  | 'CURSE_INJECTED'
  | 'CURSE_PURGED'
  | 'CURSE_EXHAUSTED'
  | 'CURSE_RETAIN_PENALTY'
  | 'TRINITY_WARN_PULSE'
  | 'TRINITY_CRACK_SHOCK'
  | 'TRINITY_SHATTER'
  | 'OUTCOME_REACHED';

export interface GameEvent {
  seq: number;
  type: GameEventType;
  /** Shared causality group linking sequential beats (e.g. attack -> shield block -> HQ hit -> statue transfer -> stat delta) */
  groupId?: number;
  /** Resolution beat phase for Action Sequencer ordering */
  phase?: EventBeatPhase;
  /** Spatial origin of the causality beat */
  source?: EventEntityRef;
  /** Spatial target of the causality beat */
  target?: EventEntityRef;
  /** Recommended camera cue for Dual Camera & Statue Close-Up choreography */
  cameraCue?: CameraCueKind;
  /** Matched AP chart tab when committing dashed -> solid macro shift */
  apChartTab?: APChartTab;
  cardId?: CardId;
  targetId?: string;
  stat?: StatKey;
  amount?: number;
  /** Shield block breakdown */
  absorbedAmount?: number;
  overflowAmount?: number;
  streak?: number;
  outcome?: OutcomeStatus;
  defeatReason?: DefeatReason;
  detail?: string;
}

export interface EnemyMinionIntent {
  instanceId: string;
  cardId: EnemyMinionCardId;
  slotIndex: number;
  name: BilingualText;
  hp: number;
  damageHits: Array<{ stat: StatKey; amount: number }>;
  bossPowerGain: number;
}

export interface EnemyNextActionPreview {
  /** End of CURRENT subturn: Boss HQ direct attack preview */
  bossAttack: {
    targetStat: StatKey;
    rawDamage: number;
    shieldAbsorbed: number;
    netStatueDamage: number;
    bossPowerNow: number;
    bossPowerAfterMinions: number;
  };
  /** End of CURRENT subturn: active enemy minions' attacks */
  activeMinionIntents: EnemyMinionIntent[];
  /** Net end-of-turn damage reaching Player HQ -> Stat Statues after current shields */
  projectedTurnEndNetDamage: Stats;
  /** Exact enemy card hovering on Shadow Enemy's right ready to drop next subturn (null on subturn 3) */
  upcomingDropCard: {
    cardId: EnemyMinionCardId;
    name: BilingualText;
    subtitle: BilingualText;
    typeLabel: BilingualText;
    effectLinesZh: string[];
    effectLinesEn: string[];
    effectSummary: BilingualText;
    hp: number;
    tauntBoss: boolean;
    nextSubturn: SubturnNumber;
    yearLabel: string;
    bossPowerSurge: number;
  } | null;
  /** Crisis control meter comparing current Boss P against Clean & Defeat thresholds */
  crisisThreshold: {
    currentP: number;
    targetP: number;
    maxControlP: number;
    status: 'contained' | 'strained' | 'uncontrolled';
  };
}

export interface TutorialHint {
  stage: StageNumber;
  subturn: SubturnNumber;
  title: BilingualText;
  body: BilingualText;
  focusConcept: BilingualText;
  suggestedCardIds: CatalogCardId[];
}

export interface GameState {
  stage: StageNumber;
  subturn: SubturnNumber;
  mode: GameMode;
  phase: 'PLAYER_ACTION' | 'OUTCOME';
  outcome: OutcomeStatus;
  defeatReason?: DefeatReason;
  defeatDetail?: BilingualText;
  stats: Stats;
  boss: BossState;
  trinity: TrinityFlags;
  trinityBreachStreak: number;
  trinityCurseInjectedThisTurn: boolean;
  tempFreeCapitalRestoredNextTurn: boolean;
  minionPlaysLeft: number;
  policyPlaysLeft: number;
  hand: CardInstance[];
  drawPile: CatalogCardId[];
  discardPile: CatalogCardId[];
  exhaustPile: CatalogCardId[];
  playerMinions: MinionInstance[];
  enemyMinions: MinionInstance[];
  playerOngoing: OngoingInstance[];
  enemyOngoing: OngoingInstance[];
  macro: APMacroModelState;
  historyTrace: HistorySnapshot[];
  lastEvents: GameEvent[];
  eventSeq: number;
  eventGroupSeq: number;
  uidCounter: number;
  rngSeed: number;
  routeBranch: 'A' | 'B' | 'custom';
  turnHeadline: BilingualText;
  turnYearLabel: string;
  /** Always-fresh enemy attack & next-turn drop card preview for Shadow Enemy's right side */
  enemyNextAction: EnemyNextActionPreview;
  /** Populated in 'tutorial' mode with contextual onboarding guidance */
  tutorialHint: TutorialHint | null;
}

export interface PlayTargetSelection {
  enemyTargetId?: string;
  targetBoss?: boolean;
  shieldTargetId?: string;
  replaceOngoingInstanceId?: string;
  enemyOngoingInstanceId?: string;
}

export type PlayBlockReason =
  | 'NOT_IN_PHASE'
  | 'CARD_NOT_IN_HAND'
  | 'NO_MINION_QUOTA'
  | 'NO_POLICY_QUOTA'
  | 'BOARD_FULL'
  | 'FORBIDDEN_BY_REGIME'
  | 'INSUFFICIENT_STAT'
  | 'TAUNT_BLOCKS_BOSS'
  | 'INVALID_TARGET'
  | 'NEEDS_REGIME_REPLACEMENT';

export interface APPreviewProjection {
  recommendedTab: APChartTab;
  before: APMacroModelState;
  after: APMacroModelState;
  projectedStats: Stats;
  projectedBossPower: number;
  deltas: {
    msShift: number;
    mdShift: number;
    expectedInflation: number;
    moneyMarketRate: number;
    realRate: number;
    exactRealRate: number;
    slfShift: number;
    dlfShift: number;
    riskPremium: number;
    loanableFundsRealRate: number;
    reserves: number;
    loans: number;
    badAssets: number;
    deposits: number;
    centralBankLoans: number;
    inflationPct: number;
    gdpGrowthPct: number;
    reserveRatioPct: number;
    depositsFrozenAfter: boolean;
  };
  shiftSummary: BilingualText;
}

export interface PlayValidation {
  playable: boolean;
  reason?: PlayBlockReason;
  reasonText?: BilingualText;
  blockedByCardId?: CatalogCardId;
  needsRegimeReplace: boolean;
  costPreview: Partial<Stats>;
  afterStats: Stats;
  dangerStats: StatKey[];
  willTriggerTrinityBreach: boolean;
  validEnemyTargetIds: string[];
  canTargetBoss: boolean;
  validShieldTargetIds: string[];
  /** Best matching AP economic chart tab for auto-popping the clipboard on hover/play */
  recommendedChartTab: APChartTab;
  /** Exact dashed-line AP model projection before -> after playing this card */
  apPreview?: APPreviewProjection;
}

export interface CountryMapper {
  code: string;
  name: BilingualText;
  mapInflationPct: (ct: number) => number;
  isHyperinflation: (ct: number) => boolean;
  mapGdpGrowthPct: (ro: number) => number;
  mapReserveRatioPct: (fs: number) => number;
}

export interface SubturnScript {
  subturn: SubturnNumber;
  yearLabel: string;
  headline: BilingualText;
  bossPowerIncrease: number;
  spawnEnemyId: EnemyMinionCardId;
  historicalHand: CatalogCardId[];
  historicalHandRouteB?: CatalogCardId[];
  milestoneCardIds: CatalogCardId[];
  tutorialHint?: Omit<TutorialHint, 'stage' | 'subturn'>;
}

export interface StageConfig {
  stage: StageNumber;
  period: string;
  title: BilingualText;
  subtitle: BilingualText;
  initialStats: Stats;
  initialTrinity: TrinityFlags;
  boss: Omit<BossState, 'nextTurnPIncrease' | 'nextTurnSpawnId'>;
  historicalInflationRef: [number, number, number, number]; // subturn 0, 1, 2, 3
  subturns: [SubturnScript, SubturnScript, SubturnScript];
  freeDeckBase: CatalogCardId[];
}

export interface CarryOverPreview {
  option1HistoricalReset: {
    stats: Stats;
    bossPower: number;
    retainedRegimes: CatalogCardId[];
    carriedCurses: CurseCardId[];
  };
  option2CarryOver: {
    stats: Stats;
    minionBonuses: Stats;
    bossPower: number;
    bossCarryPenalty: number;
    retainedRegimes: OngoingInstance[];
    needsRegimeSelection: boolean;
    carriedCurses: CurseCardId[];
    carriedTrinity: TrinityFlags;
  };
}

export type TransitionChoice =
  | { type: 'historical_reset' }
  | { type: 'carry_over'; keepOngoingInstanceIds?: string[] };

export type GameAction =
  | {
      type: 'INIT_STAGE';
      stage: StageNumber;
      mode: GameMode;
      seed?: number;
    }
  | {
      type: 'PLAY_CARD';
      cardUid: string;
      targets?: PlayTargetSelection;
    }
  | {
      type: 'END_TURN';
    }
  | {
      type: 'TRANSITION_TO_STAGE_2';
      choice: TransitionChoice;
    }
  | {
      type: 'SET_MODE';
      mode: GameMode;
    }
  | {
      type: 'JUMP_DEMO_POINT';
      stage: StageNumber;
      subturn: SubturnNumber;
      route?: 'A' | 'B';
    };
