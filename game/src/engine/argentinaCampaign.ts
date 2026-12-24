import type {
  CatalogCardId,
  CountryId,
  GameMode,
  StageConfig,
  StageNumber,
  SubturnBriefing,
  SubturnNumber,
} from './types';
import { ZIMBABWE_STAGES, GERMANY_STAGES } from './comparisonCampaigns';

export const GLOBAL_DECK_CARDS: CatalogCardId[] = [
  'gl_deficit_print',
  'gl_rate_hike',
  'gl_fiscal_austerity',
  'gl_fx_intervene',
  'gl_price_control',
  'gl_reserve_pool',
  'gl_ela_window',
  'gl_tax_bureau',
  'gl_capital_control',
  'gl_debt_restructure',
];

export const STAGE1_ARGENTINA_CARDS: CatalogCardId[] = [
  'ar1_bcra_nationalize',
  'ar1_rodrigazo_adjust',
  'ar1_austral_plan',
  'ar1_price_commission',
  'ar1_plan_bonex',
  'ar1_indep_charter_draft',
];

export const STAGE2_ARGENTINA_CARDS: CatalogCardId[] = [
  'ar2_currency_board',
  'ar2_imf_blindaje',
  'ar2_patacones',
  'ar2_corralito',
  'ar2_sovereign_default',
  'ar2_pesification_shock',
];

export const INTL_COMPARATOR_CARDS: CatalogCardId[] = [
  'intl_chile_float',
  'intl_sweden_securum',
  'intl_brazil_urv',
  'intl_germany_rentenmark',
  'intl_swiss_ela',
];

export const ARGENTINA_STAGES: Record<StageNumber, StageConfig> = {
  1: {
    stage: 1,
    period: '1946–1990',
    title: {
      en: 'Stage 1: Fiscal Dominance & Inflation',
      zh: '第一阶段：财政主导与通胀（1946–1990）',
    },
    subtitle: {
      en: 'BCRA Nationalization, Plan Austral & 1989 Inflation Peak',
      zh: '央行国有化、奥币计划与 1989 年通胀峰值',
    },
    initialStats: { CT: 46, FS: 46, RO: 44 },
    boss: {
      id: 'boss_hyperinflation_spiral',
      name: {
        en: 'Runaway Inflation',
        zh: '通胀失控',
      },
      subtitle: {
        en: 'Fiscal Monetization & Expectations Crisis',
        zh: '财政货币化与预期失控',
      },
      targetStat: 'CT',
      baseFactor: 0,
      power: 62,
      targetP: 16,
      maxControlP: 26,
    },
    // Inflation along the scripted historical route (played and compared in verify.ts, Run 1A)
    historicalInflationRef: [18.0, 71.2, 158.7, 181.2, 113.8],
    subturns: [
      {
        subturn: 1,
        yearLabel: '1946–1974',
        until: '1974',
        record: { en: 'Inflation of 24% in 1974', zh: '1974 年通胀 24%' },
        shock: { ms: 1, dlf: 1 },
        headline: {
          en: 'BCRA Nationalization & Deficit Printing',
          zh: '央行国有化与赤字印钞',
        },
        bossPowerIncrease: 0,
        spawnEnemyId: 'em_fiscal_deficit',
        spawnEnemyIds: ['em_fiscal_deficit', 'em_credit_downgrade'],
        historicalHand: [
          'ar1_bcra_nationalize',
          'gl_price_control',
          'ar1_price_commission',
          'gl_deficit_print',
          'intl_germany_rentenmark',
        ],
        milestoneCardIds: ['ar1_bcra_nationalize'],
      },
      {
        subturn: 2,
        yearLabel: '1975–1984',
        until: '1984',
        record: { en: 'Inflation of 444% in 1976', zh: '1976 年通胀 444%' },
        shock: { piE: 8, md: -1, rp: 2 },
        headline: {
          en: 'El Rodrigazo & Foreign Debt',
          zh: '休克调价与外债',
        },
        bossPowerIncrease: 26,
        spawnEnemyId: 'em_wage_price_spiral',
        spawnEnemyIds: ['em_wage_price_spiral', 'em_sovereign_debt'],
        historicalHand: [
          'ar1_rodrigazo_adjust',
          'gl_price_control',
          'gl_tax_bureau',
          'gl_debt_restructure',
          'intl_brazil_urv',
        ],
        milestoneCardIds: ['ar1_rodrigazo_adjust'],
      },
      {
        subturn: 3,
        yearLabel: '1985–1988',
        until: '1988',
        record: { en: 'Inflation of 672% in 1985', zh: '1985 年通胀 672%' },
        shock: { piE: 4, res: -2, dep: -2 },
        headline: {
          en: 'Plan Austral & the Price Freeze',
          zh: '奥币计划与物价冻结',
        },
        bossPowerIncrease: 28,
        spawnEnemyId: 'em_fiscal_deficit',
        spawnEnemyIds: ['em_fiscal_deficit', 'em_panic_rumor'],
        historicalHand: [
          'ar1_austral_plan',
          'gl_price_control',
          'gl_reserve_pool',
          'gl_fx_intervene',
          'gl_rate_hike',
        ],
        milestoneCardIds: ['ar1_austral_plan'],
      },
      {
        subturn: 4,
        yearLabel: '1989–1990',
        until: '1990',
        record: { en: 'Inflation of 3,079% in 1989', zh: '1989 年通胀 3,079%' },
        shock: { piE: 15, md: -2, res: -3, dep: -3 },
        headline: {
          en: '1989 Inflation Peak & Plan Bonex',
          zh: '1989 年通胀峰值与定存换债',
        },
        bossPowerIncrease: 29,
        spawnEnemyId: 'em_parallel_dollar',
        spawnEnemyIds: ['em_parallel_dollar', 'em_shadow_mint', 'em_vulture_fund'],
        historicalHand: [
          'curse_black_fx',
          'gl_deficit_print',
          'gl_price_control',
          'ar1_plan_bonex',
          'ar1_indep_charter_draft',
        ],
        milestoneCardIds: ['ar1_plan_bonex'],
      },
    ],
    freeDeckBase: [
      ...GLOBAL_DECK_CARDS,
      ...STAGE1_ARGENTINA_CARDS,
      ...INTL_COMPARATOR_CARDS,
    ],
  },

  2: {
    stage: 2,
    period: '1991–2002',
    title: {
      en: 'Stage 2: Currency Board & Corralito',
      zh: '第二阶段：货币局与存款冻结（1991–2002）',
    },
    subtitle: {
      en: 'Convertibility Peg, Bank Run & Sovereign Default',
      zh: '兑换法锚定、银行挤兑与外债违约',
    },
    initialStats: { CT: 44, FS: 44, RO: 44 },
    boss: {
      id: 'boss_bank_run_tsunami',
      name: {
        en: 'Bank Run & Default',
        zh: '银行挤兑与违约',
      },
      subtitle: {
        en: 'Deposit Run & Peg Collapse',
        zh: '部分准备金挤兑与汇率脱钩',
      },
      targetStat: 'FS',
      baseFactor: 0,
      power: 56,
      targetP: 16,
      maxControlP: 27,
    },
    // Inflation along the scripted historical route (played and compared in verify.ts, Run 2)
    historicalInflationRef: [20.8, 14.5, 15.6, 25.6, 44.4],
    subturns: [
      {
        subturn: 1,
        yearLabel: '1991–1994',
        until: '1994',
        record: { en: 'Inflation of 3.9% by late 1994', zh: '1994 年末通胀 3.9%' },
        shock: { slf: 1, dlf: 2 },
        headline: {
          en: 'Convertibility Law & Reserve Pool',
          zh: '货币局法案与外储防线',
        },
        bossPowerIncrease: 0,
        spawnEnemyId: 'em_sovereign_debt',
        spawnEnemyIds: ['em_sovereign_debt', 'em_flight_wave'],
        historicalHand: [
          'gl_deficit_print',
          'gl_ela_window',
          'ar2_currency_board',
          'gl_reserve_pool',
          'intl_brazil_urv',
        ],
        milestoneCardIds: ['ar2_currency_board'],
      },
      {
        subturn: 2,
        yearLabel: '1995–2000',
        until: '2000',
        record: { en: 'Prices fell 1.8% in 1999', zh: '1999 年物价下跌 1.8%' },
        shock: { res: -3, dep: -3, dlf: 1, rp: 2 },
        headline: {
          en: 'Tequila Shock & Recession',
          zh: '龙舌兰冲击与衰退',
        },
        bossPowerIncrease: 28,
        spawnEnemyId: 'em_contagion_core',
        spawnEnemyIds: ['em_contagion_core', 'em_fiscal_deficit'],
        historicalHand: [
          'ar2_imf_blindaje',
          'gl_fiscal_austerity',
          'gl_ela_window',
          'gl_debt_restructure',
          'gl_rate_hike',
        ],
        milestoneCardIds: ['ar2_imf_blindaje'],
      },
      {
        subturn: 3,
        yearLabel: '2001 (Q1–Q3)',
        until: '2001/9',
        record: { en: 'Prices fell 1.5% in 2001', zh: '2001 年物价下跌 1.5%' },
        shock: { res: -6, dep: -6, slf: -2, rp: 3 },
        headline: {
          en: 'Bank Run & Exchange-Rate Fork',
          zh: '存款挤兑与汇率分叉',
        },
        bossPowerIncrease: 28,
        spawnEnemyId: 'em_bank_run_mob',
        spawnEnemyIds: ['em_bank_run_mob', 'em_credit_downgrade'],
        historicalHand: [
          'ar2_patacones',
          'gl_fx_intervene',
          'gl_debt_restructure',
          'intl_chile_float',
          'intl_sweden_securum',
        ],
        milestoneCardIds: ['ar2_patacones'],
      },
      {
        subturn: 4,
        yearLabel: 'Dec 2001 – Jan 2002',
        until: '2002/1',
        record: { en: 'Inflation of 41% in 2002', zh: '2002 年通胀 41%' },
        shock: { slf: -2, rp: 4, piE: 4 },
        headline: {
          en: 'Corralito Freeze & Sovereign Default',
          zh: '存款冻结与主权违约',
        },
        bossPowerIncrease: 28,
        spawnEnemyId: 'em_speculative_attack',
        spawnEnemyIds: ['em_speculative_attack', 'em_contagion_core', 'em_vulture_fund'],
        // Route A (intl_chile_float NOT active)
        historicalHand: [
          'curse_patacon',
          'ar2_corralito',
          'ar2_sovereign_default',
          'ar2_pesification_shock',
          'gl_reserve_pool',
        ],
        // Route B (intl_chile_float replaced the fixed peg)
        historicalHandRouteB: [
          'gl_debt_restructure',
          'gl_fx_intervene',
          'intl_swiss_ela',
          'gl_rate_hike',
          'gl_capital_control',
        ],
        milestoneCardIds: ['ar2_corralito'],
      },
    ],
    freeDeckBase: [
      ...GLOBAL_DECK_CARDS,
      ...STAGE2_ARGENTINA_CARDS,
      ...INTL_COMPARATOR_CARDS,
    ],
  },
};

export function getStageConfig(stage: StageNumber, country: CountryId = 'argentina'): StageConfig {
  if (country === 'germany') return GERMANY_STAGES[stage];
  if (country === 'zimbabwe') return ZIMBABWE_STAGES[stage];
  return ARGENTINA_STAGES[stage];
}

function buildBriefing(input: {
  key: string;
  stage: StageNumber;
  subturn: SubturnNumber;
  mode?: 'random' | 'historical';
  headlineZh: string;
  headlineEn: string;
  bodyZh: string;
  bodyEn: string;
}): SubturnBriefing {
  const zhCharCount = (input.headlineZh + input.bodyZh).replace(/[\s\p{P}\p{S}]/gu, '').length;
  const durationSec = Math.min(15, Math.max(6, Math.ceil(zhCharCount / 7)));
  return {
    key: input.key,
    stage: input.stage,
    subturn: input.subturn,
    mode: input.mode,
    headlineZh: input.headlineZh,
    headlineEn: input.headlineEn,
    bodyZh: input.bodyZh,
    bodyEn: input.bodyEn,
    durationSec,
  };
}

export const SUBTURN_BRIEFINGS: Record<string, SubturnBriefing> = {
  // --- HISTORICAL CAMPAIGN: STAGE 1 (1946–1990) ---
  s1_t1: buildBriefing({
    key: 's1_t1',
    stage: 1,
    subturn: 1,
    mode: 'historical',
    headlineZh: '央行国有化',
    headlineEn: '1946–1974 · Nationalization of the Central Bank',
    bodyZh:
      '1946 年，阿根廷政府颁布法令将中央银行与商业银行存款收归国有，结束了 1935 年建立的独立治理架构。此后财政支出超出税收时，政府频繁直接向央行透支发钞，货币供给持续扩张，引发长期通货膨胀。',
    bodyEn:
      'In 1946 Argentina nationalized the central bank (BCRA) and commercial bank deposits, ending its 1935 independent charter. Whenever public spending outran tax revenue, the treasury relied on direct base-money creation, fueling persistent inflation.',
  }),

  s1_t2: buildBriefing({
    key: 's1_t2',
    stage: 1,
    subturn: 2,
    mode: 'historical',
    headlineZh: '休克调价',
    headlineEn: '1975–1984 · El Rodrigazo and Foreign Debt',
    bodyZh:
      '1975 年 6 月，经济部长罗德里戈把美元官价一次上调约 160%，燃料价格最多上调 180%，次年通胀率达到 444%。此后工资与合同普遍跟着物价调整，政府大量举借外债，1982 年债务危机后又回头依靠央行发钞。',
    bodyEn:
      'In June 1975 minister Celestino Rodrigo raised the official dollar rate by about 160% and fuel prices by up to 180%; inflation hit 444% in 1976. Wages and contracts then followed prices, and the state borrowed abroad until the 1982 debt crisis sent it back to printing.',
  }),

  s1_t3: buildBriefing({
    key: 's1_t3',
    stage: 1,
    subturn: 3,
    mode: 'historical',
    headlineZh: '奥币计划',
    headlineEn: '1985–1988 · Plan Austral and the Price Freeze',
    bodyZh:
      '1985 年 6 月，政府以 1 奥斯特拉尔兑换 1,000 旧比索，同时冻结物价、工资与汇率，月通胀率从近 30% 降到 2% 左右。但财政赤字没有消除，发钞再度增加，守住汇率不断消耗外储，到 1988 年通胀重新加速。',
    bodyEn:
      'In June 1985 one austral replaced 1,000 old pesos while prices, wages and the exchange rate were frozen. Monthly inflation fell from nearly 30% to about 2%. Deficits remained, printing resumed, defending the rate used up reserves, and by 1988 inflation was speeding up again.',
  }),

  s1_t4: buildBriefing({
    key: 's1_t4',
    stage: 1,
    subturn: 4,
    mode: 'historical',
    headlineZh: '通胀峰值',
    headlineEn: '1989–1990 · 3,079% CPI Peak and Plan Bonex',
    bodyZh:
      '1989 年阿根廷年通胀率升至 3,079%，7 月单月涨幅达 196.6%。商户频繁调整标价，居民普遍将本币兑换为美元，多地爆发物价抗议。1990 年初，政府实施博内克斯计划，将银行定期存款强制置换为十年期美元债券以收缩流动性。',
    bodyEn:
      'In 1989 annual inflation reached 3,079% (196.6% in July alone). Merchants repriced goods multiple times a day, households converted pay into US dollars, and food protests spread—prompting 1990’s Plan Bonex to convert time deposits into 10-year bonds to drain liquidity.',
  }),

  // --- HISTORICAL CAMPAIGN: STAGE 2 (1991–2002) ---
  s2_t1: buildBriefing({
    key: 's2_t1',
    stage: 2,
    subturn: 1,
    mode: 'historical',
    headlineZh: '货币局法案',
    headlineEn: '1991–1994 · The Convertibility Law and Dollar Debt',
    bodyZh:
      '1991 年阿根廷通过《可兑换法》，立法规定 1 比索等于 1 美元且须由 100% 外汇储备背书，三年内年通胀率降至 3.9%。但央行由此丧失自主发钞与最后贷款人职能，财政缺口主要依赖发行美元外债弥补，债务负担不断累积。',
    bodyEn:
      'Argentina’s 1991 Convertibility Law fixed 1 Peso = 1 USD with 100% reserve backing, lowering annual inflation to 3.9% within three years. In return, the central bank gave up Lender-of-Last-Resort issuance while dollar foreign debt steadily accumulated.',
  }),

  s2_t2: buildBriefing({
    key: 's2_t2',
    stage: 2,
    subturn: 2,
    mode: 'historical',
    headlineZh: '龙舌兰冲击',
    headlineEn: '1995–2000 · Tequila Shock and Recession',
    bodyZh:
      '1994 年底墨西哥比索贬值，资金随即撤离阿根廷，储户大量提款，而货币局不允许央行自由放贷救助。1998 年起经济陷入衰退，物价转为下跌，税收减少。2000 年 12 月，国际货币基金组织牵头提供约 400 亿美元的“金融装甲”贷款。',
    bodyEn:
      'Mexico’s devaluation in December 1994 pulled capital and deposits out of Argentina while the currency board barred free central-bank lending. Recession began in 1998, prices fell and tax revenue shrank. In December 2000 the IMF led a rescue package of about $40 billion.',
  }),

  s2_t3: buildBriefing({
    key: 's2_t3',
    stage: 2,
    subturn: 3,
    mode: 'historical',
    headlineZh: '存款挤兑',
    headlineEn: '2001 · Systemic Bank Run and Provincial Patacones',
    bodyZh:
      '2001 年阿根廷进入第四年经济衰退，财政困难的地方省份自行发行“帕塔空”等地方债券用于支付薪资，动摇了市场对 1:1 美元承诺的信心。储户集中提取美元现钞，一年内约两成银行存款流失，准备金趋紧。',
    bodyEn:
      'In its fourth year of recession in 2001, cash-strapped provinces issued Patacones bonds to pay salaries, undermining market faith in the 1:1 dollar peg. Depositors withdrew roughly 20% of bank deposits over the year, depleting banking reserves.',
  }),

  s2_t4: buildBriefing({
    key: 's2_t4',
    stage: 2,
    subturn: 4,
    mode: 'historical',
    headlineZh: '存款冻结令',
    headlineEn: 'Dec 2001 – Jan 2002 · Corralito and $95B Default',
    bodyZh:
      '2001 年 12 月 1 日，政府实施“围栏（Corralito）”冻结令，限制每周仅可提取 250 美元，引发全国抗议与政府更迭。12 月 23 日国会宣布停付约千亿美元外债；次年 1 月废除货币局，比索大幅贬值，实际 GDP 萎缩 10.9%。',
    bodyEn:
      'On Dec 1, 2001, the government imposed the Corralito cap limiting withdrawals to $250/week, triggering nationwide protests and rapid presidential turnover. On Dec 23 Congress halted ~$95B–$100B in foreign debt; in Jan 2002 Convertibility ended and real GDP fell 10.9%.',
  }),

  s2_t4_b: buildBriefing({
    key: 's2_t4_b',
    stage: 2,
    subturn: 4,
    mode: 'historical',
    headlineZh: '浮动汇率退出',
    headlineEn: 'Dec 2001 · Floating Exit and Backstop Defense',
    bodyZh:
      '1999 年智利依托财政纪律平稳退出汇率区间，1992 年瑞典通过 Securum 坏账银行集中剥离违约贷款。本局已通过浮动汇率避免存款冻结，但仍需应对市场对新汇率体制的抛售检验。',
    bodyEn:
      'Chile exited its exchange-rate band in 1999 on fiscal discipline, and Sweden separated defaulted loans through Securum in 1992. Having avoided a deposit freeze via floating rates, you now face a final market test of the new exchange regime.',
  }),

  // --- RANDOM SIMULATION BRIEFINGS ---
  random_s1_t1: buildBriefing({
    key: 'random_s1_t1',
    stage: 1,
    subturn: 1,
    mode: 'random',
    headlineZh: '赤字与印钞',
    headlineEn: '1946–1974 · Fiscal Deficits and Money Creation',
    bodyZh:
      '1946 年起阿根廷财政长期依靠央行发钞弥补赤字，货币供给扩张持续推高通胀预期。本局牌库已随机洗牌，请结合抽到的政策牌稳定当前局势。',
    bodyEn:
      'Beginning in 1946, persistent fiscal deficits relied on central-bank money creation, pushing inflation expectations higher. Your policy deck has been shuffled; stabilize the opening shock with the cards drawn.',
  }),

  random_s1_t2: buildBriefing({
    key: 'random_s1_t2',
    stage: 1,
    subturn: 2,
    mode: 'random',
    headlineZh: '物价螺旋',
    headlineEn: '1975–1984 · Wage-Price Spiral and Foreign Debt',
    bodyZh:
      '1975 年大幅贬值后，工资与物价互相追赶，通胀自我强化，外债也同步攀升。本回合的两张敌方牌都有阻挡效果，请先清理它们，再直接压低危机压力。',
    bodyEn:
      'After the 1975 devaluation wages and prices chased each other, inflation fed itself and foreign debt climbed. Both enemy cards of this turn Block; clear them before reducing Crisis Pressure directly.',
  }),

  random_s1_t3: buildBriefing({
    key: 'random_s1_t3',
    stage: 1,
    subturn: 3,
    mode: 'random',
    headlineZh: '新币试验',
    headlineEn: '1985–1988 · A New Currency on Trial',
    bodyZh:
      '1985 年发行的新币一度压低了物价，但赤字与发钞没有停止，市场信心很快回落。本回合的「财政赤字」每存活一回合就会变强，请尽早清理，为最后的压力判定留出余量。',
    bodyEn:
      'The new currency of 1985 slowed prices for a while, but deficits and printing went on and confidence faded. This turn’s Fiscal Deficit card grows with every turn it survives; clear it early and leave room for the final pressure check.',
  }),

  random_s1_t4: buildBriefing({
    key: 'random_s1_t4',
    stage: 1,
    subturn: 4,
    mode: 'random',
    headlineZh: '地下美元',
    headlineEn: '1989–1990 · Currency Substitution and Resolution',
    bodyZh:
      '1989 年通胀率突破 3,000%，本币丧失储值与定价职能，民间资金转向非正规美元市场。本回合为第一阶段最终回合，须保持三项指标高于 0 并将危机压力控制在失控红线（26）以内。',
    bodyEn:
      'As 1989 inflation crossed 3,000%, households abandoned domestic money for informal US dollars. In this final turn of Stage 1, keep all three indicators above 0 and Crisis Pressure at or below 26.',
  }),

  random_s2_t1: buildBriefing({
    key: 'random_s2_t1',
    stage: 2,
    subturn: 1,
    mode: 'random',
    headlineZh: '美元外债',
    headlineEn: '1991–1994 · Dollar Debt and Peg Pressure',
    bodyZh:
      '1991 年货币局法案迅速压低了通胀，但美元外债不断攀升，且央行失去了自由提供流动性的空间。请尽早建立银行护盾，准备应对后续提现冲击。',
    bodyEn:
      'Convertibility curbed inflation in 1991, but dollar foreign debt grew while commercial banks lost central-bank liquidity elasticity. Build banking shields early to prepare for withdrawals.',
  }),

  random_s2_t2: buildBriefing({
    key: 'random_s2_t2',
    stage: 2,
    subturn: 2,
    mode: 'random',
    headlineZh: '危机传染',
    headlineEn: '1995–2000 · Contagion and Recession',
    bodyZh:
      '墨西哥危机引发的资金外流波及阿根廷，1998 年后经济又陷入衰退，赤字扩大。本回合的「连锁抛售潮」会不断生成新的抛盘，请先消灭源头，再加固银行护盾。',
    bodyEn:
      'Capital flight after Mexico’s crisis spread to Argentina, and the recession from 1998 widened the deficit. This turn’s Contagion card keeps spawning new selling; remove the source first, then reinforce your banking shields.',
  }),

  random_s2_t3: buildBriefing({
    key: 'random_s2_t3',
    stage: 2,
    subturn: 3,
    mode: 'random',
    headlineZh: '银行挤兑',
    headlineEn: '2001 · Depositor Withdrawals and Reserves',
    bodyZh:
      '2001 年地方代用券动摇了 1:1 汇率信用，储户集中提现引发反向货币乘数收缩。本回合须权衡加固护盾、绕过体制限制，或提前转向浮动汇率。',
    bodyEn:
      'In 2001 provincial scrip undermined peg credibility and triggered a 20% deposit run. Decide whether to reinforce bank buffers, bypass regime locks, or switch to a floating exchange rate.',
  }),

  random_s2_t4: buildBriefing({
    key: 'random_s2_t4',
    stage: 2,
    subturn: 4,
    mode: 'random',
    headlineZh: '汇率狙击',
    headlineEn: 'Dec 2001 – Jan 2002 · Speculative Attack',
    bodyZh:
      '2001 年底资本外流、空头抛售、提现冻结与外债违约集中出现。本回合为第二阶段最终回合，须保持三项指标高于 0 并将危机压力控制在失控红线（27）以内。',
    bodyEn:
      'Late 2001 combined capital outflows, speculative currency selling, withdrawal freezes, and sovereign default. In this final turn, keep all three indicators above 0 and Crisis Pressure at or below 27.',
  }),
};

export function getSubturnBriefing(
  stage: StageNumber,
  subturn: SubturnNumber,
  mode: GameMode = 'historical',
  routeBranch: 'A' | 'B' | 'custom' = 'A',
  country: CountryId = 'argentina',
): SubturnBriefing {
  if (country !== 'argentina') {
    const script = getStageConfig(stage, country).subturns[subturn - 1];
    const body = script.briefing!;
    const deckMode = mode === 'free' || mode === 'random' ? 'random' : 'historical';
    return buildBriefing({
      key: `${country}_${deckMode}_s${stage}_t${subturn}`,
      stage,
      subturn,
      mode: deckMode,
      headlineZh: script.headline.zh,
      headlineEn: `${script.yearLabel} · ${script.headline.en}`,
      bodyZh: body.zh,
      bodyEn: body.en,
    });
  }
  if (mode === 'random' || mode === 'free') {
    const randKey = `random_s${stage}_t${subturn}`;
    if (SUBTURN_BRIEFINGS[randKey]) {
      return SUBTURN_BRIEFINGS[randKey];
    }
  }
  const histKey = `s${stage}_t${subturn}`;
  if (routeBranch === 'B' && SUBTURN_BRIEFINGS[`${histKey}_b`]) {
    return SUBTURN_BRIEFINGS[`${histKey}_b`];
  }
  return SUBTURN_BRIEFINGS[histKey] ?? SUBTURN_BRIEFINGS.s1_t1;
}
