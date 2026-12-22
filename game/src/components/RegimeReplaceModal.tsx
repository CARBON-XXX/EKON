import React, { useEffect, useRef, useState } from 'react';
import { Scale, X, AlertCircle, Shield } from 'lucide-react';
import type { CardDef, LanguageMode, MinionInstance, OngoingInstance } from '../engine/types';

export interface RegimeReplaceModalProps {
  open: boolean;
  incomingCard: CardDef | null;
  existingRegimes: OngoingInstance[];
  /** Unified 5-slot player board institutions eligible for replacement alongside regimes */
  existingMinions?: MinionInstance[];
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
 * V4 Unified 5-Slot Persistent Board Replacement Modal (Institutions + Regimes/Projects):
 * - Features crisp <=360ms Shred / Dust Delete animation (.animate-shred-out) on the replaced slot card.
 * - Zero glassmorphism; dignified archival headings.
 */
export const RegimeReplaceModal: React.FC<RegimeReplaceModalProps> = ({
  open,
  incomingCard,
  existingRegimes,
  existingMinions = [],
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

  const unifiedEntries = [
    ...existingRegimes.map((reg) => ({
      kind: 'regime' as const,
      instanceId: reg.instanceId,
      cardId: reg.cardId,
      name: reg.name,
      slotIndex: reg.slotIndex,
      projectProgress: reg.projectProgress,
      projectTarget: reg.projectTarget,
      projectCompleted: reg.projectCompleted,
    })),
    ...existingMinions.map((m) => ({
      kind: 'minion' as const,
      instanceId: m.instanceId,
      cardId: m.cardId,
      name: m.name,
      slotIndex: m.slotIndex,
      hp: m.hp,
      guardStat: m.guardStat,
    })),
  ].sort((a, b) => a.slotIndex - b.slotIndex);

  const hasMinions = existingMinions.length > 0;
  const slotTotal = Math.max(5, unifiedEntries.length);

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
                  ? `Board Slots Full (${unifiedEntries.length}/${slotTotal}): Select Card to Replace`
                  : `常驻槽位已满（${unifiedEntries.length}/${slotTotal}）：选择要替换的机构或体制`}
              </h3>
              <p className="text-sm text-[#4A4136] font-songti mt-0.5">
                {isEn
                  ? `Deploying "${incomingCard.name.en}" requires vacating one persistent board slot.`
                  : `部署「${incomingCard.name.zh}」前，须先移除一项当前场上的常驻机构或体制。`}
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

        <div className="space-y-2.5 max-h-[56vh] overflow-y-auto archival-scroll pr-1">
          {unifiedEntries.map((entry) => {
            const isShredding = shreddingId === entry.instanceId;
            return (
              <button
                key={entry.instanceId}
                type="button"
                disabled={Boolean(shreddingId)}
                data-testid={`regime-repeal-${entry.cardId}`}
                data-shredding={isShredding ? 'true' : 'false'}
                onClick={() => handleRepealClick(entry.instanceId)}
                className={`relative w-full text-left p-3.5 rounded border border-[#8C7552]/65 bg-[#F8F3E8] hover:bg-[#EFE4CC] hover:border-[#8E1B16] transition flex items-center justify-between gap-3 cursor-pointer overflow-hidden ${
                  isShredding ? 'animate-shred-out border-[#8E1B16] bg-[#F2DFDC]' : ''
                }`}
              >
                <div className="min-w-0">
                  <div className="font-songti font-bold text-lg text-[#1A1612] flex flex-wrap items-center gap-2">
                    <span>{isEn ? entry.name.en : entry.name.zh}</span>
                    {entry.kind === 'minion' ? (
                      <span className="px-1.5 py-0.5 rounded-sm bg-[#163147] text-[#F5EFE2] font-num text-xs inline-flex items-center gap-1">
                        <Shield className="w-3 h-3 text-[#9CC6E6]" />
                        <span>
                          {isEn ? 'UNIT' : '机构'} · HP {entry.hp}
                          {entry.guardStat ? ` (${entry.guardStat})` : ''}
                        </span>
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded-sm bg-[#2D241B] text-[#EEDFC2] font-songti text-xs">
                        {typeof entry.projectTarget === 'number' && entry.projectTarget > 0
                          ? entry.projectCompleted
                            ? isEn
                              ? 'COMPLETED'
                              : '已完成'
                            : isEn
                              ? `STEP ${entry.projectProgress ?? 0}/${entry.projectTarget}`
                              : `进度 ${entry.projectProgress ?? 0}/${entry.projectTarget}`
                          : isEn
                            ? 'REGIME'
                            : '体制'}
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-times font-bold text-[#665947] mt-0.5">
                    {isEn ? `Slot #${entry.slotIndex + 1}` : `常驻槽位 #${entry.slotIndex + 1}`}
                  </div>
                </div>
                <span className="px-3.5 py-1.5 rounded bg-[#8E1B16] text-[#F7F2E7] text-sm font-songti font-bold shrink-0">
                  {isShredding
                    ? isEn
                      ? 'REPLACING...'
                      : '替换中...'
                    : isEn
                      ? 'REPLACE'
                      : '替换'}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-5 flex items-center justify-between gap-3 text-sm text-[#4A4136] font-songti">
          <span className="flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 text-[#8C7552] shrink-0" />
            {hasMinions
              ? isEn
                ? 'Replacing a slot card immediately removes its ongoing shield, turn-end effect, project progress, or card locks.'
                : '替换该常驻牌将立即移除其护盾、回合末效果、完成进度或附带的出牌限制。'
              : isEn
                ? 'Replacing an active regime immediately removes its ongoing turn-end effects and any card locks it enforces.'
                : '替换当前体制将立即解除其回合末持续效果及附带的出牌限制。'}
          </span>
          <button
            type="button"
            onClick={onCancel}
            disabled={Boolean(shreddingId)}
            className="px-4 py-1.5 rounded border border-[#544A3E]/60 hover:bg-[#1A1612]/10 disabled:opacity-45 font-bold cursor-pointer shrink-0"
          >
            {isEn ? 'Cancel' : '取消'}
          </button>
        </div>
      </div>
    </div>
  );
};
