import React, { useEffect, useState } from 'react';
import type { LanguageMode } from '../engine/types';

export interface QuotaLampExtinguishEvent {
  nonce: number;
  /** Index 0 = institution lamp; indices 1..3 = policy lamps; -1 when spent policy lamp immediately relit */
  extinguishedIndex: number;
  /** Lamp indices (1..3) relit via immediate POLICY_REFUNDED kill reward on this play */
  refundedIndices?: number[];
  /** Number of policy actions refunded on this play */
  refundCount?: number;
  minionPlaysLeft: number;
  policyPlaysLeft: number;
  cardTitle: string;
}

export interface QuotaLampOverlayProps {
  event: QuotaLampExtinguishEvent | null;
  lang: LanguageMode;
  reducedMotion?: boolean;
}

/**
 * V3.4 Desk-Side Ceremonial Quota Lamp Overlay:
 * Driven by post-dispatch state & events: dims newly spent lamps or crisply relights
 * refunded policy lamps when POLICY_REFUNDED triggers (+1 返还 / REFUND +1).
 * Restrained brass/archival styling, zero glassmorphism, honors reduced motion.
 */
export const QuotaLampOverlay: React.FC<QuotaLampOverlayProps> = ({
  event,
  lang,
  reducedMotion = false,
}) => {
  const [visibleNonce, setVisibleNonce] = useState<number>(0);
  const [relightLit, setRelightLit] = useState<boolean>(false);

  useEffect(() => {
    if (!event || event.nonce <= 0) {
      setVisibleNonce(0);
      setRelightLit(false);
      return;
    }
    setVisibleNonce(event.nonce);
    const hasRefund = (event.refundCount ?? 0) > 0;
    let relightTimer: number | null = null;
    if (hasRefund) {
      if (reducedMotion) {
        setRelightLit(true);
      } else {
        setRelightLit(false);
        relightTimer = window.setTimeout(() => {
          setRelightLit(true);
        }, 190);
      }
    } else {
      setRelightLit(false);
    }

    const timer = window.setTimeout(() => {
      setVisibleNonce((curr) => (curr === event.nonce ? 0 : curr));
    }, 1180);
    return () => {
      if (relightTimer !== null) window.clearTimeout(relightTimer);
      window.clearTimeout(timer);
    };
  }, [event, reducedMotion]);

  if (!event || visibleNonce !== event.nonce) return null;

  const isEn = lang === 'en';
  const totalLeft = event.minionPlaysLeft + event.policyPlaysLeft;
  const refundCount = event.refundCount ?? 0;
  const isRefunded = refundCount > 0;
  const refundedSet = new Set(event.refundedIndices ?? []);

  const lamps: Array<{
    idx: number;
    label: string;
    isLit: boolean;
    justExtinguished: boolean;
    justRefunded: boolean;
    kind: 'unit' | 'policy';
  }> = [
    {
      idx: 0,
      label: isEn ? 'UNIT' : '机构',
      isLit: event.minionPlaysLeft > 0,
      justExtinguished: !refundedSet.has(0) && event.extinguishedIndex === 0,
      justRefunded: refundedSet.has(0),
      kind: 'unit',
    },
    {
      idx: 1,
      label: isEn ? 'POL 1' : '政策 1',
      isLit: event.policyPlaysLeft >= 1,
      justExtinguished: !refundedSet.has(1) && event.extinguishedIndex === 1,
      justRefunded: refundedSet.has(1),
      kind: 'policy',
    },
    {
      idx: 2,
      label: isEn ? 'POL 2' : '政策 2',
      isLit: event.policyPlaysLeft >= 2,
      justExtinguished: !refundedSet.has(2) && event.extinguishedIndex === 2,
      justRefunded: refundedSet.has(2),
      kind: 'policy',
    },
    {
      idx: 3,
      label: isEn ? 'POL 3' : '政策 3',
      isLit: event.policyPlaysLeft >= 3,
      justExtinguished: !refundedSet.has(3) && event.extinguishedIndex === 3,
      justRefunded: refundedSet.has(3),
      kind: 'policy',
    },
  ];

  return (
    <div
      key={event.nonce}
      className="pointer-events-none fixed bottom-[15%] right-5 z-30 select-none"
      data-testid="quota-lamp-overlay"
      data-remaining-quota={totalLeft}
      data-refund-count={refundCount}
    >
      <div
        className={`animate-lamp-overlay rounded bg-[#0F1C1E] border-2 px-4 py-3 shadow-[0_24px_60px_rgba(0,0,0,0.88)] flex flex-col items-center gap-2 min-w-[240px] ${
          isRefunded ? 'border-[#C9A45C]' : 'border-[#9A7D52]'
        }`}
      >
        {/* Top Enacted / Refunded Card Caption */}
        {isRefunded ? (
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <span className="font-times text-xs tracking-[0.2em] uppercase text-[#DEC082] font-bold">
              {isEn ? `ACTION REFUNDED · ${event.cardTitle}` : `行动返还 · ${event.cardTitle}`}
            </span>
            <span
              data-testid="quota-lamp-refund-badge"
              className="px-1.5 py-0.5 rounded-sm bg-[#2B2111] border border-[#D4AF6A] font-songti text-[11px] font-bold tracking-[0.06em] text-[#F5DD9E] whitespace-nowrap"
            >
              {isEn ? `REFUND +${refundCount}` : `+${refundCount} 返还`}
            </span>
          </div>
        ) : (
          <div className="font-times text-xs tracking-[0.22em] uppercase text-[#B09468] font-bold">
            {isEn ? `ACTION USED · ${event.cardTitle}` : `已消耗行动 · ${event.cardTitle}`}
          </div>
        )}

        {/* 4 Sculpted Brass Oil/Filament Lamps */}
        <div className="flex items-center gap-3 pt-1">
          {lamps.map((lamp) => (
            <div key={lamp.idx} className="flex flex-col items-center gap-1.5 relative">
              {/* Rising Ash Smoke Wisp on Newly Extinguished Lamp */}
              {lamp.justExtinguished && (
                <span
                  className="animate-lamp-smoke pointer-events-none absolute -top-4 w-5 h-5 rounded-full bg-[#B8B0A4]/45 blur-[2px]"
                  aria-hidden="true"
                />
              )}

              {/* Crisp Brass +1 Tag on Relit Refunded Lamp */}
              {lamp.justRefunded && (
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute -top-4 px-1 rounded-sm bg-[#2A2112] border border-[#D4AF6A] font-num text-[10px] font-bold leading-tight text-[#F5DC9C] transition-all duration-300 ease-out motion-reduce:transition-none ${
                    relightLit || reducedMotion ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1'
                  }`}
                >
                  +1
                </span>
              )}

              {/* Sculpted Brass Lamp Housing */}
              <div
                className={`w-9 h-9 rounded-full border-2 flex items-center justify-center transition-all duration-300 ease-out motion-reduce:transition-none ${
                  lamp.justRefunded
                    ? relightLit || reducedMotion
                      ? 'border-[#E5C274] bg-[#2C2212] shadow-[0_0_12px_rgba(222,185,120,0.42)]'
                      : 'border-[#8C6D3F] bg-[#181510]'
                    : lamp.justExtinguished
                      ? 'border-[#B83226] bg-[#1D1210]'
                      : lamp.isLit
                        ? 'border-[#B89862] bg-[#241C12]'
                        : 'border-[#2E3440] bg-[#121419]'
                }`}
              >
                <span
                  data-testid={`quota-lamp-${lamp.idx}`}
                  data-state={
                    lamp.justRefunded
                      ? 'refunded'
                      : lamp.justExtinguished
                        ? 'extinguishing'
                        : lamp.isLit
                          ? 'lit'
                          : 'spent'
                  }
                  className={`w-5 h-5 rounded-full block transition-all duration-300 ease-out motion-reduce:transition-none ${
                    lamp.justRefunded
                      ? relightLit || reducedMotion
                        ? 'bg-[#EBC878] scale-110 shadow-[0_0_14px_rgba(235,200,120,0.68)]'
                        : 'bg-[#5E4A2C] scale-90 opacity-65'
                      : lamp.justExtinguished
                        ? 'animate-lamp-extinguish'
                        : lamp.isLit
                          ? lamp.kind === 'unit'
                            ? 'bg-[#90b6cb]'
                            : 'bg-[#deb978]'
                          : 'bg-[#1D2129] opacity-40'
                  }`}
                />
              </div>

              <span
                className={`font-songti text-xs font-bold ${
                  lamp.justRefunded
                    ? 'text-[#F2D593]'
                    : lamp.justExtinguished
                      ? 'text-[#E06A60]'
                      : lamp.isLit
                        ? 'text-[#E8E0D0]'
                        : 'text-[#666D7A]'
                }`}
              >
                {lamp.label}
              </span>
            </div>
          ))}
        </div>

        {/* Crisp Remaining Turn Quota Readout */}
        <div className="pt-2 border-t border-[#2A303B] w-full text-center">
          <div className="font-songti font-bold text-sm sm:text-base text-[#F2ECE0]">
            {isEn
              ? `Actions left: Unit ${event.minionPlaysLeft}/1 · Policy ${event.policyPlaysLeft}/3`
              : `剩余行动：机构 ${event.minionPlaysLeft}/1 · 政策 ${event.policyPlaysLeft}/3`}
          </div>
        </div>
      </div>
    </div>
  );
};
