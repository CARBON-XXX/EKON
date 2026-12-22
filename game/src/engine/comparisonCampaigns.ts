import type { CountryId, StageConfig, StageNumber } from './types';
import { getCountryMapper } from './macroModels';

// The reference curve follows a scripted CT path. It never represents observed CPI.
// Cross-country cards illustrate policy choices, including counterfactual alternatives.
function scenario(
  country: CountryId,
  referenceCT: [number, number, number],
  config: Omit<StageConfig, 'freeDeckBase' | 'historicalInflationRef'>,
): StageConfig {
  const mapper = getCountryMapper(country, config.stage);
  const [a, b, c] = referenceCT;
  const draws = config.subturns.flatMap(turn => turn.historicalHand)
    .filter(id => !id.startsWith('curse_'));
  return {
    ...config,
    freeDeckBase: [...new Set(draws)],
    historicalInflationRef: [
      mapper.mapInflationPct(config.initialStats.CT), mapper.mapInflationPct(a),
      mapper.mapInflationPct(b), mapper.mapInflationPct(c),
    ],
  };
}

export const GERMANY_STAGES: Record<StageNumber, StageConfig> = {
  1: scenario('germany', [40, 19, 61], {
    stage: 1,
    period: '1914–1923',
    title: { zh: '战争融资与纸马克', en: 'War finance and the paper mark' },
    subtitle: { zh: '从停兑黄金到地租马克', en: 'From gold suspension to the Rentenmark' },
    initialStats: { CT: 48, FS: 52, RO: 54 },
    boss: {
      id: 'de_mark_flight',
      name: { zh: '纸马克贬值', en: 'Flight from the mark' },
      subtitle: { zh: '货币扩张与抢购', en: 'Monetary expansion and panic buying' },
      targetStat: 'CT', baseFactor: 0, power: 57, targetP: 15, maxControlP: 25,
    },
    subturns: [
      {
        subturn: 1, yearLabel: '1914–1918',
        headline: { zh: '黄金停兑', en: 'Gold redemption stops' },
        briefing: {
          zh: '1914 年德国停止用纸币兑换黄金。政府借债支付军费，央行增加发钞。若商品供应跟不上，赤字印钞保住的产出会以通胀控制为代价。',
          en: 'In 1914 Germany suspended gold redemption. The state borrowed to finance war and the Reichsbank issued notes. Printing supports output today but puts trust at risk when goods are scarce.',
        },
        shock: { ms: 2, dlf: 1, piE: 2 },
        bossPowerIncrease: 0, spawnEnemyId: 'em_fiscal_deficit',
        spawnEnemyIds: ['em_fiscal_deficit', 'em_panic_rumor'],
        historicalHand: ['gl_deficit_print', 'gl_price_control', 'gl_tax_bureau', 'gl_debt_restructure', 'gl_rate_hike'],
        milestoneCardIds: ['gl_tax_bureau', 'gl_deficit_print'],
      },
      {
        subturn: 2, yearLabel: '1919–1922',
        headline: { zh: '战债与赔款', en: 'Debts and reparations' },
        briefing: {
          zh: '战债、社会开支和赔款压在同一份预算上。央行贷款增加，公众急于花掉纸币。财政紧缩能降低危机压力，代价是企业和家庭面对更少的订单。',
          en: 'War debts, social spending and reparations weigh on the budget. Central bank lending rises and households rush to spend their marks. Fiscal restraint can check pressure at a cost to output.',
        },
        shock: { ms: 1, md: -1, piE: 6, dlf: 2 },
        bossPowerIncrease: 22, spawnEnemyId: 'em_wage_price_spiral',
        spawnEnemyIds: ['em_wage_price_spiral', 'em_credit_downgrade'],
        historicalHand: ['gl_price_control', 'gl_ela_window', 'gl_fiscal_austerity', 'intl_brazil_urv', 'intl_germany_rentenmark'],
        milestoneCardIds: ['intl_germany_rentenmark', 'gl_fiscal_austerity'],
      },
      {
        subturn: 3, yearLabel: '1923',
        headline: { zh: '地租马克', en: 'The Rentenmark' },
        briefing: {
          zh: '1923 年，工人一领到工资就抢购物资，纸马克失去储值功能。11 月地租马克问世。换币能否站稳，取决于财政是否还要靠发钞维持。',
          en: 'In 1923 workers spent wages as soon as they were paid. The paper mark could no longer store value. November brought the Rentenmark. Its credibility depends on ending reliance on new money.',
        },
        shock: { md: -2, piE: 14, slf: -1 },
        bossPowerIncrease: 20, spawnEnemyId: 'em_speculative_attack',
        spawnEnemyIds: ['em_speculative_attack', 'em_shadow_mint', 'em_parallel_dollar'],
        historicalHand: ['curse_black_fx', 'gl_deficit_print', 'gl_fx_intervene', 'gl_debt_restructure', 'gl_rate_hike'],
        milestoneCardIds: ['gl_fx_intervene'],
      },
    ],
  }),
  2: scenario('germany', [43, 24, 56], {
    stage: 2,
    period: '1936–1948',
    title: { zh: '限价、配给与换币', en: 'Price controls and currency reform' },
    subtitle: { zh: '从货币过剩到西部货币改革', en: 'From excess money to reform in the west' },
    initialStats: { CT: 53, FS: 54, RO: 65 },
    boss: {
      id: 'de_shortages',
      name: { zh: '配给与短缺', en: 'Rationing and scarcity' },
      subtitle: { zh: '限价掩盖购买力损失', en: 'Price ceilings hide purchasing power losses' },
      targetStat: 'RO', baseFactor: 0, power: 42, targetP: 15, maxControlP: 25,
    },
    subturns: [
      {
        subturn: 1, yearLabel: '1936–1945',
        headline: { zh: '限价与配给', en: 'Prices are frozen' },
        briefing: {
          zh: '价格冻结和配给压住官价，军费融资又让货币越积越多。此阶段通胀图模拟受限的标价，真正的危险是买不到货。保住实体产出，谨慎使用价格管制。',
          en: 'Rationing and price freezes held down official prices as war finance expanded money. The chart models posted prices. Scarcity threatens real output even when those prices look stable.',
        },
        shock: { ms: 3, piE: 3 },
        bossPowerIncrease: 0, spawnEnemyId: 'em_fiscal_deficit',
        spawnEnemyIds: ['em_fiscal_deficit', 'em_shadow_mint'],
        historicalHand: ['gl_price_control', 'gl_tax_bureau', 'gl_deficit_print', 'gl_fx_intervene', 'gl_debt_restructure'],
        milestoneCardIds: ['gl_tax_bureau'],
      },
      {
        subturn: 2, yearLabel: '1945–1947',
        headline: { zh: '香烟货币', en: 'Cigarettes become money' },
        briefing: {
          zh: '战后，手里有钱也买不到足够的食物。黑市上，人们以物换物，香烟也能充当货币。牌桌用「地下美元」模拟替代交易，黑市汇差会继续挤压金融稳定。',
          en: 'After the war, cash could not buy enough food. People bartered or paid in cigarettes. The parallel-market card models substitute money here. An unresolved black-market spread strains banks.',
        },
        shock: { md: -3, piE: 6, slf: -2, bad: 6 },
        bossPowerIncrease: 16, spawnEnemyId: 'em_parallel_dollar',
        spawnEnemyIds: ['em_parallel_dollar', 'em_credit_downgrade'],
        historicalHand: ['curse_black_fx', 'intl_sweden_securum', 'gl_ela_window', 'gl_rate_hike', 'gl_fx_intervene'],
        milestoneCardIds: ['intl_sweden_securum', 'curse_black_fx'],
      },
      {
        subturn: 3, yearLabel: '1948',
        headline: { zh: '德国马克', en: 'The Deutsche Mark' },
        briefing: {
          zh: '1948 年西部占领区发行德国马克，并逐步放开价格。商品重回货架，但储蓄者承受损失。本局借用巴西双锚制模拟另一种重建计价信心的选择。',
          en: 'The western zones introduced the Deutsche Mark in 1948 and lifted many price controls. Goods returned to shops but savers bore losses. Brazil’s unit of account offers an alternative model for restoring trust.',
        },
        shock: { ms: -3, md: 2, piE: -4, slf: 1 },
        bossPowerIncrease: 16, spawnEnemyId: 'em_wage_price_spiral',
        spawnEnemyIds: ['em_wage_price_spiral', 'em_vulture_fund', 'em_panic_rumor'],
        historicalHand: ['intl_brazil_urv', 'gl_fiscal_austerity', 'gl_fx_intervene', 'gl_rate_hike', 'gl_ela_window'],
        milestoneCardIds: ['intl_brazil_urv', 'gl_fiscal_austerity'],
      },
    ],
  }),
};

export const ZIMBABWE_STAGES: Record<StageNumber, StageConfig> = {
  1: scenario('zimbabwe', [36, 24, 8], {
    stage: 1,
    period: '2000–2008',
    title: { zh: '产出收缩与超级通胀', en: 'Output collapse and hyperinflation' },
    subtitle: { zh: '赤字融资与货币替代', en: 'Deficit finance and currency substitution' },
    initialStats: { CT: 48, FS: 55, RO: 56 },
    boss: {
      id: 'zw_hyperinflation',
      name: { zh: '本币失信', en: 'Flight from local money' },
      subtitle: { zh: '货币扩张与商品短缺', en: 'Money growth amid shortages' },
      targetStat: 'CT', baseFactor: 0, power: 44, targetP: 14, maxControlP: 24,
    },
    subturns: [
      {
        subturn: 1, yearLabel: '2000–2003',
        headline: { zh: '产出与税收', en: 'Output and taxes' },
        briefing: {
          zh: '津巴布韦的生产萎缩，税收随之吃紧。赤字印钞能暂时支撑开支，但货币增加得比商品快，价格就会上涨。要把有限的产出留给哪项政策？',
          en: 'Falling output squeezed Zimbabwe’s tax base. Printing can sustain spending for a while, but prices rise if money grows faster than goods. Which policy is worth its cost in output?',
        },
        shock: { ms: 1, dlf: 2, piE: 4, slf: -1 },
        bossPowerIncrease: 0, spawnEnemyId: 'em_fiscal_deficit',
        spawnEnemyIds: ['em_fiscal_deficit', 'em_shadow_mint'],
        historicalHand: ['gl_deficit_print', 'gl_tax_bureau', 'gl_fiscal_austerity', 'gl_fx_intervene', 'gl_ela_window'],
        milestoneCardIds: ['gl_tax_bureau', 'gl_deficit_print'],
      },
      {
        subturn: 2, yearLabel: '2004–2006',
        headline: { zh: '央行补贴', en: 'Central bank subsidies' },
        briefing: {
          zh: '央行承担补贴和优惠贷款等本应列入政府预算的支出。新增货币推高通胀预期，人们转向外币。动用外储可以缓解抛售，却会消耗金融缓冲。',
          en: 'Central bank subsidies and cheap credit took on the role of budget spending. Money creation fed inflation expectations and demand for foreign currency. Intervention can slow selling but uses up reserves.',
        },
        shock: { ms: 2, piE: 9, md: -1, res: -4, dep: -4 },
        bossPowerIncrease: 16, spawnEnemyId: 'em_parallel_dollar',
        spawnEnemyIds: ['em_parallel_dollar', 'em_vulture_fund'],
        historicalHand: ['gl_capital_control', 'gl_fx_intervene', 'gl_rate_hike', 'gl_debt_restructure', 'intl_brazil_urv'],
        milestoneCardIds: ['intl_brazil_urv', 'gl_rate_hike'],
      },
      {
        subturn: 3, yearLabel: '2007–2008',
        headline: { zh: '货币替代', en: 'Currency substitution' },
        briefing: {
          zh: '持续高通胀让本币难以储值和计价。人们收到钱就急于花掉，商户转向外币报价。你能否减轻财政对发钞的依赖？本局借用德国地租马克模拟另一种稳定方案。',
          en: 'Hyperinflation undermined saving and pricing in local money. Households rushed to spend and merchants quoted foreign prices. Can the budget rely less on new money? The Rentenmark offers a comparison.',
        },
        shock: { ms: 3, md: -3, piE: 25, slf: -2, rp: 6 },
        bossPowerIncrease: 18, spawnEnemyId: 'em_wage_price_spiral',
        spawnEnemyIds: ['em_wage_price_spiral', 'em_shadow_mint', 'em_credit_downgrade'],
        historicalHand: ['curse_black_fx', 'intl_germany_rentenmark', 'gl_price_control', 'gl_fiscal_austerity', 'intl_swiss_ela'],
        milestoneCardIds: ['intl_germany_rentenmark', 'intl_swiss_ela'],
      },
    ],
  }),
  2: scenario('zimbabwe', [75, 48, 29], {
    stage: 2,
    period: '2009–2019',
    title: { zh: '多币制与本币重启', en: 'Multiple currencies and the local dollar' },
    subtitle: { zh: '现金短缺与汇率分化', en: 'Cash shortages and exchange-rate gaps' },
    initialStats: { CT: 62, FS: 44, RO: 56 },
    boss: {
      id: 'zw_cash_shortage',
      name: { zh: '外币短缺', en: 'Foreign Cash Shortage' },
      subtitle: { zh: '存款与外币现金缺口', en: 'Deposits versus foreign cash' },
      targetStat: 'FS', baseFactor: 0, power: 42, targetP: 16, maxControlP: 26,
    },
    subturns: [
      {
        subturn: 1, yearLabel: '2009–2015',
        headline: { zh: '多种货币流通', en: 'A multicurrency economy' },
        briefing: {
          zh: '2009 年，津巴布韦正式允许多种货币流通。物价趋稳，央行却不能印出美元来满足提款。先建立准备金缓冲，再看银行能承受多大的现金需求。',
          en: 'Zimbabwe adopted multiple currencies in 2009. Prices stabilized, but the central bank could not print US dollars to meet withdrawals. Build reserves before testing how much cash banks can supply.',
        },
        shock: { piE: -6, slf: 1, res: -3, dep: -3, rp: -2 },
        bossPowerIncrease: 0, spawnEnemyId: 'em_bank_run_mob',
        spawnEnemyIds: ['em_bank_run_mob', 'em_flight_wave'],
        historicalHand: ['gl_price_control', 'gl_tax_bureau', 'gl_reserve_pool', 'gl_debt_restructure', 'gl_fx_intervene'],
        milestoneCardIds: ['gl_reserve_pool'],
      },
      {
        subturn: 2, yearLabel: '2016–2018',
        headline: { zh: '债券钞票', en: 'Bond notes' },
        briefing: {
          zh: '2016 年，央行推出与美元名义等值的债券钞票。银行账户上的余额未必能换到等量美元，市场开始给现金标出不同价格。',
          en: 'The central bank issued bond notes at official parity with the US dollar in 2016. A bank balance did not guarantee the same amount in cash, and markets began quoting separate cash prices.',
        },
        shock: { ms: 2, piE: 6, res: -5, dep: -5, slf: -2, rp: 3 },
        bossPowerIncrease: 17, spawnEnemyId: 'em_parallel_dollar',
        spawnEnemyIds: ['em_parallel_dollar', 'em_contagion_core'],
        historicalHand: ['curse_black_fx', 'gl_capital_control', 'gl_fiscal_austerity', 'intl_swiss_ela', 'gl_fx_intervene'],
        milestoneCardIds: ['intl_swiss_ela', 'curse_black_fx'],
      },
      {
        subturn: 3, yearLabel: '2019',
        headline: { zh: '本币重启', en: 'The local dollar returns' },
        briefing: {
          zh: '2019 年 2 月，电子余额与债券钞票改以 RTGS 元计价。6 月，津巴布韦元成为境内唯一法偿货币。恢复发行权后，如何防止新一轮通胀侵蚀存款？',
          en: 'Zimbabwe redenominated electronic balances and bond notes in RTGS dollars in February 2019. In June the Zimbabwe dollar became sole legal tender. How can renewed issuance avoid eroding savings?',
        },
        shock: { rp: 4, slf: -1, md: -2, piE: 9 },
        bossPowerIncrease: 17, spawnEnemyId: 'em_speculative_attack',
        spawnEnemyIds: ['em_speculative_attack', 'em_vulture_fund', 'em_sovereign_debt'],
        historicalHand: ['gl_rate_hike', 'gl_fx_intervene', 'intl_brazil_urv', 'intl_sweden_securum', 'gl_debt_restructure'],
        milestoneCardIds: ['intl_brazil_urv', 'intl_sweden_securum'],
      },
    ],
  }),
};

