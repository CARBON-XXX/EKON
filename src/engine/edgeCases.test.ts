import {
  ALL_CATALOG_CARD_IDS,
  createInitialState,
  gameReducer,
  injectCurseToHandOrDeck,
  validatePlayCard,
} from './index';
import type { CatalogCardId, GameState } from './types';

function assertEqual<T>(actual: T, expected: T, label?: string): void {
  if (actual !== expected) {
    throw new Error(
      `Assertion failed${label ? ` (${label})` : ''}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}

function assertStrictEqual<T>(actual: T, expected: T, label?: string): void {
  if (actual !== expected) {
    throw new Error(`Assertion failed${label ? ` (${label})` : ''}: strict equality failed`);
  }
}

const assert = {
  equal: assertEqual,
  strictEqual: assertStrictEqual,
};

function addCardToHand(state: GameState, cardId: CatalogCardId): { state: GameState; uid: string } {
  const uid = `test_card_${state.uidCounter + 1}`;
  return {
    uid,
    state: {
      ...state,
      uidCounter: state.uidCounter + 1,
      hand: [...state.hand, { uid, cardId }],
    },
  };
}

console.log('=== Policy Card V3 Engine — 8 Boundary & Edge-Case Tests ===\n');

// Sanity: exact 36-card catalog
assert.equal(ALL_CATALOG_CARD_IDS.length, 36, 'Catalog must contain exactly 36 cards');
console.log('[PASS] Catalog size = 36 stratified cards');

// ---------------------------------------------------------------------------
// Edge Case 1: Anti-Suicide Lock (conventional card blocked if stat - cost <= 0)
// ---------------------------------------------------------------------------
{
  let st = createInitialState(1, 'historical');
  st = { ...st, stats: { CT: 12, FS: 50, RO: 50 } };
  const deficitPrint = st.hand.find((c) => c.cardId === 'gl_deficit_print')!;
  const val = validatePlayCard(st, deficitPrint.uid);
  assert.equal(val.playable, false, 'Cost 12 on CT=12 must be blocked');
  assert.equal(val.reason, 'INSUFFICIENT_STAT');

  const unchanged = gameReducer(st, { type: 'PLAY_CARD', cardUid: deficitPrint.uid });
  assert.strictEqual(unchanged, st, 'Blocked anti-suicide card must be a no-op');

  // With CT=13, cost 12 leaves CT=1 (>0) -> allowed!
  st = { ...st, stats: { CT: 13, FS: 50, RO: 50 } };
  const valOk = validatePlayCard(st, deficitPrint.uid);
  assert.equal(valOk.playable, true, 'Cost 12 on CT=13 must be allowed');
  console.log('[PASS] Edge Case 1: Anti-suicide lock blocks stat - cost <= 0 and allows > 0');
}

// ---------------------------------------------------------------------------
// Edge Case 2: isShock Card Clamps Stat to Math.max(1, stat - cost)
// ---------------------------------------------------------------------------
{
  let st = createInitialState(1, 'historical');
  st = { ...st, stats: { CT: 5, FS: 50, RO: 50 } };
  const added = addCardToHand(st, 'ar1_rodrigazo_adjust'); // isShock: true, cost CT -12
  st = added.state;

  const val = validatePlayCard(st, added.uid);
  assert.equal(val.playable, true, 'isShock card must remain playable even when cost >= stat');
  assert.equal(val.afterStats.CT, 1, 'Preview CT must clamp to 1');

  const next = gameReducer(st, { type: 'PLAY_CARD', cardUid: added.uid });
  assert.equal(next.stats.CT, 1, 'Actual CT after isShock payment must clamp to 1');
  assert.equal(next.stats.FS, 60, 'FS +10 applied');
  assert.equal(next.stats.RO, 42, 'RO -8 applied');
  console.log('[PASS] Edge Case 2: isShock card bypasses anti-suicide and clamps cost stat to 1');
}

// ---------------------------------------------------------------------------
// Edge Case 3: Over-Shielding Allowed (hp > baseMaxHp never clamped)
// ---------------------------------------------------------------------------
{
  let st = createInitialState(2, 'historical');
  const poolCard = st.hand.find((c) => c.cardId === 'gl_reserve_pool')!;
  const blindajeCard = st.hand.find((c) => c.cardId === 'ar2_imf_blindaje')!;

  st = gameReducer(st, { type: 'PLAY_CARD', cardUid: poolCard.uid });
  const pool = st.playerMinions.find((m) => m.cardId === 'gl_reserve_pool')!;
  assert.equal(pool.hp, 20);
  assert.equal(pool.baseMaxHp, 20);

  st = gameReducer(st, {
    type: 'PLAY_CARD',
    cardUid: blindajeCard.uid,
    targets: { shieldTargetId: pool.instanceId },
  });
  const boostedPool = st.playerMinions.find((m) => m.cardId === 'gl_reserve_pool')!;
  assert.equal(boostedPool.hp, 30, 'Over-shield must reach 30 > baseMaxHp(20)');
  assert.equal(boostedPool.baseMaxHp, 20, 'baseMaxHp stays 20');
  console.log('[PASS] Edge Case 3: Over-shielding cleanly allows hp (30) > baseMaxHp (20)');
}

// ---------------------------------------------------------------------------
// Edge Case 4: tauntBoss Blocks Direct Boss Hits ONLY, NOT Other Enemy Minions
// ---------------------------------------------------------------------------
{
  let st = createInitialState(2, 'historical');
  st = {
    ...st,
    enemyMinions: [
      ...st.enemyMinions,
      {
        instanceId: 'em_extra_mob',
        cardId: 'em_bank_run_mob',
        side: 'enemy',
        name: { en: 'Bank Run', zh: '银行挤兑' },
        hp: 16,
        baseMaxHp: 16,
        tags: ['bank_run'],
        slotIndex: 1,
      },
    ],
  };

  const added = addCardToHand(st, 'gl_rate_hike');
  st = added.state;

  const bossVal = validatePlayCard(st, added.uid, { targetBoss: true });
  assert.equal(bossVal.playable, false);
  assert.equal(bossVal.reason, 'TAUNT_BLOCKS_BOSS');
  assert.equal(bossVal.canTargetBoss, false);

  const minionVal = validatePlayCard(st, added.uid, { enemyTargetId: 'em_extra_mob' });
  assert.equal(minionVal.playable, true);

  const afterHit = gameReducer(st, {
    type: 'PLAY_CARD',
    cardUid: added.uid,
    targets: { enemyTargetId: 'em_extra_mob' },
  });
  const damagedMob = afterHit.enemyMinions.find((m) => m.instanceId === 'em_extra_mob')!;
  assert.equal(damagedMob.hp, 6, 'Non-taunt enemy took 10 dmg even with tauntBoss enemy present');

  const noTaunt = {
    ...st,
    enemyMinions: st.enemyMinions.filter((m) => !m.tauntBoss),
  };
  const bossValClear = validatePlayCard(noTaunt, added.uid, { targetBoss: true });
  assert.equal(bossValClear.playable, true);
  assert.equal(bossValClear.canTargetBoss, true);
  const afterBossHit = gameReducer(noTaunt, {
    type: 'PLAY_CARD',
    cardUid: added.uid,
    targets: { targetBoss: true },
  });
  assert.equal(afterBossHit.boss.power, noTaunt.boss.power - 6, 'Boss took -6 P once taunt cleared');
  console.log('[PASS] Edge Case 4: tauntBoss blocks direct Boss hits only, allows targeting other minions');
}

// ---------------------------------------------------------------------------
// Edge Case 5: Full-Hand (5/5) Curse Injection Goes to TOP of drawPile
// ---------------------------------------------------------------------------
{
  const st = createInitialState(2, 'historical');
  assert.equal(st.hand.length, 5, 'Initial hand is full (5/5)');
  const prevTop = st.drawPile[0];

  const placement = injectCurseToHandOrDeck(st, 'curse_patacon');
  assert.equal(placement, 'draw_top', 'Full hand must place curse on top of drawPile');
  assert.equal(st.hand.length, 5, 'Hand stays at 5');
  assert.equal(st.drawPile[0], 'curse_patacon', 'Curse placed at drawPile[0] (top of deck)');
  assert.equal(st.drawPile[1], prevTop, 'Previous top card shifted to index 1');

  st.hand.pop();
  const placement2 = injectCurseToHandOrDeck(st, 'curse_capital_flight');
  assert.equal(placement2, 'hand');
  assert.equal(st.hand[st.hand.length - 1].cardId, 'curse_capital_flight');
  console.log('[PASS] Edge Case 5: Full-hand curse injection unshifts onto drawPile[0]');
}

// ---------------------------------------------------------------------------
// Edge Case 6: Impossible Trinity Level 3 Shatter (streak >= 3)
// ---------------------------------------------------------------------------
{
  let st = createInitialState(2, 'historical');
  const cb = st.hand.find((c) => c.cardId === 'ar2_currency_board')!;
  st = gameReducer(st, { type: 'PLAY_CARD', cardUid: cb.uid });
  st = {
    ...st,
    stats: { CT: 80, FS: 80, RO: 80 },
    boss: { ...st.boss, power: 10 },
    hand: [],
    enemyMinions: [],
    trinity: { fixedFX: true, freeCapital: true, independentMP: true },
    trinityBreachStreak: 2,
  };

  // End Turn triggers:
  // Step 4a: ar2_currency_board -> CT +6 (86), RO -6 (74)
  // Step 4c: Boss attack -> round(0.48 * 10) = 5 -> FS 80 - 5 = 75
  // Step 4d: streak 2 -> 3 (TRINITY SHATTER):
  //   FS -= 24 (51), CT -= 18 (68), Boss +16 P (26), destroys ar2_currency_board,
  //   fixedFX = false, streak = 0, emits TRINITY_SHATTER!
  const next = gameReducer(st, { type: 'END_TURN' });
  const snap = next.historyTrace[next.historyTrace.length - 1];
  assert.equal(snap.stats.CT, 68, 'L3 Shatter CT = 80 + 6 - 18 = 68');
  assert.equal(snap.stats.FS, 51, 'L3 Shatter FS = 80 - 5 - 24 = 51');
  assert.equal(snap.stats.RO, 74, 'L3 Shatter RO = 80 - 6 = 74');
  assert.equal(snap.bossPower, 26, 'L3 Shatter Boss P = 10 + 16 = 26');
  assert.equal(next.trinity.fixedFX, false, 'L3 Shatter sets fixedFX = false');
  assert.equal(next.trinityBreachStreak, 0, 'L3 Shatter resets streak = 0');
  assert.equal(
    next.playerOngoing.some((o) => o.cardId === 'ar2_currency_board'),
    false,
    'L3 Shatter forcibly destroyed fixedFX ongoing card',
  );
  assert.equal(
    next.lastEvents.some((e) => e.type === 'TRINITY_SHATTER'),
    true,
    'L3 Shatter emitted TRINITY_SHATTER event',
  );
  console.log('[PASS] Edge Case 6: Impossible Trinity Level 3 Shatter destroys peg, applies -24 FS / -18 CT / +16 P, resets streak');
}

// ---------------------------------------------------------------------------
// Edge Case 7: Per-Subturn Quotas (1 Minion / 3 Policies incl. Curse Purge) & 3-Slot Regime Replace
// ---------------------------------------------------------------------------
{
  let st = createInitialState(1, 'historical');
  st = { ...st, stats: { CT: 90, FS: 90, RO: 90 } };

  const m1 = addCardToHand(st, 'gl_reserve_pool');
  st = m1.state;
  const m2 = addCardToHand(st, 'gl_tax_bureau');
  st = m2.state;

  st = gameReducer(st, { type: 'PLAY_CARD', cardUid: m1.uid });
  assert.equal(st.minionPlaysLeft, 0);
  const m2Val = validatePlayCard(st, m2.uid);
  assert.equal(m2Val.playable, false);
  assert.equal(m2Val.reason, 'NO_MINION_QUOTA');

  const r1 = addCardToHand(st, 'ar1_bcra_nationalize');
  st = r1.state;
  const r2 = addCardToHand(st, 'gl_capital_control');
  st = r2.state;
  const r3 = addCardToHand(st, 'ar2_currency_board');
  st = r3.state;

  st = gameReducer(st, { type: 'PLAY_CARD', cardUid: r1.uid });
  st = gameReducer(st, { type: 'PLAY_CARD', cardUid: r2.uid });
  st = gameReducer(st, { type: 'PLAY_CARD', cardUid: r3.uid });
  assert.equal(st.playerOngoing.length, 3, '3 ongoing regimes installed');
  assert.equal(st.policyPlaysLeft, 0, '3 policy plays exhausted');

  const extraCurse = addCardToHand(st, 'curse_patacon');
  st = extraCurse.state;
  assert.equal(validatePlayCard(st, extraCurse.uid).reason, 'NO_POLICY_QUOTA');

  st = { ...st, policyPlaysLeft: 3 };

  const r4 = addCardToHand(st, 'ar1_austral_plan');
  st = r4.state;
  const r4NoTarget = validatePlayCard(st, r4.uid);
  assert.equal(r4NoTarget.playable, false);
  assert.equal(r4NoTarget.needsRegimeReplace, true);
  assert.equal(r4NoTarget.reason, 'NEEDS_REGIME_REPLACEMENT');

  const chile = addCardToHand(st, 'intl_chile_float');
  st = chile.state;
  const chileVal = validatePlayCard(st, chile.uid);
  assert.equal(chileVal.playable, true, 'intl_chile_float auto-replaces fixed_fx even at 3/3 slots');
  assert.equal(chileVal.needsRegimeReplace, false);

  st = gameReducer(st, { type: 'PLAY_CARD', cardUid: chile.uid });
  assert.equal(st.playerOngoing.length, 3);
  assert.equal(
    st.playerOngoing.some((o) => o.cardId === 'ar2_currency_board'),
    false,
    'ar2_currency_board auto-replaced',
  );
  assert.equal(
    st.playerOngoing.some((o) => o.cardId === 'intl_chile_float'),
    true,
    'intl_chile_float installed',
  );

  const capCtrl = st.playerOngoing.find((o) => o.cardId === 'gl_capital_control')!;
  const r4WithTarget = validatePlayCard(st, r4.uid, {
    replaceOngoingInstanceId: capCtrl.instanceId,
  });
  assert.equal(r4WithTarget.playable, true);
  st = gameReducer(st, {
    type: 'PLAY_CARD',
    cardUid: r4.uid,
    targets: { replaceOngoingInstanceId: capCtrl.instanceId },
  });
  assert.equal(
    st.playerOngoing.some((o) => o.cardId === 'gl_capital_control'),
    false,
  );
  assert.equal(
    st.playerOngoing.some((o) => o.cardId === 'ar1_austral_plan'),
    true,
  );

  const policyBeforePurge = st.policyPlaysLeft;
  st = gameReducer(st, { type: 'PLAY_CARD', cardUid: extraCurse.uid });
  assert.equal(st.policyPlaysLeft, policyBeforePurge - 1, 'Curse purge uses 1 policy play');
  assert.equal(st.exhaustPile.includes('curse_patacon'), true, 'Purged curse exhausted');

  console.log('[PASS] Edge Case 7: Quotas (1 minion / 3 policies incl. curse purge) & 3-slot regime replace (manual + auto)');
}

// ---------------------------------------------------------------------------
// Edge Case 8: True Failure on Crisis Loss-of-Control (Boss P > maxControlP on Turn 3!)
// ---------------------------------------------------------------------------
{
  let st = createInitialState(1, 'historical');
  st = {
    ...st,
    subturn: 3,
    stats: { CT: 70, FS: 70, RO: 70 },
    boss: { ...st.boss, power: 35 }, // > maxControlP (26)
    hand: [],
    enemyMinions: [],
  };
  const ended = gameReducer(st, { type: 'END_TURN' });
  assert.equal(ended.outcome, 'defeat', 'Boss P > maxControlP at Subturn 3 must trigger DEFEAT even with high stats');
  assert.equal(ended.defeatReason, 'CRISIS_UNCONTROLLED', 'defeatReason must be CRISIS_UNCONTROLLED');
  assert.equal(
    ended.lastEvents.some(
      (e) => e.type === 'OUTCOME_REACHED' && e.outcome === 'defeat' && e.defeatReason === 'CRISIS_UNCONTROLLED',
    ),
    true,
    'OUTCOME_REACHED carries CRISIS_UNCONTROLLED defeatReason',
  );
  console.log('[PASS] Edge Case 8: Crisis Loss-of-Control triggers true DEFEAT (CRISIS_UNCONTROLLED) when Boss P > maxControlP');
}

// ---------------------------------------------------------------------------
// Extra Regression Checks: Random/Free Mode Milestone, Tutorial Mode & Demo Jump
// ---------------------------------------------------------------------------
{
  const randS1 = createInitialState(1, 'random', 42);
  assert.equal(randS1.hand.length, 5, 'Random Mode deals 5 cards');
  assert.equal(
    randS1.hand.some((c) => c.cardId === 'ar1_bcra_nationalize'),
    true,
    'Random Mode guarantees S1.1 milestone card ★',
  );

  const tutS1 = createInitialState(1, 'tutorial');
  assert.equal(tutS1.tutorialHint?.subturn, 1, 'Tutorial Mode provides subturn 1 hint');

  const jumpS23A = gameReducer(randS1, {
    type: 'JUMP_DEMO_POINT',
    stage: 2,
    subturn: 3,
    route: 'A',
  });
  assert.equal(jumpS23A.stage, 2);
  assert.equal(jumpS23A.subturn, 3);
  assert.equal(jumpS23A.stats.CT, 48);
  assert.equal(jumpS23A.stats.FS, 9);
  assert.equal(jumpS23A.stats.RO, 22);
  assert.equal(jumpS23A.hand.some((c) => c.cardId === 'ar2_corralito'), true);

  const jumpS23B = gameReducer(randS1, {
    type: 'JUMP_DEMO_POINT',
    stage: 2,
    subturn: 3,
    route: 'B',
  });
  assert.equal(jumpS23B.stage, 2);
  assert.equal(jumpS23B.subturn, 3);
  assert.equal(jumpS23B.routeBranch, 'B');
  assert.equal(jumpS23B.stats.CT, 52);
  assert.equal(jumpS23B.stats.FS, 70);
  assert.equal(jumpS23B.hand.some((c) => c.cardId === 'intl_swiss_ela'), true);

  console.log('[PASS] Extra Checks: Random/Tutorial modes & Demo Jump S2.3 Route A/B');
}

console.log('\nALL 8 BOUNDARY & EDGE-CASE TESTS PASSED 100%!');
