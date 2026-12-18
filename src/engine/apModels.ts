import type {
  APChartId,
  APPreviewProjection,
  ChartSocialImpact,
  GameState,
} from './types';

function analyzeMoneyMarket(
  state: GameState,
  preview?: APPreviewProjection | null,
): ChartSocialImpact {
  const m = preview ? preview.after : state.macro;
  const stats = preview ? preview.projectedStats : state.stats;
  const d = preview?.deltas;
  const prefixZh = preview ? '预演影响：' : '';
  const prefixEn = preview ? 'Preview: ' : '';

  if (m.hyperinflationAlert || m.inflationPct >= 100 || stats.CT <= 15) {
    return {
      titleZh: '超市改价与屯粮',
      titleEn: 'Price Re-Tagging & Hoarding',
      summaryZh: `${prefixZh}年通胀率（π）升至 ${m.inflationPct.toFixed(1)}%，本币购买力按小时蒸发。超市店员每天多次更换价签，工薪族领薪当天立刻采购粮油或换取黑市美元，工资追不上物价。`,
      summaryEn: `${prefixEn}Annual CPI (π) at ${m.inflationPct.toFixed(1)}% erodes purchasing power by the hour. Supermarkets re-tag shelves daily while workers convert paychecks into groceries or street dollars before sunset.`,
      tone: 'danger',
    };
  }

  if (d && d.msShift >= 1.5 && m.inflationPct >= 20) {
    return {
      titleZh: '印钞与生活成本',
      titleEn: 'Money Printing & Living Costs',
      summaryZh: `${prefixZh}货币供给（MS）右移推升通胀预期（πᵉ）至 ${m.expectedInflation.toFixed(1)}%。流动性虽缓解财政压力，但很快传导至菜市场与房租账单，家庭存款实际缩水。`,
      summaryEn: `${prefixEn}Rightward Money Supply (MS) expansion lifts expected inflation (πᵉ) to ${m.expectedInflation.toFixed(1)}%, quickly spilling into food and rent bills and shrinking household purchasing power.`,
      tone: 'danger',
    };
  }

  if (m.moneyMarketRate >= 45 || (d && d.msShift <= -1.5 && stats.RO <= 30)) {
    return {
      titleZh: '利率抬升与信贷收缩',
      titleEn: 'Rate Surge & Credit Contraction',
      summaryZh: `${prefixZh}名义利率（i*）攀升至 ${m.moneyMarketRate.toFixed(1)}%，市场流动性收紧。中小商铺周转贷款断流并裁员，家庭分期消费与房贷停滞。`,
      summaryEn: `${prefixEn}Nominal rate (i*) surging to ${m.moneyMarketRate.toFixed(1)}% tightens credit. Small shops struggle to restock inventory, factories cut shifts, and household borrowing stalls.`,
      tone: 'warn',
    };
  }

  if (d && (d.expectedInflation <= -5 || d.msShift <= -1) && m.inflationPct < 45) {
    return {
      titleZh: '紧缩与预期回落',
      titleEn: 'Tightening & Expectation Anchor',
      summaryZh: `${prefixZh}货币纪律收紧压低通胀预期（πᵉ）至 ${m.expectedInflation.toFixed(1)}%。企业融资成本虽承压，但市民不必再抢购屯货，食品与水电价格恢复可预期。`,
      summaryEn: `${prefixEn}Monetary restraint lowers expected inflation (πᵉ) to ${m.expectedInflation.toFixed(1)}%. Despite credit tightness, grocery prices stop jumping daily and families regain budget visibility.`,
      tone: 'positive',
    };
  }

  if (m.inflationPct >= 20) {
    return {
      titleZh: '通胀与薪资缩水',
      titleEn: 'Inflation & Wage Erosion',
      summaryZh: `${prefixZh}年通胀率（π）达 ${m.inflationPct.toFixed(1)}%，名义利率（i*）维持在 ${m.moneyMarketRate.toFixed(1)}%。水电、面包与公交票价接连上调，家庭缩减开支并转向外币保值。`,
      summaryEn: `${prefixEn}With CPI (π) at ${m.inflationPct.toFixed(1)}% and i* at ${m.moneyMarketRate.toFixed(1)}%, utilities and staple foods outpace wages, pushing families to trim spending and hold foreign currency.`,
      tone: 'warn',
    };
  }

  return {
    titleZh: '物价与货币秩序',
    titleEn: 'Price & Monetary Order',
    summaryZh: `${prefixZh}年通胀率（π）控制在 ${m.inflationPct.toFixed(1)}%，名义利率（i*）为 ${m.moneyMarketRate.toFixed(1)}%。商户报价按月保持稳定，工薪家庭能够放心存钱并规划开支。`,
    summaryEn: `${prefixEn}CPI (π) at ${m.inflationPct.toFixed(1)}% and i* at ${m.moneyMarketRate.toFixed(1)}% keep retail prices predictable, allowing households to budget monthly wages without currency hoarding.`,
    tone: m.inflationPct <= 10 ? 'positive' : 'calm',
  };
}

function analyzeInflationGdp(
  state: GameState,
  preview?: APPreviewProjection | null,
): ChartSocialImpact {
  const m = preview ? preview.after : state.macro;
  const stats = preview ? preview.projectedStats : state.stats;
  const prefixZh = preview ? '预演影响：' : '';
  const prefixEn = preview ? 'Preview: ' : '';

  if ((m.inflationPct >= 50 || m.hyperinflationAlert) && m.gdpGrowthPct <= -3) {
    return {
      titleZh: '停产与粮价并行',
      titleEn: 'Plant Closures & Food Inflation',
      summaryZh: `${prefixZh}通胀升至 ${m.inflationPct.toFixed(1)}% 的同时实际 GDP 萎缩 ${m.gdpGrowthPct.toFixed(1)}%。工业区工厂停产裁员，失业人群面对上涨的食品价格陷入生计困境。`,
      summaryEn: `${prefixEn}CPI reaches ${m.inflationPct.toFixed(1)}% even as real GDP contracts ${m.gdpGrowthPct.toFixed(1)}%. Factory closures swell unemployment lines just as staple food prices climb.`,
      tone: 'danger',
    };
  }

  if (m.gdpGrowthPct <= -5 || stats.RO <= 20) {
    return {
      titleZh: '产出萎缩与失业',
      titleEn: 'Output Contraction & Layoffs',
      summaryZh: `${prefixZh}实际 GDP 增速跌至 ${m.gdpGrowthPct.toFixed(1)}%（实体产出（RO）为 ${stats.RO}）。中小企业接连关停、制造与建筑岗位减少，地方税收随之收缩。`,
      summaryEn: `${prefixEn}Real GDP falls to ${m.gdpGrowthPct.toFixed(1)}% (Real Output ${stats.RO}). Shuttered workshops, unpaid municipal wages, and falling neighborhood demand strain households.`,
      tone: 'danger',
    };
  }

  if (m.inflationPct >= 100 || m.hyperinflationAlert) {
    return {
      titleZh: '通胀与本币替代',
      titleEn: 'Inflation & Currency Substitution',
      summaryZh: `${prefixZh}年通胀率冲上 ${m.inflationPct.toFixed(1)}%，超出薪资调整速度。商铺拒收小面额纸币，居民囤积米面罐头，交易退回美元计价。`,
      summaryEn: `${prefixEn}At ${m.inflationPct.toFixed(1)}% inflation, shopkeepers reject small bills, shelves empty under hoarding runs, and commerce shifts to U.S. dollars.`,
      tone: 'danger',
    };
  }

  if (m.gdpGrowthPct < 0) {
    return {
      titleZh: '紧缩周期与就业',
      titleEn: 'Adjustment & Employment',
      summaryZh: `${prefixZh}实际 GDP 增速为 ${m.gdpGrowthPct.toFixed(1)}%，通胀率 ${m.inflationPct.toFixed(1)}%。紧缩压制需求，工厂缩减班次、零售营业额下降，这是稳价付出的调整成本。`,
      summaryEn: `${prefixEn}Real GDP stands at ${m.gdpGrowthPct.toFixed(1)}% with CPI at ${m.inflationPct.toFixed(1)}%. Disinflation cools demand, trimming overtime shifts and retail turnover.`,
      tone: 'warn',
    };
  }

  if (m.inflationPct <= 12 && m.gdpGrowthPct >= 0) {
    return {
      titleZh: '物价与就业企稳',
      titleEn: 'Price & Job Stabilization',
      summaryZh: `${prefixZh}年通胀率回落至 ${m.inflationPct.toFixed(1)}%，实际 GDP 保持 +${m.gdpGrowthPct.toFixed(1)}% 增长。工厂重新招工扩产，家庭实际收入逐步修复。`,
      summaryEn: `${prefixEn}CPI settles at ${m.inflationPct.toFixed(1)}% alongside +${m.gdpGrowthPct.toFixed(1)}% real GDP growth—factories rehire workers while paychecks keep their real value.`,
      tone: 'positive',
    };
  }

  return {
    titleZh: '通胀与产出平衡',
    titleEn: 'Inflation & Output Balance',
    summaryZh: `${prefixZh}实际 GDP 增速 ${m.gdpGrowthPct >= 0 ? '+' : ''}${m.gdpGrowthPct.toFixed(1)}%，但 ${m.inflationPct.toFixed(1)}% 的通胀仍推高家庭生活成本，企业推迟跨年度扩产计划。`,
    summaryEn: `${prefixEn}Real GDP runs at ${m.gdpGrowthPct >= 0 ? '+' : ''}${m.gdpGrowthPct.toFixed(1)}%, yet ${m.inflationPct.toFixed(1)}% inflation erodes real wages and deters multi-year business investment.`,
    tone: 'calm',
  };
}

function analyzeTAccount(
  state: GameState,
  preview?: APPreviewProjection | null,
): ChartSocialImpact {
  const m = preview ? preview.after : state.macro;
  const t = m.tAccount;
  const stats = preview ? preview.projectedStats : state.stats;
  const d = preview?.deltas;
  const prefixZh = preview ? '预演影响：' : '';
  const prefixEn = preview ? 'Preview: ' : '';

  if (t.depositsFrozen) {
    return {
      titleZh: '银行冻结与抗议',
      titleEn: 'Deposit Freeze & Protests',
      summaryZh: `${prefixZh}活期存款已被行政冻结（Corralito）。取款机贴满停用封条，储户每周仅可取出限额现金买菜，退休老人与上班族围堵银行铁门抗议，现金交易停摆。`,
      summaryEn: `${prefixEn}Demand deposits are frozen (Corralito). ATMs run dry behind shutters, families face weekly cash caps, and savers protest outside locked bank branches.`,
      tone: 'danger',
    };
  }

  if (t.reserves < 10 || m.reserveRatioPct < 6 || stats.FS <= 20) {
    return {
      titleZh: '准备金告急与挤兑',
      titleEn: 'Reserve Drain & Bank Queues',
      summaryZh: `${prefixZh}银行准备金跌至 ${t.reserves.toFixed(0)}（准备金率 ${m.reserveRatioPct.toFixed(1)}%）。储户天亮前在分行外排队长龙抢提现金，一旦柜台断钞，支付清算将在数小时内连锁停摆。`,
      summaryEn: `${prefixEn}Bank reserves drop to ${t.reserves.toFixed(0)} (${m.reserveRatioPct.toFixed(1)}% buffer). Depositors queue before dawn to pull cash—if vaults empty, payroll clearing stalls.`,
      tone: 'danger',
    };
  }

  if (d && d.badAssets <= -6) {
    return {
      titleZh: '坏账剥离与信用修复',
      titleEn: 'Bad-Asset Carve-Out & Credit',
      summaryZh: `${prefixZh}不良资产降至 ${t.badAssets.toFixed(0)}，准备金回升至 ${t.reserves.toFixed(0)}。银行卸下违约包袱，储户恐慌降温，企业工资代发与流动资金贷款恢复。`,
      summaryEn: `${prefixEn}Carving out bad assets cuts defaults to ${t.badAssets.toFixed(0)} and lifts reserves to ${t.reserves.toFixed(0)}, calming depositors and reviving working-capital credit.`,
      tone: 'positive',
    };
  }

  if (t.badAssets >= 15) {
    return {
      titleZh: '坏账积压与惜贷',
      titleEn: 'Bad-Asset Overhang & Credit Freeze',
      summaryZh: `${prefixZh}不良资产升至 ${t.badAssets.toFixed(0)}，侵蚀银行资本金。银行收紧企业授信并催收旧贷，农场与中小厂商拿不到周转资金。`,
      summaryEn: `${prefixEn}Bad assets swelling to ${t.badAssets.toFixed(0)} impair bank solvency. Lenders halt credit lines and call in loans, starving workshops and farms of working capital.`,
      tone: 'warn',
    };
  }

  if (d && d.reserves >= 8) {
    return {
      titleZh: '准备金回补与柜台现金',
      titleEn: 'Reserve Buffer & Teller Cash',
      summaryZh: `${prefixZh}银行准备金增至 ${t.reserves.toFixed(0)}（准备金率 ${m.reserveRatioPct.toFixed(1)}%）。分行金库现金充裕，可应对集中提现需求，遏制挤兑谣言扩散。`,
      summaryEn: `${prefixEn}Reserves rise to ${t.reserves.toFixed(0)} (${m.reserveRatioPct.toFixed(1)}% ratio), keeping ATM drawers stocked and defusing bank-run rumors.`,
      tone: 'positive',
    };
  }

  if (t.centralBankLoans >= 16) {
    return {
      titleZh: '央行贴现与流动性',
      titleEn: 'Central Bank Liquidity Lifeline',
      summaryZh: `${prefixZh}商业银行向央行借款升至 ${t.centralBankLoans.toFixed(0)}，暂保储户取款不断链，但市场仍紧盯央行信用与汇市波动。`,
      summaryEn: `${prefixEn}Central bank loans reach ${t.centralBankLoans.toFixed(0)}—keeping ATM withdrawals open while markets monitor solvency and exchange stability.`,
      tone: 'warn',
    };
  }

  return {
    titleZh: '银行业账面与清算',
    titleEn: 'Bank Balance Sheet & Clearing',
    summaryZh: `${prefixZh}准备金 ${t.reserves.toFixed(0)}、不良资产 ${t.badAssets.toFixed(0)}（准备金率 ${m.reserveRatioPct.toFixed(1)}%）。储户随存随取、企业薪资按时到账，金融体系正常运转。`,
    summaryEn: `${prefixEn}Reserves (${t.reserves.toFixed(0)}) and bad assets (${t.badAssets.toFixed(0)}) maintain a ${m.reserveRatioPct.toFixed(1)}% buffer, supporting withdrawals, payrolls, and business loans.`,
    tone: m.reserveRatioPct >= 12 ? 'positive' : 'calm',
  };
}

function analyzeFisherAndLF(
  state: GameState,
  preview?: APPreviewProjection | null,
  focus: 'fisher_lf' | 'loanable_funds' | 'fisher' = 'fisher_lf',
): ChartSocialImpact {
  const m = preview ? preview.after : state.macro;
  const d = preview?.deltas;
  const divergence = Math.abs(m.realRate - m.exactRealRate);
  const prefixZh = preview ? '预演影响：' : '';
  const prefixEn = preview ? 'Preview: ' : '';

  if (
    focus !== 'fisher' &&
    (m.riskPremium >= 12 || m.loanableFundsRealRate >= 14 || (d && d.slfShift <= -2))
  ) {
    return {
      titleZh: '风险溢价与企业融资',
      titleEn: 'Risk Premium & Firm Credit',
      summaryZh: `${prefixZh}主权风险溢价升至 ${m.riskPremium.toFixed(1)}%、可贷资金实际利率达 ${m.loanableFundsRealRate.toFixed(1)}%。外资撤离令国内信贷枯竭，工厂无力采购设备、中小商户借不到贷款。`,
      summaryEn: `${prefixEn}Risk premium (${m.riskPremium.toFixed(1)}%) pushes real borrowing costs to ${m.loanableFundsRealRate.toFixed(1)}%. Capital outflows shut SMEs out of credit and halt investment.`,
      tone: 'danger',
    };
  }

  if (m.exactRealRate <= -8 || m.realRate <= -10) {
    return {
      titleZh: '负实际利率与储蓄流失',
      titleEn: 'Negative Real Rates & Savings Flight',
      summaryZh: `${prefixZh}精确真实利率跌至 ${m.exactRealRate.toFixed(1)}%（预期通胀 πᵉ 达 ${m.expectedInflation.toFixed(1)}%）。存钱进银行跑不赢物价，居民清空存折去买美元或实物，银行储蓄池被掏空。`,
      summaryEn: `${prefixEn}Exact real rate falls to ${m.exactRealRate.toFixed(1)}% with expected inflation at ${m.expectedInflation.toFixed(1)}%. Savings accounts lose value, driving households into dollars and goods.`,
      tone: 'danger',
    };
  }

  if (divergence >= 3.0) {
    return {
      titleZh: '费雪偏差与合约收缩',
      titleEn: 'Fisher Gap & Contract Contraction',
      summaryZh: `${prefixZh}线性与精确费雪利率偏差达 ${divergence.toFixed(1)} 个百分点。物价波动扭曲资金定价，银行停止发放多年期房贷与技改贷款。`,
      summaryEn: `${prefixEn}A ${divergence.toFixed(1)}pp gap between linear and exact Fisher rates reflects price distortion: multi-year mortgages and factory loans disappear from the market.`,
      tone: 'warn',
    };
  }

  if (d && (d.dlfShift <= -1.5 || d.riskPremium <= -2 || d.slfShift >= 1)) {
    return {
      titleZh: '财政减压与民间融资',
      titleEn: 'Crowding-In & Private Credit',
      summaryZh: `${prefixZh}可贷资金实际利率回落至 ${m.loanableFundsRealRate.toFixed(1)}%、风险溢价降至 ${m.riskPremium.toFixed(1)}%。政府减少挤占信贷，企业重新获得中长期资金用于扩产与招工。`,
      summaryEn: `${prefixEn}Loanable-funds rate eases to ${m.loanableFundsRealRate.toFixed(1)}% with risk premium at ${m.riskPremium.toFixed(1)}%, freeing savings for private machinery purchases and hiring.`,
      tone: 'positive',
    };
  }

  if (m.exactRealRate >= 0 && m.exactRealRate <= 8 && m.loanableFundsRealRate <= 9.5) {
    return {
      titleZh: '正实际利率与储蓄',
      titleEn: 'Positive Real Rates & Savings',
      summaryZh: `${prefixZh}精确真实利率 ${m.exactRealRate.toFixed(1)}%、可贷资金利率 ${m.loanableFundsRealRate.toFixed(1)}%。居民存款跑赢物价、愿意留在本币银行，企业也能负担贷款利息扩大生产。`,
      summaryEn: `${prefixEn}With exact real rate at ${m.exactRealRate.toFixed(1)}% and loanable-funds rate at ${m.loanableFundsRealRate.toFixed(1)}%, deposits keep real value while firms afford expansion loans.`,
      tone: 'positive',
    };
  }

  return {
    titleZh: '利率与借贷观望',
    titleEn: 'Borrowing Costs & Caution',
    summaryZh: `${prefixZh}可贷资金实际利率 ${m.loanableFundsRealRate.toFixed(1)}%、精确真实利率 ${m.exactRealRate.toFixed(1)}%。风险溢价令企业推迟扩建厂房，居民偏向短期存款。`,
    summaryEn: `${prefixEn}Real borrowing rate (${m.loanableFundsRealRate.toFixed(1)}%) and exact real return (${m.exactRealRate.toFixed(1)}%) keep firms hesitant to expand while savers stay short-term.`,
    tone: m.exactRealRate < 0 || m.loanableFundsRealRate >= 10 ? 'warn' : 'calm',
  };
}

/**
 * Translates each of the 4 AP Macroeconomics Unit 4 charts' current and previewed
 * numeric shifts into concrete real-world social impact for zero-context players.
 */
export function getChartSocialImpact(
  tab: APChartId,
  state: GameState,
  preview?: APPreviewProjection | null,
): ChartSocialImpact {
  switch (tab) {
    case 'macro_dual':
    case 'money_market':
      return analyzeMoneyMarket(state, preview);
    case 'inflation_gdp':
      return analyzeInflationGdp(state, preview);
    case 't_account':
      return analyzeTAccount(state, preview);
    case 'fisher_lf':
      return analyzeFisherAndLF(state, preview, 'fisher_lf');
    case 'loanable_funds':
      return analyzeFisherAndLF(state, preview, 'loanable_funds');
    case 'fisher':
      return analyzeFisherAndLF(state, preview, 'fisher');
  }
}
