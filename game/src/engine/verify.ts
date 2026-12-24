import {
  ARGENTINA_MAPPER,
  computeFisherRates,
  createInitialState,
  gameReducer,
  getStageConfig,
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
  const found = state.enemyMinions.find((m) => m.cardId === cardId && !m.incapacitated && m.hp > 0);
  assertOk(found, `Expected enemy ${cardId} on board at S${state.stage}.${state.subturn}`);
  return found.instanceId;
}

function playerMinion(state: GameState, cardId: CardId) {
  return state.playerMinions.find((m) => m.cardId === cardId);
}

function endTurn(state: GameState): GameState {
  return gameReducer(state, { type: 'END_TURN' });
}

console.log('=== Policy Card V4 — Deterministic Campaign, Enemy-Dealer & Project Verification ===\n');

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
// RUN 1A: Argentina Stage 1 Historical (BCRA Takeover -> Rodrigazo -> Stalled Austral -> Bonex), four turns
//         -> Razor-Thin Pyrrhic Victory (P=19 <= 26)
// ---------------------------------------------------------------------------
let s1 = createInitialState(1, 'historical');
assert.deepEqual(s1.stats, { CT: 46, FS: 46, RO: 44 });
assert.equal(s1.boss.power, 62);
assert.equal(s1.boss.targetP, 16);
assert.equal(s1.boss.maxControlP, 26);

// Enemy-Dealer Wave 1 spawns 2 enemies and exposes next wave preview (2 enemies)
assert.equal(s1.enemyMinions.length, 2, 'S1.1 spawns 2-enemy wave');
assertOk(
  s1.lastEvents.some((e) => e.type === 'ENEMY_CARD_DROP_IN' && e.cardId === 'em_fiscal_deficit'),
  'S1.1 emits ENEMY_CARD_DROP_IN for em_fiscal_deficit',
);
assertOk(
  s1.lastEvents.some((e) => e.type === 'ENEMY_CARD_DROP_IN' && e.cardId === 'em_credit_downgrade'),
  'S1.1 emits ENEMY_CARD_DROP_IN for em_credit_downgrade',
);
assert.equal(s1.nextEnemyWavePreview.length, 2, 'S1.1 exposes 2-enemy nextEnemyWavePreview');
assert.equal(s1.enemyNextAction.upcomingDropCard?.cardId, 'em_wage_price_spiral');
assert.equal(s1.enemyNextAction.bossAttack.rawDamage, 0, 'Campaign Enemy HQ deals cards, not flat Boss hits');

// S1.1: BCRA Takeover (+4 policy dmg) + Price Board (counter-attack CT shield) + Deficit Print (14 dmg kills Credit Downgrade + 2 overkill splash!)
s1 = playCard(s1, 'ar1_bcra_nationalize');
s1 = playCard(s1, 'ar1_price_commission');
s1 = playCard(s1, 'gl_deficit_print', {
  enemyTargetId: enemyId(s1, 'em_credit_downgrade'),
});
assertOk(
  s1.lastEvents.some((e) => e.type === 'OVERKILL_SPLASH' && e.amount === 2),
  'Overkilling 12 HP Credit Downgrade with 14 dmg emits OVERKILL_SPLASH (2)',
);
assertOk(
  s1.lastEvents.some((e) => e.type === 'DAMAGE_RECLAIMED' && e.stat === 'RO'),
  'Deficit Print emits DAMAGE_RECLAIMED into RO',
);
assert.equal(
  s1.lastEvents.some((e) => e.type === 'POLICY_REFUNDED'),
  false,
  'Kills never emit POLICY_REFUNDED',
);
// Unified 5-slot board: regime and institution share slots 0..4 without overlap
assert.equal(
  new Set([...s1.playerOngoing.map((o) => o.slotIndex), ...s1.playerMinions.map((m) => m.slotIndex)]).size,
  2,
  'Player ongoing and minion occupy distinct unified board slots',
);
s1 = endTurn(s1);

const s1t1Snap = s1.historyTrace[1];
assert.equal(s1t1Snap.bossPower, 49, 'S1.1 snapshot Boss P');
assert.equal(s1.boss.power, 75, 'S1.2 start Boss P (+26 scripted)');
assertOk(
  s1.lastEvents.some((e) => e.type === 'ENEMY_MINION_ATTACK' && e.phase === 'enemy_minion_attack'),
  'S1.1 endTurn emits ENEMY_MINION_ATTACK',
);
assertOk(
  s1.lastEvents.some((e) => e.type === 'SHIELD_BLOCK' && (e.absorbedAmount ?? 0) > 0),
  'S1.1 endTurn emits SHIELD_BLOCK when Price Board absorbs Fiscal Deficit',
);
assertOk(
  s1.lastEvents.some((e) => e.type === 'MINION_RETALIATE' && e.cardId === 'ar1_price_commission'),
  'S1.1 endTurn emits MINION_RETALIATE when Price Board counters attacker',
);
assertOk(
  s1.lastEvents.some((e) => e.type === 'ENEMY_ESCALATED' && e.cardId === 'em_fiscal_deficit'),
  'Surviving Fiscal Deficit escalates at turn end',
);
console.log(
  `[PASS] Run 1A S1.1 -> CT=${s1t1Snap.stats.CT}, FS=${s1t1Snap.stats.FS}, RO=${s1t1Snap.stats.RO}, P=${s1t1Snap.bossPower} (retaliate + overkill + escalation verified)`,
);

// S1.2 (1975-1984): Rodrigazo sweep + Tax Bureau (auto-audit) + Price Control and its curse
s1 = playCard(s1, 'ar1_rodrigazo_adjust');
s1 = playCard(s1, 'gl_tax_bureau');
s1 = playCard(s1, 'gl_price_control', {
  enemyTargetId: enemyId(s1, 'em_sovereign_debt'),
});
s1 = playCard(s1, 'curse_black_fx', {
  enemyTargetId: enemyId(s1, 'em_wage_price_spiral'),
});
s1 = endTurn(s1);

assertOk(
  s1.lastEvents.some((e) => e.type === 'MINION_AUTO_ATTACK' && e.cardId === 'gl_tax_bureau'),
  'S1.2 endTurn emits MINION_AUTO_ATTACK from Tax Bureau',
);

// S1.3 (1985-1988): Plan Austral, stalled by the BCRA Takeover
s1 = playCard(s1, 'ar1_austral_plan');
s1 = playCard(s1, 'gl_fx_intervene', {
  enemyTargetId: enemyId(s1, 'em_fiscal_deficit'),
});
s1 = playCard(s1, 'gl_rate_hike', { targetBoss: true });
s1 = endTurn(s1);
assert.equal(s1.subturn, 4, 'Argentina Stage 1 goes on to a fourth turn');
assert.equal(
  s1.playerOngoing.find((o) => o.cardId === 'ar1_austral_plan')?.projectStalled,
  true,
  'Plan Austral stalls at 0/2 while BCRA Takeover is active',
);
assert.equal(
  s1.playerOngoing.find((o) => o.cardId === 'ar1_austral_plan')?.projectProgress,
  0,
  'Stalled Plan Austral stays at 0/2',
);

// S1.4 (1989-1990): Plan Bonex + Independence Charter, which dismantles the BCRA Takeover
s1 = playCard(s1, 'ar1_plan_bonex');
s1 = playCard(s1, 'ar1_indep_charter_draft');
s1 = endTurn(s1);

assert.equal(s1.boss.power, 19, 'S1.4 Boss P (<= 26 maxControlP)');
assert.equal(s1.outcome, 'pyrrhic_victory', 'S1.4 historical outcome = pyrrhic_victory');
assert.deepEqual(
  s1.historyTrace.map((h) => h.inflationPct),
  getStageConfig(1).historicalInflationRef,
  'The Stage 1 reference line is the inflation of this route',
);
assert.equal(s1.victoryReason, 'NARROW_SURVIVAL');
assertOk(s1.stats.CT > 0 && s1.stats.FS > 0 && s1.stats.RO > 0, 'All three vital statues survived > 0');
console.log(
  `[PASS] Run 1A S1.4 -> CT=${s1.stats.CT}, FS=${s1.stats.FS}, RO=${s1.stats.RO}, P=${s1.boss.power}/${s1.boss.maxControlP}, outcome=${s1.outcome}`,
);

// ---------------------------------------------------------------------------
// RUN 1B: Argentina Stage 1 Reform Line (2-Step Rentenmark 2/2 + Tax Bureau + URV) -> Clean Victory!
// ---------------------------------------------------------------------------
let s1Clean = createInitialState(1, 'historical');
s1Clean = playCard(s1Clean, 'ar1_price_commission');
s1Clean = playCard(s1Clean, 'intl_germany_rentenmark');
s1Clean = playCard(s1Clean, 'gl_deficit_print', {
  enemyTargetId: enemyId(s1Clean, 'em_credit_downgrade'),
});
s1Clean = endTurn(s1Clean);
assert.equal(
  s1Clean.playerOngoing.find((o) => o.cardId === 'intl_germany_rentenmark')?.projectProgress,
  1,
  'Rentenmark advances to 1/2 after Turn 1',
);

s1Clean = playCard(s1Clean, 'ar1_rodrigazo_adjust');
s1Clean = playCard(s1Clean, 'gl_debt_restructure', {
  enemyTargetId: enemyId(s1Clean, 'em_sovereign_debt'),
});
s1Clean = endTurn(s1Clean);
assertOk(
  s1Clean.lastEvents.some((e) => e.type === 'PROJECT_COMPLETED' && e.cardId === 'intl_germany_rentenmark'),
  'Rentenmark reaches 2/2 and emits PROJECT_COMPLETED on Turn 2 end',
);

s1Clean = playCard(s1Clean, 'ar1_austral_plan');
s1Clean = playCard(s1Clean, 'gl_fx_intervene', {
  enemyTargetId: enemyId(s1Clean, 'em_fiscal_deficit'),
});
s1Clean = playCard(s1Clean, 'gl_rate_hike', {
  enemyTargetId: enemyId(s1Clean, 'em_fiscal_deficit'),
});
s1Clean = endTurn(s1Clean);
assert.equal(
  s1Clean.playerOngoing.find((o) => o.cardId === 'ar1_austral_plan')?.projectProgress,
  1,
  'Unstalled Plan Austral advances to 1/2 when BCRA Takeover is absent',
);

s1Clean = playCard(s1Clean, 'ar1_plan_bonex');
s1Clean = playCard(s1Clean, 'gl_deficit_print', {
  enemyTargetId: enemyId(s1Clean, 'em_parallel_dollar'),
});
s1Clean = endTurn(s1Clean);

assertOk(s1Clean.boss.power <= s1Clean.boss.targetP, `S1 Reform Boss P (${s1Clean.boss.power}) <= ${s1Clean.boss.targetP}`);
assert.equal(s1Clean.outcome, 'clean_victory', 'S1 Reform achieves clean_victory');
console.log(
  `[PASS] Run 1B S1 Smart Reform (Rentenmark 2/2) -> CT=${s1Clean.stats.CT}, FS=${s1Clean.stats.FS}, RO=${s1Clean.stats.RO}, P=${s1Clean.boss.power}/${s1Clean.boss.targetP}, outcome=${s1Clean.outcome}`,
);

// ---------------------------------------------------------------------------
// RUN 1C: Early Crisis Shatter (P = 0 on Turn 2! Zimbabwe S1) -> CRISIS_SHATTERED!
// ---------------------------------------------------------------------------
let zwShatter = createInitialState(1, 'historical', 42, 'zimbabwe');
zwShatter = playCard(zwShatter, 'gl_fiscal_austerity', {
  enemyTargetId: enemyId(zwShatter, 'em_fiscal_deficit'),
});
zwShatter = playCard(zwShatter, 'gl_fx_intervene', {
  enemyTargetId: enemyId(zwShatter, 'em_fiscal_deficit'),
});
zwShatter = playCard(zwShatter, 'gl_deficit_print', {
  enemyTargetId: enemyId(zwShatter, 'em_shadow_mint'),
});
zwShatter = playCard(zwShatter, 'gl_tax_bureau');
zwShatter = endTurn(zwShatter);

zwShatter = playCard(zwShatter, 'gl_debt_restructure', {
  enemyTargetId: enemyId(zwShatter, 'em_vulture_fund'),
});
zwShatter = playCard(zwShatter, 'gl_fx_intervene', {
  enemyTargetId: enemyId(zwShatter, 'em_parallel_dollar'),
});
zwShatter = playCard(zwShatter, 'gl_rate_hike', {
  enemyTargetId: enemyId(zwShatter, 'em_parallel_dollar'),
});
assert.equal(zwShatter.outcome, 'clean_victory', 'Early P=0 shatter ends immediately in clean_victory');
assert.equal(zwShatter.victoryReason, 'CRISIS_SHATTERED', 'victoryReason is CRISIS_SHATTERED');
assert.equal(zwShatter.boss.power, 0, 'Boss P clamped to 0');
assert.equal(zwShatter.subturn, 2, 'Won early on Turn 2 of 4');
assertOk(
  zwShatter.lastEvents.some((e) => e.type === 'BOSS_SHATTERED' && e.victoryReason === 'CRISIS_SHATTERED'),
  'BOSS_SHATTERED event emitted on P=0 early victory',
);
console.log(
  `[PASS] Run 1C Early Victory (ZW S1 Turn 2) -> P=${zwShatter.boss.power}, outcome=${zwShatter.outcome}, victoryReason=${zwShatter.victoryReason}`,
);

// ---------------------------------------------------------------------------
// R8 CARRY-OVER & HISTORICAL RESET FROM RUN 1A -> STAGE 2
// ---------------------------------------------------------------------------
const s2Carried = transitionToStage2(s1, { type: 'carry_over' }, 'historical');
assert.equal(s2Carried.playerOngoing.length, 1, 'Carry-over retained Plan Austral (BCRA Takeover was dismantled)');
assert.equal(
  s2Carried.boss.power,
  56 + Math.ceil((s1.boss.power - s1.boss.targetP) / 2),
  'Carry-over Boss P penalty computed accurately',
);
assert.equal(
  s2Carried.drawPile.some((id) => id.startsWith('ar1_')),
  false,
  'No ar1_* cards in Stage 2 drawPile',
);
console.log(
  `[PASS] R8 Carry-Over -> CT=${s2Carried.stats.CT}, FS=${s2Carried.stats.FS}, RO=${s2Carried.stats.RO}, regimes=${s2Carried.playerOngoing.length}, Boss P=${s2Carried.boss.power}`,
);

const s2Reset = transitionToStage2(s1, { type: 'historical_reset' }, 'historical');
assert.deepEqual(s2Reset.stats, { CT: 44, FS: 44, RO: 44 }, 'Historical Reset baseline stats');
assert.equal(s2Reset.boss.power, 56, 'Historical Reset Boss P');
assert.equal(s2Reset.playerOngoing.length, 0, 'Historical Reset clean regimes');

// ---------------------------------------------------------------------------
// RUN 2: Stage 2 Route A (Currency Board 2/2 -> Corralito + Default + Pesification)
// ---------------------------------------------------------------------------
let s2A = createInitialState(2, 'historical');
assert.deepEqual(s2A.stats, { CT: 44, FS: 44, RO: 44 });
assert.equal(s2A.boss.power, 56);

const cbInst = s2A.hand.find((c) => c.cardId === 'ar2_currency_board')!;
const cbPreview = previewCardPlay(s2A, cbInst.uid);
assert.equal(cbPreview.recommendedChartTab, 'macro_dual');
assertOk(cbPreview.apPreview !== undefined, 'Currency Board preview includes apPreview');
assert.equal(cbPreview.apPreview.projectedStats.RO, 38, 'Projected RO after Currency Board cost (-6) = 38');
assertOk(cbPreview.apPreview.deltas.msShift < 0, 'Currency Board shifts MS left in dashed preview');

// S2.1
s2A = playCard(s2A, 'ar2_currency_board');
assertOk(
  s2A.lastEvents.some((e) => e.type === 'AP_MODEL_COMMITTED' && e.apChartTab === 'macro_dual'),
  'Playing Currency Board emits AP_MODEL_COMMITTED',
);
s2A = playCard(s2A, 'gl_reserve_pool');
s2A = endTurn(s2A);

// S2.2A (1995-2000: Blindaje loan; Currency Board reaches 2/2 Hard-Peg Anchor at Turn 2 end!)
const poolHp = playerMinion(s2A, 'gl_reserve_pool')!.hp;
s2A = playCard(s2A, 'ar2_imf_blindaje', {
  shieldTargetId: playerMinion(s2A, 'gl_reserve_pool')?.instanceId,
});
assert.equal(playerMinion(s2A, 'gl_reserve_pool')?.hp, poolHp + 14, 'Blindaje adds 14 to the Reserve Pool');
s2A = playCard(s2A, 'gl_debt_restructure', {
  enemyTargetId: enemyId(s2A, 'em_fiscal_deficit'),
});
s2A = endTurn(s2A);
assertOk(
  s2A.lastEvents.some((e) => e.type === 'PROJECT_COMPLETED' && e.cardId === 'ar2_currency_board'),
  'Currency Board completes 2/2 Hard-Peg Anchor on Turn 2 end',
);

// S2.3A (2001: Patacones + Debt Swap)
s2A = playCard(s2A, 'ar2_patacones');
s2A = playCard(s2A, 'gl_debt_restructure', {
  enemyTargetId: enemyId(s2A, 'em_bank_run_mob'),
});
s2A = endTurn(s2A);

// S2.4A (Corralito + Sovereign Default + Pesification Shock)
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
  enemyTargetId: enemyId(s2A, 'em_vulture_fund'),
});
s2A = playCard(s2A, 'ar2_pesification_shock');
s2A = endTurn(s2A);

assertOk(s2A.outcome.endsWith('victory'), `S2.4A victory (got ${s2A.outcome})`);
assert.deepEqual(
  s2A.historyTrace.map((h) => h.inflationPct),
  getStageConfig(2).historicalInflationRef,
  'The Stage 2 reference line is the inflation of this route',
);
assert.equal(s2A.macro.tAccount.depositsFrozen, true, 'S2.4A Corralito depositsFrozen');
assertOk(s2A.stats.CT > 0 && s2A.stats.FS > 0 && s2A.stats.RO > 0, 'All stats > 0');
console.log(
  `[PASS] Run 2 S2.4A -> CT=${s2A.stats.CT}, FS=${s2A.stats.FS}, RO=${s2A.stats.RO}, P=${s2A.boss.power}/${s2A.boss.maxControlP}, outcome=${s2A.outcome}`,
);

// ---------------------------------------------------------------------------
// RUN 3: Stage 2 Route B (Parallel Universe: Chile Float 2/2 + Sweden Securum + Swiss ELA)
// ---------------------------------------------------------------------------
let s2B = createInitialState(2, 'historical');
s2B = playCard(s2B, 'gl_reserve_pool');
s2B = playCard(s2B, 'gl_deficit_print', {
  enemyTargetId: enemyId(s2B, 'em_sovereign_debt'),
});
s2B = playCard(s2B, 'ar2_currency_board');
s2B = playCard(s2B, 'intl_brazil_urv');
s2B = endTurn(s2B);

// S2.2B: Blindaje loan + Debt Swap on the deficit
s2B = playCard(s2B, 'ar2_imf_blindaje', {
  shieldTargetId: playerMinion(s2B, 'gl_reserve_pool')?.instanceId,
});
s2B = playCard(s2B, 'gl_debt_restructure', {
  enemyTargetId: enemyId(s2B, 'em_fiscal_deficit'),
});
s2B = endTurn(s2B);

// S2.3B: Chile Float replaces Currency Board (+1 step -> 1/2 -> completes 2/2 Orderly Float on same turn end!)
s2B = playCard(s2B, 'intl_chile_float');
assert.equal(
  s2B.playerOngoing.find((o) => o.cardId === 'intl_chile_float')?.projectProgress,
  1,
  'Chile Float starts at 1/2 when replacing fixed peg',
);
s2B = playCard(s2B, 'intl_sweden_securum');
s2B = playCard(s2B, 'gl_fx_intervene', {
  enemyTargetId: enemyId(s2B, 'em_credit_downgrade'),
  shieldTargetId: playerMinion(s2B, 'intl_sweden_securum')?.instanceId,
});
s2B = playCard(s2B, 'gl_debt_restructure', {
  enemyTargetId: enemyId(s2B, 'em_bank_run_mob'),
});
s2B = endTurn(s2B);

assertOk(
  s2B.lastEvents.some((e) => e.type === 'PROJECT_COMPLETED' && e.cardId === 'intl_chile_float'),
  'Chile Float reaches 2/2 Orderly Float at Turn 3 end',
);
assert.equal(s2B.routeBranch, 'B', 'S2.4B automatically switched to Route B hand');

// S2.4B: Debt Swap on Vulture Fund + Rate Hike on FX Attack + SNB Backstop on the contagion core
s2B = playCard(s2B, 'gl_debt_restructure', {
  enemyTargetId: enemyId(s2B, 'em_vulture_fund'),
});
s2B = playCard(s2B, 'gl_rate_hike', {
  enemyTargetId: enemyId(s2B, 'em_speculative_attack'),
});
s2B = playCard(s2B, 'intl_swiss_ela', {
  enemyTargetId: enemyId(s2B, 'em_contagion_core'),
});
s2B = endTurn(s2B);

assertOk(s2B.boss.power <= s2B.boss.targetP, `S2.4B Boss P (${s2B.boss.power}) <= ${s2B.boss.targetP}`);
assert.equal(s2B.outcome, 'clean_victory', 'S2.4B outcome = clean_victory');
assert.equal(s2B.macro.tAccount.badAssets, 0, 'S2.4B Securum cleared bad assets');
assert.equal(s2B.macro.tAccount.depositsFrozen, false, 'S2.4B avoided deposit freeze');
console.log(
  `[PASS] Run 3 S2.4B -> CT=${s2B.stats.CT}, FS=${s2B.stats.FS}, RO=${s2B.stats.RO}, P=${s2B.boss.power}/${s2B.boss.targetP}, outcome=${s2B.outcome} (CPI=${s2B.macro.inflationPct}%)`,
);

console.log('\nALL V4 DETERMINISTIC CAMPAIGN & CONTRACT VERIFICATIONS PASSED 100%!');
