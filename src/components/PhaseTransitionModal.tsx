import React, { useState, useEffect } from 'react';
import { History, GitBranch, ShieldAlert, ArrowRight, CheckCircle2 } from 'lucide-react';
import type { CarryOverPreview, LanguageMode, TransitionChoice } from '../engine/types';

export interface PhaseTransitionModalProps {
  open: boolean;
  preview: CarryOverPreview | null;
  lang: LanguageMode;
  onConfirm: (choice: TransitionChoice) => void;
}

export const PhaseTransitionModal: React.FC<PhaseTransitionModalProps> = ({
  open,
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
      <div className="w-full max-w-4xl parchment-panel rounded-lg border-2 border-[#9A7D52] p-6 text-[#1A1612] shadow-[0_24px_64px_rgba(0,0,0,0.92)]">
        <div className="border-b border-[#8C7552]/45 pb-3.5 mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-times font-bold uppercase tracking-[0.2em] text-[#8E1B16]">
              {isEn ? 'EKON · STAGE TRANSITION · 1991' : 'EKON · 跨阶段历史衔接 · 1991'}
            </div>
            <h2 className="font-songti font-bold text-2xl sm:text-3xl text-[#1A1612] mt-0.5">
              {isEn
                ? 'Stage 2 Transition: Convertibility & 2001 Bank Run'
                : '第二阶段衔接：货币局与 2001 银行挤兑'}
            </h2>
          </div>
          <span className="ink-stamp px-3 py-1 text-sm rounded-sm">1991</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded border border-[#8C7552]/65 bg-[#F8F3E8] p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-[#1D3557] font-songti font-bold text-lg">
                <History className="w-5 h-5" />
                <span>
                  {isEn ? 'Option 1: 1991 Historical Baseline' : '选项一：1991 史实基准开局'}
                </span>
              </div>
              <p className="text-sm text-[#4A4136] font-songti mt-2 leading-relaxed">
                {isEn
                  ? 'Begin Stage 2 cleanly from Argentina’s 1991 historical starting conditions with zero carried curses.'
                  : '按 1991 年《可兑换法》前夜的真实历史基准干净开局，清空旧诅咒与制度残留。'}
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
              <span>{isEn ? 'Start 1991 Baseline' : '以 1991 史实基准开局'}</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>

          <div className="rounded border border-[#8E1B16]/70 bg-[#F8F3E8] p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-[#8E1B16] font-songti font-bold text-lg">
                <GitBranch className="w-5 h-5" />
                <span>
                  {isEn ? 'Option 2: Carry Over Legacy' : '选项二：继承第一阶段遗产'}
                </span>
              </div>
              <p className="text-sm text-[#4A4136] font-songti mt-2 leading-relaxed">
                {isEn
                  ? 'Carry forward your Stage 1 pillars (+5 per surviving unit), active regimes, and any unpurged curses.'
                  : '继承期末国力三围（存活机构各 +5）、未废除长期制度与全部未清除诅咒，延续真实路径依赖。'}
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
                  <span>{isEn ? 'Retained Regimes:' : '继承长期制度：'}</span>
                  <span className="font-num">{opt2.retainedRegimes.length}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>{isEn ? 'Carried Curses:' : '带入诅咒牌：'}</span>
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
                        : '请选择保留其中 2 项长期制度：'}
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
              <span>{isEn ? 'Carry Over & Reshuffle' : '继承成果并进入阶段二'}</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
