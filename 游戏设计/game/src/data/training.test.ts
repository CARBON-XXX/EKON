import { CARD_CATALOG } from '../engine/cards';
import { gameReducer, HAND_LIMIT, turnsInStage, validatePlayCard } from '../engine/reducer';
import type { CatalogCardId, GameState } from '../engine/types';
import type { TutorialFocusTarget } from '../scene/spatialAnchors';
import {
  createTutorialMatchState,
  TRAINING_CARDS,
  TRAINING_LESSONS,
  TUTORIAL_TARGET_P,
  TUTORIAL_TOTAL_TURNS,
  trainingCard,
  trainingTurn,
  type TrainingId,
  type TutorialTurn,
} from './training';
import { TUTORIAL_CAMPAIGN_GUIDE } from './trainingGuide';

function check(value: boolean, message: string) {
  if (!value) throw new Error(message);
}

// ---------------------------------------------------------------------------
// 1. Legacy practice card catalog & branch verification (for CardLibrary safety)
// ---------------------------------------------------------------------------
check(
  new Set(TRAINING_CARDS.map((card) => card.id)).size === TRAINING_CARDS.length,
  'Duplicate training card',
);
for (const card of TRAINING_CARDS) {
  check(!(card.id in CARD_CATALOG), 'Training IDs leaked into the campaign');
  check(TRAINING_LESSONS[card.lesson].hand.includes(card.id), 'Missing introductory card');
}

for (const lesson of [1, 2, 3] as const) {
  const hand = TRAINING_LESSONS[lesson].hand.map(trainingCard);
  const seen = (['CT', 'RO', 'FS'] as const).slice(0, lesson);
  let wins = 0;
  let attempts = 0;
  function visit(played: TrainingId[]) {
    attempts++;
    const turn = trainingTurn(lesson, played);
    check(turn.keys.join() === seen.join(), 'Wrong indicators exposed');
    for (const card of hand) {
      check(card.lesson <= lesson, 'Card revealed too early');
      for (const key of Object.keys({ ...card.cost, ...card.gain, ...card.guard })) {
        check(seen.some((stat) => stat === key), 'A card refers to a hidden stat');
      }
      if (!turn.canPlay(card)) continue;
      check(!played.includes(card.id), 'Card reused');
      visit([...played, card.id]);
    }
    check(turn.policies >= 0 && turn.units >= 0, 'Negative action quota');
    check(
      seen.every((key) => turn.stats[key]! > 0 && turn.final[key]! >= 0),
      'Negative stat',
    );
    check(turn.loss + turn.absorbed === turn.incoming, 'Inconsistent attack');
    if (turn.won) {
      wins++;
      check(seen.every((key) => turn.final[key]! > 0), 'Won with a collapsed stat');
      if (lesson === 3) {
        check(!turn.curse && played.includes('practice_reserves'), 'Won without handling the bank run');
      }
    } else {
      check(hand.some(turn.canPlay), 'No way to avoid a loss');
    }
  }
  visit([]);
  check(wins > 0 && wins < attempts, 'Missing winning or losing path');
}

// ---------------------------------------------------------------------------
// 2. New 4-Turn Continuous Scripted Tutorial Guide Metadata Verification
// ---------------------------------------------------------------------------
const VALID_TARGETS = new Set<TutorialFocusTarget>([
  'player_hq',
  'enemy_hq',
  'enemy',
  'statue_ct',
  'statue_fs',
  'statue_ro',
  'statues_all',
  'statues',
  'hand_hq',
  'player_slots',
  'tabletop_ongoing',
  'console',
  'shredder',
]);

const BANNED_ADJECTIVES = [
  '恶性',
  '紧急',
  '严厉',
  '强力',
  '极高危',
  '深邃',
  '致命',
  '惨烈',
  '宏大',
  '绝望',
  '崩盘的',
  '惨胜',
  '创纪录',
  '短暂',
  '疯狂',
  '剧烈',
  '极端',
];

const coveredTargets = new Set<TutorialFocusTarget>();
for (const turn of [1, 2, 3, 4] as const satisfies readonly TutorialTurn[]) {
  const steps = TUTORIAL_CAMPAIGN_GUIDE[turn];
  check(steps.length >= 2, `Turn ${turn} guide must have at least 2 steps`);
  for (const [idx, step] of steps.entries()) {
    check(VALID_TARGETS.has(step.focusTarget), `Invalid focusTarget "${step.focusTarget}" at T${turn}.${idx + 1}`);
    coveredTargets.add(step.focusTarget);
    check(step.titleZh.length >= 4 && step.titleEn.length >= 4, `Empty title at T${turn}.${idx + 1}`);
    check(step.bodyZh.length >= 30 && step.bodyEn.length >= 50, `Too short body at T${turn}.${idx + 1}`);
    check(step.tipZh.length >= 8 && step.tipEn.length >= 12, `Too short tip at T${turn}.${idx + 1}`);
    for (const adj of BANNED_ADJECTIVES) {
      check(!step.titleZh.includes(adj), `Banned adjective "${adj}" in T${turn}.${idx + 1} title`);
      check(!step.bodyZh.includes(adj), `Banned adjective "${adj}" in T${turn}.${idx + 1} body`);
    }
    check(!step.bodyZh.includes('加法机'), `Outdated adding machine mention in T${turn}.${idx + 1}`);
    check(!step.tipZh.includes('加法机'), `Outdated adding machine mention in T${turn}.${idx + 1} tip`);
    check(!step.bodyZh.includes('上限 3 项'), `Outdated 3-slot regime mention in T${turn}.${idx + 1}`);
  }
}

for (const reqTarget of [
  'player_hq',
  'enemy_hq',
  'console',
  'statue_ct',
  'statue_fs',
  'statue_ro',
  'shredder',
  'player_slots',
  'hand_hq',
] as const) {
  check(coveredTargets.has(reqTarget), `Tutorial guide must focus "${reqTarget}"`);
}

// ---------------------------------------------------------------------------
// 3. New 4-Turn Continuous Scripted Match End-to-End Live Reducer Playthrough
// ---------------------------------------------------------------------------
function playById(
  state: GameState,
  cardId: CatalogCardId,
  opts?: { target?: 'enemy' | 'boss'; forwardChoice?: 'unit_quota' | 'advance_project' },
): GameState {
  const inst = state.hand.find((c) => c.cardId === cardId);
  check(Boolean(inst), `Expected card ${cardId} in hand (T${state.subturn})`);
  const val = validatePlayCard(state, inst!.uid);
  check(val.playable, `Expected ${cardId} to be playable at T${state.subturn}, got ${val.reason}`);
  const targets: {
    enemyTargetId?: string;
    targetBoss?: boolean;
    shieldTargetId?: string;
    forwardChoice?: 'unit_quota' | 'advance_project';
  } = {};
  if (opts?.target === 'enemy' && val.validEnemyTargetIds[0]) {
    targets.enemyTargetId = val.validEnemyTargetIds[0];
  } else if (opts?.target === 'boss') {
    targets.targetBoss = true;
  } else if (val.validEnemyTargetIds[0]) {
    targets.enemyTargetId = val.validEnemyTargetIds[0];
  }
  if (val.validShieldTargetIds[0]) targets.shieldTargetId = val.validShieldTargetIds[0];
  if (opts?.forwardChoice) targets.forwardChoice = opts.forwardChoice;
  return gameReducer(state, { type: 'PLAY_CARD', cardUid: inst!.uid, targets });
}

let st = createTutorialMatchState();
check(st.subturn === 1 && st.outcome === 'ongoing', 'Tutorial starts cleanly at Turn 1');
check(st.hand.length === 5 && st.enemyMinions.length === 1, 'T1 opening hand & enemy');
check(st.policyPlaysLeft === 3 && st.minionPlaysLeft === 1, 'T1 opening quotas (3 policy + 1 unit)');
check(Boolean(st.turnBaseSnapshot), 'T1 turnBaseSnapshot initialized for Undo');

// Turn 1: Play policy targeting enemy, verify Undo works cleanly, replay policy + deploy unit shield, end turn
const beforePlayStats = { ...st.stats };
st = playById(st, 'gl_fiscal_austerity', { target: 'enemy' });
check(st.turnUndoablePlayIds.length === 1, 'Played policy is undoable');
st = gameReducer(st, { type: 'UNDO_PLAYED_POLICY', playId: st.turnUndoablePlayIds[0] });
check(
  st.stats.RO === beforePlayStats.RO && st.hand.length === 5 && st.policyPlaysLeft === 3,
  'T1 Undo restores exact tutorial opening state',
);
st = playById(st, 'gl_fiscal_austerity', { target: 'enemy' });
st = playById(st, 'gl_reserve_pool');
check(st.playerMinions.length === 1 && st.minionPlaysLeft === 0, 'T1 unit deployed into center 5 slots');
st = gameReducer(st, { type: 'END_TURN' });

// Turn 2: Play cards costing different statues (CT & FS), leave >= 6 cards so Turn 3 overflows past HAND_LIMIT=10
check(st.subturn === 2 && st.outcome === 'ongoing', 'Advanced smoothly to Turn 2');
const ctBefore = st.stats.CT;
const fsBefore = st.stats.FS;
st = playById(st, 'gl_deficit_print', { target: 'enemy' });
check(st.stats.CT < ctBefore, 'CT-cost card deducted CT statue');
st = playById(st, 'gl_fx_intervene', { target: 'boss' });
check(st.stats.FS < fsBefore, 'FS-cost card deducted FS statue');
st = gameReducer(st, { type: 'END_TURN' });

// Turn 3: Real 10-card hand overflow, Shredder DISCARD_CARD, multi-turn 2-step project + curse purge
check(st.subturn === 3 && st.outcome === 'ongoing', 'Advanced smoothly to Turn 3');
check(st.hand.length === HAND_LIMIT, `T3 hits exact HAND_LIMIT (${HAND_LIMIT}), got ${st.hand.length}`);
check((st.turnDeal?.overflow.length ?? 0) >= 1, 'T3 triggers real >10 hand overflow drop');
check(
  st.hand.some((c) => c.cardId === 'curse_capital_flight'),
  'T3 holds Capital Flight hold-penalty card',
);
check(
  st.hand.some((c) => c.cardId === 'intl_germany_rentenmark'),
  'T3 holds Rentenmark 2-step multi-turn policy card',
);

// Verify shredder strictly refuses hold-penalty curse cards (live engine rule)
const curseInHand = st.hand.find((c) => c.cardId === 'curse_capital_flight')!;
const afterCurseShredAttempt = gameReducer(st, { type: 'DISCARD_CARD', cardUid: curseInHand.uid });
check(
  afterCurseShredAttempt.hand.some((c) => c.uid === curseInHand.uid),
  'Shredder must refuse hold-penalty curse cards',
);

// Shred 1 spare ordinary card (zero actions/stats spent)
const shredCard = st.hand.find((c) => c.cardId === 'gl_ela_window')!;
const policiesBeforeShred = st.policyPlaysLeft;
st = gameReducer(st, { type: 'DISCARD_CARD', cardUid: shredCard.uid });
check(
  st.hand.length === HAND_LIMIT - 1 &&
    st.policyPlaysLeft === policiesBeforeShred &&
    st.lastEvents.some((e) => e.type === 'CARD_DISCARDED'),
  'Shredder discards spare card with zero action cost and emits CARD_DISCARDED',
);

// Deploy multi-turn 2-step project into central 5 slots & purge curse
st = playById(st, 'intl_germany_rentenmark');
check(
  st.playerOngoing.some((o) => o.cardId === 'intl_germany_rentenmark' && o.projectProgress === 0),
  'Rentenmark installed in central 5 slots at 0/2',
);
st = playById(st, 'curse_capital_flight');
check(
  !st.hand.some((c) => c.cardId === 'curse_capital_flight'),
  'Curse purged cleanly by playing it',
);
st = playById(st, 'gl_rate_hike', { target: 'enemy' });
st = gameReducer(st, { type: 'END_TURN' });

// Turn 4: Project advanced to 1/2 -> Forward Guidance accelerates to 2/2 detonation -> Clean Victory!
check(st.subturn === TUTORIAL_TOTAL_TURNS && st.outcome === 'ongoing', 'Advanced smoothly to Turn 4');
check(
  st.playerOngoing.some((o) => o.cardId === 'intl_germany_rentenmark' && o.projectProgress === 1),
  'Rentenmark advanced to 1/2 at Turn 3 end',
);
st = playById(st, 'gl_forward_guidance', { forwardChoice: 'advance_project' });
check(
  Boolean(st.completedProjectIds?.includes('intl_germany_rentenmark')),
  'Forward Guidance completed Rentenmark 2/2 detonation and exited board',
);
if (st.outcome === 'ongoing') {
  if (st.hand.some((c) => c.cardId === 'gl_zero_deficit_anchor')) {
    st = playById(st, 'gl_zero_deficit_anchor', { target: 'enemy' });
  }
  if (st.outcome === 'ongoing' && st.hand.some((c) => c.cardId === 'gl_debt_restructure')) {
    st = playById(st, 'gl_debt_restructure', { target: 'enemy' });
  }
  if (st.outcome === 'ongoing' && st.hand.some((c) => c.cardId === 'intl_brazil_urv')) {
    st = playById(st, 'intl_brazil_urv');
  }
  if (st.outcome === 'ongoing') {
    st = gameReducer(st, { type: 'END_TURN' });
  }
}

check(
  st.outcome === 'clean_victory',
  `Expected clean_victory at Turn 4 tutorial end, got ${st.outcome} (P=${st.boss.power}, stats=${JSON.stringify(st.stats)})`,
);

// ---------------------------------------------------------------------------
// 4. Regression: Aggressive Turn 1-3 kills must NEVER end the 4-turn tutorial early,
//    and Turn 4 must finish cleanly even when P > 0 (<= TUTORIAL_TARGET_P)
// ---------------------------------------------------------------------------
{
  let agg = createTutorialMatchState();
  check(
    turnsInStage(agg) === TUTORIAL_TOTAL_TURNS,
    `Tutorial stage must have exactly ${TUTORIAL_TOTAL_TURNS} turns, got ${turnsInStage(agg)}`,
  );

  // Turn 1: Immediately kill opening em_credit_downgrade and dump all remaining strike cards into Boss
  agg = playById(agg, 'gl_rate_hike', { target: 'enemy' });
  agg = playById(agg, 'gl_fiscal_austerity', { target: 'boss' });
  agg = playById(agg, 'gl_debt_restructure', { target: 'boss' });
  check(
    agg.outcome === 'ongoing' && agg.boss.power > 0,
    `T1 full-damage opening must stay ongoing with P > 0 (got outcome=${agg.outcome}, P=${agg.boss.power})`,
  );
  agg = gameReducer(agg, { type: 'END_TURN' });
  check(
    agg.outcome === 'ongoing' && agg.subturn === 2,
    `T1 END_TURN after aggressive opening must advance to Turn 2 (got outcome=${agg.outcome}, subturn=${agg.subturn})`,
  );

  // Turn 2: Dump all playable damaging policies to try to force an early P=0 shatter
  for (const cid of ['gl_deficit_print', 'gl_fx_intervene', 'intl_brazil_urv'] as CatalogCardId[]) {
    if (agg.outcome !== 'ongoing' || agg.policyPlaysLeft <= 0) break;
    const inst = agg.hand.find((c) => c.cardId === cid);
    if (!inst) continue;
    const val = validatePlayCard(agg, inst.uid);
    if (!val.playable) continue;
    agg = playById(agg, cid, val.validEnemyTargetIds.length > 0 ? { target: 'enemy' } : { target: 'boss' });
  }
  check(
    agg.outcome === 'ongoing' && agg.boss.power >= 1,
    `T2 aggressive play must never end tutorial early (got outcome=${agg.outcome}, P=${agg.boss.power})`,
  );
  agg = gameReducer(agg, { type: 'END_TURN' });
  check(
    agg.outcome === 'ongoing' && agg.subturn === 3,
    `T2 END_TURN must advance to Turn 3 (got outcome=${agg.outcome}, subturn=${agg.subturn})`,
  );

  // Turn 3: Aggressive play must still advance to Turn 4
  for (const inst of [...agg.hand]) {
    if (agg.outcome !== 'ongoing' || agg.policyPlaysLeft <= 0) break;
    const val = validatePlayCard(agg, inst.uid);
    if (!val.playable) continue;
    if (CARD_CATALOG[inst.cardId]?.category !== 'instant') continue;
    agg = playById(agg, inst.cardId, val.validEnemyTargetIds.length > 0 ? { target: 'enemy' } : { target: 'boss' });
  }
  check(
    agg.outcome === 'ongoing' && agg.boss.power >= 1,
    `T3 aggressive play must never end tutorial early (got outcome=${agg.outcome}, P=${agg.boss.power})`,
  );
  agg = gameReducer(agg, { type: 'END_TURN' });
  check(
    agg.outcome === 'ongoing' && agg.subturn === TUTORIAL_TOTAL_TURNS,
    `T3 END_TURN must advance to Turn ${TUTORIAL_TOTAL_TURNS} (got outcome=${agg.outcome}, subturn=${agg.subturn})`,
  );

  // Turn 4: Ending turn with 0 < P <= TUTORIAL_TARGET_P must finish tutorial on Turn 4 (not enter Turn 5!)
  let contained = createTutorialMatchState();
  contained.subturn = TUTORIAL_TOTAL_TURNS;
  contained.boss.power = TUTORIAL_TARGET_P - 2;
  contained.enemyMinions = [];
  contained = gameReducer(contained, { type: 'END_TURN' });
  check(
    contained.outcome === 'clean_victory' && contained.victoryReason === 'CRISIS_CONTAINED',
    `T4 END_TURN with P=${TUTORIAL_TARGET_P - 2} must finish as CRISIS_CONTAINED (got outcome=${contained.outcome}, subturn=${contained.subturn}, reason=${contained.victoryReason})`,
  );
}

console.log(
  `[PASS] 4-Turn Continuous Tutorial verified end-to-end (outcome=${st.outcome}, reason=${st.victoryReason}, P=${st.boss.power}, stats=${JSON.stringify(st.stats)})`,
);
