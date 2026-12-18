import type {
  BilingualText,
  DefeatReason,
  LanguageMode,
  StatKey,
  TutorialStepDef,
} from '../engine/types';

/**
 * Formats bilingual text according to active LanguageMode:
 * - 'en': Pure English Mode (no Chinese characters)
 * - 'bilingual': Primary EN with ZH companion
 */
export function tText(text: BilingualText, lang: LanguageMode): string {
  return lang === 'en' ? text.en : `${text.en} · ${text.zh}`;
}

export function tPrimary(text: BilingualText, lang: LanguageMode): string {
  return lang === 'en' ? text.en : text.zh;
}

export function tSecondary(text: BilingualText, lang: LanguageMode): string | null {
  return lang === 'en' ? null : text.en;
}

export const STAT_LABELS: Record<
  StatKey,
  {
    code: StatKey;
    name: BilingualText;
    fullLabel: BilingualText;
    shortName: BilingualText;
    metricLabel: BilingualText;
    zeroDefeatText: BilingualText;
  }
> = {
  CT: {
    code: 'CT',
    name: { en: 'Currency Trust', zh: '通胀控制' },
    fullLabel: { en: 'Currency Trust (CT)', zh: '通胀控制（CT）' },
    shortName: { en: 'CT · TRUST', zh: '通胀控制（CT）' },
    metricLabel: { en: 'Annual CPI (π)', zh: '年通胀率（π）' },
    zeroDefeatText: {
      en: 'Currency Collapse: Currency Trust (CT) fell to zero and domestic money lost its store-of-value function.',
      zh: '币值崩盘：通胀控制（CT）归零，本币丧失价值储藏与计价单位职能。',
    },
  },
  FS: {
    code: 'FS',
    name: { en: 'Financial Stability', zh: '金融稳定' },
    fullLabel: { en: 'Financial Stability (FS)', zh: '金融稳定（FS）' },
    shortName: { en: 'FS · STABILITY', zh: '金融稳定（FS）' },
    metricLabel: { en: 'Reserve Buffer (RR)', zh: '银行准备金率（RR）' },
    zeroDefeatText: {
      en: 'Bank Run & Default: Financial Stability (FS) collapsed and banking reserves ran dry.',
      zh: '挤兑与违约：金融稳定（FS）归零，银行准备金防线击穿。',
    },
  },
  RO: {
    code: 'RO',
    name: { en: 'Real Output', zh: '实体产出' },
    fullLabel: { en: 'Real Output (RO)', zh: '实体产出（RO）' },
    shortName: { en: 'RO · OUTPUT', zh: '实体产出（RO）' },
    metricLabel: { en: 'Real GDP Growth', zh: '实际 GDP 增速' },
    zeroDefeatText: {
      en: 'Depression & Policy Halt: Real Output (RO) collapsed and ended the stabilization mandate.',
      zh: '衰退与政策中断：实体产出（RO）归零，经济停摆迫使改革中止。',
    },
  },
};

/**
 * Zero-context self-explanatory macroeconomic labels (pure nouns, zero adjectives).
 */
export const CRISIS_TERMS = {
  crisisPressure: { en: 'Crisis Pressure', zh: '危机压力' },
  crisisPressureFull: { en: 'Crisis Pressure (P)', zh: '危机压力（P）' },
  safeResolveThreshold: { en: 'Containment Threshold', zh: '化解阈值' },
  collapseRedLine: { en: 'Collapse Threshold', zh: '崩溃红线' },
  policyQuota: { en: 'Turn Policy Quota', zh: '本回合政策配额' },
  institutionQuota: { en: 'Turn Unit Quota', zh: '本回合机构配额' },
  socialImpactTitle: { en: 'Social Impact', zh: '社会影响' },
  briefingProceed: { en: 'PROCEED', zh: '进入推演' },
  briefingEnemyWhy: { en: 'Crisis Action', zh: '对手行动' },
  briefingHistory: { en: 'Historical Record', zh: '历史背景' },
  howToPlay: { en: 'HOW TO PLAY', zh: '玩法说明' },
} as const;

export const DEFEAT_REASON_LABELS: Record<DefeatReason, BilingualText> = {
  CT: STAT_LABELS.CT.zeroDefeatText,
  FS: STAT_LABELS.FS.zeroDefeatText,
  RO: STAT_LABELS.RO.zeroDefeatText,
  CRISIS_UNCONTROLLED: {
    en: 'Crisis Uncontrolled: Final Crisis Pressure exceeded the Collapse Threshold.',
    zh: '危机失控：终局危机压力超过崩溃红线，未能平息货币危机。',
  },
};

/**
 * V3.4 Camera-Guided Tutorial Narration written warmly for an 8-year-old child
 * with vivid everyday analogies across all 4 3D spotlight targets.
 */
export const TUTORIAL_STEPS: readonly TutorialStepDef[] = [
  {
    step: 1,
    focusTarget: 'enemy',
    titleZh: '危机对手与预告',
    titleEn: 'The Crisis Opponent',
    bodyZh:
      '坐在桌子对面黑暗里的身影，代表正在席卷国家的经济危机。他身边漂浮着下一张要打出的“麻烦牌”，就像暴风雨来临前的天气预报。每回合结束时，他和场上的危机牌都会向你施压，你的目标就是在三回合结束前，把顶部的「危机压力」压回红线以下！',
    bodyEn:
      'The shadowy figure across the table represents the economic crisis hitting the country. The card hovering beside them works like a weather forecast showing the next trouble coming your way. At the end of every turn they push against you—your goal is to bring Crisis Pressure below the red line before Turn 3 ends!',
    tipZh: '先看清对手准备攻向哪一尊雕像，再决定本回合怎么出招。',
    tipEn: 'Check which statue the opponent targets before picking your policy.',
  },
  {
    step: 2,
    focusTarget: 'statues_trinity',
    titleZh: '三尊雕像与三元悖论',
    titleEn: 'Three Statues & The Trinity',
    bodyZh:
      '左边三尊雕像就是国家的“三条命”：红蜡烛是「通胀控制」，烧光了东西就会天价乱涨；玻璃金库是「金融稳定」，空了银行就取不出钱；红砖工厂是「实体产出」，熄火了大家就会没工作。前面的三角形铜牌叫“不可能三角”——三个角最多只能亮两个，全亮就像朝三个方向硬拉橡皮筋，会啪的一声崩断！',
    bodyEn:
      'The three statues on the left are your country’s three lifelines: the red candle is Inflation Control (if it burns out, prices shoot to the sky), the gold vault is Financial Stability (if it empties, banks run out of cash), and the brick factory is Real Output (if it goes dark, people lose jobs). The bronze triangle in front has one strict rule: you can light at most two corners—lighting all three snaps the system!',
    tipZh: '点击任意雕像或三角形铜牌，都能拉近镜头细看说明。',
    tipEn: 'Click any statue or the bronze triangle anytime for a close-up view.',
  },
  {
    step: 3,
    focusTarget: 'hand_hq',
    titleZh: '手牌、变化单与配额灯',
    titleEn: 'Hand Cards, Charts & Lamps',
    bodyZh:
      '桌沿下方的卡牌就是你能签发的政策。把鼠标停在任意一张牌上，左边会放大讲清它的历史故事和效果，右边还会弹出“变化单”告诉你它对老百姓买菜、存钱和上班的影响。每次出牌都要花掉左侧雕像的一点数值（叫做“生命即费用”），还会熄灭桌底一盏黄铜灯——每回合共有 4 盏灯（最多 1 张机构牌 + 3 张政策牌）！',
    bodyEn:
      'The cards along the bottom are the policies you can sign. Hover any card to read its story and effects on the left while the floating chart sheet on the right explains how it changes everyday shopping, savings, and jobs. Playing a card always spends a bit from one statue ("LIFE = COST") and dims one brass lamp—you get 4 lamps each turn (up to 1 Unit + 3 Policies)!',
    tipZh: '带铁链的牌说明被当前体制暂时锁住了，点它还会震动提醒是哪张牌锁的。',
    tipEn: 'Chained cards are locked by an active regime—clicking one highlights which regime locks it.',
  },
  {
    step: 4,
    focusTarget: 'tabletop_ongoing',
    titleZh: '牌桌区与结束回合',
    titleEn: 'Battlefield & End Turn',
    bodyZh:
      '牌桌正中是你和危机牌交锋的战场，右侧卡槽用来安放每回合持续生效的“长期体制牌”。点击手牌并选好目标就能盖章生效；顶部按钮还能随时切换「整体检视」「落实牌桌」「雕像特写」三个视角。这一回合安排好之后，按下右下角「结束本回合」，看看你的政策能不能顶住危机吧！',
    bodyEn:
      'The center map is the battlefield where your shields and policies meet crisis threats, while the right slots hold long-term Regime cards that stay active turn after turn. Click a card to enact it, switch between Overview, Tabletop, and Statue Close-Up at the top, and press End Turn in the bottom-right when you are ready!',
    tipZh: '点击“开始推演”，现在就打出你的第一张政策牌吧！',
    tipEn: 'Click Start Playing and enact your very first policy card!',
  },
] as const;

export const HOW_TO_PLAY_SECTIONS = [
  {
    title: { en: 'Three Lifelines (LIFE = COST)', zh: '三尊雕像与同源费用' },
    body: {
      en: 'Every policy card spends one of your three national pillars—Currency Trust (CT), Financial Stability (FS), or Real Output (RO)—to reinforce another pillar or cut Crisis Pressure (P). If any statue drops to 0, the country collapses.',
      zh: '每张政策牌都直接消耗通胀控制（CT）、金融稳定（FS）或实体产出（RO）三尊雕像之一来换取稳态与压制。任一雕像跌至 0 即告崩盘。',
    },
  },
  {
    title: { en: 'Crisis Containment Thresholds', zh: '危机压力与红线判定' },
    body: {
      en: 'Each stage lasts 3 turns. Keeping statues alive is not enough: by the end of Turn 3, Crisis Pressure (P) must stay at or below the Collapse Threshold (26 in Stage 1, 27 in Stage 2). Reaching 16 or below achieves full containment.',
      zh: '每个阶段共 3 回合。仅靠雕像存活并不够：第 3 回合结束时，危机压力（P）必须压至崩溃红线以内（第一阶段 ≤ 26，第二阶段 ≤ 27），压至 16 以下为危机平息。',
    },
  },
  {
    title: { en: 'Impossible Trinity & Quotas', zh: '三元悖论与回合配额' },
    body: {
      en: 'Each turn provides 4 action lamps (up to 1 Institution Unit + 3 Policy/Regime cards). Never activate all three Impossible Trinity corners (Fixed FX + Free Capital + Independent MP) at once, or escalating reserve drain and Curses will strike.',
      zh: '每回合提供 4 盏行动配额灯（最多 1 张机构牌 + 3 张政策或体制牌）。切勿同时点亮不可能三角全部三项（固定汇率 + 资本自由 + 独立货币），否则回合末会遭遇外储抽血与诅咒反噬。',
    },
  },
] as const;

export const UI_COPY = {
  brandTitle: {
    en: 'EKON',
    zh: 'EKON',
  },
  brandFullName: {
    en: 'Economic Kinetics of Nations',
    zh: '国家经济动力学',
  },
  exhibitTitle: {
    en: 'EKON',
    zh: 'EKON',
  },
  exhibitSubtitle: {
    en: 'Economic Kinetics of Nations',
    zh: '国家经济动力学',
  },
  exhibitTagline: {
    en: 'Monetary & Macroeconomic Policy Simulation · Argentina 1946–2002',
    zh: '主权货币与宏观危机推演 · 阿根廷央行档案（1946–2002）',
  },
  thesisStatement: {
    en: 'Every policy decision obeys LIFE = COST: every move draws from Currency Trust (CT), Financial Stability (FS), or Real Output (RO) while shifting macroeconomic curves. Bring Crisis Pressure below the Collapse Threshold before the Impossible Trinity shatters.',
    zh: '每项决策均遵循「生命即费用（LIFE = COST）」规则：每次出牌都会消耗通胀控制（CT）、金融稳定（FS）或实体产出（RO），并联动宏观经济曲线。在不可能三角崩断或危机压力突破崩溃红线前平息危机。',
  },
  nav: {
    home: { en: 'Main Menu', zh: '主界面' },
    timeline: { en: 'Historical Archive', zh: '历史档案' },
    stage1: { en: 'Stage 1 (1946–1990)', zh: '第一阶段（1946–1990）' },
    stage2: { en: 'Stage 2 (1991–2002)', zh: '第二阶段（1991–2002）' },
    launchBattle: { en: 'Enter Table', zh: '进入牌桌' },
    endTurn: { en: 'End Turn', zh: '结束本回合' },
    resetStage: { en: 'Reset (R)', zh: '重置阶段 (R)' },
  },
  modes: {
    tutorial: { en: 'Quick Start', zh: '快速上手' },
    random: { en: 'Random Simulation', zh: '随机模拟' },
    historical: { en: 'Historical Simulation', zh: '史实模拟' },
    free: { en: 'Random Simulation', zh: '随机模拟' },
    bilingual: { en: '中文 / EN', zh: '中文 / 双语' },
    pureEn: { en: 'English Only', zh: '纯英文' },
  },
  audio: {
    FULL: { en: 'AUDIO ON', zh: '音效开启' },
    TABLETOP: { en: 'TABLETOP SFX', zh: '桌游拟音' },
    MUTE: { en: 'MUTED', zh: '静音' },
  },
  clipboardTabs: {
    macroDual: { en: 'MONEY MARKET', zh: '货币市场' },
    tAccount: { en: 'T-ACCOUNT', zh: '银行账本' },
    fisherLf: { en: 'FISHER & LF', zh: '费雪与可贷' },
    expandZoom: { en: 'Chart View', zh: '放大图表' },
  },
  trinity: {
    title: { en: 'Impossible Trinity', zh: '不可能三角' },
    fixedFX: { en: 'Fixed FX', zh: '固定汇率' },
    freeCapital: { en: 'Free Capital', zh: '资本自由' },
    independentMP: { en: 'Monetary Autonomy', zh: '独立货币' },
    breachWarn: {
      en: 'TRINITY BREACH (3/3): Financial Stability (FS) drain, Crisis Pressure surge & Curses!',
      zh: '不可能三角违约（3/3）：抽干金融稳定（FS）、推高危机压力并塞入诅咒！',
    },
  },
  transition: {
    title: {
      en: '1991 Stage Transition',
      zh: '1991 跨阶段衔接',
    },
    option1Title: {
      en: 'Option 1: 1991 Baseline',
      zh: '选项一：1991 基准开局',
    },
    option1Desc: {
      en: 'Start Stage 2 at the 1991 Convertibility baseline (Currency Trust 46 / Financial Stability 48 / Real Output 48, Crisis Pressure 40, no residual curses).',
      zh: '按 1991 年基准进入第二阶段（通胀控制 46 / 金融稳定 48 / 实体产出 48，初始危机压力 40，无残留诅咒）。',
    },
    option2Title: {
      en: 'Option 2: State Carry-Over',
      zh: '选项二：战果与包袱继承',
    },
    option2Desc: {
      en: 'Carry over ending Currency Trust / Financial Stability / Real Output (+5 per surviving unit), active Stage 1 regimes, unpurged curses, and residual Crisis Pressure.',
      zh: '继承期末三项指标（存活机构各 +5）、未拆除体制牌、未清除诅咒及残留危机压力。',
    },
  },
  outcomes: {
    clean_victory: {
      en: 'CRISIS CONTAINED',
      zh: '危机平息',
    },
    pyrrhic_victory: {
      en: 'CRISIS SURVIVED',
      zh: '带伤过关',
    },
    defeat: {
      en: 'SYSTEM COLLAPSE',
      zh: '防线崩盘',
    },
  },
} as const;
