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
import { DEFEAT_REASON_LABELS } from '../data/i18n';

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
  const isPyrrhic = state.outcome === 'pyrrhic_victory';
  const isDefeat = state.outcome === 'defeat';
  const isCrisisUncontrolled = isDefeat && state.defeatReason === 'CRISIS_UNCONTROLLED';

  const histEndInf = state.stage === 1 ? 3079.0 : 41.0;

  const titleText = isClean
    ? isEn
      ? 'CRISIS RESOLVED'
      : '危机平息 · 稳态收官'
    : isPyrrhic
      ? isEn
        ? 'CRISIS SURVIVED'
        : '带伤过关 · 隐患留存'
      : isCrisisUncontrolled
        ? isEn
          ? 'DEFEAT — CRISIS UNCONTROLLED'
          : '败局 · 危机失控'
        : isEn
          ? `DEFEAT — ${state.defeatReason ?? 'PILLAR'} COLLAPSED`
          : `败局 · ${
              state.defeatReason === 'CT'
                ? '通胀控制（CT）'
                : state.defeatReason === 'FS'
                  ? '金融稳定（FS）'
                  : '实体产出（RO）'
            }归零`;

  const stampLabel = isClean
    ? isEn
      ? 'RESOLVED'
      : '已化解'
    : isPyrrhic
      ? isEn
        ? 'PYRRHIC'
        : '惨胜'
      : isCrisisUncontrolled
        ? isEn
          ? 'UNCONTROLLED'
          : '危机失控'
        : isEn
          ? 'COLLAPSED'
          : '防线崩盘';

  const defaultSummary = isClean
    ? state.stage === 1
      ? isEn
        ? 'You dismantled fiscal dominance and anchored inflation expectations well below Argentina’s 3,079% peak.'
        : '你成功摆脱了财政赤字货币化宿命，稳住通胀预期与不可能三角，避免重演 1989 年 3,079% 恶性通胀。'
      : isEn
        ? 'By exiting the rigid peg in time and isolating toxic bank assets, you prevented the 2001 Corralito collapse.'
        : '通过有序退出僵化汇率钉住并剥离银行不良资产，你成功避免了 2001 年存款冻结与主权违约。'
    : isPyrrhic
      ? state.stage === 1
        ? isEn
          ? 'You kept all three national pillars above zero and Crisis Pressure below the collapse red line—yet residual pressure carries into 1991.'
          : '你守住了三项国力底线并将危机压力控制在失控红线之内，但遗留的通胀隐患仍将带入 1991 年新阶段。'
        : state.routeBranch === 'B'
          ? isEn
            ? 'You avoided the 2001 Corralito freeze via managed float, though residual Crisis Pressure stayed above Clean Victory threshold.'
            : '你已通过浮动汇率避免了 2001 存款冻结，但残余危机压力仍略高于安全化解阈值；可重玩冲击稳态完胜。'
          : isEn
            ? 'You barely survived the 2001 bank run via emergency freezes at severe Real Output cost. Try Route B to discover a cleaner exit.'
            : '你以沉重的实体产出与信用代价勉强撑过 2001 挤兑风暴。可尝试平行路线 B，体验智利与瑞典的稳态破局。'
      : state.defeatDetail
        ? isEn
          ? state.defeatDetail.en
          : state.defeatDetail.zh
        : state.defeatReason
          ? isEn
            ? DEFEAT_REASON_LABELS[state.defeatReason].en
            : DEFEAT_REASON_LABELS[state.defeatReason].zh
          : isEn
            ? 'Macroeconomic stability collapsed beyond recovery.'
            : '国家宏观经济防线彻底崩溃。';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#081012]/90 p-4 overflow-y-auto"
      data-testid="outcome-modal"
      data-outcome={state.outcome}
      data-defeat-reason={state.defeatReason ?? ''}
    >
      <div className="w-full max-w-3xl parchment-panel rounded-lg border-2 border-[#9A7D52] p-6 sm:p-7 text-[#1A1612] shadow-[0_28px_72px_rgba(0,0,0,0.92)]">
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
                  ? `EKON · STAGE ${state.stage} FINAL VERDICT`
                  : `EKON · 第 ${state.stage} 阶段终局判定`}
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

        {isCrisisUncontrolled && (
          <div
            className="mt-4 px-4 py-3 rounded bg-[#8E1B16] border border-[#C98E84] text-[#F7F2E7] font-songti font-bold text-base sm:text-lg flex flex-wrap items-center justify-between gap-2"
            data-testid="crisis-uncontrolled-banner"
          >
            <span>
              {isEn
                ? `Final Crisis Pressure (${state.boss.power}) exceeded the Collapse Red Line (>${state.boss.maxControlP}).`
                : `终局危机压力（${state.boss.power}）已突破失控崩溃红线（>${state.boss.maxControlP}）！`}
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
              {isEn ? 'Crisis Pressure' : '终局危机压力'}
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
              {isEn ? 'Annual CPI π' : '年通胀率 π'}
            </div>
            <div className="text-xl font-num font-bold text-[#1A1612] mt-0.5">
              {state.macro.inflationPct.toFixed(0)}%
            </div>
            <div className="text-xs font-num text-[#8E1B16]">
              {isEn ? `Hist ${histEndInf}%` : `史实 ${histEndInf}%`}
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

          {onReturnCountrySelect && state.mode === 'historical' && (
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

          {state.stage === 2 && state.routeBranch !== 'B' && state.mode === 'historical' && (
            <button
              type="button"
              onClick={onTryRouteB}
              data-testid="outcome-route-b-btn"
              className="px-5 py-2.5 rounded bg-[#184E3A] hover:bg-[#1F634A] text-[#F5EFE2] text-base font-songti font-bold flex items-center gap-2 shadow cursor-pointer"
            >
              <GitFork className="w-4 h-4" />
              <span>{isEn ? 'Try Parallel Route B' : '尝试平行路线 B（智利+瑞典）'}</span>
            </button>
          )}

          {state.stage === 1 && !isDefeat && (
            <button
              type="button"
              onClick={onProceedStage2}
              data-testid="outcome-proceed-stage2-btn"
              className="px-5 py-2.5 rounded bg-[#8E1B16] hover:bg-[#A8201A] text-[#F7F2E7] border border-[#C98E84]/60 text-base font-songti font-bold flex items-center gap-2 shadow-lg cursor-pointer"
            >
              <span>{isEn ? 'Proceed to Stage 2 (1991–2002)' : '进入第二阶段（1991–2002）'}</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
