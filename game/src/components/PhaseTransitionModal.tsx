import { getStageConfig } from '../engine/argentinaCampaign';
import React, { useState, useEffect } from 'react';
import { History, GitBranch, ShieldAlert, ArrowRight, CheckCircle2 } from 'lucide-react';
import type { CountryId, CarryOverPreview, LanguageMode, TransitionChoice } from '../engine/types';

export interface PhaseTransitionModalProps {
  open: boolean;
  country: CountryId;
  preview: CarryOverPreview | null;
  lang: LanguageMode;
  onConfirm: (choice: TransitionChoice) => void;
}

export const PhaseTransitionModal: React.FC<PhaseTransitionModalProps> = ({
  open,
  country,
  preview,
  lang,
  onConfirm,
}) => {
  const [selectedRegimeIds, setSelectedRegimeIds] = useState<string[]>([]);

  useEffect(() => {
    if (preview) {
      setSelectedRegimeIds(
        preview.option2CarryOver.retainedRegimes.slice(0, 2).map((r) => r.instanceId),
      );
    }
  }, [preview]);

  if (!open || !preview) return null;

  const next = getStageConfig(2, country);
  const isEn = lang === 'en';
  const { option1HistoricalReset: opt1, option2CarryOver: opt2 } = preview;

  const toggleKeepRegime = (id: string) => {
    setSelectedRegimeIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#081012]/90 p-4 overflow-y-auto"
      data-testid="phase-transition-modal"
    >
      <div className="w-full max-w-4xl max-h-[94vh] overflow-y-auto parchment-panel rounded-lg border-2 border-[#9A7D52] p-6 text-[#1A1612] shadow-[0_24px_64px_rgba(0,0,0,0.92)]">
        <div className="border-b border-[#8C7552]/45 pb-3.5 mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-times font-bold uppercase tracking-[0.2em] text-[#8E1B16]">
              {isEn ? 'EKON · Stage 2' : 'EKON · 进入第二阶段'}
            </div>
            <h2 className="font-songti font-bold text-2xl sm:text-3xl text-[#1A1612] mt-0.5">
              {isEn ? next.title.en : next.title.zh}
            </h2>
          </div>
          <span className="ink-stamp px-3 py-1 text-sm rounded-sm">{next.period}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded border border-[#8C7552]/65 bg-[#F8F3E8] p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-[#1D3557] font-songti font-bold text-lg">
                <History className="w-5 h-5" />
                <span>
                  {isEn ? 'Option 1: Stage 2 Baseline' : '方案一：按第二阶段初始状态开局'}
                </span>
              </div>
              <p className="text-sm text-[#4A4136] font-songti mt-2 leading-relaxed">
                {isEn
                  ? 'Start with Stage 2 default indicators and Crisis Pressure. Previous regimes and hold-penalty cards are cleared.'
                  : '使用第二阶段的默认指标与危机压力，清空上一阶段的体制牌与滞留负面牌。'}
              </p>

              <div className="mt-4 grid grid-cols-4 gap-2 font-num text-center">
                <div className="bg-[#ECE3D1] rounded p-2 border border-[#C7BBA4]">
                  <div className="text-xs text-[#544A3E]">CT</div>
                  <div className="text-lg font-bold text-[#1A1612]">{opt1.stats.CT}</div>
                </div>
                <div className="bg-[#ECE3D1] rounded p-2 border border-[#C7BBA4]">
                  <div className="text-xs text-[#544A3E]">FS</div>
                  <div className="text-lg font-bold text-[#1A1612]">{opt1.stats.FS}</div>
                </div>
                <div className="bg-[#ECE3D1] rounded p-2 border border-[#C7BBA4]">
                  <div className="text-xs text-[#544A3E]">RO</div>
                  <div className="text-lg font-bold text-[#1A1612]">{opt1.stats.RO}</div>
                </div>
                <div className="bg-[#8E1B16]/12 rounded p-2 border border-[#8E1B16]/40">
                  <div className="text-xs text-[#8E1B16]">{isEn ? 'Pres.' : '压力'}</div>
                  <div className="text-lg font-bold text-[#8E1B16]">{opt1.bossPower}</div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onConfirm({ type: 'historical_reset' })}
              data-testid="transition-opt-reset"
              className="mt-5 w-full py-3 px-4 rounded bg-[#16304A] hover:bg-[#1E4164] text-[#F5EFE2] font-songti font-bold text-base flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <span>{isEn ? 'Use Baseline' : '按默认开局'}</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>

          <div className="rounded border border-[#8E1B16]/70 bg-[#F8F3E8] p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-[#8E1B16] font-songti font-bold text-lg">
                <GitBranch className="w-5 h-5" />
                <span>
                  {isEn ? 'Option 2: Carry Over Stage 1' : '方案二：继承第一阶段状态'}
                </span>
              </div>
              <p className="text-sm text-[#4A4136] font-songti mt-2 leading-relaxed">
                {isEn
                  ? 'Keep your Stage 1 indicators (+5 per surviving unit), active regimes, and any remaining hold-penalty cards.'
                  : '保留第一阶段末三项指标（每张存活机构牌额外 +5）、当前生效的体制牌及未清除的滞留负面牌。'}
              </p>

              <div className="mt-4 grid grid-cols-4 gap-2 font-num text-center">
                <div className="bg-[#ECE3D1] rounded p-2 border border-[#C7BBA4]">
                  <div className="text-xs text-[#544A3E]">CT</div>
                  <div className="text-lg font-bold text-[#1A1612]">{opt2.stats.CT}</div>
                </div>
                <div className="bg-[#ECE3D1] rounded p-2 border border-[#C7BBA4]">
                  <div className="text-xs text-[#544A3E]">FS</div>
                  <div className="text-lg font-bold text-[#1A1612]">{opt2.stats.FS}</div>
                </div>
                <div className="bg-[#ECE3D1] rounded p-2 border border-[#C7BBA4]">
                  <div className="text-xs text-[#544A3E]">RO</div>
                  <div className="text-lg font-bold text-[#1A1612]">{opt2.stats.RO}</div>
                </div>
                <div className="bg-[#8E1B16]/12 rounded p-2 border border-[#8E1B16]/40">
                  <div className="text-xs text-[#8E1B16]">{isEn ? 'Pres.' : '压力'}</div>
                  <div className="text-lg font-bold text-[#8E1B16]">{opt2.bossPower}</div>
                </div>
              </div>

              <div className="mt-3 space-y-1.5 text-sm font-songti font-bold text-[#3A3229]">
                <div className="flex items-center justify-between">
                  <span>{isEn ? 'Retained Regimes:' : '继承体制牌：'}</span>
                  <span className="font-num">{opt2.retainedRegimes.length}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>{isEn ? 'Carried Penalty Cards:' : '带入滞留负面牌：'}</span>
                  <span
                    className={`font-num flex items-center gap-1 ${
                      opt2.carriedCurses.length > 0 ? 'text-[#8E1B16]' : 'text-[#1E5C3A]'
                    }`}
                  >
                    {opt2.carriedCurses.length > 0 && <ShieldAlert className="w-4 h-4" />}
                    {opt2.carriedCurses.length}
                  </span>
                </div>

                {opt2.needsRegimeSelection && (
                  <div className="mt-2 p-2.5 rounded bg-[#ECE3D1] border border-[#9A7D52]">
                    <div className="text-xs font-bold text-[#8E1B16] mb-1.5">
                      {isEn
                        ? 'Select 2 of 3 Regimes to Retain:'
                        : '请选择保留其中 2 项体制牌：'}
                    </div>
                    <div className="space-y-1.5">
                      {opt2.retainedRegimes.map((reg) => {
                        const checked = selectedRegimeIds.includes(reg.instanceId);
                        return (
                          <button
                            key={reg.instanceId}
                            type="button"
                            onClick={() => toggleKeepRegime(reg.instanceId)}
                            className={`w-full text-left px-2.5 py-1.5 rounded text-sm flex items-center justify-between cursor-pointer ${
                              checked
                                ? 'bg-[#9A7D52]/35 font-bold text-[#1A1612]'
                                : 'bg-white/65 text-[#544A3E]'
                            }`}
                          >
                            <span>{isEn ? reg.name.en : reg.name.zh}</span>
                            {checked && <CheckCircle2 className="w-4 h-4 text-[#1E5C3A]" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={opt2.needsRegimeSelection && selectedRegimeIds.length !== 2}
              onClick={() =>
                onConfirm({
                  type: 'carry_over',
                  keepOngoingInstanceIds: opt2.needsRegimeSelection ? selectedRegimeIds : undefined,
                })
              }
              data-testid="transition-opt-carryover"
              className="mt-5 w-full py-3 px-4 rounded bg-[#8E1B16] hover:bg-[#A8201A] disabled:opacity-45 text-[#F7F2E7] font-songti font-bold text-base flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <span>{isEn ? 'Carry Over & Continue' : '继承状态并继续'}</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
