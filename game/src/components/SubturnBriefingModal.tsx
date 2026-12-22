import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { GameState, LanguageMode, SubturnBriefing } from '../engine/types';
import type { CountryScenarioDossier } from '../data/scenarios';
import { ART_ASSET_PATHS as art } from '../data/artManifest';
import './SubturnBriefingModal.css';

interface Props {
  open: boolean;
  ready: boolean;
  isInitialLoad?: boolean;
  briefing: SubturnBriefing;
  country: CountryScenarioDossier;
  state: GameState;
  lang: LanguageMode;
  paused: boolean;
  onDismiss: () => void;
}

// Use the same local WebPs as the cards. Only the current scene requests an image.
const paintings = {
  argentina: [
    [art.bcra_nationalize, art.austral_plan, art.enemy_hyperinflation],
    [art.currency_board_1991, art.enemy_bank_run, art.corralito_2001],
  ],
  germany: [
    [art.fiscal_monetization, art.em_sovereign_debt, art.intl_germany_rentenmark],
    [art.price_control, art.em_parallel_dollar, art.ar1_indep_charter_draft],
  ],
  zimbabwe: [
    [art.gl_tax_bureau, art.fiscal_monetization, art.enemy_hyperinflation],
    [art.reserve_vault, art.curse_black_fx, art.fx_intervene],
  ],
} as const;

export function SubturnBriefingModal({
  open,
  ready,
  isInitialLoad = true,
  briefing,
  country,
  state,
  lang,
  paused,
  onDismiss,
}: Props) {
  const [leaving, setLeaving] = useState(false);
  const enterButton = useRef<HTMLButtonElement>(null);
  const en = lang === 'en';
  const key = en ? 'en' : 'zh';
  const floating = !isInitialLoad;
  const stagePeriod = country.stages?.[state.stage - 1]?.period ?? country.eraRange;
  const painting = briefing.key === 's2_t3_b' ? art.intl_chile_float
    : paintings[country.id][state.stage - 1][state.subturn - 1];

  useEffect(() => {
    if (!open) setLeaving(false);
  }, [open]);

  useEffect(() => {
    if (!leaving || !open || !ready || paused) return;
    const instant = document.documentElement.dataset.reducedMotion === 'true' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const exitMs = floating ? 240 : 300;
    const timer = window.setTimeout(() => {
      setLeaving(false);
      onDismiss();
    }, instant ? 0 : exitMs);
    return () => window.clearTimeout(timer);
  }, [leaving, open, ready, paused, floating, onDismiss]);

  useEffect(() => {
    if (!open || !ready || paused) return;
    enterButton.current?.focus({ preventScroll: true });
    const press = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat) return;
      const dismissKey = e.key === 'Enter' || e.code === 'Space' || (floating && e.key === 'Escape');
      if (!dismissKey) return;
      e.preventDefault();
      enterButton.current?.click();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [open, ready, paused, floating]);

  if (!open) return null;
  return (
    <section
      className={`briefing-cover ekon-cinema ${floating ? 'briefing-floating' : 'briefing-initial'} ${leaving && ready && !paused ? 'briefing-exit' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="briefing-title"
      data-testid="subturn-briefing-modal"
      data-briefing-key={briefing.key}
      data-briefing-mode={floating ? 'floating' : 'initial'}
      data-ready={ready}
      lang={en ? 'en' : 'zh-CN'}
      onClick={floating ? (e) => {
        if (e.target === e.currentTarget && ready && !leaving && !paused) {
          setLeaving(true);
        }
      } : undefined}
    >
      {!floating && (
        <div className="cinema-art" aria-hidden="true">
          <img key={painting} src={painting} alt="" decoding="async"
            onLoad={e => { e.currentTarget.dataset.loaded = 'true'; }} />
        </div>
      )}
      <div className="cinema-sheet">
        <div className="cinema-lead">
          <span className="cinema-origin">
            <span>{country.name[key]}</span>
            {stagePeriod && <span className="cinema-era" data-testid="briefing-era">{stagePeriod}</span>}
          </span>
          <span className="cinema-rule" aria-hidden="true" />
          <span className="cinema-turn" data-testid="briefing-turn-index">
            {en ? `Stage ${state.stage} · Turn ${state.subturn} of 3` : `第 ${state.stage} 阶段 · 第 ${state.subturn} / 3 回合`}
          </span>
        </div>
        <article className="cinema-story">
          <h1 id="briefing-title" data-testid="briefing-headline">
            {en ? briefing.headlineEn : briefing.headlineZh}
          </h1>
          <p className="cinema-subtitle" lang="en" data-testid="briefing-headline-en">
            {en ? state.boss.name.en : briefing.headlineEn}
          </p>
          {!en && <p className="cinema-text" data-testid="briefing-body-zh">{briefing.bodyZh}</p>}
          <p className="cinema-text" lang="en" data-testid="briefing-detail-en">{briefing.bodyEn}</p>
        </article>
        <div className="cinema-action">
          <div>
            <strong>{state.boss.name[key]}</strong>
            <p>
              {en ? `Pressure ${state.boss.power} · Contain ≤ ${state.boss.targetP} · Collapse > ${state.boss.maxControlP}`
                : `危机压力 ${state.boss.power}　化解 ≤ ${state.boss.targetP}　失控 > ${state.boss.maxControlP}`}
            </p>
          </div>
          <button type="button" className="ekon-btn ekon-access" data-testid="briefing-dismiss-btn"
            ref={enterButton} disabled={!ready || leaving || paused} aria-live="polite" onClick={() => setLeaving(true)}>
            {ready
              ? (floating ? (en ? 'Continue' : '继续决策') : (en ? 'Enter table' : '进入牌桌'))
              : (en ? 'Preparing table' : '正在布置牌桌')}
            {ready ? <ArrowRight size={18} /> : <span className="deck-loading" data-testid="battle-loading-curtain" />}
          </button>
        </div>
      </div>
    </section>
  );
}
