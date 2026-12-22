import React, { useEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight, Check, Sparkles } from 'lucide-react';
import type { LanguageMode } from '../engine/types';
import type { TrainingLesson } from '../data/training';
import { TRAINING_GUIDE } from '../data/trainingGuide';
import { vitalColor, VITAL_THRESHOLDS } from '../data/vitalColor';

export type { TutorialFocusTarget } from '../data/trainingGuide';
const gaugeValues = [100, VITAL_THRESHOLDS.green, VITAL_THRESHOLDS.yellow, VITAL_THRESHOLDS.red];

export interface TutorialOverlayProps {
  active: boolean;
  lesson: TrainingLesson;
  stepIndex: number;
  lang: LanguageMode | 'zh';
  onPrev: () => void;
  onNext: () => void;
  onSkip: () => void;
}

export const TutorialOverlay: React.FC<TutorialOverlayProps> = ({
  active,
  lesson,
  stepIndex,
  lang,
  onPrev,
  onNext,
  onSkip,
}) => {
  const previous = useRef<HTMLButtonElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const skip = useRef<HTMLButtonElement>(null);
  const steps = TRAINING_GUIDE[lesson];
  const step = active && steps[stepIndex];
  useEffect(() => {
    if (!step) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.isComposing ||
          document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const target = event.target as HTMLElement;
      if (target.isContentEditable || target.closest?.('input, textarea, select')) return;
      const activate = event.key === 'Enter' || event.key === ' ';
      if (activate && target.closest?.('button, a, [role=button]')) return;
      const button = event.key === 'ArrowLeft' ? previous.current
        : event.key === 'Escape' ? skip.current
        : event.key === 'ArrowRight' || activate ? next.current : null;
      if (!button) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) button.click();
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [step]);

  if (!step) return null;
  const isEn = lang === 'en';
  const totalSteps = steps.length;
  const isLast = stepIndex === totalSteps - 1;
  const progressPct = ((stepIndex + 1) / totalSteps) * 100;
  const tip = isEn ? step.tipEn : step.tipZh;
  const showColors = lesson === 1 && stepIndex === 1;

  return (
    <div className="tour-guide pointer-events-none fixed inset-x-0 top-[clamp(60px,9vh,82px)] z-40 flex justify-center px-3 select-none"
      data-side={step.focusTarget !== 'hand_hq' && step.focusTarget !== 'tabletop_ongoing'}>
      <div
        className="pointer-events-auto w-full max-w-[660px] rounded-md bg-[#0F1C1E] border border-[#9A7D52] border-l-4 border-l-[#8E1B16] shadow-[0_12px_32px_rgba(0,0,0,0.72)] overflow-hidden"
        data-testid="tutorial-overlay"
        data-tutorial-lesson={lesson}
        data-tutorial-target={step.focusTarget}
        data-tutorial-step={stepIndex + 1}
      >
        <div
          className="h-[3px] w-full bg-[#1C2F33]"
          role="progressbar" aria-label={isEn ? 'Lesson progress' : '本局讲解进度'}
          aria-valuenow={stepIndex + 1} aria-valuemin={0} aria-valuemax={totalSteps}
          data-testid="tutorial-step-progress"
        >
          <div
            className="h-full bg-[#C43C34] motion-safe:transition-[width] duration-300 ease-out"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="px-3 sm:px-4 py-2.5 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-2 py-0.5 rounded bg-[#182C2F] border border-[#9A7D52]/70 font-times font-bold text-[13px] text-[#DFC17B] shrink-0">
                {isEn ? 'Game ' + lesson : '第 ' + lesson + ' 局'} · {stepIndex + 1}/{totalSteps}
              </span>
              <h3 className="font-songti font-bold text-[17px] text-[#EFE9DC] leading-tight">
                {isEn ? step.titleEn : step.titleZh}
              </h3>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 ml-auto text-sm font-songti font-bold">
              <button type="button" ref={skip} onClick={onSkip} data-testid="tutorial-skip-btn"
                aria-keyshortcuts="Escape" title={isEn ? 'Skip this tour (Esc)' : '跳过本局讲解 (Esc)'}
                className="px-1 py-1.5 text-[#B8C4C2] hover:text-[#EFE9DC] transition"
              >
                {isEn ? 'Skip tour' : '跳过本局讲解'}
              </button>
              <button type="button" ref={previous} onClick={onPrev} data-testid="tutorial-prev-btn"
                disabled={stepIndex === 0} aria-keyshortcuts="ArrowLeft" title={isEn ? 'Back (←)' : '上一步 (←)'}
                className="px-2 py-1.5 rounded bg-[#182C2F] border border-[#425252] hover:enabled:bg-[#234041] disabled:opacity-50 flex items-center gap-1 text-[#EFE9DC] transition"
              >
                <ArrowLeft size={14} />{isEn ? 'Back' : '上一步'}
              </button>
              <button type="button" ref={next} onClick={onNext} data-testid="tutorial-next-btn"
                aria-keyshortcuts="ArrowRight Enter Space" title={isEn ? 'Continue (→)' : '继续 (→)'}
                className="px-2.5 py-1.5 rounded bg-[#8E1B16] hover:bg-[#A8201A] border border-[#D4958A]/60 text-[#F7F2E7] flex items-center gap-1 transition"
              >
                <span>
                  {isLast ? (isEn ? 'Start Playing' : '开始推演') : isEn ? 'Next' : '下一步'}
                </span>
                {isLast ? <Check className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div aria-live="polite" aria-atomic="true">
            <div key={lesson + '-' + stepIndex} className="animate-page-enter">
              <p className="font-songti text-sm sm:text-[15px] text-[#F2ECE0] leading-[1.55]">
                {isEn ? step.bodyEn : step.bodyZh}
              </p>
              <div className="mt-1.5 pt-1.5 border-t border-[#2F4449] flex items-center gap-2 text-sm font-kaiti text-[#DFC79A]">
                <Sparkles className="w-3.5 h-3.5 text-[#B5986A] shrink-0" />
                {showColors ? <span className="flex flex-wrap gap-x-5 gap-y-1 font-songti font-bold">
                  {tip.split(' · ').map((band, i) =>
                    <span key={band} style={{ color: vitalColor(gaugeValues[i]) }}>{band}</span>)}
                </span> : <span>{tip}</span>}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
