import {
  ARGENTINA_STAGES,
  SUBTURN_BRIEFINGS,
  getSubturnBriefing,
} from '../engine/argentinaCampaign';
import { CARD_CATALOG } from '../engine/cards';
import { TUTORIAL_STEPS } from './i18n';
import type {
  BilingualText,
  CardDef,
  CatalogCardId,
  EntryMode,
  StageNumber,
  Stats,
} from '../engine/types';

export { SUBTURN_BRIEFINGS, getSubturnBriefing, TUTORIAL_STEPS };

export interface EntryModeMeta {
  id: EntryMode;
  title: BilingualText;
  subtitle: BilingualText;
  description: BilingualText;
  badge: BilingualText;
  /** Whether selecting this mode skips Level-2 country selection or opens it */
  opensCountrySelect: boolean;
  defaultStage: StageNumber;
}

export const ENTRY_MODES: readonly EntryModeMeta[] = [
  {
    id: 'tutorial',
    title: { en: 'Quick Start', zh: '快速上手' },
    subtitle: { en: 'Tabletop Spotlight Tour', zh: '镜头巡礼 · 规则入门' },
    description: {
      en: 'Tour the war-room table step by step: learn LIFE = COST, Taunt barriers, the Impossible Trinity, and the Collapse Threshold directly on the 3D desk.',
      zh: '跟随镜头逐项巡礼牌桌实景，直观掌握「生命即费用」、嘲讽壁垒、不可能三角与危机崩溃红线。',
    },
    badge: { en: 'TUTORIAL', zh: '入门引导' },
    opensCountrySelect: false,
    defaultStage: 1,
  },
  {
    id: 'random',
    title: { en: 'Random Simulation', zh: '随机模拟' },
    subtitle: { en: 'Shuffled Policy Deck', zh: '洗牌抽卡 · 临场博弈' },
    description: {
      en: 'Face the crisis timeline with a deterministic shuffled deck of global, national, and cross-country policy tools.',
      zh: '使用随机洗牌的全球、本土与他国对照政策牌库迎战危机时间线，临场组合宏观对策。',
    },
    badge: { en: 'SANDBOX', zh: '洗牌推演' },
    opensCountrySelect: true,
    defaultStage: 1,
  },
  {
    id: 'historical',
    title: { en: 'Historical Simulation', zh: '史实模拟' },
    subtitle: { en: 'Chronological Archive', zh: '史实手牌 · 历史分叉' },
    description: {
      en: 'Step into 1946–2002 decision windows: confront inflation and the 2001 bank run, or pivot onto the Chile–Sweden reform path.',
      zh: '还原 1946–2002 年历史决策手牌：直面通胀危机与 2001 存款冻结，或在分叉点借力智利与瑞典改写结局。',
    },
    badge: { en: 'ARCHIVE', zh: '史实剧本' },
    opensCountrySelect: true,
    defaultStage: 1,
  },
] as const;

export interface ScenarioCardTooltipMeta {
  cardId: CatalogCardId;
  card: CardDef;
  kind: 'signature' | 'banned';
  banReasonZh?: string;
  banReasonEn?: string;
}

export interface StageDossierMeta {
  stage: StageNumber;
  period: string;
  title: BilingualText;
  duration: BilingualText;
  startingStats: Stats;
  bossName: BilingualText;
  bossStartP: number;
  bossTargetP: number;
  bossMaxControlP: number;
  /** Zero-context self-explanatory crisis target description */
  crisisSummary: BilingualText;
  signatureCardIds: CatalogCardId[];
  bannedOrLockedCardIds: CatalogCardId[];
  /** Explicit per-card explanation of WHY each banned card is unavailable in this stage */
  bannedCardReasons: Partial<Record<CatalogCardId, BilingualText>>;
  lockNote: BilingualText;
}

export interface SuperEventMeta {
  title: BilingualText;
  subtitle: BilingualText;
  quote: BilingualText;
  quoteAttribution: BilingualText;
  tagline: BilingualText;
  /** Monochrome B&W broadsheet newspaper ink keyframe path */
  artPath: string;
  /** Guaranteed offline fallback artwork path */
  fallbackArtPath: string;
}

export interface CountryScenarioDossier {
  id: string;
  code: string;
  status: 'playable' | 'placeholder';
  name: BilingualText;
  eraRange: string;
  regionLabel: BilingualText;
  duration: BilingualText;
  difficultyLabel: BilingualText;
  overviewSummary?: BilingualText;
  startingStats?: Stats;
  signatureCardIds: CatalogCardId[];
  bannedOrLockedCardIds: CatalogCardId[];
  bannedCardReasons?: Partial<Record<CatalogCardId, BilingualText>>;
  bannedReason?: BilingualText;
  superEvent?: SuperEventMeta;
  stages?: [StageDossierMeta, StageDossierMeta];
  placeholderTitle?: BilingualText;
  placeholderNote?: BilingualText;
}

const AR_S1 = ARGENTINA_STAGES[1];
const AR_S2 = ARGENTINA_STAGES[2];

const STAGE1_BANNED_REASONS: Partial<Record<CatalogCardId, BilingualText>> = {
  ar2_currency_board: {
    zh: '禁用原因：《可兑换法（货币局法案）》于 1991 年 4 月才由阿根廷国会通过，在 1946–1990 年第一阶段尚未立法存在，需进入第二阶段后解锁。',
    en: 'Why Banned: The Convertibility Law was not enacted until April 1991 and is unavailable during the 1946–1990 Stage 1 period.',
  },
  ar2_corralito: {
    zh: '禁用原因：“围栏（Corralito）”提现冻结令诞生于 2001 年 12 月美元货币局挤兑危机期间，属于第二阶段专属危机对策，在第一阶段尚未触发。',
    en: 'Why Banned: The Corralito withdrawal freeze belonged to the Dec 2001 Convertibility bank run and is locked during Stage 1 (1946–1990).',
  },
  ar2_sovereign_default: {
    zh: '禁用原因：2001 年 12 月千亿美元主权外债停付发生在 1990 年代美元债高企之后，因此该牌仅在第二阶段进入牌池。',
    en: 'Why Banned: The ~$95B–$100B sovereign default followed 1990s dollar bond accumulation and only enters the deck in Stage 2.',
  },
};

const STAGE2_BANNED_REASONS: Partial<Record<CatalogCardId, BilingualText>> = {
  gl_deficit_print: {
    zh: '禁用原因：1991 年《货币局法案》生效期间，法律强制要求 100% 美元储备对应发钞，明文禁止央行直接印钞填补财政赤字；须先通过「比索化法令」或「智利浮动制」退钩方可解禁。',
    en: 'Why Banned: While the 1991 Currency Board is active, 100% dollar reserve backing legally prohibits Deficit Print until you exit the peg via Pesification or Chile Float.',
  },
  gl_ela_window: {
    zh: '禁用原因：在《货币局法案》1:1 美元硬锚下，央行丧失自由增发本币的“最后贷款人”职能，无法开启常规「贴现窗口」救助挤兑银行；须先退出货币局，或改用可穿透体制锁的「瑞士央行兜底」。',
    en: 'Why Banned: Under a 1:1 Currency Board, the central bank legally forfeits Lender-of-Last-Resort printing, locking the Discount Window until peg exit (unless bypassed by SNB Backstop).',
  },
  ar1_bcra_nationalize: {
    zh: '禁用原因：1946 年「央行国有化」体制已在 1990 年代货币局改革中被法制废止，且与《货币局法案》禁印钞条款直接冲突，因此在第二阶段牌库中被禁用。',
    en: 'Why Banned: The 1946 BCRA Takeover regime ended before the 1991 Convertibility overhaul and directly contradicts the Currency Board’s anti-monetization charter.',
  },
};

export const ARGENTINA_SCENARIO: CountryScenarioDossier = {
  id: 'argentina',
  code: 'AR',
  status: 'playable',
  name: { en: 'Argentine Republic', zh: '阿根廷共和国' },
  eraRange: '1946–2002',
  regionLabel: { en: 'SOUTH AMERICA · BCRA ARCHIVE', zh: '南美洲 · 阿根廷央行档案' },
  duration: { en: '2 Stages · 6 Turns (1946–2002)', zh: '两阶段 · 共 6 回合（1946–2002）' },
  difficultyLabel: { en: 'ARCHIVE · 1946–2002', zh: '档案编号 · 1946–2002' },
  overviewSummary: {
    en: 'Follow 56 years of Argentine monetary policy—from 1946 central bank nationalization and 1989’s 3,079% inflation peak to the 1991 dollar peg, 2001 bank run, and sovereign default.',
    zh: '跨越五十六年阿根廷货币史：从 1946 年央行国有化与 1989 年 3,079% 通胀峰值，到 1991 年美元货币局、2001 年银行挤兑与外债违约。',
  },
  startingStats: { ...AR_S1.initialStats },
  signatureCardIds: [
    'ar1_bcra_nationalize',
    'ar1_austral_plan',
    'ar1_plan_bonex',
    'ar2_currency_board',
    'ar2_patacones',
    'ar2_corralito',
  ],
  bannedOrLockedCardIds: [
    'gl_deficit_print',
    'gl_ela_window',
    'ar1_bcra_nationalize',
  ],
  bannedCardReasons: {
    ...STAGE1_BANNED_REASONS,
    ...STAGE2_BANNED_REASONS,
  },
  bannedReason: {
    en: 'During Stage 2, the Currency Board legally locks Deficit Print, Discount Window, and BCRA Takeover until peg exit.',
    zh: '第二阶段《货币局法案》生效期间依法锁死「赤字印钞」「贴现窗口」与「央行国有化」，须先退钩方可解锁。',
  },
  superEvent: {
    title: { en: 'ARGENTINA 1946–2002', zh: '阿根廷 1946–2002' },
    subtitle: {
      en: 'Inflation, Convertibility & Corralito',
      zh: '通胀、货币局与存款冻结',
    },
    quote: {
      en: '“When a state demands printing, a dollar peg, and open capital all at once, collapse is a matter of time.”',
      zh: '“当国家同时追逐印钞、固定汇率与资本自由，崩盘只是时间问题。”',
    },
    quoteAttribution: {
      en: '— Buenos Aires Monetary Archive, Dec 2001',
      zh: '——布宜诺斯艾利斯货币档案，2001 年 12 月',
    },
    tagline: {
      en: 'Balance Currency Trust, Financial Stability, and Real Output while containing Crisis Pressure.',
      zh: '在三元悖论与危机压力红线之间，守住通胀控制、金融稳定与实体产出。',
    },
    artPath: './assets/art/super_event_argentina.webp',
    fallbackArtPath: './assets/art/art_corralito_2001.webp',
  },
  stages: [
    {
      stage: 1,
      period: AR_S1.period,
      title: AR_S1.title,
      duration: { en: '3 Turns (1946–1990)', zh: '3 回合（1946–1990）' },
      startingStats: { ...AR_S1.initialStats },
      bossName: AR_S1.boss.name,
      bossStartP: AR_S1.boss.power,
      bossTargetP: AR_S1.boss.targetP,
      bossMaxControlP: AR_S1.boss.maxControlP,
      crisisSummary: {
        en: `Initial Crisis Pressure ${AR_S1.boss.power} · Containment <= ${AR_S1.boss.targetP} · Collapse Threshold > ${AR_S1.boss.maxControlP}`,
        zh: `初始危机压力 ${AR_S1.boss.power} · 化解阈值 ≤ ${AR_S1.boss.targetP} · 崩溃红线 > ${AR_S1.boss.maxControlP}`,
      },
      signatureCardIds: [
        'ar1_bcra_nationalize',
        'ar1_austral_plan',
        'ar1_plan_bonex',
        'ar1_indep_charter_draft',
      ],
      bannedOrLockedCardIds: [
        'ar2_currency_board',
        'ar2_corralito',
        'ar2_sovereign_default',
      ],
      bannedCardReasons: STAGE1_BANNED_REASONS,
      lockNote: {
        en: '1991 Convertibility & 2001 crisis policies are not yet enacted in Stage 1.',
        zh: '1991 货币局与 2001 冻结违约系政策在第一阶段尚未立法启用。',
      },
    },
    {
      stage: 2,
      period: AR_S2.period,
      title: AR_S2.title,
      duration: { en: '3 Turns (1991–2002)', zh: '3 回合（1991–2002）' },
      startingStats: { ...AR_S2.initialStats },
      bossName: AR_S2.boss.name,
      bossStartP: AR_S2.boss.power,
      bossTargetP: AR_S2.boss.targetP,
      bossMaxControlP: AR_S2.boss.maxControlP,
      crisisSummary: {
        en: `Initial Crisis Pressure ${AR_S2.boss.power} · Containment <= ${AR_S2.boss.targetP} · Collapse Threshold > ${AR_S2.boss.maxControlP}`,
        zh: `初始危机压力 ${AR_S2.boss.power} · 化解阈值 ≤ ${AR_S2.boss.targetP} · 崩溃红线 > ${AR_S2.boss.maxControlP}`,
      },
      signatureCardIds: [
        'ar2_currency_board',
        'ar2_patacones',
        'ar2_corralito',
        'ar2_sovereign_default',
      ],
      bannedOrLockedCardIds: [
        'gl_deficit_print',
        'gl_ela_window',
        'ar1_bcra_nationalize',
      ],
      bannedCardReasons: STAGE2_BANNED_REASONS,
      lockNote: {
        en: 'Currency Board legally bans Deficit Print and Discount Window until peg exit.',
        zh: '「货币局法案」生效期间禁用「赤字印钞」与「贴现窗口」，退钩或瑞士央行兜底方可突破。',
      },
    },
  ],
};

export const COUNTRY_SCENARIOS: readonly CountryScenarioDossier[] = [
  ARGENTINA_SCENARIO,
  {
    id: 'slot_archive_02',
    code: '02',
    status: 'placeholder',
    name: { en: 'Archive Slot #02', zh: '档案待收录 #02' },
    eraRange: 'RESERVED',
    regionLabel: { en: 'ARCHIVE SLOT · RESERVED', zh: '国家档案 · 预留槽位' },
    duration: { en: 'In Preparation', zh: '筹备中' },
    difficultyLabel: { en: 'RESERVED', zh: '待收录' },
    signatureCardIds: [],
    bannedOrLockedCardIds: [],
    placeholderTitle: { en: 'Archive Slot', zh: '档案待收录' },
    placeholderNote: {
      en: 'This national monetary crisis dossier is under archival research and will open in a future EKON chapter.',
      zh: '该国家货币危机档案正在整理史料与宏观模型参数，将在 EKON 后续章节开放。',
    },
  },
  {
    id: 'slot_archive_03',
    code: '03',
    status: 'placeholder',
    name: { en: 'Archive Slot #03', zh: '档案待收录 #03' },
    eraRange: 'RESERVED',
    regionLabel: { en: 'ARCHIVE SLOT · RESERVED', zh: '国家档案 · 预留槽位' },
    duration: { en: 'In Preparation', zh: '筹备中' },
    difficultyLabel: { en: 'RESERVED', zh: '待收录' },
    signatureCardIds: [],
    bannedOrLockedCardIds: [],
    placeholderTitle: { en: 'Archive Slot', zh: '档案待收录' },
    placeholderNote: {
      en: 'This national monetary crisis dossier is under archival research and will open in a future EKON chapter.',
      zh: '该国家货币危机档案正在整理史料与宏观模型参数，将在 EKON 后续章节开放。',
    },
  },
  {
    id: 'slot_archive_04',
    code: '04',
    status: 'placeholder',
    name: { en: 'Archive Slot #04', zh: '档案待收录 #04' },
    eraRange: 'RESERVED',
    regionLabel: { en: 'ARCHIVE SLOT · RESERVED', zh: '国家档案 · 预留槽位' },
    duration: { en: 'In Preparation', zh: '筹备中' },
    difficultyLabel: { en: 'RESERVED', zh: '待收录' },
    signatureCardIds: [],
    bannedOrLockedCardIds: [],
    placeholderTitle: { en: 'Archive Slot', zh: '档案待收录' },
    placeholderNote: {
      en: 'This national monetary crisis dossier is under archival research and will open in a future EKON chapter.',
      zh: '该国家货币危机档案正在整理史料与宏观模型参数，将在 EKON 后续章节开放。',
    },
  },
] as const;

export function getEntryModeMeta(mode: EntryMode): EntryModeMeta {
  return ENTRY_MODES.find((m) => m.id === mode) ?? ENTRY_MODES[2];
}

export function getCountryScenario(id: string): CountryScenarioDossier | undefined {
  return COUNTRY_SCENARIOS.find((s) => s.id === id);
}

/**
 * Returns full CardDef + ban rationale metadata for any signature or banned card in CountrySelectView tooltips.
 */
export function getScenarioCardTooltip(
  cardId: CatalogCardId,
  stage?: StageNumber,
): ScenarioCardTooltipMeta {
  const card = CARD_CATALOG[cardId];
  const stageMeta = stage ? ARGENTINA_SCENARIO.stages?.[stage - 1] : undefined;
  const stageBan = stageMeta?.bannedCardReasons?.[cardId];
  const fallbackBan = ARGENTINA_SCENARIO.bannedCardReasons?.[cardId];
  const isBanned = Boolean(
    stageMeta
      ? stageMeta.bannedOrLockedCardIds.includes(cardId)
      : ARGENTINA_SCENARIO.bannedOrLockedCardIds.includes(cardId),
  );
  const banReason = stageBan ?? fallbackBan;

  return {
    cardId,
    card,
    kind: isBanned ? 'banned' : 'signature',
    banReasonZh: isBanned ? banReason?.zh : undefined,
    banReasonEn: isBanned ? banReason?.en : undefined,
  };
}

export function getStageSignatureCardTooltips(stage: StageNumber): ScenarioCardTooltipMeta[] {
  const stageMeta = ARGENTINA_SCENARIO.stages?.[stage - 1];
  if (!stageMeta) return [];
  return stageMeta.signatureCardIds.map((cardId) => ({
    cardId,
    card: CARD_CATALOG[cardId],
    kind: 'signature' as const,
  }));
}

export function getStageBannedCardTooltips(stage: StageNumber): ScenarioCardTooltipMeta[] {
  const stageMeta = ARGENTINA_SCENARIO.stages?.[stage - 1];
  if (!stageMeta) return [];
  return stageMeta.bannedOrLockedCardIds.map((cardId) => {
    const reason =
      stageMeta.bannedCardReasons[cardId] ?? ARGENTINA_SCENARIO.bannedCardReasons?.[cardId];
    return {
      cardId,
      card: CARD_CATALOG[cardId],
      kind: 'banned' as const,
      banReasonZh: reason?.zh ?? stageMeta.lockNote.zh,
      banReasonEn: reason?.en ?? stageMeta.lockNote.en,
    };
  });
}
