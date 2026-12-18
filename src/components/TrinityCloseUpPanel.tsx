import React from 'react';
import { Triangle, X, AlertTriangle, CheckCircle2, CircleDashed, ArrowLeft } from 'lucide-react';
import type { GameState, LanguageMode } from '../engine/types';
import { isTrinityBreached } from '../engine/reducer';

export interface TrinityCloseUpPanelProps {
  open: boolean;
  state: GameState;
  lang: LanguageMode;
  onClose: () => void;
}

/**
 * V3.4 Dedicated Impossible Trinity Close-Up Right-Side Archival Explanation Panel (Req #16):
 * - Opens alongside the 3D `'trinity'` camera preset (which frames TrinityPlaque3D on the LEFT half).
 * - Occupies the RIGHT half (`fixed top-[80px] bottom-[82px] right-4 sm:right-6`) with greatly enlarged,
 *   high-contrast dignified Songti/KaiTi + Times New Roman typography and ZERO glassmorphism.
 */
export const TrinityCloseUpPanel: React.FC<TrinityCloseUpPanelProps> = ({
  open,
  state,
  lang,
  onClose,
}) => {
  if (!open) return null;

  const isEn = lang === 'en';
  const breached = isTrinityBreached(state.trinity);
  const activeCount = [
    state.trinity.fixedFX,
    state.trinity.freeCapital,
    state.trinity.independentMP,
  ].filter(Boolean).length;

  const vertices = [
    {
      key: 'fixedFX',
      on: state.trinity.fixedFX,
      titleZh: '固定汇率',
      titleEn: 'Fixed Exchange Rate',
      descZh: '由汇率钉住或《货币局法》维持币值锚定；一旦废除或退钩即关闭。',
      descEn: 'Maintained by an exchange-rate peg or Currency Board; turns off once you float the currency.',
    },
    {
      key: 'freeCapital',
      on: state.trinity.freeCapital,
      titleZh: '资本自由流动',
      titleEn: 'Free Capital Flow',
      descZh: '允许资金自由跨境进出；实施「资本管制」制度后可暂时关闭此角。',
      descEn: 'Allows unrestricted cross-border capital mobility; enacting Capital Controls switches this corner off.',
    },
    {
      key: 'independentMP',
      on: state.trinity.independentMP,
      titleZh: '独立货币政策',
      titleEn: 'Independent Monetary Policy',
      descZh: '央行自主印钞、降息或紧急贴现救助；若在钉住与开放并存时强行启用，即刻违约。',
      descEn: 'Central bank autonomy to print money or cut rates; invoking it alongside a peg and open capital triggers breach.',
    },
  ] as const;

  return (
    <div className="pointer-events-none fixed top-[80px] bottom-[76px] right-4 sm:right-14 z-40 flex items-center justify-end select-none">
      <aside
        data-testid="trinity-closeup-panel"
        aria-label={isEn ? 'Impossible Trinity Explanation' : '不可能三角原理面板'}
        className="pointer-events-auto animate-panel-fade-in w-[min(540px,46vw)] max-w-[calc(100vw-24px)] max-h-full rounded-lg bg-[#0F1C1E] border-2 border-[#9A7D52] shadow-[0_28px_68px_rgba(0,0,0,0.92)] flex flex-col overflow-hidden"
      >
      {/* Top Archival Header */}
      <div className="px-5 py-4 bg-[#0B1517] border-b border-[#2A4246] flex items-start justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 font-times font-bold text-xs tracking-[0.22em] uppercase text-[#CBB286]">
            <Triangle className="w-4 h-4 text-[#B5986A]" />
            <span>{isEn ? 'MUNDELL–FLEMING TRILEMMA' : '蒙代尔—弗莱明三元悖论'}</span>
          </div>
          <h2 className="mt-1 font-songti font-bold text-2xl sm:text-[28px] text-[#EFE9DC] leading-tight">
            {isEn ? 'Impossible Trinity' : '不可能三角'}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            data-testid="trinity-panel-status"
            className={`px-3 py-1 rounded font-songti font-bold text-sm border ${
              breached
                ? 'bg-[#8E1B16] border-[#E88A80] text-[#FFF7E6] alarm-pulse'
                : 'bg-[#172B2E] border-[#9A7D52] text-[#EFE9DC]'
            }`}
          >
            {breached
              ? isEn
                ? `BREACHED ${activeCount}/3 · L${Math.max(1, state.trinityBreachStreak)}`
                : `违约 ${activeCount}/3 · 第 ${Math.max(1, state.trinityBreachStreak)} 级`
              : isEn
                ? `ACTIVE ${activeCount}/3`
                : `当前开启 ${activeCount}/3`}
          </span>

          <button
            type="button"
            onClick={onClose}
            data-testid="trinity-panel-close"
            title={isEn ? 'Return to Desk (Esc)' : '返回牌桌视角（Esc）'}
            className="p-2 rounded bg-[#16272A] hover:bg-[#8E1B16] border border-[#345055] text-[#EFE9DC] transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Scrollable Large-Print Body */}
      <div className="flex-1 overflow-y-auto archival-scroll px-5 py-4 space-y-4">
        {/* Core Rule Summary */}
        <p className="font-kaiti text-base sm:text-[18px] text-[#E6DFD1] leading-[1.68] border-l-[3px] border-[#9A7D52] pl-3.5">
          {isEn
            ? 'An open economy can simultaneously sustain at most TWO of the three monetary corners. Attempting to hold all three triggers capital flight, reserve depletion, and peg collapse.'
            : '一个国家在国际金融体系中，最多只能同时守住以下三项目标中的两项。若试图三项兼得，市场套利与资本外逃将迅速抽干外汇储备并击穿汇率防线。'}
        </p>

        {/* Live 3 Vertices Readout */}
        <div className="space-y-2.5">
          {vertices.map((v) => (
            <div
              key={v.key}
              data-testid={`trinity-vertex-${v.key}`}
              data-active={v.on ? 'true' : 'false'}
              className={`rounded border px-4 py-3 transition ${
                v.on
                  ? breached
                    ? 'bg-[#351311] border-[#C9483E] text-[#F7ECE8]'
                    : 'bg-[#15282B] border-[#9A7D52] text-[#EFE9DC]'
                  : 'bg-[#0C1719] border-[#223539] text-[#9EB0AD]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  {v.on ? (
                    <CheckCircle2
                      className={`w-5 h-5 shrink-0 ${
                        breached ? 'text-[#F07C73]' : 'text-[#DFB96B]'
                      }`}
                    />
                  ) : (
                    <CircleDashed className="w-5 h-5 shrink-0 text-[#5B7074]" />
                  )}
                  <span className="font-songti font-bold text-lg sm:text-[19px]">
                    {isEn ? v.titleEn : v.titleZh}
                  </span>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-sm font-times font-bold text-xs tracking-[0.14em] uppercase ${
                    v.on
                      ? breached
                        ? 'bg-[#8E1B16] text-[#FFF7E6]'
                        : 'bg-[#9A7D52] text-[#0E1A18]'
                      : 'bg-[#1A2B2E] text-[#849996]'
                  }`}
                >
                  {v.on ? (isEn ? 'ON' : '开启') : isEn ? 'OFF' : '关闭'}
                </span>
              </div>
              <p className="mt-1.5 font-songti text-sm sm:text-[15.5px] leading-[1.58] opacity-90">
                {isEn ? v.descEn : v.descZh}
              </p>
            </div>
          ))}
        </div>

        {/* Breach Escalation Rules Box */}
        <div
          className={`rounded border p-4 ${
            breached
              ? 'bg-[#2E1110] border-[#C4443A] text-[#F7E5E2]'
              : 'bg-[#122225] border-[#385256] text-[#DCD5C7]'
          }`}
        >
          <div className="flex items-center gap-2 font-songti font-bold text-base sm:text-lg text-[#F2D59B]">
            <AlertTriangle className="w-5 h-5 text-[#E87A70] shrink-0" />
            <span>{isEn ? '3/3 Breach Escalation (L1 → L3)' : '三项全亮违约阶梯（L1 → L3）'}</span>
          </div>
          <ul className="mt-2 space-y-1.5 font-songti text-sm sm:text-[15.5px] leading-[1.55]">
            <li>
              <strong className="font-num text-[#E8C27A]">L1：</strong>
              {isEn
                ? 'Immediate Reserve Drain (FS penalty), Crisis Pressure surge, and Curse injection.'
                : '立即抽干金融稳定（FS），推高危机压力，并向手牌塞入资本外逃或黑市汇率诅咒。'}
            </li>
            <li>
              <strong className="font-num text-[#E8C27A]">L2：</strong>
              {isEn
                ? 'Consecutive-turn breach doubles stability drain and accelerates bank run risk.'
                : '连续违约将加倍扣减金融稳定（FS），迅速放大商业银行挤兑风险。'}
            </li>
            <li>
              <strong className="font-num text-[#F07C73]">L3：</strong>
              {isEn
                ? 'Peg shatters forcibly, collapsing Currency Trust and Real Output together.'
                : '固定汇率防线彻底碎裂并强制失锚，同时重创通胀控制（CT）与实体产出（RO）。'}
            </li>
          </ul>
        </div>
      </div>

      {/* Bottom Return CTA */}
      <div className="px-5 py-3 bg-[#0B1517] border-t border-[#2A4246] flex items-center justify-between gap-3 shrink-0">
        <span className="font-times text-xs text-[#9AB0AD] tracking-wider">
          {isEn ? 'Press Esc or click desk edge to exit' : '按 Esc 或点击空桌缘即可返回'}
        </span>
        <button
          type="button"
          onClick={onClose}
          data-testid="trinity-panel-return-btn"
          className="px-4 py-2 rounded bg-[#8E1B16] hover:bg-[#A8201A] border border-[#D4958A]/60 text-[#F7F2E7] font-songti font-bold text-base flex items-center gap-2 transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isEn ? 'Return to Desk' : '返回桌面视角'}</span>
        </button>
      </div>
      </aside>
    </div>
  );
};
