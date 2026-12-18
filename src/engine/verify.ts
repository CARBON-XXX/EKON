import {
  ARGENTINA_MAPPER,
  computeFisherRates,
  createInitialState,
  gameReducer,
  previewCardPlay,
  round1,
  transitionToStage2,
} from './index';
import type {
  CardId,
  CatalogCardId,
  EnemyMinionCardId,
  GameState,
  PlayTargetSelection,
} from './types';

function assertEqual<T>(actual: T, expected: T, label?: string): void {
  if (actual !== expected) {
    throw new Error(
      `Assertion failed${label ? ` (${label})` : ''}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}

function assertDeepEqual(actual: unknown, expected: unknown, label?: string): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) {
    throw new Error(`Assertion failed${label ? ` (${label})` : ''}: expected ${b}, got ${a}`);
  }
}

function assertOk(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertNotStrictEqual<T>(actual: T, unexpected: T, message: string): void {
  if (actual === unexpected) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

const assert = {
  equal: assertEqual,
  deepEqual: assertDeepEqual,
  ok: assertOk,
  notStrictEqual: assertNotStrictEqual,
};

function playCard(
  state: GameState,
  cardId: CatalogCardId,
  targets?: PlayTargetSelection,
): GameState {
  const inst = state.hand.find((c) => c.cardId === cardId);
  assertOk(
    inst,
    `Expected card ${cardId} in hand [${state.hand.map((c) => c.cardId).join(', ')}] at S${state.stage}.${state.subturn}`,
  );
  const next = gameReducer(state, {
    type: 'PLAY_CARD',
    cardUid: inst.uid,
    targets,
  });
  assertNotStrictEqual(
    next,
    state,
    `Card ${cardId} failed to play at S${state.stage}.${state.subturn}`,
  );
  return next;
}

function enemyId(state: GameState, cardId: EnemyMinionCardId): string {
  const found = state.enemyMinions.find((m) => m.cardId === cardId);
  assertOk(found, `Expected enemy ${cardId} on board at S${state.stage}.${state.subturn}`);
  return found.instanceId;
}

function playerMinion(state: GameState, cardId: CardId) {
  return state.playerMinions.find((m) => m.cardId === cardId);
}

function endTurn(state: GameState): GameState {
  return gameReducer(state, { type: 'END_TURN' });
}

console.log('=== Policy Card V3 — Deterministic Campaign & Contract Verification ===\n');

// ---------------------------------------------------------------------------
// 0. Rounding, CountryMapper & Fisher Equation Sanity Checks
// ---------------------------------------------------------------------------
assert.equal(round1(1.25), 1.3);
assert.equal(round1(-1.25), -1.3);
assert.equal(ARGENTINA_MAPPER.mapInflationPct(85), 0.0);
assert.equal(ARGENTINA_MAPPER.mapInflationPct(95), 0.0);
assert.equal(ARGENTINA_MAPPER.mapInflationPct(34), 41.5);
assert.equal(ARGENTINA_MAPPER.isHyperinflation(15), true);
assert.equal(ARGENTINA_MAPPER.isHyperinflation(16), false);
assert.equal(ARGENTINA_MAPPER.mapGdpGrowthPct(58), 2.0);
assert.equal(ARGENTINA_MAPPER.mapGdpGrowthPct(20), -7.5);
assert.equal(ARGENTINA_MAPPER.mapReserveRatioPct(80), 20.0);

const fisherLow = computeFisherRates(8.0, 2.0);
assert.equal(fisherLow.realRate, 6.0);
assert.equal(fisherLow.exactRealRate, 5.9);

const fisherHigh = computeFisherRates(80.0, 100.0);
assert.equal(fisherHigh.realRate, -20.0);
assert.equal(fisherHigh.exactRealRate, -10.0);
console.log('[PASS] Rounding, Argentina CountryMapper, Linear & Exact Fisher formulas');

// ---------------------------------------------------------------------------
// RUN 1A: Stage 1 Historical Recovery (1946–1990) -> Razor-Thin Pyrrhic Victory
// ---------------------------------------------------------------------------
let s1 = createInitialState(1, 'historical');
assert.deepEqual(s1.stats, { CT: 52, FS: 50, RO: 48 });
assert.equal(s1.boss.power, 37);
assert.equal(s1.boss.targetP, 16);
assert.equal(s1.boss.maxControlP, 26);

// Check initial ENEMY_CARD_DROP_IN causality & Enemy Next Action preview
assertOk(
  s1.lastEvents.some((e) => e.type === 'ENEMY_CARD_DROP_IN' && e.cardId === 'em_fiscal_deficit'),
  'S1.1 start emits ENEMY_CARD_DROP_IN for em_fiscal_deficit',
);
assert.equal(s1.enemyNextAction.upcomingDropCard?.cardId, 'em_wage_price_spiral');

// S1.1
s1 = playCard(s1, 'ar1_bcra_nationalize');
s1 = playCard(s1, 'gl_deficit_print', {
  enemyTargetId: enemyId(s1, 'em_fiscal_deficit'),
});
s1 = playCard(s1, 'ar1_price_commission');
s1 = endTurn(s1);

const s1t1Snap = s1.historyTrace[1];
assert.equal(s1t1Snap.stats.CT, 15, 'S1.1 snapshot CT');
assert.equal(s1t1Snap.stats.FS, 52, 'S1.1 snapshot FS');
assert.equal(s1t1Snap.stats.RO, 53, 'S1.1 snapshot RO');
assert.equal(s1t1Snap.bossPower, 45, 'S1.1 snapshot Boss P');
assert.equal(s1.boss.power, 59, 'S1.2 start Boss P (+14 scripted)');

// Verify rich end-of-turn causality events (shield block -> HQ hit -> statue transfer)
assertOk(
  s1.lastEvents.some((e) => e.type === 'ENEMY_MINION_ATTACK' && e.phase === 'enemy_minion_attack'),
  'S1.1 endTurn emits ENEMY_MINION_ATTACK',
);
assertOk(
  s1.lastEvents.some((e) => e.type === 'SHIELD_BLOCK' && (e.absorbedAmount ?? 0) > 0),
  'S1.1 endTurn emits SHIELD_BLOCK when Price Board absorbs hits',
);
assertOk(
  s1.lastEvents.some((e) => e.type === 'HQ_HIT' && e.stat === 'CT'),
  'S1.1 endTurn emits HQ_HIT on overflow to Player HQ',
);
assertOk(
  s1.lastEvents.some(
    (e) =>
      e.type === 'HQ_TO_STATUE_TRANSFER' &&
      e.source?.kind === 'player_hq' &&
      e.target?.kind === 'stat_statue' &&
      e.cameraCue === 'statue_closeup',
  ),
  'S1.1 endTurn emits HQ_TO_STATUE_TRANSFER with statue_closeup camera cue',
);
console.log(
  `[PASS] Run 1A S1.1 -> CT=${s1t1Snap.stats.CT}, FS=${s1t1Snap.stats.FS}, RO=${s1t1Snap.stats.RO}, P=${s1t1Snap.bossPower} (causality events verified)`,
);

// S1.2 (Historical Austral Trinity Breach + Rodrigazo kill + URV curse clear)
s1 = playCard(s1, 'ar1_austral_plan');
s1 = playCard(s1, 'ar1_rodrigazo_adjust');
s1 = playCard(s1, 'intl_brazil_urv');
s1 = endTurn(s1);

const s1t2Snap = s1.historyTrace[2];
assert.equal(s1t2Snap.stats.CT, 1, 'S1.2 snapshot CT (hyperinflation razor edge!)');
assert.equal(s1t2Snap.stats.FS, 38, 'S1.2 snapshot FS');
assert.equal(s1t2Snap.stats.RO, 34, 'S1.2 snapshot RO');
assert.equal(s1t2Snap.bossPower, 42, 'S1.2 snapshot Boss P');
assert.equal(s1t2Snap.trinityBreachStreak, 1, 'S1.2 snapshot streak');
console.log(
  `[PASS] Run 1A S1.2 -> CT=${s1t2Snap.stats.CT}, FS=${s1t2Snap.stats.FS}, RO=${s1t2Snap.stats.RO}, P=${s1t2Snap.bossPower}, streak=${s1t2Snap.trinityBreachStreak}`,
);

// S1.3 (Dismantle BCRA Takeover with CB Charter + Plan Bonex + finish Price Spiral)
s1 = playCard(s1, 'ar1_indep_charter_draft');
s1 = playCard(s1, 'ar1_plan_bonex');
s1 = playCard(s1, 'gl_deficit_print', {
  enemyTargetId: enemyId(s1, 'em_wage_price_spiral'),
});
s1 = endTurn(s1);

assert.equal(s1.stats.CT, 3, 'S1.3 CT');
assert.equal(s1.stats.FS, 17, 'S1.3 FS');
assert.equal(s1.stats.RO, 18, 'S1.3 RO');
assert.equal(s1.boss.power, 24, 'S1.3 Boss P (<= 26 maxControlP)');
assert.equal(s1.outcome, 'pyrrhic_victory', 'S1.3 outcome');
console.log(
  `[PASS] Run 1A S1.3 -> CT=${s1.stats.CT}, FS=${s1.stats.FS}, RO=${s1.stats.RO}, P=${s1.boss.power}/${s1.boss.maxControlP}, outcome=${s1.outcome}`,
);

// ---------------------------------------------------------------------------
// RUN 1B: Stage 1 Smart Reform Line (Germany Rentenmark + Tax Bureau + URV) -> Clean Victory!
// ---------------------------------------------------------------------------
let s1Clean = createInitialState(1, 'historical');
s1Clean = playCard(s1Clean, 'intl_germany_rentenmark');
s1Clean = playCard(s1Clean, 'ar1_price_commission');
s1Clean = endTurn(s1Clean);

s1Clean = playCard(s1Clean, 'gl_tax_bureau');
s1Clean = playCard(s1Clean, 'intl_brazil_urv');
s1Clean = playCard(s1Clean, 'ar1_rodrigazo_adjust');
s1Clean = endTurn(s1Clean);

s1Clean = playCard(s1Clean, 'gl_deficit_print', {
  enemyTargetId: enemyId(s1Clean, 'em_fiscal_deficit'),
});
s1Clean = playCard(s1Clean, 'ar1_indep_charter_draft');
s1Clean = playCard(s1Clean, 'ar1_plan_bonex');
s1Clean = endTurn(s1Clean);

assert.equal(s1Clean.stats.CT, 48, 'S1 Reform CT');
assert.equal(s1Clean.stats.FS, 40, 'S1 Reform FS');
assert.equal(s1Clean.stats.RO, 1, 'S1 Reform RO');
assert.equal(s1Clean.boss.power, 15, 'S1 Reform Boss P (<= 16 targetP)');
assert.equal(s1Clean.outcome, 'clean_victory', 'S1 Reform achieves clean_victory');
console.log(
  `[PASS] Run 1B S1 Smart Reform -> CT=${s1Clean.stats.CT}, FS=${s1Clean.stats.FS}, RO=${s1Clean.stats.RO}, P=${s1Clean.boss.power}/${s1Clean.boss.targetP}, outcome=${s1Clean.outcome}`,
);

// ---------------------------------------------------------------------------
// R8 CARRY-OVER FROM RUN 1A -> STAGE 2
// ---------------------------------------------------------------------------
const s2Carried = transitionToStage2(s1, { type: 'carry_over' }, 'historical');
assert.equal(s2Carried.stats.CT, 15, 'Carry-over CT floored at 15');
assert.equal(s2Carried.stats.FS, 17, 'Carry-over FS');
assert.equal(s2Carried.stats.RO, 18, 'Carry-over RO');
assert.equal(s2Carried.playerOngoing.length, 1, 'Carry-over retained regimes (Plan Austral)');
assert.equal(s2Carried.boss.power, 44, 'Carry-over Boss P (40 + ceil((24-16)/2)=4)');
assert.equal(
  s2Carried.drawPile.some((id) => id.startsWith('ar1_')),
  false,
  'No ar1_* cards in Stage 2 drawPile',
);
console.log(
  `[PASS] R8 Carry-Over -> CT=${s2Carried.stats.CT}, FS=${s2Carried.stats.FS}, RO=${s2Carried.stats.RO}, regimes=${s2Carried.playerOngoing.length}, Boss P=${s2Carried.boss.power}`,
);

const s2Reset = transitionToStage2(s1, { type: 'historical_reset' }, 'historical');
assert.deepEqual(s2Reset.stats, { CT: 46, FS: 48, RO: 48 }, 'Historical Reset baseline stats');
assert.equal(s2Reset.boss.power, 40, 'Historical Reset Boss P');
assert.equal(s2Reset.playerOngoing.length, 0, 'Historical Reset clean regimes');

// ---------------------------------------------------------------------------
// RUN 2: Stage 2 Route A (1991–2002 Historical Corralito & Default)
// ---------------------------------------------------------------------------
let s2A = createInitialState(2, 'historical');
assert.deepEqual(s2A.stats, { CT: 46, FS: 48, RO: 48 });
assert.equal(s2A.boss.power, 40);

// Verify Dashed AP Preview on Currency Board BEFORE playing
const cbInst = s2A.hand.find((c) => c.cardId === 'ar2_currency_board')!;
const cbPreview = previewCardPlay(s2A, cbInst.uid);
assert.equal(cbPreview.recommendedChartTab, 'macro_dual');
assertOk(cbPreview.apPreview !== undefined, 'Currency Board preview includes apPreview');
assert.equal(cbPreview.apPreview.projectedStats.CT, 62, 'Projected CT after Currency Board = 62');
assert.equal(cbPreview.apPreview.projectedBossPower, 30, 'Projected Boss P after Currency Board = 30');
assertOk(cbPreview.apPreview.deltas.msShift < 0, 'Currency Board shifts MS left in dashed preview');

// S2.1
s2A = playCard(s2A, 'ar2_currency_board');
assertOk(
  s2A.lastEvents.some((e) => e.type === 'AP_MODEL_COMMITTED' && e.apChartTab === 'macro_dual'),
  'Playing Currency Board emits AP_MODEL_COMMITTED for dashed -> solid transition',
);
s2A = playCard(s2A, 'gl_reserve_pool');
s2A = playCard(s2A, 'ar2_imf_blindaje', {
  shieldTargetId: playerMinion(s2A, 'gl_reserve_pool')?.instanceId,
});
s2A = endTurn(s2A);

const s2t1Snap = s2A.historyTrace[1];
const poolAfterS21 = playerMinion(s2A, 'gl_reserve_pool');
assert.equal(s2t1Snap.stats.CT, 63, 'S2.1 CT');
assert.equal(s2t1Snap.stats.FS, 56, 'S2.1 FS');
assert.equal(s2t1Snap.stats.RO, 16, 'S2.1 RO');
assert.equal(poolAfterS21?.hp, 8, 'S2.1 shield HP');
assert.equal(s2t1Snap.bossPower, 24, 'S2.1 Boss P');
assert.equal(s2A.boss.power, 40, 'S2.2 start Boss P (+16 scripted)');
console.log(
  `[PASS] Run 2 S2.1 -> CT=${s2t1Snap.stats.CT}, FS=${s2t1Snap.stats.FS}, RO=${s2t1Snap.stats.RO}, shield=${poolAfterS21?.hp}, P=${s2t1Snap.bossPower}`,
);

// Snapshot exact S2.2 start state for Route B branch!
const s2BranchStart = s2A;

// S2.2A
s2A = playCard(s2A, 'ar2_patacones');
s2A = playCard(s2A, 'gl_fx_intervene', {
  enemyTargetId: enemyId(s2A, 'em_bank_run_mob'),
  shieldTargetId: playerMinion(s2A, 'gl_reserve_pool')?.instanceId,
});
s2A = playCard(s2A, 'gl_debt_restructure', {
  enemyTargetId: enemyId(s2A, 'em_sovereign_debt'),
});
s2A = endTurn(s2A);

const s2t2ASnap = s2A.historyTrace[2];
assert.equal(s2t2ASnap.stats.CT, 48, 'S2.2A CT');
assert.equal(s2t2ASnap.stats.FS, 9, 'S2.2A FS');
assert.equal(s2t2ASnap.stats.RO, 22, 'S2.2A RO');
assert.equal(playerMinion(s2A, 'gl_reserve_pool'), undefined, 'S2.2A shield dead');
assert.equal(s2t2ASnap.bossPower, 55, 'S2.2A Boss P');
assert.equal(s2t2ASnap.trinityBreachStreak, 1, 'S2.2A streak');
assert.equal(s2A.boss.power, 67, 'S2.3A start Boss P (+12 scripted)');
console.log(
  `[PASS] Run 2 S2.2A -> CT=${s2t2ASnap.stats.CT}, FS=${s2t2ASnap.stats.FS}, RO=${s2t2ASnap.stats.RO}, shield=dead, P=${s2t2ASnap.bossPower}, streak=${s2t2ASnap.trinityBreachStreak}`,
);

// S2.3A (Requires full 4-card emergency sequence: Reserve Pool -> Corralito -> Sovereign Default -> Pesification!)
s2A = playCard(s2A, 'gl_reserve_pool');
const corralitoInst = s2A.hand.find((c) => c.cardId === 'ar2_corralito')!;
const corralitoPreview = previewCardPlay(s2A, corralitoInst.uid, {
  shieldTargetId: playerMinion(s2A, 'gl_reserve_pool')?.instanceId,
});
assert.equal(corralitoPreview.recommendedChartTab, 't_account');
assert.equal(corralitoPreview.apPreview?.deltas.depositsFrozenAfter, true, 'Corralito dashed preview predicts FROZEN T-Account');

s2A = playCard(s2A, 'ar2_corralito', {
  shieldTargetId: playerMinion(s2A, 'gl_reserve_pool')?.instanceId,
});
s2A = playCard(s2A, 'ar2_sovereign_default', {
  enemyTargetId: enemyId(s2A, 'em_sovereign_debt'),
});
s2A = playCard(s2A, 'ar2_pesification_shock');
s2A = endTurn(s2A);

assert.equal(s2A.stats.CT, 8, 'S2.3A CT');
assert.equal(s2A.stats.FS, 1, 'S2.3A FS (knife-edge survival!)');
assert.equal(s2A.stats.RO, 1, 'S2.3A RO (knife-edge survival!)');
assert.equal(s2A.boss.power, 27, 'S2.3A Boss P (exact 27/27 maxControlP)');
assert.equal(s2A.outcome, 'pyrrhic_victory', 'S2.3A outcome');
assert.equal(s2A.macro.tAccount.depositsFrozen, true, 'S2.3A Corralito depositsFrozen');
console.log(
  `[PASS] Run 2 S2.3A -> CT=${s2A.stats.CT}, FS=${s2A.stats.FS}, RO=${s2A.stats.RO}, P=${s2A.boss.power}/${s2A.boss.maxControlP}, outcome=${s2A.outcome}`,
);

// ---------------------------------------------------------------------------
// RUN 3: Stage 2 Route B (Parallel Universe: Chile Float + Sweden Securum + Swiss ELA)
// ---------------------------------------------------------------------------
let s2B = s2BranchStart;

// S2.2B
s2B = playCard(s2B, 'intl_chile_float');
s2B = playCard(s2B, 'intl_sweden_securum');
s2B = playCard(s2B, 'gl_debt_restructure', {
  enemyTargetId: enemyId(s2B, 'em_sovereign_debt'),
});
s2B = endTurn(s2B);

const s2t2BSnap = s2B.historyTrace[2];
const securumAfterS22B = playerMinion(s2B, 'intl_sweden_securum');
assert.equal(s2t2BSnap.stats.CT, 52, 'S2.2B CT');
assert.equal(s2t2BSnap.stats.FS, 70, 'S2.2B FS');
assert.equal(s2t2BSnap.stats.RO, 17, 'S2.2B RO');
assert.equal(playerMinion(s2B, 'gl_reserve_pool'), undefined, 'S2.2B pool absorbed run and died');
assert.equal(securumAfterS22B?.hp, 2, 'S2.2B securum HP');
assert.equal(s2t2BSnap.bossPower, 20, 'S2.2B Boss P');
assert.equal(s2t2BSnap.trinityBreachStreak, 0, 'S2.2B streak');
assert.equal(s2B.routeBranch, 'B', 'S2.3B automatically switched to Route B hand');
console.log(
  `[PASS] Run 3 S2.2B -> CT=${s2t2BSnap.stats.CT}, FS=${s2t2BSnap.stats.FS}, RO=${s2t2BSnap.stats.RO}, securum=${securumAfterS22B?.hp}, P=${s2t2BSnap.bossPower}, streak=${s2t2BSnap.trinityBreachStreak}`,
);

// S2.3B
s2B = playCard(s2B, 'gl_fx_intervene', {
  enemyTargetId: enemyId(s2B, 'em_sovereign_debt'),
  shieldTargetId: securumAfterS22B?.instanceId,
});
s2B = playCard(s2B, 'intl_swiss_ela', {
  enemyTargetId: enemyId(s2B, 'em_bank_run_mob'),
  shieldTargetId: securumAfterS22B?.instanceId,
});
s2B = playCard(s2B, 'gl_rate_hike', {
  enemyTargetId: enemyId(s2B, 'em_bank_run_mob'),
});
s2B = endTurn(s2B);

const securumAfterS23B = playerMinion(s2B, 'intl_sweden_securum');
assert.equal(s2B.stats.CT, 60, 'S2.3B CT');
assert.equal(s2B.stats.FS, 72, 'S2.3B FS');
assert.equal(s2B.stats.RO, 12, 'S2.3B RO');
assert.equal(securumAfterS23B?.hp, 8, 'S2.3B securum HP');
assert.equal(s2B.boss.power, 15, 'S2.3B Boss P (<= 16 targetP)');
assert.equal(s2B.outcome, 'clean_victory', 'S2.3B outcome');
assert.equal(s2B.macro.tAccount.badAssets, 0, 'S2.3B Securum cleared bad assets');
console.log(
  `[PASS] Run 3 S2.3B -> CT=${s2B.stats.CT}, FS=${s2B.stats.FS}, RO=${s2B.stats.RO}, securum=${securumAfterS23B?.hp}, P=${s2B.boss.power}/${s2B.boss.targetP}, outcome=${s2B.outcome} (CPI=${s2B.macro.inflationPct}%)`,
);

console.log('\nALL V3 DETERMINISTIC CAMPAIGN & CONTRACT VERIFICATIONS PASSED 100%!');
