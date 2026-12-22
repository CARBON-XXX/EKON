import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Volume2,
  Volume1,
  VolumeX,
  Lock,
  Sparkles,
  Flame,
  Shield,
  Factory,
  Clock,
  AlertTriangle,
  Settings,
} from 'lucide-react';
import type { CountryId, CardDef, CatalogCardId, LanguageMode, StageNumber } from '../engine/types';
import { CARD_CATALOG } from '../engine/cards';
import {
  ARGENTINA_SCENARIO,
  COUNTRY_SCENARIOS,
  getStageBannedCardTooltips,
  getStageSignatureCardTooltips,
  type ScenarioCardTooltipMeta,
} from '../data/scenarios';
import type { AudioMode } from '../audio/AudioDirector';
import './editorialShell.css';

export interface CountrySelectViewProps {
  lang: LanguageMode;
  audioMode: AudioMode;
  onToggleLang: () => void;
  onCycleAudio: () => void;
  onOpenSettings: () => void;
  onBack: () => void;
  initialCountry: CountryId;
  onLaunchScenario: (stage: StageNumber, country: CountryId) => void;
}

/**
 * Crisp 3:2 Proportional Argentina National Flag SVG (celeste / white / celeste + 16-ray Sun of May)
 */
const ArgentinaFlagSVG: React.FC<{ className?: string }> = ({
  className = 'w-[54px] h-[36px]',
}) => (
  <svg
    viewBox="0 0 90 60"
    className={`${className} rounded-[1px] border border-[#c5a672]/65 shadow-sm shrink-0`}
    role="img"
    aria-label="Flag of Argentina"
    data-testid="argentina-flag-svg"
  >
    <rect x="0" y="0" width="90" height="20" fill="#74ACDF" />
    <rect x="0" y="20" width="90" height="20" fill="#FFFFFF" />
    <rect x="0" y="40" width="90" height="20" fill="#74ACDF" />
    <g transform="translate(45, 30)">
      {Array.from({ length: 16 }).map((_, i) => {
        const angle = (i * 360) / 16;
        const len = i % 2 === 0 ? 8.2 : 6.4;
        return (
          <line
            key={i}
            x1="0"
            y1="-4.6"
            x2="0"
            y2={-len}
            stroke="#C98A1C"
            strokeWidth={i % 2 === 0 ? 1.15 : 0.85}
            strokeLinecap="round"
            transform={`rotate(${angle})`}
          />
        );
      })}
      <circle cx="0" cy="0" r="4.5" fill="#F4B93B" stroke="#9E6B15" strokeWidth="0.9" />
      <circle cx="-1.3" cy="-0.8" r="0.55" fill="#8A5810" />
      <circle cx="1.3" cy="-0.8" r="0.55" fill="#8A5810" />
      <path d="M-1.4,1.3 Q0,2.3 1.4,1.3" fill="none" stroke="#8A5810" strokeWidth="0.65" />
    </g>
  </svg>
);

function formatCardCost(card: CardDef, isEn: boolean): string {
  const entries = Object.entries(card.cost).filter(([, v]) => (v ?? 0) > 0);
  if (entries.length === 0) return isEn ? 'No Cost' : '无费用';
  return entries
    .map(([k, v]) => {
      const zhName = k === 'CT' ? '通胀控制' : k === 'FS' ? '金融稳定' : '实体产出';
      return isEn ? `-${v} ${k}` : `${zhName}（${k}）-${v}`;
    })
    .join(' · ');
}

function CountryFlag({ id }: { id: CountryId }) {
  if (id === 'argentina') return <ArgentinaFlagSVG />;
  return (
    <svg
      viewBox="0 0 90 60"
      className="w-[54px] h-[36px] rounded-[1px] border border-[#c5a672]/65 shrink-0"
      aria-hidden="true"
      data-testid={`${id}-flag-svg`}
    >
      {id === 'germany' ? (
        <>
          <rect width="90" height="20" fill="#161616" />
          <rect y="20" width="90" height="20" fill="#da211b" />
          <rect y="40" width="90" height="20" fill="#ffce00" />
        </>
      ) : (
        <>
          {['#118944', '#ffcf21', '#d62122', '#161616', '#d62122', '#ffcf21', '#118944'].map(
            (fill, i) => (
              <rect key={i} width="90" height="9" y={(60 * i) / 7} fill={fill} />
            ),
          )}
          <path fill="white" stroke="#171717" strokeWidth="2" d="M-1 -1L39 30L-1 61Z" />
          <path
            fill="#d62229"
            d="M14 16L17 25L27 25L19 31L22 41L14 35L6 41L9 31L1 25L11 25Z"
          />
          <path
            fill="#ffd321"
            stroke="#473522"
            strokeWidth=".65"
            d="M7 24L12 22L14 23L15 27L24 33L19 33L18 39L10 39L10 33L12 32L10 25Z"
          />
        </>
      )}
    </svg>
  );
}

export const CountrySelectView: React.FC<CountrySelectViewProps> = ({
  lang,
  audioMode,
  onToggleLang,
  onCycleAudio,
  onOpenSettings,
  onBack,
  initialCountry,
  onLaunchScenario,
}) => {
  const isEn = lang === 'en';
  const [selectedCountryId, setSelectedCountryId] = useState<CountryId>(initialCountry);
  const [selectedStage, setSelectedStage] = useState<StageNumber>(1);
  const [artFallback, setArtFallback] = useState<boolean>(false);
  const [hoveredCardTooltip, setHoveredCardTooltip] = useState<ScenarioCardTooltipMeta | null>(
    null,
  );

  const selectedCountry =
    COUNTRY_SCENARIOS.find((c) => c.id === selectedCountryId) ?? ARGENTINA_SCENARIO;
  const isSelectedPlayable = selectedCountry.status === 'playable';

  const activeStageMeta = isSelectedPlayable
    ? selectedCountry.stages?.find((s) => s.stage === selectedStage) ?? selectedCountry.stages?.[0]
    : null;

  const signatureTooltips: ScenarioCardTooltipMeta[] = isSelectedPlayable
    ? getStageSignatureCardTooltips(selectedStage, selectedCountryId)
    : [];
  const bannedTooltips: ScenarioCardTooltipMeta[] = isSelectedPlayable
    ? getStageBannedCardTooltips(selectedStage, selectedCountryId)
    : [];

  const superEvent = selectedCountry.superEvent;
  const superEventArt = superEvent
    ? artFallback
      ? superEvent.fallbackArtPath
      : superEvent.artPath
    : './assets/art/super_event_argentina.webp';

  const AudioIcon =
    audioMode === 'FULL' ? Volume2 : audioMode === 'TABLETOP' ? Volume1 : VolumeX;

  const renderFallbackTooltip = (
    cid: CatalogCardId,
    kind: 'signature' | 'banned',
    banReasonZh?: string,
    banReasonEn?: string,
  ): ScenarioCardTooltipMeta | null => {
    const card = CARD_CATALOG[cid];
    if (!card) return null;
    return { cardId: cid, card, kind, banReasonZh, banReasonEn };
  };

  return (
    <div
      className="fixed inset-0 z-30 ed-editorial-surface ed-country-shell flex flex-col overflow-hidden archival-scroll"
      data-testid="country-select-view"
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
            <button
              type="button"
              onClick={onBack}
              data-testid="country-back-btn"
              className="ed-folio-link font-songti font-bold pl-0"
            >
              <ArrowLeft size={14} className="ed-folio-link-icon" />
              <span>{isEn ? 'Main Menu' : '主界面'}</span>
            </button>

            <span className="ed-pipe" aria-hidden="true" />
            <span className="ed-folio-crimson-bar" aria-hidden="true" />

            <div className="flex items-baseline gap-2.5 min-w-0">
              <span className="font-times font-bold tracking-[0.22em] text-sm text-[#c5a672] shrink-0">
                EKON
              </span>
              <h1
                className={`${
                  isEn
                    ? 'font-times tracking-[0.12em] uppercase'
                    : 'font-songti tracking-[0.16em]'
                } text-base sm:text-lg font-bold text-[#f3ede0] leading-none truncate`}
              >
                {isEn ? 'Historical Simulation' : '史实模拟'}
              </h1>
              <span className="hidden xl:inline font-times text-[11px] tracking-[0.22em] uppercase text-[#8ea09c]">
                · 1914–2019 ARCHIVES
              </span>
            </div>
          </div>

          <div className="ed-folio-tools">
            <button
              type="button"
              onClick={onToggleLang}
              data-testid="country-toggle-lang"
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
              data-testid="country-toggle-audio"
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
              data-testid="country-btn-settings"
              title={isEn ? 'Settings' : '系统设置'}
              aria-label={isEn ? 'Settings' : '系统设置'}
              className="ed-folio-link font-songti font-bold"
            >
              <Settings size={14} className="ed-folio-link-icon" />
              <span className="hidden sm:inline">{isEn ? 'Settings' : '设置'}</span>
            </button>
          </div>
        </header>

        {/* 2. Open Historical Dossier Spread */}
        <main className="ed-dossier-spread">
          {/* LEFT SPINE: Vertical Loose-Leaf Dossier Index */}
          <aside
            className="ed-spine-col"
            aria-label={isEn ? 'Country List' : '国家列表'}
            data-testid="country-list"
          >
            <div className="ed-spine-head">
              <span
                className={`${
                  isEn ? 'font-times tracking-[0.2em] uppercase' : 'font-songti tracking-[0.18em]'
                } text-[11px] font-bold text-[#c5a672]`}
              >
                {isEn ? 'DOSSIER SPINE · NATIONS' : '活页卷宗 · 国家索引'}
              </span>
              <span className="font-times text-[11px] tracking-[0.18em] text-[#8ea09c] font-num">
                01–03
              </span>
            </div>

            <div className="ed-spine-list">
              {COUNTRY_SCENARIOS.map((country, idx) => {
                const isSelected = selectedCountry.id === country.id;
                const label = isEn ? 'en' : 'zh';
                const fileNo = String(idx + 1).padStart(2, '0');
                return (
                  <button
                    key={country.id}
                    type="button"
                    onClick={() => {
                      setSelectedCountryId(country.id);
                      setSelectedStage(1);
                      setArtFallback(false);
                      setHoveredCardTooltip(null);
                    }}
                    aria-pressed={isSelected}
                    data-testid={`country-card-${country.id}`}
                    data-selected={isSelected ? 'true' : 'false'}
                    className="ed-spine-tab"
                  >
                    <div className="ed-spine-meta">
                      <span>
                        {fileNo} · {country.code}
                      </span>
                      <span className="text-[#dfca9e] font-bold">{country.eraRange}</span>
                    </div>

                    <div className="ed-spine-main">
                      <span
                        data-testid={`country-red-arrow-${country.id}`}
                        className={`text-sm leading-none font-bold shrink-0 transition-opacity duration-200 ${
                          isSelected ? 'text-[#d1382f] opacity-100' : 'text-[#d1382f] opacity-0'
                        }`}
                        aria-hidden="true"
                      >
                        ▶
                      </span>

                      <CountryFlag id={country.id} />

                      <div className="flex-1 min-w-0">
                        <div
                          className={`${
                            isEn ? 'font-times tracking-[0.04em]' : 'font-songti tracking-[0.1em]'
                          } text-lg xl:text-xl font-bold text-[#f4eee1] leading-tight truncate`}
                        >
                          {country.id === 'argentina'
                            ? isEn
                              ? 'Argentina'
                              : '阿根廷'
                            : country.name[label]}
                        </div>
                        <div
                          className={`${
                            isEn ? 'font-times' : 'font-songti'
                          } text-xs text-[#b7c4c1] mt-0.5 truncate`}
                        >
                          {country.superEvent?.subtitle[label]}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className={`${isEn ? 'font-times' : 'font-songti'} ed-spine-foot`}>
              {isEn
                ? 'Hover any listed card on the right to inspect notes.'
                : '悬停右侧卡牌批注可即时预览详卡与禁用缘由。'}
            </div>
          </aside>

          {/* RIGHT SHEET: Unfolded Copperplate Periodical & Newspaper Ledger */}
          <section className="ed-dossier-sheet">
            {isSelectedPlayable && superEvent && activeStageMeta ? (
              <>
                {/* A. Borderless Full-Width Copperplate Engraving Banner */}
                <div
                  className="ed-engraving-banner ed-dossier-swap"
                  key={selectedCountry.id}
                  data-testid="super-event-panel"
                >
                  <img
                    src={superEventArt}
                    alt={isEn ? superEvent.title.en : superEvent.title.zh}
                    onError={() => setArtFallback(true)}
                    className="ekon-newsprint-ink absolute inset-0 w-full h-full object-cover object-center"
                  />

                  {/* Deep Broadsheet Ink Vignette */}
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(0deg, rgba(10,12,11,0.96) 0%, rgba(10,12,11,0.28) 54%, rgba(10,12,11,0.82) 100%), linear-gradient(90deg, rgba(10,12,11,0.68) 0%, transparent 65%)',
                    }}
                  />

                  {/* Delicate Inner Copperplate Registration Border */}
                  <div className="pointer-events-none absolute inset-2.5 border border-[#e6e0d2]/25" />

                  {/* Broadsheet Country / Era Masthead */}
                  <div className="relative z-10 px-6 pt-4 flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <div className="font-times text-[11px] tracking-[0.26em] uppercase text-[#d8d2c5]">
                        {isEn ? selectedCountry.regionLabel.en : selectedCountry.regionLabel.zh}
                      </div>
                      <h2
                        className={`${
                          isEn
                            ? 'font-times tracking-[0.08em] uppercase'
                            : 'font-songti tracking-[0.12em]'
                        } text-2xl xl:text-[1.95rem] font-bold text-[#f7f3ea] mt-0.5 leading-tight drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]`}
                      >
                        {isEn ? superEvent.title.en : superEvent.title.zh}
                      </h2>
                    </div>

                    <span className="font-times font-bold text-xs sm:text-sm text-[#e0dacd] tracking-[0.16em] border-b border-[#e0dacd]/35 pb-0.5">
                      {isEn ? superEvent.subtitle.en : superEvent.subtitle.zh}
                    </span>
                  </div>

                  {/* Historical Epigraph Quote */}
                  <div className="relative z-10 mt-auto px-6 pt-6 pb-3.5 bg-gradient-to-t from-black/95 via-black/62 to-transparent">
                    <blockquote
                      className={`${
                        isEn ? 'font-times italic' : 'font-songti'
                      } max-w-3xl text-[15px] xl:text-[17px] text-[#faf7f0] leading-snug drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]`}
                    >
                      {isEn ? superEvent.quote.en : superEvent.quote.zh}
                    </blockquote>
                    <div className="mt-1 font-times text-xs text-[#ded9ce] drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
                      {isEn ? superEvent.quoteAttribution.en : superEvent.quoteAttribution.zh}
                    </div>
                  </div>
                </div>

                {/* Double Print Rule */}
                <div className="ed-broadsheet-rule" aria-hidden="true" />

                {/* B. Double-Rule Newspaper Ledger + Hover Card Preview + Vermilion CTA */}
                <div
                  className="ed-ledger-panel ed-dossier-swap"
                  key={selectedCountry.id + selectedStage}
                  data-testid="scenario-detail-card"
                >
                  {/* Floating Hover Card Preview Popover */}
                  {hoveredCardTooltip && (
                    <div
                      data-testid={
                        hoveredCardTooltip.kind === 'banned'
                          ? 'banned-card-tooltip'
                          : 'signature-card-tooltip'
                      }
                      className="ed-card-popover"
                    >
                      <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#c5a672]/30">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-songti font-bold text-base text-[#f5efe2]">
                              {isEn
                                ? hoveredCardTooltip.card.name.en
                                : hoveredCardTooltip.card.name.zh}
                            </span>
                            <span className="px-1.5 py-0.5 border border-[#c5a672]/40 bg-[#142524] font-songti text-[11px] font-bold text-[#d5bd90]">
                              {isEn
                                ? hoveredCardTooltip.card.typeLabel.en
                                : hoveredCardTooltip.card.typeLabel.zh}
                            </span>
                          </div>
                          <div className="font-times text-xs text-[#9eb2ae] mt-0.5">
                            {formatCardCost(hoveredCardTooltip.card, isEn)}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 text-[11px] font-songti font-bold shrink-0 tracking-[0.08em] ${
                            hoveredCardTooltip.kind === 'banned'
                              ? 'bg-[#8e1b16] text-[#fbf5e8]'
                              : 'bg-[#1f3a38] text-[#efe9dc] border border-[#c5a672]/45'
                          }`}
                        >
                          {hoveredCardTooltip.kind === 'banned'
                            ? isEn
                              ? 'RESTRICTED'
                              : '阶段禁用'
                            : isEn
                              ? 'KEY CARD'
                              : '主要卡牌'}
                        </span>
                      </div>

                      <ul className="mt-2 space-y-1 text-[13.5px] font-songti font-bold text-[#efe9dc]">
                        {(isEn
                          ? hoveredCardTooltip.card.effectLinesEn?.length
                            ? hoveredCardTooltip.card.effectLinesEn
                            : hoveredCardTooltip.card.effectSummary.en.split('\n')
                          : hoveredCardTooltip.card.effectLinesZh?.length
                            ? hoveredCardTooltip.card.effectLinesZh
                            : hoveredCardTooltip.card.effectSummary.zh.split('\n')
                        ).map((line, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="text-[#c5a672] shrink-0">·</span>
                            <span className="font-num">{line}</span>
                          </li>
                        ))}
                      </ul>

                      <p className="mt-2 pt-2 border-t border-[#c5a672]/20 text-xs font-kaiti text-[#c8d2cf] leading-relaxed">
                        {isEn
                          ? hoveredCardTooltip.card.historyNote.en
                          : hoveredCardTooltip.card.historyNote.zh}
                      </p>

                      {hoveredCardTooltip.kind === 'banned' && (
                        <div className="mt-2.5 px-2.5 py-1.5 bg-[#2a1211] border-l-2 border-[#8e1b16] text-xs font-songti text-[#f4dbd7] leading-snug">
                          <strong className="font-bold text-[#f7f0e2]">
                            {isEn ? 'Restriction Reason: ' : '禁用原因：'}
                          </strong>
                          {isEn
                            ? (
                                hoveredCardTooltip.banReasonEn ?? activeStageMeta.lockNote.en
                              ).replace(
                                /^(Restriction Reason|Restriction|Ban Reason|Banned)\s*[:：]\s*/i,
                                '',
                              )
                            : (
                                hoveredCardTooltip.banReasonZh ?? activeStageMeta.lockNote.zh
                              ).replace(/^(禁用原因|锁定原因)\s*[:：]\s*/, '')}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Row 1: Phase Sheet Tabs + Inline Crisis Telemetry */}
                  <div className="ed-phase-bar">
                    <div className="ed-phase-tabs">
                      {selectedCountry.stages?.map((st) => {
                        const active = st.stage === selectedStage;
                        return (
                          <button
                            key={st.stage}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              setSelectedStage(st.stage);
                              setHoveredCardTooltip(null);
                            }}
                            data-testid={`stage-select-${st.stage}`}
                            className={`ed-phase-tab ${isEn ? 'font-times' : 'font-songti'} ${
                              active ? 'ed-phase-tab-active' : ''
                            }`}
                          >
                            {isEn
                              ? `Stage ${st.stage} (${st.period})`
                              : `第${st.stage === 1 ? '一' : '二'}阶段（${st.period}）`}
                          </button>
                        );
                      })}
                    </div>

                    <div className={`ed-telemetry-strip ${isEn ? 'font-times' : 'font-songti'}`}>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#c5a672] shrink-0" />
                        <span>
                          {isEn ? activeStageMeta.duration.en : activeStageMeta.duration.zh}
                        </span>
                      </span>
                      <span className="ed-telemetry-sep" aria-hidden="true" />
                      <span className="inline-flex items-center gap-1.5 text-[#f2d4cf]">
                        <AlertTriangle className="w-3.5 h-3.5 text-[#dc564c] shrink-0" />
                        <span>
                          {isEn
                            ? `Pressure ${activeStageMeta.bossStartP} · Contain ≤${activeStageMeta.bossTargetP} · Collapse >${activeStageMeta.bossMaxControlP}`
                            : `危机压力 ${activeStageMeta.bossStartP} · 化解 ≤${activeStageMeta.bossTargetP} · 失控 >${activeStageMeta.bossMaxControlP}`}
                        </span>
                      </span>
                    </div>
                  </div>

                  {/* Row 2: 3-Column Double-Rule Newspaper Ledger */}
                  <div className="ed-ledger-grid">
                    {/* Column 1: 3 Initial Vital Metrics Ledger */}
                    <div className="ed-ledger-col">
                      <div
                        className={`ed-ledger-heading text-[#c5a672] ${
                          isEn ? 'font-times' : 'font-songti'
                        }`}
                      >
                        <span>{isEn ? 'Initial Vital Ledger' : '初始三项指标'}</span>
                      </div>
                      <div className="ed-vitals-row">
                        <div className="ed-vital-cell">
                          <Flame className="w-3.5 h-3.5 text-[#d4aa67] mx-auto" />
                          <div
                            className={`${
                              isEn ? 'font-times' : 'font-songti'
                            } text-[11px] text-[#aebdb9] mt-0.5 whitespace-nowrap`}
                          >
                            {isEn ? 'Inflation' : '通胀控制'}
                          </div>
                          <div className="text-xl font-num font-bold text-[#f3ede0] leading-tight mt-0.5">
                            {activeStageMeta.startingStats.CT}
                          </div>
                        </div>

                        <div className="ed-vital-cell">
                          <Shield className="w-3.5 h-3.5 text-[#7ab1dc] mx-auto" />
                          <div
                            className={`${
                              isEn ? 'font-times' : 'font-songti'
                            } text-[11px] text-[#aebdb9] mt-0.5 whitespace-nowrap`}
                          >
                            {isEn ? 'Stability' : '金融稳定'}
                          </div>
                          <div className="text-xl font-num font-bold text-[#f3ede0] leading-tight mt-0.5">
                            {activeStageMeta.startingStats.FS}
                          </div>
                        </div>

                        <div className="ed-vital-cell">
                          <Factory className="w-3.5 h-3.5 text-[#d88f67] mx-auto" />
                          <div
                            className={`${
                              isEn ? 'font-times' : 'font-songti'
                            } text-[11px] text-[#aebdb9] mt-0.5 whitespace-nowrap`}
                          >
                            {isEn ? 'Output' : '实体产出'}
                          </div>
                          <div className="text-xl font-num font-bold text-[#f3ede0] leading-tight mt-0.5">
                            {activeStageMeta.startingStats.RO}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Column 2: Key Cards Annotation List */}
                    <div className="ed-ledger-col">
                      <div
                        className={`ed-ledger-heading text-[#c5a672] ${
                          isEn ? 'font-times' : 'font-songti'
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span>{isEn ? 'Key Cards' : '主要卡牌'}</span>
                      </div>
                      <div className="ed-annot-list">
                        {(signatureTooltips.length > 0
                          ? signatureTooltips
                          : activeStageMeta.signatureCardIds
                              .map((cid) => renderFallbackTooltip(cid, 'signature'))
                              .filter((x): x is ScenarioCardTooltipMeta => x !== null)
                        ).map((meta) => (
                          <button
                            key={meta.cardId}
                            type="button"
                            data-testid={`signature-card-pill-${meta.cardId}`}
                            onMouseEnter={() => setHoveredCardTooltip(meta)}
                            onMouseLeave={() => setHoveredCardTooltip(null)}
                            onFocus={() => setHoveredCardTooltip(meta)}
                            onBlur={() => setHoveredCardTooltip(null)}
                            className={`ed-annot-key ${isEn ? 'font-times' : 'font-songti'}`}
                          >
                            <span>{isEn ? meta.card.name.en : meta.card.name.zh}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Column 3: Restricted Cards Annotation List */}
                    <div className="ed-ledger-col">
                      <div
                        className={`ed-ledger-heading text-[#df7a72] ${
                          isEn ? 'font-times' : 'font-songti'
                        }`}
                      >
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>{isEn ? 'Restricted Cards' : '禁用卡牌'}</span>
                      </div>
                      <div className="ed-annot-list">
                        {(bannedTooltips.length > 0
                          ? bannedTooltips
                          : activeStageMeta.bannedOrLockedCardIds
                              .map((cid) =>
                                renderFallbackTooltip(
                                  cid,
                                  'banned',
                                  activeStageMeta.lockNote.zh,
                                  activeStageMeta.lockNote.en,
                                ),
                              )
                              .filter((x): x is ScenarioCardTooltipMeta => x !== null)
                        ).map((meta) => (
                          <button
                            key={meta.cardId}
                            type="button"
                            data-testid={`banned-card-pill-${meta.cardId}`}
                            onMouseEnter={() => setHoveredCardTooltip(meta)}
                            onMouseLeave={() => setHoveredCardTooltip(null)}
                            onFocus={() => setHoveredCardTooltip(meta)}
                            onBlur={() => setHoveredCardTooltip(null)}
                            className={`ed-annot-ban ${isEn ? 'font-times' : 'font-songti'}`}
                          >
                            <Lock className="w-3 h-3 text-[#df635a] shrink-0" />
                            <span>{isEn ? meta.card.name.en : meta.card.name.zh}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Row 3: Stage Brief + Anchored Bottom-Right Vermilion Wax-Seal CTA */}
                  <div className="ed-ledger-footer">
                    <div className="min-w-0 flex-1">
                      <div
                        className={`${
                          isEn ? 'font-times tracking-[0.04em]' : 'font-songti tracking-[0.08em]'
                        } text-base font-bold text-[#f3ede0] leading-tight truncate`}
                      >
                        {isEn ? activeStageMeta.title.en : activeStageMeta.title.zh}
                      </div>
                      <div
                        className={`${
                          isEn ? 'font-times' : 'font-songti'
                        } text-xs sm:text-[13px] text-[#9fb2ae] mt-0.5 truncate`}
                      >
                        {isEn
                          ? `Primary Crisis: ${activeStageMeta.bossName.en}`
                          : `主要危机：${activeStageMeta.bossName.zh}`}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onLaunchScenario(selectedStage, selectedCountry.id)}
                      data-testid="country-start-btn"
                      className="ed-wax-cta shrink-0 min-w-[196px]"
                    >
                      <span className="ed-wax-seal-dot" aria-hidden="true" />
                      <span
                        className={`${
                          isEn
                            ? 'font-times tracking-[0.16em] uppercase text-base'
                            : 'font-songti tracking-[0.2em] text-lg'
                        } font-bold`}
                      >
                        {isEn ? 'Begin' : '开始推演'}
                      </span>
                      <ArrowRight size={18} className="ed-wax-arrow" />
                    </button>
                  </div>
                </div>
              </>
            ) : null}
          </section>
        </main>
      </div>
    </div>
  );
};
