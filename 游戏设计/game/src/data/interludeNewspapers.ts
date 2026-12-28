import type { BilingualText, CountryId, StageNumber } from '../engine/types';

export type InterludeNewspaperKey =
  | 'ar_s1_s2'
  | 'ar_s2_s3'
  | 'ar_s3_s4'
  | 'de_s1_s2'
  | 'de_s2_s3'
  | 'de_s3_s4'
  | 'zw_s1_s2'
  | 'zw_s2_s3';

export interface InterludeSummaryPoint {
  title: BilingualText;
  body: BilingualText;
}

export interface InterludeNewspaperMeta {
  id: InterludeNewspaperKey;
  country: CountryId;
  fromStage: StageNumber;
  toStage: StageNumber;
  /** 16:9 Blender Cycles desktop hero render */
  heroImagePath: string;
  /** High-resolution flat newsprint front-page scan for magnification */
  flatImagePath: string;
  paperName: BilingualText;
  issueDate: BilingualText;
  issueMeta: string;
  headline: BilingualText;
  originalHeadline: string;
  kicker: BilingualText;
  nextStageLabel: BilingualText;
  summaryHeading: BilingualText;
  summaryPoints: readonly InterludeSummaryPoint[];
  periodQuote: {
    original: string;
    translation: BilingualText;
  };
}

export const INTERLUDE_NEWSPAPERS: Readonly<Record<InterludeNewspaperKey, InterludeNewspaperMeta>> = {
  ar_s1_s2: {
    id: 'ar_s1_s2',
    country: 'argentina',
    fromStage: 1,
    toStage: 2,
    heroImagePath: './assets/interludes/ar_s1_s2_hero.webp',
    flatImagePath: './assets/interludes/ar_s1_s2_flat.webp',
    paperName: {
      zh: '《EKON 邮报》El Correo de EKON',
      en: 'El Correo de EKON (Buenos Aires)',
    },
    issueDate: {
      zh: '1991 年 3 月 21 日 · 星期四',
      en: 'Thursday, March 21, 1991',
    },
    issueMeta: 'Edición EKON · Nº 1 · Buenos Aires',
    headline: {
      zh: '经济全面美元化',
      en: 'Economy Fully Dollarized',
    },
    originalHeadline: 'DOLARIZAN LA ECONOMIA',
    kicker: {
      zh: '经济部长卡瓦略深夜向国会呈交《可兑换法》草案，拟自四月一日起锁死汇率并封停无储备发钞',
      en: 'Economy Minister Domingo Cavallo submits the Convertibility Bill to Congress ahead of the April 1 monetary peg',
    },
    nextStageLabel: {
      zh: '进入第二阶段 · 美元货币局（1991–2002）',
      en: 'Stage 2 · Currency Board (1991–2002)',
    },
    summaryHeading: {
      zh: '《可兑换法》草案要点摘要',
      en: 'Convertibility Bill — Five Key Clauses',
    },
    summaryPoints: [
      {
        title: { zh: '汇率锁死一比一万', en: 'Hard 10,000-to-1 Exchange Parity' },
        body: {
          zh: '自四月一日起法定自由兑换，官汇锁定 1 美元 = 10,000 奥斯特拉尔，并授权行政当局择期删零更换新币。',
          en: 'From April 1, free convertibility fixes the statutory ceiling at 10,000 australes per US dollar, clearing the path to a redenominated 1:1 peso.',
        },
      },
      {
        title: { zh: '百分百储备背书', en: '100% Gold & FX Reserve Backing' },
        body: {
          zh: '中央银行（BCRA）依法严禁发行任何缺乏黄金与外汇储备全额对应的货币，彻底叫停靠印钞填补国库赤字。',
          en: 'The BCRA is legally barred from issuing domestic currency without full gold and foreign-exchange backing, ending deficit monetization.',
        },
      },
      {
        title: { zh: '全面废除指数化', en: 'Full Repeal of Indexation' },
        body: {
          zh: '禁止工资、租金与贷款按过往通胀自动加价；公用事业费率理顺后冻结，既有调价房租与债务一律折减。',
          en: 'Automatic inflation indexing in wages, rents, and contracts is abolished while utility tariffs are frozen after final alignment.',
        },
      },
      {
        title: { zh: '允许外币计价结算', en: 'Legal Foreign-Currency Contracts' },
        body: {
          zh: '境内一切契约、商业交易与银行存款皆可合法以美元等外币订立与履行，恢复长期合约的计价信心。',
          en: 'Domestic contracts, commerce, and bank deposits may be legally denominated and settled in US dollars to restore monetary trust.',
        },
      },
      {
        title: { zh: '财政平衡硬红线', en: 'Hard Fiscal-Balance Red Line' },
        body: {
          zh: '方案成败全系于政府支出不得超出税收；一旦再现赤字超支，与美元的固定平价即告破裂，通胀必将重燃。',
          en: 'The regime survives only if government spending stays within tax revenue; renewed deficits will shatter dollar parity and reignite inflation.',
        },
      },
    ],
    periodQuote: {
      original:
        '“Todo el esquema depende de que el Gobierno no gaste más de lo que recauda; si lo hace se romperá la paridad con el dólar y volverá la inflación.”',
      translation: {
        zh: '“整套方案全系于政府支出不得超出税收；一旦超支，与美元的平价即告破裂，通胀必将重燃。”',
        en: '“The entire scheme depends on the Government not spending more than it collects; if it does, dollar parity will break and inflation will return.”',
      },
    },
  },

  ar_s2_s3: {
    id: 'ar_s2_s3',
    country: 'argentina',
    fromStage: 2,
    toStage: 3,
    heroImagePath: './assets/interludes/ar_s2_s3_hero.webp',
    flatImagePath: './assets/interludes/ar_s2_s3_flat.webp',
    paperName: {
      zh: '《EKON 邮报》El Correo de EKON',
      en: 'El Correo de EKON (Buenos Aires)',
    },
    issueDate: {
      zh: '2007 年 2 月 6 日 · 星期二',
      en: 'Tuesday, February 6, 2007',
    },
    issueMeta: 'Edición EKON · Nº 2 · Buenos Aires',
    headline: {
      zh: '官方一月通胀仅报一点一',
      en: 'Official January Inflation Prints 1.1%',
    },
    originalHeadline: 'EL INDICE OFICIAL DE INFLACION DIO 1,1% EN ENERO',
    kicker: {
      zh: '国家统计局物价指数编制突遭改组，官报涨幅与居民日常篮子严重背离，市场公信力警报拉响',
      en: 'An abrupt INDEC shake-up clouds Argentina’s official CPI print as regulated prices diverge from household costs',
    },
    nextStageLabel: {
      zh: '进入第三阶段 · 外汇管制与高息票据（2007–2023）',
      en: 'Stage 3 · FX Controls & LELIQ Inflation (2007–2023)',
    },
    summaryHeading: {
      zh: '统计局改组与物价争议要点',
      en: 'INDEC Shake-Up & Price Dispute — Five Key Points',
    },
    summaryPoints: [
      {
        title: { zh: '官报 1.1% 与基本菜篮脱节', en: '1.1% Official CPI vs. 2.6% Food Basket' },
        body: {
          zh: '官方一月消费者物价指数仅录得 1.1%，显著低于基本食品篮子 2.6% 的实际涨幅，引发经济界普遍质疑。',
          en: 'January’s official CPI registered just 1.1%, sharply understating the 2.6% rise in the basic food basket and drawing immediate skepticism.',
        },
      },
      {
        title: { zh: '旅游与医疗分项反常压低', en: 'Tourism & Healthcare Sharply Muted' },
        body: {
          zh: '暑期旺季旅游分项仅计涨 3.7%（上年同期高达 16.7%），私营医疗涨幅被压至 2%，令综合指数陡然回落。',
          en: 'Peak summer tourism was logged at 3.7% (versus 16.7% a year earlier) and healthcare at 2%, pulling down the headline index.',
        },
      },
      {
        title: { zh: '撤换物价主任并派公证封存', en: 'CPI Director Displaced Under Notary Seal' },
        body: {
          zh: '国家统计局（INDEC）物价指数负责人格拉谢拉·贝瓦夸遭撤换，当局派公证员介入核验并重设采样口径。',
          en: 'INDEC CPI director Graciela Bevacqua was removed and a public notary was dispatched to certify revised price-index records.',
        },
      },
      {
        title: { zh: '牵动通胀挂钩国债（CER）', en: 'High Stakes for CER Inflation-Linked Bonds' },
        body: {
          zh: '数以百亿美元计的重组主权债与 CER 通胀系数直接挂钩，官报 CPI 走低立即可替财政部省下巨额付息。',
          en: 'Billions in restructured sovereign debt are indexed to the CER coefficient, making lower official CPI prints immediately costly to bondholders.',
        },
      },
      {
        title: { zh: '限价表象与通胀压力裂口扩大', en: 'Widening Gap Between Controls & Real Prices' },
        body: {
          zh: '超市限价协议压不住补贴扩张与货币超发，官方口径与民间实际通胀预期从此分道扬镳。',
          en: 'Posted supermarket price agreements cannot contain expanding subsidies and monetary emission, fracturing public inflation expectations.',
        },
      },
    ],
    periodQuote: {
      original: '“Los economistas dudan de las cifras del Gobierno.”',
      translation: {
        zh: '“经济学家对政府公布的物价数字深表怀疑。”',
        en: '“Economists doubt the Government’s official figures.”',
      },
    },
  },

  ar_s3_s4: {
    id: 'ar_s3_s4',
    country: 'argentina',
    fromStage: 3,
    toStage: 4,
    heroImagePath: './assets/interludes/ar_s3_s4_hero.webp',
    flatImagePath: './assets/interludes/ar_s3_s4_flat.webp',
    paperName: {
      zh: '《EKON 邮报》El Correo de EKON',
      en: 'El Correo de EKON (Buenos Aires)',
    },
    issueDate: {
      zh: '2023 年 12 月 13 日 · 星期三',
      en: 'Wednesday, December 13, 2023',
    },
    issueMeta: 'Edición EKON · Nº 3 · Buenos Aires',
    headline: {
      zh: '休克紧缩启幕官汇贬至八百',
      en: 'Shock Adjustment Begins: Official Dollar at 800 Pesos',
    },
    originalHeadline: 'ARRANCA EL AJUSTE: DOLAR OFICIAL A $ 800',
    kicker: {
      zh: '经济部长卡普托宣布十项紧急紧缩措施，以零赤字硬预算直面负净外储与高息票据重负',
      en: 'Economy Minister Luis Caputo unveils a ten-point emergency adjustment centered on a zero-deficit fiscal anchor',
    },
    nextStageLabel: {
      zh: '进入第四阶段 · 零赤字去通胀冲刺（2023.12–2026）',
      en: 'Stage 4 · Zero-Deficit Disinflation Sprint (2023–2026)',
    },
    summaryHeading: {
      zh: '卡普托十项紧急紧缩要点',
      en: 'Caputo’s Emergency Package — Five Core Pillars',
    },
    summaryPoints: [
      {
        title: { zh: '官汇一次性跳贬至 800 比索', en: 'Official Dollar Jumps to 800 ARS (+118%)' },
        body: {
          zh: '官方美元汇率由约 366 比索一步跳贬至 800 比索，大幅收窄与黑市“蓝美元”的巨额汇差，重启出口结汇。',
          en: 'The official exchange rate leaps to 800 pesos per dollar, compressing the parallel blue-dollar spread and reviving export settlement.',
        },
      },
      {
        title: { zh: '冻结新建公共工程与裁量拨款', en: 'Freeze on Public Works & Provincial Transfers' },
        body: {
          zh: '全面叫停尚未开工的联邦公共工程招标，并将中央对各省的裁量性财政转移支付削减至法定最低限度。',
          en: 'New federal public works tenders are suspended and discretionary fiscal transfers to provinces are slashed to the legal minimum.',
        },
      },
      {
        title: { zh: '削减能源与交通财政补贴', en: 'Energy & Transport Subsidy Rollback' },
        body: {
          zh: '逐步取消长期扭曲预算的电力、燃气与公共交通补贴，使公共事业收费回归成本并止住国库失血。',
          en: 'Heavy fiscal subsidies for electricity, gas, and transit are cut back so tariffs move toward cost recovery and staunch treasury outflows.',
        },
      },
      {
        title: { zh: '缩编部委直指零财政赤字', en: 'Ministry Cuts Targeting Zero Fiscal Deficit' },
        body: {
          zh: '内阁部委从 18 个压减至 9 个、不再续签未满一年政府雇佣合同，以铁腕预算平衡彻底斩断财政赤字货币化。',
          en: 'Cabinet ministries are halved from 18 to 9 and short-tenure state contracts are not renewed to lock in zero fiscal deficit.',
        },
      },
      {
        title: { zh: '翻倍兜底救助并直面票据与汇控', en: 'Doubled Social Aid Amid El Cepo & LELIQ Overhang' },
        body: {
          zh: '儿童津贴（AUH）与食品卡翻倍并获 IMF 表态支持，但负净外储、外汇管制与央行付息负债清理仍待闯关。',
          en: 'AUH and food-card aid double alongside IMF backing, yet negative net reserves, FX controls, and BCRA LELIQ liabilities remain acute hurdles.',
        },
      },
    ],
    periodQuote: {
      original: '“Por unos meses vamos a estar peor que antes.”',
      translation: {
        zh: '“在接下来的几个月里，我们的处境会比之前更艰难。”',
        en: '“For a few months, we are going to be worse off than before.”',
      },
    },
  },

  de_s1_s2: {
    id: 'de_s1_s2',
    country: 'germany',
    fromStage: 1,
    toStage: 2,
    heroImagePath: './assets/interludes/de_s1_s2_hero.webp',
    flatImagePath: './assets/interludes/de_s1_s2_flat.webp',
    paperName: {
      zh: '《EKON 报》EKON-Zeitung',
      en: 'EKON-Zeitung (Frankfurt)',
    },
    issueDate: {
      zh: '1936 年 11 月 27 日 · 星期五',
      en: 'Friday, November 27, 1936',
    },
    issueMeta: 'EKON-Ausgabe · Nr. 1 · Frankfurt am Main',
    headline: {
      zh: '帝国颁布全面价格冻结令',
      en: 'Nationwide Price Freeze Decree Takes Effect',
    },
    originalHeadline: 'VERBOT VON PREISERHOEHUNGEN IN KRAFT',
    kicker: {
      zh: '《禁止涨价法令》刊载帝国公报并追溯十月基准价，表外信贷扩张与行政冻价张力浮现',
      en: 'The Preisstoppverordnung freezes prices retroactively to October 18, 1936 as off-budget credit fuels hidden inflation',
    },
    nextStageLabel: {
      zh: '进入第二阶段 · 价格冻结与战后币改（1934–1948）',
      en: 'Stage 2 · Price Freeze & 1948 Reform (1934–1948)',
    },
    summaryHeading: {
      zh: '《禁止涨价法令》核心条款摘要',
      en: 'Price-Freeze Decree — Five Core Provisions',
    },
    summaryPoints: [
      {
        title: { zh: '追溯冻结十月十八日价签', en: 'Retroactive Freeze at Oct 18, 1936 Levels' },
        body: {
          zh: '一切商品、服务与房租价格一律回溯并冻结于 1936 年 10 月 18 日水准，严禁任何环节擅自提价。',
          en: 'All prices for goods, services, and rents are frozen retroactively at their October 18, 1936 benchmark across every trade tier.',
        },
      },
      {
        title: { zh: '物价专员署严刑查处违令', en: 'Strict Enforcement by Price Commissioner' },
        body: {
          zh: '价格形成专员署获授广泛裁决权，对变相涨价、减量或囤货居奇者处以重罚乃至勒令停业。',
          en: 'The Reich Price Commissioner is empowered to impose steep fines and closures on merchants raising prices or cutting quality.',
        },
      },
      {
        title: { zh: '梅福券表外信贷推高流动性', en: 'Off-Budget Mefo-Bill Credit Keeps Expanding' },
        body: {
          zh: '高达 120 亿帝国马克的表外“梅福券”票据持续经帝国银行贴现融通军工订单，令流通购买力不断积聚。',
          en: 'Up to 12 billion Reichsmarks in off-budget Mefo bills continue discounting through the Reichsbank, swelling hidden monetary liquidity.',
        },
      },
      {
        title: { zh: '公开通胀转为排队与配给', en: 'Repressed Inflation Turns Into Shortages' },
        body: {
          zh: '物价表象虽被行政铁令钉死，过剩购买力转而表现为原料配额收紧、货架空置与排队配给。',
          en: 'While posted price labels stay pinned down, excess demand surfaces as raw-material quotas, queues, and creeping rationing.',
        },
      },
      {
        title: { zh: '冻价本身无法创造真实供给', en: 'Frozen Price Tags Cannot Create Real Supply' },
        body: {
          zh: '商界评论警示：抑制型通胀只是把 1923 年式纸币贬值推迟并掩藏在配给体系之下，终须以真实供给与币改清算。',
          en: 'Economic observers warn that repressed inflation merely postpones the monetary reckoning behind ration cards rather than producing real goods.',
        },
      },
    ],
    periodQuote: {
      original:
        '„Preiserhöhungen für Güter und Leistungen jeder Art über den Stand vom 18. Oktober 1936 hinaus sind untersagt.“',
      translation: {
        zh: '“严禁对一切商品与劳务在 1936 年 10 月 18 日水平之上进行任何涨价。”',
        en: '“Price increases for goods and services of any kind above the level of October 18, 1936 are prohibited.”',
      },
    },
  },

  de_s2_s3: {
    id: 'de_s2_s3',
    country: 'germany',
    fromStage: 2,
    toStage: 3,
    heroImagePath: './assets/interludes/de_s2_s3_hero.webp',
    flatImagePath: './assets/interludes/de_s2_s3_flat.webp',
    paperName: {
      zh: '《EKON 报》EKON-Zeitung',
      en: 'EKON-Zeitung (Frankfurt)',
    },
    issueDate: {
      zh: '1957 年 7 月 27 日 · 星期六',
      en: 'Saturday, July 27, 1957',
    },
    issueMeta: 'EKON-Ausgabe · Nr. 2 · Frankfurt am Main',
    headline: {
      zh: '德意志联邦银行正式立法成立',
      en: 'Deutsche Bundesbank Act Promulgated',
    },
    originalHeadline: 'GESETZ UEBER DIE DEUTSCHE BUNDESBANK VERKUENDET',
    kicker: {
      zh: '《德意志联邦银行法》公布并将于八月一日生效，央行独立地位与“保卫币值”使命载入法典',
      en: 'The July 26 Bundesbank Act takes effect August 1, anchoring central-bank independence and price stability in law',
    },
    nextStageLabel: {
      zh: '进入第三阶段 · 联邦银行独立时代（1957–1992）',
      en: 'Stage 3 · Bundesbank Independence (1957–1992)',
    },
    summaryHeading: {
      zh: '《德意志联邦银行法》要点摘要',
      en: 'Bundesbank Act — Five Institutional Pillars',
    },
    summaryPoints: [
      {
        title: { zh: '合并组建统一中央银行', en: 'Unified Deutsche Bundesbank in Frankfurt' },
        body: {
          zh: '德意志州银行与各州中央银行正式合并为设于法兰克福的德意志联邦银行，统领西德货币与信贷政策。',
          en: 'The Bank deutscher Länder and state central banks merge into a single Frankfurt-based Deutsche Bundesbank.',
        },
      },
      {
        title: { zh: '第三条确立“保卫币值”核心使命', en: '§3 Statutory Mandate: Safeguarding the Currency' },
        body: {
          zh: '法案第三条明定联邦银行以调节货币流通与信贷供给、“保卫币值”（die Währung zu sichern）为首要法定职责。',
          en: 'Section 3 charges the Bundesbank above all with regulating money and credit with the aim of safeguarding the currency.',
        },
      },
      {
        title: { zh: '第十二条保障独立于联邦内阁', en: '§12 Full Independence From Federal Cabinet' },
        body: {
          zh: '联邦银行行使法定职权时不受联邦政府指令约束，仅在不妨碍币值稳定前提下支持一般经济政策。',
          en: 'In exercising its powers, the Bundesbank is legally independent of instructions from the Federal Government.',
        },
      },
      {
        title: { zh: '严设政府透支与财政融资上限', en: 'Strict Statutory Limits on Public-Sector Credit' },
        body: {
          zh: '对联邦与各州政府的短期现金垫款设定刚性法定额度，以制度铁闸彻底堵死财政赤字直接印钞之路。',
          en: 'Rigid statutory ceilings cap short-term central-bank advances to federal and state treasuries, barring deficit printing.',
        },
      },
      {
        title: { zh: '筑起抵御输入通胀的信用防线', en: 'Institutional Bulwark Built on 1923 & 1948 Lessons' },
        body: {
          zh: '汲取 1923 年恶性通胀与 1948 年币改教训，独立央行将在布雷顿森林固定汇率与两轮石油危机中经受大考。',
          en: 'Born from the trauma of 1923 and 1948, an independent central bank now faces fixed-rate dollar inflows and future oil shocks.',
        },
      },
    ],
    periodQuote: {
      original:
        '„Die Deutsche Bundesbank ist bei der Ausübung ihrer Befugnisse von Weisungen der Bundesregierung unabhängig.“ (§ 12)',
      translation: {
        zh: '“德意志联邦银行在行使其职权时，独立于联邦政府的指令。”（第十二条）',
        en: '“In exercising the powers conferred on it by this Act, the Deutsche Bundesbank shall be independent of instructions from the Federal Government.” (§ 12)',
      },
    },
  },

  de_s3_s4: {
    id: 'de_s3_s4',
    country: 'germany',
    fromStage: 3,
    toStage: 4,
    heroImagePath: './assets/interludes/de_s3_s4_hero.webp',
    flatImagePath: './assets/interludes/de_s3_s4_flat.webp',
    paperName: {
      zh: '《EKON 报》EKON-Zeitung',
      en: 'EKON-Zeitung (Frankfurt)',
    },
    issueDate: {
      zh: '1999 年 1 月 2 日 · 星期六',
      en: 'Saturday, January 2, 1999',
    },
    issueMeta: 'EKON-Ausgabe · Nr. 3 · Frankfurt am Main',
    headline: {
      zh: '告别马克欧元锁汇正式启航',
      en: 'The Euro Launches: 1 EUR = 1.95583 DM',
    },
    originalHeadline: 'DER EURO STARTET: 1 EURO = 1,95583 DM',
    kicker: {
      zh: '十一个创始成员国汇率不可逆锁定，法兰克福欧洲央行正式从联邦银行手中接掌单一货币政策',
      en: 'Eleven founding member states lock exchange rates irrevocably as the ECB takes over single monetary policy in Frankfurt',
    },
    nextStageLabel: {
      zh: '进入第四阶段 · 欧元区单一货币时代（1999–2026）',
      en: 'Stage 4 · Eurozone Single Currency (1999–2026)',
    },
    summaryHeading: {
      zh: '欧元区货币联盟启动要点',
      en: 'Euro Launch — Five Structural Shifts',
    },
    summaryPoints: [
      {
        title: { zh: '汇率不可逆锁定 1.95583 马克', en: 'Irrevocable Rate Fixed at 1 EUR = 1.95583 DM' },
        body: {
          zh: '1998 年 12 月 31 日十一个创始国正式永久锁定换算率，1 欧元折合 1.95583 德国马克，彻底消除成员国间汇率波动。',
          en: 'On December 31, 1998, eleven founding nations irrevocably locked conversion rates at 1 euro to 1.95583 Deutsche Marks.',
        },
      },
      {
        title: { zh: '欧洲央行接掌单一货币政策', en: 'ECB Assumes Unified Monetary Authority' },
        body: {
          zh: '设于法兰克福欧元塔的欧洲中央银行（ECB）自新年起接管整个欧元区基准利率与流动性操作，承接联邦银行稳定传统。',
          en: 'The Frankfurt-based European Central Bank takes command of single-currency interest rates and liquidity across all eleven economies.',
        },
      },
      {
        title: { zh: '先启账面欧元、2002 年换发现钞', en: 'Book-Money Start Ahead of 2002 Banknotes' },
        body: {
          zh: '1999 年 1 月 1 日起金融市场、债券与银行转账率先切换欧元计价，德国马克现钞与硬币将过渡流通至 2002 年初。',
          en: 'Financial markets, bonds, and bank transfers switch to the euro immediately, with physical banknotes and coins following in January 2002.',
        },
      },
      {
        title: { zh: '《稳定与增长公约》财政纪律约束', en: 'Stability & Growth Pact (3% / 60% Rules)' },
        body: {
          zh: '成员国受财政赤字不超 GDP 3%、公共债务不超 60% 的共同纪律约束，以防个别国家财政失控拖累共同货币信用。',
          en: 'Member states commit to the 3% fiscal deficit and 60% debt benchmarks designed to shield the shared currency from fiscal spillovers.',
        },
      },
      {
        title: { zh: '让渡本国独立利率与汇率工具', en: 'Loss of Independent National Rate & FX Tools' },
        body: {
          zh: '告别运行五十年的德国马克后，德国不再拥有独立利率与本币贬值开关，须在南北周期错配与跨国危机中寻求平衡。',
          en: 'Retiring the 50-year-old Deutsche Mark means surrendering national interest-rate and exchange-rate valves amid diverging regional cycles.',
        },
      },
    ],
    periodQuote: {
      original:
        '„Mit dem Beginn des neuen Jahres übernimmt die Europäische Zentralbank die geldpolitische Verantwortung für elf Staaten.“',
      translation: {
        zh: '“随着新年伊始，欧洲中央银行正式接过十一个成员国的货币政策重任。”',
        en: '“With the start of the new year, the European Central Bank assumes monetary-policy responsibility for eleven states.”',
      },
    },
  },

  zw_s1_s2: {
    id: 'zw_s1_s2',
    country: 'zimbabwe',
    fromStage: 1,
    toStage: 2,
    heroImagePath: './assets/interludes/zw_s1_s2_hero.webp',
    flatImagePath: './assets/interludes/zw_s1_s2_flat.webp',
    paperName: {
      zh: '《EKON 信使报》The EKON Courier',
      en: 'The EKON Courier (Harare)',
    },
    issueDate: {
      zh: '2009 年 1 月 30 日 · 星期五',
      en: 'Friday, January 30, 2009',
    },
    issueMeta: 'EKON Edition · No. 1 · Harare',
    headline: {
      zh: '津巴布韦正式合法化多币流通',
      en: 'Foreign Currency Legalised in Budget',
    },
    originalHeadline: 'FOREIGN CURRENCY LEGALISED IN BUDGET',
    kicker: {
      zh: '2009 年国家预算案放行美元与南非兰特全境交易，历经 2.31 亿%恶性通胀的百万亿本币实质退场',
      en: 'The 2009 National Budget legalises domestic trade in US dollars and South African Rand after record hyperinflation',
    },
    nextStageLabel: {
      zh: '进入第二阶段 · 多币流通与现钞约束（2009–2018）',
      en: 'Stage 2 · Multicurrency & Cash Crunch (2009–2018)',
    },
    summaryHeading: {
      zh: '2009 年预算与多币制要点',
      en: '2009 Multicurrency Budget — Five Key Shifts',
    },
    summaryPoints: [
      {
        title: { zh: '合法化美元与兰特等外币交易', en: 'USD, Rand, Pula & GBP Legalised Nationwide' },
        body: {
          zh: '代财政部长奇纳马萨在预算演讲中正式允许民众与商户全境使用美元、南非兰特、博茨瓦纳普拉及英镑结算。',
          en: 'Acting Finance Minister Patrick Chinamasa formally permits all citizens and businesses to transact in USD, Rand, Pula, and Sterling.',
        },
      },
      {
        title: { zh: '百万亿津元实质退出历史舞台', en: 'De Facto End of the 100-Trillion Zimdollar' },
        body: {
          zh: '继 2008 年官方通胀飙破 2.31 亿%与发行百万亿面额钞票后，津巴布韦元彻底丧失交易与储值功能。',
          en: 'Following 2008’s 231-million-percent official CPI peak and 100-trillion-dollar notes, the local currency ceases practical circulation.',
        },
      },
      {
        title: { zh: '税费与公职薪资转向外币计收', en: 'Taxes & Civil-Service Pay Shift to FX' },
        body: {
          zh: '政府税收、海关关税及公务员津贴同步转以外币结算，商铺陆续重贴美元标价并恢复补货上架。',
          en: 'Tax collection, customs duties, and civil-service allowances transition into foreign currency as retail shelves begin restocking.',
        },
      },
      {
        title: { zh: '立竿见影斩断恶性通胀预期', en: 'Instant Break in Hyperinflation Expectations' },
        body: {
          zh: '借用外部硬通货信誉替代失信本币，持续近十年的物价脱缰螺旋与每日换签乱象得以迅速止息。',
          en: 'Importing hard-currency credibility halts the decade-long hyperinflationary spiral and daily repricing almost overnight.',
        },
      },
      {
        title: { zh: '央行丧失发钞与最后贷款人能力', en: 'RBZ Loses Money Printing & LOLR Capacity' },
        body: {
          zh: '储备银行无法自行印制美元现钞，商业银行一旦遭遇资本外流或存款挤兑，将直面无从贴现补血的刚性约束。',
          en: 'Because the Reserve Bank cannot print US dollars, commercial banks face a rigid physical-cash ceiling without a domestic lender of last resort.',
        },
      },
    ],
    periodQuote: {
      original:
        '“All Zimbabweans are now permitted to conduct business in foreign currencies alongside the local dollar.”',
      translation: {
        zh: '“即日起，全体津巴布韦国民获准在与本币并行之下以外国货币开展一切商业交易。”',
        en: '“All Zimbabweans are now permitted to conduct business in foreign currencies alongside the local dollar.”',
      },
    },
  },

  zw_s2_s3: {
    id: 'zw_s2_s3',
    country: 'zimbabwe',
    fromStage: 2,
    toStage: 3,
    heroImagePath: './assets/interludes/zw_s2_s3_hero.webp',
    flatImagePath: './assets/interludes/zw_s2_s3_flat.webp',
    paperName: {
      zh: '《EKON 信使报》The EKON Courier',
      en: 'The EKON Courier (Harare)',
    },
    issueDate: {
      zh: '2019 年 6 月 25 日 · 星期二',
      en: 'Tuesday, June 25, 2019',
    },
    issueMeta: 'EKON Edition · No. 2 · Harare',
    headline: {
      zh: '十年多币制终结本币唯一法偿',
      en: 'Multi-Currency System Ends: Zimdollar Returns',
    },
    originalHeadline: 'MULTI-CURRENCY SYSTEM ENDS: ZIMDOLLAR RETURNS',
    kicker: {
      zh: '第 142 号法定文书一夜刊宪生效，境内交易禁用美元与兰特，新津元（ZWL）恢复唯一法定货币地位',
      en: 'Statutory Instrument 142/2019 ends the decade-long multicurrency regime overnight, reinstating the Zimbabwe dollar as sole legal tender',
    },
    nextStageLabel: {
      zh: '进入第三阶段 · 去美元化与币值重锚（2019–2026）',
      en: 'Stage 3 · Dedollarization & Re-Anchoring (2019–2026)',
    },
    summaryHeading: {
      zh: '第 142 号法定文书核心条款',
      en: 'Statutory Instrument 142 — Five Core Rules',
    },
    summaryPoints: [
      {
        title: { zh: 'SI 142 即刻禁用外币境内支付', en: 'SI 142/2019 Bars Foreign Cash Domestically' },
        body: {
          zh: '第 142 号法定文书即日起禁止美元、南非兰特、英镑及普拉作为境内商品与劳务的合法支付手段。',
          en: 'Effective immediately, Statutory Instrument 142 outlaws USD, South African Rand, Sterling, and Pula for domestic transactions.',
        },
      },
      {
        title: { zh: '电子 RTGS 与债券票据合并为 ZWL', en: 'RTGS & Bond Notes Unified Into Sole ZWL' },
        body: {
          zh: '商业银行 RTGS 电子余额与 2016 年发行的债券票据统合定名为津巴布韦元（ZWL），成为唯一法定货币。',
          en: 'Electronic RTGS balances and 2016 Bond Notes are consolidated into the restored Zimbabwe Dollar (ZWL) as sole legal tender.',
        },
      },
      {
        title: { zh: '终结美元现钞荒并重夺货币主权', en: 'Bid to Restore Monetary Policy Sovereignty' },
        body: {
          zh: '财政部长穆图利·恩库贝与储备银行意在摆脱长达十年的美元现金短缺困局，重拾本国利率与流动性调节权。',
          en: 'Finance Minister Mthuli Ncube and the RBZ aim to break a decade of dollar cash shortages and reclaim domestic monetary policy.',
        },
      },
      {
        title: { zh: '保留 Nostro 外汇账户与关税例外', en: 'Nostro FX Accounts & Customs Carve-Outs' },
        body: {
          zh: '银行现有外币 Nostro 账户余额及奢侈品进口关税、国际机票等特定跨境结算仍按例外条款维持外币运作。',
          en: 'Existing Nostro foreign-currency accounts along with select customs duties and international airfares remain exempted.',
        },
      },
      {
        title: { zh: '财政纪律与并行汇率直面大考', en: 'Market Test of Fiscal Restraint & FX Spread' },
        body: {
          zh: '商界与银行间外汇席位普遍警示：恢复发钞权后，能否守住财政约束与外汇供给，将直接决定 ZWL 币值命运。',
          en: 'Interbank desks and economists warn that once domestic printing returns, fiscal discipline and FX supply will decide ZWL stability.',
        },
      },
    ],
    periodQuote: {
      original:
        '“With immediate effect, the Zimbabwe dollar shall be the sole legal tender for domestic transactions.”',
      translation: {
        zh: '“即日起，津巴布韦元将成为本国境内一切交易的唯一法定货币。”',
        en: '“With immediate effect, the Zimbabwe dollar shall be the sole legal tender for domestic transactions.”',
      },
    },
  },
};

const COUNTRY_PREFIX: Record<CountryId, 'ar' | 'de' | 'zw'> = {
  argentina: 'ar',
  germany: 'de',
  zimbabwe: 'zw',
};

export function getInterludeNewspaper(
  country: CountryId,
  fromStage: StageNumber,
  toStage: StageNumber,
): InterludeNewspaperMeta | null {
  const key = `${COUNTRY_PREFIX[country]}_s${fromStage}_s${toStage}` as InterludeNewspaperKey;
  return INTERLUDE_NEWSPAPERS[key] ?? null;
}
