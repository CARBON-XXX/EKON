import React, { useEffect, useState } from 'react';
import {
  Volume2,
  Volume1,
  VolumeX,
  Compass,
  Shuffle,
  Landmark,
  BookOpen,
  X,
  Flame,
  Shield,
  Factory,
  Triangle,
  ChevronRight,
  Settings,
} from 'lucide-react';
import type { LanguageMode } from '../engine/types';
import type { AudioMode } from '../audio/AudioDirector';

export interface ExhibitHomeProps {
  lang: LanguageMode;
  audioMode: AudioMode;
  onToggleLang: () => void;
  onCycleAudio: () => void;
  onOpenSettings: () => void;
  onStartTutorial: () => void;
  onStartRandom: () => void;
  onOpenCountrySelect: () => void;
}

/**
 * V3.4 EKON — Monumental Centered Archival Main Menu:
 * - Solid matte Vault Emerald / Prussian-Blue backdrop (ZERO 3D scene, ZERO glassmorphism)
 * - Giant centered `EKON` masthead + adjective-free subtitle (`Economic Kinetics of Nations` / `国家经济动力学`)
 * - Long gameplay explanation collapsed into a dignified `玩法说明` / `HOW TO PLAY` archival modal
 * - 3 equal-tier mode buttons (`快速上手` / `随机模拟` / `史实模拟`) balanced cleanly below
 * - Non-jelly flat-slide segmented language switcher
 */
export const ExhibitHome: React.FC<ExhibitHomeProps> = ({
  lang,
  audioMode,
  onToggleLang,
  onCycleAudio,
  onOpenSettings,
  onStartTutorial,
  onStartRandom,
  onOpenCountrySelect,
}) => {
  const [howToOpen, setHowToOpen] = useState<boolean>(false);
  const isEn = lang === 'en';
  const AudioIcon = audioMode === 'FULL' ? Volume2 : audioMode === 'TABLETOP' ? Volume1 : VolumeX;

  useEffect(() => {
    if (!howToOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHowToOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [howToOpen]);

  const entryButtons: Array<{
    id: string;
    testId: string;
    code: string;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    onClick: () => void;
  }> = [
    {
      id: 'tutorial',
      testId: 'menu-btn-tutorial',
      code: '01',
      title: isEn ? 'Quick Start' : '快速上手',
      subtitle: isEn ? 'Camera-guided tabletop tour' : '镜头聚焦引导 · 认识牌桌要素',
      icon: <Compass className="w-6 h-6 text-[#B5986A]" />,
      onClick: onStartTutorial,
    },
    {
      id: 'random',
      testId: 'menu-btn-random',
      code: '02',
      title: isEn ? 'Random Simulation' : '随机模拟',
      subtitle: isEn ? 'Shuffled policy deck session' : '随机政策牌库 · 临场调配对策',
      icon: <Shuffle className="w-6 h-6 text-[#B5986A]" />,
      onClick: onStartRandom,
    },
    {
      id: 'historical',
      testId: 'menu-btn-historical',
      code: '03',
      title: isEn ? 'Historical Simulation' : '史实模拟',
      subtitle: isEn ? 'Country dossiers · 1946–2002' : '国家剧本档案 · 货币史推演',
      icon: <Landmark className="w-6 h-6 text-[#C43B32]" />,
      onClick: onOpenCountrySelect,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-30 ekon-editorial-bg flex flex-col justify-between p-4 sm:p-6 lg:px-14 lg:py-6 md:h-screen md:overflow-hidden overflow-y-auto archival-scroll"
      data-testid="exhibit-home"
    >
      {/* Top Minimal Utility Strip */}
      <header className="w-full max-w-[1320px] mx-auto flex items-center justify-between gap-3 pb-3 border-b border-[#24383B] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-2 h-5 bg-[#8E1B16] shrink-0" aria-hidden="true" />
          <span className="font-times text-xs sm:text-sm tracking-[0.22em] uppercase text-[#9DB0AE] font-bold truncate">
            {isEn ? 'EKON · POLICY ARCHIVE' : 'EKON · 央行政策档案'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Collapsible How-To-Play Trigger */}
          <button
            type="button"
            onClick={() => setHowToOpen(true)}
            data-testid="menu-btn-howto"
            className="ekon-btn px-3.5 py-1.5 rounded bg-[#132224] hover:bg-[#1A2F32] border border-[#9A7D52]/80 text-[#EFE9DC] text-sm font-songti font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BookOpen className="w-4 h-4 text-[#B5986A] shrink-0" />
            <span>{isEn ? 'HOW TO PLAY' : '玩法说明'}</span>
          </button>

          {/* Non-Jelly Flat-Slide Segmented Language Control */}
          <button
            type="button"
            onClick={onToggleLang}
            data-testid="home-toggle-lang"
            aria-label={isEn ? 'Switch language to Chinese' : 'Switch language to English'}
            className="ekon-btn-subtle relative p-0.5 rounded bg-[#0D171A] border border-[#2C4447] grid grid-cols-2 w-[96px] shrink-0 cursor-pointer"
          >
            <span
              aria-hidden="true"
              className="absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-sm bg-[#EFE9DC] transition-transform duration-200 ease-out"
              style={{ transform: isEn ? 'translateX(100%)' : 'translateX(0%)' }}
            />
            <span
              className={`relative z-10 py-1 text-center font-songti font-bold text-xs whitespace-nowrap transition-colors ${
                !isEn ? 'text-[#0E1A18]' : 'text-[#A6B8B6]'
              }`}
            >
              中文
            </span>
            <span
              className={`relative z-10 py-1 text-center font-times font-bold text-xs whitespace-nowrap transition-colors ${
                isEn ? 'text-[#0E1A18]' : 'text-[#A6B8B6]'
              }`}
            >
              EN
            </span>
          </button>

          <button
            type="button"
            onClick={onCycleAudio}
            data-testid="home-toggle-audio"
            className="ekon-btn px-3 py-1.5 rounded bg-[#132224] hover:bg-[#1A2F32] border border-[#2C4447] hover:border-[#9A7D52] text-[#EFE9DC] text-xs sm:text-sm font-times font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <AudioIcon
              className={`w-4 h-4 shrink-0 ${audioMode === 'MUTE' ? 'text-[#C83D34]' : 'text-[#9A7D52]'}`}
            />
            <span>{audioMode}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            data-testid="home-btn-settings"
            title={isEn ? 'Settings' : '系统设置'}
            aria-label={isEn ? 'Settings' : '系统设置'}
            className="ekon-btn px-3 py-1.5 rounded bg-[#132224] hover:bg-[#1A2F32] border border-[#2C4447] hover:border-[#9A7D52] text-[#EFE9DC] text-xs sm:text-sm font-songti font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Settings className="w-4 h-4 text-[#B5986A] shrink-0" />
            <span className="hidden sm:inline">{isEn ? 'Settings' : '设置'}</span>
          </button>
        </div>
      </header>

      {/* CENTERPIECE: MONUMENTAL 3X CENTERED EKON MASTHEAD + 3 EQUAL-TIER MODE BUTTONS */}
      <main className="w-full max-w-[1320px] mx-auto my-auto flex flex-col items-center justify-center gap-4 sm:gap-5 lg:gap-6 py-1">
        {/* Giant Centered 3x EKON Title Block */}
        <section className="w-full text-center flex flex-col items-center">
          <div className="flex items-center justify-center gap-4 mb-1">
            <span className="h-[1px] w-14 sm:w-24 bg-gradient-to-r from-transparent to-[#9A7D52]" />
            <span className="font-times text-xs sm:text-sm tracking-[0.34em] uppercase text-[#B5986A] font-bold">
              VOL. I · 1946 — 2002
            </span>
            <span className="h-[1px] w-14 sm:w-24 bg-gradient-to-l from-transparent to-[#9A7D52]" />
          </div>

          <h1
            className="font-times font-bold text-[#EFE9DC] leading-[0.84] tracking-[0.08em] uppercase pl-[0.08em] max-w-full whitespace-nowrap drop-shadow-[0_12px_28px_rgba(0,0,0,0.62)]"
            style={{ fontSize: 'clamp(5.2rem, min(25vw, 40vh), 22.8rem)' }}
            data-testid="ekon-masthead"
          >
            EKON
          </h1>

          <p className="mt-2 font-times text-base sm:text-xl lg:text-2xl tracking-[0.18em] text-[#DDD5C5] uppercase">
            Economic Kinetics of Nations
          </p>

          <p className="mt-1 font-songti text-base sm:text-lg lg:text-xl tracking-[0.28em] text-[#B5986A] font-bold">
            {isEn ? 'Monetary & Macroeconomic Policy Simulation' : '国家经济动力学'}
          </p>

          <div className="mt-2.5 h-[2px] w-44 bg-[#8E1B16]" aria-hidden="true" />
        </section>

        {/* 3 Equal-Tier Mode Buttons Balanced Cleanly Side-by-Side */}
        <nav
          aria-label={isEn ? 'Game Modes' : '模式入口'}
          className="w-full max-w-[1140px] grid grid-cols-1 md:grid-cols-3 gap-4"
          data-testid="home-mode-buttons"
        >
          {entryButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={btn.onClick}
              data-testid={btn.testId}
              className="ekon-btn group text-left rounded px-5 py-4 bg-[#122024] hover:bg-[#192D32] border border-[#2A4045] hover:border-[#9A7D52] border-t-4 hover:border-t-[#8E1B16] text-[#EFE9DC] shadow-[0_14px_30px_rgba(0,0,0,0.48)] cursor-pointer flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 rounded bg-[#0D171B] border border-[#263B3F] group-hover:border-[#9A7D52] flex items-center justify-center transition-colors">
                  {btn.icon}
                </div>
                <span className="font-times text-xs font-bold tracking-[0.22em] text-[#9A7D52]">
                  {btn.code}
                </span>
              </div>

              <div>
                <div
                  className={`${
                    isEn ? 'font-times tracking-wide' : 'font-songti tracking-[0.14em]'
                  } text-2xl font-bold text-[#F5EFE2] leading-tight flex items-center justify-between gap-2`}
                >
                  <span>{btn.title}</span>
                  <ChevronRight className="w-5 h-5 text-[#9A7D52] group-hover:text-[#EFE9DC] group-hover:translate-x-1 transition-all shrink-0" />
                </div>
                <div
                  className={`${
                    isEn ? 'font-times' : 'font-songti'
                  } mt-1.5 text-sm text-[#B4C2C0] leading-snug`}
                >
                  {btn.subtitle}
                </div>
              </div>
            </button>
          ))}
        </nav>
      </main>

      {/* Subtle Footer Rule */}
      <footer className="w-full max-w-[1320px] mx-auto pt-2.5 border-t border-[#1F3134] flex items-center justify-between text-xs font-times tracking-[0.16em] text-[#7D9092] uppercase shrink-0">
        <span>EKON · ECONOMIC KINETICS OF NATIONS</span>
        <span>{isEn ? 'OFFLINE EDITION' : '离线版'}</span>
      </footer>

      {/* Collapsible Archival How-To-Play Modal (Solid Matte, ZERO glassmorphism!) */}
      {howToOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#071012]/90 p-4"
          onClick={() => setHowToOpen(false)}
          data-testid="howto-modal"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-2xl rounded-lg bg-[#122024] border-2 border-[#9A7D52] p-6 text-[#EFE9DC] shadow-[0_24px_60px_rgba(0,0,0,0.88)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#253B3F]">
              <div className="flex items-center gap-2.5">
                <BookOpen className="w-5 h-5 text-[#B5986A]" />
                <h2 className="font-songti font-bold text-2xl text-[#F5EFE2]">
                  {isEn ? 'HOW TO PLAY' : '玩法说明'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setHowToOpen(false)}
                data-testid="howto-close-btn"
                className="ekon-btn-subtle p-1.5 rounded bg-[#0D171B] hover:bg-[#8E1B16] border border-[#2E464A] text-[#EFE9DC] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 font-songti text-base text-[#E2DDD0] leading-relaxed">
              <p>
                {isEn
                  ? 'You preside over a Central Bank confronting systemic macroeconomic pressure across 3 turns per stage. Every policy card spends national pillars while shifting live Money Market, T-Account, and Loanable Funds curves.'
                  : '你将执掌中央银行，在每个阶段的 3 个回合内迎战系统性危机。每颁布一张政策牌都会直接消耗对应国力指标，并实时改写货币市场、银行资产负债表与可贷资金曲线。'}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="p-3 rounded bg-[#0D171B] border border-[#24383C]">
                  <div className="flex items-center gap-1.5 font-bold text-[#DFC17B]">
                    <Flame className="w-4 h-4" />
                    <span>{isEn ? 'Inflation (CT)' : '通胀控制（CT）'}</span>
                  </div>
                  <p className="text-xs text-[#A8B8B6] mt-1">
                    {isEn ? 'Currency trust & price stability. Zero triggers hyperinflation collapse.' : '衡量币值信用与物价秩序，归零即陷入恶性通胀崩溃。'}
                  </p>
                </div>
                <div className="p-3 rounded bg-[#0D171B] border border-[#24383C]">
                  <div className="flex items-center gap-1.5 font-bold text-[#84BEEA]">
                    <Shield className="w-4 h-4" />
                    <span>{isEn ? 'Stability (FS)' : '金融稳定（FS）'}</span>
                  </div>
                  <p className="text-xs text-[#A8B8B6] mt-1">
                    {isEn ? 'Banking liquidity & FX reserves. Zero triggers systemic bank run.' : '衡量银行准备金与外汇防线，归零即爆发系统性挤兑。'}
                  </p>
                </div>
                <div className="p-3 rounded bg-[#0D171B] border border-[#24383C]">
                  <div className="flex items-center gap-1.5 font-bold text-[#E39B71]">
                    <Factory className="w-4 h-4" />
                    <span>{isEn ? 'Output (RO)' : '实体产出（RO）'}</span>
                  </div>
                  <p className="text-xs text-[#A8B8B6] mt-1">
                    {isEn ? 'Real GDP & employment. Zero triggers depression & policy breakdown.' : '衡量真实产出与就业活力，归零即引发大萧条与政策中断。'}
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded bg-[#0D171B] border border-[#24383C] space-y-1.5 text-sm">
                <div className="flex items-center gap-2 font-bold text-[#EFE9DC]">
                  <Triangle className="w-4 h-4 text-[#B5986A]" />
                  <span>{isEn ? 'Core Rules' : '核心胜负规则'}</span>
                </div>
                <p className="text-[#C6D2CF]">
                  {isEn
                    ? '• Turn Quota: Up to 1 Institution card + 3 Policy cards per turn (4 lamps).'
                    : '· 行动配额：每回合最多打出 1 张机构牌与 3 张政策牌（桌面 4 盏铜灯）。'}
                </p>
                <p className="text-[#C6D2CF]">
                  {isEn
                    ? '• Impossible Trinity: Holding Fixed FX, Free Capital, and Independent Monetary Policy simultaneously triggers curses and breaks the peg.'
                    : '· 不可能三角：同时开启固定汇率、资本自由流动与独立货币政策将触发违约与诅咒。'}
                </p>
                <p className="text-[#C6D2CF]">
                  {isEn
                    ? '• Victory & Defeat: Keep all 3 pillars above 0 and bring Crisis Pressure below the collapse red line by Turn 3.'
                    : '· 胜负判定：守住三项指标不归零，且第 3 回合结束时危机压力不超过崩溃红线即可过关。'}
                </p>
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setHowToOpen(false)}
                className="ekon-btn px-6 py-2 rounded bg-[#8E1B16] hover:bg-[#A8201A] border border-[#D4958A]/60 text-[#F7F2E7] font-songti font-bold text-base cursor-pointer"
              >
                {isEn ? 'CLOSE' : '关闭说明'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
