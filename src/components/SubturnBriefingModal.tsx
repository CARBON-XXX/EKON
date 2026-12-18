import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { LanguageMode, SubturnBriefing } from '../engine/types';

export interface SubturnBriefingModalProps {
  open: boolean;
  briefing: SubturnBriefing | null;
  lang: LanguageMode;
  paused?: boolean;
  onDismiss: () => void;
}

const TELEGRAPH_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function prefersReducedMotion(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

/**
 * Subtle <= 240ms telegraph Scramble Text hook strictly for Latin/English subtitles.
 * NEVER applied to Chinese text; bypassed cleanly under prefers-reduced-motion.
 */
function useTelegraphScramble(
  target: string,
  triggerKey: string,
  enabled: boolean,
  paused = false,
): string {
  const [rendered, setRendered] = useState(target);

  useEffect(() => {
    if (!enabled || !target || paused || prefersReducedMotion()) {
      setRendered(target);
      return;
    }

    const durationMs = 230;
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      if (progress >= 1) {
        setRendered(target);
        return;
      }

      const revealCount = Math.floor(progress * target.length);
      let out = '';
      for (let i = 0; i < target.length; i++) {
        const ch = target[i];
        if (i < revealCount || !/[A-Za-z0-9]/.test(ch)) {
          out += ch;
        } else {
          const hash = (i * 19 + Math.floor(now / 26)) % TELEGRAPH_GLYPHS.length;
          const glyph = TELEGRAPH_GLYPHS[hash];
          out += ch === ch.toLowerCase() ? glyph.toLowerCase() : glyph;
        }
      }
      setRendered(out);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, triggerKey, enabled, paused]);

  return rendered;
}

/**
 * V3.4 Punchy History-Focused Floating Thunder Briefing Overlay:
 * - Pure transparent white typography floating directly over live 3D desk (ZERO opaque red card, ZERO blur!)
 * - DELETES left node summary tag & blue chevron `>` completely
 * - Monumental giant <=7-char white Songti headline + <=240ms telegraph Scramble Text on English Times subtitle
 * - SHORTER punchier white horizontal divider bar (~42% width)
 * - Dynamic reading duration (~7 chars/sec, clamped 6–15s) + sleek thin-line bottom countdown bar
 */
export const SubturnBriefingModal: React.FC<SubturnBriefingModalProps> = ({
  open,
  briefing,
  lang,
  paused = false,
  onDismiss,
}) => {
  const durationSec = useMemo(() => {
    if (!briefing) return 8;
    if (typeof briefing.durationSec === 'number' && Number.isFinite(briefing.durationSec)) {
      return Math.min(15, Math.max(6, Math.round(briefing.durationSec)));
    }
    const zhText = (briefing.bodyZh || briefing.historyExplainZh || '').replace(/\s+/g, '');
    return Math.min(15, Math.max(6, Math.ceil(zhText.length / 7)));
  }, [briefing]);

  const [secondsLeft, setSecondsLeft] = useState<number>(durationSec);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const remainingMsRef = useRef<number>(durationSec * 1000);
  const resumeAtRef = useRef<number | null>(null);

  const isEn = lang === 'en';
  const englishSubtitleTarget = briefing
    ? isEn
      ? `STAGE ${briefing.stage} · TURN ${briefing.subturn} — ARGENTINA MONETARY ARCHIVE`
      : briefing.headlineEn
    : '';

  const scrambledEnglishSubtitle = useTelegraphScramble(
    englishSubtitleTarget,
    `${briefing?.key ?? ''}-${lang}-${open ? '1' : '0'}`,
    open && Boolean(briefing),
    paused,
  );

  // Reset countdown budget whenever a briefing opens or changes
  useEffect(() => {
    remainingMsRef.current = durationSec * 1000;
    resumeAtRef.current = null;
    setSecondsLeft(durationSec);
  }, [open, briefing?.key, durationSec]);

  // Pausable countdown tick + auto-dismiss timer preserving exact remaining ms across tab switches
  useEffect(() => {
    if (!open || !briefing || paused) return;

    if (remainingMsRef.current <= 0) {
      onDismissRef.current();
      return;
    }

    let tickTimer: number | null = null;
    let dismissTimer: number | null = null;

    const startRunning = () => {
      const budgetMs = remainingMsRef.current;
      if (budgetMs <= 0) {
        onDismissRef.current();
        return;
      }

      const startedAt = performance.now();
      resumeAtRef.current = startedAt;
      setSecondsLeft(Math.max(0, Math.ceil(budgetMs / 1000)));

      const scheduleTick = () => {
        const liveRemaining = Math.max(0, budgetMs - (performance.now() - startedAt));
        const nextSec = Math.max(0, Math.ceil(liveRemaining / 1000));
        setSecondsLeft(nextSec);
        if (liveRemaining <= 0) return;
        const remainder = liveRemaining % 1000;
        const nextDelay = remainder > 25 ? remainder : 1000;
        tickTimer = window.setTimeout(scheduleTick, nextDelay);
      };

      const initialRemainder = budgetMs % 1000;
      const firstTickDelay = initialRemainder > 25 ? initialRemainder : 1000;
      tickTimer = window.setTimeout(scheduleTick, firstTickDelay);

      dismissTimer = window.setTimeout(() => {
        remainingMsRef.current = 0;
        resumeAtRef.current = null;
        onDismissRef.current();
      }, budgetMs);
    };

    const rafId = window.requestAnimationFrame(startRunning);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (tickTimer !== null) window.clearTimeout(tickTimer);
      if (dismissTimer !== null) window.clearTimeout(dismissTimer);
      if (resumeAtRef.current !== null) {
        const elapsed = Math.max(0, performance.now() - resumeAtRef.current);
        remainingMsRef.current = Math.max(0, remainingMsRef.current - elapsed);
        resumeAtRef.current = null;
      }
    };
  }, [open, briefing?.key, durationSec, paused]);

  useEffect(() => {
    if (!open || paused) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === 'Escape' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        onDismissRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, paused]);

  if (!open || !briefing) return null;

  const bodyZhText = briefing.bodyZh || briefing.historyExplainZh;
  const bodyEnText = briefing.bodyEn || briefing.detailEn;

  return (
    <div
      className="fixed inset-0 z-50 briefing-floating-scrim flex flex-col justify-center px-6 sm:px-14 lg:px-20 pt-[108px] pb-[76px] overflow-y-auto archival-scroll select-none"
      data-testid="subturn-briefing-modal"
      data-briefing-key={briefing.key}
      data-duration-seconds={durationSec}
      data-countdown-seconds={secondsLeft}
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? briefing.headlineEn : briefing.headlineZh}
    >
      <div className="w-full max-w-[940px] mx-auto animate-briefing-in flex flex-col items-start">
        {/* HUGE EXPLOSIVE MONUMENTAL WHITE SONGTI HEADLINE (<= 7 chars, zero adjectives, ZERO left tag/chevron!) */}
        <h1
          className={`${
            isEn
              ? 'font-times font-bold tracking-[0.04em]'
              : 'font-songti font-black tracking-[0.05em]'
          } text-white leading-[1.02] drop-shadow-[0_6px_26px_rgba(0,0,0,0.98)]`}
          style={{ fontSize: 'clamp(3rem, 7vw, 5.5rem)' }}
          data-testid="briefing-headline"
        >
          {isEn ? briefing.headlineEn : briefing.headlineZh}
        </h1>

        {/* ENGLISH SUBTITLE IN TIMES NEW ROMAN WITH <=240ms TELEGRAPH SCRAMBLE TEXT */}
        <p
          className="mt-2 font-times text-lg sm:text-2xl text-white/95 tracking-[0.06em] leading-snug drop-shadow-[0_3px_14px_rgba(0,0,0,0.98)]"
          data-testid="briefing-headline-en"
        >
          {scrambledEnglishSubtitle}
        </p>

        {/* SHORTER, PUNCHIER WHITE HORIZONTAL DIVIDER BAR (~42% WIDTH) */}
        <div
          className="w-[42%] min-w-[220px] max-w-[440px] h-[10px] bg-white border-[2px] border-[#080D12] shadow-[0_4px_18px_rgba(0,0,0,0.92)] my-4 shrink-0"
          data-testid="briefing-divider-bar"
          aria-hidden="true"
        />

        {/* HISTORY-FOCUSED EDITORIAL NARRATION */}
        <div className="w-full max-w-3xl space-y-3">
          {!isEn && (
            <p
              className="text-white font-songti text-lg sm:text-[21px] leading-[1.68] drop-shadow-[0_2px_14px_rgba(0,0,0,0.98)]"
              data-testid="briefing-body-zh"
            >
              {bodyZhText}
            </p>
          )}

          <p
            className={`font-times text-sm sm:text-[16.5px] text-white/90 leading-[1.6] drop-shadow-[0_2px_12px_rgba(0,0,0,0.98)] ${
              !isEn ? 'pt-2.5 border-t border-white/25' : ''
            }`}
            data-testid="briefing-detail-en"
          >
            {bodyEnText}
          </p>
        </div>

        {/* SLEEK THIN-LINE BOTTOM COUNTDOWN BAR (Step progress) + MANUAL PROCEED CTA */}
        <div className="mt-6 w-full max-w-3xl space-y-3">
          <div
            className="w-full h-[3px] bg-white/20 rounded-full overflow-hidden"
            data-testid="briefing-countdown-bar"
          >
            <div
              key={`${briefing.key}-${durationSec}`}
              className="h-full w-full bg-[#EFE9DC] animate-briefing-bar"
              style={
                {
                  '--briefing-duration': `${durationSec}s`,
                  animationPlayState: paused ? 'paused' : 'running',
                } as React.CSSProperties
              }
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <span className="font-times text-xs sm:text-sm text-[#DDD5C5] tracking-[0.14em] uppercase drop-shadow-[0_2px_8px_rgba(0,0,0,0.98)]">
              {isEn
                ? `STAGE ${briefing.stage} · TURN ${briefing.subturn} · AUTO-CONTINUING IN ${secondsLeft}S`
                : `阶段 ${briefing.stage} · 回合 ${briefing.subturn} · ${secondsLeft} 秒后自动继续`}
            </span>

            <button
              type="button"
              onClick={onDismiss}
              data-testid="briefing-dismiss-btn"
              className="ekon-btn px-6 py-2 rounded bg-[#0E1A18] hover:bg-[#172B28] border border-[#EFE9DC] text-[#EFE9DC] font-songti font-bold text-base tracking-[0.14em] flex items-center gap-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.8)] cursor-pointer shrink-0"
            >
              <span>{isEn ? `PROCEED (${secondsLeft}s)` : `立即进入（${secondsLeft}s）`}</span>
              <ArrowRight className="w-5 h-5 text-[#B5986A]" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
