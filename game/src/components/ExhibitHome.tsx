import { CardLibrary } from './CardLibrary';
import { vitalColor } from '../data/vitalColor';
import React, { useEffect, useState } from 'react';
import {
  Volume2,
  Volume1,
  VolumeX,
  Landmark,
  BookOpen,
  X,
  Flame,
  Shield,
  Factory,
  ArrowRight,
  Settings,
} from 'lucide-react';
import type { LanguageMode } from '../engine/types';
import type { AudioMode } from '../audio/AudioDirector';
import './editorialShell.css';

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
 * EKON V4.3 — Centennial Central Bank Periodical & Archive Main Menu:
 * - Minimalist top print folio masthead bar with hairline pipe separators
 * - Asymmetric golden-ratio two-column editorial spread (~58% seal/masthead | ~42% archival directory)
 * - Harmonized archive-drawer modals for Card Library and How-to-Play (0.97 -> 1.0 micro-motion)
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
  const [library, setLibrary] = useState(false);
  const [howToOpen, setHowToOpen] = useState<boolean>(false);
  const isEn = lang === 'en';
  const AudioIcon =
    audioMode === 'FULL' ? Volume2 : audioMode === 'TABLETOP' ? Volume1 : VolumeX;

  useEffect(() => {
    if (!howToOpen && !library) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHowToOpen(false);
        setLibrary(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [howToOpen, library]);

  const entryButtons: Array<{
    id: string;
    testId: string;
    code: string;
    title: string;
    tag: string;
    subtitle: string;
    featured?: boolean;
    onClick: () => void;
  }> = [
    {
      id: 'tutorial',
      testId: 'menu-btn-tutorial',
      code: '01',
      title: isEn ? 'Quick Start' : '快速上手',
      tag: isEn ? 'GUIDED' : '引导入门',
      subtitle: isEn ? 'Step-by-step rules tutorial' : '分步熟悉规则与界面',
      onClick: onStartTutorial,
    },
    {
      id: 'random',
      testId: 'menu-btn-random',
      code: '02',
      title: isEn ? 'Random Simulation' : '随机模拟',
      tag: isEn ? 'FREE DECK' : '自由推演',
      subtitle: isEn ? 'Play with a shuffled policy deck' : '随机抽取政策牌进行推演',
      onClick: onStartRandom,
    },
    {
      id: 'historical',
      testId: 'menu-btn-historical',
      code: '03',
      title: isEn ? 'Historical Simulation' : '史实模拟',
      tag: isEn ? 'ARCHIVE' : '核心卷宗',
      subtitle: isEn
        ? 'Historical country scenarios · 1914–2019'
        : '按历史时期选择国家剧本 · 1914–2019',
      featured: true,
      onClick: onOpenCountrySelect,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-30 ed-editorial-surface ed-home-shell flex flex-col overflow-hidden archival-scroll"
      data-testid="exhibit-home"
    >
      <div className="ed-folio-frame">
        {/* Corner Registration Marks */}
        <span className="ed-corner-mark ed-corner-tl" aria-hidden="true" />
        <span className="ed-corner-mark ed-corner-tr" aria-hidden="true" />
        <span className="ed-corner-mark ed-corner-bl" aria-hidden="true" />
        <span className="ed-corner-mark ed-corner-br" aria-hidden="true" />

        {/* 1. Minimalist Print Folio Masthead Bar */}
        <header className="ed-masthead-bar">
          <div className="ed-folio-left">
            <span className="ed-folio-crimson-bar" aria-hidden="true" />
            <span className="ed-folio-id">
              {isEn ? 'VOL. I · NO. 01' : 'VOL. I · 第壹卷'}
            </span>
            <span className="ed-pipe hidden sm:inline-block" aria-hidden="true" />
            <span className="hidden sm:inline font-songti text-xs tracking-[0.2em] text-[#9eb0ad] truncate">
              {isEn ? 'EKON · POLICY ARCHIVE' : 'EKON · 央行政策档案'}
            </span>
          </div>

          <div className="ed-folio-tools">
            <button
              type="button"
              onClick={() => setLibrary(true)}
              data-testid="menu-btn-library"
              className="ed-folio-link font-songti font-bold"
            >
              <Landmark size={14} className="ed-folio-link-icon" />
              <span>{isEn ? 'Card Library' : '卡牌库'}</span>
            </button>

            <span className="ed-pipe" aria-hidden="true" />

            <button
              type="button"
              onClick={() => setHowToOpen(true)}
              data-testid="menu-btn-howto"
              className="ed-folio-link font-songti font-bold"
            >
              <BookOpen size={14} className="ed-folio-link-icon" />
              <span>{isEn ? 'How to Play' : '玩法说明'}</span>
            </button>

            <span className="ed-pipe" aria-hidden="true" />

            <button
              type="button"
              onClick={onToggleLang}
              data-testid="home-toggle-lang"
              aria-label={isEn ? 'Switch language to Chinese' : 'Switch language to English'}
              className="ed-folio-link ed-lang-switch"
            >
              <span className={`font-songti ed-lang-opt ${!isEn ? 'ed-lang-opt-active' : ''}`}>
                中文
              </span>
              <span className="ed-lang-slash" aria-hidden="true">
                /
              </span>
              <span className={`font-times ed-lang-opt ${isEn ? 'ed-lang-opt-active' : ''}`}>
                EN
              </span>
            </button>

            <span className="ed-pipe" aria-hidden="true" />

            <button
              type="button"
              onClick={onCycleAudio}
              data-testid="home-toggle-audio"
              className="ed-folio-link font-times font-bold tracking-[0.1em]"
            >
              <AudioIcon
                size={14}
                className={
                  audioMode === 'MUTE' ? 'text-[#d4574e] shrink-0' : 'ed-folio-link-icon'
                }
              />
              <span>{audioMode}</span>
            </button>

            <span className="ed-pipe" aria-hidden="true" />

            <button
              type="button"
              onClick={onOpenSettings}
              data-testid="home-btn-settings"
              title={isEn ? 'Settings' : '系统设置'}
              aria-label={isEn ? 'Settings' : '系统设置'}
              className="ed-folio-link font-songti font-bold"
            >
              <Settings size={14} className="ed-folio-link-icon" />
              <span className="hidden sm:inline">{isEn ? 'Settings' : '设置'}</span>
            </button>
          </div>
        </header>

        {/* 2. Asymmetric Golden-Ratio Two-Column Periodical Spread */}
        <main className="ed-home-grid">
          {/* LEFT (~58%): Monumental Central Bank Seal + EKON Masthead + Editorial Lead */}
          <section className="ed-home-col-left ekon-home-col-left">
            <div className="ed-home-eyebrow">
              <span>1914 — 2019 · MONETARY CHRONICLES</span>
              <span className="ed-home-eyebrow-rule" aria-hidden="true" />
            </div>

            <div className="ed-home-seal-lockup">
              <svg
                aria-hidden="true"
                viewBox="-110 -110 220 220"
                className="ed-home-seal"
              >
                <g stroke="currentColor" fill="none">
                  <circle r="105" strokeWidth="1.2" />
                  <circle r="100" strokeWidth="2.8" strokeDasharray="1 3.4" />
                  {Array.from({ length: 24 }, (_, i) => (
                    <ellipse
                      key={i}
                      rx="21"
                      ry="95"
                      strokeWidth="0.7"
                      strokeOpacity="0.82"
                      transform={`rotate(${7.5 * i})`}
                    />
                  ))}
                  <circle r="70" fill="#0d1c1b" strokeWidth="1.2" />
                  <circle r="64" strokeWidth="0.9" />
                  <circle r="56" strokeWidth="1" strokeDasharray="1 5" />
                </g>
                <text
                  y="26"
                  fill="currentColor"
                  fontFamily="Times New Roman, serif"
                  fontSize="78"
                  textAnchor="middle"
                >
                  E
                </text>
              </svg>

              <div className="ed-home-seal-meta">
                <span className="ed-home-seal-kicker">
                  {isEn ? 'CENTRAL BANK RESEARCH MONOGRAPH' : '央行货币政策研究专刊'}
                </span>
                <span className="ed-home-seal-edition">
                  {isEn ? 'CONFIDENTIAL POLICY DESK · EDITION I' : '机密政策推演档案 · 第一辑'}
                </span>
              </div>
            </div>

            <h1 className="ed-home-masthead" data-testid="ekon-masthead">
              EKON
            </h1>

            <div className="ed-home-title-rule" aria-hidden="true">
              <span className="ed-home-title-rule-red" />
              <span className="ed-home-title-rule-gold" />
            </div>

            <p className="ed-home-sub-en">Economic Kinetics of Nations</p>
            <p className={`${isEn ? 'font-times tracking-[0.14em]' : 'font-songti'} ed-home-sub-zh`}>
              {isEn ? 'Monetary & Macroeconomic Policy Simulation' : '国家经济动力学'}
            </p>

            <div className="ed-home-lead-box">
              <div className={`${isEn ? 'font-times' : 'font-songti'} ed-home-lead-kicker`}>
                {isEn ? 'EDITORIAL NOTE' : '卷首导语'}
              </div>
              <p className={`${isEn ? 'font-times' : 'font-songti'} ed-home-lead-text`}>
                {isEn
                  ? 'Direct central-bank balance sheets, money markets, and loanable funds across a century of sovereign monetary crises—from Weimar hyperinflation to Argentina’s convertibility collapse.'
                  : '以中央银行资产负债表、货币市场与可贷资金为经纬，在百年货币危机档案中权衡通胀、金融稳定与实体产出。'}
              </p>
            </div>

            <div className={`${isEn ? 'font-times' : 'font-songti'} ed-home-colophon`}>
              <span>{isEn ? '3 National Archives' : '三大历史国家卷宗'}</span>
              <span className="ed-home-colophon-sep" aria-hidden="true">
                ·
              </span>
              <span>{isEn ? 'Live Macro Graphs' : '货币与银行实时联立'}</span>
              <span className="ed-home-colophon-sep" aria-hidden="true">
                ·
              </span>
              <span>{isEn ? '1914 – 2019' : '1914 — 2019'}</span>
            </div>
          </section>

          {/* RIGHT (~42%): Vertical Archival Directory Index */}
          <section className="ed-home-col-right ekon-home-col-right">
            <div className="ed-dir-header">
              <span className={`${isEn ? 'font-times' : 'font-songti'} ed-dir-header-title`}>
                {isEn ? 'DIRECTORY · SIMULATION MODES' : '目录 · 推演入口'}
              </span>
              <span className="ed-dir-header-range">01 — 03</span>
            </div>

            <nav
              aria-label={isEn ? 'Game Modes' : '模式入口'}
              className="ed-dir-list"
              data-testid="home-mode-buttons"
            >
              {entryButtons.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={btn.onClick}
                  data-testid={btn.testId}
                  className={`ed-dir-item ${btn.featured ? 'ed-dir-item-featured' : ''}`}
                >
                  <span className="ed-dir-num">{btn.code}</span>

                  <div className="ed-dir-body">
                    <div className="ed-dir-title-row">
                      <span
                        className={`${
                          isEn ? 'font-times tracking-[0.04em]' : 'font-songti tracking-[0.14em]'
                        } ed-dir-title`}
                      >
                        {btn.title}
                      </span>
                      <span className="ed-dir-tag">{btn.tag}</span>
                    </div>
                    <div className={`${isEn ? 'font-times' : 'font-songti'} ed-dir-sub`}>
                      {btn.subtitle}
                    </div>
                  </div>

                  <ArrowRight size={18} className="ed-dir-arrow" />
                </button>
              ))}
            </nav>

            <div className={`${isEn ? 'font-times' : 'font-songti'} ed-dir-footnote`}>
              <span>{isEn ? 'SELECT A DOSSIER ENTRY TO BEGIN' : '择项入局 · 推演即时演算'}</span>
              <span className="font-times">FOLIO II</span>
            </div>
          </section>
        </main>

        {/* 3. Subtle Print Footer Folio Line */}
        <footer className="ed-folio-footer">
          <span>EKON · ECONOMIC KINETICS OF NATIONS</span>
          <span className="hidden md:inline">ARCHIVAL POLICY SIMULATION DESK</span>
          <span>{isEn ? 'OFFLINE EDITION' : '离线典藏版'}</span>
        </footer>
      </div>

      {/* Card Library Archive Drawer Modal */}
      {library && (
        <div
          className="ed-modal-backdrop ekon-drawer-backdrop-enter"
          role="dialog"
          aria-modal="true"
          aria-labelledby="home-library-heading"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLibrary(false);
          }}
        >
          <section
            className="ed-drawer-sheet ekon-drawer-enter overflow-hidden"
            style={{ width: 'min(1120px, 94vw)', height: 'min(780px, 92dvh)' }}
          >
            <header className="ed-drawer-header">
              <div className="flex items-center gap-3 min-w-0">
                <span className="ed-folio-crimson-bar" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="font-times text-[10.5px] tracking-[0.26em] uppercase text-[#c5a672]">
                    {isEn ? 'ARCHIVE CATALOG · COMPLETE DECK' : '央行馆藏目录 · 完整牌库'}
                  </div>
                  <h2
                    className="font-songti text-lg font-bold tracking-[0.14em] text-[#f3ede0] leading-tight"
                    id="home-library-heading"
                  >
                    {isEn ? 'Live Archive · Card Library' : '实时档案 · 卡牌库'}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                autoFocus
                className="ed-drawer-close"
                aria-label={isEn ? 'Close' : '关闭'}
                onClick={() => setLibrary(false)}
              >
                <X size={18} />
              </button>
            </header>
            <CardLibrary lang={lang} />
          </section>
        </div>
      )}

      {/* How-to-Play Archive Drawer Modal */}
      {howToOpen && (
        <div
          className="ed-modal-backdrop ekon-drawer-backdrop-enter"
          onClick={() => setHowToOpen(false)}
          data-testid="howto-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="howto-modal-heading"
        >
          <div
            className="ed-drawer-sheet ekon-drawer-enter w-full max-w-[700px] max-h-[90dvh] overflow-y-auto archival-scroll"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="ed-drawer-header">
              <div className="flex items-center gap-3">
                <span className="ed-folio-crimson-bar" aria-hidden="true" />
                <div>
                  <div className="font-times text-[10.5px] tracking-[0.26em] uppercase text-[#c5a672]">
                    {isEn ? 'OPERATING MANUAL · FOLIO BRIEF' : '推演规程 · 卷宗说明'}
                  </div>
                  <h2
                    id="howto-modal-heading"
                    className={`${
                      isEn ? 'font-times tracking-[0.1em] uppercase' : 'font-songti tracking-[0.16em]'
                    } font-bold text-xl text-[#f3ede0] leading-tight`}
                  >
                    {isEn ? 'HOW TO PLAY' : '玩法说明'}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHowToOpen(false)}
                data-testid="howto-close-btn"
                aria-label={isEn ? 'Close' : '关闭'}
                className="ed-drawer-close"
              >
                <X size={18} />
              </button>
            </header>

            <div className="px-6 py-5 space-y-4 font-songti text-[15px] text-[#e2ddd0] leading-relaxed">
              <p className={isEn ? 'font-times text-base leading-relaxed' : ''}>
                {isEn
                  ? 'Each stage lasts 3 turns. Playing a policy card spends the indicator shown on its seal while updating the live Money Market, Bank T-Account, and Loanable Funds models.'
                  : '每阶段共 3 回合。打出政策牌会直接扣减对应指标，同时实时更新货币市场、银行资产负债表与可贷资金模型。'}
              </p>

              {/* Newspaper Ledger 3-Column Vital Summary */}
              <div className="ed-howto-ledger">
                <div className="ed-howto-col">
                  <div className="flex items-center gap-1.5 font-bold text-sm text-[#DFC17B]">
                    <Flame className="w-4 h-4 shrink-0" />
                    <span>{isEn ? 'Inflation Control (CT)' : '通胀控制（CT）'}</span>
                  </div>
                  <p className="text-xs text-[#A8B8B6] mt-1.5 leading-relaxed">
                    {isEn
                      ? 'Measures price stability. Dropping to 0 ends the stage in defeat.'
                      : '反映物价稳定程度，降至 0 即判失败。'}
                  </p>
                </div>

                <div className="ed-howto-col">
                  <div className="flex items-center gap-1.5 font-bold text-sm text-[#84BEEA]">
                    <Shield className="w-4 h-4 shrink-0" />
                    <span>{isEn ? 'Financial Stability (FS)' : '金融稳定（FS）'}</span>
                  </div>
                  <p className="text-xs text-[#A8B8B6] mt-1.5 leading-relaxed">
                    {isEn
                      ? 'Measures bank liquidity and reserves. Dropping to 0 ends the stage in defeat.'
                      : '反映银行流动性与储备水平，降至 0 即判失败。'}
                  </p>
                </div>

                <div className="ed-howto-col">
                  <div className="flex items-center gap-1.5 font-bold text-sm text-[#E39B71]">
                    <Factory className="w-4 h-4 shrink-0" />
                    <span>{isEn ? 'Real Output (RO)' : '实体产出（RO）'}</span>
                  </div>
                  <p className="text-xs text-[#A8B8B6] mt-1.5 leading-relaxed">
                    {isEn
                      ? 'Measures production and employment. Dropping to 0 ends the stage in defeat.'
                      : '反映生产与就业水平，降至 0 即判失败。'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-bold py-1 border-b border-[#c5a672]/20">
                <span className="text-[#c5a672] tracking-[0.14em] uppercase">
                  {isEn ? 'Indicator Alert Scale' : '指标警戒色阶'}
                </span>
                {[
                  [51, 100],
                  [31, 50],
                  [11, 30],
                  [0, 10],
                ].map(([lo, hi], i) => (
                  <span key={lo} className="font-num" style={{ color: vitalColor(hi) }}>
                    {(isEn ? ['Blue', 'Green', 'Yellow', 'Red'] : ['蓝', '绿', '黄', '红'])[i]}{' '}
                    {lo}–{hi}
                  </span>
                ))}
              </div>

              <div className="space-y-2 text-sm border-l-2 border-[#8e1b16] pl-4 py-1 bg-[#0a1515]/65">
                <div className="font-bold text-[#dfca9e] tracking-[0.12em]">
                  {isEn ? 'CORE RULES' : '核心规程'}
                </div>
                <p className="text-[#ced8d5]">
                  {isEn
                    ? '• Start each turn with 1 Unit Action and 3 Policy Actions. Clearing an enemy card restores 1 Policy Action, up to 3.'
                    : '· 每回合初始为 1 次机构行动与 3 次政策行动。每清除 1 张敌方牌可恢复 1 次政策行动，上限 3 次。'}
                </p>
                <p className="text-[#ced8d5]">
                  {isEn
                    ? '• Victory & Defeat: Keep all 3 indicators above 0, and keep Crisis Pressure at or below the Collapse Threshold by the end of Turn 3.'
                    : '· 胜负判定：全程保持三项指标大于 0，且第 3 回合结束时危机压力不超过失控红线即可通过。'}
                </p>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setHowToOpen(false)}
                  className="ed-wax-cta py-2 px-6 min-h-[40px] text-sm tracking-[0.16em]"
                >
                  <span className={isEn ? 'font-times uppercase' : 'font-songti'}>
                    {isEn ? 'Close Manual' : '关闭说明'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
