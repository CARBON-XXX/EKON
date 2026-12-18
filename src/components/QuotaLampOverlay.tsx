import React, { useEffect, useState } from 'react';
import type { LanguageMode } from '../engine/types';

export interface QuotaLampExtinguishEvent {
  nonce: number;
  /** Index 0 = institution lamp; indices 1..3 = policy lamps */
  extinguishedIndex: number;
  minionPlaysLeft: number;
  policyPlaysLeft: number;
  cardTitle: string;
}

export interface QuotaLampOverlayProps {
  event: QuotaLampExtinguishEvent | null;
  lang: LanguageMode;
}

/**
 * V3.3 Prominent Center-Screen Ceremonial Quota Lamp-Extinguish Overlay:
 * Whenever the player plays a card (consuming 1 turn quota), presents all 4 dignified brass
 * filament lamps at screen center with the newly consumed lamp visibly dimming & extinguishing
 * before smoothly clearing (~1.35s, pointer-events-none, zero glassmorphism).
 */
export const QuotaLampOverlay: React.FC<QuotaLampOverlayProps> = ({ event, lang }) => {
  const [visibleNonce, setVisibleNonce] = useState<number>(0);

  useEffect(() => {
    if (!event || event.nonce <= 0) return;
    setVisibleNonce(event.nonce);
    const timer = window.setTimeout(() => {
      setVisibleNonce((curr) => (curr === event.nonce ? 0 : curr));
    }, 1880);
    return () => window.clearTimeout(timer);
  }, [event]);

  if (!event || visibleNonce !== event.nonce) return null;

  const isEn = lang === 'en';
  const totalLeft = event.minionPlaysLeft + event.policyPlaysLeft;

  const lamps: Array<{
    idx: number;
    label: string;
    isLit: boolean;
    justExtinguished: boolean;
    kind: 'unit' | 'policy';
  }> = [
    {
      idx: 0,
      label: isEn ? 'UNIT' : '机构',
      isLit: event.minionPlaysLeft > 0,
      justExtinguished: event.extinguishedIndex === 0,
      kind: 'unit',
    },
    {
      idx: 1,
      label: isEn ? 'POL 1' : '政策一',
      isLit: event.policyPlaysLeft >= 1,
      justExtinguished: event.extinguishedIndex === 1,
      kind: 'policy',
    },
    {
      idx: 2,
      label: isEn ? 'POL 2' : '政策二',
      isLit: event.policyPlaysLeft >= 2,
      justExtinguished: event.extinguishedIndex === 2,
      kind: 'policy',
    },
    {
      idx: 3,
      label: isEn ? 'POL 3' : '政策三',
      isLit: event.policyPlaysLeft >= 3,
      justExtinguished: event.extinguishedIndex === 3,
      kind: 'policy',
    },
  ];

  return (
    <div
      key={event.nonce}
      className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center select-none"
      data-testid="quota-lamp-overlay"
      data-remaining-quota={totalLeft}
    >
      <div className="animate-lamp-overlay rounded bg-[#0F1C1E] border-2 border-[#9A7D52] px-8 py-5 shadow-[0_24px_60px_rgba(0,0,0,0.88)] flex flex-col items-center gap-3.5 min-w-[340px]">
        {/* Top Enacted Card Caption */}
        <div className="font-times text-xs tracking-[0.22em] uppercase text-[#B09468] font-bold">
          {isEn ? `QUOTA CONSUMED · ${event.cardTitle}` : `配额消耗 · ${event.cardTitle}`}
        </div>

        {/* 4 Sculpted Brass Oil/Filament Lamps */}
        <div className="flex items-center gap-5">
          {lamps.map((lamp) => (
            <div key={lamp.idx} className="flex flex-col items-center gap-1.5 relative">
              {/* Rising Ash Smoke Wisp on Newly Extinguished Lamp */}
              {lamp.justExtinguished && (
                <span
                  className="animate-lamp-smoke pointer-events-none absolute -top-4 w-5 h-5 rounded-full bg-[#B8B0A4]/45 blur-[2px]"
                  aria-hidden="true"
                />
              )}

              {/* Sculpted Brass Lamp Housing */}
              <div
                className={`w-12 h-12 rounded-full border-2 flex items-center justify-center transition-all ${
                  lamp.justExtinguished
                    ? 'border-[#B83226] bg-[#1D1210]'
                    : lamp.isLit
                      ? 'border-[#B89862] bg-[#241C12]'
                      : 'border-[#2E3440] bg-[#121419]'
                }`}
              >
                <span
                  data-testid={`quota-lamp-${lamp.idx}`}
                  data-state={
                    lamp.justExtinguished ? 'extinguishing' : lamp.isLit ? 'lit' : 'spent'
                  }
                  className={`w-7 h-7 rounded-full block ${
                    lamp.justExtinguished
                      ? 'animate-lamp-extinguish'
                      : lamp.isLit
                        ? lamp.kind === 'unit'
                          ? 'bg-[#6FA8DC] shadow-[0_0_16px_4px_rgba(111,168,220,0.68)]'
                          : 'bg-[#DFAF5C] shadow-[0_0_16px_4px_rgba(223,175,92,0.72)]'
                        : 'bg-[#1D2129] opacity-40'
                  }`}
                />
              </div>

              <span
                className={`font-songti text-xs font-bold ${
                  lamp.justExtinguished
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
          <div className="font-songti font-bold text-base sm:text-lg text-[#F2ECE0]">
            {isEn
              ? `Remaining Turn Quota: ${totalLeft} / 4`
              : `本回合剩余行动配额：${totalLeft} / 4`}
          </div>
          <div className="font-times text-xs text-[#9E9689] mt-0.5">
            {isEn
              ? `Institution ${event.minionPlaysLeft}/1 · Policy ${event.policyPlaysLeft}/3`
              : `机构配额 ${event.minionPlaysLeft}/1 · 政策配额 ${event.policyPlaysLeft}/3`}
          </div>
        </div>
      </div>
    </div>
  );
};
