import type { BilingualText, StageNumber } from '../engine/types';

export interface TimelineMetric {
  label: BilingualText;
  value: string;
}

export interface TimelineNode {
  id: string;
  order: number;
  period: string;
  eraTag: BilingualText;
  title: BilingualText;
  subtitle: BilingualText;
  status: 'context' | 'playable' | 'expansion';
  playableStage?: StageNumber;
  keyFigures: TimelineMetric[];
  historicalSummary: BilingualText;
  apUnit4Link: {
    topics: string[];
    title: BilingualText;
    explanation: BilingualText;
  };
  trinitySnapshot: {
    fixedFX: boolean;
    freeCapital: boolean;
    independentMP: boolean;
    note: BilingualText;
  };
}

export const ARGENTINA_TIMELINE_NODES: TimelineNode[] = [
  {
    id: 'era_1880_1945',
    order: 1,
    period: '1880–1945',
    eraTag: { en: 'PROLOGUE ARCHIVE', zh: '序幕档案' },
    title: {
      en: 'Gold Standard, Caja de Conversión & Founding of BCRA',
      zh: '金本位兑换局与央行设立',
    },
    subtitle: {
      en: 'Agro-export era to Law 12,155 (1935) central bank',
      zh: '农牧出口时代与 1935 年央行（BCRA）设立',
    },
    status: 'context',
    keyFigures: [
      { label: { en: 'BCRA Founded', zh: '央行创立' }, value: '1935 (Law 12,155)' },
      { label: { en: 'First General Manager', zh: '首任总经理' }, value: 'Raúl Prebisch' },
      { label: { en: 'Early Regime', zh: '早期锚定' }, value: 'Gold / Mixed BCRA' },
    ],
    historicalSummary: {
      en: 'In 1899 Argentina anchored its peso to gold via the Caja de Conversión, becoming one of the world’s wealthiest agro-exporters. After the 1929 Great Depression shattered the gold standard, Law 12,155 created the Banco Central de la República Argentina (BCRA) in 1935 under Raúl Prebisch with mixed public-private governance specifically designed to shield money creation from fiscal capture.',
      zh: '1899 年阿根廷设立兑换局实行金本位，跃居全球最富裕农牧出口国之一。1929 年大萧条击碎金本位后，1935 年依据第 12,155 号法律设立阿根廷中央银行（BCRA），由劳尔·普雷维什任首任总经理，采用公私混合产权以防财政绑架印钞权。',
    },
    apUnit4Link: {
      topics: ['Topic 4.3', 'Topic 4.6'],
      title: {
        en: 'Commodity-Backed Money vs. Independent Fiat Central Banking',
        zh: '商品锚货币向现代独立央行的制度过渡',
      },
      explanation: {
        en: 'Illustrates the three functions of money (medium of exchange, unit of account, store of value) and why central bank governance structure determines long-run price stability.',
        zh: '展示货币三大职能（交易媒介、计价单位、价值储藏）以及央行治理独立性如何决定长期币值信用。',
      },
    },
    trinitySnapshot: {
      fixedFX: true,
      freeCapital: true,
      independentMP: false,
      note: {
        en: 'Classical gold-standard peg prioritized FX stability & capital openness over domestic monetary discretion.',
        zh: '古典金本位时代以固定汇率与资本自由为锚，放弃主动货币扩张权。',
      },
    },
  },

  {
    id: 'era_1946_1990',
    order: 2,
    period: '1946–1990',
    eraTag: { en: 'STAGE 1', zh: '第一阶段' },
    title: {
      en: 'BCRA Nationalization, Fiscal Dominance & Inflation',
      zh: '央行国有化、赤字货币化与通胀',
    },
    subtitle: {
      en: '4 currency resets (13 zeros cut), 1989 3,079% CPI & Plan Bonex',
      zh: '四度换币削去 13 个零、1989 年 3,079% 通胀与定存换债',
    },
    status: 'playable',
    playableStage: 1,
    keyFigures: [
      { label: { en: '1989 Peak CPI', zh: '1989 年峰值通胀' }, value: '3,079% (Jul: 196.6%/mo)' },
      { label: { en: 'Zeros Removed', zh: '累计削去零位' }, value: '13 Zeros (10¹³)' },
      { label: { en: 'Key Decrees', zh: '核心转折法令' }, value: '1946 Nat. · 1985 Austral · 1990 Bonex' },
    ],
    historicalSummary: {
      en: 'Decrees 8503/46 and 11554/46 nationalized the BCRA and bank deposits in 1946, turning the central bank into a chronic financier of fiscal deficits. Repeated shocks (1975 Rodrigazo) and heterodox pegs without fiscal consolidation (1985 Plan Austral) collapsed into 3,079% hyperinflation in 1989, forcing the 1990 Plan Bonex conversion of time deposits into 10-year bonds.',
      zh: '1946 年第 8503/46 与 11554/46 号法令将央行与存款全面国有化，央行沦为财政赤字提款机。历经 1975 年罗德里加索休克与 1985 年奥斯特拉尔计划失败后，1989 年通胀冲至 3,079%（7 月单月 196.6%），1990 年被迫实施博内克斯计划强行将定期存款置换为 10 年期美元债。',
    },
    apUnit4Link: {
      topics: ['Topic 4.2', 'Topic 4.3', 'Topic 4.5', 'Topic 4.6'],
      title: {
        en: 'Quantity Theory (MV = PY), Expected Inflation & Exact Fisher Divergence',
        zh: '交易方程式（MV=PY）、通胀预期螺旋与精确费雪效应',
      },
      explanation: {
        en: 'Sustained rightward shifts in Money Supply (MS) accelerate velocity (V) as money loses its store-of-value function; at triple- and quadruple-digit inflation, the AP linear Fisher approximation (r ≈ i − πᵉ) sharply diverges from the exact Fisher equation.',
        zh: '持续赤字印钞推动货币供给 MS 右移并击穿价值储藏职能导致流通速度 V 失控；超高通胀下线性费雪近似与精确费雪公式出现剧烈背离。',
      },
    },
    trinitySnapshot: {
      fixedFX: true,
      freeCapital: true,
      independentMP: true,
      note: {
        en: 'Plan Austral attempted a fixed peg while fiscal monetization kept independent money creation alive—triggering an Impossible Trinity crash.',
        zh: '奥斯特拉尔计划期间企图兼得固定汇率与财政印钞，直接触发不可能三角崩溃。',
      },
    },
  },

  {
    id: 'era_1991_2002',
    order: 3,
    period: '1991–2002',
    eraTag: { en: 'STAGE 2', zh: '第二阶段' },
    title: {
      en: '1:1 Dollar Currency Board, 2001 Bank Run & Corralito',
      zh: '美元货币局、银行挤兑与存款冻结',
    },
    subtitle: {
      en: 'Convertibility Law 23,928, deposit run & $95B–$100B default',
      zh: '兑换法锚定、最后贷款人缺位、存款冻结与外债违约',
    },
    status: 'playable',
    playableStage: 2,
    keyFigures: [
      { label: { en: 'Convertibility CPI', zh: '货币局期通胀' }, value: '3.9% (1994) / -1.2% (1999)' },
      { label: { en: '2001 Bank Run', zh: '2001 存款流失' }, value: '~20% Drain · Dec 1 Corralito' },
      { label: { en: '2001–02 Crash', zh: '违约与衰退' }, value: '$95B–$100B Default · -10.9% GDP · 41% CPI' },
    ],
    historicalSummary: {
      en: 'Convertibility Law 23,928 (April 1991) locked 1 Peso = 1 USD with 100% reserve backing, slashing inflation from >3,000% to 3.9% by 1994. Yet sacrificing monetary independence left the BCRA powerless as a Lender of Last Resort. Following external shocks, provincial Patacones breached the peg’s credibility, igniting a 20% deposit run, the Dec 2001 Corralito freeze, a ~$95B–$100B default, and Jan 2002 asymmetric pesification (-10.9% GDP, 41% CPI).',
      zh: '1991 年《可兑换法》以 100% 黄金外汇储备锁定 1:1 美元汇率，1994 年通胀骤降至 3.9% 并在 1999 年出现通缩。但彻底放弃最后贷款人职能埋下隐患：外部冲击叠加地方发行帕塔空代用券打破公信力，2001 年存款流失约 20%，12 月爆发 Corralito 存款冻结与近千亿美元违约，2002 年废除货币局致 GDP 跌 -10.9%、CPI 升至 41%。',
    },
    apUnit4Link: {
      topics: ['Topic 4.4', 'Topic 4.6', 'Topic 4.7'],
      title: {
        en: 'Fractional Reserve Banking, T-Account Runs, Loanable Funds & Impossible Trinity',
        zh: '部分准备金挤兑、银行 T 型账户冻结、可贷资金与不可能三角',
      },
      explanation: {
        en: 'Direct classroom dual-analysis case: without Lender of Last Resort elasticity, dollar deposit withdrawals contract reserves via a reverse money multiplier, while sovereign default shifts S_LF sharply left. Parallel Route B tests Chile’s managed float & Sweden’s Securum bad bank.',
        zh: 'AP 双分析核心标杆：无最后贷款人兜底时美元挤兑引爆反向货币乘数收缩与 S_LF 左移；路线 B 平行对比智利有序浮动与瑞典 Securum 坏银行。',
      },
    },
    trinitySnapshot: {
      fixedFX: true,
      freeCapital: true,
      independentMP: false,
      note: {
        en: 'Convertibility locked Fixed FX + Free Capital by law; provincial Patacones forced Independent MP back ON, shattering the triangle.',
        zh: '货币局以法律锁死「固定汇率+资本自由」；地方帕塔空强行点亮第三角引发系统崩盘。',
      },
    },
  },

  {
    id: 'era_2003_2015',
    order: 4,
    period: '2003–2015',
    eraTag: { en: 'EXPANSION ARCHIVE', zh: '后续扩展档案' },
    title: {
      en: 'Commodity Rebound, INDEC Intervention & FX Controls (Cepo)',
      zh: '大宗商品周期、统计干预与外汇管制（Cepo）',
    },
    subtitle: {
      en: 'Post-default surpluses to monetization & blue dollar',
      zh: '违约后顺差转赤字、外汇管制与蓝美元汇差',
    },
    status: 'expansion',
    keyFigures: [
      { label: { en: 'INDEC Intervention', zh: '统计机构干预' }, value: '2007–2015 (IMF Censure)' },
      { label: { en: 'FX Controls Start', zh: '严格汇控启动' }, value: 'Oct 2011 (Cepo Cambiario)' },
      { label: { en: 'Parallel FX Gap', zh: '双轨汇差' }, value: 'Blue Dollar Spread > 50%+' },
    ],
    historicalSummary: {
      en: 'After a sharp 2003–2007 commodity-led rebound and the 2005 debt restructuring, rising fiscal subsidies returned Argentina to deficit monetization. From 2007 to 2015, political intervention in the national statistics agency (INDEC) distorted official CPI figures, while October 2011 capital controls (cepo cambiario) spawned a persistent official-vs-blue-dollar exchange gap.',
      zh: '2003–2007 年借大宗商品周期与债务重组实现复苏后，高额财政补贴再度推高赤字。2007–2015 年干预国家统计局（INDEC）遭 IMF 谴责，2011 年 10 月启动严格外汇管制（Cepo），官方与黑市蓝美元价差再度扩大。',
    },
    apUnit4Link: {
      topics: ['Topic 4.3', 'Topic 4.6', 'Topic 4.7'],
      title: {
        en: 'Repressed Inflation, Capital Controls & Credibility Erosion',
        zh: '压抑型通胀、资本账户封锁与制度公信力损耗',
      },
      explanation: {
        en: 'Closing the capital account attempts to preserve both a managed FX rate and monetary financing, but distorts relative prices and discourages private loanable funds supply (S_LF).',
        zh: '试图以严厉资本管制同时维持官方汇率与国内货币宽松，导致相对价格扭曲与可贷资金供给萎缩。',
      },
    },
    trinitySnapshot: {
      fixedFX: true,
      freeCapital: false,
      independentMP: true,
      note: {
        en: 'Strict capital controls (cepo) switched Free Capital OFF to defend an overvalued official peso alongside fiscal expansion.',
        zh: '启动严厉外汇管制关闭资本自由流动，以换取官方汇率管理与国内货币扩张空间。',
      },
    },
  },

  {
    id: 'era_2016_2023',
    order: 5,
    period: '2016–2023',
    eraTag: { en: 'EXPANSION ARCHIVE', zh: '后续扩展档案' },
    title: {
      en: 'Exchange Float, IMF Loan & 211.4% Inflation',
      zh: '汇率浮动、IMF 贷款与 211.4% 通胀',
    },
    subtitle: {
      en: 'BCRA Leliq/Pases expansion, net reserves & 133% policy rate',
      zh: '央行付息票据扩张、净外储转负与 133% 利率',
    },
    status: 'expansion',
    keyFigures: [
      { label: { en: '2023 Annual CPI', zh: '2023 年通胀' }, value: '211.4%' },
      { label: { en: '2023 Policy Rate', zh: '2023 基准利率' }, value: '133% Nominal' },
      { label: { en: 'FX Spread & Reserves', zh: '汇差与净外储' }, value: '>100% Gap · Negative Net FX' },
    ],
    historicalSummary: {
      en: 'An attempted 2015–2018 float and inflation-targeting shift lacked sufficient fiscal consolidation and ended in a 2018 sudden stop and a record IMF program. Capital controls returned in 2019 ($200/month cap). Pandemic monetization and ballooning interest-bearing BCRA liabilities (Leliqs/Pases) pushed 2023 inflation to 211.4%, policy rates to 133%, parallel FX spreads above 100%, and net reserves deeply negative.',
      zh: '2015–2018 年短暂放开汇率并尝试通胀目标制，但因财政整顿不足在 2018 年遭遇资本骤停与创纪录 IMF 贷款，2019 年重设月购汇 200 美元上限。随后央行付息票据（Leliq/Pases）滚雪球扩张，至 2023 年底 CPI 飙至 211.4%、基准利率 133%、黑市汇差超 100% 且净外储深度为负。',
    },
    apUnit4Link: {
      topics: ['Topic 4.2', 'Topic 4.5', 'Topic 4.6'],
      title: {
        en: 'Quasi-Fiscal Monetary Expansion & Unanchored Fisher Expectations',
        zh: '准财政付息扩表与费雪名义利率恶性循环',
      },
      explanation: {
        en: 'Demonstrates that raising nominal policy rates to 133% cannot stabilize inflation if central-bank interest payments themselves create new base money faster than money demand.',
        zh: '揭示当央行自身付息负债反过来制造基础货币扩张时，即便名义利率升至 133%，仍无法锚定实际利率与通胀预期。',
      },
    },
    trinitySnapshot: {
      fixedFX: true,
      freeCapital: false,
      independentMP: true,
      note: {
        en: 'Tight FX controls + crawling official peg + quasi-fiscal money creation depleted net reserves below zero.',
        zh: '官方爬行汇率叠加严厉汇控与准财政发钞，最终耗空央行净外汇储备。',
      },
    },
  },

  {
    id: 'era_2024_2026',
    order: 6,
    period: '2024–2026',
    eraTag: { en: 'EXPANSION ARCHIVE', zh: '后续扩展档案' },
    title: {
      en: 'Zero-Deficit Anchor & Disinflation',
      zh: '零赤字锚定与去通胀',
    },
    subtitle: {
      en: 'Primary surpluses, Apr 2025 $20B IMF deal & CPI 211.4% -> 31.5% -> 1.5%/mo',
      zh: '基本财政盈余、2025.4 IMF 协议与通胀由 211.4% 降至 31.5% 及单月 1.5%',
    },
    status: 'expansion',
    keyFigures: [
      { label: { en: 'Disinflation Path', zh: '去通胀轨迹' }, value: '211.4% → 117.8% → 31.5%' },
      { label: { en: 'Nov 2026 Monthly CPI', zh: '2026.11 单月通胀' }, value: '1.5% / mo (31.9% YoY)' },
      { label: { en: 'Apr 2025 Reform', zh: '2025.4 汇改' }, value: '$20B IMF · Personal Cepo Lifted' },
    ],
    historicalSummary: {
      en: 'Beginning Dec 2023, Argentina enacted a strict zero-deficit shock—achieving consecutive primary fiscal surpluses in 2024 and 2025 while halting treasury monetization and clearing transitional BCRA liabilities by July 2025. On April 11, 2025, an IMF $20B agreement accompanied lifting personal FX controls into a managed band. Annual inflation fell from 211.4% (2023) to 117.8% (2024), 31.5% (2025), and 1.5% monthly in Nov 2026, alongside sharp upfront real-output adjustment.',
      zh: '2023 年 12 月起阿根廷实施严格零赤字休克，2024 与 2025 年连续实现基本财政盈余并全面禁止财政印钞，2025 年 7 月清零央行过渡票据。2025 年 4 月 11 日签署 200 亿美元 IMF 协议并放开个人汇控。年通胀由 2023 年 211.4% 降至 2024 年 117.8%、2025 年 31.5%，2026 年 11 月单月降至 1.5%，同时付出了沉重的前置实体产出收缩代价。',
    },
    apUnit4Link: {
      topics: ['Topic 4.5', 'Topic 4.6', 'Topic 4.7'],
      title: {
        en: 'Ending Fiscal Dominance: Contractionary Shift & LIFE = COST Trade-off',
        zh: '终结财政主导：紧缩左移与同源机会成本权衡',
      },
      explanation: {
        en: 'Closing the fiscal deficit eliminates treasury pressure on MS and shifts D_LF left, rebuilding Currency Trust (CT) at a steep upfront Real Output (RO) cost—the exact LIFE = COST trade-off modeled in this game.',
        zh: '彻底消除财政赤字切断了货币超发源头并推动 D_LF 左移，以高昂的短期实体活力（RO）代价重塑币值信用（CT），完美呼应本游戏核心同源费用机制。',
      },
    },
    trinitySnapshot: {
      fixedFX: false,
      freeCapital: true,
      independentMP: true,
      note: {
        en: 'Transitioning from rigid FX controls toward a wider crawling band and fiscal-anchored monetary discipline.',
        zh: '从僵化汇控逐步过渡至宽幅爬行区间与财政锚定下的货币纪律。',
      },
    },
  },
];
