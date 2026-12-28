import {
  CARD_CATALOG, buildDemoJumpState, createInitialState, gameReducer, getAvailableStages, getCountryMapper,
  getStageConfig, getSubturnBriefing, previewCardPlay, round1, transitionToNextStage, transitionToStage2,
} from './index';
import { isHistoricalEventCard } from './argentinaCampaign';
import type { CatalogCardId, CountryId, EnemyMinionCardId, GameState, PlayTargetSelection, StageNumber } from './types';
import {
  COUNTRY_SCENARIOS, getScenarioOutcome, getStageBannedCardTooltips, getStageSignatureCardTooltips,
} from '../data/scenarios';
import { getInterludeNewspaper } from '../data/interludeNewspapers';

function check(ok: unknown, label: string): asserts ok {
  if (!ok) throw new Error(label);
}

function endTurn(state: GameState): GameState {
  if (state.outcome !== 'ongoing') return state;
  const next = gameReducer(state, { type: 'END_TURN' });
  const snap = next.historyTrace.at(-1)!;
  const preview = state.enemyNextAction;
  check(snap.bossPower === preview.crisisThreshold.projectedFinalP, 'Incorrect final pressure forecast');
  for (const stat of ['CT', 'FS', 'RO'] as const) {
    check(preview.projectedTurnEndNetDamage[stat] === Math.max(0, state.stats[stat] - snap.stats[stat]),
      'Incorrect turn-end forecast for ' + stat);
  }
  return next;
}

type Play = CatalogCardId | [CatalogCardId, EnemyMinionCardId | 'BOSS'];
function play(state: GameState, order: Play[]): GameState {
  for (const step of order) {
    if (state.outcome !== 'ongoing') break;
    const [card, target] = typeof step === 'string' ? [step, undefined] : step;
    const cardUid = state.hand.find(c => c.cardId === card)?.uid;
    check(cardUid, 'Missing card ' + card);
    const targets: PlayTargetSelection = {};
    if (target === 'BOSS') {
      targets.targetBoss = true;
    } else if (target) {
      targets.enemyTargetId = state.enemyMinions.find(
        (m) => m.cardId === target && !m.incapacitated && m.hp > 0,
      )?.instanceId;
      check(targets.enemyTargetId, 'Missing target ' + target);
    }
    if (state.playerMinions.length > 0) {
      targets.shieldTargetId = state.playerMinions[0].instanceId;
    }
    const preview = previewCardPlay(state, cardUid, targets);
    check(preview.playable, `Unplayable ${card} ${preview.reason} (${state.country} S${state.stage}.${state.subturn} ${JSON.stringify(state.stats)})`);
    state = gameReducer(state, { type: 'PLAY_CARD', cardUid, targets });
    check(JSON.stringify(preview.apPreview?.after) === JSON.stringify(state.macro), 'Card preview mismatch ' + card);
  }
  for (const card of state.hand.filter((c, i) => i < state.hand.length - 3 && CARD_CATALOG[c.cardId].category !== 'curse')) {
    state = gameReducer(state, { type: 'DISCARD_CARD', cardUid: card.uid });
  }
  return endTurn(state);
}

const countries: CountryId[] = ['argentina', 'germany', 'zimbabwe'];
check(COUNTRY_SCENARIOS.map(c => c.id).join() === countries.join(), 'Country list');
for (const country of countries) {
  for (const stage of getAvailableStages(country)) {
    const cfg = getStageConfig(stage, country);
    const mapper = getCountryMapper(country, stage);
    const signatures = getStageSignatureCardTooltips(stage, country);
    const locks = getStageBannedCardTooltips(stage, country);
    check(signatures.every(c => cfg.freeDeckBase.includes(c.cardId)), 'Signature missing in random deck: ' + country + stage);
    check(locks.every(c => c.banReasonEn && c.banReasonZh && c.kind === 'banned'), 'Missing lock rationale');

    for (const turn of cfg.subturns) {
      const state = buildDemoJumpState(stage, turn.subturn, 'A', country);
      check(state.country === country && state.subturn === turn.subturn && state.outcome === 'ongoing', 'Demo jump ' + country + ' S' + stage + '.' + turn.subturn + ' got ' + state.outcome);
      check(state.turnYearLabel === turn.yearLabel, 'Turn date');
      check(state.hand.filter(c => state.turnDeal!.uids.includes(c.uid)).map(c => c.cardId).join() === turn.historicalHand.join(), 'Historical hand mismatch ' + country + stage + '.' + turn.subturn);
      check(state.hand.length <= 10 && state.hand.every(c => CARD_CATALOG[c.cardId]), 'Invalid historical cards');
      check(state.macro.inflationPct === mapper.mapInflationPct(state.stats.CT), 'Wrong inflation model');
      const { reserves, deposits } = state.macro.tAccount;
      check(state.macro.reserveRatioPct === round1(100 * reserves / deposits), 'Ledger and reserve ratio disagree');
      const modesToCheck: Array<'historical' | 'random'> = stage <= 2 && turn.subturn <= 4 ? ['historical', 'random'] : ['historical'];
      for (const mode of modesToCheck) {
        const briefing = getSubturnBriefing(stage, turn.subturn, mode, 'A', country);
        check(briefing.bodyEn.length > 60 && briefing.bodyZh.length > 35, 'Missing bilingual briefing');
        if (mode === 'historical' && country !== 'argentina') {
          check(briefing.headlineZh === turn.headline.zh, 'Wrong country briefing');
        }
        if (mode === 'random') {
          const combined = `${briefing.headlineZh} ${briefing.headlineEn} ${briefing.bodyZh} ${briefing.bodyEn}`;
          check(
            !/阿根廷|德国|津巴布韦|墨西哥|Argentina|Germany|Zimbabwe|Mexico|1946|1989|2001/i.test(combined),
            'Country leak in random briefing: ' + briefing.key,
          );
        }
      }
    }

    if (stage <= 2) {
      // The player must be able to win and lose in a random game, and every seed
      // deals truly varied hands from the complete player deck without forced milestones.
      let victories = 0;
      const seenOpeningHands = new Set<string>();
      const cardFreq = new Map<string, number>();
      for (let seed = 1; seed <= 40; seed++) {
        let state = createInitialState(stage, 'random', seed, country);
        const replay = createInitialState(stage, 'random', seed, country);
        check(JSON.stringify(state.hand) === JSON.stringify(replay.hand), 'Seeded draw');
        check(
          JSON.stringify(state.enemyMinions.map((m) => m.cardId)) ===
            JSON.stringify(replay.enemyMinions.map((m) => m.cardId)),
          'Seeded enemy wave',
        );
        seenOpeningHands.add(state.hand.map((c) => c.cardId).sort().join(','));
        for (const c of state.hand) {
          cardFreq.set(c.cardId, (cardFreq.get(c.cardId) ?? 0) + 1);
        }
        while (state.outcome === 'ongoing') {
          check(state.hand.length <= 10 && state.hand.length >= 5, 'Short hand in random mode');
          for (const card of state.hand) {
            if (state.outcome !== 'ongoing') break;
            state = gameReducer(state, { type: 'PLAY_CARD', cardUid: card.uid });
          }
          // This seeded strategy cycles unused cards to keep its next draw open.
          for (const c of state.hand) {
            state = gameReducer(state, { type: 'DISCARD_CARD', cardUid: c.uid });
          }
          state = endTurn(state);
        }
        if (state.outcome !== 'defeat') victories++;
      }
      check(seenOpeningHands.size >= 36, 'Random opening hands too repetitive: ' + seenOpeningHands.size);
      check(Math.max(...cardFreq.values()) < 40, 'No card should be forced into every random opening hand');
      check(victories > 0 && victories < 40, 'Random outcome distribution ' + country + stage + ' wins=' + victories);
    }
  }
}

// What history really did (the gold-edged cards) is drawn in its own turn, whatever is in the way: a hand full of kept
// cards, or a curse carried over from the stage before. Nothing else in a full hand is given up for it than it needs.
let guaranteedDraws = 0;
for (const country of countries) {
  for (const stage of getAvailableStages(country)) {
    for (const turn of getStageConfig(stage, country).subturns) {
      const where = `${country} S${stage}.${turn.subturn}`;
      const events = turn.historicalEventCardIds ?? [];
      check(events.length > 0, 'No card marked as real history: ' + where);
      check(events.every((id) => turn.historicalHand.includes(id)), 'History card outside its own hand: ' + where);
      const drawn = buildDemoJumpState(stage, turn.subturn, 'A', country);
      check(events.every((id) => drawn.hand.some((c) => c.cardId === id) && isHistoricalEventCard(drawn, id)), 'Gold edge missing: ' + where);
      if (turn.subturn === 1) continue;

      for (const kept of [6, 8, 10]) {
        for (const curse of [false, true]) {
          const before = structuredClone(buildDemoJumpState(stage, turn.subturn - 1, 'A', country));
          before.stats = { CT: 95, FS: 95, RO: 95 };
          before.enemyMinions = [];
          before.playerOngoing = [];
          before.completedProjectIds = [];
          before.hand = Array.from({ length: kept }, (_, i) => ({ uid: `kept_${i}`, cardId: 'gl_clearing_house' as const }));
          if (curse) before.drawPile.unshift('curse_capital_flight');
          const after = gameReducer(before, { type: 'END_TURN' });
          check(after.outcome === 'ongoing' && after.subturn === turn.subturn, 'Could not reach ' + where + ' got ' + after.outcome);
          check(after.hand.length <= 10, 'Hand limit broken: ' + where);
          for (const id of events) {
            check(
              after.hand.some((c) => c.cardId === id && after.turnDeal!.uids.includes(c.uid)),
              `${id} was not drawn in ${where} with ${kept} cards kept${curse ? ' and a curse waiting' : ''}`,
            );
          }
          const gone = kept - after.hand.filter((c) => c.uid.startsWith('kept_')).length;
          check(gone <= Math.max(0, kept + events.length - 10) + (after.turnDeal!.overflow.length > 5 ? 1 : 0), `Too many kept cards lost in ${where}: ${gone}`);
          check(gone === (after.turnDeal!.displaced?.length ?? 0), 'Displaced cards are reported: ' + where);
          guaranteedDraws += 1;
        }
      }
    }
  }
}
console.log('[PASS] History cards are always drawn and gold-edged (' + guaranteedDraws + ' crowded hands)');

const finale: Record<CountryId, Play[]> = {
  argentina: [['gl_rate_hike', 'em_policy_gridlock'], 'ar1_plan_bonex', 'intl_germany_dm_reform'],
  germany: [['gl_debt_restructure', 'em_vulture_fund'], ['gl_fx_intervene', 'em_credit_downgrade'], ['gl_rate_hike', 'em_debt_spiral_core']],
  zimbabwe: [['intl_swiss_ela', 'em_credit_downgrade'], ['gl_fiscal_austerity', 'em_credit_downgrade'], ['gl_fiscal_austerity', 'BOSS']],
};

for (const country of countries) {
  const lastTurn = (stage: StageNumber) => getStageConfig(stage, country).subturns.length;
  const stage1 = play(buildDemoJumpState(1, lastTurn(1), 'A', country), finale[country]);
  check(stage1.outcome.endsWith('victory'), country + ' stage one: ' + stage1.outcome + ' P=' + stage1.boss.power);
  for (const type of ['historical_reset', 'carry_over'] as const) {
    const stage2 = transitionToStage2(stage1, { type });
    check(stage2.country === country && stage2.stage === 2 && stage2.subturn === 1, 'Country reset at transition');
    check(stage2.boss.id === getStageConfig(2, country).boss.id, 'Wrong stage-two boss');
    if (country === 'zimbabwe') check(stage2.hand.some(c => c.cardId === 'curse_black_fx') === (type === 'carry_over'), 'Inherited curse');
  }
  let final = buildDemoJumpState(2, lastTurn(2), 'B', country);
  const plans: Record<CountryId, Play[]> = {
    argentina: [['gl_debt_restructure', 'em_vulture_fund'], ['gl_fx_intervene', 'BOSS'], 'gl_emergency_decree'],
    germany: [['gl_rate_hike', 'em_panic_rumor'], ['gl_fx_intervene', 'em_vulture_fund'], 'gl_ela_window'],
    zimbabwe: ['intl_germany_dm_reform', ['intl_swiss_ela', 'em_speculative_attack'], ['gl_rate_hike', 'em_contagion_core']],
  };
  final = play(final, plans[country]);
  check(final.outcome === 'clean_victory', country + ' stage two clean victory (got ' + final.outcome + ' P=' + final.boss.power + ')');
  check(getScenarioOutcome(final).zh.length > 20, 'Outcome summary');
}

// Carry-over and multi-stage branches exercise ALL 11 stages & 58 turns across AR, DE, ZW
// (Argentina 9+6+4+2 = 21T; Germany 6+5+5+7 = 23T; Zimbabwe 5+3+6 = 14T).
const carryPlans: Record<CountryId, Play[][][]> = {
  argentina: [
    [
      ['ar1_bcra_nationalize', 'ar1_price_commission', ['gl_deficit_print', 'em_credit_downgrade']],
      [['gl_fiscal_austerity', 'em_sovereign_debt'], 'gl_tax_bureau', ['gl_rate_hike', 'em_panic_rumor']],
      [['gl_price_control', 'em_fiscal_deficit'], ['gl_deficit_print', 'em_fiscal_deficit'], 'ar1_price_commission', 'intl_brazil_urv'],
      ['ar1_rodrigazo_adjust', ['gl_price_control', 'em_wage_price_spiral'], 'intl_brazil_urv'],
      ['gl_forward_guidance', ['gl_fx_intervene', 'em_credit_crunch'], 'gl_ela_window'],
      [['gl_reserve_release', 'em_margin_call'], ['gl_debt_restructure', 'em_debt_spiral_core']],
      ['intl_germany_kfw', 'ar1_austral_plan', ['ar1_indep_charter_draft', 'em_fiscal_deficit']],
      [['gl_rate_hike', 'em_wage_price_spiral'], 'curse_black_fx'],
      [['gl_rate_hike', 'em_policy_gridlock'], 'ar1_plan_bonex'],
    ],
    [
      ['gl_reserve_pool', 'intl_brazil_urv', ['gl_deficit_print', 'em_flight_wave'], 'ar2_currency_board'],
      ['gl_forward_guidance', ['gl_fx_intervene', 'em_sovereign_debt'], ['gl_reserve_release', 'em_margin_call'], 'gl_clearing_house'],
      [['gl_debt_restructure', 'em_fiscal_deficit'], 'intl_swiss_swap_line'],
      [['gl_debt_restructure', 'em_debt_spiral_core'], ['gl_fiscal_austerity', 'em_capital_strike'], 'intl_sweden_securum', 'intl_chile_float'],
      [['gl_fx_intervene', 'em_bank_run_mob'], ['gl_rate_hike', 'em_bank_run_mob'], ['intl_swiss_ela', 'em_vulture_fund']],
      [['gl_debt_restructure', 'em_vulture_fund'], ['gl_fx_intervene', 'BOSS'], 'gl_emergency_decree'],
    ],
    [
      ['gl_tax_bureau', ['gl_deficit_print', 'em_fiscal_deficit'], ['gl_price_control', 'em_panic_rumor'], 'curse_black_fx'],
      ['intl_germany_dm_reform', ['gl_debt_restructure', 'em_vulture_fund'], 'curse_black_fx'],
      ['gl_policy_committee', ['gl_fx_intervene', 'em_margin_call'], ['gl_rate_hike', 'em_credit_crunch'], 'intl_swiss_swap_line'],
      ['intl_germany_dm_reform', ['gl_debt_restructure', 'em_debt_spiral_core'], ['gl_fiscal_austerity', 'em_shadow_mint'], 'curse_black_fx'],
    ],
    [
      ['intl_germany_dm_reform', ['gl_fiscal_austerity', 'em_policy_gridlock'], ['gl_zero_deficit_anchor', 'em_capital_strike']],
      ['gl_emergency_decree', ['gl_debt_restructure', 'em_vulture_fund'], ['gl_zero_deficit_anchor', 'em_speculative_attack'], ['gl_fx_intervene', 'BOSS']],
    ],
  ],
  germany: [
    [
      [['gl_rate_hike', 'em_fiscal_deficit'], ['gl_deficit_print', 'em_panic_rumor']],
      [['gl_fiscal_austerity', 'em_policy_gridlock'], ['gl_debt_restructure', 'em_sovereign_debt'], 'gl_tax_bureau'],
      [['gl_fx_intervene', 'em_credit_downgrade'], 'intl_brazil_urv', ['gl_debt_restructure', 'em_wage_price_spiral']],
      [['gl_deficit_print', 'em_fiscal_deficit'], ['gl_rate_hike', 'em_fiscal_deficit'], ['gl_fx_intervene', 'em_shadow_mint']],
      [['gl_rate_hike', 'em_speculative_attack'], 'gl_clearing_house', 'intl_germany_rentenmark'],
      [['gl_debt_restructure', 'em_vulture_fund'], ['gl_fx_intervene', 'em_credit_downgrade'], ['gl_rate_hike', 'em_debt_spiral_core']],
    ],
    [
      [['gl_debt_restructure', 'em_shadow_mint'], ['gl_deficit_print', 'em_shadow_mint'], ['gl_fx_intervene', 'BOSS']],
      [['gl_debt_restructure', 'em_fiscal_deficit'], ['gl_deficit_print', 'em_fiscal_deficit']],
      [['gl_fx_intervene', 'em_credit_downgrade'], ['gl_rate_hike', 'em_parallel_dollar'], 'curse_black_fx'],
      ['intl_germany_dm_reform', ['gl_fx_intervene', 'em_capital_strike'], ['gl_fiscal_austerity', 'em_supply_bottleneck']],
      [['gl_rate_hike', 'em_panic_rumor'], ['gl_fx_intervene', 'em_vulture_fund'], 'gl_ela_window'],
    ],
    [
      [['gl_fx_intervene', 'em_flight_wave'], ['gl_rate_hike', 'em_flight_wave']],
      [['gl_rate_hike', 'em_speculative_attack'], 'gl_clearing_house', ['gl_fx_intervene', 'BOSS'], 'intl_chile_float'],
      [['gl_rate_hike', 'em_fiscal_deficit'], ['gl_fiscal_austerity', 'em_parallel_dollar'], 'gl_forward_guidance', 'intl_germany_kfw'],
      ['intl_swiss_swap_line', ['gl_reserve_release', 'em_capital_strike'], 'curse_black_fx'],
      [['gl_zero_deficit_anchor', 'em_speculative_attack'], ['gl_debt_restructure', 'em_debt_spiral_core'], ['gl_rate_hike', 'em_credit_crunch'], ['gl_fx_intervene', 'BOSS']],
    ],
    [
      [['gl_fiscal_austerity', 'em_policy_gridlock'], 'gl_clearing_house', 'gl_forward_guidance', 'gl_policy_committee'],
      [['gl_debt_restructure', 'em_capital_strike'], ['gl_rate_hike', 'em_fiscal_deficit'], ['gl_fiscal_austerity', 'em_credit_crunch']],
      [['gl_debt_restructure', 'em_sovereign_debt'], 'gl_forward_guidance', ['intl_swiss_ela', 'em_contagion_core']],
      ['gl_forward_guidance', ['gl_fx_intervene', 'em_panic_rumor']],
      [['gl_deficit_print', 'em_fiscal_deficit'], ['gl_zero_deficit_anchor', 'em_fiscal_deficit'], 'gl_ela_window'],
      ['intl_germany_dm_reform', ['gl_rate_hike', 'em_capital_strike'], ['gl_fiscal_austerity', 'em_margin_call'], ['gl_zero_deficit_anchor', 'em_supply_bottleneck']],
      [['gl_debt_restructure', 'em_vulture_fund'], ['gl_rate_hike', 'em_speculative_attack'], ['intl_swiss_ela', 'em_wage_price_spiral'], ['gl_zero_deficit_anchor', 'BOSS']],
    ],
  ],
  zimbabwe: [
    [
      [['gl_fiscal_austerity', 'em_fiscal_deficit'], ['gl_fx_intervene', 'em_fiscal_deficit'], 'gl_tax_bureau', ['gl_deficit_print', 'em_shadow_mint']],
      [['gl_debt_restructure', 'em_vulture_fund'], ['gl_rate_hike', 'em_bank_run_mob']],
      ['intl_brazil_urv', ['gl_fx_intervene', 'em_parallel_dollar']],
      [['gl_debt_restructure', 'em_panic_rumor'], ['gl_rate_hike', 'em_supply_bottleneck']],
      [['intl_swiss_ela', 'em_credit_downgrade'], ['gl_fiscal_austerity', 'em_credit_downgrade'], ['gl_fiscal_austerity', 'BOSS']],
    ],
    [
      ['gl_reserve_pool', ['gl_fx_intervene', 'em_flight_wave'], ['gl_debt_restructure', 'em_bank_run_mob'], 'curse_black_fx'],
      [['gl_fx_intervene', 'em_credit_crunch'], ['gl_reserve_release', 'em_credit_crunch'], ['gl_fiscal_austerity', 'BOSS'], 'gl_clearing_house'],
      [['gl_rate_hike', 'em_speculative_attack'], 'curse_black_fx', ['intl_swiss_ela', 'em_parallel_dollar']],
    ],
    [
      [['gl_debt_restructure', 'em_speculative_attack'], ['gl_fx_intervene', 'em_speculative_attack'], ['gl_rate_hike', 'em_parallel_dollar']],
      ['intl_sweden_securum', ['gl_fx_intervene', 'em_panic_rumor'], 'intl_brazil_urv'],
      ['gl_forward_guidance', ['gl_reserve_release', 'em_capital_strike'], ['gl_rate_hike', 'em_credit_crunch'], 'gl_clearing_house'],
      ['intl_germany_dm_reform', ['gl_fiscal_austerity', 'em_fiscal_deficit'], ['gl_fiscal_austerity', 'em_shadow_mint']],
      [['gl_debt_restructure', 'em_vulture_fund'], ['gl_rate_hike', 'em_speculative_attack'], 'intl_brazil_urv'],
      [['gl_rate_hike', 'em_wage_price_spiral'], ['gl_fx_intervene', 'em_policy_gridlock'], 'gl_clearing_house', ['gl_zero_deficit_anchor', 'BOSS']],
    ],
  ],
};
let windows = 0;
let totalStagesCleared = 0;
for (const country of countries) {
  let state = createInitialState(1, 'historical', 42, country);
  for (const stage of getAvailableStages(country)) {
    if (stage > 1) {
      check(state.outcome.endsWith('victory'), country + ' cannot continue from stage ' + (stage - 1));
      // Always verify carry_over transition contract on every historical transition
      const carryProbe = transitionToNextStage(state, { type: 'carry_over' });
      check(
        carryProbe.country === country && carryProbe.stage === stage && carryProbe.subturn === 1,
        `${country} S${stage - 1}->S${stage} carry_over transition`,
      );
      // Exercise live carry_over playthrough on ZW S1->S2; use historical_reset where previous scripted end left distinct era baseline
      const transitionType = country === 'zimbabwe' && stage === 2 ? 'carry_over' : 'historical_reset';
      state = gameReducer(state, { type: 'TRANSITION_TO_NEXT_STAGE', choice: { type: transitionType } });
    }
    const turns = getStageConfig(stage, country).subturns.length;
    check(carryPlans[country][stage - 1].length === turns, country + ' stage ' + stage + ' plan covers every turn');
    windows += turns;
    for (const plan of carryPlans[country][stage - 1]) {
      if (state.outcome !== 'ongoing') continue;
      state = play(state, plan);
    }
    check(
      state.country === country && state.outcome.endsWith('victory'),
      `${country} S${stage} (${state.outcome} ${state.defeatReason} P=${state.boss.power}/${state.boss.maxControlP} ${JSON.stringify(state.stats)})`,
    );
    check(getScenarioOutcome(state).zh.length > 20 && getScenarioOutcome(state).en.length > 30, `Outcome summary ${country} S${stage}`);
    totalStagesCleared += 1;
  }
  console.log('[PASS] ' + country + ' full campaign (' + getAvailableStages(country).length + ' stages) ' + state.outcome + ' at P=' + state.boss.power);
}
check(totalStagesCleared === 11, `Expected 11 stages cleared across AR/DE/ZW, got ${totalStagesCleared}`);
check(windows === 58, `Expected 58 total historical turns across AR/DE/ZW, got ${windows}`);

// Verify all 8 historical interlude newspapers map cleanly and invalid transitions return null
const expectedInterludes: Array<[CountryId, StageNumber, StageNumber]> = [
  ['argentina', 1, 2],
  ['argentina', 2, 3],
  ['argentina', 3, 4],
  ['germany', 1, 2],
  ['germany', 2, 3],
  ['germany', 3, 4],
  ['zimbabwe', 1, 2],
  ['zimbabwe', 2, 3],
];
for (const [country, fromStage, toStage] of expectedInterludes) {
  const paper = getInterludeNewspaper(country, fromStage, toStage);
  check(paper !== null, `Expected interlude newspaper for ${country} S${fromStage}->S${toStage}`);
  check(
    paper.country === country && paper.fromStage === fromStage && paper.toStage === toStage,
    `Interlude newspaper metadata mismatch for ${country} S${fromStage}->S${toStage}`,
  );
  check(
    paper.heroImagePath.endsWith('_hero.webp') && paper.flatImagePath.endsWith('_flat.webp') && paper.summaryPoints.length === 5,
    `Interlude newspaper assets/summary check for ${paper.id}`,
  );
}
const nonExistentInterludes: Array<[CountryId, StageNumber, StageNumber]> = [
  ['argentina', 1, 3],
  ['argentina', 4, 1],
  ['germany', 2, 4],
  ['germany', 4, 1],
  ['zimbabwe', 3, 4],
  ['zimbabwe', 1, 3],
];
for (const [country, fromStage, toStage] of nonExistentInterludes) {
  check(
    getInterludeNewspaper(country, fromStage, toStage) === null,
    `Expected null interlude newspaper for non-existent ${country} S${fromStage}->S${toStage}`,
  );
}

// Every stage follows the dates of its own history: the turns run on without a gap, and each has its record.
for (const country of countries) {
  let end = 0;
  for (const stage of getAvailableStages(country)) {
    const cfg = getStageConfig(stage, country);
    check(cfg.historicalInflationRef.length === cfg.subturns.length + 1, 'One reference value per turn ' + country + stage);
    check(cfg.subturns.length >= 2, 'Too few turns ' + country + stage);
    cfg.subturns.forEach((turn, i) => {
      check(turn.subturn === i + 1, 'Turn numbers run on ' + country + stage);
      const until = Number(turn.until.slice(0, 4));
      check(until >= end && turn.yearLabel.includes(turn.until.slice(0, 4)), 'Date order ' + country + stage + ' ' + turn.yearLabel);
      end = until;
      check(turn.record.zh.length >= 8 && turn.record.zh.length <= 24 && turn.record.en.length <= 46, 'Recorded figure ' + turn.record.zh);
    });
  }
}
console.log('[PASS] ' + windows + ' historical windows across ' + totalStagesCleared + ' stages, 8 interlude newspapers, 240 seeded runs, previews, and ledgers');
