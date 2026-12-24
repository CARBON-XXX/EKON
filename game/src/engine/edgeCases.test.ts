import {
  ALL_CATALOG_CARD_IDS,
  CARD_CATALOG,
  buildDemoJumpState,
  createInitialState,
  gameReducer,
  getStageConfig,
  hasEnemyTaunt,
  injectCurseToHandOrDeck,
  validatePlayCard,
} from './index';
import { compileChoreographyBeats } from '../sequencer/beatCompiler';
import { practiceDesk } from '../data/practiceDesk';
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

function assertOk(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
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

console.log('=== Policy Card V4 Engine — Boundary, Combat, Undo, Project & Liquidation Tests ===\n');

// Sanity: exact 44-card catalog (27 player + 14 enemy + 3 curses) + 1 token = 45 cards
assert.equal(ALL_CATALOG_CARD_IDS.length, 44, 'Catalog must contain exactly 44 cards');
const enemyCatalogCount = ALL_CATALOG_CARD_IDS.filter(
  (id) => CARD_CATALOG[id].category === 'enemy_minion',
).length;
const curseCatalogCount = ALL_CATALOG_CARD_IDS.filter(
  (id) => CARD_CATALOG[id].category === 'curse',
).length;
const playerCatalogCount = ALL_CATALOG_CARD_IDS.length - enemyCatalogCount - curseCatalogCount;
assert.equal(playerCatalogCount, 27, '27 refactored player cards');
assert.equal(enemyCatalogCount, 14, '14 enemy cards (12 main + 2 spawned tokens)');
assert.equal(curseCatalogCount, 3, '3 hold-penalty curses');
console.log('[PASS] Catalog size = 44 stratified cards (27 player + 14 enemy + 3 curses)');

// ---------------------------------------------------------------------------
// Edge Case 1: Anti-Suicide Lock (conventional card blocked if stat - cost <= 0)
// ---------------------------------------------------------------------------
{
  let st = createInitialState(1, 'historical');
  st = { ...st, stats: { CT: 8, FS: 50, RO: 50 } };
  const deficitPrint = st.hand.find((c) => c.cardId === 'gl_deficit_print')!; // cost CT: 8
  const val = validatePlayCard(st, deficitPrint.uid);
  assert.equal(val.playable, false, 'Cost 8 on CT=8 must be blocked');
  assert.equal(val.reason, 'INSUFFICIENT_STAT');

  const unchanged = gameReducer(st, { type: 'PLAY_CARD', cardUid: deficitPrint.uid });
  assert.strictEqual(unchanged, st, 'Blocked anti-suicide card must be a no-op');

  st = { ...st, stats: { CT: 9, FS: 50, RO: 50 } };
  const valOk = validatePlayCard(st, deficitPrint.uid);
  assert.equal(valOk.playable, true, 'Cost 8 on CT=9 must be allowed');
  console.log('[PASS] Edge Case 1: Anti-suicide lock blocks stat - cost <= 0 and allows > 0');
}

// ---------------------------------------------------------------------------
// Edge Case 2: isShock Card Clamps Stat to Math.max(1, stat - cost)
// ---------------------------------------------------------------------------
{
  let st = createInitialState(1, 'historical');
  st = { ...st, stats: { CT: 5, FS: 50, RO: 50 } };
  const added = addCardToHand(st, 'ar1_rodrigazo_adjust'); // isShock: true, cost CT 10, 10 dmg ALL
  st = added.state;

  const val = validatePlayCard(st, added.uid);
  assert.equal(val.playable, true, 'isShock card must remain playable even when cost >= stat');
  assert.equal(val.afterStats.CT, 1, 'Preview CT must clamp to 1');

  const next = gameReducer(st, { type: 'PLAY_CARD', cardUid: added.uid });
  assert.equal(next.stats.CT, 1, 'Actual CT after isShock payment must clamp to 1');
  assert.equal(next.stats.FS, 50, 'Single-stat cost leaves FS untouched');
  assert.equal(next.stats.RO, 50, 'Single-stat cost leaves RO untouched');
  assert.equal(
    next.enemyMinions.find((m) => m.cardId === 'em_fiscal_deficit')!.hp,
    4,
    'Rodrigazo sweeps 10 damage across enemies (14 -> 4)',
  );
  console.log('[PASS] Edge Case 2: isShock card bypasses anti-suicide and clamps cost stat to 1');
}

// ---------------------------------------------------------------------------
// Edge Case 3: Over-Shielding Allowed + Turn Ward Flag (IMF Blindaje +14 SH & halvePierce)
// ---------------------------------------------------------------------------
{
  let st = createInitialState(2, 'historical');
  const poolCard = st.hand.find((c) => c.cardId === 'gl_reserve_pool')!;
  const addedBlindaje = addCardToHand(st, 'ar2_imf_blindaje');
  st = addedBlindaje.state;

  st = gameReducer(st, { type: 'PLAY_CARD', cardUid: poolCard.uid });
  const pool = st.playerMinions.find((m) => m.cardId === 'gl_reserve_pool')!;
  assert.equal(pool.hp, 20);
  assert.equal(pool.baseMaxHp, 20);

  st = gameReducer(st, {
    type: 'PLAY_CARD',
    cardUid: addedBlindaje.uid,
    targets: { shieldTargetId: pool.instanceId },
  });
  const boostedPool = st.playerMinions.find((m) => m.cardId === 'gl_reserve_pool')!;
  assert.equal(boostedPool.hp, 34, 'Over-shield must reach 34 > baseMaxHp(20)');
  assert.equal(boostedPool.baseMaxHp, 20, 'baseMaxHp stays 20');
  assert.equal(st.turnWards?.halvePierce, true, 'IMF Blindaje sets halvePierce turn ward');
  console.log('[PASS] Edge Case 3: Over-shielding (34 > 20) & IMF Blindaje halvePierce ward verified');
}

// ---------------------------------------------------------------------------
// Edge Case 4: tauntBoss Blocks Direct Boss Hits ONLY, NOT Other Enemies; pierceTaunt Bypasses
// ---------------------------------------------------------------------------
{
  let st = createInitialState(2, 'historical');
  const flight = st.enemyMinions.find((m) => m.cardId === 'em_flight_wave')!;
  const addedHike = addCardToHand(st, 'gl_rate_hike');
  st = addedHike.state;
  const addedAust = addCardToHand(st, 'gl_fiscal_austerity');
  st = addedAust.state;

  const bossVal = validatePlayCard(st, addedHike.uid, { targetBoss: true });
  assert.equal(bossVal.playable, false);
  assert.equal(bossVal.reason, 'TAUNT_BLOCKS_BOSS');
  assert.equal(bossVal.canTargetBoss, false);

  // pierceTaunt (Fiscal Austerity) CAN hit Boss directly even while Debt Wall guards!
  const pierceVal = validatePlayCard(st, addedAust.uid, { targetBoss: true });
  assert.equal(pierceVal.playable, true, 'pierceTaunt bypasses Guard for direct Boss hit');
  assert.equal(pierceVal.canTargetBoss, true);

  // Non-taunt enemy can still be targeted by ordinary striker
  const minionVal = validatePlayCard(st, addedHike.uid, { enemyTargetId: flight.instanceId });
  assert.equal(minionVal.playable, true);

  const afterHit = gameReducer(st, {
    type: 'PLAY_CARD',
    cardUid: addedHike.uid,
    targets: { enemyTargetId: flight.instanceId },
  });
  assert.equal(
    afterHit.enemyMinions.find((m) => m.instanceId === flight.instanceId)!.incapacitated,
    true,
    'Non-taunt 14 HP enemy incapacitated by 14 dmg Rate Hike even with Guard present',
  );

  // Once Guard removed, ordinary striker hits Boss directly for -8 P
  const noTaunt = {
    ...st,
    enemyMinions: st.enemyMinions.filter((m) => !m.tauntBoss),
  };
  const afterBossHit = gameReducer(noTaunt, {
    type: 'PLAY_CARD',
    cardUid: addedHike.uid,
    targets: { targetBoss: true },
  });
  assert.equal(afterBossHit.boss.power, noTaunt.boss.power - 8, 'Boss took -8 P once Guard cleared');
  console.log('[PASS] Edge Case 4: tauntBoss blocks ordinary Boss hits only; pierceTaunt bypasses');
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
// Edge Case 6: Currency Board Regime Lock, pierceForbid Bypass & Chile Float Peg Exit (+1 Step)
// ---------------------------------------------------------------------------
{
  let st = createInitialState(2, 'historical');
  const cb = st.hand.find((c) => c.cardId === 'ar2_currency_board')!;
  const printCard = st.hand.find((c) => c.cardId === 'gl_deficit_print')!;
  const elaCard = st.hand.find((c) => c.cardId === 'gl_ela_window')!;
  st = gameReducer(st, { type: 'PLAY_CARD', cardUid: cb.uid });

  assert.equal(validatePlayCard(st, printCard.uid).reason, 'FORBIDDEN_BY_REGIME');
  assert.equal(validatePlayCard(st, elaCard.uid).reason, 'FORBIDDEN_BY_REGIME');

  // Patacones bypasses Currency Board lock via pierceForbid (+14 RO)
  const pat = addCardToHand(st, 'ar2_patacones');
  st = pat.state;
  assert.equal(validatePlayCard(st, pat.uid).playable, true, 'Patacones bypasses Currency Board lock');
  const roBeforePat = st.stats.RO;
  st = gameReducer(st, { type: 'PLAY_CARD', cardUid: pat.uid });
  assert.equal(st.stats.RO, roBeforePat + 14, 'Patacones grants +14 RO');

  // Chile Float replaces Currency Board, accelerates to 1/2, unlocks forbidden cards, and completes 2/2 at turn end!
  const chile = addCardToHand(st, 'intl_chile_float');
  st = chile.state;
  st = gameReducer(st, { type: 'PLAY_CARD', cardUid: chile.uid });
  assert.equal(
    st.playerOngoing.some((o) => o.cardId === 'ar2_currency_board'),
    false,
    'Currency Board replaced by Chile Float',
  );
  const chileInst = st.playerOngoing.find((o) => o.cardId === 'intl_chile_float')!;
  assert.equal(chileInst.projectProgress, 1, 'Chile Float starts at 1/2 when replacing fixed peg');
  st = { ...st, policyPlaysLeft: 3 };
  assert.equal(validatePlayCard(st, printCard.uid).playable, true, 'Deficit Print unlocked after peg exit');
  assert.equal(validatePlayCard(st, elaCard.uid).playable, true, 'Discount Window unlocked after peg exit');

  const bossBeforeEnd = st.boss.power;
  const ended = gameReducer(st, { type: 'END_TURN' });
  assertOk(
    ended.lastEvents.some((e) => e.type === 'PROJECT_COMPLETED' && e.cardId === 'intl_chile_float'),
    'Accelerated Chile Float completes 2/2 Orderly Float on same turn end',
  );
  assert.equal(
    ended.boss.power,
    bossBeforeEnd - 16 + getStageConfig(2).subturns[1].bossPowerIncrease, // -16 Orderly Float + Turn 2 Boss P increase
    'Orderly Float reduced Boss P by 16 before advancing to Turn 2',
  );
  console.log('[PASS] Edge Case 6: Currency Board locks, pierceForbid bypass, and Chile Float peg exit + 2/2 acceleration');
}

// ---------------------------------------------------------------------------
// Edge Case 7: Unified 5-Slot Player Board (Regimes + Institutions share slots 0..4, 5/5 replacement)
// ---------------------------------------------------------------------------
{
  let st = createInitialState(1, 'historical');
  st = { ...st, stats: { CT: 90, FS: 90, RO: 90 }, policyPlaysLeft: 10, minionPlaysLeft: 5 };

  // Place 2 institutions + 3 regimes = 5/5 unified board slots
  const cardsToPlace: CatalogCardId[] = [
    'gl_reserve_pool',
    'ar1_bcra_nationalize',
    'gl_tax_bureau',
    'gl_capital_control',
    'ar2_currency_board',
  ];
  for (const cid of cardsToPlace) {
    const added = addCardToHand(st, cid);
    st = gameReducer(added.state, { type: 'PLAY_CARD', cardUid: added.uid });
  }
  const occupiedSlots = [
    ...st.playerMinions.map((m) => m.slotIndex),
    ...st.playerOngoing.map((o) => o.slotIndex),
  ];
  assert.equal(occupiedSlots.length, 5, 'Unified board holds 2 units + 3 regimes = 5 persistent cards');
  assert.equal(new Set(occupiedSlots).size, 5, 'Zero slot collisions across playerMinions and playerOngoing');
  assert.equal(occupiedSlots.sort().join(','), '0,1,2,3,4', 'Slots fill 0..4 cleanly');

  // 6th persistent card (regime OR unit) requires board slot replacement!
  const rExtra = addCardToHand(st, 'ar1_austral_plan');
  st = rExtra.state;
  const rVal = validatePlayCard(st, rExtra.uid);
  assert.equal(rVal.playable, false);
  assert.equal(rVal.needsBoardSlotReplace, true, 'needsBoardSlotReplace true at 5/5');
  assert.equal(rVal.needsRegimeReplace, true, 'Legacy alias needsRegimeReplace also true');
  assert.equal(rVal.reason, 'NEEDS_REGIME_REPLACEMENT');

  const uExtra = addCardToHand(st, 'intl_sweden_securum');
  st = uExtra.state;
  const uVal = validatePlayCard(st, uExtra.uid);
  assert.equal(uVal.playable, false);
  assert.equal(uVal.needsBoardSlotReplace, true, 'Institution also triggers 5/5 board replacement');
  assert.equal(uVal.reason, 'NEEDS_REGIME_REPLACEMENT');

  // Chile Float still auto-replaces fixed_fx (ar2_currency_board) even at 5/5!
  const chile = addCardToHand(st, 'intl_chile_float');
  st = chile.state;
  assert.equal(validatePlayCard(st, chile.uid).playable, true, 'Chile Float auto-replaces fixed_fx at 5/5');
  st = gameReducer(st, { type: 'PLAY_CARD', cardUid: chile.uid });
  assert.equal(st.playerOngoing.some((o) => o.cardId === 'ar2_currency_board'), false);
  assert.equal(st.playerOngoing.some((o) => o.cardId === 'intl_chile_float'), true);

  // Replace an INSTITUTION (gl_tax_bureau) with a REGIME (ar1_austral_plan) via replacePersistentInstanceId!
  const taxUnit = st.playerMinions.find((m) => m.cardId === 'gl_tax_bureau')!;
  const taxSlot = taxUnit.slotIndex;
  st = gameReducer(st, {
    type: 'PLAY_CARD',
    cardUid: rExtra.uid,
    targets: { replacePersistentInstanceId: taxUnit.instanceId },
  });
  assert.equal(st.playerMinions.some((m) => m.instanceId === taxUnit.instanceId), false, 'Replaced unit removed');
  const austral = st.playerOngoing.find((o) => o.cardId === 'ar1_austral_plan')!;
  assert.equal(austral.slotIndex, taxSlot, 'New regime inherits replaced unit slotIndex');

  // Replace a REGIME (gl_capital_control) with an INSTITUTION (intl_sweden_securum)!
  const capRegime = st.playerOngoing.find((o) => o.cardId === 'gl_capital_control')!;
  const capSlot = capRegime.slotIndex;
  st = gameReducer(st, {
    type: 'PLAY_CARD',
    cardUid: uExtra.uid,
    targets: { replacePersistentInstanceId: capRegime.instanceId },
  });
  assert.equal(st.playerOngoing.some((o) => o.instanceId === capRegime.instanceId), false, 'Replaced regime removed');
  const securum = st.playerMinions.find((m) => m.cardId === 'intl_sweden_securum')!;
  assert.equal(securum.slotIndex, capSlot, 'New unit inherits replaced regime slotIndex');

  // Quota enforcement: 1 unit + 3 policies (including curse purge)
  let qSt = createInitialState(1, 'historical');
  qSt = { ...qSt, stats: { CT: 90, FS: 90, RO: 90 } };
  const m1 = addCardToHand(qSt, 'gl_reserve_pool');
  const m2 = addCardToHand(m1.state, 'gl_tax_bureau');
  qSt = gameReducer(m2.state, { type: 'PLAY_CARD', cardUid: m1.uid });
  assert.equal(qSt.minionPlaysLeft, 0);
  assert.equal(validatePlayCard(qSt, m2.uid).reason, 'NO_MINION_QUOTA');

  console.log('[PASS] Edge Case 7: Unified 5-slot board (zero collisions, cross-type 5/5 replacement, auto-replace, quotas)');
}

// ---------------------------------------------------------------------------
// Edge Case 8: True Failure on Crisis Loss-of-Control (Boss P > maxControlP at the last turn)
// ---------------------------------------------------------------------------
{
  let st = createInitialState(1, 'historical');
  st = {
    ...st,
    subturn: getStageConfig(1).subturns.length,
    stats: { CT: 70, FS: 70, RO: 70 },
    boss: { ...st.boss, power: 35 }, // > maxControlP (26)
    hand: [],
    enemyMinions: [],
  };
  const ended = gameReducer(st, { type: 'END_TURN' });
  assert.equal(ended.outcome, 'defeat');
  assert.equal(ended.defeatReason, 'CRISIS_UNCONTROLLED');
  assert.equal(
    ended.lastEvents.some(
      (e) => e.type === 'OUTCOME_REACHED' && e.outcome === 'defeat' && e.defeatReason === 'CRISIS_UNCONTROLLED',
    ),
    true,
  );
  console.log('[PASS] Edge Case 8: Crisis Loss-of-Control triggers true DEFEAT (CRISIS_UNCONTROLLED)');
}

// ---------------------------------------------------------------------------
// Edge Case 9: No POLICY_REFUNDED + Overkill Splash + Role Kill Bonuses + Mother Collapse +
//              All Liquidation Symphony KillVariants (precision, overkill, chain_break, multi_sweep)
// ---------------------------------------------------------------------------
{
  // 9A: Precision kill (0 overkill on striker) vs Overkill Splash (bypasses Guard!)
  let st = createInitialState(2, 'historical');
  st = {
    ...st,
    stats: { CT: 80, FS: 80, RO: 80 },
    boss: { ...st.boss, power: 50 },
    enemyMinions: [
      {
        instanceId: 'em_guard_wall',
        cardId: 'em_sovereign_debt',
        side: 'enemy',
        name: CARD_CATALOG.em_sovereign_debt.name,
        hp: 20,
        baseMaxHp: 20,
        tauntBoss: true,
        enemyRole: 'guard',
        tags: ['debt', 'taunt'],
        slotIndex: 0,
      },
      {
        instanceId: 'em_low_vulture',
        cardId: 'em_vulture_fund',
        side: 'enemy',
        name: CARD_CATALOG.em_vulture_fund.name,
        hp: 5,
        baseMaxHp: 12,
        pierceShield: true,
        enemyRole: 'piercer',
        tags: ['debt', 'piercer'],
        slotIndex: 1,
      },
    ],
  };
  const addDef = addCardToHand(st, 'ar2_sovereign_default'); // 30 dmg vs Debt!
  st = addDef.state;
  const policyBefore = st.policyPlaysLeft;
  const afterOverkill = gameReducer(st, {
    type: 'PLAY_CARD',
    cardUid: addDef.uid,
    targets: { enemyTargetId: 'em_low_vulture' },
  });
  assert.equal(afterOverkill.policyPlaysLeft, policyBefore - 1, 'NO POLICY_REFUNDED on kill');
  assert.equal(afterOverkill.lastEvents.some((e) => e.type === 'POLICY_REFUNDED'), false, 'Zero POLICY_REFUNDED events');
  // 30 dmg on 5 HP -> 25 overkill splash + 4 base kill + 6 piercer kill bonus = -35 P (50 -> 15)!
  assert.equal(afterOverkill.boss.power, 15, 'Overkill splash (25) + base (4) + bonus (6) = -35 P even with Guard alive!');
  assertOk(
    afterOverkill.lastEvents.some((e) => e.type === 'OVERKILL_SPLASH' && e.amount === 25),
    'OVERKILL_SPLASH event emitted with amount 25',
  );
  const settledOverkill = gameReducer(afterOverkill, { type: 'END_TURN' });
  const okKillEv = settledOverkill.lastEvents.find(
    (e) => e.type === 'MINION_KILLED' && e.phase === 'incapacitated_cleanup' && e.targetId === 'em_low_vulture',
  )!;
  assert.equal(okKillEv.killVariant, 'overkill', 'Single heavy overkill classifies as overkill variant');
  assert.equal(okKillEv.overkillDamage, 25);

  // 9B: Precision kill (0 overkill on striker em_bank_run_mob -> grants FS +4 clear bonus!)
  let precSt = createInitialState(2, 'historical');
  precSt = {
    ...precSt,
    stats: { CT: 70, FS: 60, RO: 70 },
    boss: { ...precSt.boss, power: 40 },
    enemyMinions: [
      {
        instanceId: 'em_mob_14',
        cardId: 'em_bank_run_mob',
        side: 'enemy',
        name: CARD_CATALOG.em_bank_run_mob.name,
        hp: 14,
        baseMaxHp: 16,
        enemyRole: 'striker',
        tags: ['bank_run'],
        slotIndex: 0,
      },
    ],
  };
  const addHike = addCardToHand(precSt, 'gl_rate_hike'); // exact 14 dmg!
  const afterPrec = gameReducer(addHike.state, {
    type: 'PLAY_CARD',
    cardUid: addHike.uid,
    targets: { enemyTargetId: 'em_mob_14' },
  });
  assert.equal(afterPrec.boss.power, 36, 'Exact kill drains base 4 P');
  assert.equal(afterPrec.stats.FS, 64, 'Bank Run clear bonus restores +4 FS');
  const settledPrec = gameReducer(afterPrec, { type: 'END_TURN' });
  const precEv = settledPrec.lastEvents.find(
    (e) => e.type === 'MINION_KILLED' && e.phase === 'incapacitated_cleanup',
  )!;
  assert.equal(precEv.killVariant, 'precision', 'Exact kill on striker classifies as precision variant');

  // 9C: Chain-Break (Mother Collapse on em_contagion_core collapses em_panic_selloff tokens!) & Multi-Sweep!
  let spSt = createInitialState(2, 'historical');
  spSt = {
    ...spSt,
    stats: { CT: 70, FS: 70, RO: 70 },
    boss: { ...spSt.boss, power: 40 },
    enemyMinions: [
      {
        instanceId: 'em_core',
        cardId: 'em_contagion_core',
        side: 'enemy',
        name: CARD_CATALOG.em_contagion_core.name,
        hp: 14,
        baseMaxHp: 14,
        enemyRole: 'spawner',
        tags: ['contagion', 'spawner'],
        slotIndex: 0,
      },
      {
        instanceId: 'em_tok_1',
        cardId: 'em_panic_selloff',
        side: 'enemy',
        name: CARD_CATALOG.em_panic_selloff.name,
        hp: 6,
        baseMaxHp: 6,
        enemyRole: 'spawned',
        tags: ['contagion', 'token'],
        slotIndex: 1,
      },
      {
        instanceId: 'em_tok_2',
        cardId: 'em_panic_selloff',
        side: 'enemy',
        name: CARD_CATALOG.em_panic_selloff.name,
        hp: 6,
        baseMaxHp: 6,
        enemyRole: 'spawned',
        tags: ['contagion', 'token'],
        slotIndex: 2,
      },
    ],
  };
  const addHikeSp = addCardToHand(spSt, 'gl_rate_hike'); // 14 dmg kills Contagion Core!
  const afterCore = gameReducer(addHikeSp.state, {
    type: 'PLAY_CARD',
    cardUid: addHikeSp.uid,
    targets: { enemyTargetId: 'em_core' },
  });
  assert.equal(afterCore.enemyMinions.every((m) => m.incapacitated && m.hp === 0), true, 'Mother collapse incapacitates all spawned tokens');
  // Core base -4 P + 2 collapsed tokens (-2 P each) = -8 P (40 -> 32)!
  assert.equal(afterCore.boss.power, 32, 'Mother collapse grants base -4 P plus -2 P per collapsed token');
  const settledCore = gameReducer(afterCore, { type: 'END_TURN' });
  const coreKillEvs = settledCore.lastEvents.filter(
    (e) => e.type === 'MINION_KILLED' && e.phase === 'incapacitated_cleanup',
  );
  assert.equal(coreKillEvs.length, 3, 'All 3 incapacitated cards formally liquidate in symphony');
  assert.equal(
    coreKillEvs[0].killVariant,
    'chain_break',
    'Spawner preserves its true chain_break variant even when collapsing 2 tokens',
  );
  assert.equal(coreKillEvs[0].collapsedTokenIds?.length, 2, 'Mother kill event lists both collapsed token IDs');
  assert.equal(coreKillEvs[1].detail, 'mother_collapse', 'Collapsed token 1 marked mother_collapse');
  assert.equal(coreKillEvs[2].detail, 'mother_collapse', 'Collapsed token 2 marked mother_collapse');

  // Verify beatCompiler gives EVERY killed enemy (mother + both collapsed tokens) its own enemy_kill close-up + 500ms hold + zero text!
  const corePlan = compileChoreographyBeats(afterCore, settledCore, settledCore.lastEvents, [0, 1, 5]);
  const coreDeathBeats = corePlan.beats.filter((b) => b.kind === 'ENEMY_DEATH');
  assert.equal(coreDeathBeats.length, 3, 'Spawner + 2 collapsed tokens compile into 3 individual ENEMY_DEATH close-up beats');
  assert.equal(coreDeathBeats[0].cameraHint, 'enemy_kill_0', 'Mother gets enemy_kill_0 close-up');
  assert.equal(coreDeathBeats[1].cameraHint, 'enemy_kill_1', 'Token 1 gets enemy_kill_1 close-up');
  assert.equal(coreDeathBeats[2].cameraHint, 'enemy_kill_2', 'Token 2 gets enemy_kill_2 close-up');

  // 9D: True AoE multi_sweep vs preserved overkill/chain_break + Unified Turn-End Liquidation
  //     (PLAY_CARD + 2/2 Project + Tax Bureau auto-attack) + Shield Retaliation deferred close-up!
  {
    // Mixed AoE sweep (ar1_rodrigazo_adjust: 10 dmg ALL):
    // Slot 0 guard (10 HP) -> chain_break, Slot 1 striker (10 HP) -> multi_sweep,
    // Slot 2 escalator (10 HP) -> multi_sweep, Slot 3 piercer (4 HP) -> overkill!
    let aoeSt = createInitialState(1, 'historical');
    aoeSt = {
      ...aoeSt,
      stats: { CT: 70, FS: 70, RO: 70 },
      boss: { ...aoeSt.boss, power: 60 },
      enemyMinions: [
        {
          instanceId: 'aoe_guard',
          cardId: 'em_wage_price_spiral',
          side: 'enemy',
          name: CARD_CATALOG.em_wage_price_spiral.name,
          hp: 10,
          baseMaxHp: 18,
          tauntBoss: true,
          enemyRole: 'guard',
          tags: ['inflation', 'taunt'],
          slotIndex: 0,
        },
        {
          instanceId: 'aoe_striker',
          cardId: 'em_bank_run_mob',
          side: 'enemy',
          name: CARD_CATALOG.em_bank_run_mob.name,
          hp: 10,
          baseMaxHp: 16,
          enemyRole: 'striker',
          tags: ['bank_run'],
          slotIndex: 1,
        },
        {
          instanceId: 'aoe_escalator',
          cardId: 'em_fiscal_deficit',
          side: 'enemy',
          name: CARD_CATALOG.em_fiscal_deficit.name,
          hp: 10,
          baseMaxHp: 14,
          enemyRole: 'escalator',
          tags: ['fiscal'],
          slotIndex: 2,
        },
        {
          instanceId: 'aoe_piercer',
          cardId: 'em_vulture_fund',
          side: 'enemy',
          name: CARD_CATALOG.em_vulture_fund.name,
          hp: 4,
          baseMaxHp: 12,
          pierceShield: true,
          enemyRole: 'piercer',
          tags: ['debt', 'piercer'],
          slotIndex: 3,
        },
      ],
    };
    const addRod = addCardToHand(aoeSt, 'ar1_rodrigazo_adjust');
    const afterRod = gameReducer(addRod.state, { type: 'PLAY_CARD', cardUid: addRod.uid });
    const settledRod = gameReducer(afterRod, { type: 'END_TURN' });
    const rodKills = settledRod.lastEvents.filter(
      (e) => e.type === 'MINION_KILLED' && e.phase === 'incapacitated_cleanup',
    );
    assert.equal(rodKills.length, 4, 'All 4 AoE victims liquidate together');
    assert.equal(rodKills[0].killVariant, 'chain_break', 'Guard preserves chain_break inside AoE sweep');
    assert.equal(rodKills[1].killVariant, 'multi_sweep', 'Plain precision victim 1 in AoE sweep gets multi_sweep');
    assert.equal(rodKills[2].killVariant, 'multi_sweep', 'Plain precision victim 2 in AoE sweep gets multi_sweep');
    assert.equal(rodKills[3].killVariant, 'overkill', 'Overkilled piercer preserves overkill inside AoE sweep');

    // Unified Turn-End Liquidation: player-turn kill (Slot 0) + 2/2 Currency Board kill (Slot 1)
    // + Tax Bureau auto-attack kill (Slot 2) + surviving attacker (Slot 3) -> ALL 3 kills liquidate
    // TOGETHER in ONE single contiguous incapacitated_cleanup group AFTER project & institution ticks
    // and BEFORE surviving enemy attacks!
    let uniSt = createInitialState(2, 'historical');
    uniSt = {
      ...uniSt,
      stats: { CT: 70, FS: 70, RO: 70 },
      boss: { ...uniSt.boss, power: 60 },
      hand: [],
      playerOngoing: [
        {
          instanceId: 'ong_cb_uni',
          cardId: 'ar2_currency_board',
          side: 'player',
          name: CARD_CATALOG.ar2_currency_board.name,
          tags: ['fixed_fx'],
          forbidTags: ['monetary_print'],
          slotIndex: 0,
          projectProgress: 1,
          projectTarget: 2,
        },
      ],
      playerMinions: [
        {
          instanceId: 'pm_tax_uni',
          cardId: 'gl_tax_bureau',
          side: 'player',
          name: CARD_CATALOG.gl_tax_bureau.name,
          hp: 10,
          baseMaxHp: 10,
          tags: ['institution'],
          slotIndex: 1,
        },
      ],
      enemyMinions: [
        {
          instanceId: 'uni_play_victim',
          cardId: 'em_bank_run_mob',
          side: 'enemy',
          name: CARD_CATALOG.em_bank_run_mob.name,
          hp: 14,
          baseMaxHp: 16,
          enemyRole: 'striker',
          tags: ['bank_run'],
          slotIndex: 0,
        },
        {
          instanceId: 'uni_proj_victim',
          cardId: 'em_credit_downgrade',
          side: 'enemy',
          name: CARD_CATALOG.em_credit_downgrade.name,
          hp: 12,
          baseMaxHp: 12,
          enemyRole: 'booster',
          tags: ['rating', 'booster'],
          slotIndex: 1,
        },
        {
          instanceId: 'uni_tax_victim',
          cardId: 'em_fiscal_deficit',
          side: 'enemy',
          name: CARD_CATALOG.em_fiscal_deficit.name,
          hp: 16, // 12 from Currency Board -> 4 HP -> 6 from Tax Bureau -> 2 overkill!
          baseMaxHp: 16,
          enemyRole: 'escalator',
          tags: ['fiscal'],
          slotIndex: 2,
        },
        {
          instanceId: 'uni_survivor',
          cardId: 'em_sovereign_debt',
          side: 'enemy',
          name: CARD_CATALOG.em_sovereign_debt.name,
          hp: 25, // 12 from Currency Board -> 13 HP -> survives and attacks!
          baseMaxHp: 25,
          tauntBoss: true,
          enemyRole: 'guard',
          tags: ['debt', 'taunt'],
          slotIndex: 3,
        },
      ],
    };
    const addHikeUni = addCardToHand(uniSt, 'gl_rate_hike');
    const afterPlayUni = gameReducer(addHikeUni.state, {
      type: 'PLAY_CARD',
      cardUid: addHikeUni.uid,
      targets: { enemyTargetId: 'uni_play_victim' },
    });
    const endedUni = gameReducer(afterPlayUni, { type: 'END_TURN' });
    const uniKills = endedUni.lastEvents.filter(
      (e) => e.type === 'MINION_KILLED' && e.target?.kind === 'enemy_minion',
    );
    assert.equal(uniKills.length, 3, 'All 3 kills (player play + 2/2 project + tax bureau) emit MINION_KILLED');
    assert.equal(
      new Set(uniKills.map((e) => e.groupId)).size,
      1,
      'All 3 kills share ONE single contiguous incapacitated_cleanup groupId',
    );
    assert.equal(
      uniKills.every((e) => e.phase === 'incapacitated_cleanup'),
      true,
      'All 3 kills occur in incapacitated_cleanup (zero scattered mid-phase kills)',
    );
    assert.equal(uniKills[0].killVariant, 'precision', 'Player-turn exact kill preserves precision');
    assert.equal(uniKills[1].killVariant, 'chain_break', '2/2 project booster kill preserves chain_break');
    assert.equal(uniKills[2].killVariant, 'overkill', 'Tax Bureau overkill preserves overkill');

    const taxAutoIdx = endedUni.lastEvents.findIndex((e) => e.type === 'MINION_AUTO_ATTACK');
    const firstKillIdx = endedUni.lastEvents.findIndex(
      (e) => e.type === 'MINION_KILLED' && e.phase === 'incapacitated_cleanup',
    );
    const enemyAtkIdx = endedUni.lastEvents.findIndex((e) => e.type === 'ENEMY_MINION_ATTACK');
    assertOk(
      taxAutoIdx >= 0 && firstKillIdx > taxAutoIdx && enemyAtkIdx > firstKillIdx,
      'Unified death liquidation executes strictly AFTER project/tax-bureau damage and BEFORE enemy attacks',
    );
    assert.equal(
      endedUni.lastEvents.filter((e) => e.type === 'ENEMY_MINION_ATTACK').every((e) => e.targetId === 'uni_survivor'),
      true,
      'Dead/incapacitated enemies NEVER act on the enemy turn',
    );

    // Compile choreography and verify contiguous individual close-ups, exact 500ms hold,
    // zero floating text during ENEMY_DEATH, unique nonces, and per-beat incremental removal!
    const uniPlan = compileChoreographyBeats(afterPlayUni, endedUni, endedUni.lastEvents, [0, 1, 5]);
    const deathIndices = uniPlan.beats
      .map((b, i) => (b.kind === 'ENEMY_DEATH' ? i : -1))
      .filter((i) => i >= 0);
    assert.equal(deathIndices.length, 3, '3 kills compile to 3 individual ENEMY_DEATH close-up beats');
    assert.equal(
      deathIndices[1] === deathIndices[0] + 1 && deathIndices[2] === deathIndices[1] + 1,
      true,
      'All 3 ENEMY_DEATH close-ups are strictly contiguous with zero overview bounces in between',
    );

    const deathBeats = deathIndices.map((i) => uniPlan.beats[i]);
    assert.equal(deathBeats[0].cameraHint, 'enemy_kill_0');
    assert.equal(deathBeats[1].cameraHint, 'enemy_kill_1');
    assert.equal(deathBeats[2].cameraHint, 'enemy_kill_2');

    let simPresented = uniPlan.initialPresented;
    // Apply pre-death beats (project + tax bureau) so enemies 1 and 2 become incapacitated on board
    for (let i = 0; i < deathIndices[0]; i++) {
      const b = uniPlan.beats[i];
      if (b.applyToPresented) simPresented = b.applyToPresented(simPresented, endedUni);
    }
    assert.equal(simPresented.enemyMinions.length, 4, 'All 4 enemies remain on board until their own ENEMY_DEATH beat');

    const emittedNonces = new Set<number>();
    const emittedFloatCountDuringDeath: string[] = [];
    for (let k = 0; k < deathBeats.length; k++) {
      const beat = deathBeats[k];
      let capturedExit: { nonce?: number; animDurationMs?: number; holdMs?: number; durationMs: number; killVariant?: string } | null = null;
      const mockCtx = {
        updateChoreography: (updater: (p: any) => any) => {
          const next = updater({
            shockDimNonce: 0,
            enemyExit: null,
            dustBurst: null,
            paperShatter: null,
          });
          if (next.enemyExit) capturedExit = next.enemyExit;
        },
        emitFloatingNumber: (_pos: [number, number, number], text: string) => {
          emittedFloatCountDuringDeath.push(text);
        },
        emitConduit: () => {},
        triggerShake: () => {},
        triggerHitstop: () => {},
        fireApCommitFlash: () => {},
        getBeatTiming: () => ({ durationMs: beat.durationMs, impactRatio: beat.impactRatio, speed: 1 as const }),
      };
      beat.onStart?.(mockCtx as any);
      assertOk(capturedExit !== null, `ENEMY_DEATH beat #${k} sets enemyExit`);
      const ex = capturedExit as unknown as {
        nonce?: number;
        animDurationMs?: number;
        holdMs?: number;
        durationMs: number;
        killVariant?: string;
      };
      assertOk(typeof ex.nonce === 'number' && !emittedNonces.has(ex.nonce), 'Each ENEMY_DEATH beat gets a unique nonce');
      emittedNonces.add(ex.nonce!);
      assert.equal(ex.holdMs, 500, 'Every ENEMY_DEATH beat carries exact 500ms post-death hold at 1x');
      assert.equal((ex.animDurationMs ?? 0) + (ex.holdMs ?? 0), ex.durationMs, 'animDurationMs + holdMs === durationMs');

      if (beat.applyToPresented) {
        simPresented = beat.applyToPresented(simPresented, endedUni);
      }
      beat.onImpact?.(mockCtx as any);
      assert.equal(
        simPresented.enemyMinions.length,
        4 - (k + 1),
        `Enemy #${k + 1} removed individually at its own beat (remaining enemies stay visible!)`,
      );
    }
    assert.equal(
      emittedFloatCountDuringDeath.length,
      0,
      `STRICTLY ZERO death text overlays during ENEMY_DEATH (got: ${emittedFloatCountDuringDeath.join(', ')})`,
    );

    // Shield retaliation kill defers to post-enemy unified incapacitated_cleanup with full close-up!
    let retSt = createInitialState(1, 'historical');
    retSt = {
      ...retSt,
      stats: { CT: 70, FS: 70, RO: 70 },
      boss: { ...retSt.boss, power: 50 },
      hand: [],
      playerMinions: [
        {
          instanceId: 'pm_pc_ret',
          cardId: 'ar1_price_commission',
          side: 'player',
          name: CARD_CATALOG.ar1_price_commission.name,
          hp: 20,
          baseMaxHp: 20,
          guardStat: 'CT',
          retaliateDamage: 8,
          tags: ['shield'],
          slotIndex: 0,
        },
      ],
      enemyMinions: [
        {
          instanceId: 'em_ret_target',
          cardId: 'em_fiscal_deficit',
          side: 'enemy',
          name: CARD_CATALOG.em_fiscal_deficit.name,
          hp: 6, // dies to 8 retaliate dmg (2 overkill!)
          baseMaxHp: 14,
          enemyRole: 'escalator',
          tags: ['fiscal'],
          slotIndex: 2,
        },
      ],
    };
    const endedRet = gameReducer(retSt, { type: 'END_TURN' });
    const retKill = endedRet.lastEvents.find(
      (e) => e.type === 'MINION_KILLED' && e.targetId === 'em_ret_target',
    )!;
    assertOk(retKill, 'Shield retaliation victim emits MINION_KILLED');
    assert.equal(retKill.phase, 'incapacitated_cleanup', 'Retaliation kill deferred to incapacitated_cleanup');
    assert.equal(retKill.detail, 'retaliation_death');
    assert.equal(retKill.killVariant, 'overkill', 'Retaliation overkill preserves overkill variant');
    const retPlan = compileChoreographyBeats(retSt, endedRet, endedRet.lastEvents, [0, 1, 5]);
    const retDeathBeat = retPlan.beats.find((b) => b.kind === 'ENEMY_DEATH')!;
    assertOk(retDeathBeat, 'Retaliation kill compiles to ENEMY_DEATH beat');
    assert.equal(retDeathBeat.cameraHint, 'enemy_kill_2', 'Retaliation kill gets dedicated enemy_kill_2 close-up');
  }

  // Single guard/booster kill without extra tokens classifies as chain_break
  let cbSt = createInitialState(1, 'historical');
  cbSt = {
    ...cbSt,
    stats: { CT: 70, FS: 70, RO: 70 },
    boss: { ...cbSt.boss, power: 40 },
    enemyMinions: [
      {
        instanceId: 'em_dg',
        cardId: 'em_credit_downgrade',
        side: 'enemy',
        name: CARD_CATALOG.em_credit_downgrade.name,
        hp: 12,
        baseMaxHp: 12,
        enemyRole: 'booster',
        tags: ['rating', 'booster'],
        slotIndex: 0,
      },
    ],
  };
  const addFxCb = addCardToHand(cbSt, 'gl_fx_intervene'); // exact 12 dmg!
  const afterCb = gameReducer(addFxCb.state, {
    type: 'PLAY_CARD',
    cardUid: addFxCb.uid,
    targets: { enemyTargetId: 'em_dg' },
  });
  const settledCb = gameReducer(afterCb, { type: 'END_TURN' });
  const cbKillEv = settledCb.lastEvents.find(
    (e) => e.type === 'MINION_KILLED' && e.phase === 'incapacitated_cleanup',
  )!;
  assert.equal(cbKillEv.killVariant, 'chain_break', 'Killing booster/guard classifies as chain_break');

  // Verify beatCompiler handles new events cleanly without throwing
  const plan = compileChoreographyBeats(afterCb, settledCb, settledCb.lastEvents, [0, 1, 5]);
  assertOk(plan.beats.length > 0, 'beatCompiler produces choreography beats for Liquidation Symphony');
  console.log('[PASS] Edge Case 9: Zero POLICY_REFUNDED, Overkill Splash, kill bonuses, Mother Collapse & all Liquidation Symphony killVariants');
}

// ---------------------------------------------------------------------------
// Edge Case 10: Early Victory on P = 0 (CRISIS_SHATTERED) — Mid-Turn & Turn-End Project Detonation
// ---------------------------------------------------------------------------
{
  // 10A: Mid-turn P=0 shatter liquidates surviving enemies immediately with boss_shatter!
  let st = createInitialState(1, 'historical');
  st = {
    ...st,
    stats: { CT: 60, FS: 60, RO: 60 },
    boss: { ...st.boss, power: 8 },
  };
  const addAust = addCardToHand(st, 'gl_fiscal_austerity'); // pierceTaunt, P -10!
  const shattered = gameReducer(addAust.state, {
    type: 'PLAY_CARD',
    cardUid: addAust.uid,
    targets: { targetBoss: true },
  });
  assert.equal(shattered.outcome, 'clean_victory');
  assert.equal(shattered.victoryReason, 'CRISIS_SHATTERED');
  assert.equal(shattered.boss.power, 0);
  assert.equal(shattered.enemyMinions.length, 0, 'Remaining enemies incinerated on BOSS_SHATTERED');
  assertOk(
    shattered.lastEvents.some((e) => e.type === 'BOSS_SHATTERED' && e.killVariant === 'boss_shatter'),
    'BOSS_SHATTERED emitted',
  );
  assert.equal(
    shattered.lastEvents.filter((e) => e.type === 'MINION_KILLED' && e.killVariant === 'boss_shatter').length,
    2,
    'Both remaining enemies liquidated with boss_shatter variant',
  );

  // 10B: Turn-end 2/2 project detonation dropping P to 0 wins BEFORE surviving enemies can attack!
  let projSt = createInitialState(1, 'historical');
  projSt = {
    ...projSt,
    stats: { CT: 4, FS: 50, RO: 50 }, // would die to Fiscal Deficit (8 CT) if enemy got to attack!
    boss: { ...projSt.boss, power: 10 },
    playerOngoing: [
      {
        instanceId: 'ong_rm',
        cardId: 'intl_germany_rentenmark',
        side: 'player',
        name: CARD_CATALOG.intl_germany_rentenmark.name,
        tags: ['credibility_anchor'],
        forbidTags: [],
        slotIndex: 0,
        projectProgress: 1,
        projectTarget: 2,
      },
    ],
  };
  const projWin = gameReducer(projSt, { type: 'END_TURN' });
  assert.equal(projWin.outcome, 'clean_victory', '2/2 Rentenmark shattering P=0 wins BEFORE enemies attack');
  assert.equal(projWin.victoryReason, 'CRISIS_SHATTERED');
  assert.equal(projWin.lastEvents.some((e) => e.phase === 'enemy_minion_attack'), false, 'Surviving enemies never got to attack');
  console.log('[PASS] Edge Case 10: P=0 Early Victory (CRISIS_SHATTERED) mid-turn and during turn-end 2/2 project detonation');
}

// ---------------------------------------------------------------------------
// Edge Case 11: Staged Policy Ledger Summaries & Arbitrary Undo (Policies, Regimes, Units; NOT Curses)
// ---------------------------------------------------------------------------
{
  let st = createInitialState(2, 'historical');
  const cbUid = st.hand.find((c) => c.cardId === 'ar2_currency_board')!.uid;
  const poolUid = st.hand.find((c) => c.cardId === 'gl_reserve_pool')!.uid;
  const added = addCardToHand(st, 'ar2_imf_blindaje');
  const blindajeUid = added.uid;
  st = {
    ...added.state,
    // An undo deals the turn's opening hand again: the added card belongs to it
    turnBaseSnapshot: {
      ...added.state.turnBaseSnapshot!,
      hand: added.state.hand.map((c) => ({ ...c })),
      uidCounter: added.state.uidCounter,
    },
  };

  st = gameReducer(st, { type: 'PLAY_CARD', cardUid: cbUid });
  const cbPlayId = st.turnPlayedActions[0].playId;
  assert.equal(st.playerOngoing[0].playedThisTurnPlayId, cbPlayId);
  assert.equal(st.turnUndoablePlayIds.includes(cbPlayId), true, 'Newly played regime is undoable');

  st = gameReducer(st, { type: 'PLAY_CARD', cardUid: poolUid });
  const poolPlayId = st.turnPlayedActions[1].playId;
  const poolId = st.playerMinions.find((m) => m.cardId === 'gl_reserve_pool')!.instanceId;
  assert.equal(st.playerMinions[0].playedThisTurnPlayId, poolPlayId, 'Newly deployed unit carries playedThisTurnPlayId');
  assert.equal(st.turnUndoablePlayIds.includes(poolPlayId), true, 'Newly deployed institution IS undoable in unified 5-slot board');

  st = gameReducer(st, {
    type: 'PLAY_CARD',
    cardUid: blindajeUid,
    targets: { shieldTargetId: poolId },
  });
  const blindajePlayId = st.turnPlayedActions[2].playId;
  assert.equal(st.stagedPolicyCards.length, 1, 'Instant policy enters right-wing parchment stagedPolicyCards');
  assertOk(st.stagedPolicyCards[0].summaryZh && st.stagedPolicyCards[0].summaryEn, 'Staged policy carries live bilingual summary');
  assert.equal(st.stagedPolicyCards[0].statDeltas?.RO, -8, 'Staged policy tracks statDeltas');

  // Chronological Cascade Undo (latest -> single retract; middle/earliest -> cascades all later actions)
  // 1) Undo latest action (blindajePlayId, idx=2): retracts ONLY blindaje, preserving cb + pool (HP returns 34 -> 20)
  const afterUndoLatest = gameReducer(st, { type: 'UNDO_PLAYED_POLICY', playId: blindajePlayId });
  const latestEv = afterUndoLatest.lastEvents.find((e) => e.type === 'POLICY_UNDONE')!;
  assert.equal(latestEv.detail, undefined, 'Undoing latest action has no cascaded follow-ups');
  assert.equal(afterUndoLatest.stagedPolicyCards.length, 0, 'Staged short-term policy cleared');
  assert.equal(afterUndoLatest.playerOngoing.length, 1, 'Earlier regime stays on board');
  assert.equal(afterUndoLatest.playerMinions.find((m) => m.cardId === 'gl_reserve_pool')!.hp, 20);
  assert.equal(afterUndoLatest.hand.some((c) => c.uid === blindajeUid), true);

  // 2) Undo middle action (poolPlayId, idx=1): keeps cb (idx=0), retracts pool AND cascades blindaje (idx=2)!
  const afterUndoPool = gameReducer(st, { type: 'UNDO_PLAYED_POLICY', playId: poolPlayId });
  const poolEv = afterUndoPool.lastEvents.find((e) => e.type === 'POLICY_UNDONE')!;
  assert.equal(poolEv.detail, `cascaded:${blindajePlayId}`, 'Middle undo cascades later policy playId');
  assert.equal(afterUndoPool.playerOngoing.length, 1, 'Earlier regime (idx=0) preserved');
  assert.equal(afterUndoPool.playerMinions.length, 0, 'Undone institution removed from unified board');
  assert.equal(afterUndoPool.stagedPolicyCards.length, 0, 'Cascaded short-term policy retracted');
  assert.equal(afterUndoPool.minionPlaysLeft, 1, 'Institution quota restored on undo');
  assert.equal(afterUndoPool.hand.some((c) => c.uid === poolUid), true, 'Undone institution returned to hand');
  assert.equal(afterUndoPool.hand.some((c) => c.uid === blindajeUid), true, 'Cascaded policy returned to hand');
  assert.equal(afterUndoPool.turnUndoablePlayIds.includes(blindajePlayId), false);

  // 3) Undo earliest action (cbPlayId, idx=0): retracts cb AND cascades both pool (idx=1) and blindaje (idx=2)!
  const afterUndoCb = gameReducer(st, { type: 'UNDO_PLAYED_POLICY', playId: cbPlayId });
  const cbEv = afterUndoCb.lastEvents.find((e) => e.type === 'POLICY_UNDONE')!;
  assert.equal(
    cbEv.detail,
    `cascaded:${poolPlayId},${blindajePlayId}`,
    'Earliest undo cascades all chronologically later actions in play order',
  );
  assert.equal(afterUndoCb.playerOngoing.length, 0);
  assert.equal(afterUndoCb.playerMinions.length, 0);
  assert.equal(afterUndoCb.stagedPolicyCards.length, 0);
  assert.equal(afterUndoCb.turnPlayedActions.length, 0);
  assert.equal(afterUndoCb.turnUndoablePlayIds.length, 0);
  assert.equal(afterUndoCb.hand.some((c) => c.uid === cbUid), true);
  assert.equal(afterUndoCb.hand.some((c) => c.uid === poolUid), true);
  assert.equal(afterUndoCb.hand.some((c) => c.uid === blindajeUid), true);

  // Undo reviving incapacitated booster restores booster aura!
  let auraSt = createInitialState(1, 'historical');
  const dgEnemy = auraSt.enemyMinions.find((m) => m.cardId === 'em_credit_downgrade')!;
  const defEnemy = auraSt.enemyMinions.find((m) => m.cardId === 'em_fiscal_deficit')!;
  assert.equal(defEnemy.auraBuffBonus, 3, 'Credit Downgrade grants +3 aura to Fiscal Deficit');
  const addAust = addCardToHand(auraSt, 'gl_fiscal_austerity');
  auraSt = {
    ...addAust.state,
    turnBaseSnapshot: {
      ...addAust.state.turnBaseSnapshot!,
      hand: addAust.state.hand.map((c) => ({ ...c })),
      uidCounter: addAust.state.uidCounter,
    },
  };
  const killedDg = gameReducer(auraSt, {
    type: 'PLAY_CARD',
    cardUid: addAust.uid,
    targets: { enemyTargetId: dgEnemy.instanceId },
  });
  const dgPlayId = killedDg.turnPlayedActions[0].playId;
  assert.equal(
    killedDg.enemyMinions.find((m) => m.instanceId === defEnemy.instanceId)!.auraBuffBonus ?? 0,
    0,
    'Incapacitating Credit Downgrade immediately removes +3 aura',
  );
  const revivedDg = gameReducer(killedDg, { type: 'UNDO_PLAYED_POLICY', playId: dgPlayId });
  assert.equal(
    revivedDg.enemyMinions.find((m) => m.instanceId === defEnemy.instanceId)!.auraBuffBonus,
    3,
    'Undoing Credit Downgrade kill restores +3 aura',
  );

  // Cascading undo when undoing Guard kill makes later targetBoss illegal
  let cas = createInitialState(2, 'historical');
  const debtId = cas.enemyMinions.find((m) => m.cardId === 'em_sovereign_debt')!.instanceId;
  const c1 = addCardToHand(cas, 'gl_debt_restructure'); // 20 dmg exact kill on Debt Wall!
  const c2 = addCardToHand(c1.state, 'gl_rate_hike');
  cas = {
    ...c2.state,
    stats: { CT: 60, FS: 60, RO: 60 },
    turnStartStats: { CT: 60, FS: 60, RO: 60 },
    turnBaseSnapshot: {
      ...c2.state.turnBaseSnapshot!,
      stats: { CT: 60, FS: 60, RO: 60 },
      turnStartStats: { CT: 60, FS: 60, RO: 60 },
      hand: c2.state.hand.map((c) => ({ ...c })),
      uidCounter: c2.state.uidCounter,
    },
  };
  cas = gameReducer(cas, { type: 'PLAY_CARD', cardUid: c1.uid, targets: { enemyTargetId: debtId } });
  const p1Id = cas.turnPlayedActions[0].playId;
  assert.equal(hasEnemyTaunt(cas), false);
  cas = gameReducer(cas, { type: 'PLAY_CARD', cardUid: c2.uid, targets: { targetBoss: true } });
  const p2Id = cas.turnPlayedActions[1].playId;
  const cascaded = gameReducer(cas, { type: 'UNDO_PLAYED_POLICY', playId: p1Id });
  const casEv = cascaded.lastEvents.find((e) => e.type === 'POLICY_UNDONE')!;
  assert.equal(casEv.detail, `cascaded:${p2Id}`, 'Dependent Boss strike cleanly cascades with detail');
  assert.equal(hasEnemyTaunt(cascaded), true);
  assert.equal(cascaded.stagedPolicyCards.length, 0);

  // Purged curses burn permanently — NEVER staged & NEVER undoable
  let curseBase = createInitialState(2, 'historical');
  const cAdd = addCardToHand(curseBase, 'curse_capital_flight');
  curseBase = {
    ...cAdd.state,
    turnBaseSnapshot: {
      ...cAdd.state.turnBaseSnapshot!,
      hand: cAdd.state.hand.map((c) => ({ ...c })),
      uidCounter: cAdd.state.uidCounter,
    },
  };
  const afterPurge = gameReducer(curseBase, { type: 'PLAY_CARD', cardUid: cAdd.uid });
  const cursePlayId = afterPurge.turnPlayedActions[0].playId;
  assert.equal(afterPurge.stagedPolicyCards.length, 0, 'Purged curse NEVER enters stagedPolicyCards');
  assert.equal(afterPurge.turnUndoablePlayIds.includes(cursePlayId), false, 'Purged curse NOT undoable');
  assert.strictEqual(
    gameReducer(afterPurge, { type: 'UNDO_PLAYED_POLICY', playId: cursePlayId }),
    afterPurge,
    'Direct undo on purged curse is a no-op',
  );
  console.log('[PASS] Edge Case 11: Parchment staged summaries, unified policy/regime/unit undo, aura restoration, cascade & curse burn');
}

// ---------------------------------------------------------------------------
// Edge Case 12: New Macro Combat Triggers (Wards, Capital Controls, Panic Rumor Heal,
//               Tax Bureau Auto-Audit, Counter-Attack Retaliation, Reclaim, Rentenmark Cleanse)
// ---------------------------------------------------------------------------
{
  // 12A: Capital Controls blocks em_flight_wave curse injection AND halves em_speculative_attack Pierce damage (7 -> 4)!
  let wardSt = createInitialState(2, 'historical');
  wardSt = {
    ...wardSt,
    stats: { CT: 60, FS: 60, RO: 60 },
    drawPile: ['gl_rate_hike'],
    enemyMinions: [
      {
        instanceId: 'em_fw',
        cardId: 'em_flight_wave',
        side: 'enemy',
        name: CARD_CATALOG.em_flight_wave.name,
        hp: 14,
        baseMaxHp: 14,
        enemyRole: 'infiltrator',
        tags: ['capital_flight', 'infiltrator'],
        slotIndex: 0,
      },
      {
        instanceId: 'em_fx',
        cardId: 'em_speculative_attack',
        side: 'enemy',
        name: CARD_CATALOG.em_speculative_attack.name,
        hp: 13,
        baseMaxHp: 13,
        pierceShield: true,
        enemyRole: 'piercer',
        tags: ['fx_attack', 'piercer'],
        slotIndex: 1,
      },
    ],
  };
  const addCap = addCardToHand(wardSt, 'gl_capital_control');
  wardSt = gameReducer(addCap.state, { type: 'PLAY_CARD', cardUid: addCap.uid });
  const afterWardEnd = gameReducer(wardSt, { type: 'END_TURN' });
  assert.equal(
    afterWardEnd.lastEvents.some((e) => e.type === 'CURSE_INJECTED'),
    false,
    'Capital Controls blocks em_flight_wave curse injection',
  );
  const fxAtkEv = afterWardEnd.lastEvents.find(
    (e) => e.type === 'ENEMY_MINION_ATTACK' && e.cardId === 'em_speculative_attack',
  )!;
  assert.equal(fxAtkEv.amount, 3, 'Capital Controls halves 7 Pierce damage to floor(7/2) = 3');

  // 12B: Corralito halves Bank Run damage (12 -> 6) and spawns 18 HP Cash Gate token when no FS shield exists
  let corSt = createInitialState(2, 'historical');
  corSt = {
    ...corSt,
    stats: { CT: 60, FS: 60, RO: 60 },
    enemyMinions: [
      {
        instanceId: 'em_br',
        cardId: 'em_bank_run_mob',
        side: 'enemy',
        name: CARD_CATALOG.em_bank_run_mob.name,
        hp: 16,
        baseMaxHp: 16,
        enemyRole: 'striker',
        tags: ['bank_run'],
        slotIndex: 0,
      },
    ],
  };
  const addCor = addCardToHand(corSt, 'ar2_corralito');
  corSt = gameReducer(addCor.state, { type: 'PLAY_CARD', cardUid: addCor.uid });
  assert.equal(corSt.playerMinions.find((m) => m.cardId === 'ar2_corralito_gate')?.hp, 18, 'Corralito deploys 18 HP Cash Gate');
  assert.equal(corSt.turnWards?.halveBankRun, true);
  const afterCorEnd = gameReducer(corSt, { type: 'END_TURN' });
  const brAtk = afterCorEnd.lastEvents.find((e) => e.type === 'ENEMY_MINION_ATTACK' && e.cardId === 'em_bank_run_mob')!;
  assert.equal(brAtk.amount, 6, 'Corralito halves Bank Run 12 dmg to 6');

  // 12C: Panic Rumor heals damaged allied enemies (+4 HP) at turn end
  let healSt = createInitialState(1, 'historical');
  healSt = {
    ...healSt,
    stats: { CT: 70, FS: 70, RO: 70 },
    enemyMinions: [
      {
        instanceId: 'em_hurt',
        cardId: 'em_wage_price_spiral',
        side: 'enemy',
        name: CARD_CATALOG.em_wage_price_spiral.name,
        hp: 10,
        baseMaxHp: 18,
        tauntBoss: true,
        enemyRole: 'guard',
        tags: ['inflation', 'taunt'],
        slotIndex: 0,
      },
      {
        instanceId: 'em_rumor',
        cardId: 'em_panic_rumor',
        side: 'enemy',
        name: CARD_CATALOG.em_panic_rumor.name,
        hp: 10,
        baseMaxHp: 10,
        enemyRole: 'booster',
        tags: ['rumor', 'booster'],
        slotIndex: 1,
      },
    ],
  };
  const afterHeal = gameReducer(healSt, { type: 'END_TURN' });
  assertOk(
    afterHeal.lastEvents.some((e) => e.type === 'ENEMY_HEALED' && e.targetId === 'em_hurt' && e.amount === 4),
    'Panic Rumor heals wounded Price Spiral +4 HP',
  );
  assert.equal(afterHeal.enemyMinions.find((m) => m.instanceId === 'em_hurt')!.hp, 14);

  // 12D: SNB Backstop (intl_swiss_ela) deals 12 dmg and reclaims 100% (12) as FS!
  let recSt = createInitialState(2, 'historical');
  recSt = { ...recSt, stats: { CT: 50, FS: 40, RO: 50 } };
  const addSnb = addCardToHand(recSt, 'intl_swiss_ela');
  const afterSnb = gameReducer(addSnb.state, {
    type: 'PLAY_CARD',
    cardUid: addSnb.uid,
    targets: { enemyTargetId: recSt.enemyMinions[0].instanceId },
  });
  assert.equal(afterSnb.stats.CT, 44, 'SNB Backstop costs 6 CT');
  assert.equal(afterSnb.stats.FS, 52, 'SNB Backstop reclaims 12 FS from 12 damage dealt');
  assertOk(
    afterSnb.lastEvents.some((e) => e.type === 'DAMAGE_RECLAIMED' && e.stat === 'FS' && e.amount === 12),
    'SNB Backstop emits DAMAGE_RECLAIMED for 12 FS',
  );

  console.log('[PASS] Edge Case 12: Capital Controls ward, Corralito ward, Panic Rumor heal, and SNB Backstop reclaim verified');
}

// ---------------------------------------------------------------------------
// Edge Case 13: Random Milestone, Tutorial Mode, Demo Jump & practiceDesk i18n
// ---------------------------------------------------------------------------
{
  const randS1 = createInitialState(1, 'random', 42);
  assert.equal(randS1.hand.length, 5, 'Random Mode deals 5 cards');
  assert.equal(
    randS1.hand.some((c) => c.cardId === 'ar1_bcra_nationalize'),
    true,
    'Random Mode guarantees S1.1 milestone card',
  );

  const tutS1 = createInitialState(1, 'tutorial');
  assert.equal(tutS1.subturn, 1, 'Tutorial Mode initializes at subturn 1');

  const jumpS23A = gameReducer(randS1, {
    type: 'JUMP_DEMO_POINT',
    stage: 2,
    subturn: 4,
    route: 'A',
  });
  assert.equal(jumpS23A.stage, 2);
  assert.equal(jumpS23A.subturn, 4);
  assert.equal(jumpS23A.outcome, 'ongoing');

  const deskZh = practiceDesk(1, [], 'bilingual');
  const deskEn = practiceDesk(1, [], 'en');
  assert.equal(
    deskZh.state.enemyNextAction.upcomingDropCard?.yearLabel,
    '物价上涨',
    'practiceDesk bilingual uses Chinese attack label',
  );
  assert.equal(
    deskEn.state.enemyNextAction.upcomingDropCard?.yearLabel,
    'Price Surge',
    'practiceDesk en uses English attack label',
  );
  console.log('[PASS] Edge Case 13: Random Mode milestone, Tutorial Mode, Demo Jump & practiceDesk EN/ZH labels');
}

// ---------------------------------------------------------------------------
// Edge Case 14: Cohesive Staggered Multi-Card Enemy Wave Landing + 2s Rotating Spotlights for EVERY Card
// ---------------------------------------------------------------------------
{
  // Prepare a clean transition into Argentina's last turn of S1, which drops a 3-card enemy wave:
  // ['em_parallel_dollar', 'em_shadow_mint', 'em_vulture_fund']
  let s1t2 = createInitialState(1, 'historical');
  s1t2 = {
    ...s1t2,
    subturn: getStageConfig(1).subturns.length - 1,
    stats: { CT: 75, FS: 75, RO: 75 },
    boss: { ...s1t2.boss, power: 40 },
    hand: [],
    enemyMinions: [],
  };
  const s1t3 = gameReducer(s1t2, { type: 'END_TURN' });
  const dropEvs = s1t3.lastEvents.filter(
    (e) => e.type === 'ENEMY_CARD_DROP_IN' && e.phase === 'turn_start',
  );
  assert.equal(dropEvs.length, 3, 'The last turn of Argentina S1 drops a 3-card enemy wave');

  const plan = compileChoreographyBeats(s1t2, s1t3, s1t3.lastEvents, [0, 1, 5], false, 'bilingual');
  const dropBeats = plan.beats.filter((b) => b.kind === 'ENEMY_CARD_DROP_IN');
  assert.equal(
    dropBeats.length,
    1,
    '3-card enemy drop compiles into ONE cohesive staggered wave beat (not 3 sequential slow beats)',
  );

  const waveBeat = dropBeats[0];
  assertOk(
    waveBeat.staggeredImpacts && waveBeat.staggeredImpacts.length === 3,
    'Wave beat contains 3 staggered impacts (one per dropped card)',
  );
  const offsets = waveBeat.staggeredImpacts.map((s) => s.offsetMs);
  const gapAfter = (i: number) =>
    (dropEvs[i].target?.slotIndex ?? 2) <= 1 === (dropEvs[i + 1].target?.slotIndex ?? 2) <= 1 ? 1060 : 620;
  assert.equal(offsets[1] - offsets[0], gapAfter(0), 'Card 1 is turned over as soon as the same or his other hand can get to it');
  assert.equal(offsets[2] - offsets[1], gapAfter(1), 'Card 2 is turned over as soon as the same or his other hand can get to it');
  assertOk(
    offsets[2] < waveBeat.durationMs,
    'Final staggered impact finishes strictly before beat end',
  );

  // Verify BossHandSlamWaveTrigger payload on beat.onStart
  let capturedWave: {
    nonce: number;
    items: Array<{ cardId: string; slotIndex: number; delayMs: number; openMs: number; useLeftHand?: boolean }>;
  } | null = null;
  let dustBurstCount = 0;
  const mockCtx = {
    updateChoreography: (updater: (p: any) => any) => {
      const next = updater({
        dustBurst: null,
        bossHandSlam: null,
        bossHandSlamWave: null,
        enemySpotlight: null,
      });
      if (next.bossHandSlamWave) capturedWave = next.bossHandSlamWave;
      if (next.dustBurst) dustBurstCount += 1;
    },
    emitFloatingNumber: () => {},
    emitConduit: () => {},
    triggerShake: () => {},
    triggerHitstop: () => {},
    fireApCommitFlash: () => {},
    getBeatTiming: () => ({ durationMs: waveBeat.durationMs, impactRatio: waveBeat.impactRatio, speed: 1 as const }),
  };
  waveBeat.onStart?.(mockCtx as any);
  assertOk(capturedWave !== null, 'Wave beat.onStart emits bossHandSlamWave');
  const waveData = capturedWave as unknown as {
    items: Array<{ cardId: string; slotIndex: number; delayMs: number; openMs: number; useLeftHand?: boolean }>;
  };
  assert.equal(waveData.items.length, 3, 'bossHandSlamWave schedules all 3 cards');
  assert.equal(waveData.items[2].delayMs, 420, 'The dealing machine gets 420ms to start up and turn');
  assert.equal(waveData.items[1].delayMs, 690, 'The cards leave it 270ms apart, the one he takes first comes last');
  assert.equal(waveData.items[0].delayMs, 960, 'All three lie there before he reaches for the first');
  assert.equal(
    waveData.items.map((item) => item.openMs).join(),
    offsets.join(),
    'His hand and the staggered impacts agree on when each card is open',
  );
  assertOk(
    waveData.items.every((item) => item.useLeftHand === item.slotIndex <= 1),
    'Each hand covers the slots on its own side of the clock',
  );

  // Verify incremental staggered presentedState updates as each card lands
  let sim = plan.initialPresented;
  assert.equal(sim.enemyMinions.length, 0, 'No newly dropped enemies on desk before wave lands');
  for (let i = 0; i < waveBeat.staggeredImpacts.length; i++) {
    const sub = waveBeat.staggeredImpacts[i];
    if (sub.applyToPresented) sim = sub.applyToPresented(sim, s1t3);
    sub.onImpact?.(mockCtx as any);
    assert.equal(
      sim.enemyMinions.length,
      i + 1,
      `Enemy card #${i + 1} appears on desk immediately as he drops it into its place`,
    );
    assert.equal(sim.enemyMinions[i].cardId, dropEvs[i].cardId);
  }
  assert.equal(dustBurstCount, 3, 'Every staggered landing fires its own dust impact');

  // Verify defensive direct applyToPresented reconciliation never leaves missing cards
  const directSim = waveBeat.applyToPresented!(plan.initialPresented, s1t3);
  assert.equal(directSim.enemyMinions.length, 3, 'Direct applyToPresented reconciles all 3 dropped cards');

  // Verify 3 contiguous 2000ms ENEMY_CARD_SPOTLIGHT beats immediately follow the wave landing
  const waveBeatIdx = plan.beats.indexOf(waveBeat);
  const spotlightBeats = plan.beats.filter((b) => b.kind === 'ENEMY_CARD_SPOTLIGHT');
  assert.equal(spotlightBeats.length, 3, 'Every dropped card gets its own ENEMY_CARD_SPOTLIGHT beat (3/3)');
  for (let i = 0; i < 3; i++) {
    const sb = plan.beats[waveBeatIdx + 1 + i];
    assert.equal(sb.kind, 'ENEMY_CARD_SPOTLIGHT', `Spotlight #${i + 1} immediately follows wave drop in order`);
    assert.equal(sb.durationMs, 2000, `Spotlight #${i + 1} duration is exactly 2000ms (2s @ 1x)`);
    assert.equal(sb.cameraHint, `enemy_slot_${dropEvs[i].target!.slotIndex}`, `Spotlight #${i + 1} frames its exact slot`);
    if (i > 0) {
      assert.equal(sb.tightBufferMs, 0, `Spotlight #${i + 1} rotates immediately with zero blank flash`);
    }

    let capturedSpot: {
      nonce: number;
      cardId: string;
      instanceId?: string;
      slotIndex: number;
      index?: number;
      total?: number;
    } | null = null;
    sb.onStart?.({
      ...mockCtx,
      updateChoreography: (updater: (p: any) => any) => {
        const next = updater({ enemySpotlight: null });
        if (next.enemySpotlight) capturedSpot = next.enemySpotlight;
      },
    } as any);
    assertOk(capturedSpot !== null, `Spotlight #${i + 1} sets enemySpotlight choreography`);
    const sp = capturedSpot as unknown as {
      cardId: string;
      instanceId?: string;
      slotIndex: number;
      index?: number;
      total?: number;
    };
    assert.equal(sp.cardId, dropEvs[i].cardId, `Spotlight #${i + 1} matches dropped cardId`);
    assert.equal(sp.instanceId, dropEvs[i].targetId, `Spotlight #${i + 1} matches exact instanceId`);
    assert.equal(sp.index, i + 1, `Spotlight #${i + 1} carries 1-based index`);
    assert.equal(sp.total, 3, `Spotlight #${i + 1} carries total=3`);
  }

  // Verify reducedMotion still drops all 3 cards cleanly and emits 3x2000ms spotlights
  const rmPlan = compileChoreographyBeats(s1t2, s1t3, s1t3.lastEvents, [0, 1, 5], true, 'en');
  const rmWave = rmPlan.beats.find((b) => b.kind === 'ENEMY_CARD_DROP_IN')!;
  assert.equal(rmWave.staggeredImpacts?.length, 3, 'reducedMotion wave still lands all 3 cards');
  const rmSpots = rmPlan.beats.filter((b) => b.kind === 'ENEMY_CARD_SPOTLIGHT');
  assert.equal(rmSpots.length, 3, 'reducedMotion still emits all 3 rotating 2s spotlights');
  assert.equal(
    rmSpots.every((b) => b.durationMs === 2000),
    true,
    'reducedMotion spotlights remain 2000ms',
  );

  console.log('[PASS] Edge Case 14: Cohesive staggered multi-card enemy wave landing + N×2000ms rotating spotlights verified');
}

// ---------------------------------------------------------------------------
// Edge Case 15: 5-Slot Cards & Waiting-Area Cards Activation + Staggered Vanish Choreography
// ---------------------------------------------------------------------------
{
  const collectChoreography = (
    beats: ReturnType<typeof compileChoreographyBeats>['beats'],
    initial: GameState,
    truth: GameState,
  ) => {
    const activations: Array<{
      zone: string;
      targetId: string;
      tone: string;
      compact?: boolean;
      intensity?: number;
      beatKind: string;
    }> = [];
    const vanishes: Array<{
      reason: string;
      items: Array<{ playId: string; delayMs: number; durationMs: number; cardId: string }>;
      beatKind: string;
    }> = [];
    let presented = initial;

    for (const beat of beats) {
      const mockCtx = {
        updateChoreography: (updater: (p: any) => any) => {
          const next = updater({
            shockDimNonce: 0,
            bossDamageNonce: 0,
            bossAttackNonce: 0,
            bossCurseNonce: 0,
            bossLoomNonce: 0,
            dustBurst: null,
            paperShatter: null,
            cardFlight: null,
            cardExit: null,
            stampTrigger: null,
            shieldRipple: null,
            shieldFortify: null,
            playerHqHit: null,
            statuePulse: null,
            statuePulses: {
              CT: { nonce: 0, delta: 0, afterValue: 0 },
              FS: { nonce: 0, delta: 0, afterValue: 0 },
              RO: { nonce: 0, delta: 0, afterValue: 0 },
            },
            minionLunge: null,
            minionHit: null,
            minionIncapacitate: null,
            ongoingPulse: null,
            cardActivations: [],
            stagedPolicyVanish: null,
            enemyExit: null,
            curseExit: null,
            enemySpotlight: null,
            bossHandSlam: null,
            bossHandSlamWave: null,
            bossCurseFling: null,
            enemyHqFlap: null,
            enemyHqNixie: null,
          });
          if (Array.isArray(next.cardActivations) && next.cardActivations.length > 0) {
            for (const act of next.cardActivations) {
              activations.push({
                zone: act.zone,
                targetId: act.targetId,
                tone: act.tone,
                compact: act.compact,
                intensity: act.intensity,
                beatKind: beat.kind,
              });
            }
          }
          if (next.stagedPolicyVanish) {
            vanishes.push({
              reason: next.stagedPolicyVanish.reason,
              items: next.stagedPolicyVanish.items.map((it: any) => ({
                playId: it.playId,
                delayMs: it.delayMs,
                durationMs: it.durationMs,
                cardId: it.cardId,
              })),
              beatKind: beat.kind,
            });
          }
        },
        emitFloatingNumber: () => {},
        emitConduit: () => {},
        triggerShake: () => {},
        triggerHitstop: () => {},
        fireApCommitFlash: () => {},
        getBeatTiming: () => ({
          durationMs: beat.durationMs,
          impactRatio: beat.impactRatio,
          speed: 1 as const,
        }),
      };

      beat.onStart?.(mockCtx as any);
      if (beat.staggeredImpacts && beat.staggeredImpacts.length > 0) {
        for (const sub of beat.staggeredImpacts) {
          if (sub.applyToPresented) presented = sub.applyToPresented(presented, truth);
          sub.onImpact?.(mockCtx as any);
        }
        if (beat.applyToPresented) presented = beat.applyToPresented(presented, truth);
      } else {
        if (beat.applyToPresented) presented = beat.applyToPresented(presented, truth);
        beat.onImpact?.(mockCtx as any);
      }
    }

    return { activations, vanishes, presented };
  };

  // 15A: Deployment activation for 5-slot institution, 5-slot regime, shield fortify, and waiting-area policy
  let st = createInitialState(2, 'historical');
  const poolCard = st.hand.find((c) => c.cardId === 'gl_reserve_pool')!;
  const afterPool = gameReducer(st, { type: 'PLAY_CARD', cardUid: poolCard.uid });
  const poolInst = afterPool.playerMinions.find((m) => m.cardId === 'gl_reserve_pool')!;
  const poolPlan = compileChoreographyBeats(st, afterPool, afterPool.lastEvents, [0, 1, 5]);
  const poolRes = collectChoreography(poolPlan.beats, poolPlan.initialPresented, afterPool);
  assertOk(
    poolRes.activations.some(
      (a) => a.zone === 'player_minion' && a.targetId === poolInst.instanceId,
    ),
    'Deploying 5-slot institution triggers player_minion activation',
  );

  const cbCard = afterPool.hand.find((c) => c.cardId === 'ar2_currency_board')!;
  const afterCb = gameReducer(afterPool, { type: 'PLAY_CARD', cardUid: cbCard.uid });
  const cbInst = afterCb.playerOngoing.find((o) => o.cardId === 'ar2_currency_board')!;
  const cbPlan = compileChoreographyBeats(afterPool, afterCb, afterCb.lastEvents, [0, 1, 5]);
  const cbRes = collectChoreography(cbPlan.beats, cbPlan.initialPresented, afterCb);
  assertOk(
    cbRes.activations.some(
      (a) => a.zone === 'player_ongoing' && a.targetId === cbInst.instanceId,
    ),
    'Installing 5-slot regime/project triggers player_ongoing activation',
  );

  const { state: withBlindaje, uid: blindajeUid } = addCardToHand(afterCb, 'ar2_imf_blindaje');
  const afterBlindaje = gameReducer(withBlindaje, {
    type: 'PLAY_CARD',
    cardUid: blindajeUid,
    targets: { shieldTargetId: poolInst.instanceId },
  });
  const stagedBlindaje = afterBlindaje.stagedPolicyCards[0];
  const blindajePlan = compileChoreographyBeats(
    withBlindaje,
    afterBlindaje,
    afterBlindaje.lastEvents,
    [0, 1, 5],
  );
  const blindajeRes = collectChoreography(
    blindajePlan.beats,
    blindajePlan.initialPresented,
    afterBlindaje,
  );
  assertOk(
    blindajeRes.activations.some(
      (a) =>
        a.zone === 'staged_policy' &&
        a.targetId === stagedBlindaje.playId &&
        a.compact === true,
    ),
    'Landing a short-term policy triggers compact waiting-area staged_policy activation',
  );
  assertOk(
    blindajeRes.activations.some(
      (a) =>
        a.zone === 'player_minion' &&
        a.targetId === poolInst.instanceId &&
        a.beatKind === 'SHIELD_FORTIFY',
    ),
    'Fortifying a 5-slot shield triggers player_minion activation on SHIELD_FORTIFY',
  );

  // 15B: Turn-end activations across ALL 5-slot card types + waiting-area settle & staggered vanish
  let endBase: GameState = {
    ...afterBlindaje,
    stats: { CT: 75, FS: 75, RO: 75 },
    boss: { ...afterBlindaje.boss, power: 60 },
    policyPlaysLeft: 2,
    playerOngoing: [
      {
        ...cbInst,
        slotIndex: 0,
        projectProgress: 1,
        projectTarget: 2,
      },
      {
        instanceId: 'ong_cap_15',
        cardId: 'gl_capital_control',
        side: 'player',
        name: CARD_CATALOG.gl_capital_control.name,
        tags: ['capital_control'],
        forbidTags: [],
        slotIndex: 1,
        blocksCurseInjections: true,
        halvesPierceDamage: true,
      },
    ],
    playerMinions: [
      {
        ...poolInst,
        slotIndex: 2,
        hp: 34,
        baseMaxHp: 20,
        retaliateDamage: 6,
      },
      {
        instanceId: 'pm_tax_15',
        cardId: 'gl_tax_bureau',
        side: 'player',
        name: CARD_CATALOG.gl_tax_bureau.name,
        hp: 12,
        baseMaxHp: 12,
        guardStat: 'RO',
        tags: ['institution'],
        slotIndex: 3,
      },
      {
        instanceId: 'pm_sec_15',
        cardId: 'intl_sweden_securum',
        side: 'player',
        name: CARD_CATALOG.intl_sweden_securum.name,
        hp: 18,
        baseMaxHp: 18,
        guardStat: 'FS',
        tags: ['institution', 'shield'],
        slotIndex: 4,
      },
    ],
    enemyMinions: [
      {
        instanceId: 'em_mob_15',
        cardId: 'em_bank_run_mob',
        side: 'enemy',
        name: CARD_CATALOG.em_bank_run_mob.name,
        hp: 36, // survives 12 Currency Board + 6 Tax Bureau -> attacks FS shield -> triggers SHIELD_INTERCEPT + INSTITUTION_RETALIATE!
        baseMaxHp: 36,
        enemyRole: 'striker',
        tags: ['bank_run'],
        slotIndex: 0,
      },
    ],
  };
  // Play a second short-term policy so waiting strip has 2 stacked cards for chronological top-to-bottom vanish
  const addFx = addCardToHand(endBase, 'gl_fx_intervene');
  endBase = gameReducer(addFx.state, {
    type: 'PLAY_CARD',
    cardUid: addFx.uid,
    targets: { enemyTargetId: 'em_mob_15' },
  });
  assert.equal(endBase.stagedPolicyCards.length, 2, 'Waiting area has 2 staged policy cards before END_TURN');

  const afterEnd = gameReducer(endBase, { type: 'END_TURN' });
  const endPlan = compileChoreographyBeats(endBase, afterEnd, afterEnd.lastEvents, [0, 1, 5]);
  const endRes = collectChoreography(endPlan.beats, endPlan.initialPresented, afterEnd);

  assertOk(
    endRes.activations.some(
      (a) =>
        a.zone === 'player_ongoing' &&
        a.targetId === cbInst.instanceId &&
        a.beatKind === 'PROJECT_DETONATE' &&
        (a.intensity ?? 0) > 1.2,
    ),
    '2/2 Project completion triggers amplified player_ongoing activation on PROJECT_DETONATE',
  );
  assertOk(
    endRes.activations.some(
      (a) =>
        a.zone === 'player_ongoing' &&
        a.targetId === 'ong_cap_15' &&
        a.beatKind === 'ONGOING_PULSE',
    ),
    'Ongoing regime turn-end tick triggers player_ongoing activation',
  );
  assertOk(
    endRes.activations.some(
      (a) =>
        a.zone === 'player_minion' &&
        a.targetId === 'pm_tax_15' &&
        a.beatKind === 'INSTITUTION_STRIKE',
    ),
    'Tax Bureau auto-attack triggers player_minion activation on INSTITUTION_STRIKE',
  );
  assertOk(
    endRes.activations.some(
      (a) =>
        a.zone === 'player_minion' &&
        a.targetId === 'pm_sec_15' &&
        a.beatKind === 'ONGOING_PULSE',
    ),
    'Passive/healing institution tick triggers player_minion activation',
  );
  assertOk(
    endRes.activations.some(
      (a) =>
        a.zone === 'player_minion' &&
        a.targetId === poolInst.instanceId &&
        a.beatKind === 'SHIELD_INTERCEPT',
    ),
    'Shield block triggers player_minion activation on SHIELD_INTERCEPT',
  );
  assertOk(
    endRes.activations.some(
      (a) =>
        a.zone === 'player_minion' &&
        a.targetId === poolInst.instanceId &&
        a.beatKind === 'INSTITUTION_RETALIATE',
    ),
    'Shield counter-attack triggers player_minion activation on INSTITUTION_RETALIATE',
  );

  const settleBeatIdx = endPlan.beats.findIndex((b) => b.kind === 'STAGED_POLICY_SETTLE');
  const vanishBeatIdx = endPlan.beats.findIndex((b) => b.kind === 'STAGED_POLICY_VANISH');
  assertOk(settleBeatIdx >= 0, 'END_TURN emits STAGED_POLICY_SETTLE beat for waiting-area cards');
  assert.equal(
    vanishBeatIdx,
    settleBeatIdx + 1,
    'STAGED_POLICY_VANISH immediately follows STAGED_POLICY_SETTLE',
  );

  const stagedSettleActs = endRes.activations.filter((a) => a.beatKind === 'STAGED_POLICY_SETTLE');
  assert.equal(stagedSettleActs.length, 2, 'Both waiting-area cards activate chronologically at turn end');
  assert.equal(stagedSettleActs[0].targetId, endBase.stagedPolicyCards[0].playId);
  assert.equal(stagedSettleActs[1].targetId, endBase.stagedPolicyCards[1].playId);

  assert.equal(endRes.vanishes.length, 1, 'Turn-end emits one cohesive chronological vanish trigger');
  assert.equal(endRes.vanishes[0].reason, 'turn_end');
  assert.equal(endRes.vanishes[0].items.length, 2, 'Vanish trigger includes both staged policies in order');
  assert.equal(endRes.vanishes[0].items[0].playId, endBase.stagedPolicyCards[0].playId);
  assert.equal(endRes.vanishes[0].items[1].playId, endBase.stagedPolicyCards[1].playId);
  assertOk(
    endRes.vanishes[0].items[1].delayMs > endRes.vanishes[0].items[0].delayMs,
    'Turn-end vanish staggers chronologically top-to-bottom',
  );
  assert.equal(
    endRes.presented.stagedPolicyCards.length,
    0,
    'Waiting-area cards clear cleanly during STAGED_POLICY_VANISH',
  );

  // Verify reducedMotion parity for waiting-area settle & vanish
  const rmEndPlan = compileChoreographyBeats(
    endBase,
    afterEnd,
    afterEnd.lastEvents,
    [0, 1, 5],
    true,
    'en',
  );
  const rmSettle = rmEndPlan.beats.find((b) => b.kind === 'STAGED_POLICY_SETTLE');
  const rmVanish = rmEndPlan.beats.find((b) => b.kind === 'STAGED_POLICY_VANISH');
  assertOk(rmSettle && rmVanish, 'reducedMotion preserves both waiting-area settle and vanish beats');
  assertOk(
    rmVanish.durationMs < endPlan.beats[vanishBeatIdx].durationMs,
    'reducedMotion vanish uses shorter calm fade duration',
  );

  console.log('[PASS] Edge Case 15: 5-slot & waiting-area activation + chronological top-to-bottom vanish choreography verified');
}

console.log('\nALL V4 ENGINE BOUNDARY & EDGE-CASE TESTS PASSED 100%!');
