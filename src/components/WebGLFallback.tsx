import React from 'react';
import { Flame, Landmark, Factory, Shield, Skull, AlertTriangle } from 'lucide-react';
import type { GameState, LanguageMode, PlayValidation } from '../engine/types';
import { CARD_CATALOG } from '../engine/cards';

interface WebGLFallbackProps {
  state: GameState;
  lang: LanguageMode;
  reason?: string;
  hoveredCardUid: string | null;
  selectedCardUid: string | null;
  validations: Record<string, PlayValidation>;
  onHoverCard: (uid: string | null) => void;
  onClickCard: (uid: string) => void;
  onTargetEnemy: (instanceId: string) => void;
  onTargetBoss: () => void;
  onTargetShield: (instanceId: string) => void;
}

export const WebGLFallback: React.FC<WebGLFallbackProps> = ({
  state,
  lang,
  reason,
  selectedCardUid,
  validations,
  onHoverCard,
  onClickCard,
  onTargetEnemy,
  onTargetBoss,
  onTargetShield,
}) => {
  const isEn = lang === 'en';
  const activeValidation = selectedCardUid ? validations[selectedCardUid] : null;

  return (
    <div className="relative w-full h-full walnut-surface flex flex-col justify-between p-4 pt-20 pb-16 overflow-hidden select-none">
      {reason && (
        <div className="absolute bottom-14 right-14 z-20 px-3 py-1.5 rounded bg-[#0F1B1D] border border-[#9A7D52]/65 text-xs font-times font-bold text-[#CBB286] flex items-center gap-1.5">
          <AlertTriangle className="w-4 h-4" />
          <span>2.5D Tabletop Mode ({reason})</span>
        </div>
      )}

      <div className="flex justify-center">
        <button
          type="button"
          onClick={onTargetBoss}
          className={`px-6 py-3 rounded bg-[#122024] border-2 transition cursor-pointer flex items-center gap-4 ${
            activeValidation?.canTargetBoss
              ? 'border-[#9A7D52] shadow-[0_0_24px_rgba(154,125,82,0.5)] scale-105'
              : 'border-[#5A1A1E]'
          }`}
        >
          <Skull className="w-8 h-8 text-[#EFE9DC]" />
          <div className="text-left">
            <div className="font-songti font-bold text-lg text-[#EFE9DC]">
              {isEn ? state.boss.name.en : state.boss.name.zh}
            </div>
            <div className="text-xs font-songti text-[#B8C4C2]">
              {isEn
                ? `Safe ≤${state.boss.targetP} · Collapse >${state.boss.maxControlP}`
                : `安全化解 ≤${state.boss.targetP} · 失控崩溃 >${state.boss.maxControlP}`}
            </div>
          </div>
          <div className="px-3.5 py-1.5 rounded bg-[#8E1B16] text-white font-num font-bold text-xl">
            {isEn ? 'Pressure' : '压力'} {state.boss.power}
          </div>
        </button>
      </div>

      <div className="mx-auto w-full max-w-3xl rounded parchment-panel border border-[#9A7D52] p-4 text-[#1A1612]">
        <div className="text-xs font-songti font-bold uppercase tracking-wider text-[#5C4E3C] mb-2">
          {isEn ? 'Enemy Frontline (5 Slots)' : '敌方危机前线（5 槽位）'}
        </div>
        <div className="grid grid-cols-5 gap-2.5 mb-4">
          {[0, 1, 2, 3, 4].map((slot) => {
            const minion = state.enemyMinions.find((m) => m.slotIndex === slot);
            const isTargetable =
              minion && activeValidation?.validEnemyTargetIds.includes(minion.instanceId);
            return (
              <button
                key={`e-${slot}`}
                type="button"
                disabled={!minion}
                onClick={() => minion && onTargetEnemy(minion.instanceId)}
                className={`h-24 rounded border-2 p-2 flex flex-col justify-between text-left transition ${
                  minion
                    ? isTargetable
                      ? 'bg-[#6E1D15] text-[#FFF7E6] border-[#9A7D52] ring-2 ring-[#9A7D52] cursor-pointer'
                      : 'bg-[#4A1916] text-[#F4ECDA] border-[#7E6240] cursor-pointer'
                    : 'bg-[#DFD6C5]/45 border-dashed border-[#A69982]'
                }`}
              >
                {minion ? (
                  <>
                    <div className="text-sm font-songti font-bold leading-tight line-clamp-2">
                      {isEn ? minion.name.en : minion.name.zh}
                    </div>
                    <div className="flex items-center justify-between text-xs font-num font-bold">
                      <span>{minion.tauntBoss ? (isEn ? 'TAUNT' : '嘲讽') : isEn ? 'ENEMY' : '危机'}</span>
                      <span className="font-bold text-[#EFE0B8]">HP {minion.hp}</span>
                    </div>
                  </>
                ) : (
                  <span className="text-xs font-times text-[#8E816C] m-auto">EMPTY</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="text-xs font-songti font-bold uppercase tracking-wider text-[#5C4E3C] mb-2">
          {isEn ? 'Domestic Institutions (5 Slots)' : '己方金融机构（5 槽位）'}
        </div>
        <div className="grid grid-cols-5 gap-2.5">
          {[0, 1, 2, 3, 4].map((slot) => {
            const minion = state.playerMinions.find((m) => m.slotIndex === slot);
            const isTargetable =
              minion && activeValidation?.validShieldTargetIds.includes(minion.instanceId);
            return (
              <button
                key={`p-${slot}`}
                type="button"
                disabled={!minion}
                onClick={() => minion && onTargetShield(minion.instanceId)}
                className={`h-24 rounded border-2 p-2 flex flex-col justify-between text-left transition ${
                  minion
                    ? isTargetable
                      ? 'bg-[#1D466D] text-white border-[#9A7D52] ring-2 ring-[#9A7D52] cursor-pointer'
                      : 'bg-[#1C3349] text-[#EFE9DC] border-[#9A7D52] cursor-pointer'
                    : 'bg-[#DFD6C5]/45 border-dashed border-[#A69982]'
                }`}
              >
                {minion ? (
                  <>
                    <div className="text-sm font-songti font-bold leading-tight line-clamp-2">
                      {isEn ? minion.name.en : minion.name.zh}
                    </div>
                    <div className="flex items-center justify-between text-xs font-num font-bold">
                      <span className="flex items-center gap-0.5">
                        <Shield className="w-3.5 h-3.5 text-[#B5986A]" />
                        {minion.guardStat ?? 'AUTO'}
                      </span>
                      <span className="font-bold text-[#9FE2BF]">HP {minion.hp}</span>
                    </div>
                  </>
                ) : (
                  <span className="text-xs font-times text-[#8E816C] m-auto">EMPTY</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-end justify-between gap-4">
        <div className="flex gap-2">
          {[
            { key: 'CT' as const, val: state.stats.CT, icon: <Flame className="w-5 h-5 text-[#DFC17B]" /> },
            { key: 'FS' as const, val: state.stats.FS, icon: <Landmark className="w-5 h-5 text-[#84BEEA]" /> },
            { key: 'RO' as const, val: state.stats.RO, icon: <Factory className="w-5 h-5 text-[#E39B71]" /> },
          ].map((v) => (
            <div
              key={v.key}
              className="px-3.5 py-2 rounded bg-[#0F1B1D] border border-[#9A7D52] flex items-center gap-2 font-num"
            >
              {v.icon}
              <div>
                <div className="text-xs text-[#C6D0CD]">{v.key}</div>
                <div className="text-lg font-bold text-white">{v.val}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="flex gap-2.5 flex-1 justify-center">
          {state.hand.map((inst) => {
            const def = CARD_CATALOG[inst.cardId];
            const val = validations[inst.uid];
            const isSelected = selectedCardUid === inst.uid;
            return (
              <button
                key={inst.uid}
                type="button"
                onMouseEnter={() => onHoverCard(inst.uid)}
                onMouseLeave={() => onHoverCard(null)}
                onClick={() => onClickCard(inst.uid)}
                className={`w-36 p-2.5 rounded border-2 text-left transition cursor-pointer ${
                  isSelected
                    ? 'bg-[#F8F3E8] text-[#1A1612] border-[#9A7D52] -translate-y-2 shadow-lg'
                    : val?.playable
                      ? 'bg-[#ECE3D1] text-[#1A1612] border-[#8C7552] hover:-translate-y-1.5'
                      : 'bg-[#2C3338] text-[#8E969E] border-[#4A535C] opacity-75'
                }`}
              >
                <div className="text-xs font-num text-[#8E1B16] font-bold">
                  {Object.entries(def.cost)
                    .map(([k, c]) => `-${c} ${k}`)
                    .join(' ') || (isEn ? 'FREE' : '无耗')}
                </div>
                <div className="text-base font-songti font-bold leading-tight mt-0.5 line-clamp-1">
                  {isEn ? def.name.en : def.name.zh}
                </div>
                <div className="text-xs font-songti opacity-90 mt-1 line-clamp-2">
                  {isEn ? def.effectLinesEn?.[0] ?? def.effectSummary.en : def.effectLinesZh?.[0] ?? def.effectSummary.zh}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
