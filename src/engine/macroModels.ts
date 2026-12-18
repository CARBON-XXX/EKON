import type {
  APMacroModelState,
  CardAPDelta,
  CountryMapper,
  StageNumber,
  Stats,
} from './types';

/**
 * Exact locked rounding helper:
 * round1(x) = Math.sign(x) * Math.round(Math.abs(x) * 10) / 10
 */
export function round1(x: number): number {
  const res = Math.sign(x) * Math.round(Math.abs(x) * 10) / 10;
  return Object.is(res, -0) ? 0 : res;
}

/**
 * Exact Argentina Option A CountryMapper (locked spec).
 * Note: At CT <= 15, hyperinflationAlert is flagged (noting 1989 historical peak 3,079%).
 */
export const ARGENTINA_MAPPER: CountryMapper = {
  code: 'AR',
  name: { en: 'Argentina', zh: '阿根廷' },
  mapInflationPct(ct: number): number {
    if (ct >= 85) return 0.0;
    const clampedCt = Math.max(0, ct);
    return round1(1.5 * Math.pow(10, (85 - clampedCt) / 35) - 1.5);
  },
  isHyperinflation(ct: number): boolean {
    return ct <= 15;
  },
  mapGdpGrowthPct(ro: number): number {
    return round1((ro - 50) * 0.25);
  },
  mapReserveRatioPct(fs: number): number {
    return round1(fs * 0.25);
  },
};

export const ARGENTINA_HYPERINFLATION_NOTE = {
  en: 'HYPERINFLATION ALERT (CT <= 15): Exponential regime breach — Argentina 1989 historical CPI peaked at 3,079%.',
  zh: '恶性通胀警报（CT <= 15）：进入指数失控区——阿根廷 1989 年史实通胀峰值达 3,079%。',
};

/**
 * Computes both AP Linear Fisher and Exact Fisher real interest rates.
 * - AP Linear: r = round1(i - piE)
 * - Exact Fisher: r_exact = round1(((1 + i/100) / (1 + piE/100) - 1) * 100)
 */
export function computeFisherRates(
  nominalRatePct: number,
  expectedInflationPct: number,
): { realRate: number; exactRealRate: number } {
  const realRate = round1(nominalRatePct - expectedInflationPct);
  const denom = 1 + expectedInflationPct / 100;
  const exactRealRate =
    denom <= 0.01
      ? realRate
      : round1(((1 + nominalRatePct / 100) / denom - 1) * 100);
  return { realRate, exactRealRate };
}

export function createInitialMacroState(
  stage: StageNumber,
  stats: Stats,
  mapper: CountryMapper = ARGENTINA_MAPPER,
): APMacroModelState {
  const inflationPct = mapper.mapInflationPct(stats.CT);
  const gdpGrowthPct = mapper.mapGdpGrowthPct(stats.RO);
  const reserveRatioPct = mapper.mapReserveRatioPct(stats.FS);

  const isStage1 = stage === 1;
  const expectedInflation = isStage1 ? Math.max(6.0, inflationPct) : Math.max(12.0, inflationPct);
  const riskPremium = isStage1 ? 4.0 : 6.0;
  const msShift = 0;
  const mdShift = 0;
  const slfShift = 0;
  const dlfShift = 0;

  const moneyMarketRate = round1(
    Math.max(1.0, 5.0 + expectedInflation * 0.78 + riskPremium * 0.45),
  );
  const { realRate, exactRealRate } = computeFisherRates(
    moneyMarketRate,
    expectedInflation,
  );
  const loanableFundsRealRate = round1(3.5 + riskPremium * 0.55);

  const tAccount = isStage1
    ? {
        reserves: 16,
        loans: 80,
        badAssets: 4,
        deposits: 96,
        centralBankLoans: 4,
        depositsFrozen: false,
      }
    : {
        reserves: 13,
        loans: 79,
        badAssets: 8,
        deposits: 94,
        centralBankLoans: 6,
        depositsFrozen: false,
      };

  return {
    inflationPct,
    hyperinflationAlert: mapper.isHyperinflation(stats.CT),
    gdpGrowthPct,
    reserveRatioPct,
    msShift,
    mdShift,
    moneyMarketRate,
    expectedInflation: round1(expectedInflation),
    realRate,
    exactRealRate,
    slfShift,
    dlfShift,
    riskPremium: round1(riskPremium),
    loanableFundsRealRate,
    tAccount,
  };
}

/**
 * Applies a card or turn-end AP delta to the macro model state and recomputes
 * all derived AP Unit 4 metrics (Money Market, Fisher, T-Account, Loanable Funds).
 */
export function applyAPDelta(
  prev: APMacroModelState,
  stats: Stats,
  delta?: CardAPDelta,
  options?: { reservePctDrain?: number },
  mapper: CountryMapper = ARGENTINA_MAPPER,
): APMacroModelState {
  const inflationPct = mapper.mapInflationPct(stats.CT);
  const gdpGrowthPct = mapper.mapGdpGrowthPct(stats.RO);
  const reserveRatioPct = mapper.mapReserveRatioPct(stats.FS);

  const msShift = round1(Math.max(-8, Math.min(8, prev.msShift + (delta?.ms ?? 0))));
  const mdShift = round1(Math.max(-6, Math.min(6, prev.mdShift + (delta?.md ?? 0))));
  const slfShift = round1(Math.max(-8, Math.min(8, prev.slfShift + (delta?.slf ?? 0))));
  const dlfShift = round1(Math.max(-8, Math.min(8, prev.dlfShift + (delta?.dlf ?? 0))));
  const riskPremium = round1(Math.max(0, Math.min(35, prev.riskPremium + (delta?.rp ?? 0))));

  // Blend explicit piE shocks with current CT-mapped inflation anchor so Fisher chart reflects real regimes
  const explicitPiE = prev.expectedInflation + (delta?.piE ?? 0);
  const ctDrivenPiE = explicitPiE * 0.72 + inflationPct * 0.28;
  const expectedInflation = round1(Math.max(0, Math.min(300, ctDrivenPiE)));

  // Money Market equilibrium nominal interest rate i*
  // Rightward MS shift lowers short-run i*; rightward MD shift & higher piE/risk premium raise i*
  const moneyMarketRate = round1(
    Math.max(
      0.5,
      Math.min(
        320,
        5.0 + (mdShift - msShift) * 2.2 + expectedInflation * 0.78 + riskPremium * 0.45,
      ),
    ),
  );

  const { realRate, exactRealRate } = computeFisherRates(
    moneyMarketRate,
    expectedInflation,
  );

  const loanableFundsRealRate = round1(
    Math.max(-5, Math.min(45, 3.5 + (dlfShift - slfShift) * 1.4 + riskPremium * 0.55)),
  );

  let reserves = prev.tAccount.reserves;
  if (options?.reservePctDrain) {
    reserves = round1(reserves * (1 - options.reservePctDrain));
  } else if (delta?.res !== undefined) {
    reserves = round1(reserves + delta.res);
  }
  reserves = Math.max(0, Math.min(120, reserves));

  const loans = Math.max(0, Math.min(140, round1(prev.tAccount.loans + (delta?.loan ?? 0))));
  const badAssets = delta?.clearBadAssets
    ? 0
    : Math.max(0, Math.min(100, round1(prev.tAccount.badAssets + (delta?.bad ?? 0))));
  const deposits = Math.max(10, Math.min(160, round1(prev.tAccount.deposits + (delta?.dep ?? 0))));
  const centralBankLoans = Math.max(
    0,
    Math.min(120, round1(prev.tAccount.centralBankLoans + (delta?.cbl ?? 0))),
  );
  const depositsFrozen = delta?.depositsFrozen ? true : prev.tAccount.depositsFrozen;

  return {
    inflationPct,
    hyperinflationAlert: mapper.isHyperinflation(stats.CT),
    gdpGrowthPct,
    reserveRatioPct,
    msShift,
    mdShift,
    moneyMarketRate,
    expectedInflation,
    realRate,
    exactRealRate,
    slfShift,
    dlfShift,
    riskPremium,
    loanableFundsRealRate,
    tAccount: {
      reserves,
      loans,
      badAssets,
      deposits,
      centralBankLoans,
      depositsFrozen,
    },
  };
}

/**
 * Syncs purely stat-derived indicators (CT -> inflation, RO -> GDP, FS -> RR) without extra shocks.
 */
export function syncMacroWithStats(
  prev: APMacroModelState,
  stats: Stats,
  mapper: CountryMapper = ARGENTINA_MAPPER,
): APMacroModelState {
  const inflationPct = mapper.mapInflationPct(stats.CT);
  const gdpGrowthPct = mapper.mapGdpGrowthPct(stats.RO);
  const reserveRatioPct = mapper.mapReserveRatioPct(stats.FS);
  const expectedInflation = round1(
    Math.max(0, Math.min(300, prev.expectedInflation * 0.8 + inflationPct * 0.2)),
  );
  const moneyMarketRate = round1(
    Math.max(
      0.5,
      Math.min(
        320,
        5.0 +
          (prev.mdShift - prev.msShift) * 2.2 +
          expectedInflation * 0.78 +
          prev.riskPremium * 0.45,
      ),
    ),
  );
  const { realRate, exactRealRate } = computeFisherRates(
    moneyMarketRate,
    expectedInflation,
  );

  return {
    ...prev,
    inflationPct,
    hyperinflationAlert: mapper.isHyperinflation(stats.CT),
    gdpGrowthPct,
    reserveRatioPct,
    expectedInflation,
    moneyMarketRate,
    realRate,
    exactRealRate,
  };
}
