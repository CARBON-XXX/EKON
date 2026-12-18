import React, { useEffect, useRef, useState } from 'react';
import { Scale, X, AlertCircle } from 'lucide-react';
import type { CardDef, LanguageMode, OngoingInstance } from '../engine/types';

export interface RegimeReplaceModalProps {
  open: boolean;
  incomingCard: CardDef | null;
  existingRegimes: OngoingInstance[];
  lang: LanguageMode;
  onSelectReplace: (instanceId: string) => void;
  onCancel: () => void;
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

/**
 * V3.4 Regime Repeal & Replacement Modal:
 * - Features crisp <=380ms Shred / Dust Delete animation (.animate-shred-out) on the repealed regime card.
 * - Zero glassmorphism; adjective-free archival headings.
 */
export const RegimeReplaceModal: React.FC<RegimeReplaceModalProps> = ({
  open,
  incomingCard,
  existingRegimes,
  lang,
  onSelectReplace,
  onCancel,
}) => {
  const [shreddingId, setShreddingId] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) {
      setShreddingId(null);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    }
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [open]);

  if (!open || !incomingCard) return null;
  const isEn = lang === 'en';

  const handleRepealClick = (instanceId: string) => {
    if (shreddingId) return;
    if (prefersReducedMotion()) {
      onSelectReplace(instanceId);
      return;
    }
    setShreddingId(instanceId);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setShreddingId(null);
      onSelectReplace(instanceId);
    }, 360);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#081012]/90 p-4"
      data-testid="regime-replace-modal"
    >
      <div className="w-full max-w-xl parchment-panel rounded-lg border-2 border-[#9A7D52] p-6 text-[#1A1612]">
        <div className="flex items-start justify-between gap-3 border-b border-[#8C7552]/40 pb-3 mb-4">
          <div className="flex items-center gap-2.5">
            <Scale className="w-6 h-6 text-[#8E1B16] shrink-0" />
            <div>
              <h3 className="font-songti font-bold text-xl">
                {isEn
                  ? 'Regime Slots Full (3/3): Select Repeal Target'
                  : '制度槽位已满（3/3）：选择废除体制'}
              </h3>
              <p className="text-sm text-[#4A4136] font-songti mt-0.5">
                {isEn
                  ? `Enacting "${incomingCard.name.en}" requires repealing one active regime.`
                  : `颁布「${incomingCard.name.zh}」前，须先废除一项生效体制。`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={Boolean(shreddingId)}
            className="p-1.5 rounded hover:bg-[#1A1612]/10 disabled:opacity-45 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3">
          {existingRegimes.map((reg) => {
            const isShredding = shreddingId === reg.instanceId;
            return (
              <button
                key={reg.instanceId}
                type="button"
                disabled={Boolean(shreddingId)}
                data-testid={`regime-repeal-${reg.cardId}`}
                data-shredding={isShredding ? 'true' : 'false'}
                onClick={() => handleRepealClick(reg.instanceId)}
                className={`relative w-full text-left p-3.5 rounded border border-[#8C7552]/65 bg-[#F8F3E8] hover:bg-[#EFE4CC] hover:border-[#8E1B16] transition flex items-center justify-between gap-3 cursor-pointer overflow-hidden ${
                  isShredding ? 'animate-shred-out border-[#8E1B16] bg-[#F2DFDC]' : ''
                }`}
              >
                <div>
                  <div className="font-songti font-bold text-lg text-[#1A1612]">
                    {isEn ? reg.name.en : reg.name.zh}
                  </div>
                  <div className="text-xs font-times font-bold text-[#665947] mt-0.5">
                    {isEn ? `Slot #${reg.slotIndex + 1}` : `槽位 #${reg.slotIndex + 1}`}
                  </div>
                </div>
                <span className="px-3.5 py-1.5 rounded bg-[#8E1B16] text-[#F7F2E7] text-sm font-songti font-bold shrink-0">
                  {isShredding
                    ? isEn
                      ? 'REPEALING...'
                      : '废除中...'
                    : isEn
                      ? 'REPEAL'
                      : '废除替换'}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-5 flex items-center justify-between text-sm text-[#4A4136] font-songti">
          <span className="flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 text-[#8C7552]" />
            {isEn
              ? 'Repealing a fixed-peg regime clears its Impossible Trinity flag.'
              : '废除固定汇率制度将同步解除其不可能三角标志。'}
          </span>
          <button
            type="button"
            onClick={onCancel}
            disabled={Boolean(shreddingId)}
            className="px-4 py-1.5 rounded border border-[#544A3E]/60 hover:bg-[#1A1612]/10 disabled:opacity-45 font-bold cursor-pointer"
          >
            {isEn ? 'Cancel' : '取消'}
          </button>
        </div>
      </div>
    </div>
  );
};
