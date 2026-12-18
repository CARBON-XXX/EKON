import {
  ARGENTINA_STAGES,
  ALL_CATALOG_CARD_IDS,
  CARD_CATALOG,
  CORRALITO_GATE_TOKEN,
  SUBTURN_BRIEFINGS,
  createInitialState,
  gameReducer,
  getChartSocialImpact,
  getSubturnBriefing,
  previewCardPlay,
} from './index';
import { CARD_ART_MAP } from '../data/artManifest';
import { TUTORIAL_STEPS, UI_COPY } from '../data/i18n';
import {
  ARGENTINA_SCENARIO,
  COUNTRY_SCENARIOS,
  ENTRY_MODES,
  getScenarioCardTooltip,
  getStageBannedCardTooltips,
  getStageSignatureCardTooltips,
} from '../data/scenarios';
import { ARGENTINA_TIMELINE_NODES } from '../data/timeline';
import type { APChartId, GameMode, GameState, PlayTargetSelection, StageNumber } from './types';

function assertOk(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Bot A: Purely passive — hits End Turn immediately every turn */
function runPassiveBot(stage: StageNumber, mode: GameMode, seed: number): GameState {
  let state = createInitialState(stage, mode, seed);
  let safety = 0;
  while (state.outcome === 'ongoing' && safety < 10) {
    state = gameReducer(state, { type: 'END_TURN' });
    safety += 1;
  }
  return state;
}

/** Bot B: Left-to-right blind clicker — plays first playable card until none playable, then End Turn */
function runLeftToRightBlindBot(stage: StageNumber, mode: GameMode, seed: number): GameState {
  let state = createInitialState(stage, mode, seed);
  let safety = 0;
  while (state.outcome === 'ongoing' && safety < 10) {
    let acted = true;
    let plays = 0;
    while (acted && plays < 6 && state.outcome === 'ongoing') {
      acted = false;
      for (const inst of state.hand) {
        const val = previewCardPlay(state, inst.uid);
        if (val.playable) {
          const targets: PlayTargetSelection = {};
          if (val.validEnemyTargetIds.length > 0) {
            targets.enemyTargetId = val.validEnemyTargetIds[0];
          }
          if (val.validShieldTargetIds.length > 0) {
            targets.shieldTargetId = val.validShieldTargetIds[0];
          }
          state = gameReducer(state, { type: 'PLAY_CARD', cardUid: inst.uid, targets });
          acted = true;
          plays += 1;
          break;
        } else if (val.needsRegimeReplace && state.playerOngoing.length > 0) {
          state = gameReducer(state, {
            type: 'PLAY_CARD',
            cardUid: inst.uid,
            targets: { replaceOngoingInstanceId: state.playerOngoing[0].instanceId },
          });
          acted = true;
          plays += 1;
          break;
        }
      }
    }
    state = gameReducer(state, { type: 'END_TURN' });
    safety += 1;
  }
  return state;
}

/** Bot C: Random blind clicker — clicks random playable cards with random targets */
function runRandomBlindBot(stage: StageNumber, mode: GameMode, seed: number): GameState {
  const rand = lcg(seed * 7919 + stage * 131);
  let state = createInitialState(stage, mode, seed);
  let safety = 0;
  while (state.outcome === 'ongoing' && safety < 10) {
    let plays = 0;
    while (plays < 6 && state.outcome === 'ongoing') {
      const candidates = state.hand
        .map((inst) => ({ inst, val: previewCardPlay(state, inst.uid) }))
        .filter(
          (x) => x.val.playable || (x.val.needsRegimeReplace && state.playerOngoing.length > 0),
        );

      if (candidates.length === 0) break;
      const pick = candidates[Math.floor(rand() * candidates.length)];
      const targets: PlayTargetSelection = {};
      if (pick.val.needsRegimeReplace && state.playerOngoing.length > 0) {
        targets.replaceOngoingInstanceId =
          state.playerOngoing[Math.floor(rand() * state.playerOngoing.length)].instanceId;
      }
      if (pick.val.validEnemyTargetIds.length > 0) {
        targets.enemyTargetId =
          pick.val.validEnemyTargetIds[Math.floor(rand() * pick.val.validEnemyTargetIds.length)];
      } else if (pick.val.canTargetBoss) {
        targets.targetBoss = true;
      }
      if (pick.val.validShieldTargetIds.length > 0) {
        targets.shieldTargetId =
          pick.val.validShieldTargetIds[Math.floor(rand() * pick.val.validShieldTargetIds.length)];
      }
      const next = gameReducer(state, {
        type: 'PLAY_CARD',
        cardUid: pick.inst.uid,
        targets,
      });
      if (next === state) break;
      state = next;
      plays += 1;
    }
    state = gameReducer(state, { type: 'END_TURN' });
    safety += 1;
  }
  return state;
}

console.log('=== Policy Card V3 — Difficulty, Blind-Clicker Defeat & Metadata Audit ===\n');

// ---------------------------------------------------------------------------
// 1. Card Metadata Strict V3.4 Verification (<= 7 Chinese chars, zero adjectives,
//    causal historyNote, 37/37 unique art, multi-line effects)
// ---------------------------------------------------------------------------
const BANNED_TITLE_ADJECTIVES = [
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

function assertNoBannedAdjectives(label: string, title: string): void {
  for (const adj of BANNED_TITLE_ADJECTIVES) {
    assertOk(
      !title.includes(adj),
      `Title "${title}" (${label}) must NOT contain evaluative adjective "${adj}"`,
    );
  }
}

for (const cardId of ALL_CATALOG_CARD_IDS) {
  const card = CARD_CATALOG[cardId];
  assertOk(
    card.name.zh.length >= 1 && card.name.zh.length <= 7,
    `Card ${cardId} Chinese title "${card.name.zh}" must be <= 7 chars (got ${card.name.zh.length})`,
  );
  assertOk(
    /^[\u4e00-\u9fff]+$/.test(card.name.zh),
    `Card ${cardId} Chinese title "${card.name.zh}" must contain clean Chinese characters only`,
  );
  assertNoBannedAdjectives(`card:${cardId}`, card.name.zh);
  assertNoBannedAdjectives(`cardSubtitle:${cardId}`, card.subtitle.zh);
  assertOk(
    card.name.en.trim().length > 0 && card.name.en.length <= 18,
    `Card ${cardId} English title "${card.name.en}" should be concise (<= 18 chars)`,
  );
  assertOk(
    card.typeLabel.zh.length >= 1 && card.typeLabel.zh.length <= 3 && card.typeLabel.en.length >= 2,
    `Card ${cardId} must have concise typeLabel`,
  );
  assertOk(
    card.effectSummary.zh.length > 0 && card.effectSummary.en.length > 0,
    `Card ${cardId} must have bilingual effectSummary`,
  );
  assertOk(
    card.historyNote.zh.length >= 50 && card.historyNote.en.length >= 90,
    `Card ${cardId} must have rich causal 2-3 sentence historyNote (got zh=${card.historyNote.zh.length}, en=${card.historyNote.en.length})`,
  );
  assertOk(
    card.apChartTab === 'macro_dual' ||
      card.apChartTab === 't_account' ||
      card.apChartTab === 'fisher_lf',
    `Card ${cardId} must have valid apChartTab`,
  );
}
assertOk(
  CORRALITO_GATE_TOKEN.name.zh.length >= 1 && CORRALITO_GATE_TOKEN.name.zh.length <= 7,
  `Token card "${CORRALITO_GATE_TOKEN.name.zh}" must be <= 7 chars`,
);
assertNoBannedAdjectives('token:corralito_gate', CORRALITO_GATE_TOKEN.name.zh);
assertOk(
  CORRALITO_GATE_TOKEN.historyNote.zh.length >= 50 && CORRALITO_GATE_TOKEN.historyNote.en.length >= 90,
  'CORRALITO_GATE_TOKEN must have rich causal historyNote',
);

// Audit stage, boss, scenario, outcome, tutorial & timeline titles for zero banned adjectives
for (const stg of [1, 2] as const) {
  assertNoBannedAdjectives(`stage${stg}.title`, ARGENTINA_STAGES[stg].title.zh);
  assertNoBannedAdjectives(`stage${stg}.boss`, ARGENTINA_STAGES[stg].boss.name.zh);
  for (const st of ARGENTINA_STAGES[stg].subturns) {
    assertNoBannedAdjectives(`stage${stg}.t${st.subturn}.headline`, st.headline.zh);
  }
}
assertNoBannedAdjectives('scenario.superEvent.title', ARGENTINA_SCENARIO.superEvent!.title.zh);
assertNoBannedAdjectives('scenario.superEvent.subtitle', ARGENTINA_SCENARIO.superEvent!.subtitle.zh);
assertNoBannedAdjectives('outcome.clean', UI_COPY.outcomes.clean_victory.zh);
assertNoBannedAdjectives('outcome.pyrrhic', UI_COPY.outcomes.pyrrhic_victory.zh);
assertNoBannedAdjectives('outcome.defeat', UI_COPY.outcomes.defeat.zh);
for (const node of ARGENTINA_TIMELINE_NODES) {
  assertNoBannedAdjectives(`timeline:${node.id}`, node.title.zh);
}

// V3.3 Audit: 0 duplicate card art paths across all 37 cards + multi-line full-name effects
const seenArtPaths = new Set<string>();
const seenArtKeys = new Set<string>();
for (const cardId of ALL_CATALOG_CARD_IDS) {
  const card = CARD_CATALOG[cardId];
  assertOk(
    card.artPath === CARD_ART_MAP[cardId],
    `Card ${cardId} artPath (${card.artPath}) must match CARD_ART_MAP (${CARD_ART_MAP[cardId]})`,
  );
  assertOk(
    !seenArtPaths.has(card.artPath),
    `Duplicate card artPath detected for ${cardId}: ${card.artPath}`,
  );
  assertOk(
    !seenArtKeys.has(card.artKey),
    `Duplicate card artKey detected for ${cardId}: ${card.artKey}`,
  );
  seenArtPaths.add(card.artPath);
  seenArtKeys.add(card.artKey);
  assertOk(
    card.effectLinesZh.length >= 2 && card.effectLinesEn.length >= 2,
    `Card ${cardId} must have multi-line effectLinesZh & effectLinesEn`,
  );
  assertOk(
    card.effectSummary.zh === card.effectLinesZh.join('\n') &&
      card.effectSummary.en === card.effectLinesEn.join('\n'),
    `Card ${cardId} effectSummary must equal newline-joined effectLines`,
  );
}
assertOk(
  CORRALITO_GATE_TOKEN.artPath === CARD_ART_MAP.ar2_corralito_gate &&
    !seenArtPaths.has(CORRALITO_GATE_TOKEN.artPath) &&
    !seenArtKeys.has(CORRALITO_GATE_TOKEN.artKey),
  'CORRALITO_GATE_TOKEN must have its own unique artPath & artKey',
);
seenArtPaths.add(CORRALITO_GATE_TOKEN.artPath);
assertOk(seenArtPaths.size === 37, `Expected 37 unique card artworks, got ${seenArtPaths.size}`);
console.log(
  `[PASS] All ${ALL_CATALOG_CARD_IDS.length} catalog cards + 1 token strictly satisfy <= 7 Chinese chars, adjective-free titles, causal historyNote, 37/37 unique art, & multi-line effects`,
);

// V3.4 Audit: Thunder Briefings (<=7 char headlines, zero adjectives, dynamic 7 chars/sec <= 15s)
for (const b of Object.values(SUBTURN_BRIEFINGS)) {
  assertOk(
    b.headlineZh.length >= 2 && b.headlineZh.length <= 7,
    `Briefing ${b.key} headlineZh "${b.headlineZh}" must be <= 7 chars (got ${b.headlineZh.length})`,
  );
  assertNoBannedAdjectives(`briefing:${b.key}`, b.headlineZh);
  assertOk(
    b.bodyZh.length >= 40 && b.bodyEn.length >= 60,
    `Briefing ${b.key} must have vivid concise history bodyZh & bodyEn`,
  );
  assertOk(
    b.durationSec >= 6 && b.durationSec <= 15,
    `Briefing ${b.key} durationSec must be clamped in [6, 15] (got ${b.durationSec})`,
  );
}
for (const stage of [1, 2] as const) {
  for (const subturn of [1, 2, 3] as const) {
    for (const mode of ['historical', 'random', 'tutorial'] as const) {
      const b = getSubturnBriefing(stage, subturn, mode);
      assertOk(
        b.headlineZh.length <= 7 && b.durationSec >= 6 && b.durationSec <= 15 && b.bodyZh.length > 35,
        `Invalid SubturnBriefing for S${stage}.${subturn} (${mode})`,
      );
    }
  }
}
assertOk(Boolean(SUBTURN_BRIEFINGS.s2_t3_b), 'Stage 2 Route B briefing present');

// V3.4 Audit: 8yo-friendly Tutorial Steps & Stage Signature/Banned Card Tooltips
assertOk(TUTORIAL_STEPS.length === 4, 'TUTORIAL_STEPS must contain exactly 4 steps');
assertOk(
  TUTORIAL_STEPS.map((s) => s.focusTarget).join(',') ===
    'enemy,statues_trinity,hand_hq,tabletop_ongoing',
  'TUTORIAL_STEPS focusTarget order must match 3D spotlight rig',
);
for (const step of TUTORIAL_STEPS) {
  assertNoBannedAdjectives(`tutorial.step${step.step}`, step.titleZh);
  assertOk(
    step.bodyZh.length >= 50 && step.bodyEn.length >= 90,
    `Tutorial step ${step.step} must have detailed child-friendly narration`,
  );
}
for (const stg of [1, 2] as const) {
  const sigs = getStageSignatureCardTooltips(stg);
  const bans = getStageBannedCardTooltips(stg);
  assertOk(sigs.length >= 4, `Stage ${stg} must have >= 4 signature card tooltips`);
  assertOk(bans.length >= 3, `Stage ${stg} must have >= 3 banned card tooltips`);
  for (const b of bans) {
    assertOk(
      Boolean(b.banReasonZh && b.banReasonZh.length > 20 && b.banReasonEn && b.banReasonEn.length > 25),
      `Stage ${stg} banned card ${b.cardId} must have explicit bilingual banReason`,
    );
    const viaSingle = getScenarioCardTooltip(b.cardId, stg);
    assertOk(viaSingle.kind === 'banned' && Boolean(viaSingle.banReasonZh), 'getScenarioCardTooltip resolves banned reason');
  }
}

const sampleState = createInitialState(1, 'historical');
const samplePreview = previewCardPlay(sampleState, sampleState.hand[0].uid).apPreview;
const chartIds: APChartId[] = [
  'macro_dual',
  'money_market',
  'inflation_gdp',
  't_account',
  'fisher_lf',
  'loanable_funds',
  'fisher',
];
for (const cid of chartIds) {
  const impNow = getChartSocialImpact(cid, sampleState, null);
  const impPrev = getChartSocialImpact(cid, sampleState, samplePreview);
  assertNoBannedAdjectives(`apImpact:${cid}`, impNow.titleZh);
  assertNoBannedAdjectives(`apImpactPrev:${cid}`, impPrev.titleZh);
  assertOk(
    impNow.titleZh.length > 0 &&
      impNow.summaryZh.length > 10 &&
      impNow.summaryEn.length > 10 &&
      impPrev.summaryZh.length > 10,
    `getChartSocialImpact failed for ${cid}`,
  );
}
console.log(
  '[PASS] V3.4 Thunder Briefings (<=7 chars, 7 chars/sec <=15s), 8yo Tutorial Steps, Signature/Banned Tooltips & Adjective-Free Titles verified',
);

// ---------------------------------------------------------------------------
// 2. Entry Modes & Argentina Scenario Dossier Checks
// ---------------------------------------------------------------------------
assertOk(ENTRY_MODES.length === 3, 'Must expose 3 Level-1 entry modes');
assertOk(
  ENTRY_MODES.map((m) => m.id).join(',') === 'tutorial,random,historical',
  'Entry modes must be tutorial, random, historical',
);
assertOk(ARGENTINA_SCENARIO.status === 'playable', 'Argentina scenario must be playable');
assertOk(Boolean(ARGENTINA_SCENARIO.superEvent?.quote.zh), 'Argentina Super Event quote present');
assertOk(ARGENTINA_SCENARIO.signatureCardIds.length >= 4, 'Argentina signature cards populated');
assertOk(
  ARGENTINA_SCENARIO.bannedOrLockedCardIds.length >= 2,
  'Argentina banned/locked cards populated',
);
assertOk(
  COUNTRY_SCENARIOS.filter((s) => s.status === 'placeholder').length >= 2,
  'Empty/placeholder country slots present for Level-2 expansion',
);

const tutS1 = createInitialState(1, 'tutorial');
assertOk(tutS1.tutorialHint !== null, 'Tutorial mode must expose contextual tutorialHint');
assertOk(
  tutS1.enemyNextAction.upcomingDropCard !== null,
  'Enemy Next Action exposes upcoming drop card',
);
assertOk(
  tutS1.enemyNextAction.bossAttack.rawDamage > 0,
  'Enemy Next Action exposes Boss attack intent',
);

const firstCardPreview = previewCardPlay(tutS1, tutS1.hand[0].uid);
assertOk(
  Boolean(firstCardPreview.apPreview),
  'previewCardPlay returns dashed AP preview projection',
);
assertOk(
  firstCardPreview.recommendedChartTab === CARD_CATALOG[tutS1.hand[0].cardId].apChartTab,
  'previewCardPlay returns exact matching AP chart tab',
);
console.log(
  '[PASS] 3 Entry Modes, Argentina Super Event Dossier, AP Dashed Preview & Enemy Next Action verified',
);

// ---------------------------------------------------------------------------
// 3. Passive Bot Tests — MUST LOSE 100% across Stage 1 & Stage 2
// ---------------------------------------------------------------------------
for (const stage of [1, 2] as const) {
  for (const mode of ['historical', 'random'] as const) {
    const res = runPassiveBot(stage, mode, 1001 + stage);
    assertOk(
      res.outcome === 'defeat',
      `Passive bot in S${stage} (${mode}) MUST lose, got ${res.outcome} (CT=${res.stats.CT}, FS=${res.stats.FS}, RO=${res.stats.RO}, P=${res.boss.power}/${res.boss.maxControlP})`,
    );
  }
}
console.log('[PASS] Passive-pass bot loses 100% across Stage 1 & Stage 2 (historical & random)');

// ---------------------------------------------------------------------------
// 4. Left-to-Right Blind Clicker Tests — MUST LOSE 100% in Historical Mode
// ---------------------------------------------------------------------------
for (const stage of [1, 2] as const) {
  const res = runLeftToRightBlindBot(stage, 'historical', 2026);
  console.log(
    `  [INFO] Left-to-right blind clicker S${stage} (historical) -> outcome=${res.outcome}, reason=${res.defeatReason}, stats=${JSON.stringify(res.stats)}, P=${res.boss.power}/${res.boss.maxControlP}`,
  );
  assertOk(
    res.outcome === 'defeat',
    `Left-to-right blind clicker in S${stage} historical MUST lose!`,
  );
}
console.log('[PASS] Left-to-right blind clicker loses 100% in Stage 1 & Stage 2 historical');

// ---------------------------------------------------------------------------
// 5. Monte Carlo Random Blind-Clicker Tests (100 seeds × 4 buckets = 400 games!)
// ---------------------------------------------------------------------------
const SEEDS = 100;
const buckets: Array<{ stage: StageNumber; mode: GameMode; minDefeatPct: number }> = [
  { stage: 1, mode: 'historical', minDefeatPct: 80 },
  { stage: 2, mode: 'historical', minDefeatPct: 65 },
  { stage: 1, mode: 'random', minDefeatPct: 75 },
  { stage: 2, mode: 'random', minDefeatPct: 70 },
];

let totalDefeats = 0;
let totalCrisisUncontrolled = 0;
let totalGames = 0;

for (const b of buckets) {
  let defeats = 0;
  let crisisUncontrolledDefeats = 0;
  let statDefeats = 0;
  let pyrrhics = 0;
  let cleans = 0;

  for (let i = 0; i < SEEDS; i++) {
    const res = runRandomBlindBot(b.stage, b.mode, 5000 + i * 37);
    if (res.outcome === 'defeat') {
      defeats += 1;
      if (res.defeatReason === 'CRISIS_UNCONTROLLED') crisisUncontrolledDefeats += 1;
      else statDefeats += 1;
    } else if (res.outcome === 'pyrrhic_victory') {
      pyrrhics += 1;
    } else if (res.outcome === 'clean_victory') {
      cleans += 1;
    }
  }

  totalDefeats += defeats;
  totalCrisisUncontrolled += crisisUncontrolledDefeats;
  totalGames += SEEDS;

  const defeatPct = (defeats / SEEDS) * 100;
  console.log(
    `  [STAT] Random Blind Clicker S${b.stage} (${b.mode}): defeat=${defeatPct.toFixed(0)}% (stat=${statDefeats}, crisis_uncontrolled=${crisisUncontrolledDefeats}), pyrrhic=${pyrrhics}, clean=${cleans}`,
  );
  assertOk(
    defeatPct >= b.minDefeatPct,
    `Random blind clicker defeat rate in S${b.stage} (${b.mode}) was ${defeatPct.toFixed(1)}%, below required ${b.minDefeatPct}%!`,
  );
}

const overallDefeatPct = (totalDefeats / totalGames) * 100;
console.log(
  `  [SUMMARY] Overall Random Blind Clicker Defeat Rate: ${totalDefeats}/${totalGames} (${overallDefeatPct.toFixed(1)}%), incl. ${totalCrisisUncontrolled} CRISIS_UNCONTROLLED true defeats`,
);
assertOk(
  overallDefeatPct >= 75,
  `Overall blind-clicker defeat rate must be >= 75% (got ${overallDefeatPct.toFixed(1)}%)`,
);
assertOk(
  totalCrisisUncontrolled >= 50,
  `CRISIS_UNCONTROLLED true failure must meaningfully catch sloppy stat-surviving runs (got ${totalCrisisUncontrolled})`,
);

console.log('\nALL V3 BLIND-CLICKER, DIFFICULTY & METADATA ASSERTIONS PASSED 100%!');
