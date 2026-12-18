import React from 'react';
import { ArrowRight, Check, Sparkles } from 'lucide-react';
import type { LanguageMode, TutorialSpotlightId } from '../engine/types';
import { TUTORIAL_STEPS } from '../data/i18n';

export type TutorialFocusTarget = TutorialSpotlightId;

export { TUTORIAL_STEPS };

/** Backward-compatible alias for consumers referencing TUTORIAL_CAMERA_STEPS */
export const TUTORIAL_CAMERA_STEPS = TUTORIAL_STEPS;

export interface TutorialOverlayProps {
  active: boolean;
  stepIndex: number;
  lang: LanguageMode;
  onNext: () => void;
  onSkip: () => void;
}

/**
 * V3.4 Upper-Positioned, Detailed 8-Year-Old-Friendly Camera-Guided Tutorial Panel:
 * - Docked cleanly in the upper-center / upper-third zone (`top-[72px] sm:top-[78px]`), NEVER at the bottom!
 * - Displays thin-line Step Progress bar (`1/4 → 4/4`), warm everyday-analogy explanations, and tip line.
 * - Solid matte Deep Vault archival surface (ZERO glassmorphism).
 */
export const TutorialOverlay: React.FC<TutorialOverlayProps> = ({
  active,
  stepIndex,
  lang,
  onNext,
  onSkip,
}) => {
  if (!active || stepIndex < 0 || stepIndex >= TUTORIAL_STEPS.length) {
    return null;
  }

  const isEn = lang === 'en';
  const step = TUTORIAL_STEPS[stepIndex];
  const totalSteps = TUTORIAL_STEPS.length;
  const isLast = stepIndex === totalSteps - 1;
  const progressPct = ((stepIndex + 1) / totalSteps) * 100;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[76px] sm:top-[80px] z-40 flex justify-center px-4 select-none">
      <div
        className="pointer-events-auto w-full max-w-[660px] rounded-lg bg-[#0F1C1E] border border-[#9A7D52] border-l-4 border-l-[#8E1B16] shadow-[0_20px_54px_rgba(0,0,0,0.9)] overflow-hidden animate-panel-fade-in"
        data-testid="tutorial-overlay"
        data-tutorial-target={step.focusTarget}
        data-tutorial-step={stepIndex + 1}
      >
        {/* Thin-Line Step Progress Bar (1/4 -> 4/4) */}
        <div
          className="h-[3px] w-full bg-[#1C2F33]"
          data-testid="tutorial-step-progress"
        >
          <div
            className="h-full bg-[#C43C34] transition-[width] duration-300 ease-out"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="px-5 py-4 space-y-2.5">
          {/* Header Row: Step Counter + Adjective-Free Title + Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <span className="px-2.5 py-0.5 rounded bg-[#182C2F] border border-[#9A7D52]/70 font-times font-bold text-xs tracking-[0.18em] text-[#DFC17B] shrink-0">
                0{stepIndex + 1} / 0{totalSteps}
              </span>
              <h3 className="font-songti font-bold text-lg sm:text-xl text-[#EFE9DC] leading-tight truncate">
                {isEn ? step.titleEn : step.titleZh}
              </h3>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onSkip}
                data-testid="tutorial-skip-btn"
                className="px-3 py-1.5 rounded bg-[#152427] hover:bg-[#1E3337] border border-[#314A4F] text-[#B8C4C2] hover:text-[#EFE9DC] font-songti text-sm font-bold transition cursor-pointer"
              >
                {isEn ? 'Skip' : '跳过引导'}
              </button>
              <button
                type="button"
                onClick={onNext}
                data-testid="tutorial-next-btn"
                className="px-4 py-1.5 rounded bg-[#8E1B16] hover:bg-[#A8201A] border border-[#D4958A]/60 text-[#F7F2E7] font-songti text-sm sm:text-base font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <span>
                  {isLast ? (isEn ? 'Start Playing' : '开始推演') : isEn ? 'Next' : '下一步'}
                </span>
                {isLast ? <Check className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Warm 8-Year-Old-Friendly Narration Body */}
          <p className="font-songti text-sm sm:text-[16px] text-[#F2ECE0] leading-[1.68]">
            {isEn ? step.bodyEn : step.bodyZh}
          </p>

          {/* Actionable Tip Footer */}
          <div className="pt-2 border-t border-[#22363A] flex items-center gap-2 text-xs sm:text-sm font-kaiti text-[#DFC79A]">
            <Sparkles className="w-4 h-4 text-[#B5986A] shrink-0" />
            <span>{isEn ? step.tipEn : step.tipZh}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
