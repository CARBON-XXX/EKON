import {
  CARD_CATALOG, buildDemoJumpState, createInitialState, gameReducer, getCountryMapper,
  getStageConfig, getSubturnBriefing, previewCardPlay, round1, transitionToStage2,
} from './index';
import type { CatalogCardId, CountryId, EnemyMinionCardId, GameState, PlayTargetSelection } from './types';
import {
  COUNTRY_SCENARIOS, getScenarioOutcome, getStageBannedCardTooltips, getStageSignatureCardTooltips,
} from '../data/scenarios';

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
    check(preview.playable, 'Unplayable ' + card + ' ' + preview.reason);
    state = gameReducer(state, { type: 'PLAY_CARD', cardUid, targets });
    check(JSON.stringify(preview.apPreview?.after) === JSON.stringify(state.macro), 'Card preview mismatch ' + card);
  }
  return endTurn(state);
}

const countries: CountryId[] = ['argentina', 'germany', 'zimbabwe'];
check(COUNTRY_SCENARIOS.map(c => c.id).join() === countries.join(), 'Country list');
for (const country of countries) {
  for (const stage of [1, 2] as const) {
    const cfg = getStageConfig(stage, country);
    const mapper = getCountryMapper(country, stage);
    const signatures = getStageSignatureCardTooltips(stage, country);
    const locks = getStageBannedCardTooltips(stage, country);
    check(signatures.every(c => cfg.freeDeckBase.includes(c.cardId)), 'Signature missing in random deck');
    check(locks.every(c => c.banReasonEn && c.banReasonZh && c.kind === 'banned'), 'Missing lock rationale');

    for (const turn of cfg.subturns) {
      const state = buildDemoJumpState(stage, turn.subturn, 'A', country);
      check(state.country === country && state.subturn === turn.subturn && state.outcome === 'ongoing', 'Demo jump');
      check(state.turnYearLabel === turn.yearLabel, 'Turn date');
      check(state.hand.map(c => c.cardId).join() === turn.historicalHand.join(), 'Historical hand mismatch');
      check(state.hand.length === 5 && state.hand.every(c => CARD_CATALOG[c.cardId]), 'Invalid historical cards');
      check(state.macro.inflationPct === mapper.mapInflationPct(state.stats.CT), 'Wrong inflation model');
      const { reserves, deposits } = state.macro.tAccount;
      check(state.macro.reserveRatioPct === round1(100 * reserves / deposits), 'Ledger and reserve ratio disagree');
      for (const mode of ['historical', 'random'] as const) {
        const briefing = getSubturnBriefing(stage, turn.subturn, mode, 'A', country);
        check(briefing.bodyEn.length > 60 && briefing.bodyZh.length > 35, 'Missing bilingual briefing');
        if (country !== 'argentina') check(briefing.headlineZh === turn.headline.zh, 'Wrong country briefing');
      }
    }

    // The player must be able to win and lose in a random game. Milestones
    // remain in their historical decision window even after a reshuffle.
    let victories = 0;
    for (let seed = 1; seed <= 40; seed++) {
      let state = createInitialState(stage, 'random', seed, country);
      const replay = createInitialState(stage, 'random', seed, country);
      check(JSON.stringify(state.hand) === JSON.stringify(replay.hand), 'Seeded draw');
      while (state.outcome === 'ongoing') {
        const reserved = cfg.subturns.slice(state.subturn).flatMap(s => s.milestoneCardIds);
        check(state.hand.length === 5 && !state.hand.some(c => reserved.includes(c.cardId)), 'Early milestone or short hand');
        for (const card of state.hand) {
          if (state.outcome !== 'ongoing') break;
          state = gameReducer(state, { type: 'PLAY_CARD', cardUid: card.uid });
        }
        state = endTurn(state);
      }
      if (state.outcome !== 'defeat') victories++;
    }
    check(victories > 0 && victories < 40, 'Random outcome distribution ' + country + stage + ' wins=' + victories);
  }
}

const finale: Record<CountryId, Play[]> = {
  argentina: ['ar1_plan_bonex', 'ar1_indep_charter_draft'],
  germany: [['gl_deficit_print', 'em_speculative_attack'], ['gl_debt_restructure', 'em_parallel_dollar'], ['curse_black_fx', 'em_shadow_mint']],
  zimbabwe: [['gl_price_control', 'em_credit_downgrade'], ['intl_swiss_ela', 'em_panic_rumor']],
};

for (const country of countries) {
  const lastTurn = (stage: 1 | 2) => getStageConfig(stage, country).subturns.length;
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
    argentina: [['gl_debt_restructure', 'em_vulture_fund'], ['gl_rate_hike', 'em_speculative_attack'], ['intl_swiss_ela', 'em_contagion_core']],
    germany: [['gl_fiscal_austerity', 'em_vulture_fund'], ['gl_rate_hike', 'em_panic_rumor'], ['gl_fx_intervene', 'em_parallel_dollar']],
    zimbabwe: ['intl_sweden_securum', ['gl_fx_intervene', 'em_parallel_dollar'], ['gl_rate_hike', 'em_speculative_attack'], ['gl_debt_restructure', 'em_vulture_fund']],
  };
  final = play(final, plans[country]);
  check(final.outcome === 'clean_victory', country + ' stage two clean victory (got ' + final.outcome + ' P=' + final.boss.power + ')');
  check(getScenarioOutcome(final).zh.length > 20, 'Outcome summary');
}

// Carry-over branches exercise resource-constrained lines through full Stage 1 -> Stage 2 campaigns.
const carryPlans: Record<CountryId, [Play[][], Play[][]]> = {
  argentina: [
    [
      ['ar1_price_commission', 'intl_germany_rentenmark', ['gl_deficit_print', 'em_credit_downgrade']],
      ['ar1_rodrigazo_adjust', ['gl_debt_restructure', 'em_sovereign_debt']],
      ['ar1_austral_plan', ['gl_fx_intervene', 'em_fiscal_deficit'], ['gl_rate_hike', 'em_fiscal_deficit']],
      ['ar1_plan_bonex', ['gl_deficit_print', 'em_parallel_dollar']],
    ],
    [
      [['gl_deficit_print', 'em_sovereign_debt'], 'gl_ela_window', 'ar2_currency_board', 'gl_reserve_pool'],
      ['ar2_imf_blindaje', ['gl_debt_restructure', 'em_fiscal_deficit'], ['gl_fiscal_austerity', 'BOSS']],
      ['intl_chile_float', ['gl_debt_restructure', 'em_bank_run_mob'], 'ar2_patacones', 'intl_sweden_securum'],
      [['ar2_sovereign_default', 'em_vulture_fund'], ['gl_fx_intervene', 'em_credit_downgrade']],
    ],
  ],
  germany: [
    [
      ['gl_tax_bureau', ['gl_rate_hike', 'em_fiscal_deficit'], ['gl_debt_restructure', 'em_panic_rumor']],
      [['gl_fiscal_austerity', 'em_credit_downgrade'], ['gl_debt_restructure', 'em_wage_price_spiral'], 'intl_brazil_urv'],
      [['gl_fx_intervene', 'em_fiscal_deficit'], 'intl_germany_rentenmark', ['gl_deficit_print', 'em_shadow_mint']],
      [['gl_deficit_print', 'em_speculative_attack'], ['gl_debt_restructure', 'em_parallel_dollar'], ['curse_black_fx', 'em_shadow_mint']],
    ],
    [
      ['gl_tax_bureau', ['gl_fx_intervene', 'em_fiscal_deficit'], ['gl_deficit_print', 'em_fiscal_deficit'], ['gl_debt_restructure', 'em_shadow_mint']],
      [['gl_fx_intervene', 'em_parallel_dollar'], ['gl_rate_hike', 'em_parallel_dollar'], ['curse_black_fx', 'em_credit_downgrade'], 'intl_sweden_securum'],
      [['gl_fx_intervene', 'em_vulture_fund'], ['gl_ela_window', 'em_credit_downgrade'], 'intl_brazil_urv'],
    ],
  ],
  zimbabwe: [
    [
      [['gl_fiscal_austerity', 'em_fiscal_deficit'], 'gl_tax_bureau', ['gl_fx_intervene', 'em_shadow_mint']],
      [['gl_rate_hike', 'em_parallel_dollar'], 'gl_capital_control', ['gl_debt_restructure', 'em_vulture_fund']],
      [['gl_price_control', 'BOSS'], ['gl_fx_intervene', 'em_shadow_mint'], ['gl_debt_restructure', 'em_shadow_mint']],
      [['gl_price_control', 'em_credit_downgrade'], ['intl_swiss_ela', 'em_panic_rumor']],
    ],
    [
      ['gl_reserve_pool', ['gl_debt_restructure', 'em_bank_run_mob'], ['gl_fx_intervene', 'BOSS'], ['curse_black_fx', 'em_bank_run_mob']],
      [['gl_fx_intervene', 'em_parallel_dollar'], ['intl_swiss_ela', 'em_parallel_dollar'], ['curse_black_fx', 'em_flight_wave']],
      ['intl_brazil_urv', ['gl_debt_restructure', 'em_vulture_fund'], ['gl_fx_intervene', 'em_contagion_core']],
    ],
  ],
};
let windows = 0;
for (const country of countries) {
  let state = createInitialState(1, 'historical', 42, country);
  for (const stage of [1, 2] as const) {
    if (stage === 2) {
      check(state.outcome.endsWith('victory'), country + ' cannot continue');
      state = gameReducer(state, { type: 'TRANSITION_TO_STAGE_2', choice: { type: 'carry_over' } });
    }
    const turns = getStageConfig(stage, country).subturns.length;
    check(carryPlans[country][stage - 1].length === turns, country + ' stage ' + stage + ' plan covers every turn');
    windows += turns;
    for (const plan of carryPlans[country][stage - 1]) {
      if (state.outcome !== 'ongoing') continue;
      state = play(state, plan);
    }
  }
  check(state.country === country && state.outcome.endsWith('victory'), country + ' full campaign');
  console.log('[PASS] ' + country + ' full carry-over campaign ' + state.outcome + ' at P=' + state.boss.power);
}

// Every stage follows the dates of its own history: the turns run on without a gap, and each has its record.
for (const country of countries) {
  let end = 0;
  for (const stage of [1, 2] as const) {
    const cfg = getStageConfig(stage, country);
    check(cfg.historicalInflationRef.length === cfg.subturns.length + 1, 'One reference value per turn ' + country + stage);
    check(cfg.subturns.length >= 3, 'Too few turns ' + country + stage);
    cfg.subturns.forEach((turn, i) => {
      check(turn.subturn === i + 1, 'Turn numbers run on ' + country + stage);
      const until = Number(turn.until.slice(0, 4));
      check(until >= end && turn.yearLabel.includes(turn.until.slice(0, 4)), 'Date order ' + country + stage + ' ' + turn.yearLabel);
      end = until;
      check(turn.record.zh.length >= 8 && turn.record.zh.length <= 24 && turn.record.en.length <= 46, 'Recorded figure ' + turn.record.zh);
    });
  }
}
console.log('[PASS] ' + windows + ' historical windows, 240 seeded runs, regime transitions, previews, and ledgers');
