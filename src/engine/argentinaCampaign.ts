import type {
  CatalogCardId,
  GameMode,
  StageConfig,
  StageNumber,
  SubturnBriefing,
  SubturnNumber,
} from './types';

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
      zh: '央行国有化、奥币计划与 1989 通胀峰值',
    },
    initialStats: { CT: 52, FS: 50, RO: 48 },
    initialTrinity: {
      fixedFX: false,
      freeCapital: true,
      independentMP: false,
    },
    boss: {
      id: 'boss_hyperinflation_spiral',
      name: {
        en: 'Inflation Surge',
        zh: '通胀风暴',
      },
      subtitle: {
        en: 'Fiscal Monetization & Expectations Crisis',
        zh: '财政货币化与预期失控',
      },
      targetStat: 'CT',
      baseFactor: 0.46,
      power: 37,
      targetP: 16,
      maxControlP: 26,
    },
    // Mapped from Stage 1 Historical Route CT trajectory: 52 -> 15 -> 1 -> 3
    historicalInflationRef: [11.7, 148.5, 375.3, 328.8],
    subturns: [
      {
        subturn: 1,
        yearLabel: '1946–1974',
        headline: {
          en: 'BCRA Nationalization & Deficit Printing',
          zh: '央行国有化与赤字印钞',
        },
        bossPowerIncrease: 0,
        spawnEnemyId: 'em_fiscal_deficit',
        historicalHand: [
          'ar1_bcra_nationalize',
          'gl_deficit_print',
          'ar1_price_commission',
          'gl_price_control',
          'intl_germany_rentenmark',
        ],
        milestoneCardIds: ['ar1_bcra_nationalize'],
        tutorialHint: {
          title: {
            en: 'Briefing 1 · LIFE = COST & Shield Defense',
            zh: '实景引导 1 · 生命即费用与护盾',
          },
          body: {
            en: 'Every policy card drains one of your three statues: Currency Trust (CT), Financial Stability (FS), or Real Output (RO). Watch the opponent’s preview: Fiscal Deficit and Crisis Core target CT. Deploy Price Board or anchor credibility with Rentenmark instead of blindly monetizing.',
            zh: '每张政策牌都会直接消耗左侧三尊雕像：通胀控制（CT）、金融稳定（FS）或实体产出（RO）。观察对手预告：财政赤字与危机主体正攻向通胀控制（CT）。可部署「物价专委」护盾或打出「地租马克」锚定信用。',
          },
          focusConcept: {
            en: 'Money Supply (MS) & Opportunity Cost',
            zh: '货币供给（MS）与机会成本',
          },
          suggestedCardIds: ['intl_germany_rentenmark', 'ar1_price_commission'],
        },
      },
      {
        subturn: 2,
        yearLabel: '1975–1988',
        headline: {
          en: 'El Rodrigazo & Plan Austral',
          zh: '休克调价与奥币计划',
        },
        bossPowerIncrease: 14,
        spawnEnemyId: 'em_wage_price_spiral',
        historicalHand: [
          'ar1_austral_plan',
          'ar1_rodrigazo_adjust',
          'gl_price_control',
          'gl_tax_bureau',
          'intl_brazil_urv',
        ],
        milestoneCardIds: ['ar1_austral_plan'],
        tutorialHint: {
          title: {
            en: 'Briefing 2 · Taunt & The Impossible Trinity',
            zh: '实景引导 2 · 嘲讽壁垒与三元悖论',
          },
          body: {
            en: 'Price Spiral carries TAUNT (blocks non-piercing hits on the Crisis Core). Never light up all 3 Impossible Trinity nodes (Fixed FX + Free Capital + Independent MP) simultaneously, or escalating Financial Stability (FS) drain and Curses will wreck your desk.',
            zh: '「通胀螺旋」带有嘲讽壁垒，会阻挡非穿透攻击直击危机主体。切勿同时点亮不可能三角三项（固定汇率 + 资本自由 + 独立货币），否则回合末将遭受金融稳定（FS）抽血与诅咒反噬。',
          },
          focusConcept: {
            en: 'Impossible Trinity & Expected Inflation (πᵉ)',
            zh: '不可能三角与通胀预期',
          },
          suggestedCardIds: ['gl_tax_bureau', 'intl_brazil_urv', 'ar1_rodrigazo_adjust'],
        },
      },
      {
        subturn: 3,
        yearLabel: '1989–1990',
        headline: {
          en: '1989 Inflation Peak & Plan Bonex',
          zh: '1989 通胀峰值与定存换债',
        },
        bossPowerIncrease: 14,
        spawnEnemyId: 'em_parallel_dollar',
        historicalHand: [
          'curse_black_fx',
          'gl_deficit_print',
          'gl_price_control',
          'ar1_plan_bonex',
          'ar1_indep_charter_draft',
        ],
        milestoneCardIds: ['ar1_plan_bonex'],
        tutorialHint: {
          title: {
            en: 'Briefing 3 · Collapse Threshold & Containment',
            zh: '实景引导 3 · 崩溃红线与收官',
          },
          body: {
            en: 'Surviving pillar stats alone is NOT enough! If Crisis Pressure finishes above the Collapse Red Line (26), the crisis overwhelms you. Finish low-HP enemies (-10 Crisis Pressure bonus per kill) and combine CB Charter + Plan Bonex to push Crisis Pressure at or below 16.',
            zh: '仅靠三尊雕像未归零无法过关！若第 3 回合末危机压力（P）高于崩溃红线（26），将直接败局。优先补刀残血敌军（击杀额外降低危机压力 -10），配合「央行章程法」与「定存换债」将压力压至 16 以下即可过关。',
          },
          focusConcept: {
            en: 'Central Bank Independence & Liquidity Drain',
            zh: '央行章程与流动性抽水',
          },
          suggestedCardIds: ['ar1_indep_charter_draft', 'ar1_plan_bonex'],
        },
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
      zh: '兑换法锚定、挤兑潮与外债违约',
    },
    initialStats: { CT: 46, FS: 48, RO: 48 },
    initialTrinity: {
      fixedFX: false,
      freeCapital: true,
      independentMP: false,
    },
    boss: {
      id: 'boss_bank_run_tsunami',
      name: {
        en: 'Bank Run & Default',
        zh: '挤兑与违约潮',
      },
      subtitle: {
        en: 'Deposit Run & Peg Collapse',
        zh: '部分准备金挤兑与汇率崩盘',
      },
      targetStat: 'FS',
      baseFactor: 0.48,
      power: 40,
      targetP: 16,
      maxControlP: 27,
    },
    // Mapped from Stage 2 Route A CT trajectory: 46 -> 63 -> 48 -> 8
    historicalInflationRef: [18.0, 4.9, 15.6, 236.2],
    subturns: [
      {
        subturn: 1,
        yearLabel: '1991–2000',
        headline: {
          en: 'Convertibility Law & Reserve Pool',
          zh: '货币局法案与外储防线',
        },
        bossPowerIncrease: 0,
        spawnEnemyId: 'em_sovereign_debt',
        historicalHand: [
          'gl_deficit_print',
          'gl_ela_window',
          'ar2_currency_board',
          'gl_reserve_pool',
          'ar2_imf_blindaje',
        ],
        milestoneCardIds: ['ar2_currency_board'],
        tutorialHint: {
          title: {
            en: 'Stage 2 · Currency Board Lock & Shields',
            zh: '第二阶段 1 · 货币局体制锁与护盾',
          },
          body: {
            en: 'Currency Board crushes inflation but LOCKS Deficit Print and Discount Window! Build Reserve Pool first and stack IMF Blindaje over-shield so your Financial Stability (FS) can withstand the upcoming 2001 Bank Run.',
            zh: '「货币局法案」能瞬间拉升通胀控制（CT）并压低物价，但会依法锁死「赤字印钞」与「贴现窗口」！先部署「准备金池」并叠加「金融装甲」超额护盾，迎战下一回合的银行挤兑潮。',
          },
          focusConcept: {
            en: 'Fractional Reserve T-Account & Currency Board',
            zh: '银行 T 型账户与货币局锁',
          },
          suggestedCardIds: ['ar2_currency_board', 'gl_reserve_pool', 'ar2_imf_blindaje'],
        },
      },
      {
        subturn: 2,
        yearLabel: '2001 (Q1–Q3)',
        headline: {
          en: 'Bank Run & Exchange-Rate Fork',
          zh: '存款挤兑与汇率分叉',
        },
        bossPowerIncrease: 16,
        spawnEnemyId: 'em_bank_run_mob',
        historicalHand: [
          'ar2_patacones',
          'gl_fx_intervene',
          'gl_debt_restructure',
          'intl_chile_float',
          'intl_sweden_securum',
        ],
        milestoneCardIds: ['ar2_patacones'],
        tutorialHint: {
          title: {
            en: 'Stage 2 · 2001 Exchange-Rate Fork',
            zh: '第二阶段 2 · 2001 政策分叉',
          },
          body: {
            en: 'Playing Patacones breaches the Impossible Trinity and locks you onto Argentina’s Corralito trajectory. Switching to Chile Float + Securum Bank exits the peg cleanly and opens Route B!',
            zh: '打出「地方代用券」将击穿不可能三角，滑向 2001 年冻结违约路线；改打「智利浮动制」+「瑞典坏账银行」则退钩并切入平行路线 B。',
          },
          focusConcept: {
            en: 'Floating Exit vs. Impossible Trinity',
            zh: '浮动退钩与不可能三角',
          },
          suggestedCardIds: ['intl_chile_float', 'intl_sweden_securum', 'gl_debt_restructure'],
        },
      },
      {
        subturn: 3,
        yearLabel: 'Dec 2001 – Jan 2002',
        headline: {
          en: 'Corralito Freeze & Sovereign Default',
          zh: '存款冻结与主权违约',
        },
        bossPowerIncrease: 12,
        spawnEnemyId: 'em_speculative_attack',
        // Route A (intl_chile_float NOT active)
        historicalHand: [
          'curse_patacon',
          'ar2_sovereign_default',
          'ar2_pesification_shock',
          'ar2_corralito',
          'gl_reserve_pool',
        ],
        // Route B (intl_chile_float IS active cleanly without Trinity breach)
        historicalHandRouteB: [
          'gl_deficit_print',
          'gl_fx_intervene',
          'intl_swiss_ela',
          'gl_rate_hike',
          'gl_capital_control',
        ],
        milestoneCardIds: ['ar2_corralito'],
        tutorialHint: {
          title: {
            en: 'Stage 2 · Crisis Containment',
            zh: '第二阶段 3 · 危机收官压制',
          },
          body: {
            en: 'Crisis Pressure must finish at or below the Collapse Red Line (27) to survive, and at or below 16 for full containment. Focus down wounded enemies for -10 Crisis Pressure kill bonuses and protect Financial Stability (FS)!',
            zh: '回合末危机压力（P）高于崩溃红线（27）将直接判负，压至 16 以下则为完全平息。精准击杀残血敌军赚取危机压力 -10 奖励，守住金融稳定（FS）防线！',
          },
          focusConcept: {
            en: 'Lender of Last Resort vs. Deposit Freeze',
            zh: '最后贷款人与存款冻结',
          },
          suggestedCardIds: ['gl_fx_intervene', 'intl_swiss_ela', 'gl_rate_hike'],
        },
      },
    ],
    freeDeckBase: [
      ...GLOBAL_DECK_CARDS,
      ...STAGE2_ARGENTINA_CARDS,
      ...INTL_COMPARATOR_CARDS,
    ],
  },
};

export function getStageConfig(stage: StageNumber): StageConfig {
  return ARGENTINA_STAGES[stage];
}

// ===========================================================================
// V3.4 THUNDER BRIEFINGS (History-Focused, <= 7 Char Zero-Adjective Headlines,
// Dynamic 7 Chars/Sec Duration Clamped to [6, 15]s)
// ===========================================================================
function buildBriefing(input: {
  key: string;
  stage: StageNumber;
  subturn: SubturnNumber;
  mode?: 'tutorial' | 'random' | 'historical';
  headlineZh: string;
  headlineEn: string;
  bodyZh: string;
  bodyEn: string;
  enemyActionExplainZh: string;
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
    enemyActionExplainZh: input.enemyActionExplainZh,
    historyExplainZh: input.bodyZh,
    detailEn: input.bodyEn,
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
      '1946 年，阿根廷政府颁布法令将中央银行与全国商业银行存款收归国有，终结了 1935 年设立的独立治理架构。此后财政开支一旦超出税收，便直接向央行透支发钞，货币供给持续扩张，通胀循环就此开启。',
    bodyEn:
      'In 1946 Argentina nationalized the central bank (BCRA) and all private bank deposits, dismantling its 1935 autonomous charter. Whenever budgets outran tax revenue, the treasury financed deficits directly through base money creation, setting decades of inflation in motion.',
    enemyActionExplainZh: '财政赤字随从与通胀风暴同步压向通胀控制（CT）。',
  }),

  s1_t2: buildBriefing({
    key: 's1_t2',
    stage: 1,
    subturn: 2,
    mode: 'historical',
    headlineZh: '奥币与通胀',
    headlineEn: '1975–1988 · El Rodrigazo and Plan Austral',
    bodyZh:
      '1975 年“罗德里加索”一夜贬值逾倍，引爆三位数物价飙升，工资与房租全面按月与通胀挂钩。1985 年政府发行新币奥斯特拉尔并锁死汇率，却未停止赤字印钞，最终撞上蒙代尔不可能三角。',
    bodyEn:
      'In June 1975 El Rodrigazo devalued the peso over 100% overnight, locking wages and contracts into triple-digit price spirals. In 1985 Plan Austral introduced a new pegged currency, yet uncurbed deficit printing collided head-on with the Impossible Trinity.',
    enemyActionExplainZh: '通胀螺旋携带嘲讽入场，危机压力抬升 +14。',
  }),

  s1_t3: buildBriefing({
    key: 's1_t3',
    stage: 1,
    subturn: 3,
    mode: 'historical',
    headlineZh: '粮价暴动',
    headlineEn: '1989–1990 · 3,079% CPI Peak and Plan Bonex',
    bodyZh:
      '1989 年阿根廷年通胀冲上 3,079%，7 月单月物价暴涨 196.6%。超市一天数次改价，民众领薪当天涌向黑市抢购美元，粮价暴动席卷多城。次年元旦，政府实施博内克斯计划，将银行定存强换十年债抽干现金。',
    bodyEn:
      'In 1989 annual inflation reached 3,079% (196.6% in July alone). Supermarkets re-tagged shelves multiple times a day as citizens fled into street dollars and food riots spread—forcing 1990’s Plan Bonex to convert time deposits into 10-year bonds.',
    enemyActionExplainZh: '地下美元双向打击金融稳定（FS）与通胀控制（CT），终局须压低压力至红线内。',
  }),

  // --- HISTORICAL CAMPAIGN: STAGE 2 (1991–2002) ---
  s2_t1: buildBriefing({
    key: 's2_t1',
    stage: 2,
    subturn: 1,
    mode: 'historical',
    headlineZh: '货币局法案',
    headlineEn: '1991–2000 · The Convertibility Law and Dollar Debt',
    bodyZh:
      '1991 年阿根廷通过《可兑换法》，立法规定 1 比索等于 1 美元且须 100% 美元储备背书，三年内通胀骤降至 3.9%。但央行由此丧失印钞急救权，预算缺口只能靠借美元外债填补，债息壁垒越垒越高。',
    bodyEn:
      'Argentina’s 1991 Convertibility Law locked 1 Peso = 1 USD with 100% reserve backing, slashing CPI to 3.9% within three years. In exchange, the central bank forfeited Lender-of-Last-Resort powers while dollar foreign debt mounted rapidly.',
    enemyActionExplainZh: '外债壁垒携债务与嘲讽压境，挤兑潮主攻金融稳定（FS）。',
  }),

  s2_t2: buildBriefing({
    key: 's2_t2',
    stage: 2,
    subturn: 2,
    mode: 'historical',
    headlineZh: '存款挤兑潮',
    headlineEn: '2001 · Systemic Bank Run and Provincial Patacones',
    bodyZh:
      '2001 年阿根廷连续第四年衰退，缺钱的地方省份开始私印“帕塔空”代用券发工资，市场认定 1:1 美元承诺即将失守。储户涌向银行抢提美元现钞，一年内抽走约两成存款，银行准备金告急。',
    bodyEn:
      'Entering a fourth year of recession in 2001, cash-strapped provinces printed Patacones IOUs to pay salaries, convincing savers the 1:1 dollar peg was breaking. Depositors pulled roughly 20% of bank funds in a relentless reserve drain.',
    enemyActionExplainZh: '银行挤兑重击金融稳定（FS），本回合决定延续冻结路线或转向退钩。',
  }),

  s2_t3: buildBriefing({
    key: 's2_t3',
    stage: 2,
    subturn: 3,
    mode: 'historical',
    headlineZh: '存款冻结令',
    headlineEn: 'Dec 2001 – Jan 2002 · Corralito and $95B Default',
    bodyZh:
      '2001 年 12 月 1 日，政府宣布“围栏”冻结令，限每周仅可提取 250 美元，引发全国锅碗抗议与两周五易总统。23 日国会宣布停付约千亿美元外债；次年 1 月废除货币局，比索暴跌七成，经济萎缩 10.9%。',
    bodyEn:
      'On Dec 1, 2001, Argentina froze withdrawals at $250/week ("Corralito"), igniting pot-banging protests and five presidents in two weeks. On Dec 23 Congress halted ~$95B–$100B in debt; in Jan 2002 Convertibility collapsed as GDP plunged 10.9%.',
    enemyActionExplainZh: '汇率狙击双线冲击 FS 与 CT，终局须守住三尊雕像并将压力压入红线。',
  }),

  s2_t3_b: buildBriefing({
    key: 's2_t3_b',
    stage: 2,
    subturn: 3,
    mode: 'historical',
    headlineZh: '汇率退钩战',
    headlineEn: 'Dec 2001 · Floating Exit and Backstop Defense',
    bodyZh:
      '1999 年智利凭财政盈余平稳退出汇率区间，1992 年瑞典借 Securum 坏账银行清零违约贷款。如今你避开了存款冻结，但国际空头仍发动汇率狙击试探新体制公信力，最后防线在此一战。',
    bodyEn:
      'Chile exited its FX band cleanly in 1999 on fiscal discipline, and Sweden ring-fenced bad loans via Securum in 1992. Having avoided Corralito, you now face a final speculative test of the new floating regime.',
    enemyActionExplainZh: '汇率狙击试探浮动体制信用，运用外储护盘与兜底防线完成平息。',
  }),

  // --- TUTORIAL MODE BRIEFINGS ---
  tutorial_s1_t1: buildBriefing({
    key: 'tutorial_s1_t1',
    stage: 1,
    subturn: 1,
    mode: 'tutorial',
    headlineZh: '央行接管',
    headlineEn: '1946–1974 · Central Bank Command',
    bodyZh:
      '1946 年阿根廷将中央银行收归国有后，财政赤字开始靠印钞填补，钞票越印越多、物价逐年攀升。现在你坐上了央行行长的椅子，准备守住币值、银行与工厂三道防线。',
    bodyEn:
      'After Argentina nationalized its central bank in 1946, budget gaps were filled by printing new money, pushing prices higher year after year. You now take the governor’s chair to guard prices, banks, and factories.',
    enemyActionExplainZh: '财政赤字正压向通胀控制（CT），按顶部引导认识牌桌。',
  }),

  tutorial_s1_t2: buildBriefing({
    key: 'tutorial_s1_t2',
    stage: 1,
    subturn: 2,
    mode: 'tutorial',
    headlineZh: '三元悖论',
    headlineEn: '1975–1988 · The Impossible Trinity',
    bodyZh:
      '1985 年奥币计划试图锁死汇率压制物价，却没停下国内赤字印钞，也没限制资本进出。经济学证明，固定汇率、资本自由与独立印钞三者无法同时成立，强行兼得只会撕裂金融防线。',
    bodyEn:
      'Plan Austral (1985) tried to freeze the exchange rate while continuing domestic money creation and open capital flows. In macroeconomics, no country can hold all three corners of the Impossible Trinity at once.',
    enemyActionExplainZh: '通胀螺旋带嘲讽入场，切记不要点亮三角形全部三个角。',
  }),

  tutorial_s1_t3: buildBriefing({
    key: 'tutorial_s1_t3',
    stage: 1,
    subturn: 3,
    mode: 'tutorial',
    headlineZh: '通胀红线',
    headlineEn: '1989–1990 · Inflation Peak and Containment',
    bodyZh:
      '1989 年通胀飙至 3,079%，纸币失去信任，家家户户把工资换成美元。这是第一阶段最后一回合：除了保住三尊雕像不归零，还必须把危机压力压到崩溃红线（26）以下。',
    bodyEn:
      'By 1989 inflation hit 3,079% and households traded domestic bills for dollars on payday. In this final turn, keep every statue above zero and drive Crisis Pressure below the Collapse Red Line (26).',
    enemyActionExplainZh: '地下美元双向施压，集中清理危机随从压低危机压力。',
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
      '1946 年起阿根廷财政长期透支央行发钞，货币供给扩张不断推高通胀预期。本局政策牌库已重新洗牌，请结合手头抽到的全球与他国工具迅速稳住第一道防线。',
    bodyEn:
      'Beginning in 1946, persistent fiscal deficits drew directly on central bank printing, pushing inflation expectations upward. With a shuffled policy deck, stabilize the opening shock using the tools you draw.',
    enemyActionExplainZh: '财政赤字随从指向通胀控制（CT）。',
  }),

  random_s1_t2: buildBriefing({
    key: 'random_s1_t2',
    stage: 1,
    subturn: 2,
    mode: 'random',
    headlineZh: '物价螺旋',
    headlineEn: '1975–1988 · Wage-Price Spiral Escalation',
    bodyZh:
      '1975 年休克贬值后，工资与物价全面指数化，通胀预期演变为自我加速的螺旋。面对高墙般的通胀惯性与随机体制牌，守住三元悖论边界尤为关键。',
    bodyEn:
      'Following the 1975 devaluation shock, indexed wages and contracts turned inflation into a self-reinforcing spiral. Watch the Impossible Trinity closely as new regime cards enter your hand.',
    enemyActionExplainZh: '通胀螺旋携带嘲讽壁垒入场，危机压力上升 +14。',
  }),

  random_s1_t3: buildBriefing({
    key: 'random_s1_t3',
    stage: 1,
    subturn: 3,
    mode: 'random',
    headlineZh: '地下美元',
    headlineEn: '1989–1990 · Currency Substitution and Reckoning',
    bodyZh:
      '1989 年通胀破三千，本币退出储蓄与定价职能，民间资金全面涌向地下美元。本回合为第一阶段终局，务必平衡三项指标并将危机压力压至红线以内。',
    bodyEn:
      'As 1989 inflation crossed 3,000%, citizens abandoned domestic cash for street dollars. In this Stage 1 finale, guard all three pillars and bring Crisis Pressure below 26.',
    enemyActionExplainZh: '地下美元同时削减 FS 与 CT。',
  }),

  random_s2_t1: buildBriefing({
    key: 'random_s2_t1',
    stage: 2,
    subturn: 1,
    mode: 'random',
    headlineZh: '美元外债',
    headlineEn: '1991–2000 · Dollar Debt and Peg Pressure',
    bodyZh:
      '1991 年货币局法案以美元储备刹停通胀，却伴随持续攀升的美元外债与失去急救空间的银行体系。利用随机政策组合提前垒厚外储与护盾，迎接即将到来的提现风暴。',
    bodyEn:
      'Convertibility halted hyperinflation in 1991, but left dollar debt climbing and commercial banks without central-bank liquidity elasticity. Fortify your shields early with the shuffled toolkit.',
    enemyActionExplainZh: '外债壁垒携带债务与嘲讽属性入场。',
  }),

  random_s2_t2: buildBriefing({
    key: 'random_s2_t2',
    stage: 2,
    subturn: 2,
    mode: 'random',
    headlineZh: '银行挤兑',
    headlineEn: '2001 · Depositor Withdrawals and Reserves',
    bodyZh:
      '2001 年地方代用券动摇 1:1 汇率信用，储户连夜排队抢提存款，部分准备金银行陷入反向乘数收缩。此刻必须决定死守护盾、穿透体制锁，还是果断转向浮动汇率。',
    bodyEn:
      'In 2001 provincial scrip undermined peg credibility and triggered a 20% deposit run. Choose whether to stack bank buffers, bypass locks, or transition cleanly to a float.',
    enemyActionExplainZh: '银行挤兑对金融稳定（FS）造成 13 点打击。',
  }),

  random_s2_t3: buildBriefing({
    key: 'random_s2_t3',
    stage: 2,
    subturn: 3,
    mode: 'random',
    headlineZh: '汇率狙击',
    headlineEn: 'Dec 2001 – Jan 2002 · Speculative Attack Finale',
    bodyZh:
      '2001 年底资本外流与空头抛售同时爆发，银行停摆与千亿外债违约接踵而至。终局一战，清空关键敌军并压制危机压力至崩溃红线（27）以内。',
    bodyEn:
      'Late 2001 combined capital flight, speculative currency bets, frozen accounts, and sovereign default. Clear threats and contain Crisis Pressure at or below 27 to survive.',
    enemyActionExplainZh: '汇率狙击双线打击金融稳定（FS）与通胀控制（CT）。',
  }),
};

export function getSubturnBriefing(
  stage: StageNumber,
  subturn: SubturnNumber,
  mode: GameMode = 'historical',
  routeBranch: 'A' | 'B' | 'custom' = 'A',
): SubturnBriefing {
  if (mode === 'tutorial') {
    const tutKey = `tutorial_s${stage}_t${subturn}`;
    if (SUBTURN_BRIEFINGS[tutKey]) {
      return SUBTURN_BRIEFINGS[tutKey];
    }
  }
  if (mode === 'random' || mode === 'free') {
    const randKey = `random_s${stage}_t${subturn}`;
    if (SUBTURN_BRIEFINGS[randKey]) {
      return SUBTURN_BRIEFINGS[randKey];
    }
  }
  if (stage === 2 && subturn === 3 && routeBranch === 'B' && SUBTURN_BRIEFINGS.s2_t3_b) {
    return SUBTURN_BRIEFINGS.s2_t3_b;
  }
  const histKey = `s${stage}_t${subturn}`;
  return SUBTURN_BRIEFINGS[histKey] ?? SUBTURN_BRIEFINGS.s1_t1;
}
