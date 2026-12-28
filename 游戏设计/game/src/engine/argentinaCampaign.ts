import type {
  CardAPDelta,
  CardId,
  CatalogCardId,
  CountryId,
  EnemyMinionCardId,
  GameMode,
  GameState,
  RandomCampaignPlan,
  StageConfig,
  StageNumber,
  SubturnBriefing,
  SubturnNumber,
  SubturnScript,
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
  'gl_policy_committee',
  'gl_clearing_house',
  'gl_forward_guidance',
  'gl_reserve_release',
  'gl_emergency_decree',
  'gl_zero_deficit_anchor',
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
  'intl_chile_copper_fund',
  'intl_sweden_securum',
  'intl_brazil_urv',
  'intl_germany_rentenmark',
  'intl_germany_kfw',
  'intl_germany_dm_reform',
  'intl_swiss_ela',
  'intl_swiss_swap_line',
];

/** Complete 37-card player policy/unit/regime pool used by Ekon Land random sandbox */
export const ALL_PLAYER_DECK_CARDS: CatalogCardId[] = [
  ...GLOBAL_DECK_CARDS,
  ...STAGE1_ARGENTINA_CARDS,
  ...STAGE2_ARGENTINA_CARDS,
  ...INTL_COMPARATOR_CARDS,
];

export const RANDOM_STAGE_COUNT_MIN = 1;
export const RANDOM_STAGE_COUNT_MAX = 3;
export const RANDOM_SUBTURN_COUNT_MIN = 2;
export const RANDOM_SUBTURN_COUNT_MAX = 9;

export function isRandomMode(mode?: GameMode): boolean {
  return mode === 'random' || mode === 'free';
}

/**
 * Returns the ordered playable stages for a country & mode.
 * Argentina runs the expanded 4-stage historical campaign (9T+6T+4T+2T);
 * Germany runs 4 stages (6T+5T+5T+7T); Zimbabwe runs 3 stages (5T+3T+6T);
 * Ekon Land random mode rolls 1–3 stages (each with 2–9 subturns) per run when `randomCampaign` is provided.
 */
export function getAvailableStages(
  country: CountryId,
  mode?: GameMode,
  randomCampaign?: RandomCampaignPlan,
): StageNumber[] {
  if (isRandomMode(mode)) {
    const count = randomCampaign
      ? Math.min(RANDOM_STAGE_COUNT_MAX, Math.max(RANDOM_STAGE_COUNT_MIN, randomCampaign.totalStages))
      : RANDOM_STAGE_COUNT_MAX;
    return Array.from({ length: count }, (_, idx) => (idx + 1) as StageNumber);
  }
  if (country === 'argentina' || country === 'germany') return [1, 2, 3, 4];
  if (country === 'zimbabwe') return [1, 2, 3];
  return [1, 2];
}

export function hasNextStage(
  country: CountryId,
  stage: StageNumber,
  mode?: GameMode,
  randomCampaign?: RandomCampaignPlan,
): boolean {
  return getAvailableStages(country, mode, randomCampaign).includes((stage + 1) as StageNumber);
}

const MODERN_ARGENTINA_DECK: CatalogCardId[] = [
  ...GLOBAL_DECK_CARDS,
  'ar1_rodrigazo_adjust',
  'ar1_price_commission',
  'ar1_plan_bonex',
  'ar1_indep_charter_draft',
  'ar2_imf_blindaje',
  'ar2_sovereign_default',
  'ar2_pesification_shock',
  ...INTL_COMPARATOR_CARDS,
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
      en: 'BCRA Nationalization, 1980 Banking Crisis, Plan Austral & 1989 Peak',
      zh: '央行国有化、1980 银行倒闭潮、奥币计划与 1989 通胀峰值',
    },
    initialStats: { CT: 48, FS: 48, RO: 46 },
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
      power: 68,
      targetP: 18,
      maxControlP: 28,
    },
    // Calibrated along the scripted historical route (initial + 9 turns)
    historicalInflationRef: [15.6, 62.3, 87.1, 87.1, 76.2, 169.6, 375.3, 288.1, 252.4, 193.7],
    subturns: [
      {
        subturn: 1,
        yearLabel: '1946–1955',
        until: '1955',
        record: { en: '1946 BCRA & deposit nationalization', zh: '1946 年央行与存款国有化' },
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
          'ar1_price_commission',
          'gl_deficit_print',
          'gl_price_control',
          'intl_germany_rentenmark',
        ],
        historicalEventCardIds: [
          'ar1_bcra_nationalize',
          'ar1_price_commission',
          'gl_deficit_print',
          'gl_price_control',
        ],
        milestoneCardIds: ['ar1_bcra_nationalize'],
      },
      {
        subturn: 2,
        yearLabel: '1956–1969',
        until: '1969',
        record: { en: '1959 CPI hit 113%; first IMF stabilization', zh: '1959 年通胀 113%；首轮稳价反复' },
        shock: { ms: 1, piE: 4, rp: 2 },
        headline: {
          en: 'First IMF Stabilization & Price Rebound',
          zh: '首轮稳价协议与通胀反复',
        },
        bossPowerIncrease: 12,
        spawnEnemyId: 'em_sovereign_debt',
        spawnEnemyIds: ['em_sovereign_debt', 'em_panic_rumor'],
        historicalHand: [
          'gl_fiscal_austerity',
          'gl_tax_bureau',
          'gl_fx_intervene',
          'gl_rate_hike',
          'gl_clearing_house',
        ],
        historicalEventCardIds: [
          'gl_fiscal_austerity',
          'gl_tax_bureau',
          'gl_fx_intervene',
          'gl_rate_hike',
        ],
        milestoneCardIds: ['gl_fiscal_austerity'],
      },
      {
        subturn: 3,
        yearLabel: '1970–1974',
        until: '1974',
        record: { en: '1970 Peso Ley cut 2 zeros; 1973 price freeze', zh: '1970 换币去 2 零；1973 冻价' },
        shock: { ms: 2, piE: 3, dlf: 1 },
        headline: {
          en: 'Peso Ley Redenomination & Pacto Social',
          zh: '新币去零与社会契约冻价',
        },
        bossPowerIncrease: 13,
        spawnEnemyId: 'em_fiscal_deficit',
        spawnEnemyIds: ['em_fiscal_deficit', 'em_parallel_dollar'],
        historicalHand: [
          'gl_price_control',
          'gl_deficit_print',
          'ar1_price_commission',
          'gl_forward_guidance',
          'intl_brazil_urv',
        ],
        historicalEventCardIds: [
          'gl_price_control',
          'gl_deficit_print',
          'ar1_price_commission',
        ],
        milestoneCardIds: ['gl_price_control'],
      },
      {
        subturn: 4,
        yearLabel: '1975–1977',
        until: '1977',
        record: { en: '1975 Rodrigazo shock; 1976 CPI 444%', zh: '1975 休克调价；1976 通胀 444%' },
        shock: { piE: 8, md: -1, rp: 2 },
        headline: {
          en: 'El Rodrigazo & Supply Stagflation',
          zh: '休克调价与滞胀螺旋',
        },
        bossPowerIncrease: 14,
        spawnEnemyId: 'em_wage_price_spiral',
        spawnEnemyIds: ['em_wage_price_spiral', 'em_supply_bottleneck'],
        spawnEnemyRegimeIds: ['em_regime_stagflation'],
        historicalHand: [
          'ar1_rodrigazo_adjust',
          'gl_tax_bureau',
          'gl_price_control',
          'gl_forward_guidance',
          'intl_brazil_urv',
        ],
        historicalEventCardIds: [
          'ar1_rodrigazo_adjust',
          'gl_tax_bureau',
          'gl_price_control',
        ],
        milestoneCardIds: ['ar1_rodrigazo_adjust'],
      },
      {
        subturn: 5,
        yearLabel: '1978–1981',
        until: '1981',
        record: { en: '1980 BIR collapse hit 70+ institutions', zh: '1980 年 BIR 破产波及逾 70 家机构' },
        shock: { res: -4, dep: -4, bad: 6, rp: 2 },
        headline: {
          en: 'La Tablita & 1980 Banking Failures',
          zh: '汇率预表与银行倒闭潮',
        },
        bossPowerIncrease: 15,
        spawnEnemyId: 'em_margin_call',
        spawnEnemyIds: ['em_margin_call', 'em_credit_crunch'],
        historicalHand: [
          'gl_reserve_pool',
          'gl_ela_window',
          'gl_fx_intervene',
          'gl_clearing_house',
          'gl_reserve_release',
        ],
        historicalEventCardIds: [
          'gl_reserve_pool',
          'gl_ela_window',
          'gl_fx_intervene',
        ],
        milestoneCardIds: ['gl_ela_window'],
      },
      {
        subturn: 6,
        yearLabel: '1982–1984',
        until: '1984',
        record: { en: '1983 Peso Argentino cut 4 zeros (6 total)', zh: '1983 年再削 4 个零（累计去 6 零）' },
        shock: { dlf: 2, slf: -1, rp: 3 },
        headline: {
          en: 'Latin American Debt Shock & Gridlock',
          zh: '拉美外债冲击与议会僵局',
        },
        bossPowerIncrease: 16,
        spawnEnemyId: 'em_debt_spiral_core',
        spawnEnemyIds: ['em_debt_spiral_core', 'em_policy_gridlock'],
        historicalHand: [
          'gl_debt_restructure',
          'gl_fiscal_austerity',
          'gl_deficit_print',
          'gl_emergency_decree',
          'intl_germany_kfw',
        ],
        historicalEventCardIds: [
          'gl_debt_restructure',
          'gl_fiscal_austerity',
          'gl_deficit_print',
        ],
        milestoneCardIds: ['gl_debt_restructure'],
      },
      {
        subturn: 7,
        yearLabel: '1985–1987',
        until: '1987',
        record: { en: '1985 Austral cut 3 zeros; monthly CPI ~2%', zh: '1985 奥币去 3 零；月通胀降至 2%' },
        shock: { piE: 5, res: -2, dep: -2 },
        headline: {
          en: 'Plan Austral & Price Freeze',
          zh: '奥币计划与物价冻结',
        },
        bossPowerIncrease: 17,
        spawnEnemyId: 'em_fiscal_deficit',
        spawnEnemyIds: ['em_fiscal_deficit', 'em_capital_strike'],
        historicalHand: [
          'ar1_austral_plan',
          'gl_price_control',
          'gl_fx_intervene',
          'gl_rate_hike',
          'ar1_indep_charter_draft',
        ],
        historicalEventCardIds: [
          'ar1_austral_plan',
          'gl_price_control',
          'gl_fx_intervene',
          'gl_rate_hike',
        ],
        milestoneCardIds: ['ar1_austral_plan'],
      },
      {
        subturn: 8,
        yearLabel: '1988–1989',
        until: '1989',
        record: { en: '1989 CPI 3,079% (196.6% in July)', zh: '1989 通胀 3,079%（7月196.6%）' },
        shock: { piE: 14, md: -2, res: -3, dep: -2 },
        headline: {
          en: 'Plan Primavera Collapse & 1989 CPI Peak',
          zh: '春季计划瓦解与通胀峰值',
        },
        bossPowerIncrease: 18,
        spawnEnemyId: 'em_parallel_dollar',
        spawnEnemyIds: ['em_parallel_dollar', 'em_wage_price_spiral'],
        historicalHand: [
          'curse_black_fx',
          'gl_deficit_print',
          'gl_fx_intervene',
          'gl_rate_hike',
          'ar1_indep_charter_draft',
        ],
        historicalEventCardIds: [
          'curse_black_fx',
          'gl_deficit_print',
          'gl_fx_intervene',
          'gl_rate_hike',
        ],
        milestoneCardIds: ['gl_fx_intervene'],
      },
      {
        subturn: 9,
        yearLabel: '1990',
        until: '1990',
        record: { en: '1990 Plan Bonex 10-year USD bond swap', zh: '1990 博内克斯计划强换十年美元债' },
        shock: { piE: 10, md: -1, res: -3, dep: -4 },
        headline: {
          en: 'Plan Bonex & Hyperinflation Finale',
          zh: '定存换债与通胀终局',
        },
        bossPowerIncrease: 20,
        spawnEnemyId: 'em_parallel_dollar',
        spawnEnemyIds: ['em_parallel_dollar', 'em_shadow_mint', 'em_vulture_fund'],
        historicalHand: [
          'curse_black_fx',
          'ar1_plan_bonex',
          'gl_deficit_print',
          'ar1_indep_charter_draft',
          'intl_germany_dm_reform',
        ],
        historicalEventCardIds: [
          'curse_black_fx',
          'ar1_plan_bonex',
          'gl_deficit_print',
        ],
        milestoneCardIds: ['ar1_plan_bonex'],
      },
    ],
    freeDeckBase: [
      ...GLOBAL_DECK_CARDS.filter((id) => id !== 'gl_zero_deficit_anchor'),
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
      en: 'Convertibility Peg, 1995 Tequila Run, Recession & Sovereign Default',
      zh: '兑换法锚定、1995 龙舌兰挤兑、通缩衰退与外债违约',
    },
    initialStats: { CT: 46, FS: 46, RO: 46 },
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
      power: 64,
      targetP: 16,
      maxControlP: 27,
    },
    // Calibrated along the scripted historical route (initial + 6 turns)
    historicalInflationRef: [18, 12.5, 2.5, 8.6, 47.5, 236.2, 351.3],
    subturns: [
      {
        subturn: 1,
        yearLabel: '1991–1994',
        until: '1994',
        record: { en: '1992 Peso (13 zeros cut); 1994 CPI 3.9%', zh: '1992 换币去 13 零；通胀 3.9%' },
        shock: { slf: 1, dlf: 2 },
        headline: {
          en: 'Convertibility Law & Reserve Pool',
          zh: '货币局法案与外储防线',
        },
        bossPowerIncrease: 0,
        spawnEnemyId: 'em_sovereign_debt',
        spawnEnemyIds: ['em_sovereign_debt', 'em_flight_wave'],
        historicalHand: [
          'ar2_currency_board',
          'gl_reserve_pool',
          'gl_clearing_house',
          'gl_deficit_print',
          'intl_brazil_urv',
        ],
        historicalEventCardIds: [
          'ar2_currency_board',
          'gl_reserve_pool',
        ],
        milestoneCardIds: ['ar2_currency_board', 'gl_reserve_pool'],
      },
      {
        subturn: 2,
        yearLabel: '1995',
        until: '1995',
        record: { en: 'Q1 1995 bank deposits dropped ~18%', zh: '1995 年一季度银行存款骤降约 18%' },
        shock: { res: -5, dep: -5, rp: 2 },
        headline: {
          en: '1995 Tequila Shock & Deposit Drain',
          zh: '1995 龙舌兰冲击与挤兑考验',
        },
        bossPowerIncrease: 14,
        spawnEnemyId: 'em_bank_run_mob',
        spawnEnemyIds: ['em_bank_run_mob', 'em_margin_call'],
        historicalHand: [
          'gl_fx_intervene',
          'gl_fiscal_austerity',
          'gl_reserve_release',
          'gl_forward_guidance',
          'intl_swiss_swap_line',
        ],
        historicalEventCardIds: [
          'gl_fx_intervene',
          'gl_fiscal_austerity',
        ],
        milestoneCardIds: ['gl_fx_intervene'],
      },
      {
        subturn: 3,
        yearLabel: '1998–2000',
        until: '2000',
        record: { en: '1999 deflation −1.2%; Dec 2000 $40B Blindaje', zh: '1999 通缩 −1.2%；400 亿装甲' },
        shock: { dlf: 2, slf: -1, rp: 2 },
        headline: {
          en: 'Brazil Devaluation, Deflation & Blindaje',
          zh: '邻国贬值、通缩衰退与金融装甲',
        },
        bossPowerIncrease: 16,
        spawnEnemyId: 'em_capital_strike',
        spawnEnemyIds: ['em_capital_strike', 'em_fiscal_deficit'],
        historicalHand: [
          'ar2_imf_blindaje',
          'gl_fiscal_austerity',
          'gl_debt_restructure',
          'intl_chile_copper_fund',
          'gl_ela_window',
        ],
        historicalEventCardIds: [
          'ar2_imf_blindaje',
          'gl_fiscal_austerity',
          'gl_debt_restructure',
        ],
        milestoneCardIds: ['ar2_imf_blindaje'],
      },
      {
        subturn: 4,
        yearLabel: '2001 (Q1–Q3)',
        until: '2001/9',
        record: { en: '~20% deposit outflow in 2001; Megacanje swap', zh: '2001 存款流失约 20%；大型换债' },
        shock: { res: -6, dep: -6, slf: -2, rp: 3 },
        headline: {
          en: 'Megacanje, Patacones & Peg Fork',
          zh: '大型换债、代用券与汇率分叉',
        },
        bossPowerIncrease: 18,
        spawnEnemyId: 'em_bank_run_mob',
        spawnEnemyIds: ['em_bank_run_mob', 'em_debt_spiral_core'],
        historicalHand: [
          'ar2_patacones',
          'gl_debt_restructure',
          'gl_emergency_decree',
          'intl_chile_float',
          'intl_sweden_securum',
        ],
        historicalEventCardIds: [
          'ar2_patacones',
          'gl_debt_restructure',
          'gl_emergency_decree',
        ],
        milestoneCardIds: ['ar2_patacones'],
      },
      {
        subturn: 5,
        yearLabel: '2001.12',
        until: '2001/12',
        record: { en: 'Dec 2001 $250/wk freeze & ~$95B–$100B default', zh: '2001.12 周限提 250 美元；千亿违约' },
        shock: { res: -4, dep: -5, rp: 4 },
        headline: {
          en: 'Corralito Freeze & Sovereign Default',
          zh: '存款冻结与主权违约',
        },
        bossPowerIncrease: 20,
        spawnEnemyId: 'em_bank_run_mob',
        spawnEnemyIds: ['em_bank_run_mob', 'em_vulture_fund'],
        spawnEnemyRegimeIds: ['em_regime_dollar_squeeze'],
        spawnEnemyRegimeIdsRouteB: [],
        // Route A (intl_chile_float NOT active)
        historicalHand: [
          'curse_patacon',
          'ar2_corralito',
          'ar2_sovereign_default',
          'gl_capital_control',
          'gl_fx_intervene',
        ],
        historicalEventCardIds: [
          'curse_patacon',
          'ar2_corralito',
          'ar2_sovereign_default',
          'gl_capital_control',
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
      {
        subturn: 6,
        yearLabel: '2002.1–2002.2',
        until: '2002/2',
        record: { en: '2002 GDP −10.9%, CPI +41% after Pesification', zh: '2002 年 GDP −10.9%，通胀 41%' },
        shock: { slf: -2, rp: 4, piE: 6 },
        headline: {
          en: 'Peg Repeal & Asymmetric Pesification',
          zh: '废除货币局与非对称比索化',
        },
        bossPowerIncrease: 22,
        spawnEnemyId: 'em_speculative_attack',
        spawnEnemyIds: ['em_speculative_attack', 'em_contagion_core', 'em_vulture_fund'],
        spawnEnemyRegimeIds: ['em_regime_dollar_squeeze'],
        spawnEnemyRegimeIdsRouteB: [],
        // Route A (intl_chile_float NOT active)
        historicalHand: [
          'ar2_pesification_shock',
          'curse_patacon',
          'gl_reserve_pool',
          'gl_debt_restructure',
          'gl_fx_intervene',
        ],
        historicalEventCardIds: [
          'ar2_pesification_shock',
          'curse_patacon',
          'gl_debt_restructure',
          'gl_fx_intervene',
        ],
        // Route B (intl_chile_float replaced the fixed peg)
        historicalHandRouteB: [
          'gl_debt_restructure',
          'gl_fx_intervene',
          'intl_swiss_ela',
          'gl_rate_hike',
          'gl_fiscal_austerity',
        ],
        milestoneCardIds: ['ar2_pesification_shock'],
      },
    ],
    freeDeckBase: [
      ...GLOBAL_DECK_CARDS.filter((id) => id !== 'gl_zero_deficit_anchor'),
      ...STAGE2_ARGENTINA_CARDS,
      ...INTL_COMPARATOR_CARDS,
    ],
  },

  3: {
    stage: 3,
    period: '2007–2023',
    title: {
      en: 'Stage 3: FX Controls & Interest-Driven Inflation',
      zh: '第三阶段：外汇管制与央行付息通胀（2007–2023）',
    },
    subtitle: {
      en: 'INDEC Distortion, El Cepo, 2018 Sudden Stop & LELIQ Snowball',
      zh: '统计干预、汇控失血、2018 资本骤停与高息票据雪球',
    },
    initialStats: { CT: 46, FS: 46, RO: 46 },
    boss: {
      id: 'boss_cepo_stagflation',
      name: {
        en: 'FX Controls & Stagflation',
        zh: '汇控失血与付息滞胀',
      },
      subtitle: {
        en: 'Reserve Drain & Quasi-Fiscal Money Growth',
        zh: '净外储流失与央行票据付息发钞',
      },
      targetStat: 'CT',
      baseFactor: 0,
      power: 50,
      targetP: 16,
      maxControlP: 26,
    },
    historicalInflationRef: [25, 35.7, 54.3, 94, 211.8],
    subturns: [
      {
        subturn: 1,
        yearLabel: '2007–2010',
        until: '2010',
        record: { en: 'Official INDEC CPI ~half of private estimates', zh: '官方 CPI 长期低报，仅约民间一半' },
        shock: { ms: 1, piE: 4, rp: 2 },
        headline: {
          en: 'INDEC Intervention & Price Controls',
          zh: '统计干预与物价管制',
        },
        bossPowerIncrease: 0,
        spawnEnemyId: 'em_fiscal_deficit',
        spawnEnemyIds: ['em_fiscal_deficit', 'em_panic_rumor'],
        historicalHand: [
          'gl_price_control',
          'gl_deficit_print',
          'gl_tax_bureau',
          'gl_clearing_house',
          'intl_chile_copper_fund',
        ],
        historicalEventCardIds: [
          'gl_price_control',
          'gl_deficit_print',
          'gl_tax_bureau',
        ],
        milestoneCardIds: ['gl_tax_bureau'],
      },
      {
        subturn: 2,
        yearLabel: '2011–2015',
        until: '2015',
        record: { en: 'Feb 2013 IMF formal censure (first G20 member)', zh: '2013 年 2 月遭 IMF 正式谴责' },
        shock: { slf: -2, res: -4, rp: 3 },
        headline: {
          en: 'El Cepo FX Controls & Vulture Holdouts',
          zh: '外汇管制与主权债务诉讼',
        },
        bossPowerIncrease: 16,
        spawnEnemyId: 'em_parallel_dollar',
        spawnEnemyIds: ['em_parallel_dollar', 'em_vulture_fund'],
        spawnEnemyRegimeIds: ['em_regime_dollar_squeeze'],
        historicalHand: [
          'gl_capital_control',
          'curse_black_fx',
          'intl_swiss_swap_line',
          'gl_debt_restructure',
          'intl_germany_dm_reform',
        ],
        historicalEventCardIds: [
          'gl_capital_control',
          'curse_black_fx',
          'intl_swiss_swap_line',
          'gl_debt_restructure',
        ],
        milestoneCardIds: ['gl_capital_control'],
      },
      {
        subturn: 3,
        yearLabel: '2016–2019',
        until: '2019',
        record: { en: '2018 IMF $57B standby agreement', zh: '2018 年签署 IMF 570 亿美元协议' },
        shock: { slf: -2, res: -5, dep: -4, rp: 4 },
        headline: {
          en: '2018 Capital Sudden Stop & IMF Line',
          zh: '2018 资本骤停与 IMF 援助',
        },
        bossPowerIncrease: 18,
        spawnEnemyId: 'em_margin_call',
        spawnEnemyIds: ['em_margin_call', 'em_credit_crunch'],
        historicalHand: [
          'ar2_imf_blindaje',
          'gl_policy_committee',
          'gl_rate_hike',
          'gl_fx_intervene',
          'gl_forward_guidance',
        ],
        historicalEventCardIds: [
          'ar2_imf_blindaje',
          'gl_policy_committee',
          'gl_rate_hike',
          'gl_fx_intervene',
        ],
        milestoneCardIds: ['ar2_imf_blindaje'],
      },
      {
        subturn: 4,
        yearLabel: '2020–2023',
        until: '2023',
        record: { en: '2023 CPI 211.4%; policy rate 133%', zh: '2023 通胀 211.4%，利率 133%' },
        shock: { ms: 3, piE: 16, res: -6, dlf: 2 },
        headline: {
          en: 'LELIQ Interest Snowball & 211% CPI',
          zh: '央行票据付息雪球与高通胀',
        },
        bossPowerIncrease: 20,
        spawnEnemyId: 'em_debt_spiral_core',
        spawnEnemyIds: ['em_debt_spiral_core', 'em_wage_price_spiral', 'em_shadow_mint'],
        spawnEnemyRegimeIds: ['em_regime_stagflation'],
        historicalHand: [
          'curse_black_fx',
          'gl_debt_restructure',
          'gl_fiscal_austerity',
          'intl_swiss_swap_line',
          'intl_germany_dm_reform',
        ],
        historicalEventCardIds: [
          'curse_black_fx',
          'gl_debt_restructure',
          'gl_fiscal_austerity',
          'intl_swiss_swap_line',
        ],
        milestoneCardIds: ['gl_fiscal_austerity'],
      },
    ],
    freeDeckBase: [...MODERN_ARGENTINA_DECK],
  },

  4: {
    stage: 4,
    period: '2023.12–2026',
    title: {
      en: 'Stage 4: Zero-Deficit Shock & Disinflation',
      zh: '第四阶段：零赤字休克与去通胀重锚（2023.12–2026）',
    },
    subtitle: {
      en: 'Budget Balance Anchor, LELIQ Unwind & FX Band Release',
      zh: '硬预算平衡、央行负债清理与汇率区间松绑',
    },
    initialStats: { CT: 38, FS: 42, RO: 48 },
    boss: {
      id: 'boss_disinflation_trial',
      name: {
        en: 'Inflation Inertia & Austerity',
        zh: '通胀惯性与衰退阵痛',
      },
      subtitle: {
        en: 'Breaking Fiscal Dominance Under Negative Reserves',
        zh: '负外储残局下的财政纪律冲刺',
      },
      targetStat: 'CT',
      baseFactor: 0,
      power: 46,
      targetP: 14,
      maxControlP: 24,
    },
    // Calibrated along the scripted historical route (initial + 2 turns)
    historicalInflationRef: [42.3, 63.1, 63.1],
    subturns: [
      {
        subturn: 1,
        yearLabel: '2023.12–2024.12',
        until: '2024/12',
        record: { en: 'Monthly CPI 25.5% to 2.7%; 2024 CPI 117.8%', zh: '2024 通胀 117.8%（月度 2.7%）' },
        shock: { dlf: -2, ms: -1, piE: -6, rp: 2 },
        headline: {
          en: 'Zero-Deficit Shock & LELIQ Cleanup',
          zh: '零赤字休克与负债清理',
        },
        bossPowerIncrease: 0,
        spawnEnemyId: 'em_capital_strike',
        spawnEnemyIds: ['em_capital_strike', 'em_policy_gridlock'],
        spawnEnemyRegimeIds: ['em_regime_stagflation'],
        historicalHand: [
          'gl_zero_deficit_anchor',
          'gl_emergency_decree',
          'gl_fiscal_austerity',
          'intl_germany_dm_reform',
          'gl_debt_restructure',
        ],
        historicalEventCardIds: [
          'gl_zero_deficit_anchor',
          'gl_emergency_decree',
          'gl_fiscal_austerity',
          'gl_debt_restructure',
        ],
        milestoneCardIds: ['gl_zero_deficit_anchor'],
      },
      {
        subturn: 2,
        yearLabel: '2025–2026',
        until: '2026',
        record: { en: '2025 GDP +4.4%, CPI 31.5%; $20B IMF EFF', zh: '2025 GDP +4.4%，通胀 31.5%' },
        shock: { res: 8, slf: 2, piE: -6 },
        headline: {
          en: 'IMF EFF, FX Band Release & Disinflation',
          zh: '汇控松绑与去通胀重锚',
        },
        bossPowerIncrease: 22,
        spawnEnemyId: 'em_speculative_attack',
        spawnEnemyIds: ['em_speculative_attack', 'em_flight_wave', 'em_vulture_fund'],
        historicalHand: [
          'gl_zero_deficit_anchor',
          'ar2_imf_blindaje',
          'gl_forward_guidance',
          'gl_fx_intervene',
          'gl_reserve_release',
        ],
        historicalEventCardIds: [
          'gl_zero_deficit_anchor',
          'ar2_imf_blindaje',
          'gl_forward_guidance',
          'gl_fx_intervene',
        ],
        milestoneCardIds: ['gl_zero_deficit_anchor'],
      },
    ],
    freeDeckBase: [...MODERN_ARGENTINA_DECK],
  },
};

interface RandomBeatTemplate {
  headlineZh: string;
  headlineEn: string;
  recordZh: string;
  recordEn: string;
  bodyZh: string;
  bodyEn: string;
  shock: CardAPDelta;
  spawnEnemyId: EnemyMinionCardId;
  spawnEnemyIds: EnemyMinionCardId[];
}

interface RandomStageBlueprint {
  stage: 1 | 2 | 3;
  roman: 'I' | 'II' | 'III';
  title: { en: string; zh: string };
  subtitle: { en: string; zh: string };
  initialStats: { CT: number; FS: number; RO: number };
  boss: {
    id: string;
    name: { en: string; zh: string };
    subtitle: { en: string; zh: string };
    targetStat: 'CT' | 'FS' | 'RO';
    powerOffset: number;
  };
  inflationCurve: number[];
  opening: RandomBeatTemplate;
  /** Seven beats for the longest stage; the last one always leads into the finale from 8 turns on */
  middle: RandomBeatTemplate[];
  finale: RandomBeatTemplate;
}

const RANDOM_PRESSURE_CURVES: Record<number, { baseP: number; targetP: number; maxControlP: number; ramp: number[] }> = {
  2: { baseP: 42, targetP: 16, maxControlP: 26, ramp: [0, 21] },
  3: { baseP: 54, targetP: 16, maxControlP: 26, ramp: [0, 22, 26] },
  4: { baseP: 56, targetP: 16, maxControlP: 26, ramp: [0, 24, 25, 26] },
  5: { baseP: 60, targetP: 16, maxControlP: 26, ramp: [0, 19, 21, 23, 26] },
  6: { baseP: 63, targetP: 17, maxControlP: 27, ramp: [0, 17, 19, 21, 23, 26] },
  7: { baseP: 67, targetP: 17, maxControlP: 27, ramp: [0, 17, 18, 20, 22, 24, 27] },
  8: { baseP: 71, targetP: 18, maxControlP: 28, ramp: [0, 17, 18, 20, 22, 23, 25, 28] },
  9: { baseP: 74, targetP: 18, maxControlP: 28, ramp: [0, 17, 18, 20, 22, 24, 25, 27, 30] },
};

const RANDOM_STAGE_BLUEPRINTS: Record<1 | 2 | 3, RandomStageBlueprint> = {
  1: {
    stage: 1,
    roman: 'I',
    title: {
      en: 'Stage 1: Inflation Shock & Policy Balance',
      zh: '第一阶段：通胀冲击与政策均衡',
    },
    subtitle: {
      en: 'Ekon Land · Shuffled Policy Sandbox',
      zh: 'Ekon Land · 全牌池随机推演',
    },
    initialStats: { CT: 46, FS: 46, RO: 44 },
    boss: {
      id: 'ekon_inflation_wave',
      name: { en: 'Runaway Inflation', zh: '通胀失控' },
      subtitle: { en: 'Fiscal Monetization & Expectations Drift', zh: '财政货币化与预期松动' },
      targetStat: 'CT',
      powerOffset: 0,
    },
    inflationCurve: [18.0, 34.0, 52.0, 68.0, 62.0, 48.0, 34.0, 24.0, 16.0],
    opening: {
      headlineZh: '赤字与印钞',
      headlineEn: 'Fiscal Deficits and Money Creation',
      recordZh: '财政赤字与货币供给首轮冲击',
      recordEn: 'Opening fiscal-monetary stress window',
      bodyZh:
        'Ekon Land 的财政支出持续超出税收，货币当局面临直接发钞弥补缺口的压力，通胀预期开始抬头。本局全牌池已随机洗牌，请结合手牌工具稳住开局冲击。',
      bodyEn:
        'Across Ekon Land, public spending outruns tax revenue and monetary expansion pushes inflation expectations higher. The full policy deck has been freshly shuffled; stabilize the opening shock with the cards drawn.',
      shock: { ms: 1, dlf: 1 },
      spawnEnemyId: 'em_fiscal_deficit',
      spawnEnemyIds: ['em_fiscal_deficit', 'em_credit_downgrade'],
    },
    middle: [
      {
        headlineZh: '物价螺旋',
        headlineEn: 'Price Spiral and Debt Strain',
        recordZh: '成本传导与物价预期扩散',
        recordEn: 'Cost-push & expectations transmission',
        bodyZh:
          '价格上涨与工资调整相互传导，通胀惯性逐步积累，主权债务与市场波动同步抬升。请留意场上敌方的阻挡与增益机制，合理安排出牌次序与三项指标成本。',
        bodyEn:
          'Rising prices and wage adjustments now reinforce one another while debt and market volatility mount. Watch for active blockers and amplifiers on the board as you sequence policies and protect your indicators.',
        shock: { piE: 6, md: -1, rp: 2 },
        spawnEnemyId: 'em_wage_price_spiral',
        spawnEnemyIds: ['em_wage_price_spiral', 'em_sovereign_debt'],
      },
      {
        headlineZh: '信用考验',
        headlineEn: 'Credibility and Anchor Trial',
        recordZh: '制度锚定与市场信心检验',
        recordEn: 'Policy anchor credibility window',
        bodyZh:
          '市场正在检验货币与财政政策的公信力：若赤字与投机情绪得不到遏制，危机压力将不断累积。请提前部署护盾机构或推进长期体制工程，为后程留出安全余量。',
        bodyEn:
          'Markets are testing the credibility of your monetary and fiscal anchor: unchecked deficits and speculation compound Crisis Pressure each turn. Establish institutional shields or advance long-term reforms ahead of later waves.',
        shock: { piE: 4, res: -2, dep: -2 },
        spawnEnemyId: 'em_fiscal_deficit',
        spawnEnemyIds: ['em_fiscal_deficit', 'em_panic_rumor'],
      },
      {
        headlineZh: '预期松动',
        headlineEn: 'Expectations Drift and Hoarding',
        recordZh: '商品囤积与通胀预期再抬头',
        recordEn: 'Inventory hoarding & expectations drift',
        bodyZh:
          '居民与企业对本币购买力的疑虑加深，抢购与囤货加快了货币流通速度。若只用行政手段压住表面标价而不消除赤字源头，短缺与暗市很快会反噬实体产出。',
        bodyEn:
          'Doubts over purchasing power accelerate hoarding and money velocity across Ekon Land. Suppressing posted prices without addressing fiscal roots quickly spills into shortages and output losses.',
        shock: { ms: 1, piE: 5, md: -1 },
        spawnEnemyId: 'em_parallel_dollar',
        spawnEnemyIds: ['em_parallel_dollar', 'em_supply_bottleneck'],
      },
      {
        headlineZh: '预算拉锯',
        headlineEn: 'Budget Standoff and Debt Crowding',
        recordZh: '财政整顿受阻与发债挤出加剧',
        recordEn: 'Fiscal gridlock & debt crowding-out',
        bodyZh:
          '预算整顿方案遭遇阻力，公共举债持续推高可贷资金需求与真实利率。请在有限行动配额内优先解除制约行动力的威胁，稳住金融与产出底线。',
        bodyEn:
          'Fiscal consolidation stalls while government borrowing pushes loanable-funds demand and real interest rates higher. Clear quota-draining disruptors early and protect both financial and output floors.',
        shock: { dlf: 2, slf: -1, rp: 2 },
        spawnEnemyId: 'em_debt_spiral_core',
        spawnEnemyIds: ['em_debt_spiral_core', 'em_policy_gridlock'],
      },
      {
        headlineZh: '影子发钞',
        headlineEn: 'Quasi-Money and Parallel Spreads',
        recordZh: '代用票据滋生与暗市汇差扩大',
        recordEn: 'Quasi-money leak & parallel FX gap',
        bodyZh:
          '非正规票据与暗市换汇开始分流正式货币体系，每次延迟处置都会把滞留负面牌塞回牌库。及时清除滋生源头与负面牌，防止二次洗牌后拖垮手牌效率。',
        bodyEn:
          'Informal scrip and parallel currency markets siphon liquidity away from official channels, seeding penalty cards into your deck. Neutralize spawners and purge penalties before deck reshuffles amplify the drag.',
        shock: { ms: 2, piE: 6, res: -2 },
        spawnEnemyId: 'em_shadow_mint',
        spawnEnemyIds: ['em_shadow_mint', 'em_credit_downgrade'],
      },
      {
        headlineZh: '工资谈判',
        headlineEn: 'Wage Talks Under Index Pressure',
        recordZh: '指数化工资条款带动成本再定价',
        recordEn: 'Indexed wage deals reprice costs',
        bodyZh:
          '工会要求工资随物价逐月调整，企业把新增成本写进下一轮报价，通胀惯性由此固化。请在稳定预期与保住就业之间取舍，别让一次让步变成长期的指数化条款。',
        bodyEn:
          'Unions press for monthly indexation and firms fold the added cost into their next price lists, hardening inflation inertia. Weigh credible expectations against jobs before a single concession becomes permanent indexation.',
        shock: { piE: 5, ms: 1 },
        spawnEnemyId: 'em_wage_price_spiral',
        spawnEnemyIds: ['em_wage_price_spiral', 'em_policy_gridlock'],
      },
      {
        headlineZh: '收紧前夜',
        headlineEn: 'Pre-Reckoning Tightening Test',
        recordZh: '紧缩换锚前的信心压力测试',
        recordEn: 'Pre-finale tightening stress test',
        bodyZh:
          '距离阶段收官仅剩一步之遥，前期积累的体制工程与护盾防线即将接受最终压力测试。请校准三项指标余额，避免在终局爆发窗口前被单一短板拖入绝境。',
        bodyEn:
          'With the stage finale approaching, your active regimes and institutional shields face a decisive stress test. Balance all three indicators carefully so no single weakness collapses before the last wave.',
        shock: { piE: 6, rp: 3, res: -2 },
        spawnEnemyId: 'em_wage_price_spiral',
        spawnEnemyIds: ['em_wage_price_spiral', 'em_vulture_fund'],
      },
    ],
    finale: {
      headlineZh: '通胀决战',
      headlineEn: 'Currency Confidence Reckoning',
      recordZh: '本阶段压力与通胀终局判定',
      recordEn: 'Stage I pressure containment reckoning',
      bodyZh:
        '本币储值职能迎来最终考验，非正规换汇与做空力量集中涌现。本回合为本阶段终局窗口，须守住三项指标均大于 0，并将危机压力控制在失控红线以内。',
      bodyEn:
        'Confidence in domestic money faces its decisive reckoning as parallel markets and short sellers converge. In this final turn of Stage 1, keep all three indicators above 0 and Crisis Pressure within the collapse line.',
      shock: { piE: 10, md: -2, res: -3, dep: -3 },
      spawnEnemyId: 'em_parallel_dollar',
      spawnEnemyIds: ['em_parallel_dollar', 'em_shadow_mint', 'em_vulture_fund'],
    },
  },

  2: {
    stage: 2,
    roman: 'II',
    title: {
      en: 'Stage 2: Liquidity Crisis & Credit Repair',
      zh: '第二阶段：流动性危机与信用重塑',
    },
    subtitle: {
      en: 'Ekon Land · Reserve Buffers & Capital Flows',
      zh: 'Ekon Land · 准备金防线与跨境冲击',
    },
    initialStats: { CT: 45, FS: 45, RO: 45 },
    boss: {
      id: 'ekon_liquidity_crisis',
      name: { en: 'Systemic Bank Run', zh: '系统性挤兑' },
      subtitle: { en: 'Reserve Drain & Capital Flight', zh: '准备金枯竭与资本外流' },
      targetStat: 'FS',
      powerOffset: 2,
    },
    inflationCurve: [20.0, 16.0, 22.0, 30.0, 36.0, 28.0, 22.0, 18.0, 14.0],
    opening: {
      headlineZh: '储备防线',
      headlineEn: 'Foreign Reserves and Debt Pressure',
      recordZh: '外债滚续与储备承压开局',
      recordEn: 'External debt & reserve pressure',
      bodyZh:
        '进入第二阶段后，跨境资本流动与外债滚续成为核心考验，商业银行准备金缓冲面临压力。请结合随机抽到的机构与政策牌尽早构筑防线，防止流动性缺口扩大。',
      bodyEn:
        'In Stage 2, cross-border capital flows and external debt rollovers become the main stress point as bank reserve buffers tighten. Use your shuffled institutions and policies to build defenses early.',
      shock: { slf: 1, dlf: 2 },
      spawnEnemyId: 'em_sovereign_debt',
      spawnEnemyIds: ['em_sovereign_debt', 'em_flight_wave'],
    },
    middle: [
      {
        headlineZh: '金融传染',
        headlineEn: 'Contagion and Credit Tightening',
        recordZh: '跨市场连锁抛售与信贷收紧',
        recordEn: 'Cross-market contagion spillover',
        bodyZh:
          '外部冲击引发资产抛售与信贷收缩，风险在银行账本与债市之间连锁扩散。优先清除会持续滋生或递增的危机源头，同时关注准备金覆盖率与主权风险溢价变化。',
        bodyEn:
          'External shocks spark asset fire-sales and tighter credit, transmitting risk between bank balance sheets and bond markets. Neutralize spreading or escalating threats first while watching reserves and risk premia.',
        shock: { res: -3, dep: -3, dlf: 1, rp: 2 },
        spawnEnemyId: 'em_contagion_core',
        spawnEnemyIds: ['em_contagion_core', 'em_fiscal_deficit'],
      },
      {
        headlineZh: '存款挤兑',
        headlineEn: 'Depositor Withdrawals and Liquidity',
        recordZh: '储户提现加速与准备金吃紧',
        recordEn: 'Depositor runs & liquidity squeeze',
        bodyZh:
          '储户担忧兑付能力而加快提现，部分准备金银行体系面临反向货币乘数收缩。请权衡加固准备金护盾、启用最后贷款人工具或调整汇率体制，稳住金融稳定与产出。',
        bodyEn:
          'Rising depositor anxiety accelerates withdrawals, straining fractional-reserve banking through a reverse money multiplier. Weigh reinforcing shields, liquidity backstops, or exchange-regime flexibility to protect stability and output.',
        shock: { res: -5, dep: -5, slf: -2, rp: 3 },
        spawnEnemyId: 'em_bank_run_mob',
        spawnEnemyIds: ['em_bank_run_mob', 'em_credit_downgrade'],
      },
      {
        headlineZh: '追保风暴',
        headlineEn: 'Margin Calls and Collateral Stress',
        recordZh: '抵押品缩水与银行间追保冲击',
        recordEn: 'Collateral drop & margin call wave',
        bodyZh:
          '资产价格回落触发连环追加保证金，银行护盾与不良贷款账目同步承压。在关键机构防线被击穿前及时修补或清场，防止信用冻结蔓延至实体部门。',
        bodyEn:
          'Falling collateral values trigger cascading margin calls across banking balance sheets, straining shields and non-performing loans. Reinforce defenses or clear threats before credit freezes spill into real output.',
        shock: { res: -3, bad: 4, rp: 2 },
        spawnEnemyId: 'em_margin_call',
        spawnEnemyIds: ['em_margin_call', 'em_credit_crunch'],
      },
      {
        headlineZh: '外资骤停',
        headlineEn: 'Capital Sudden Stop and Spread Spike',
        recordZh: '跨境资金骤停与风险溢价跃升',
        recordEn: 'Sudden stop & sovereign spread spike',
        bodyZh:
          '境外融资窗口突然收窄，可贷资金供给左移推高本币与外币借贷利差。合理调配外汇干预、货币互换与债务重组，避免在汇市防守中耗尽储备底牌。',
        bodyEn:
          'External funding abruptly dries up as loanable-funds supply contracts and borrowing spreads widen. Coordinate FX intervention, swap lines, and debt restructuring so reserve defense does not exhaust your buffers.',
        shock: { slf: -2, res: -4, rp: 3 },
        spawnEnemyId: 'em_flight_wave',
        spawnEnemyIds: ['em_flight_wave', 'em_sovereign_debt'],
      },
      {
        headlineZh: '坏账剥离',
        headlineEn: 'Balance-Sheet Repair Window',
        recordZh: '银行坏账出清与清算体系考验',
        recordEn: 'Bad-asset cleanup & clearing test',
        bodyZh:
          '长期高利率与挤兑沉淀了大量不良资产，商行惜贷拖累整体投资。这是出清坏账与加固清算防线的关键窗口，请稳妥衔接短期止损与中期信用修复。',
        bodyEn:
          'Prolonged stress leaves commercial banks weighed down by bad assets and reluctant to lend. Use this window to carve out distressed loans, reinforce clearing buffers, and prepare for the closing wave.',
        shock: { bad: 5, loan: -4, dep: -2 },
        spawnEnemyId: 'em_credit_crunch',
        spawnEnemyIds: ['em_credit_crunch', 'em_panic_rumor'],
      },
      {
        headlineZh: '评级下调',
        headlineEn: 'Rating Cut and Refinancing Gap',
        recordZh: '主权评级下调与再融资缺口',
        recordEn: 'Sovereign downgrade & refinancing gap',
        bodyZh:
          '评级机构下调主权评级，到期债务的续借成本随之抬升，银行持有的国债账面缩水。请安排好债务重组与准备金补充的先后，避免财政缺口与银行缺口相互拖累。',
        bodyEn:
          'A sovereign downgrade lifts the cost of rolling over maturing debt and marks down the bonds banks hold. Sequence restructuring and reserve top-ups carefully so the fiscal gap and the banking gap do not drag each other down.',
        shock: { rp: 3, slf: -1, dep: -2 },
        spawnEnemyId: 'em_credit_downgrade',
        spawnEnemyIds: ['em_credit_downgrade', 'em_margin_call'],
      },
      {
        headlineZh: '汇市试压',
        headlineEn: 'Exchange Defense Before Finale',
        recordZh: '终局前夕的做空试探与流动性考',
        recordEn: 'Pre-finale FX attack & liquidity check',
        bodyZh:
          '投机资本在阶段收官前试探央行底线，准备金与金融稳定指标进入高压区间。请预留高效率解场牌与护盾余量，准备迎接第二阶段的收官决战。',
        bodyEn:
          'Speculative flows probe the central bank’s reserve floor right before the finale, pushing financial stability into high stress. Reserve efficient clearing tools and shield buffers for the closing turn.',
        shock: { res: -3, slf: -1, rp: 3 },
        spawnEnemyId: 'em_speculative_attack',
        spawnEnemyIds: ['em_speculative_attack', 'em_vulture_fund'],
      },
    ],
    finale: {
      headlineZh: '终局稳锚',
      headlineEn: 'Exchange Pressure and Final Check',
      recordZh: '第二阶段储备与挤兑终局判定',
      recordEn: 'Stage II final stability check',
      bodyZh:
        '资本外流、汇率投机与债务压力在最后一轮交织爆发，Ekon Land 的流动性防线进入收官检验。请保持三项指标均高于 0，并将终局危机压力控制在失控红线以内。',
      bodyEn:
        'Capital outflows, currency speculation, and debt stress peak in the final window of Stage 2. Keep all three indicators above 0 and bring final Crisis Pressure within the collapse line.',
      shock: { slf: -2, rp: 4, piE: 4 },
      spawnEnemyId: 'em_speculative_attack',
      spawnEnemyIds: ['em_speculative_attack', 'em_contagion_core', 'em_vulture_fund'],
    },
  },

  3: {
    stage: 3,
    roman: 'III',
    title: {
      en: 'Stage 3: Stagflation Trap & Structural Re-Anchor',
      zh: '第三阶段：滞胀泥潭与结构重锚',
    },
    subtitle: {
      en: 'Ekon Land · Supply Shocks & Output Defense',
      zh: 'Ekon Land · 供给瓶颈与实体产出保卫战',
    },
    initialStats: { CT: 44, FS: 44, RO: 46 },
    boss: {
      id: 'ekon_stagflation_trap',
      name: { en: 'Stagflation & Slump', zh: '滞胀与衰退' },
      subtitle: { en: 'Supply Bottlenecks & Debt Crowding', zh: '供给断链与产出收缩' },
      targetStat: 'RO',
      powerOffset: 3,
    },
    inflationCurve: [24.0, 32.0, 44.0, 56.0, 48.0, 38.0, 28.0, 20.0, 14.0],
    opening: {
      headlineZh: '供给断链',
      headlineEn: 'Supply Bottlenecks and Output Strain',
      recordZh: '产业链承压与滞胀首轮冲击',
      recordEn: 'Opening supply shock & output strain',
      bodyZh:
        '进入第三阶段后，供给瓶颈、高息紧缩与债务挤出叠加袭来，实体产出面临衰退与高物价并存的滞胀夹击。请善用全牌池工具平衡稳价与保产的艰难取舍。',
      bodyEn:
        'In Stage 3, supply bottlenecks, tight credit, and debt crowding converge into a stagflation trap that squeezes real output alongside stubborn prices. Balance disinflation and growth with your shuffled toolkit.',
      shock: { piE: 4, dlf: 2, slf: -1 },
      spawnEnemyId: 'em_supply_bottleneck',
      spawnEnemyIds: ['em_supply_bottleneck', 'em_debt_spiral_core'],
    },
    middle: [
      {
        headlineZh: '产业停摆',
        headlineEn: 'Investment Freeze and Project Stall',
        recordZh: '企业缩产与长期改革推进受阻',
        recordEn: 'Capital strike & stalled reforms',
        bodyZh:
          '高融资成本与政策不确定性令企业放缓投资，长期体制工程的推进速度面临停滞风险。尽快排除压制产出的阻力并激活持续修复机制，保住实体经济韧性。',
        bodyEn:
          'Elevated financing costs and policy uncertainty stall private investment and threaten long-term reform momentum. Clear output-draining threats promptly and activate steady recovery engines.',
        shock: { slf: -2, rp: 3, loan: -5 },
        spawnEnemyId: 'em_capital_strike',
        spawnEnemyIds: ['em_capital_strike', 'em_policy_gridlock'],
      },
      {
        headlineZh: '债务挤出',
        headlineEn: 'Debt Snowball and Crowding Out',
        recordZh: '滚债成本飙升挤压私人部门信贷',
        recordEn: 'Debt rollover & private credit squeeze',
        bodyZh:
          '公共部门高息滚债持续抽干市场可贷资金，实体企业面临信贷冰封与成本高企的双重挤压。请统筹债务重组、财政纪律与流动性疏导，打破滞胀负循环。',
        bodyEn:
          'High-yield public rollovers drain loanable funds from productive enterprises, tightening credit even as costs stay elevated. Pair debt relief, fiscal discipline, and targeted liquidity to break the loop.',
        shock: { dlf: 3, bad: 4, piE: 5 },
        spawnEnemyId: 'em_debt_spiral_core',
        spawnEnemyIds: ['em_debt_spiral_core', 'em_credit_crunch'],
      },
      {
        headlineZh: '双向承压',
        headlineEn: 'Policy Dilemma Under High Rates',
        recordZh: '抗通胀加息与稳产出间两难抉择',
        recordEn: 'Tightening vs. growth policy trade-off',
        bodyZh:
          '放松银根会点燃通胀反弹，猛踩刹车又可能击穿实体产出底线。通过机构护盾分摊伤害、借打击回流修复关键指标，是在双向挤压中稳住局面的核心方法。',
        bodyEn:
          'Easing policy risks reigniting inflation, while blunt tightening threatens to collapse real output. Use institutional shields and reclaim effects to survive the two-sided squeeze.',
        shock: { piE: 6, slf: -1, rp: 2 },
        spawnEnemyId: 'em_wage_price_spiral',
        spawnEnemyIds: ['em_wage_price_spiral', 'em_margin_call'],
      },
      {
        headlineZh: '外储紧箍',
        headlineEn: 'External Constraint and FX Friction',
        recordZh: '进口受限与外汇流动摩擦加剧',
        recordEn: 'Import friction & FX reserve squeeze',
        bodyZh:
          '外储缓冲收窄限制了关键中间品进口，汇率摩擦与暗市溢价再次放大生产成本。妥善运用国际互换、弹性汇率或外储释放，为国内供给复苏争取呼吸空间。',
        bodyEn:
          'Thin external buffers restrict critical imports as FX frictions and parallel spreads lift production costs. Coordinate swap lines, flexible exchange regimes, or reserve releases to restore breathing room.',
        shock: { res: -4, md: -1, piE: 5 },
        spawnEnemyId: 'em_parallel_dollar',
        spawnEnemyIds: ['em_parallel_dollar', 'em_supply_bottleneck'],
      },
      {
        headlineZh: '改革破冰',
        headlineEn: 'Structural Reform Turning Point',
        recordZh: '制度重组与预期重锚关键拐点',
        recordEn: 'Structural reform & expectations pivot',
        bodyZh:
          '旧有低效体制已难以为继，结构性改革与长期工程迎来集中兑现的窗口。抓住中后段节奏清理残余隐患，把三项指标稳定在安全线以上以备终局清算。',
        bodyEn:
          'Legacy distortions have reached their limit, opening a decisive window for structural reforms and long-term projects to pay off. Clear lingering threats and steady all three indicators before the climax.',
        shock: { dlf: 1, rp: 2, piE: 4 },
        spawnEnemyId: 'em_capital_strike',
        spawnEnemyIds: ['em_capital_strike', 'em_vulture_fund'],
      },
      {
        headlineZh: '库存见底',
        headlineEn: 'Depleted Inventories and Idle Lines',
        recordZh: '库存耗尽与产线减班同步出现',
        recordEn: 'Depleted stocks & idle production lines',
        bodyZh:
          '前期囤积的原料消耗殆尽，补库又受制于信贷与外汇，工厂开始减班。此时单靠压低需求只会加深衰退，请兼顾供给修复与物价锚点，为收官回合留出产出余量。',
        bodyEn:
          'Stockpiled inputs run out while credit and foreign exchange limit restocking, so factories cut shifts. Squeezing demand alone would only deepen the slump; repair supply alongside the price anchor and keep output in reserve for the finale.',
        shock: { piE: 4, res: -2, dlf: 1 },
        spawnEnemyId: 'em_supply_bottleneck',
        spawnEnemyIds: ['em_supply_bottleneck', 'em_credit_crunch'],
      },
      {
        headlineZh: '总攻前奏',
        headlineEn: 'Final Pressure Surge Ahead',
        recordZh: '滞胀收官前的最后波次缓冲',
        recordEn: 'Final stress buildup before reckoning',
        bodyZh:
          '全战役最终考验近在咫尺，通胀、挤兑与衰退三条战线的残余压力正在合流。请保留关键爆发牌与护盾韧性，准备在下一回合完成全盘稳锚收官。',
        bodyEn:
          'The campaign climax is one turn away as inflation, liquidity, and output pressures converge. Hold onto key finishers and shield durability to close out the final reckoning cleanly.',
        shock: { piE: 5, res: -3, slf: -1, rp: 3 },
        spawnEnemyId: 'em_debt_spiral_core',
        spawnEnemyIds: ['em_debt_spiral_core', 'em_flight_wave'],
      },
    ],
    finale: {
      headlineZh: '结构终考',
      headlineEn: 'Stagflation Reckoning and Re-Anchor',
      recordZh: '第三阶段滞胀收官终局判定',
      recordEn: 'Stage III final structural reckoning',
      bodyZh:
        '供给冲击、主权债务与市场投机在第三阶段终局全面合流。守住通胀控制、金融稳定与实体产出全部大于 0，并将终局危机压力压制在失控红线以内，即可完成全部随机战役考验。',
      bodyEn:
        'Supply bottlenecks, sovereign debt, and market speculation converge in the Stage 3 finale. Keep Inflation Control, Financial Stability, and Real Output above 0 with Crisis Pressure within the collapse line to clear the campaign.',
      shock: { piE: 8, slf: -2, rp: 4, res: -3 },
      spawnEnemyId: 'em_capital_strike',
      spawnEnemyIds: ['em_capital_strike', 'em_speculative_attack', 'em_debt_spiral_core'],
    },
  },
};

function clampRandomStage(stage: StageNumber): 1 | 2 | 3 {
  if (stage <= 1) return 1;
  if (stage === 2) return 2;
  return 3;
}

function clampRandomTurnCount(turnCount: number): number {
  return Math.min(RANDOM_SUBTURN_COUNT_MAX, Math.max(RANDOM_SUBTURN_COUNT_MIN, Math.round(turnCount)));
}

function selectRandomBeatTemplate(
  bp: RandomStageBlueprint,
  subturn: number,
  turnCount: number,
): RandomBeatTemplate {
  if (subturn <= 1) return bp.opening;
  if (subturn >= turnCount) return bp.finale;
  const eve = bp.middle.length - 1;
  if (turnCount >= eve + 2 && subturn === turnCount - 1) return bp.middle[eve];
  return bp.middle[Math.min(eve, Math.max(0, subturn - 2))];
}

function sampleInflationRef(curve: number[], turnCount: number): number[] {
  const out: number[] = [];
  const lastCurveIdx = curve.length - 1;
  for (let i = 0; i <= turnCount; i++) {
    const pos = (i / turnCount) * lastCurveIdx;
    const lo = Math.floor(pos);
    const hi = Math.min(lastCurveIdx, Math.ceil(pos));
    const frac = pos - lo;
    const val = curve[lo] + (curve[hi] - curve[lo]) * frac;
    out.push(Math.round(val * 10) / 10);
  }
  return out;
}

export function buildRandomStageConfig(
  stage: StageNumber,
  turnCount: number = 4,
  totalStages?: number,
): StageConfig {
  const s = clampRandomStage(stage);
  const turns = clampRandomTurnCount(turnCount);
  const bp = RANDOM_STAGE_BLUEPRINTS[s];
  const curve = RANDOM_PRESSURE_CURVES[turns] ?? RANDOM_PRESSURE_CURVES[4];
  const periodSuffix =
    totalStages && totalStages >= RANDOM_STAGE_COUNT_MIN
      ? `Ekon Land · Stage ${bp.roman} / ${totalStages} (${turns}T)`
      : `Ekon Land · Stage ${bp.roman}`;

  const subturns: SubturnScript[] = Array.from({ length: turns }, (_, idx) => {
    const subturn = idx + 1;
    const tpl = selectRandomBeatTemplate(bp, subturn, turns);
    const handStart = (idx * 5) % Math.max(5, ALL_PLAYER_DECK_CARDS.length - 5);
    return {
      subturn,
      yearLabel: `Cycle ${bp.roman} · ${subturn}`,
      until: `T${subturn}`,
      record: { en: tpl.recordEn, zh: tpl.recordZh },
      shock: { ...tpl.shock },
      headline: { en: tpl.headlineEn, zh: tpl.headlineZh },
      bossPowerIncrease: curve.ramp[idx] ?? 20,
      spawnEnemyId: tpl.spawnEnemyId,
      spawnEnemyIds: [...tpl.spawnEnemyIds],
      historicalHand: [...ALL_PLAYER_DECK_CARDS.slice(handStart, handStart + 5)],
      milestoneCardIds: [],
    };
  });

  return {
    stage: s,
    period: periodSuffix,
    title: { ...bp.title },
    subtitle: { ...bp.subtitle },
    initialStats: { ...bp.initialStats },
    boss: {
      id: bp.boss.id,
      name: { ...bp.boss.name },
      subtitle: { ...bp.boss.subtitle },
      targetStat: bp.boss.targetStat,
      baseFactor: 0,
      power: curve.baseP + bp.boss.powerOffset,
      targetP: curve.targetP,
      maxControlP: curve.maxControlP,
    },
    historicalInflationRef: sampleInflationRef(bp.inflationCurve, turns),
    subturns,
    freeDeckBase: [...ALL_PLAYER_DECK_CARDS],
  };
}

export const EKON_LAND_RANDOM_STAGES: Partial<Record<StageNumber, StageConfig>> = {
  1: buildRandomStageConfig(1, 4),
  2: buildRandomStageConfig(2, 4),
  3: buildRandomStageConfig(3, 4),
};

export function getStageConfig(
  stage: StageNumber,
  country: CountryId = 'argentina',
  mode?: GameMode,
  randomCampaign?: RandomCampaignPlan,
): StageConfig {
  if (isRandomMode(mode)) {
    if (randomCampaign) {
      const s = clampRandomStage(stage);
      const turns = randomCampaign.stageTurnCounts[s - 1] ?? 4;
      return buildRandomStageConfig(s, turns, randomCampaign.totalStages);
    }
    return EKON_LAND_RANDOM_STAGES[stage] ?? EKON_LAND_RANDOM_STAGES[1]!;
  }
  if (country === 'germany') return GERMANY_STAGES[stage] ?? GERMANY_STAGES[1]!;
  if (country === 'zimbabwe') return ZIMBABWE_STAGES[stage] ?? ZIMBABWE_STAGES[1]!;
  return ARGENTINA_STAGES[stage];
}

/**
 * Returns true when `cardId` represents a policy/event that actually occurred historically
 * in the active country and period of a Historical Mode campaign.
 * Returns false in Random/Tutorial modes and in counterfactual Route B branches.
 */
export function isHistoricalEventCard(
  state: Pick<GameState, 'mode' | 'country' | 'stage' | 'subturn' | 'routeBranch'>,
  cardId: CardId | null | undefined,
  scope: 'hand' | 'board' = 'hand',
): boolean {
  if (!cardId || state.mode !== 'historical') return false;
  if (cardId === 'ar2_corralito_gate') {
    return state.country === 'argentina' && state.stage === 2 && state.routeBranch !== 'B';
  }
  const cfg = getStageConfig(state.stage, state.country, 'historical');
  const currentScript = cfg.subturns[state.subturn - 1];
  if (!currentScript) return false;
  if (scope === 'hand') {
    if (state.routeBranch === 'B' && Boolean(currentScript.historicalHandRouteB)) {
      return false;
    }
    return Boolean(currentScript.historicalEventCardIds?.includes(cardId));
  }
  // Board scope: highlight cards that were authentic historical events in any turn up through the current one
  for (let i = 0; i < Math.min(state.subturn, cfg.subturns.length); i++) {
    const turn = cfg.subturns[i];
    if (state.routeBranch === 'B' && Boolean(turn.historicalHandRouteB)) continue;
    if (turn.historicalEventCardIds?.includes(cardId)) return true;
  }
  return false;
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
  // --- HISTORICAL CAMPAIGN: STAGE 1 (1946–1990 · 9 TURNS) ---
  s1_t1: buildBriefing({
    key: 's1_t1',
    stage: 1,
    subturn: 1,
    mode: 'historical',
    headlineZh: '央行国有化',
    headlineEn: '1946–1955 · BCRA and Commercial Deposit Nationalization',
    bodyZh:
      '1946 年 3 至 4 月，阿根廷颁布第 8503/46 与第 11554/46 号法令，将中央银行及全部商业银行存款收归国有，结束 1935 年独立治理框架。此后财政赤字可直接向央行透支发钞，通胀中枢随之抬升。',
    bodyEn:
      'In March–April 1946, Decrees 8503/46 and 11554/46 nationalized the BCRA and all commercial bank deposits, ending its 1935 independent charter. Direct central-bank financing of fiscal deficits became routine and lifted baseline inflation.',
  }),

  s1_t2: buildBriefing({
    key: 's1_t2',
    stage: 1,
    subturn: 2,
    mode: 'historical',
    headlineZh: '首轮稳价协议',
    headlineEn: '1956–1969 · Deposit Denationalization and First IMF Plan',
    bodyZh:
      '1957 年商业银行存款恢复非国有化；1958 至 1959 年阿根廷签署首个 IMF 稳定协议，一次性贬值与紧缩令 1959 年通胀冲至 113%。1967 年克里格·瓦塞纳计划一度压低物价，但工资与财政博弈令其瓦解。',
    bodyEn:
      'Commercial deposits were denationalized in 1957, and Argentina entered its first IMF stabilization program in 1958–59 as devaluation pushed 1959 CPI to 113%. The 1967 Krieger Vasena plan briefly cooled prices before wage-fiscal pressures broke it.',
  }),

  s1_t3: buildBriefing({
    key: 's1_t3',
    stage: 1,
    subturn: 3,
    mode: 'historical',
    headlineZh: '换币与冻价',
    headlineEn: '1970–1974 · Law 18,188 Peso Ley and Pacto Social Freeze',
    bodyZh:
      '1970 年 1 月，第 18,188 号法律启用法律比索（Peso Ley）首次削去两个零。1973 年 5 月政府签署《社会契约》冻结物价与工资，但赤字发钞并未停止，行政标价背后迅速积累起短缺与黑市溢价。',
    bodyEn:
      'In January 1970 Law 18,188 introduced the Peso Ley, cutting two zeros from the currency. In May 1973 the Pacto Social froze prices and wages, yet ongoing deficit monetization steadily built goods shortages and parallel FX spreads behind frozen tags.',
  }),

  s1_t4: buildBriefing({
    key: 's1_t4',
    stage: 1,
    subturn: 4,
    mode: 'historical',
    headlineZh: '休克调价',
    headlineEn: '1975–1977 · El Rodrigazo and 444% Stagflation',
    bodyZh:
      '1975 年 6 月，经济部长罗德里戈把美元官价一次上调约 160%、燃料价格最高上调 180%，引发“罗德里加索”休克，次年通胀飙至 444%。价格管制崩裂后滞胀螺旋成形，工资与合同普遍转向指数化。',
    bodyEn:
      'In June 1975 minister Celestino Rodrigo raised the official dollar by ~160% and fuel tariffs by up to 180%—El Rodrigazo—sending 1976 inflation to 444%. Collapsed controls left entrenched cost-push stagflation and pervasive wage-price indexation.',
  }),

  s1_t5: buildBriefing({
    key: 's1_t5',
    stage: 1,
    subturn: 5,
    mode: 'historical',
    headlineZh: '银行倒闭潮',
    headlineEn: '1978–1981 · La Tablita and the 1980 BIR Collapse',
    bodyZh:
      '1978 年 12 月当局推行“汇率预表（La Tablita）”预设贬值路径以锚定通胀，配合金融自由化吸引套利资金。1980 年 3 月最大民营银行 BIR 破产，波及逾 70 家金融机构，银行坏账与挤兑压力骤升。',
    bodyEn:
      'In December 1978 authorities adopted La Tablita, a pre-announced crawling peg paired with financial deregulation. In March 1980 the collapse of Argentina’s largest private bank (BIR) spread across more than 70 institutions, straining reserves and credit.',
  }),

  s1_t6: buildBriefing({
    key: 's1_t6',
    stage: 1,
    subturn: 6,
    mode: 'historical',
    headlineZh: '拉美债务潮',
    headlineEn: '1982–1984 · Foreign Debt Shock and Peso Argentino',
    bodyZh:
      '1982 年拉美外债危机爆发后，国际资本市场融资骤然收紧，央行接手大量私人外债担保。1983 年 6 月第 22,707 号法律推出阿根廷比索再削四个零（累计去六零），财政赤字与议会分歧迫使发钞融资重来。',
    bodyEn:
      'The 1982 Latin American debt shock cut off external borrowing as the state absorbed private foreign debt. In June 1983 Law 22,707 launched the Peso Argentino, removing four more zeros (six total), while deficits and gridlock renewed money creation.',
  }),

  s1_t7: buildBriefing({
    key: 's1_t7',
    stage: 1,
    subturn: 7,
    mode: 'historical',
    headlineZh: '奥币计划',
    headlineEn: '1985–1987 · Decree 1,096 Plan Austral and Price Freeze',
    bodyZh:
      '1985 年 6 月，第 1,096 号法令推行奥币计划，以 1 奥斯特拉尔兑换 1,000 旧比索（削去三个零）并冻结物价、工资与汇率，月通胀从近 30% 降至约 2%。但财政赤字与投资停滞仍埋下反弹隐患。',
    bodyEn:
      'In June 1985 Decree 1,096 launched Plan Austral, swapping 1,000 old pesos per austral (cutting three zeros) alongside a wage, price, and exchange freeze that reduced monthly inflation from ~30% to ~2%. Unresolved deficits and investment freezes persisted.',
  }),

  s1_t8: buildBriefing({
    key: 's1_t8',
    stage: 1,
    subturn: 8,
    mode: 'historical',
    headlineZh: '通胀峰值',
    headlineEn: '1988–1989 · Plan Primavera Collapse and 3,079% Peak',
    bodyZh:
      '1988 年 8 月政府推出“春季计划”试图以双轨汇率稳价，次年初外储告罄引发崩盘。1989 年阿根廷年通胀率冲至 3,079%，7 月单月高达 196.6%，商铺每日多次调价，居民普遍将本币兑换为美元。',
    bodyEn:
      'In August 1988 Plan Primavera tried to stabilize prices with dual exchange rates, but reserve exhaustion broke the peg in early 1989. Annual CPI hit 3,079% (196.6% in July alone) as merchants repriced daily and households fled into US dollars.',
  }),

  s1_t9: buildBriefing({
    key: 's1_t9',
    stage: 1,
    subturn: 9,
    mode: 'historical',
    headlineZh: '定存换债',
    headlineEn: '1990 · Plan Bonex Mandatory Deposit-to-Bond Swap',
    bodyZh:
      '1990 年 1 月，面对再度抬头的物价飙升与银行体系付息重负，政府实施博内克斯计划，将商业银行定期存款强制置换为十年期美元国债以收缩流动性。储户蒙受显著折价，却为次年硬汇率锚扫清旧债负担。',
    bodyEn:
      'In January 1990, confronting renewed price surges and unsustainable short-term bank interest bills, authorities enacted Plan Bonex, converting bank time deposits into 10-year USD bonds to drain liquidity and clear the slate for a hard exchange peg.',
  }),

  // --- HISTORICAL CAMPAIGN: STAGE 2 (1991–2002 · 6 TURNS) ---
  s2_t1: buildBriefing({
    key: 's2_t1',
    stage: 2,
    subturn: 1,
    mode: 'historical',
    headlineZh: '货币局法案',
    headlineEn: '1991–1994 · Law 23,928 Convertibility and 1992 Peso',
    bodyZh:
      '1991 年第 23,928 号《可兑换法》确立 1 比索等于 1 美元与 100% 外储背书，1992 年启用新比索（累计削去十三个零），1994 年通胀降至 3.9%。央行由此丧失发钞与最后贷款人职能，财政缺口转向美元外债。',
    bodyEn:
      'Law 23,928 (Convertibility Law) locked 1 Peso = 1 USD with 100% reserve backing, followed by the 1992 Peso (13 zeros cut cumulatively), lowering 1994 CPI to 3.9%. In return, the BCRA gave up Lender-of-Last-Resort issuance while dollar debt mounted.',
  }),

  s2_t2: buildBriefing({
    key: 's2_t2',
    stage: 2,
    subturn: 2,
    mode: 'historical',
    headlineZh: '龙舌兰冲击',
    headlineEn: '1995 · The Tequila Shock and 18% Deposit Drain',
    bodyZh:
      '1994 年底墨西哥比索贬值引发资本外逃传染，1995 年一季度阿根廷银行体系存款骤降约 18%，多家民营与省级银行承压。由于货币局禁止央行自由印钞救助，当局只能依靠外汇准备金与紧缩措施硬扛挤兑。',
    bodyEn:
      'Mexico’s December 1994 devaluation triggered capital outflows across Latin America, draining roughly 18% of Argentine bank deposits in Q1 1995. Barred from freely printing pesos under Convertibility, authorities defended the peg with reserves and austerity.',
  }),

  s2_t3: buildBriefing({
    key: 's2_t3',
    stage: 2,
    subturn: 3,
    mode: 'historical',
    headlineZh: '通缩与装甲',
    headlineEn: '1998–2000 · Brazil Devaluation, Deflation and Blindaje',
    bodyZh:
      '1998 年起阿根廷陷入连续衰退，1999 年 1 月主要贸易伙伴巴西雷亚尔大幅贬值后，1:1 汇率令出口与制造业持续失血，物价转为通缩（−1.2%）。2000 年 12 月 IMF 牵头提供约 400 亿美元“金融装甲”贷款。',
    bodyEn:
      'Recession began in 1998 and deepened after Brazil devalued the Real in January 1999, leaving Argentina’s 1:1 peg overvalued and tipping prices into deflation (−1.2%). In December 2000 the IMF assembled a ~$40B Blindaje rescue line.',
  }),

  s2_t4: buildBriefing({
    key: 's2_t4',
    stage: 2,
    subturn: 4,
    mode: 'historical',
    headlineZh: '换债与挤兑',
    headlineEn: '2001 (Q1–Q3) · Megacanje Swap and Provincial Patacones',
    bodyZh:
      '2001 年中政府实施高息“大型换债（Megacanje）”延展外债，地方省份发行“帕塔空”等代用券支付薪资，进一步动摇 1:1 美元承诺。年内约两成银行存款外流，此时仍可选择效仿智利转向浮动汇率以避开冻结。',
    bodyEn:
      'In mid-2001 authorities executed the high-yield Megacanje debt swap while provinces issued Patacones scrip to pay wages, eroding faith in 1:1 parity as ~20% of deposits fled. Policymakers face a fork: defend the peg or pivot to a managed float.',
  }),

  s2_t5: buildBriefing({
    key: 's2_t5',
    stage: 2,
    subturn: 5,
    mode: 'historical',
    headlineZh: '存款冻结令',
    headlineEn: '2001.12 · Decree 1570 Corralito and $100B Default',
    bodyZh:
      '2001 年 12 月 1 日，政府颁布第 1570/2001 号法令实施“围栏（Corralito）”限制，每周仅准提取 250 美元现金，引发全国抗议与政府更迭。12 月 23 日国会宣布停付约 950 至 1,000 亿美元主权外债。',
    bodyEn:
      'On Dec 1, 2001, Decree 1570/2001 imposed the Corralito cap of $250/week on cash withdrawals, sparking nationwide protests and political collapse. On Dec 23 Congress halted payments on ~$95B–$100B in sovereign foreign debt.',
  }),

  s2_t5_b: buildBriefing({
    key: 's2_t5_b',
    stage: 2,
    subturn: 5,
    mode: 'historical',
    headlineZh: '浮动稳汇',
    headlineEn: '2001.12 · Managed Float Avoids Deposit Freeze',
    bodyZh:
      '由于已在挤兑全面爆发前效仿智利转向浮动汇率并剥离不良资产，银行体系成功避开 2001 年 12 月的提现冻结令与硬通货荒。本回合仍须借助外储干预与债务展期，稳住市场对新汇率机制的初步信心。',
    bodyEn:
      'Having pivoted to a managed float and carved out bad bank assets before the full run struck, the banking system avoids December’s Corralito freeze and dollar squeeze. Use debt restructuring and liquidity backstops to steady the new regime.',
  }),

  s2_t6: buildBriefing({
    key: 's2_t6',
    stage: 2,
    subturn: 6,
    mode: 'historical',
    headlineZh: '非对称比索化',
    headlineEn: '2002.1–2002.2 · Law 25,561 and Asymmetric Pesification',
    bodyZh:
      '2002 年 1 月第 25,561 号法律正式废除货币局，次月第 214/2002 号法令实施“大围栏（Corralón）”与非对称比索化：美元贷款按 1:1、存款按 1:1.4 折算为比索，当年 GDP 萎缩 10.9%、通胀升至 41%。',
    bodyEn:
      'In Jan 2002 Law 25,561 repealed Convertibility, and Decree 214/2002 imposed Corralón asymmetric Pesification—converting dollar loans at 1:1 and deposits at 1:1.4—shattering bank balance sheets as 2002 GDP fell 10.9% and CPI hit 41%.',
  }),

  s2_t6_b: buildBriefing({
    key: 's2_t6_b',
    stage: 2,
    subturn: 6,
    mode: 'historical',
    headlineZh: '浮动汇率收官',
    headlineEn: '2002.1–2002.2 · Orderly Floating Exit Finale',
    bodyZh:
      '1999 年智利依托财政纪律平稳退出汇率区间，1992 年瑞典通过 Securum 坏账银行集中剥离违约贷款。本局已绕开强制比索化与存款冻结，如今迎来新浮动汇率体制下对汇市投机的最终收官检验。',
    bodyEn:
      'Chile exited its exchange-rate band in 1999 on fiscal discipline, and Sweden carved out defaulted loans via Securum in 1992. Having avoided forced Pesification and deposit freezes, you now face a final market test of the floating regime.',
  }),

  // --- HISTORICAL CAMPAIGN: STAGE 3 (2007–2023 · 4 TURNS) ---
  s3_t1: buildBriefing({
    key: 's3_t1',
    stage: 3,
    subturn: 1,
    mode: 'historical',
    headlineZh: '统计干预',
    headlineEn: '2007–2010 · INDEC Intervention and Price Controls',
    bodyZh:
      '大宗商品出口顺差推动早期复苏后，公共支出与补贴迅速膨胀。2007 年起政府干预国家统计局（INDEC）物价统计，官方通胀数据长期仅为民间估算的一半，同时动用价格管制与出口限制压抑表观涨幅。',
    bodyEn:
      'After an initial commodity-led rebound, public spending and subsidies surged. Starting in 2007 authorities intervened in the statistics agency (INDEC), reporting official CPI near half of private estimates while relying on price controls.',
  }),

  s3_t2: buildBriefing({
    key: 's3_t2',
    stage: 3,
    subturn: 2,
    mode: 'historical',
    headlineZh: '外汇管制',
    headlineEn: '2011–2015 · El Cepo FX Controls and Holdout Dispute',
    bodyZh:
      '2011 年末起政府实施严格外汇管制（El Cepo），衍生出庞大的“蓝美元”黑市汇差。2013 年 2 月阿根廷因统计失真遭 IMF 正式谴责；2014 年又因重组遗留债券诉讼陷入技术性违约，外汇储备持续失血。',
    bodyEn:
      'In late 2011 strict FX controls (El Cepo) split official and parallel ("blue dollar") rates. In Feb 2013 Argentina became the first G20 economy formally censured by the IMF over data quality, and 2014 holdout litigation triggered a technical default.',
  }),

  s3_t3: buildBriefing({
    key: 's3_t3',
    stage: 3,
    subturn: 3,
    mode: 'historical',
    headlineZh: '资本骤停',
    headlineEn: '2016–2019 · Inflation Targeting and 2018 Sudden Stop',
    bodyZh:
      '2016 年政府解除汇控并尝试转向通胀目标制与市场融资，但财政赤字削减缓慢。2018 年美联储加息叠加严重干旱触发资本骤停，比索腰斩，政府被迫签署 570 亿美元 IMF 救援协议并在 2019 年重启汇控。',
    bodyEn:
      'Authorities lifted FX controls in 2016 and adopted inflation targeting while narrowing deficits gradually. In 2018 Fed hikes and a severe drought triggered a sudden stop that halved the peso, forcing a $57B IMF deal and renewed controls in 2019.',
  }),

  s3_t4: buildBriefing({
    key: 's3_t4',
    stage: 3,
    subturn: 4,
    mode: 'historical',
    headlineZh: '票据付息潮',
    headlineEn: '2020–2023 · LELIQ Interest Snowball and 211% CPI',
    bodyZh:
      '疫情纾困期间央行大幅直接融资财政，随后为回笼流动性被迫发行高息短期票据（LELIQ）。基准利率升至 133% 后，仅票据利息本身便构成巨额发钞源，净外储转负，2023 年底年通胀率飙升至 211.4%。',
    bodyEn:
      'Pandemic monetization forced the BCRA to sterilize liquidity with high-yield short-term notes (LELIQs). As policy rates hit 133%, interest payments on BCRA liabilities themselves drove rapid money creation, pushing net reserves negative and 2023 CPI to 211.4%.',
  }),

  // --- HISTORICAL CAMPAIGN: STAGE 4 (2023.12–2026 · 2 TURNS) ---
  s4_t1: buildBriefing({
    key: 's4_t1',
    stage: 4,
    subturn: 1,
    mode: 'historical',
    headlineZh: '零赤字休克',
    headlineEn: '2023.12–2024.12 · Zero-Deficit Shock and LELIQ Cleanup',
    bodyZh:
      '2023 年 12 月新政府将官汇一次贬至 800 比索兑 1 美元，颁布第 70/2023 号行政法令并锁定零赤字硬预算，同步清理央行高息票据（LELIQ）与逆回购负债。单月通胀由 25.5% 降至 2.7%，2024 年全年回落至 117.8%。',
    bodyEn:
      'In Dec 2023 authorities devalued the official peso to 800/USD, issued DNU 70/2023, locked a hard zero-deficit anchor, and cleared remunerated BCRA LELIQ/pases liabilities. Monthly CPI dropped from 25.5% to 2.7%, bringing 2024 annual CPI to 117.8%.',
  }),

  s4_t2: buildBriefing({
    key: 's4_t2',
    stage: 4,
    subturn: 2,
    mode: 'historical',
    headlineZh: '汇率松绑',
    headlineEn: '2025–2026 · $20B IMF EFF and Wide Currency Band',
    bodyZh:
      '2025 年 4 月阿根廷获批 200 亿美元 IMF 中期贷款（EFF）以充实外储，随后取消个人购汇管制并转向宽幅汇率区间管理。当年 GDP 反弹 4.4%、全年通胀降至 31.5%，市场正在检验零赤字锚能否守住自由汇市。',
    bodyEn:
      'In April 2025 a $20B IMF Extended Fund Facility replenished reserves as authorities lifted personal FX controls into a wide currency band. With 2025 GDP rebounding +4.4% and CPI easing to 31.5%, fiscal discipline faces its final market anchor test.',
  }),

  // --- RANDOM SIMULATION BRIEFINGS (EKON LAND · GENERIC MACRO SANDBOX) ---
  random_s1_t1: buildBriefing({
    key: 'random_s1_t1',
    stage: 1,
    subturn: 1,
    mode: 'random',
    headlineZh: '赤字与印钞',
    headlineEn: 'Ekon Land · Fiscal Deficits and Money Creation',
    bodyZh:
      'Ekon Land 的财政支出持续超出税收，货币当局面临直接发钞弥补缺口的压力，通胀预期开始抬头。本局全牌池已随机洗牌，请结合手牌工具稳住开局冲击。',
    bodyEn:
      'Across Ekon Land, public spending outruns tax revenue and monetary expansion pushes inflation expectations higher. The full policy deck has been freshly shuffled; stabilize the opening shock with the cards drawn.',
  }),

  random_s1_t2: buildBriefing({
    key: 'random_s1_t2',
    stage: 1,
    subturn: 2,
    mode: 'random',
    headlineZh: '物价螺旋',
    headlineEn: 'Ekon Land · Price Spiral and Debt Strain',
    bodyZh:
      '价格上涨与工资调整相互传导，通胀惯性逐步积累，主权债务与市场波动同步抬升。请留意场上敌方的阻挡与增益机制，合理安排出牌次序与三项指标成本。',
    bodyEn:
      'Rising prices and wage adjustments now reinforce one another while debt and market volatility mount. Watch for active blockers and amplifiers on the board as you sequence policies and protect your indicators.',
  }),

  random_s1_t3: buildBriefing({
    key: 'random_s1_t3',
    stage: 1,
    subturn: 3,
    mode: 'random',
    headlineZh: '信用考验',
    headlineEn: 'Ekon Land · Credibility and Anchor Trial',
    bodyZh:
      '市场正在检验货币与财政政策的公信力：若赤字与投机情绪得不到遏制，危机压力将不断累积。请提前部署护盾机构或推进长期体制工程，为终局留出安全余量。',
    bodyEn:
      'Markets are testing the credibility of your monetary and fiscal anchor: unchecked deficits and speculation compound Crisis Pressure each turn. Establish institutional shields or advance long-term reforms ahead of the finale.',
  }),

  random_s1_t4: buildBriefing({
    key: 'random_s1_t4',
    stage: 1,
    subturn: 4,
    mode: 'random',
    headlineZh: '通胀决战',
    headlineEn: 'Ekon Land · Currency Confidence Reckoning',
    bodyZh:
      '本币储值职能迎来最终考验，非正规换汇与做空力量集中涌现。本回合为第一阶段终局窗口，须守住三项指标均大于 0，并将危机压力控制在失控红线（26）以内。',
    bodyEn:
      'Confidence in domestic money faces its decisive reckoning as parallel markets and short sellers converge. In this final turn of Stage 1, keep all three indicators above 0 and Crisis Pressure at or below 26.',
  }),

  random_s2_t1: buildBriefing({
    key: 'random_s2_t1',
    stage: 2,
    subturn: 1,
    mode: 'random',
    headlineZh: '储备防线',
    headlineEn: 'Ekon Land · Foreign Reserves and Debt Pressure',
    bodyZh:
      '进入第二阶段后，跨境资本流动与外债滚续成为核心考验，商业银行准备金缓冲面临考验。请结合随机抽到的机构与政策牌尽早构筑防线，防止流动性缺口扩大。',
    bodyEn:
      'In Stage 2, cross-border capital flows and external debt rollovers become the main stress point as bank reserve buffers tighten. Use your shuffled institutions and policies to build defenses early.',
  }),

  random_s2_t2: buildBriefing({
    key: 'random_s2_t2',
    stage: 2,
    subturn: 2,
    mode: 'random',
    headlineZh: '金融传染',
    headlineEn: 'Ekon Land · Contagion and Credit Tightening',
    bodyZh:
      '外部冲击引发资产抛售与信贷收缩，风险在银行账本与债市之间连锁扩散。优先清除会持续滋生或递增的危机源头，同时关注准备金覆盖率与主权风险溢价变化。',
    bodyEn:
      'External shocks spark asset fire-sales and tighter credit, transmitting risk between bank balance sheets and bond markets. Neutralize spreading or escalating threats first while watching reserves and risk premia.',
  }),

  random_s2_t3: buildBriefing({
    key: 'random_s2_t3',
    stage: 2,
    subturn: 3,
    mode: 'random',
    headlineZh: '存款挤兑',
    headlineEn: 'Ekon Land · Depositor Withdrawals and Liquidity',
    bodyZh:
      '储户担忧兑付能力而加快提现，部分准备金银行体系面临反向货币乘数收缩。请权衡加固准备金护盾、启用最后贷款人工具或调整汇率体制，稳住金融稳定与产出。',
    bodyEn:
      'Rising depositor anxiety accelerates withdrawals, straining fractional-reserve banking through a reverse money multiplier. Weigh reinforcing shields, liquidity backstops, or exchange-regime flexibility to protect stability and output.',
  }),

  random_s2_t4: buildBriefing({
    key: 'random_s2_t4',
    stage: 2,
    subturn: 4,
    mode: 'random',
    headlineZh: '终局稳锚',
    headlineEn: 'Ekon Land · Exchange Pressure and Final Check',
    bodyZh:
      '资本外流、汇率投机与债务压力在最后一轮交织爆发，Ekon Land 的宏观稳锚进入收官检验。请保持三项指标均高于 0，并将终局危机压力控制在失控红线（27）以内。',
    bodyEn:
      'Capital outflows, currency speculation, and debt stress peak in the final window of Ekon Land’s macro sandbox. Keep all three indicators above 0 and bring final Crisis Pressure at or below 27.',
  }),
};

export function getSubturnBriefing(
  stage: StageNumber,
  subturn: SubturnNumber,
  mode: GameMode = 'historical',
  routeBranch: 'A' | 'B' | 'custom' = 'A',
  country: CountryId = 'argentina',
  randomCampaign?: RandomCampaignPlan,
): SubturnBriefing {
  if (isRandomMode(mode)) {
    const s = clampRandomStage(stage);
    const turns = clampRandomTurnCount(randomCampaign?.stageTurnCounts[s - 1] ?? 4);
    const bp = RANDOM_STAGE_BLUEPRINTS[s];
    const curve = RANDOM_PRESSURE_CURVES[turns] ?? RANDOM_PRESSURE_CURVES[4];
    const tpl = selectRandomBeatTemplate(bp, subturn, turns);
    const isFinal = subturn >= turns;
    const bodyZh = isFinal
      ? tpl.bodyZh.replace('失控红线以内', `失控红线（${curve.maxControlP}）以内`)
      : tpl.bodyZh;
    const bodyEn = isFinal
      ? tpl.bodyEn.replace('within the collapse line', `at or below ${curve.maxControlP}`)
      : tpl.bodyEn;
    return buildBriefing({
      key: `random_s${s}_t${subturn}_of_${turns}`,
      stage: s,
      subturn,
      mode: 'random',
      headlineZh: tpl.headlineZh,
      headlineEn: `Ekon Land · ${tpl.headlineEn}`,
      bodyZh,
      bodyEn,
    });
  }
  if (country !== 'argentina') {
    const script = getStageConfig(stage, country, 'historical').subturns[subturn - 1];
    const body = script.briefing!;
    return buildBriefing({
      key: `${country}_historical_s${stage}_t${subturn}`,
      stage,
      subturn,
      mode: 'historical',
      headlineZh: script.headline.zh,
      headlineEn: `${script.yearLabel} · ${script.headline.en}`,
      bodyZh: body.zh,
      bodyEn: body.en,
    });
  }
  const histKey = `s${stage}_t${subturn}`;
  if (routeBranch === 'B' && SUBTURN_BRIEFINGS[`${histKey}_b`]) {
    return SUBTURN_BRIEFINGS[`${histKey}_b`];
  }
  return SUBTURN_BRIEFINGS[histKey] ?? SUBTURN_BRIEFINGS.s1_t1;
}
