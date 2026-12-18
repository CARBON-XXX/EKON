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
  Archive,
  Settings,
} from 'lucide-react';
import type { CardDef, CatalogCardId, LanguageMode, StageNumber } from '../engine/types';
import { CARD_CATALOG } from '../engine/cards';
import {
  ARGENTINA_SCENARIO,
  COUNTRY_SCENARIOS,
  getStageBannedCardTooltips,
  getStageSignatureCardTooltips,
  type ScenarioCardTooltipMeta,
} from '../data/scenarios';
import type { AudioMode } from '../audio/AudioDirector';

export interface CountrySelectViewProps {
  lang: LanguageMode;
  audioMode: AudioMode;
  onToggleLang: () => void;
  onCycleAudio: () => void;
  onOpenSettings: () => void;
  onBack: () => void;
  onLaunchScenario: (stage: StageNumber) => void;
}

/**
 * Crisp 3:2 Proportional Argentina National Flag SVG (celeste / white / celeste + 16-ray Sun of May)
 */
const ArgentinaFlagSVG: React.FC<{ className?: string }> = ({ className = 'w-[66px] h-[44px]' }) => (
  <svg
    viewBox="0 0 90 60"
    className={`${className} rounded-[2px] border border-[#9A7D52]/65 shadow-sm shrink-0`}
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
  if (entries.length === 0) return isEn ? 'No Cost' : '无国力消耗';
  return entries
    .map(([k, v]) => {
      const zhName = k === 'CT' ? '通胀控制' : k === 'FS' ? '金融稳定' : '实体产出';
      return isEn ? `-${v} ${k}` : `${zhName}（${k}）-${v}`;
    })
    .join(' · ');
}

/**
 * V3.4 EKON Level-2 Country Dossiers:
 * - Solid matte Vault Emerald / Prussian-Blue backdrop (ZERO live 3D, ZERO glassmorphism)
 * - Authentic monochrome B&W broadsheet newspaper ink engraving Super Event frame
 * - Proper 3:2 Argentina flag + all 4 country slots clickable with smooth horizontal slide-out
 * - Rich hover/focus tooltips on EVERY Signature Card & Banned Card (title, type, cost, effects, causal history, ban reason)
 * - Adjective-free archival titles, zero cryptic jargon, 100% fits inside 1280x720 with zero scrollbar
 */
export const CountrySelectView: React.FC<CountrySelectViewProps> = ({
  lang,
  audioMode,
  onToggleLang,
  onCycleAudio,
  onOpenSettings,
  onBack,
  onLaunchScenario,
}) => {
  const isEn = lang === 'en';
  const [selectedCountryId, setSelectedCountryId] = useState<string>(ARGENTINA_SCENARIO.id);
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
    ? getStageSignatureCardTooltips(selectedStage)
    : [];
  const bannedTooltips: ScenarioCardTooltipMeta[] = isSelectedPlayable
    ? getStageBannedCardTooltips(selectedStage)
    : [];

  const superEvent = selectedCountry.superEvent;
  const superEventArt = superEvent
    ? artFallback
      ? superEvent.fallbackArtPath
      : superEvent.artPath
    : './assets/art/super_event_argentina.webp';

  const AudioIcon = audioMode === 'FULL' ? Volume2 : audioMode === 'TABLETOP' ? Volume1 : VolumeX;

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
      className="fixed inset-0 z-30 ekon-editorial-bg flex flex-col p-3 sm:p-4 lg:px-8 lg:py-4 lg:h-screen lg:overflow-hidden overflow-y-auto archival-scroll"
      data-testid="country-select-view"
    >
      {/* Top Minimal Vault Header (Adjective-free titles!) */}
      <header className="w-full max-w-[1400px] mx-auto flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-[#25383A] shrink-0">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={onBack}
            data-testid="country-back-btn"
            className="ekon-btn px-3.5 py-1.5 rounded bg-[#132224] hover:bg-[#1B3034] border border-[#2C4447] hover:border-[#9A7D52] text-[#EFE9DC] text-sm sm:text-base font-songti font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-[#9A7D52]" />
            <span>{isEn ? 'Main Menu' : '主界面'}</span>
          </button>

          <div className="flex items-baseline gap-3">
            <span className="font-times font-bold tracking-[0.2em] text-lg sm:text-xl text-[#B5986A]">
              EKON
            </span>
            <h1
              className={`${
                isEn ? 'font-times tracking-[0.1em] uppercase' : 'font-songti tracking-[0.14em]'
              } text-xl sm:text-2xl font-bold text-[#EFE9DC] leading-none`}
            >
              {isEn ? 'Nation Dossiers' : '国家剧本档案'}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Non-Jelly Segmented Language Control */}
          <button
            type="button"
            onClick={onToggleLang}
            data-testid="country-toggle-lang"
            className="ekon-btn-subtle relative p-0.5 rounded bg-[#0D171A] border border-[#2C4447] grid grid-cols-2 w-[92px] shrink-0 cursor-pointer"
          >
            <span
              aria-hidden="true"
              className="absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-sm bg-[#EFE9DC] transition-transform duration-200 ease-out"
              style={{ transform: isEn ? 'translateX(100%)' : 'translateX(0%)' }}
            />
            <span
              className={`relative z-10 py-1 text-center font-songti font-bold text-xs whitespace-nowrap ${
                !isEn ? 'text-[#0E1A18]' : 'text-[#A6B8B6]'
              }`}
            >
              中文
            </span>
            <span
              className={`relative z-10 py-1 text-center font-times font-bold text-xs whitespace-nowrap ${
                isEn ? 'text-[#0E1A18]' : 'text-[#A6B8B6]'
              }`}
            >
              EN
            </span>
          </button>

          <button
            type="button"
            onClick={onCycleAudio}
            data-testid="country-toggle-audio"
            className="ekon-btn px-3 py-1.5 rounded bg-[#132224] hover:bg-[#1B3034] border border-[#2C4447] hover:border-[#9A7D52] text-[#EFE9DC] text-xs sm:text-sm font-times font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <AudioIcon
              className={`w-4 h-4 ${audioMode === 'MUTE' ? 'text-[#C83D34]' : 'text-[#9A7D52]'}`}
            />
            <span>{audioMode}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            data-testid="country-btn-settings"
            title={isEn ? 'Settings' : '系统设置'}
            aria-label={isEn ? 'Settings' : '系统设置'}
            className="ekon-btn px-3 py-1.5 rounded bg-[#132224] hover:bg-[#1B3034] border border-[#2C4447] hover:border-[#9A7D52] text-[#EFE9DC] text-xs sm:text-sm font-songti font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Settings className="w-4 h-4 text-[#B5986A]" />
            <span className="hidden sm:inline">{isEn ? 'Settings' : '设置'}</span>
          </button>
        </div>
      </header>

      {/* Main 2-Column Layout — 100% Fit Inside 1280x720 */}
      <main className="w-full max-w-[1400px] mx-auto flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-5 pt-3">
        {/* LEFT COLUMN: 4 Selectable Country Cards with Smooth Horizontal Slide-Out */}
        <aside
          className="lg:col-span-4 flex flex-col gap-2.5 pr-4 min-h-0"
          aria-label={isEn ? 'Country List' : '国家列表'}
          data-testid="country-list"
        >
          {COUNTRY_SCENARIOS.map((country, idx) => {
            const isPlayable = country.status === 'playable';
            const isSelected = selectedCountry.id === country.id;
            const testId = isPlayable
              ? `country-card-${country.id}`
              : `country-slot-empty-${idx + 1}`;

            return (
              <button
                key={country.id}
                type="button"
                onClick={() => {
                  setSelectedCountryId(country.id);
                  setHoveredCardTooltip(null);
                }}
                data-testid={testId}
                data-selected={isSelected ? 'true' : 'false'}
                className={`ekon-btn-subtle relative text-left rounded px-4 py-3 transition-all duration-300 ease-out cursor-pointer flex items-center gap-3 ${
                  isPlayable ? 'flex-[1.25] min-h-[112px]' : 'flex-1 min-h-[82px]'
                } ${
                  isSelected
                    ? 'translate-x-4 bg-[#17292C] border border-[#9A7D52] border-l-4 border-l-[#8E1B16] shadow-[0_10px_28px_rgba(0,0,0,0.62)]'
                    : isPlayable
                      ? 'translate-x-0 bg-[#122022] border border-[#263B3E] hover:border-[#7B6544] hover:translate-x-1.5'
                      : 'translate-x-0 bg-[#0F1B1E] border border-dashed border-[#263B3E] hover:border-[#7B6544] hover:translate-x-1.5 opacity-82 hover:opacity-100'
                }`}
              >
                <span
                  data-testid={`country-red-arrow-${country.id}`}
                  className={`text-xl leading-none font-bold shrink-0 transition-all duration-300 ${
                    isSelected
                      ? 'text-[#C82820] opacity-100 translate-x-0'
                      : 'text-[#C82820] opacity-0 -translate-x-1.5'
                  }`}
                  aria-hidden="true"
                >
                  ▶
                </span>

                {isPlayable ? (
                  <>
                    <ArgentinaFlagSVG />

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`${
                            isEn ? 'font-times' : 'font-songti'
                          } text-2xl font-bold text-[#EFE9DC] leading-tight`}
                        >
                          {isEn ? 'Argentina' : '阿根廷'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-times font-bold tracking-wider uppercase shrink-0 ${
                            isSelected
                              ? 'bg-[#8E1B16] text-[#F5EFE2]'
                              : 'bg-[#1D2F33] text-[#AAB8B6]'
                          }`}
                        >
                          {isEn ? 'READY' : '可推演'}
                        </span>
                      </div>
                      <div className="font-times font-bold text-sm text-[#B5986A] mt-0.5">
                        {country.eraRange}
                      </div>
                      <div className="text-sm font-songti text-[#CED6D4] mt-0.5 whitespace-nowrap">
                        {isEn ? country.difficultyLabel.en : country.difficultyLabel.zh}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="w-[66px] h-[44px] rounded-[2px] border border-dashed border-[#344C50] bg-[#0B1417] flex items-center justify-center shrink-0">
                      <Lock className="w-4 h-4 text-[#738A8D]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div
                        className={`${
                          isEn ? 'font-times' : 'font-songti'
                        } text-lg font-bold leading-tight ${
                          isSelected ? 'text-[#EFE9DC]' : 'text-[#9CB0B2]'
                        }`}
                      >
                        {isEn ? `Archive Slot #0${idx + 1}` : `预留国家档案 #0${idx + 1}`}
                      </div>
                      <div className="text-xs sm:text-sm font-songti text-[#7A9093] mt-0.5">
                        {isEn ? 'Coming Soon' : '档案待收录'}
                      </div>
                    </div>
                  </>
                )}
              </button>
            );
          })}
        </aside>

        {/* RIGHT COLUMN: Monochrome B&W Vintage Broadsheet Newspaper Engraving Panel + Dossier w/ Card Tooltips */}
        <section className="lg:col-span-8 flex flex-col gap-3 min-h-0 relative">
          {isSelectedPlayable && superEvent && activeStageMeta ? (
            <>
              {/* RIGHT-TOP: AUTHENTIC MONOCHROME B&W NEWSPAPER INK ENGRAVING CLIPPING */}
              <div
                className="relative rounded overflow-hidden flex flex-col justify-between min-h-[252px] lg:flex-[1.52] min-h-0 bg-[#121210] border-2 border-[#D4CFC4]/65 shadow-[0_18px_40px_rgba(0,0,0,0.72)]"
                data-testid="super-event-panel"
              >
                {/* Pure Monochrome Newsprint Ink Artwork */}
                <img
                  src={superEventArt}
                  alt={isEn ? superEvent.title.en : superEvent.title.zh}
                  onError={() => setArtFallback(true)}
                  className="ekon-newsprint-ink absolute inset-0 w-full h-full object-cover object-center"
                />
                {/* Crisp Monochrome Newspaper Ink Contrast Vignette */}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0C0C0B]/94 via-[#0C0C0B]/28 to-[#0C0C0B]/74" />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0C0C0B]/72 via-transparent to-[#0C0C0B]/46" />
                {/* Inner Double Broadsheet Column Border */}
                <div className="pointer-events-none absolute inset-2 border border-[#E6E2D8]/30" />

                {/* Clean Broadsheet Masthead Title (NO adjectives, NO super-event badge!) */}
                <div className="relative z-10 px-6 pt-4 flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <div className="font-times text-[11px] tracking-[0.28em] uppercase text-[#CFCBC0]">
                      BUENOS AIRES ARCHIVE · 1946 — 2002
                    </div>
                    <h2
                      className={`${
                        isEn ? 'font-times tracking-[0.08em] uppercase' : 'font-songti tracking-[0.1em]'
                      } text-2xl sm:text-3xl font-bold text-[#F5F2EB] mt-0.5 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]`}
                    >
                      {isEn ? superEvent.title.en : superEvent.title.zh}
                    </h2>
                  </div>
                  <span className="font-times font-bold text-xs sm:text-sm text-[#DDD9CE] tracking-[0.14em]">
                    {isEn ? superEvent.subtitle.en : superEvent.subtitle.zh}
                  </span>
                </div>

                {/* Lower Archival Quote + Crisp Monochrome Ink Press Ribbon */}
                <div className="relative z-10 mt-auto">
                  <div className="px-6 pt-8 pb-3 bg-gradient-to-t from-black/92 via-black/62 to-transparent">
                    <blockquote
                      className={`${
                        isEn ? 'font-times italic' : 'font-songti'
                      } max-w-3xl text-base sm:text-lg text-[#FAF8F2] leading-snug drop-shadow-[0_2px_10px_rgba(0,0,0,0.98)]`}
                    >
                      {isEn ? superEvent.quote.en : superEvent.quote.zh}
                    </blockquote>
                    <div className="mt-1 font-times text-xs sm:text-sm text-[#DFDBD0] drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
                      {isEn ? superEvent.quoteAttribution.en : superEvent.quoteAttribution.zh}
                    </div>
                  </div>

                  <div className="px-5 py-2 bg-[#141413] border-t-2 border-[#D4CFC4]/60 text-center">
                    <p
                      className={`${
                        isEn ? 'font-times tracking-[0.1em] uppercase' : 'font-songti tracking-[0.12em]'
                      } text-sm sm:text-base font-bold text-[#F2EFE8]`}
                    >
                      {isEn ? superEvent.tagline.en : superEvent.tagline.zh}
                    </p>
                  </div>
                </div>
              </div>

              {/* RIGHT-BOTTOM: SCENARIO DETAIL CARD + HOVER TOOLTIPS + RED START BUTTON */}
              <div
                className="relative lg:flex-1 min-h-0 rounded bg-[#122024] border border-[#283E42] p-3.5 sm:p-4 flex flex-col justify-between gap-2.5"
                data-testid="scenario-detail-card"
              >
                {/* Floating Solid-Matte Card Detail Tooltip (Signature / Banned Card Hover!) */}
                {hoveredCardTooltip && (
                  <div
                    data-testid={
                      hoveredCardTooltip.kind === 'banned'
                        ? 'banned-card-tooltip'
                        : 'signature-card-tooltip'
                    }
                    className="pointer-events-none absolute bottom-[calc(100%+10px)] right-3 z-50 w-[min(430px,calc(100vw-32px))] rounded bg-[#0E1A1C] border-2 border-[#9A7D52] p-4 text-[#EFE9DC] shadow-[0_22px_54px_rgba(0,0,0,0.92)]"
                  >
                    <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#253B3F]">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-songti font-bold text-lg text-[#F5EFE2]">
                            {isEn
                              ? hoveredCardTooltip.card.name.en
                              : hoveredCardTooltip.card.name.zh}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[#1C2F33] border border-[#3A565C] font-songti text-xs font-bold text-[#CBB286]">
                            {isEn
                              ? hoveredCardTooltip.card.typeLabel.en
                              : hoveredCardTooltip.card.typeLabel.zh}
                          </span>
                        </div>
                        <div className="font-times text-xs text-[#9BB0AD] mt-0.5">
                          {formatCardCost(hoveredCardTooltip.card, isEn)}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-songti font-bold shrink-0 ${
                          hoveredCardTooltip.kind === 'banned'
                            ? 'bg-[#8E1B16] text-[#F7F2E7]'
                            : 'bg-[#284549] text-[#EFE9DC]'
                        }`}
                      >
                        {hoveredCardTooltip.kind === 'banned'
                          ? isEn
                            ? 'LOCKED'
                            : '阶段禁用'
                          : isEn
                            ? 'SIGNATURE'
                            : '阶段特色'}
                      </span>
                    </div>

                    {/* Multi-line Card Effects */}
                    <ul className="mt-2 space-y-1 text-sm font-songti font-bold text-[#EFE9DC]">
                      {(isEn
                        ? hoveredCardTooltip.card.effectLinesEn?.length
                          ? hoveredCardTooltip.card.effectLinesEn
                          : hoveredCardTooltip.card.effectSummary.en.split('\n')
                        : hoveredCardTooltip.card.effectLinesZh?.length
                          ? hoveredCardTooltip.card.effectLinesZh
                          : hoveredCardTooltip.card.effectSummary.zh.split('\n')
                      ).map((line, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="text-[#B5986A] shrink-0">·</span>
                          <span className="font-num">{line}</span>
                        </li>
                      ))}
                    </ul>

                    {/* Causal Historical Mechanism */}
                    <p className="mt-2 pt-2 border-t border-[#223539] text-xs sm:text-[13px] font-kaiti text-[#C4CECC] leading-relaxed">
                      {isEn
                        ? hoveredCardTooltip.card.historyNote.en
                        : hoveredCardTooltip.card.historyNote.zh}
                    </p>

                    {/* Explicit Restriction Reason for Banned Cards */}
                    {hoveredCardTooltip.kind === 'banned' && (
                      <div className="mt-2.5 px-2.5 py-2 rounded bg-[#2B1211] border border-[#8E1B16] text-xs sm:text-[13px] font-songti text-[#F5DDD9] leading-snug">
                        <strong className="font-bold text-[#F5EFE2]">
                          {isEn ? 'Restriction Reason: ' : '禁用原因：'}
                        </strong>
                        {isEn
                          ? (hoveredCardTooltip.banReasonEn ?? activeStageMeta.lockNote.en).replace(
                              /^(Restriction Reason|Restriction|Ban Reason|Banned)\s*[:：]\s*/i,
                              '',
                            )
                          : (hoveredCardTooltip.banReasonZh ?? activeStageMeta.lockNote.zh).replace(
                              /^(禁用原因|锁定原因)\s*[:：]\s*/,
                              '',
                            )}
                      </div>
                    )}
                  </div>
                )}

                {/* Stage Toggle + Clear Crisis Parameters */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#223539]">
                  <div className="flex items-center gap-2">
                    {selectedCountry.stages?.map((st) => {
                      const active = st.stage === selectedStage;
                      return (
                        <button
                          key={st.stage}
                          type="button"
                          onClick={() => {
                            setSelectedStage(st.stage);
                            setHoveredCardTooltip(null);
                          }}
                          data-testid={`stage-select-${st.stage}`}
                          className={`ekon-btn px-3.5 py-1.5 rounded font-songti font-bold text-sm border cursor-pointer ${
                            active
                              ? 'bg-[#EFE9DC] text-[#0E1A18] border-[#EFE9DC]'
                              : 'bg-[#0D171B] text-[#B7C4C2] border-[#283E42] hover:border-[#9A7D52]'
                          }`}
                        >
                          {isEn
                            ? `Stage ${st.stage} (${st.period})`
                            : `第${st.stage === 1 ? '一' : '二'}阶段（${st.period}）`}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-songti text-[#E4DFD2]">
                    <span className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#0D171B] border border-[#24383C]">
                      <Clock className="w-3.5 h-3.5 text-[#9A7D52]" />
                      <span>{isEn ? activeStageMeta.duration.en : activeStageMeta.duration.zh}</span>
                    </span>
                    <span className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#2A1413] border border-[#7E231E] text-[#F4D9D6]">
                      <AlertTriangle className="w-3.5 h-3.5 text-[#DC5147]" />
                      <span>
                        {isEn
                          ? `Crisis Pressure ${activeStageMeta.bossStartP} · Safe ≤${activeStageMeta.bossTargetP} · Collapse >${activeStageMeta.bossMaxControlP}`
                          : `危机压力 ${activeStageMeta.bossStartP} · 安全阈值 ≤${activeStageMeta.bossTargetP} · 崩溃红线 >${activeStageMeta.bossMaxControlP}`}
                      </span>
                    </span>
                  </div>
                </div>

                {/* Starting Pillars | Signature Cards (Hoverable!) | Banned Cards (Hoverable!) */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                  <div className="md:col-span-4 space-y-1">
                    <div className="text-xs font-songti font-bold text-[#B5986A] tracking-wider">
                      {isEn ? 'STARTING PILLARS' : '初始三项指标'}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <div className="rounded bg-[#0D171B] border border-[#24383C] py-1.5 px-1 text-center">
                        <Flame className="w-3.5 h-3.5 text-[#C29A5B] mx-auto" />
                        <div className="text-[11px] font-songti text-[#B7C4C2] mt-0.5">
                          {isEn ? 'Inflation' : '通胀控制'}
                        </div>
                        <div className="text-lg font-num font-bold text-[#EFE9DC] leading-tight">
                          {activeStageMeta.startingStats.CT}
                        </div>
                      </div>
                      <div className="rounded bg-[#0D171B] border border-[#24383C] py-1.5 px-1 text-center">
                        <Shield className="w-3.5 h-3.5 text-[#6FA2CC] mx-auto" />
                        <div className="text-[11px] font-songti text-[#B7C4C2] mt-0.5">
                          {isEn ? 'Stability' : '金融稳定'}
                        </div>
                        <div className="text-lg font-num font-bold text-[#EFE9DC] leading-tight">
                          {activeStageMeta.startingStats.FS}
                        </div>
                      </div>
                      <div className="rounded bg-[#0D171B] border border-[#24383C] py-1.5 px-1 text-center">
                        <Factory className="w-3.5 h-3.5 text-[#C77E58] mx-auto" />
                        <div className="text-[11px] font-songti text-[#B7C4C2] mt-0.5">
                          {isEn ? 'Output' : '实体产出'}
                        </div>
                        <div className="text-lg font-num font-bold text-[#EFE9DC] leading-tight">
                          {activeStageMeta.startingStats.RO}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Signature Cards with Rich Hover Tooltips */}
                  <div className="md:col-span-4 space-y-1">
                    <div className="text-xs font-songti font-bold text-[#B5986A] flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Signature Cards (Hover)' : '特色卡牌（悬停看详情）'}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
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
                          className="ekon-btn-subtle px-2 py-0.5 rounded bg-[#182A2E] hover:bg-[#233E44] border border-[#344E54] hover:border-[#9A7D52] text-[#EFE9DC] font-songti font-bold text-xs sm:text-sm cursor-help"
                        >
                          {isEn ? meta.card.name.en : meta.card.name.zh}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Banned / Locked Cards with Rich Hover Tooltips + Ban Reason */}
                  <div className="md:col-span-4 space-y-1">
                    <div className="text-xs font-songti font-bold text-[#E07C73] flex items-center gap-1">
                      <Lock className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Banned Cards (Hover)' : '禁用卡牌（悬停看原因）'}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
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
                          className="ekon-btn-subtle px-2 py-0.5 rounded bg-[#2A1413] hover:bg-[#3E1B19] border border-[#7E231E] hover:border-[#C84A42] text-[#F4D5D2] font-songti font-bold text-xs sm:text-sm flex items-center gap-1 cursor-help"
                        >
                          <Lock className="w-3 h-3 text-[#DE5E55]" />
                          <span>{isEn ? meta.card.name.en : meta.card.name.zh}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Footer Row + RED Start Button */}
                <div className="pt-2 border-t border-[#223539] flex flex-wrap items-center justify-between gap-3 shrink-0">
                  <div className="min-w-0">
                    <div className="text-base font-songti font-bold text-[#EFE9DC] leading-tight">
                      {isEn ? activeStageMeta.title.en : activeStageMeta.title.zh}
                    </div>
                    <div className="text-xs sm:text-sm font-songti text-[#A8B8B6]">
                      {isEn
                        ? `Opponent: ${activeStageMeta.bossName.en}`
                        : `对手：${activeStageMeta.bossName.zh}`}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onLaunchScenario(selectedStage)}
                    data-testid="country-start-btn"
                    className="ekon-btn px-7 py-2.5 rounded bg-[#8E1B16] hover:bg-[#A8201A] border border-[#D48A7E]/65 text-[#F7F2E7] shadow-[0_8px_22px_rgba(142,27,22,0.45)] cursor-pointer flex items-center justify-center gap-2.5 min-w-[204px]"
                  >
                    <span
                      className={`${
                        isEn ? 'font-times tracking-[0.14em] uppercase' : 'font-songti tracking-[0.16em]'
                      } text-lg sm:text-xl font-bold`}
                    >
                      {isEn ? 'START' : '开始推演'}
                    </span>
                    <ArrowRight className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div
              className="flex-1 rounded bg-[#122024] border border-[#283E42] p-8 flex flex-col items-center justify-center text-center gap-4"
              data-testid="placeholder-dossier-panel"
            >
              <div className="w-16 h-16 rounded-full bg-[#0D171B] border border-[#324C52] flex items-center justify-center">
                <Archive className="w-8 h-8 text-[#9A7D52]" />
              </div>
              <div className="font-times text-xs tracking-[0.26em] uppercase text-[#88A0A3]">
                EKON ARCHIVE · SEALED
              </div>
              <h2 className="font-songti font-bold text-2xl sm:text-3xl text-[#EFE9DC]">
                {isEn ? 'Archive Pending' : '档案待收录'}
              </h2>
              <p className="max-w-lg font-songti text-base text-[#B0C0BE] leading-relaxed">
                {isEn
                  ? 'This nation slot is reserved for future monetary crisis dossiers. Select Argentina on the left to enter the 1946–2002 campaign.'
                  : '该国家槽位为后续货币史剧本预留。请在左侧点选「阿根廷」进入 1946–2002 推演。'}
              </p>

              <div className="mt-3 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedCountryId(ARGENTINA_SCENARIO.id)}
                  className="ekon-btn px-5 py-2.5 rounded bg-[#182B30] hover:bg-[#20383E] border border-[#9A7D52] text-[#EFE9DC] font-songti font-bold text-base cursor-pointer"
                >
                  {isEn ? 'Select Argentina' : '切换回阿根廷'}
                </button>
                <button
                  type="button"
                  disabled
                  data-testid="country-start-btn"
                  className="px-6 py-2.5 rounded bg-[#1A282B] border border-[#2C4044] text-[#6F8487] font-songti font-bold text-base cursor-not-allowed"
                >
                  {isEn ? 'UNAVAILABLE' : '暂未开放'}
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
