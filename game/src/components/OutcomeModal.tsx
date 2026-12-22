import React from 'react';
import {
  Trophy,
  AlertOctagon,
  RotateCcw,
  ArrowRight,
  GitFork,
  Home,
  Landmark,
  Flame,
} from 'lucide-react';
import type { GameState, LanguageMode } from '../engine/types';
import { getScenarioOutcome, getCountryScenario } from '../data/scenarios';
import { getStageConfig } from '../engine/argentinaCampaign';

export interface OutcomeModalProps {
  open: boolean;
  state: GameState;
  lang: LanguageMode;
  onReplayStage: () => void;
  onProceedStage2: () => void;
  onTryRouteB: () => void;
  onReturnHome: () => void;
  onReturnCountrySelect?: () => void;
}

/**
 * V3.3 EKON Dignified Outcome Verdict Modal (ZERO glassmorphism, zero cryptic jargon)
 */
export const OutcomeModal: React.FC<OutcomeModalProps> = ({
  open,
  state,
  lang,
  onReplayStage,
  onProceedStage2,
  onTryRouteB,
  onReturnHome,
  onReturnCountrySelect,
}) => {
  if (!open || state.outcome === 'ongoing') return null;

  const isEn = lang === 'en';
  const isClean = state.outcome === 'clean_victory';
  const isShattered =
    isClean && (state.victoryReason === 'CRISIS_SHATTERED' || state.boss.power <= 0);
  const isPyrrhic = state.outcome === 'pyrrhic_victory';
  const isDefeat = state.outcome === 'defeat';
  const isCrisisUncontrolled = isDefeat && state.defeatReason === 'CRISIS_UNCONTROLLED';

  const country = getCountryScenario(state.country)!;
  const histEndInf = getStageConfig(state.stage, state.country).historicalInflationRef[state.subturn];
  const secondPeriod = getStageConfig(2, state.country).period;

  const titleText = isShattered
    ? isEn
      ? 'CRISIS SHATTERED'
      : '危机彻底击溃'
    : isClean
      ? isEn
        ? 'CRISIS CONTAINED'
        : '危机化解'
      : isPyrrhic
        ? isEn
          ? 'NARROW VICTORY'
          : '险胜通过 · 压力偏高'
        : isCrisisUncontrolled
          ? isEn
            ? 'DEFEAT — CRISIS UNCONTROLLED'
            : '推演失败 · 危机失控'
          : isEn
            ? `DEFEAT — ${state.defeatReason ?? 'INDICATOR'} AT ZERO`
            : `推演失败 · ${
                state.defeatReason === 'CT'
                  ? '通胀控制（CT）'
                  : state.defeatReason === 'FS'
                    ? '金融稳定（FS）'
                    : '实体产出（RO）'
              }归零`;

  const stampLabel = isShattered
    ? isEn
      ? 'SHATTERED'
      : '彻底击溃'
    : isClean
      ? isEn
        ? 'CONTAINED'
        : '危机化解'
      : isPyrrhic
        ? isEn
          ? 'NARROW WIN'
          : '险胜通过'
        : isCrisisUncontrolled
          ? isEn
            ? 'UNCONTROLLED'
            : '危机失控'
          : isEn
            ? 'INDICATOR ZERO'
            : '指标归零';

  const defaultSummary = getScenarioOutcome(state)[isEn ? 'en' : 'zh'];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#081012]/90 p-4 overflow-y-auto"
      data-testid="outcome-modal"
      data-outcome={state.outcome}
      data-victory-reason={state.victoryReason ?? ''}
      data-defeat-reason={state.defeatReason ?? ''}
    >
      <div className="w-full max-w-3xl max-h-[94vh] overflow-y-auto parchment-panel rounded-lg border-2 border-[#9A7D52] p-6 sm:p-7 text-[#1A1612] shadow-[0_28px_72px_rgba(0,0,0,0.92)]">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#8C7552]/45 pb-4">
          <div className="flex items-center gap-3.5">
            {isDefeat ? (
              <div className="w-12 h-12 rounded-full bg-[#8E1B16] border border-[#CBB286] flex items-center justify-center shrink-0">
                {isCrisisUncontrolled ? (
                  <Flame className="w-7 h-7 text-[#F5EFE2]" />
                ) : (
                  <AlertOctagon className="w-7 h-7 text-[#F5EFE2]" />
                )}
              </div>
            ) : (
              <div className="w-12 h-12 rounded-full bg-[#0E1A18] border border-[#9A7D52] flex items-center justify-center shrink-0">
                <Trophy
                  className={`w-7 h-7 ${isClean ? 'text-[#C9A25B]' : 'text-[#A87A3C]'}`}
                />
              </div>
            )}

            <div>
              <div className="text-xs font-times font-bold uppercase tracking-[0.2em] text-[#665947]">
                {isEn
                  ? `${country.name.en} · STAGE ${state.stage} RESULT`
                  : `${country.name.zh} · 第 ${state.stage} 阶段结算`}
              </div>
              <h2 className="font-songti font-bold text-2xl sm:text-3xl text-[#1A1612] leading-tight mt-0.5">
                {titleText}
              </h2>
            </div>
          </div>

          <span className="ink-stamp px-3.5 py-1.5 text-sm sm:text-base rounded-sm shrink-0">
            {stampLabel}
          </span>
        </div>

        {isShattered && (
          <div
            className="mt-4 px-4 py-3 rounded bg-[#102B22] border-2 border-[#C8A45E] text-[#F7F1E2] font-songti font-bold text-base sm:text-lg flex flex-wrap items-center justify-between gap-2 shadow-md"
            data-testid="crisis-shattered-banner"
          >
            <span>
              {isEn
                ? `Crisis Pressure shattered to 0 on Turn ${state.subturn}/3 — decisive early containment achieved!`
                : `第 ${state.subturn}/3 回合危机压力清零（P = 0），提前彻底终结本阶段危机！`}
            </span>
            <span className="px-2.5 py-0.5 rounded bg-[#1D4638] border border-[#DFC17E]/75 font-num text-sm text-[#F8E7B8]">
              P = 0
            </span>
          </div>
        )}

        {isCrisisUncontrolled && (
          <div
            className="mt-4 px-4 py-3 rounded bg-[#8E1B16] border border-[#C98E84] text-[#F7F2E7] font-songti font-bold text-base sm:text-lg flex flex-wrap items-center justify-between gap-2"
            data-testid="crisis-uncontrolled-banner"
          >
            <span>
              {isEn
                ? `At the end of Turn 3, Crisis Pressure (${state.boss.power}) exceeded the collapse limit (>${state.boss.maxControlP}).`
                : `第 3 回合结束时，危机压力（${state.boss.power}）超过失控红线（>${state.boss.maxControlP}）。`}
            </span>
            <span className="px-2.5 py-0.5 rounded bg-black/30 font-num text-sm">
              {state.boss.power} &gt; {state.boss.maxControlP}
            </span>
          </div>
        )}

        <p className="mt-4 text-base sm:text-lg font-songti text-[#2B231B] leading-relaxed">
          {defaultSummary}
        </p>

        <div className="mt-5 grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
          <div className="bg-[#F8F3E8] border border-[#C7BBA4] rounded p-3">
            <div className="text-xs font-songti font-bold text-[#544A3E]">
              {isEn ? 'Inflation (CT)' : '通胀控制（CT）'}
            </div>
            <div
              className={`text-2xl font-num font-bold mt-0.5 ${
                state.stats.CT <= 0 ? 'text-[#8E1B16]' : 'text-[#1A1612]'
              }`}
            >
              {state.stats.CT}
            </div>
          </div>
          <div className="bg-[#F8F3E8] border border-[#C7BBA4] rounded p-3">
            <div className="text-xs font-songti font-bold text-[#544A3E]">
              {isEn ? 'Stability (FS)' : '金融稳定（FS）'}
            </div>
            <div
              className={`text-2xl font-num font-bold mt-0.5 ${
                state.stats.FS <= 0 ? 'text-[#8E1B16]' : 'text-[#1A1612]'
              }`}
            >
              {state.stats.FS}
            </div>
          </div>
          <div className="bg-[#F8F3E8] border border-[#C7BBA4] rounded p-3">
            <div className="text-xs font-songti font-bold text-[#544A3E]">
              {isEn ? 'Output (RO)' : '实体产出（RO）'}
            </div>
            <div
              className={`text-2xl font-num font-bold mt-0.5 ${
                state.stats.RO <= 0 ? 'text-[#8E1B16]' : 'text-[#1A1612]'
              }`}
            >
              {state.stats.RO}
            </div>
          </div>
          <div className="bg-[#F8F3E8] border border-[#C7BBA4] rounded p-3">
            <div className="text-xs font-songti font-bold text-[#8E1B16]">
              {isEn ? 'Crisis Pressure' : '危机压力'}
            </div>
            <div className="text-2xl font-num font-bold text-[#8E1B16] mt-0.5">
              {state.boss.power}
            </div>
            <div className="text-xs font-num text-[#544A3E]">
              ≤{state.boss.targetP} / &gt;{state.boss.maxControlP}
            </div>
          </div>
          <div className="col-span-2 sm:col-span-1 bg-[#F8F3E8] border border-[#C7BBA4] rounded p-3">
            <div className="text-xs font-songti font-bold text-[#544A3E]">
              {isEn ? 'Model π' : '模拟通胀率 π'}
            </div>
            <div className="text-xl font-num font-bold text-[#1A1612] mt-0.5">
              {state.macro.inflationPct.toFixed(0)}%
            </div>
            <div className="text-xs font-num text-[#8E1B16]">
              {isEn ? `Baseline ${histEndInf}%` : `基准 ${histEndInf}%`}
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={onReturnHome}
            data-testid="outcome-home-btn"
            className="px-4 py-2.5 rounded border border-[#6E604C] bg-[#F8F3E8] hover:bg-[#E7DFCE] text-base font-songti font-bold flex items-center gap-2 cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>{isEn ? 'Main Menu' : '返回主界面'}</span>
          </button>

          {onReturnCountrySelect && (
            <button
              type="button"
              onClick={onReturnCountrySelect}
              data-testid="outcome-country-btn"
              className="px-4 py-2.5 rounded border border-[#8C7552] bg-[#ECE3D1] hover:bg-[#DFD2B8] text-base font-songti font-bold flex items-center gap-2 cursor-pointer"
            >
              <Landmark className="w-4 h-4" />
              <span>{isEn ? 'Country Dossiers' : '切换国家档案'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onReplayStage}
            data-testid="outcome-replay-btn"
            className="px-4 py-2.5 rounded border border-[#8C7552] bg-[#E3D5BA] hover:bg-[#D5C39F] text-base font-songti font-bold flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{isEn ? 'Replay Stage' : '重玩本阶段'}</span>
          </button>

          {state.country === 'argentina' && state.stage === 2 && state.routeBranch !== 'B' && state.mode === 'historical' && (
            <button
              type="button"
              onClick={onTryRouteB}
              data-testid="outcome-route-b-btn"
              className="px-5 py-2.5 rounded bg-[#184E3A] hover:bg-[#1F634A] text-[#F5EFE2] text-base font-songti font-bold flex items-center gap-2 shadow cursor-pointer"
            >
              <GitFork className="w-4 h-4" />
              <span>{isEn ? 'Try Route B (Chile & Sweden)' : '尝试替代路线 B（智利+瑞典）'}</span>
            </button>
          )}

          {state.stage === 1 && !isDefeat && (
            <button
              type="button"
              onClick={onProceedStage2}
              data-testid="outcome-proceed-stage2-btn"
              className="px-5 py-2.5 rounded bg-[#8E1B16] hover:bg-[#A8201A] text-[#F7F2E7] border border-[#C98E84]/60 text-base font-songti font-bold flex items-center gap-2 shadow-lg cursor-pointer"
            >
              <span>{isEn ? `Proceed to Stage 2 (${secondPeriod})` : `进入第二阶段（${secondPeriod}）`}</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
