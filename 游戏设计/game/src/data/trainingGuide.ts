import type { TutorialSpotlightId, TutorialStepDef } from '../engine/types';
import type { TutorialFocusTarget } from '../scene/spatialAnchors';
import type { TrainingLesson, TutorialTurn } from './training';

export type { TutorialFocusTarget };

export interface TutorialGuideStep {
  focusTarget: TutorialFocusTarget;
  /** Where the leaf hangs when what it explains sits on the right side of the table */
  side?: 'left';
  /** Displays the four-tier gauge color legend below the body */
  showVitalBands?: boolean;
  titleZh: string;
  titleEn: string;
  bodyZh: string;
  bodyEn: string;
  tipZh: string;
  tipEn: string;
}

/**
 * Continuous 4-turn scripted field tutorial covering all 4 core systems in live engine order:
 * - Turn 1: Player HQ, Enemy HQ (pressure clock & turn Nixie), win/loss rules, card targeting, action lamps & settle switch
 * - Turn 2: Individual focus on CT / FS / RO statues & matching cost cards + cost floor rule
 * - Turn 3: 10-card hand limit overflow, shredder operation (curses cannot be shredded), and multi-turn ongoing/project cards in the 5 center slots
 * - Turn 4: 2-step project payoff acceleration & final crisis-pressure verdict
 */
export const TUTORIAL_CAMPAIGN_GUIDE: Record<TutorialTurn, readonly TutorialGuideStep[]> = {
  1: [
    {
      focusTarget: 'player_hq',
      titleZh: '我方大本营（Player HQ）',
      titleEn: 'Player Headquarters',
      bodyZh:
        '牌桌近端中央的铸铁徽记盖板是我方大本营。敌方攻击突破我方护盾后，会直接冲击此盖板并将扣减传导至左侧对应的指标雕像。有待结算的净扣减时，外环会亮起红光预警。',
      bodyEn:
        'The cast-iron hatch at the near edge of the map is your headquarters. Any enemy damage that gets past your shields strikes this plate and drains the matching gauge statue on the left; its rim pulses red when damage is pending.',
      tipZh: '三项指标雕像全程必须保持大于 0，任一项归零即立即判败。',
      tipEn: 'All three gauge statues must stay above 0; if any reaches 0, you lose immediately.',
    },
    {
      focusTarget: 'enemy_hq',
      side: 'left',
      titleZh: '敌台压力钟与过关标准',
      titleEn: 'Pressure Clock & Victory Rules',
      bodyZh:
        '对桌铁壳仪器左侧翻牌钟显示「危机压力（P）」，右侧三管辉光管显示本阶段回合进度（当前 1 / 4）。任意时刻将 P 压至 0 会直接击碎危机提前胜出；打完第 4 回合末，P 不超过失控红线（30）即可过关，压至化解线（20）及以下为危机化解。',
      bodyEn:
        'Across the table, the split-flap clock tracks Crisis Pressure (P) while the Nixie tubes show the turn (1 / 4). Reducing P to 0 wins immediately. At the end of Turn 4, keep P at or below the Collapse Threshold (30) to survive, or 20 and below to contain the crisis.',
      tipZh: '压力钟指示灯：绿 ≤20（化解） · 黄 21–30（险胜） · 红 >30（失控判败）。',
      tipEn: 'Clock lamps: Green ≤20 (Contained) · Amber 21–30 (Narrow) · Red >30 (Defeat).',
    },
    {
      focusTarget: 'enemy',
      side: 'left',
      titleZh: '敌方牌与回合末行动',
      titleEn: 'Enemy Cards & Turn-End Actions',
      bodyZh:
        '对面一排为敌方牌槽（当前在场的是「评级下调」）。悬停或点击敌牌可查看其生命值、每回合行动与击杀奖励。每回合拉闸结算时，所有存活敌牌按从左到右顺序发动攻击、推高压力或向你塞入负面牌。',
      bodyEn:
        'The far row holds active enemy cards (Credit Downgrade is on board now). Hover or click any enemy card to inspect its HP, turn-end effect, and kill bonus. When you end the turn, surviving enemies act left to right—dealing damage, raising P, or injecting penalties.',
      tipZh: '清除敌方牌可阻止其回合末行动并触发该牌专属的击杀奖励。',
      tipEn: 'Clearing an enemy card stops its attack and triggers its printed kill bonus.',
    },
    {
      focusTarget: 'console',
      side: 'left',
      titleZh: '行动次数与结算刀闸',
      titleEn: 'Action Lamps & End-Turn Switch',
      bodyZh:
        '右近端控制台上的指示灯显示本回合剩余行动次数：每回合初始有 3 盏琥珀灯（政策行动）与 1 盏蓝灯（机构行动）。普通击杀敌方牌不会自动恢复政策次数，只有特定卡牌效果可额外返还。出牌完毕后拉下刀闸（或按 E 键）即进入回合结算。',
      bodyEn:
        'The lamps beside the switch count your actions each turn: 3 amber lamps for Policy Actions and 1 blue lamp for Unit Actions. Clearing ordinary enemy cards does not refund Policy Actions—only specific card effects do. Pull the switch (or press E) to resolve the turn.',
      tipZh: '若当前结算会导致败北，刀闸红灯会亮起，须长按刀闸确认。',
      tipEn: 'If settling now would lose the game, the red warning lamp lights and requires holding.',
    },
    {
      focusTarget: 'hand_hq',
      titleZh: '打牌选目标与第 1 回合实操',
      titleEn: 'Play Cards, Pick Targets & Settle',
      bodyZh:
        '点击或向上拖动底部手牌即可打出。指向性政策牌（如「财政紧缩」「加息紧缩」）选出后，请点击敌方牌进行打击，或在无阻挡时直接点击压力钟降 P；「准备金池」消耗 1 盏蓝灯并在中央部署护盾。右侧最末张为「撤回」牌，可撤回本回合已打出的牌。',
      bodyEn:
        'Click or drag a hand card upward to enact it. After selecting a targeted policy (such as Fiscal Austerity or Rate Hike), click an enemy card to damage it—or click the pressure clock when unblocked to cut P. Reserve Pool spends your blue lamp to deploy a shield.',
      tipZh: '先打出一张政策牌打击「评级下调」（可选部署护盾），再拉下右侧刀闸进入第 2 回合。',
      tipEn: 'Play a policy targeting Credit Downgrade (optionally deploy Reserve Pool), then pull the switch.',
    },
  ],
  2: [
    {
      focusTarget: 'statue_ct',
      showVitalBands: true,
      titleZh: '通胀控制雕像（CT）与耗 CT 卡牌',
      titleEn: 'Inflation Control (CT) & CT-Cost Cards',
      bodyZh:
        '左侧后排蜡烛仪代表「通胀控制（CT）」，反映稳定物价与币值的能力。仪表底座滚轮与左下角数字随数值切换四档警戒色。像「赤字印钞」「贴现窗口」「债务展期」这类扩张或流动性救援牌，左侧八角印章消耗的就是 CT。',
      bodyEn:
        'The rear candle gauge tracks Inflation Control (CT)—your ability to anchor prices and currency value. Its base dial and the bottom-left readout shift across four alert tiers. Expansion and liquidity policies such as Deficit Printing and Discount Window spend CT.',
      tipZh: '蓝 51–100 · 绿 31–50 · 黄 11–30 · 红 0–10',
      tipEn: 'Blue 51–100 · Green 31–50 · Yellow 11–30 · Red 0–10',
    },
    {
      focusTarget: 'statue_fs',
      titleZh: '金融稳定雕像（FS）与耗 FS 卡牌',
      titleEn: 'Financial Stability (FS) & FS-Cost Cards',
      bodyZh:
        '中排铁笼金库代表「金融稳定（FS）」，反映银行储备与兑付提现的能力。像「外储护盘」「巴西双锚制」「马克币改」这类动用外储或重构金融体系的牌，会直接从 FS 雕像扣除费用。',
      bodyEn:
        'The middle vault gauge tracks Financial Stability (FS)—banking reserves and resistance to deposit runs. Reserve interventions and monetary restructurings such as FX Intervention and Dual-Anchor Reform deduct their cost directly from FS.',
      tipZh: '悬停任意手牌时，对应雕像与左下角都会实时高亮预览扣费。',
      tipEn: 'Hovering any hand card previews its exact deduction on the matching statue and HUD.',
    },
    {
      focusTarget: 'statue_ro',
      titleZh: '实体产出雕像（RO）与费用下限',
      titleEn: 'Real Output (RO) & Cost Floor Rule',
      bodyZh:
        '前排砖砌工厂代表「实体产出（RO）」，反映生产与就业水平。像「加息紧缩」「物价专委」「税务总署」等紧缩政策与制度机构多消耗 RO。核心规则：普通牌的费用不可使对应雕像降至 0 或以下，否则卡牌会被加锁无法打出。',
      bodyEn:
        'The front brick factory tracks Real Output (RO)—jobs and production. Tightening policies and institutions such as Rate Hike, Price Commission, and Tax Bureau mostly spend RO. Ordinary card costs can never reduce a gauge to 0 or below, or the card locks.',
      tipZh: '先用回复类卡牌拉高指标，才能支付后续高费用卡牌。',
      tipEn: 'Rebuild a low indicator first so you can afford heavier follow-up costs.',
    },
    {
      focusTarget: 'hand_hq',
      titleZh: '第 2 回合实操：多指标调度',
      titleEn: 'Turn 2 Practice: Balancing All Three Gauges',
      bodyZh:
        '本回合你摸到了消耗 CT、FS 与 RO 三类不同费用的卡牌。请至少打出两张消耗不同雕像费用的牌（例如耗 CT 的「赤字印钞」与耗 FS 的「外储护盘」），观察三座雕像滚轮即时变动，随后拉闸进入第 3 回合。',
      bodyEn:
        'This turn you drew cards spending CT, FS, and RO. Play at least two cards that draw from different statues (for example Deficit Printing for CT and FX Intervention for FS), watch the dials turn, then throw the switch for Turn 3.',
      tipZh: '留存手牌会保留至下回合，下回合将演示 10 张手牌上限与碎纸机。',
      tipEn: 'Unplayed cards stay in hand next turn—setting up the 10-card limit and shredder.',
    },
  ],
  3: [
    {
      focusTarget: 'shredder',
      side: 'left',
      titleZh: '手牌上限（10 张）与溢出机制',
      titleEn: '10-Card Hand Limit & Overflow',
      bodyZh:
        '右翼立式机械是「手牌碎纸机」，正面滚轮实时显示「当前手牌 / 10」。每回合初发牌机固定补发 5 张牌，若上回合留牌过多导致总数超过 10 张，超出 10 张的新牌会直接从手牌右侧溢出并落入弃牌堆，使你错失后续关键牌。只有金边的史实牌例外：它必定入手，满手时会挤掉你留得最久的一张。',
      bodyEn:
        'The upright machine on the right is the Card Shredder; its front drum shows your live hand count out of 10. Each turn deals 5 new cards—if retained cards push your hand past 10, every card over the cap spills straight into the discard pile. Gold-edged history cards are the exception: they always reach your hand and push out the card you have kept longest.',
      tipZh: '关注碎纸机滚轮数字，提前控制留牌数量避免关键牌溢出。',
      tipEn: 'Watch the shredder counter and trim spare cards before overflowing next deal.',
    },
    {
      focusTarget: 'shredder',
      side: 'left',
      titleZh: '碎纸机操作与负面牌禁碎规则',
      titleEn: 'Using the Shredder & Penalty Card Lock',
      bodyZh:
        '点击右翼碎纸机（或按 D 键）可开启碎牌模式，再点任意多余普通手牌即可将其粉碎——不消耗行动次数与指标费用，且不可撤回。注意：手牌中的黑色滞留负面牌（如「资本外逃」）无法送入碎纸机，必须消耗政策行动与费用打出清除，否则回合末无视护盾直接扣血加压。',
      bodyEn:
        'Click the shredder (or press D) to arm it, then click any spare ordinary card to shred it—costing zero actions and zero stats, though irreversible. Dark hold-penalty cards (like Capital Flight) cannot be shredded: you must spend a Policy Action and stat cost to purge them.',
      tipZh: '按 Esc 或再点一次碎纸机可随时退出碎牌模式。',
      tipEn: 'Press Esc or click the shredder again at any time to disarm it.',
    },
    {
      focusTarget: 'player_slots',
      titleZh: '多回合政策卡与中央 5 槽位',
      titleEn: 'Multi-Turn Policies & 5 Center Slots',
      bodyZh:
        '中央我方 5 个槽位由机构牌与多回合政策卡共享（满 5 槽后须替换在场牌）。多回合政策卡分为两类：「持续体制卡」（如「资本管制」）每回合末持续生效；「2 步长期工程卡」（如「地租马克」「奥币计划」）每回合末自动推进 1 步，满 2 / 2 时触发完整爆发并离场。',
      bodyEn:
        'Your 5 center slots are shared by institutions and multi-turn policy cards (a 6th replaces an active slot). Ongoing Regimes (like Capital Controls) trigger every turn end; 2-Step Projects (like Rentenmark or Plan Austral) advance +1 each turn end and detonate at 2 / 2 before leaving.',
      tipZh: '已打出的短期即时政策会列在右侧羊皮纸清单上，不占用中央 5 槽位。',
      tipEn: 'Short-term instant policies stack on the right parchment ledger without taking a center slot.',
    },
    {
      focusTarget: 'hand_hq',
      titleZh: '第 3 回合实操：碎牌、清负面与铺体制',
      titleEn: 'Turn 3 Practice: Shred, Purge & Deploy Ongoing',
      bodyZh:
        '请依次完成三件事：先点右翼碎纸机（或按 D）粉碎 1 张多余普通牌；再打出一张多回合政策卡（推荐「地租马克」2 步工程或「资本管制」持续体制）入驻中央槽位；若手里有「资本外逃」，请打出清除。完成后拉闸观看回合末持续生效与工程推进。',
      bodyEn:
        'Three steps this turn: click the shredder (or press D) to shred 1 spare card, play a multi-turn policy (Rentenmark or Capital Controls recommended) into the center row, and purge Capital Flight if held. Then throw the switch to watch it tick.',
      tipZh: '「地租马克」将在本回合末推进至 1 / 2，下回合即可引爆清场。',
      tipEn: 'Rentenmark advances to 1 / 2 at turn end, ready to finish on Turn 4.',
    },
  ],
  4: [
    {
      focusTarget: 'player_slots',
      titleZh: '推进多回合工程至 2 / 2 爆发',
      titleEn: 'Finishing a 2-Step Project',
      bodyZh:
        '你在第 3 回合部署的多回合政策卡已在中央槽位持续生效（2 步工程已推进至 1 / 2）。本回合手牌中还配有「前瞻指引」（0 费即可选择推进在场工程 +1 步，并使下张政策半价），可直接引爆 2 / 2 效果扫清敌方并大幅削减危机压力。',
      bodyEn:
        'Your multi-turn card from Turn 3 is already active in the center row (a 2-step project now sits at 1 / 2). Forward Guidance costs 0 stats and can immediately advance a project by +1 step while halving your next policy cost—triggering the 2 / 2 payoff on the spot.',
      tipZh: '即使不手动加速，1 / 2 工程也会在本回合末自动推进至 2 / 2 爆发。',
      tipEn: 'Even without accelerating, a 1 / 2 project automatically completes at turn end.',
    },
    {
      focusTarget: 'enemy_hq',
      side: 'left',
      titleZh: '最终回合：化解危机完成教学',
      titleEn: 'Final Turn: Contain the Crisis to Win',
      bodyZh:
        '现在是第 4 回合（最终回合）。综合运用政策打击、多回合工程爆发与护盾防线，确保三项指标全部大于 0，并将危机压力 P 压至 20 及以下（危机化解）或直接清零（提前击碎危机），拉下刀闸即可完成全部实战教学！',
      bodyEn:
        'This is Turn 4—the final reckoning. Combine policy strikes, your 2-step project payoff, and shields to keep CT, FS, and RO above 0 while driving Crisis Pressure P to 20 or below (or straight to 0 for an early shatter). Pull the switch to complete training.',
      tipZh: '结算通关后即可直接进入国家战役或 Ekon Land 随机推演。',
      tipEn: 'Clear this final turn to unlock the full country campaigns and Ekon Land.',
    },
  ],
};

// =============================================================================
// LEGACY 20-STEP TRAINING_GUIDE (Kept for blindClicker.test.ts compatibility,
// updated so zero outdated rules remain anywhere in the codebase)
// =============================================================================

type GuideStep = Omit<TutorialStepDef, 'step' | 'focusTarget'> & {
  focusTarget: TutorialSpotlightId;
  side?: 'left';
};

export const TRAINING_GUIDE: Record<TrainingLesson, GuideStep[]> = {
  1: [
    {
      focusTarget: 'statues',
      titleZh: '通胀控制指标（CT）',
      titleEn: 'Inflation Control (CT)',
      bodyZh:
        '左侧的蜡烛仪表代表「通胀控制（CT）」，反映国家稳定物价的能力。该指标一旦降至 0 即判失败。请查看仪表底座的数字：本局初始 CT 为 12。',
      bodyEn:
        'The candle gauge on the left tracks Inflation Control (CT), measuring price stability. If it drops to 0, you lose immediately. Check the dial on its base: you start this lesson with 12 CT.',
      tipZh: '第 1 局仅需守住 CT 一项指标，确保回合结算后 CT 大于 0。',
      tipEn: 'In Game 1, keep CT above 0 after end-of-turn resolution.',
    },
    {
      focusTarget: 'statues',
      titleZh: '指标警戒色分级',
      titleEn: 'Four-Tier Status Colors',
      bodyZh:
        '仪表底座与左下角的数字会按当前数值切换四档警戒色。当前 12 点处于黄色警戒区间；降至 10 点及以下时，读数与刻度将转为红色，提示即将失败。',
      bodyEn:
        'The base dial and the number in the bottom-left switch across four alert colors based on current value. At 12, the reading is yellow; at 10 or below, it turns red to warn of imminent collapse.',
      tipZh: '蓝 51–100 · 绿 31–50 · 黄 11–30 · 红 0–10',
      tipEn: 'Blue 51–100 · Green 31–50 · Yellow 11–30 · Red 0–10',
    },
    {
      focusTarget: 'tabletop_ongoing',
      titleZh: '回合末冲击预告',
      titleEn: 'End-of-Turn Impact Forecast',
      bodyZh:
        '牌桌中央为对局区域。本回合结束时，敌方牌「通胀螺旋」将扣减 10 点 CT，随后危机冲击再扣减 10 点 CT，合计扣减 20 点。仅靠初始 12 点 CT 无法承受。',
      bodyEn:
        'The center map is the active table. At turn end, the enemy card Price Spiral deducts 10 CT, followed by another 10 CT from the crisis—20 CT total. Your starting 12 CT cannot survive this alone.',
      tipZh: '左下角指标旁显示的红色负数为本回合末预计净扣减，出牌前请先核对。',
      tipEn: 'Check the red forecast beside your indicator in the bottom-left before playing cards.',
    },
    {
      focusTarget: 'hand_hq',
      titleZh: '手牌与指标费用',
      titleEn: 'Hand Cards & Stat Costs',
      bodyZh:
        '屏幕底部的手牌为本回合可打出的政策。将鼠标悬停在卡牌上可查看放大详情。卡牌左侧八角印章标明打出费用：例如「短期补贴」标注 -4 CT，打出时会直接扣除 4 点 CT。',
      bodyEn:
        'The cards along the bottom are available policies. Hover any card to enlarge its details. The left octagonal seal shows its stat cost: Price Relief costs 4 CT, deducted directly from your CT indicator.',
      tipZh: '左侧印章为打出费用，下方文字为该牌带来的增益或护盾效果。',
      tipEn: 'Read the left seal for cost and the text below for effects.',
    },
    {
      focusTarget: 'statues',
      titleZh: '计算收益与护盾',
      titleEn: 'Calculating Gains & Shields',
      bodyZh:
        '「稳价指引」无指标费用，可直接为 CT +6（升至 18）。「短期补贴」消耗 4 点 CT（降至 14），但能抵挡 8 点 CT 冲击，使回合末总扣减由 20 降至 12。',
      bodyEn:
        'Price Guidance has no stat cost and adds +6 CT (to 18). Price Relief costs 4 CT (to 14) but blocks 8 CT of incoming damage, reducing total turn-end loss from 20 to 12.',
      tipZh: '两张牌均打出后，14 点 CT 扣除 12 点冲击，最终剩余 2 点即可过关。',
      tipEn: 'Playing both leaves 14 CT against a 12-point hit, finishing with 2 CT.',
    },
    {
      focusTarget: 'hand_hq',
      titleZh: '回合行动次数',
      titleEn: 'Turn Action Limits',
      bodyZh:
        '右侧闸刀旁的灯显示本回合剩余行动次数：琥珀灯为政策行动，每打出 1 张政策牌熄灭 1 盏（每回合初始 3 盏）。正式对局中普通击杀不会自动返还政策行动，仅特定卡牌效果可额外增加次数。',
      bodyEn:
        'The lamps beside the switch on the right count your remaining actions. Each policy card puts out one amber lamp (3 Policy Actions per turn). Ordinary kills do not refund actions—only specific card effects add extra actions.',
      tipZh: '「稳价指引」虽无指标费用，仍会消耗 1 次政策行动。',
      tipEn: 'Price Guidance has no stat cost, but still consumes 1 Policy Action.',
    },
    {
      focusTarget: 'tabletop_ongoing',
      titleZh: '出牌与结束回合',
      titleEn: 'Play Cards & End Turn',
      bodyZh:
        '讲解结束后，请依次点击底部两张手牌「稳价指引」与「短期补贴」使其生效，再拉下右侧的结算闸刀（或按 E 键），查看本回合冲击结算结果。',
      bodyEn:
        'When this guide closes, click Price Guidance and Price Relief to enact them, then throw the switch on the right (or press E) to resolve the end-of-turn impact.',
      tipZh: '点击「开始推演」，开始第 1 局操作。',
      tipEn: 'Click Start Playing to begin Game 1.',
    },
  ],
  2: [
    {
      focusTarget: 'statues',
      titleZh: '新增实体产出（RO）',
      titleEn: 'Real Output (RO)',
      bodyZh:
        '第 2 局新增第二项指标：砖砌工厂仪表代表「实体产出（RO）」，反映生产与就业水平。本局通胀控制（CT）与实体产出（RO）初始均为 10，任一项降至 0 均判失败。',
      bodyEn:
        'Game 2 adds a second indicator: the brick factory tracks Real Output (RO), measuring production and jobs. Both CT and RO start at 10; if either drops to 0, you lose.',
      tipZh: '多项指标并存时，需兼顾每张政策牌的费用消耗与收益。',
      tipEn: 'Keep both CT and RO strictly above 0 through turn end.',
    },
    {
      focusTarget: 'hand_hq',
      titleZh: '费用不足无法打出',
      titleEn: 'Cost Floor Rule',
      bodyZh:
        '观察手牌「小幅加息」：它可提供 CT +8，但左侧费用为 -10 RO。由于当前 RO 仅为 10，支付费用后 RO 将降至 0，因此该牌当前被锁定无法打出。',
      bodyEn:
        'Inspect Rate Increase: it grants +8 CT, but costs 10 RO. Because RO is currently 10, paying that cost would reduce RO to 0, so the card is currently locked.',
      tipZh: '规则：普通牌的指标费用不可使任一指标降至 0 或以下。',
      tipEn: 'Rule: An ordinary card cannot be played if its cost would take any indicator to 0 or below.',
    },
    {
      focusTarget: 'statues',
      titleZh: '先补充费用对应指标',
      titleEn: 'Build the Required Stat First',
      bodyZh:
        '手牌中的「定向信贷」消耗 3 点 CT，可为企业补充周转资金并使 RO +6。先打出该牌后，CT 从 10 降至 7，RO 从 10 升至 16，从而满足加息所需费用。',
      bodyEn:
        'Targeted Credit spends 3 CT to grant +6 RO. Playing it first moves CT from 10 to 7 and raises RO from 10 to 16, providing enough RO to afford Rate Increase.',
      tipZh: 'RO 升至 16 后，再支付 10 点加息费用仍可保留 6 点 RO。',
      tipEn: 'With 16 RO, paying 10 RO for Rate Increase leaves 6 RO intact.',
    },
    {
      focusTarget: 'hand_hq',
      titleZh: '出牌顺序决定可行性',
      titleEn: 'Card Play Order',
      bodyZh:
        '按顺序先打出「定向信贷」，再打出「小幅加息」：CT 先由 10 降至 7，随后加息 +8 升至 15；RO 由 10 升至 16，再减 10 剩 6。',
      bodyEn:
        'Play Targeted Credit first, then Rate Increase: CT moves 10 → 7 → 15, while RO moves 10 → 16 → 6.',
      tipZh: '前一张牌产生的指标增益，可直接用于支付后续卡牌的费用。',
      tipEn: 'Stat gains from an earlier card can immediately pay for a later card.',
    },
    {
      focusTarget: 'tabletop_ongoing',
      titleZh: '核对回合末总扣减',
      titleEn: 'Verify Turn-End Losses',
      bodyZh:
        '本回合结束时，「通胀螺旋」扣减 10 点 CT，危机冲击再扣减 4 点 CT，合计扣减 14 点。留有 15 点 CT 即可过关；手牌中另有「短期补贴」，可自行判断是否追加使用。',
      bodyEn:
        'At turn end, Price Spiral deducts 10 CT and the crisis deducts 4 CT (14 total). Finishing with 15 CT is sufficient; you may also decide whether to add Price Relief.',
      tipZh: '点击「开始推演」，按顺序打出「定向信贷」与「小幅加息」完成第 2 局。',
      tipEn: 'Click Start Playing and execute Targeted Credit followed by Rate Increase.',
    },
  ],
  3: [
    {
      focusTarget: 'statues',
      titleZh: '新增金融稳定（FS）',
      titleEn: 'Financial Stability (FS)',
      bodyZh:
        '第 3 局三项指标全部启用。铁笼金库仪表代表「金融稳定（FS）」，反映银行储备与应对提现的能力。本局 CT 为 8、RO 为 16、FS 仅为 12，任一项降至 0 即判失败。',
      bodyEn:
        'All three indicators are active in Game 3. The vault tracks Financial Stability (FS), measuring bank liquidity and reserves. You start with 8 CT, 16 RO, and 12 FS; if any drops to 0, you lose.',
      tipZh: '本局面临银行集中提现，首要目标是守住金融稳定（FS）。',
      tipEn: 'Depositors are withdrawing cash; protecting Financial Stability (FS) is your priority.',
    },
    {
      focusTarget: 'enemy',
      side: 'left',
      titleZh: '危机压力与回合末冲击',
      titleEn: 'Crisis Pressure & Opponent Forecast',
      bodyZh:
        '对桌的旧铁翻牌钟显示当前「危机压力（P）」，本局初始为 15。回合末敌方牌「银行挤兑」先扣减 13 点 FS 并使压力 +3（升至 18），随后每 1 点危机压力将再扣减 1 点 FS。',
      bodyEn:
        'The iron flip clock across the table shows Crisis Pressure (P), starting at 15. At turn end, Bank Run deducts 13 FS and adds +3 P (to 18), after which every point of P deducts 1 FS.',
      tipZh: '出牌前先确认敌方攻击的目标指标及当前危机压力数值。',
      tipEn: 'Always check which indicator the crisis targets and the current Pressure level.',
    },
    {
      focusTarget: 'hand_hq',
      titleZh: '滞留负面牌',
      titleEn: 'Hold-Penalty Cards',
      bodyZh:
        '手牌中的黑色卡牌「资本外逃」属于滞留负面牌。若回合结束时仍留在手牌中，将优先于所有敌方攻击生效，直接扣减 10 点 FS 并使危机压力 +6，且完全无视我方护盾。',
      bodyEn:
        'The dark card Capital Flight is a hold-penalty card. If left in hand at turn end, it triggers before enemy attacks—deducting 10 FS and adding +6 P while bypassing all shields.',
      tipZh: '滞留负面牌无法送入碎纸机粉碎，须打出清除以免直接击穿护盾。',
      tipEn: 'Hold-penalty cards cannot be shredded and bypass shields; play them to remove.',
    },
    {
      focusTarget: 'statues',
      titleZh: '打出负面牌将其清除',
      titleEn: 'Play to Remove Penalty Cards',
      bodyZh:
        '直接打出「资本外逃」即可将其移出本局，避免回合末的滞留扣减。清除该牌需消耗 6 点 CT 与 1 次政策行动（CT 由 8 降至 2），但可保住金库免受绕过护盾的 10 点损失。',
      bodyEn:
        'Playing Capital Flight removes it immediately, preventing its end-of-turn penalty. This spends 6 CT and 1 Policy Action (CT 8 → 2), saving FS from an unblockable 10-point loss.',
      tipZh: '清除负面牌后，仍需部署护盾来抵挡「银行挤兑」与危机压力的常规冲击。',
      tipEn: 'Removing the penalty card alone is not enough—you still need a shield for the bank run.',
    },
    {
      focusTarget: 'hand_hq',
      titleZh: '机构牌与独立机构行动',
      titleEn: 'Unit Cards & Unit Actions',
      bodyZh:
        '「应急准备金」属于机构牌，消耗闸刀旁蓝灯代表的「机构行动」（每回合 1 次），不占用政策行动。打出后消耗 8 点 RO，为金融稳定（FS）部署 20 点护盾，优先吸收回合末 FS 扣减。',
      bodyEn:
        'Reserve Buffer is a Unit card: it uses the separate Unit Action, the blue lamp beside the switch (1 per turn), rather than a Policy Action. It spends 8 RO to deploy a 20 HP shield absorbing FS damage first.',
      tipZh: '每回合开始时有 1 次机构行动和 3 次政策行动。',
      tipEn: 'You start each turn with 1 Unit Action and 3 Policy Actions.',
    },
    {
      focusTarget: 'enemy',
      side: 'left',
      titleZh: '化解阈值与失控红线',
      titleEn: 'Containment & Collapse Thresholds',
      bodyZh:
        '除守住三项指标大于 0 外，回合末的危机压力也决定胜负：本局压力超过 18 即判失败；13 至 18 为险胜通过；压至 12 及以下则达成「危机化解」。',
      bodyEn:
        'Keeping all three indicators above 0 is not enough—final Crisis Pressure also decides the outcome: above 18 is defeat, 13–18 is a narrow victory, and 12 or below achieves Crisis Contained.',
      tipZh: '若想将压力降至 12 及以下，可先依次打出「定向信贷」与「小幅加息」（提供 P -6）。',
      tipEn: 'To cut P to 12 or below, open with Targeted Credit followed by Rate Increase (-6 P).',
    },
    {
      focusTarget: 'tabletop_ongoing',
      side: 'left',
      titleZh: '中央 5 槽与手牌碎纸机',
      titleEn: 'Five Center Slots & Card Shredder',
      bodyZh:
        '正式对局每阶段 2 至 9 回合：2 回合是速战，9 回合是拉锯战。中央我方 5 个槽位由机构牌与多回合体制/工程卡共享；右翼手牌碎纸机可随时粉碎多余普通手牌以避免超过 10 张上限溢出，按 C 可打开经济图表。',
      bodyEn:
        'Stages run from 2 turns, a quick strike, to 9, a long siege. Your 5 center slots hold both units and multi-turn regime or project cards; use the right-wing shredder (D) to trim extra ordinary cards under the 10-card limit, and press C for charts.',
      tipZh: '点击翻牌钟、仪表或桌沿可凑近查看，右键返回全局；点击碎纸机或按 D 粉碎多余普通手牌。',
      tipEn: 'Click the clock, a gauge, or the table edge to lean in; right click to sit back, or press D to shred spare cards.',
    },
    {
      focusTarget: 'hand_hq',
      titleZh: '完成第 3 局训练',
      titleEn: 'Complete Game 3',
      bodyZh:
        '回到本局操作：请务必打出「资本外逃」清除滞留扣减，并部署「应急准备金」保护金融稳定。若希望进一步压低危机压力达成危机化解，可先使用「定向信贷」与「小幅加息」。',
      bodyEn:
        'Back to Game 3: play Capital Flight to remove the hold penalty and deploy Reserve Buffer to protect FS. For full Crisis Contained, open with Targeted Credit and Rate Increase first.',
      tipZh: '以上简化牌仅用于训练场。点击「开始推演」完成最终练习。',
      tipEn: 'These simplified cards are training-only. Click Start Playing to complete the final exercise.',
    },
  ],
};
