import React from 'react';
import { X, BookOpen } from 'lucide-react';
import type { APPreviewProjection, GameState, LanguageMode } from '../engine/types';
import {
  MoneyMarketChartSVG,
  InflationComparisonSVG,
  TAccountPanel,
  FisherAndLFPanel,
} from './APClipboard';

export interface ChartZoomModalProps {
  open: boolean;
  onClose: () => void;
  state: GameState;
  lang: LanguageMode;
  apPreview?: APPreviewProjection | null;
  historicalRef?: [number, number, number, number];
}

/**
 * V3.3 Dignified Fullscreen 4-Chart Analytical Modal (solid matte obsidian, zero glassmorphism).
 * Every chart panel displays its live Real-World Social Impact analysis underneath.
 */
export const ChartZoomModal: React.FC<ChartZoomModalProps> = ({
  open,
  onClose,
  state,
  lang,
  apPreview = null,
  historicalRef,
}) => {
  if (!open) return null;
  const isEn = lang === 'en';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#081012]/90 p-3 sm:p-5"
      onClick={onClose}
      data-testid="chart-zoom-modal"
    >
      <div
        className="w-full max-w-[1220px] max-h-[94vh] rounded-lg bg-[#0F1C1E] p-3.5 border-2 border-[#A88B5D] shadow-[0_28px_68px_rgba(0,0,0,0.92)] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-2 pb-2.5 text-[#EFE9DC] shrink-0">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-[#C9AE7E] shrink-0" />
            <h2 className="font-songti font-bold text-lg sm:text-xl tracking-wide leading-tight">
              {isEn
                ? `EKON Macroeconomic Models — Stage ${state.stage} · Turn ${state.subturn}/3 (${state.turnYearLabel})`
                : `EKON 宏观经济与社会影响总览 — 第 ${state.stage} 阶段 · 第 ${state.subturn}/3 回合（${state.turnYearLabel}）`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            data-testid="chart-zoom-close"
            className="ekon-btn-subtle p-2 rounded bg-[#0F1116] border-[1.5px] border-[#43555C] text-[#EFE9DC] hover:bg-[#9E1410] hover:border-[#9E1410] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="graph-paper rounded-sm border-2 border-[#9B8D75] p-3.5 grid grid-cols-1 md:grid-cols-2 gap-3.5 overflow-y-auto archival-scroll text-[#1A1612]">
          <div className="bg-[#F8F3E8] border-[1.5px] border-[#B8AA92] rounded-sm p-3.5">
            <MoneyMarketChartSVG state={state} lang={lang} apPreview={apPreview} large />
          </div>
          <div className="bg-[#F8F3E8] border-[1.5px] border-[#B8AA92] rounded-sm p-3.5">
            <InflationComparisonSVG
              state={state}
              lang={lang}
              historicalRef={historicalRef}
              apPreview={apPreview}
              large
            />
          </div>
          <div className="bg-[#F8F3E8] border-[1.5px] border-[#B8AA92] rounded-sm p-3.5">
            <TAccountPanel state={state} lang={lang} apPreview={apPreview} large />
          </div>
          <div className="bg-[#F8F3E8] border-[1.5px] border-[#B8AA92] rounded-sm p-3.5">
            <FisherAndLFPanel state={state} lang={lang} apPreview={apPreview} large />
          </div>
        </div>
      </div>
    </div>
  );
};
