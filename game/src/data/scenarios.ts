import {
  ARGENTINA_STAGES,
  SUBTURN_BRIEFINGS,
  getSubturnBriefing,
  getStageConfig,
} from '../engine/argentinaCampaign';
import { CARD_CATALOG } from '../engine/cards';
import type {
  BilingualText,
  CardDef,
  CatalogCardId,
  CountryId,
  GameState,
  StageNumber,
  Stats,
} from '../engine/types';

export { SUBTURN_BRIEFINGS, getSubturnBriefing };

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
  crisisSummary: BilingualText;
  signatureCardIds: CatalogCardId[];
  bannedOrLockedCardIds: CatalogCardId[];
  bannedCardReasons: Partial<Record<CatalogCardId, BilingualText>>;
  lockNote: BilingualText;
}

export interface SuperEventMeta {
  title: BilingualText;
  subtitle: BilingualText;
  quote: BilingualText;
  quoteAttribution: BilingualText;
  /** Monochrome B&W broadsheet newspaper ink keyframe path */
  artPath: string;
  /** Guaranteed offline fallback artwork path */
  fallbackArtPath: string;
}

export interface CountryScenarioDossier {
  id: CountryId;
  code: string;
  status: 'playable';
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
}

const AR_S1 = ARGENTINA_STAGES[1];
const AR_S2 = ARGENTINA_STAGES[2];

const STAGE1_BANNED_REASONS: Partial<Record<CatalogCardId, BilingualText>> = {
  ar2_currency_board: {
    zh: '《可兑换法（货币局法案）》于 1991 年 4 月通过，在 1946–1990 年第一阶段尚未立法，进入第二阶段后解锁。',
    en: 'The Convertibility Law was enacted in April 1991 and is unavailable during Stage 1 (1946–1990).',
  },
  ar2_corralito: {
    zh: '“围栏（Corralito）”提现冻结令颁布于 2001 年 12 月银行挤兑期间，仅在第二阶段进入牌池。',
    en: 'The Corralito withdrawal freeze belonged to the Dec 2001 bank run and is unavailable in Stage 1.',
  },
  ar2_sovereign_default: {
    zh: '2001 年 12 月主权外债停付发生在 1990 年代美元外债累积之后，仅在第二阶段进入牌池。',
    en: 'The Dec 2001 sovereign default followed 1990s dollar bond accumulation and enters the deck only in Stage 2.',
  },
};

const STAGE2_BANNED_REASONS: Partial<Record<CatalogCardId, BilingualText>> = {
  gl_deficit_print: {
    zh: '《货币局法案》生效期间要求 100% 美元储备对应发钞，依法禁止央行直接印钞填补赤字；须先通过「比索化法令」或「智利浮动制」退出货币局方可解禁。',
    en: 'While the 1991 Currency Board is active, 100% dollar reserve backing legally prohibits Deficit Print until you exit the peg via Pesification or Chile Float.',
  },
  gl_ela_window: {
    zh: '在《货币局法案》1:1 美元硬锚下，央行无法自由增发本币作为最后贷款人，因此禁用「贴现窗口」；须先退出货币局，或使用不受体制限制的「瑞士央行兜底」。',
    en: 'Under the 1:1 Currency Board, the central bank cannot issue domestic currency as Lender of Last Resort, blocking the Discount Window until peg exit (unless using SNB Backstop).',
  },
  ar1_bcra_nationalize: {
    zh: '1946 年「央行国有化」体制与 1991 年《货币局法案》的禁止赤字融资条款相冲突，在第二阶段不进入牌池。',
    en: 'The 1946 BCRA Takeover regime conflicts with the 1991 Convertibility Law’s prohibition on deficit financing and is excluded from Stage 2.',
  },
};

const turnsOf = (country: CountryId, stage: StageNumber) => getStageConfig(stage, country).subturns.length;
const stageTurns = (country: CountryId, stage: StageNumber): BilingualText => ({ zh: `共 ${turnsOf(country, stage)} 回合`, en: `${turnsOf(country, stage)} turns` });
const allTurns = (country: CountryId): BilingualText => {
  const sum = turnsOf(country, 1) + turnsOf(country, 2);
  return { zh: `两阶段 · 共 ${sum} 回合`, en: `2 stages · ${sum} turns` };
};

export const ARGENTINA_SCENARIO: CountryScenarioDossier = {
  id: 'argentina',
  code: 'AR',
  status: 'playable',
  name: { en: 'Argentine Republic', zh: '阿根廷共和国' },
  eraRange: '1946–2002',
  regionLabel: { en: 'SOUTH AMERICA · BCRA ARCHIVE', zh: '南美洲 · 阿根廷央行档案' },
  duration: allTurns('argentina'),
  difficultyLabel: { en: 'ARCHIVE · 1946–2002', zh: '档案编号 · 1946–2002' },
  overviewSummary: {
    en: 'Follow 56 years of Argentine monetary policy—from 1946 central bank nationalization and 1989’s 3,079% inflation peak to the 1991 dollar peg, 2001 bank run, and sovereign default.',
    zh: '涵盖 1946 至 2002 年阿根廷货币史：从央行国有化与 1989 年 3,079% 通胀峰值，到 1991 年美元货币局、2001 年银行挤兑与主权外债违约。',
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
    en: 'While the Currency Board is active in Stage 2, Deficit Print, Discount Window, and BCRA Takeover are restricted until peg exit.',
    zh: '第二阶段《货币局法案》生效期间禁用「赤字印钞」「贴现窗口」与「央行国有化」，须先退出货币局方可解禁。',
  },
  superEvent: {
    title: { en: 'ARGENTINA 1946–2002', zh: '阿根廷 1946–2002' },
    subtitle: {
      en: 'Inflation, Convertibility & Corralito',
      zh: '通胀、货币局与存款冻结',
    },
    quote: {
      en: '“Whoever deposited dollars will receive dollars; whoever deposited pesos will receive pesos.”',
      zh: '“存入美元的人将领回美元，存入比索的人将领回比索。”',
    },
    quoteAttribution: {
      en: '— Eduardo Duhalde, Inaugural Address to Congress, January 2, 2002',
      zh: '——阿根廷总统爱德华多·杜阿尔德，国会就职演说，2002 年 1 月 2 日',
    },
    artPath: './assets/art/super_event_argentina.webp',
    fallbackArtPath: './assets/art/art_corralito_2001.webp',
  },
  stages: [
    {
      stage: 1,
      period: AR_S1.period,
      title: AR_S1.title,
      duration: stageTurns('argentina', 1),
      startingStats: { ...AR_S1.initialStats },
      bossName: AR_S1.boss.name,
      bossStartP: AR_S1.boss.power,
      bossTargetP: AR_S1.boss.targetP,
      bossMaxControlP: AR_S1.boss.maxControlP,
      crisisSummary: {
        en: `Initial Pressure ${AR_S1.boss.power} · Containment <= ${AR_S1.boss.targetP} · Collapse > ${AR_S1.boss.maxControlP}`,
        zh: `初始压力 ${AR_S1.boss.power} · 化解阈值 ≤ ${AR_S1.boss.targetP} · 失控红线 > ${AR_S1.boss.maxControlP}`,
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
        en: '1991 Convertibility and 2001 crisis policies are not yet enacted in Stage 1.',
        zh: '1991 年货币局与 2001 年冻结、违约类政策在第一阶段尚未启用。',
      },
    },
    {
      stage: 2,
      period: AR_S2.period,
      title: AR_S2.title,
      duration: stageTurns('argentina', 2),
      startingStats: { ...AR_S2.initialStats },
      bossName: AR_S2.boss.name,
      bossStartP: AR_S2.boss.power,
      bossTargetP: AR_S2.boss.targetP,
      bossMaxControlP: AR_S2.boss.maxControlP,
      crisisSummary: {
        en: `Initial Pressure ${AR_S2.boss.power} · Containment <= ${AR_S2.boss.targetP} · Collapse > ${AR_S2.boss.maxControlP}`,
        zh: `初始压力 ${AR_S2.boss.power} · 化解阈值 ≤ ${AR_S2.boss.targetP} · 失控红线 > ${AR_S2.boss.maxControlP}`,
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
        en: 'Currency Board legally prohibits Deficit Print and Discount Window until peg exit.',
        zh: '「货币局法案」生效期间禁用「赤字印钞」与「贴现窗口」，须退出货币局或使用「瑞士央行兜底」。',
      },
    },
  ],
};

function comparisonStage(
  country: CountryId, stage: StageNumber, signatureCardIds: CatalogCardId[],
  bannedOrLockedCardIds: CatalogCardId[], lockNote: BilingualText,
): StageDossierMeta {
  const cfg = getStageConfig(stage, country);
  const { name, power, targetP, maxControlP } = cfg.boss;
  return {
    stage, title: cfg.title, period: cfg.period,
    duration: stageTurns(country, stage),
    startingStats: cfg.initialStats, bossName: name, bossStartP: power,
    bossTargetP: targetP, bossMaxControlP: maxControlP,
    crisisSummary: {
      zh: `初始压力 ${power} · 化解阈值 ≤ ${targetP} · 失控红线 > ${maxControlP}`,
      en: `Initial Pressure ${power} · Containment ≤ ${targetP} · Collapse > ${maxControlP}`,
    },
    signatureCardIds, bannedOrLockedCardIds, lockNote,
    bannedCardReasons: Object.fromEntries(bannedOrLockedCardIds.map(id => [id, lockNote])),
  };
}

function comparisonDossier(
  id: 'germany' | 'zimbabwe', code: string, name: BilingualText, regionLabel: BilingualText,
  superEvent: SuperEventMeta, stages: [StageDossierMeta, StageDossierMeta],
): CountryScenarioDossier {
  const eraRange = `${stages[0].period.split('–')[0]}–${stages[1].period.split('–')[1]}`;
  return {
    id, code, name, eraRange, regionLabel, status: 'playable', superEvent, stages,
    duration: allTurns(id),
    difficultyLabel: superEvent.subtitle, overviewSummary: superEvent.quote,
    startingStats: stages[0].startingStats,
    signatureCardIds: [...new Set(stages.flatMap(s => s.signatureCardIds))],
    bannedOrLockedCardIds: stages[0].bannedOrLockedCardIds,
    bannedCardReasons: stages[0].bannedCardReasons,
  };
}

export const GERMANY_SCENARIO = comparisonDossier(
  'germany', 'DE', { zh: '德国', en: 'Germany' }, { zh: '欧洲 · 德国货币档案', en: 'Europe · German monetary archive' },
  {
    title: { zh: '德国 1914–1948', en: 'Germany 1914–1948' },
    subtitle: { zh: '两次货币改革', en: 'Two Currency Reforms' },
    quote: {
      zh: '“要颠覆现有的社会基础，再没有比败坏货币更隐秘、更稳妥的办法了。”',
      en: '“There is no subtler, no surer means of overturning the existing basis of society than to debauch the currency.”',
    },
    quoteAttribution: { zh: '——约翰·梅纳德·凯恩斯，《和约的经济后果》，1919 年', en: '— John Maynard Keynes, The Economic Consequences of the Peace, 1919' },
    artPath: './assets/art/art_intl_germany_rentenmark.webp',
    fallbackArtPath: './assets/art/art_enemy_hyperinflation.webp',
  },
  [
    comparisonStage('germany', 1,
      ['gl_deficit_print', 'gl_tax_bureau', 'gl_fiscal_austerity', 'intl_germany_rentenmark'],
      ['ar2_currency_board', 'ar2_corralito'],
      { zh: '本阶段聚焦战债与纸马克，阿根廷的货币局与限提措施不进入德国牌库。', en: 'This stage covers war debt and the paper mark. Argentine peg and withdrawal rules are excluded.' }),
    comparisonStage('germany', 2,
      ['gl_price_control', 'gl_fx_intervene', 'intl_sweden_securum', 'intl_brazil_urv'],
      ['intl_germany_rentenmark', 'ar1_plan_bonex'],
      { zh: '1948 年西部推行德国马克改革。本阶段不再发放地租马克，也不使用阿根廷的定存换债。', en: 'The western zones introduced the Deutsche Mark. The Rentenmark and Argentina’s Bonex plan are outside this deck.' }),
  ],
);

export const ZIMBABWE_SCENARIO = comparisonDossier(
  'zimbabwe', 'ZW', { zh: '津巴布韦', en: 'Zimbabwe' }, { zh: '非洲 · 津巴布韦货币档案', en: 'Africa · Zimbabwe monetary archive' },
  {
    title: { zh: '津巴布韦 2000–2019', en: 'Zimbabwe 2000–2019' },
    subtitle: { zh: '恶性通胀与多币制', en: 'Hyperinflation & Multicurrency' },
    quote: {
      zh: '“取回自己的钱，何须别人许可。”',
      en: '“You don’t need permission to claim your own money.”',
    },
    quoteAttribution: { zh: '——津巴布韦工会大会主席洛夫莫尔·马通博，2008 年 11 月', en: '— Lovemore Matombo, Zimbabwe Congress of Trade Unions, November 2008' },
    artPath: './assets/art/art_enemy_hyperinflation.webp',
    fallbackArtPath: './assets/art/art_fiscal_monetization.webp',
  },
  [
    comparisonStage('zimbabwe', 1,
      ['gl_deficit_print', 'gl_tax_bureau', 'intl_brazil_urv', 'intl_germany_rentenmark'],
      ['ar2_currency_board', 'ar2_corralito'],
      { zh: '这两张牌对应阿根廷的货币局和限提政策。本阶段使用财政、汇率与货币改革工具应对高通胀。', en: 'Argentina’s peg and withdrawal policies are excluded. This stage focuses on fiscal and monetary responses to hyperinflation.' }),
    comparisonStage('zimbabwe', 2,
      ['gl_reserve_pool', 'gl_fx_intervene', 'intl_swiss_ela', 'gl_rate_hike'],
      ['gl_deficit_print', 'gl_ela_window'],
      { zh: '多币制下央行不能自行增发美元。为体现外币现金约束，本阶段禁用赤字印钞与贴现窗口。', en: 'The central bank cannot issue US dollars. Both domestic issuance tools are excluded to reflect the foreign-cash constraint.' }),
  ],
);

export const COUNTRY_SCENARIOS: readonly CountryScenarioDossier[] = [
  ARGENTINA_SCENARIO, GERMANY_SCENARIO, ZIMBABWE_SCENARIO,
];

export function getCountryScenario(id: string): CountryScenarioDossier | undefined {
  return COUNTRY_SCENARIOS.find(s => s.id === id);
}

export function getScenarioCardTooltip(
  cardId: CatalogCardId, stage?: StageNumber, country: CountryId = 'argentina',
): ScenarioCardTooltipMeta {
  const dossier = getCountryScenario(country)!;
  const meta = stage ? dossier.stages![stage - 1] : dossier;
  const banned = meta.bannedOrLockedCardIds.includes(cardId);
  const reason = banned && meta.bannedCardReasons?.[cardId];
  return {
    cardId, card: CARD_CATALOG[cardId], kind: banned ? 'banned' : 'signature',
    banReasonZh: reason ? reason.zh : undefined,
    banReasonEn: reason ? reason.en : undefined,
  };
}

export function getStageSignatureCardTooltips(stage: StageNumber, country: CountryId = 'argentina'): ScenarioCardTooltipMeta[] {
  return getCountryScenario(country)!.stages![stage - 1].signatureCardIds
    .map(id => getScenarioCardTooltip(id, stage, country));
}

export function getStageBannedCardTooltips(stage: StageNumber, country: CountryId = 'argentina'): ScenarioCardTooltipMeta[] {
  return getCountryScenario(country)!.stages![stage - 1].bannedOrLockedCardIds
    .map(id => getScenarioCardTooltip(id, stage, country));
}

export function getScenarioOutcome(state: GameState): BilingualText {
  if (state.outcome === 'defeat' && state.defeatDetail) return state.defeatDetail;
  const first = state.stage === 1;
  let summary: BilingualText;
  if (state.country === 'germany') {
    summary = first
      ? { zh: '纸马克危机暂告一段落。要长期稳住币值，财政须摆脱对央行发钞的依赖。', en: 'The paper-mark crisis has passed. Lasting price stability requires a budget that no longer depends on money creation.' }
      : { zh: '你保住了实体产出。行政限价会掩盖商品短缺，供应能否恢复才是货币恢复购买力的关键。', en: 'Output survived. Price controls hide shortages; restoring supply determines whether money regains purchasing power.' };
  } else if (state.country === 'zimbabwe') {
    summary = first
      ? { zh: '你渡过了本币信用危机。下一阶段改用多种货币流通，但商业银行无法依靠本国央行随时补充美元现钞。', en: 'You passed the local-currency crisis. Multiple currencies follow next, where banks cannot rely on the domestic central bank to print US dollars.' }
      : { zh: '你守住了银行的现金兑付防线。恢复本币发行权后，财政纪律与市场信心将共同决定汇率与物价。', en: 'Banks met the cash shock. Once domestic issuance returns, fiscal discipline and market confidence shape prices and the exchange rate.' };
  } else {
    if (state.outcome === 'clean_victory') {
      return first
        ? {
            en: 'You curbed fiscal monetization and stabilized inflation expectations, avoiding Argentina’s 1989 3,079% inflation peak.',
            zh: '你控制住了财政赤字货币化并稳定了通胀预期，避免了 1989 年 3,079% 的高通胀危机。',
          }
        : {
            en: 'By exiting the rigid exchange peg in time and isolating bad bank assets, you prevented the 2001 deposit freeze and sovereign default.',
            zh: '通过有序退出固定汇率并剥离商业银行不良资产，你避免了 2001 年存款冻结与主权违约。',
          };
    }
    if (first) return {
      en: 'All three indicators stayed above zero and Crisis Pressure remained below the collapse limit, though residual pressure carries into 1991.',
      zh: '三项指标均未归零，危机压力亦控制在失控红线以内，但剩余压力仍会延续至 1991 年第二阶段。',
    };
    return state.routeBranch === 'B'
      ? {
          en: 'You avoided the 2001 deposit freeze via a managed float, though final Crisis Pressure stayed above the containment threshold.',
          zh: '你通过浮动汇率避免了 2001 年存款冻结，但终局危机压力仍略高于化解阈值。',
        }
      : {
          en: 'You survived the 2001 bank run through withdrawal freezes at a heavy Real Output cost. Try Route B to compare a floating exit and bad-asset carve-out.',
          zh: '你通过限制提现等措施渡过了 2001 年银行挤兑，但实体产出与信用受损较重。可尝试路线 B，对比汇率浮动与不良资产剥离方案。',
        };
  }
  return state.outcome === 'pyrrhic_victory'
    ? { zh: summary.zh + ' 终局危机压力仍高于化解阈值。', en: summary.en + ' Final pressure remains above the containment threshold.' }
    : summary;
}
