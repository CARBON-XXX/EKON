import React, { useEffect, useRef, useState } from 'react';
import {
  Lock,
  AlertTriangle,
  Shield,
  Skull,
  TrendingUp,
  Landmark,
  Scale,
} from 'lucide-react';
import type {
  APChartTab,
  CardFrameType,
  CardId,
  LanguageMode,
  PlayValidation,
  StatKey,
} from '../engine/types';
import { CARD_CATALOG, CORRALITO_GATE_TOKEN } from '../engine/cards';
import { getCardArtPath } from '../data/artManifest';

export interface CardInspectorLeftProps {
  cardId: CardId | null;
  lang: LanguageMode;
  validation?: PlayValidation | null;
  liveHp?: number | null;
  upcomingBadge?: string | null;
  /** True when APClipboard is currently expanded alongside this inspector */
  apOpen?: boolean;
  /** True when CardInspectorLeft should sit in the center-paired left slot */
  pairAligned?: boolean;
  /** Recommended AP chart tab driven by this card */
  recommendedChartTab?: APChartTab | null;
  /** True when live dashed-curve projection is flowing into the AP panel */
  hasActivePreview?: boolean;
  /** Pause parallax tilt rAF loop when tabbed away */
  paused?: boolean;
  /** Disable parallax tilt when user prefers reduced motion */
  reducedMotion?: boolean;
}

const TYPE_RIBBON_PALETTE: Record<
  CardFrameType,
  { fillTop: string; fillBot: string; stroke: string; text: string }
> = {
  regime: {
    fillTop: '#1A3047',
    fillBot: '#0E1C2B',
    stroke: '#C4A675',
    text: '#F5EFE2',
  },
  policy: {
    fillTop: '#7D1914',
    fillBot: '#470D0A',
    stroke: '#C8AA7A',
    text: '#F7F1E5',
  },
  unit: {
    fillTop: '#1B3E35',
    fillBot: '#0F241F',
    stroke: '#C4A675',
    text: '#F5EFE2',
  },
  enemy_unit: {
    fillTop: '#541214',
    fillBot: '#290708',
    stroke: '#B89060',
    text: '#F5E6DC',
  },
  enemy_crisis: {
    fillTop: '#611212',
    fillBot: '#2E0707',
    stroke: '#BD9460',
    text: '#F5E6DC',
  },
  curse: {
    fillTop: '#301933',
    fillBot: '#170B1A',
    stroke: '#AE8D6B',
    text: '#EFE4EF',
  },
};

const AP_MODEL_LABEL: Record<APChartTab, { zh: string; en: string }> = {
  macro_dual: { zh: '货币市场 (MS/MD)', en: 'Money Market' },
  t_account: { zh: '银行 T 型账本', en: 'Bank T-Account' },
  fisher_lf: { zh: '可贷资金 · 费雪', en: 'Loanable Funds & Fisher' },
};

function getStatFullLabel(stat: StatKey, isEn: boolean): string {
  if (isEn) return stat;
  return stat === 'CT' ? 'CT' : stat === 'FS' ? 'FS' : 'RO';
}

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

function resolveArtPath(cardId: CardId): string {
  if (cardId === 'ar2_corralito_gate') return getCardArtPath(cardId);
  return CARD_CATALOG[cardId]?.artPath ?? getCardArtPath(cardId);
}

/**
 * V3.7 Same-Height Center-Paired Archival Card Inspector:
 * - Strictly `pointer-events-none` and lifted cleanly above the 3D hand-card fan (`--ekon-pair-top`)
 * - Exact same height as compact zero-scroll APClipboard (`--ekon-pair-card-h`) with clean gap
 * - Crisp 0.25s (`250ms`) card-to-card artwork crossfade + warm-bronze reveal for instant hand sweeps
 * - Stays paired side-by-side when the user moves the cursor onto the interactive APClipboard
 */
export const CardInspectorLeft: React.FC<CardInspectorLeftProps> = ({
  cardId,
  lang,
  validation,
  liveHp,
  upcomingBadge,
  apOpen = false,
  pairAligned = false,
  recommendedChartTab = null,
  paused = false,
  reducedMotion = false,
}) => {
  const isEn = lang === 'en';
  const prevCardIdRef = useRef<CardId | null>(null);
  const dissolveTimerRef = useRef<number | null>(null);
  const [swapSheenKey, setSwapSheenKey] = useState<number>(0);
  const [isFreshEntrance, setIsFreshEntrance] = useState<boolean>(true);
  const [dissolvingArt, setDissolvingArt] = useState<{ key: number; path: string } | null>(null);

  // Subtle Parallax Ticket cursor tilt (<= ±3.8° damped rAF, strictly matte bronze sheen).
  // Mutates DOM transform & gradient directly via refs — ZERO React re-renders per frame,
  // auto-stops when settled, and halts completely when background-paused!
  const cardRootRef = useRef<HTMLDivElement | null>(null);
  const sheenRef = useRef<HTMLDivElement | null>(null);
  const targetTiltRef = useRef({ rx: 0, ry: 0, sx: 50, sy: 35 });
  const currentTiltRef = useRef({ rx: 0, ry: 0, sx: 50, sy: 35 });

  useEffect(() => {
    const prev = prevCardIdRef.current;
    if (cardId && !prev) {
      setIsFreshEntrance(true);
      setDissolvingArt(null);
    } else if (cardId && prev && cardId !== prev) {
      setIsFreshEntrance(false);
      setSwapSheenKey((k) => {
        const nextKey = k + 1;
        setDissolvingArt({ key: nextKey, path: resolveArtPath(prev) });
        return nextKey;
      });
      if (dissolveTimerRef.current !== null) {
        window.clearTimeout(dissolveTimerRef.current);
      }
      dissolveTimerRef.current = window.setTimeout(() => {
        setDissolvingArt(null);
        dissolveTimerRef.current = null;
      }, 270);
    } else if (!cardId) {
      setDissolvingArt(null);
    }
    prevCardIdRef.current = cardId;
    return () => {
      if (dissolveTimerRef.current !== null && !cardId) {
        window.clearTimeout(dissolveTimerRef.current);
        dissolveTimerRef.current = null;
      }
    };
  }, [cardId]);

  useEffect(() => {
    return () => {
      if (dissolveTimerRef.current !== null) {
        window.clearTimeout(dissolveTimerRef.current);
        dissolveTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const applyTiltToDom = (rx: number, ry: number, sx: number, sy: number) => {
      if (cardRootRef.current) {
        cardRootRef.current.style.transform = `perspective(1020px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      }
      if (sheenRef.current) {
        sheenRef.current.style.background = `radial-gradient(circle at ${sx.toFixed(1)}% ${sy.toFixed(1)}%, rgba(232,211,172,0.13) 0%, rgba(180,152,107,0.04) 36%, transparent 68%)`;
      }
    };

    if (!cardId || reducedMotion || prefersReducedMotion()) {
      targetTiltRef.current = { rx: 0, ry: 0, sx: 50, sy: 35 };
      currentTiltRef.current = { rx: 0, ry: 0, sx: 50, sy: 35 };
      applyTiltToDom(0, 0, 50, 35);
      return;
    }

    if (paused) {
      return;
    }

    // Ensure freshly mounted card reflects current damped tilt immediately
    applyTiltToDom(
      currentTiltRef.current.rx,
      currentTiltRef.current.ry,
      currentTiltRef.current.sx,
      currentTiltRef.current.sy,
    );

    let rafId = 0;

    const step = () => {
      rafId = 0;
      const c = currentTiltRef.current;
      const t = targetTiltRef.current;
      const dx = t.rx - c.rx;
      const dy = t.ry - c.ry;
      const dsx = t.sx - c.sx;
      const dsy = t.sy - c.sy;
      if (
        Math.abs(dx) > 0.02 ||
        Math.abs(dy) > 0.02 ||
        Math.abs(dsx) > 0.05 ||
        Math.abs(dsy) > 0.05
      ) {
        c.rx += dx * 0.12;
        c.ry += dy * 0.12;
        c.sx += dsx * 0.12;
        c.sy += dsy * 0.12;
        applyTiltToDom(c.rx, c.ry, c.sx, c.sy);
        rafId = window.requestAnimationFrame(step);
      } else {
        c.rx = t.rx;
        c.ry = t.ry;
        c.sx = t.sx;
        c.sy = t.sy;
        applyTiltToDom(c.rx, c.ry, c.sx, c.sy);
      }
    };

    const scheduleStep = () => {
      if (rafId === 0) {
        rafId = window.requestAnimationFrame(step);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const nx = (e.clientX / vw) * 2 - 1;
      const ny = (e.clientY / vh) * 2 - 1;
      targetTiltRef.current = {
        rx: Math.max(-3.6, Math.min(3.6, -ny * 3.2)),
        ry: Math.max(-3.8, Math.min(3.8, nx * 3.6)),
        sx: Math.max(18, Math.min(82, 50 + nx * 24)),
        sy: Math.max(14, Math.min(72, 36 + ny * 18)),
      };
      scheduleStep();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [cardId, paused, reducedMotion]);

  if (!cardId) return null;

  const isToken = cardId === 'ar2_corralito_gate';
  const def = !isToken ? CARD_CATALOG[cardId] : null;

  const frameType: CardFrameType = def ? def.frameType : 'unit';
  const ribbonColors = TYPE_RIBBON_PALETTE[frameType] ?? TYPE_RIBBON_PALETTE.policy;
  const artPath = def?.artPath ?? getCardArtPath(cardId);

  const titlePrimary = def
    ? isEn
      ? def.name.en
      : def.name.zh
    : isEn
      ? CORRALITO_GATE_TOKEN.name.en
      : CORRALITO_GATE_TOKEN.name.zh;

  const titleSubtitle = def
    ? isEn
      ? def.subtitle.en
      : def.name.en.toUpperCase()
    : isEn
      ? 'WITHDRAWAL BARRIER'
      : 'CORRALITO GATE';

  const typeLabelText = def
    ? isEn
      ? def.typeLabel.en
      : def.typeLabel.zh
    : isEn
      ? 'UNIT'
      : '护盾';

  const effectLines: string[] = def
    ? isEn
      ? def.effectLinesEn?.length
        ? def.effectLinesEn
        : def.effectSummary.en.split('\n').filter(Boolean)
      : def.effectLinesZh?.length
        ? def.effectLinesZh
        : def.effectSummary.zh.split('\n').filter(Boolean)
    : isEn
      ? CORRALITO_GATE_TOKEN.effectLinesEn ?? ['Bank Shield (SH) 24 (Guards FS)']
      : CORRALITO_GATE_TOKEN.effectLinesZh ?? ['银行护盾（SH）24（守卫金融稳定 FS）'];

  const historyText = def
    ? isEn
      ? def.historyNote.en
      : def.historyNote.zh
    : isEn
      ? CORRALITO_GATE_TOKEN.historyNote?.en ??
        'Dec 2001 cash withdrawal freeze limited citizens to 250 pesos per week.'
      : CORRALITO_GATE_TOKEN.historyNote?.zh ??
        '2001 年 12 月提现管制令将每周取款锁死在 250 比索。';

  const linkedTab: APChartTab = recommendedChartTab ?? def?.apChartTab ?? 't_account';
  const linkedModelInfo = AP_MODEL_LABEL[linkedTab];
  const LinkedModelIcon =
    linkedTab === 'macro_dual' ? TrendingUp : linkedTab === 't_account' ? Landmark : Scale;

  const costEntries = def
    ? (Object.entries(def.cost).filter(([, v]) => (v ?? 0) > 0) as Array<[StatKey, number]>)
    : [];
  const isEnemyCard = frameType === 'enemy_unit' || frameType === 'enemy_crisis';
  const unitHp = liveHp ?? def?.minionSpec?.hp ?? (isToken ? CORRALITO_GATE_TOKEN.hp : null);
  const guardStat = def?.minionSpec?.guardStat ?? (isToken ? 'FS' : undefined);
  const hasTaunt = Boolean(def?.minionSpec?.tauntBoss);

  const isBlocked = Boolean(validation && !validation.playable && validation.reasonText);
  const willBreachTrinity = Boolean(validation?.willTriggerTrinityBreach);

  // Calibrated bold header typography for matched-height 331x496..376x564 2:3 card
  const titleLen = titlePrimary.length;
  const headerTitleClass = isEn
    ? titleLen > 16
      ? 'font-times text-[length:clamp(18px,2.2vh,21px)] tracking-[0.02em] uppercase'
      : titleLen > 12
        ? 'font-times text-[length:clamp(20px,2.45vh,23px)] tracking-[0.03em] uppercase'
        : 'font-times text-[length:clamp(22px,2.7vh,25px)] tracking-[0.04em] uppercase'
    : titleLen >= 7
      ? 'font-songti text-[length:clamp(23px,2.9vh,26px)] tracking-[0.02em]'
      : titleLen === 6
        ? 'font-songti text-[length:clamp(25px,3.1vh,29px)] tracking-[0.03em]'
        : titleLen === 5
          ? 'font-songti text-[length:clamp(27px,3.35vh,31px)] tracking-[0.05em]'
          : 'font-songti text-[length:clamp(30px,3.7vh,34px)] tracking-[0.06em]';

  // High-legibility adaptive body text calibrated for zero overflow even at 1280x720 (496px tall)
  const lineCount = effectLines.length;
  const totalEffectChars = effectLines.reduce((acc, s) => acc + s.length, 0);
  const isUltraDense =
    lineCount >= 5 ||
    (lineCount >= 4 &&
      (totalEffectChars > (isEn ? 148 : 76) || historyText.length > (isEn ? 320 : 134)));
  const isMediumDense = !isUltraDense && (lineCount >= 4 || historyText.length > (isEn ? 280 : 114));

  const effectSizeClass = isEn
    ? isUltraDense
      ? 'font-times text-[length:clamp(12px,1.5vh,14px)] leading-[1.22]'
      : isMediumDense
        ? 'font-times text-[length:clamp(13px,1.62vh,15px)] leading-[1.25]'
        : 'font-times text-[length:clamp(14px,1.76vh,16.5px)] leading-[1.28]'
    : isUltraDense
      ? 'font-songti text-[length:clamp(12.5px,1.58vh,14.5px)] leading-[1.22]'
      : isMediumDense
        ? 'font-songti text-[length:clamp(13.5px,1.72vh,15.5px)] leading-[1.26]'
        : 'font-songti text-[length:clamp(15px,1.9vh,17.5px)] leading-[1.3]';

  const historySizeClass = isEn
    ? isUltraDense
      ? 'font-times text-[length:clamp(11px,1.3vh,12.5px)] leading-[1.24]'
      : isMediumDense
        ? 'font-times text-[length:clamp(11.5px,1.38vh,13px)] leading-[1.28]'
        : 'font-times text-[length:clamp(12px,1.46vh,13.5px)] leading-[1.32]'
    : isUltraDense
      ? 'font-kaiti text-[length:clamp(11.5px,1.36vh,12.5px)] leading-[1.28]'
      : isMediumDense
        ? 'font-kaiti text-[length:clamp(12px,1.44vh,13.2px)] leading-[1.32]'
        : 'font-kaiti text-[length:clamp(12.5px,1.54vh,14px)] leading-[1.35]';

  return (
    <div
      className={`pointer-events-none fixed -translate-y-1/2 z-30 will-change-transform ${
        isFreshEntrance ? 'animate-inspector-enter' : ''
      }`}
      style={{
        top: 'var(--ekon-pair-top)',
        left: pairAligned ? 'var(--ekon-pair-card-left)' : 'var(--ekon-solo-card-left)',
        transitionProperty: 'left, top, opacity',
        transitionDuration: '250ms',
        transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      data-testid="card-inspector"
      data-paired={apOpen ? 'true' : 'false'}
      data-switch-duration="250ms"
    >
      {/* Optional Enemy Next-Action Banner anchored cleanly ABOVE card without shifting vertical center */}
      {upcomingBadge && (
        <div className="pointer-events-none absolute bottom-full mb-2 left-0 right-0 px-3 py-1.5 rounded bg-[#210D0C] border-2 border-[#B83228] text-[#F7E2DE] font-songti font-bold text-xs sm:text-sm tracking-wide shadow-xl flex items-center gap-2">
          <Skull className="w-4 h-4 text-[#E8695E] shrink-0" />
          <span className="truncate">{upcomingBadge}</span>
        </div>
      )}

      {/* V3.6 SAME-HEIGHT, CENTER-PAIRED BORDERLESS 2:3 COLLECTOR CARD (NO DECORATIVE ARROW) */}
      <div
        ref={cardRootRef}
        className="pointer-events-none relative rounded-[12px] overflow-hidden shadow-[0_28px_68px_rgba(0,0,0,0.94),0_6px_20px_rgba(0,0,0,0.78)] ring-2 ring-inset ring-[#C4A675]/65 vellum-card-base select-none will-change-transform"
        style={{
          width: 'var(--ekon-pair-card-w)',
          height: 'var(--ekon-pair-card-h)',
          transform: 'perspective(1020px) rotateX(0.00deg) rotateY(0.00deg)',
          transformStyle: 'preserve-3d',
        }}
      >
        {/* 1. FULL-BLEED UNIQUE OIL PAINTING ARTWORK (Top 48%) with 1.5s Crossfade Dissolve */}
        <div className="absolute inset-x-0 top-0 h-[48%] overflow-hidden">
          <img
            src={artPath}
            alt={titlePrimary}
            className="w-full h-full object-cover object-center scale-[1.03]"
          />
          {dissolvingArt && (
            <img
              key={dissolvingArt.key}
              src={dissolvingArt.path}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center scale-[1.03] animate-card-art-dissolve"
            />
          )}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(10,8,6,0.9) 0%, rgba(13,11,9,0.58) 28%, rgba(14,12,10,0.12) 56%, rgba(18,14,10,0.34) 84%, rgba(22,17,12,0.64) 100%)',
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse at 52% 48%, transparent 52%, rgba(12,10,8,0.64) 100%)',
            }}
          />
        </div>

        {/* 2. ORGANIC FEATHERED TRANSITION INTO DIGNIFIED SOVEREIGN-BOND VELLUM (Bottom 58.5%, GPU-composited zero SVG blur!) */}
        <div className="absolute inset-x-0 bottom-0 h-[58.5%] pointer-events-none">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 -top-[26px] h-[34px]"
            style={{
              background:
                'linear-gradient(180deg, rgba(234,224,201,0) 0%, rgba(234,224,201,0.34) 48%, rgba(230,218,194,0.86) 86%, rgba(226,212,183,0.98) 100%)',
            }}
          />
          <svg
            viewBox="0 0 320 40"
            preserveAspectRatio="none"
            className="relative w-full h-[34px] block -mt-[19px]"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="vellumMistGradV36" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#EAE0C9" stopOpacity="0" />
                <stop offset="55%" stopColor="#EAE0C9" stopOpacity="0.48" />
                <stop offset="100%" stopColor="#E6DAC2" stopOpacity="0.92" />
              </linearGradient>
              <linearGradient id="vellumFadeGradV36" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#E6DAC2" stopOpacity="0.18" />
                <stop offset="52%" stopColor="#E6DAC2" stopOpacity="0.86" />
                <stop offset="100%" stopColor="#E2D4B7" stopOpacity="1" />
              </linearGradient>
            </defs>
            <path
              d="M-10,20 C28,11 60,25 98,16 C138,7 174,23 212,15 C250,8 286,22 330,13 L330,42 L-10,42 Z"
              fill="url(#vellumMistGradV36)"
            />
            <path
              d="M-10,26 C22,19 48,28 82,22 C116,16 148,27 184,21 C222,15 258,26 292,20 C308,17 320,22 330,19 L330,42 L-10,42 Z"
              fill="url(#vellumFadeGradV36)"
            />
          </svg>

          <div className="relative w-full h-[calc(100%-15px)] vellum-card-base overflow-hidden">
            <svg
              className="absolute inset-0 w-full h-full opacity-[0.09] mix-blend-multiply"
              viewBox="0 0 320 180"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M0,24 Q80,6 160,24 T320,24 M0,48 Q80,30 160,48 T320,48 M0,72 Q80,54 160,72 T320,72 M0,96 Q80,78 160,96 T320,96 M0,120 Q80,102 160,120 T320,120 M0,144 Q80,126 160,144 T320,144"
                fill="none"
                stroke="#5A4326"
                strokeWidth="1.05"
              />
            </svg>
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse at 50% 42%, transparent 56%, rgba(76,54,28,0.28) 100%)',
              }}
            />
          </div>
        </div>

        {/* 3. TOP-LEFT ART-DECO VERTICAL TYPE RIBBON */}
        <div className="absolute top-0 left-3 z-20 drop-shadow-[0_6px_14px_rgba(0,0,0,0.78)]">
          <svg width="48" height="84" viewBox="0 0 48 84" className="block" aria-hidden="true">
            <defs>
              <linearGradient id={`ribbon-v36-${frameType}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={ribbonColors.fillTop} />
                <stop offset="100%" stopColor={ribbonColors.fillBot} />
              </linearGradient>
            </defs>
            <path
              d="M2,0 L46,0 L46,65 L24,80 L2,65 Z"
              fill={`url(#ribbon-v36-${frameType})`}
              stroke={ribbonColors.stroke}
              strokeWidth="2.5"
            />
            <path
              d="M7,2.5 L41,2.5 L41,61.5 L24,73.5 L7,61.5 Z"
              fill="none"
              stroke={ribbonColors.stroke}
              strokeOpacity="0.65"
              strokeWidth="1.3"
            />
          </svg>
          <div
            className="absolute inset-0 pt-1.5 pb-4 flex flex-col items-center justify-center text-center"
            style={{ color: ribbonColors.text }}
          >
            {isEn ? (
              <span className="font-times font-bold text-[11.5px] tracking-[0.14em] uppercase leading-none whitespace-nowrap -rotate-90">
                {typeLabelText}
              </span>
            ) : (
              <span className="font-songti font-bold text-[20px] leading-[1.16] tracking-normal">
                {typeLabelText.split('').map((ch, i) => (
                  <span key={i} className="block">
                    {ch}
                  </span>
                ))}
              </span>
            )}
          </div>
        </div>

        {/* 4. TOP-CENTER INTEGRATED HEADER */}
        <div
          key={`hdr-${swapSheenKey}`}
          className={`absolute top-2.5 inset-x-0 pl-[64px] pr-3.5 z-20 text-center ${
            swapSheenKey > 0 ? 'animate-card-switch-reveal' : ''
          }`}
        >
          <h3
            className={`${headerTitleClass} font-bold text-[#F7F2E7] leading-[1.08] drop-shadow-[0_3px_10px_rgba(0,0,0,0.98)]`}
          >
            {titlePrimary}
          </h3>

          <div className="mt-1 flex items-center justify-center gap-2">
            <span className="h-[1.5px] flex-1 max-w-[30px] bg-gradient-to-r from-transparent to-[#C4A675]/90" />
            <span className="font-times font-bold text-[12px] tracking-[0.12em] text-[#E6D9BE] uppercase truncate drop-shadow">
              {titleSubtitle}
            </span>
            <span className="h-[1.5px] flex-1 max-w-[30px] bg-gradient-to-l from-transparent to-[#C4A675]/90" />
          </div>
        </div>

        {/* 5. MID-LEFT SCULPTED OCTAGONAL CRIMSON-BRONZE COST SEAL (lifted cleanly above 1st effect bullet) */}
        <div className="absolute left-3 top-[30.5%] [@media(max-height:780px)]:top-[28%] z-20 drop-shadow-[0_8px_18px_rgba(0,0,0,0.82)]">
          <div className="relative w-[74px] h-[74px] [@media(max-height:780px)]:w-[62px] [@media(max-height:780px)]:h-[62px] flex items-center justify-center">
            <svg viewBox="0 0 92 92" className="absolute inset-0 w-full h-full" aria-hidden="true">
              <defs>
                <linearGradient id="costOctagonV36" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={
                      isEnemyCard
                        ? '#5A1214'
                        : costEntries.length === 0
                          ? '#234F3C'
                          : '#8E1D17'
                    }
                  />
                  <stop
                    offset="100%"
                    stopColor={
                      isEnemyCard
                        ? '#280708'
                        : costEntries.length === 0
                          ? '#12291F'
                          : '#480D09'
                    }
                  />
                </linearGradient>
                <linearGradient id="costBronzeRimV36" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#D8C094" />
                  <stop offset="50%" stopColor="#A6885C" />
                  <stop offset="100%" stopColor="#654F30" />
                </linearGradient>
              </defs>
              <polygon points="1,46 10,38 10,54" fill="url(#costBronzeRimV36)" />
              <polygon points="91,46 82,38 82,54" fill="url(#costBronzeRimV36)" />
              <polygon
                points="28,6 64,6 86,28 86,64 64,86 28,86 6,64 6,28"
                fill="url(#costOctagonV36)"
                stroke="url(#costBronzeRimV36)"
                strokeWidth="4.2"
              />
              <polygon
                points="31,12.5 61,12.5 79.5,31 79.5,61 61,79.5 31,79.5 12.5,61 12.5,31"
                fill="none"
                stroke="#D8C094"
                strokeOpacity="0.65"
                strokeWidth="1.5"
              />
            </svg>

            <div className="relative z-10 flex flex-col items-center justify-center text-center leading-none">
              {isEnemyCard && unitHp !== null ? (
                <>
                  <span className="font-num font-bold text-[24px] [@media(max-height:780px)]:text-[20px] text-[#F7F2E7]">{unitHp}</span>
                  <span className="font-times font-bold text-[12px] [@media(max-height:780px)]:text-[10.5px] tracking-[0.12em] text-[#E6D9BE] mt-0.5">
                    HP
                  </span>
                </>
              ) : costEntries.length === 1 ? (
                <>
                  <span className="font-num font-bold text-[24px] [@media(max-height:780px)]:text-[20px] text-[#F7F2E7] tracking-tight">
                    -{costEntries[0][1]}
                  </span>
                  <span className="font-times font-bold text-[12px] [@media(max-height:780px)]:text-[10.5px] tracking-[0.12em] text-[#E6D9BE] mt-0.5">
                    {getStatFullLabel(costEntries[0][0], isEn)}
                  </span>
                </>
              ) : costEntries.length >= 2 ? (
                <div className="flex flex-col gap-0.5">
                  {costEntries.slice(0, 2).map(([st, val]) => (
                    <span
                      key={st}
                      className="font-num font-bold text-[14px] [@media(max-height:780px)]:text-[12px] text-[#F7F2E7] leading-tight"
                    >
                      -{val} {st}
                    </span>
                  ))}
                </div>
              ) : (
                <>
                  <span className="font-num font-bold text-[22px] [@media(max-height:780px)]:text-[19px] text-[#F7F2E7]">0</span>
                  <span className="font-songti font-bold text-[11.5px] [@media(max-height:780px)]:text-[10px] text-[#CBEAD8] mt-0.5">
                    {isEn ? 'FREE' : '无耗'}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Mid-Right Unit HP / Taunt Medallion */}
        {!isEnemyCard && unitHp !== null && (
          <div className="absolute right-3 top-[35%] [@media(max-height:780px)]:top-[31%] z-20 px-2.5 py-1 rounded bg-[#142538] border-2 border-[#C4A675] shadow-lg flex items-center gap-1.5 text-[#F5EFE2]">
            <Shield className="w-4 h-4 text-[#84BEEA]" />
            <span className="font-num font-bold text-base leading-none">
              {unitHp}
              {guardStat ? ` ${guardStat}` : ''}
            </span>
          </div>
        )}
        {isEnemyCard && hasTaunt && (
          <div className="absolute right-3 top-[35%] [@media(max-height:780px)]:top-[31%] z-20 px-2.5 py-1 rounded bg-[#521212] border-2 border-[#C4A675] shadow-lg text-[#F7E8E0] font-songti font-bold text-sm leading-none">
            {isEn ? 'TAUNT' : '嘲讽阻挡'}
          </div>
        )}

        {/* 6. BOTTOM STRUCTURED DETAILS + HISTORY NOTE + INTEGRATED POLICY MODEL FOOTER */}
        <div
          key={`body-${swapSheenKey}`}
          className={`absolute inset-x-0 bottom-0 h-[55.5%] z-20 flex flex-col justify-between ${
            swapSheenKey > 0 ? 'animate-card-switch-reveal' : ''
          }`}
        >
          <div className="flex-1 min-h-0 px-4 [@media(max-height:780px)]:px-3 pt-2 [@media(max-height:780px)]:pt-1.5 pb-1.5 [@media(max-height:780px)]:pb-1 flex flex-col justify-between gap-1 [@media(max-height:780px)]:gap-0.5">
            <ul
              className="my-auto space-y-0.5 text-left"
              data-testid="inspector-effect-lines"
            >
              {effectLines.map((line, idx) => (
                <li
                  key={idx}
                  className={`${effectSizeClass} font-bold text-[#140D06] flex items-start gap-2`}
                >
                  <span
                    aria-hidden="true"
                    className="mt-[0.42em] w-[6px] h-[6px] rotate-45 bg-[#8E1B16] shrink-0"
                  />
                  <span className="font-num">{line}</span>
                </li>
              ))}
            </ul>

            {/* Thicker Dignified Patinated-Bronze Divider */}
            <div className="flex items-center justify-center gap-2 my-0.5 shrink-0">
              <span className="h-[2px] flex-1 bg-gradient-to-r from-transparent via-[#7A5E36] to-[#7A5E36]" />
              <span className="w-2 h-2 rotate-45 border-[1.5px] border-[#6B502C] bg-[#C4A675]" />
              <span className="h-[2px] flex-1 bg-gradient-to-l from-transparent via-[#7A5E36] to-[#7A5E36]" />
            </div>

            {/* Fuller Causal Historical Background Note */}
            <p className={`${historySizeClass} text-[#3D2F20] font-medium text-left shrink-0`}>
              {historyText}
            </p>
          </div>

          {/* 7. CLEAN TEXT CARD <-> POLICY CORRESPONDENCE FOOTER (No decorative arrow) */}
          <div
            data-testid="card-linked-model-badge"
            className="shrink-0 px-3.5 [@media(max-height:780px)]:px-2.5 py-1.5 [@media(max-height:780px)]:py-1 bg-[#0F1C1E] border-t-2 border-[#B4986B] flex items-center justify-between gap-2 text-[#EFE9DC]"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <LinkedModelIcon className="w-3.5 h-3.5 text-[#D4B782] shrink-0" />
              <span className="font-songti font-bold text-xs text-[#CBB792] whitespace-nowrap">
                {isEn ? 'LINKED MODEL' : '对应政策模型'}
              </span>
            </div>
            <div
              className={`px-2 py-0.5 rounded-sm border font-songti font-bold text-xs leading-tight shrink-0 transition-colors ${
                apOpen
                  ? 'bg-[#21383B] border-[#D4B782] text-[#FBF4E4]'
                  : 'bg-[#162729] border-[#7E6846] text-[#E6D9BE]'
              }`}
            >
              <span>{isEn ? linkedModelInfo.en : linkedModelInfo.zh}</span>
            </div>
          </div>
        </div>

        {/* Subtle Matte Warm-Bronze Specular Sheen coupled to Parallax Tilt */}
        <div
          ref={sheenRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-25"
          style={{
            background:
              'radial-gradient(circle at 50.0% 35.0%, rgba(232,211,172,0.13) 0%, rgba(180,152,107,0.04) 36%, transparent 68%)',
          }}
        />

        {/* Smooth 1.5s Card-Switch Warm-Bronze Sheen */}
        {swapSheenKey > 0 && (
          <div
            key={swapSheenKey}
            className="pointer-events-none absolute inset-0 z-30 rounded-[12px] ring-2 ring-inset ring-[#C4A675]/80 animate-card-sheen"
          />
        )}
      </div>

      {/* Warning Plaques anchored cleanly BELOW Card without shifting vertical center */}
      {isBlocked && validation?.reasonText && (
        <div
          className="pointer-events-none absolute top-full mt-2 left-0 right-0 px-3 py-1.5 rounded bg-[#2B100E] border-2 border-[#C83B30] text-[#F7E2DE] text-xs sm:text-sm font-songti font-bold shadow-xl flex items-center gap-2"
          data-testid="inspector-block-reason"
        >
          <Lock className="w-4 h-4 text-[#F0786E] shrink-0" />
          <span>{isEn ? validation.reasonText.en : validation.reasonText.zh}</span>
        </div>
      )}

      {!isBlocked && willBreachTrinity && (
        <div
          className="pointer-events-none absolute top-full mt-2 left-0 right-0 px-3 py-1.5 rounded bg-[#36110E] border-2 border-[#D94338] text-[#F7E4DC] text-xs sm:text-sm font-songti font-bold shadow-xl flex items-center gap-2 alarm-pulse"
          data-testid="inspector-trinity-warn"
        >
          <AlertTriangle className="w-4 h-4 text-[#F0786E] shrink-0" />
          <span>
            {isEn
              ? 'Warning: Enacting this card triggers Impossible Trinity breach.'
              : '警告：颁布此牌将触发不可能三角系统性违约！'}
          </span>
        </div>
      )}
    </div>
  );
};
