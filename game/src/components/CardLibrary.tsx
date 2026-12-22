import React, { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { CARD_CATALOG, CORRALITO_GATE_TOKEN, isMinionPlayCard } from '../engine/cards';
import type { GameState, LanguageMode } from '../engine/types';
import { getStageConfig } from '../engine/argentinaCampaign';
import { practiceFace } from '../data/practiceDesk';
import { TRAINING_CARDS } from '../data/training';
import './cardLibrary.css';

const gate = CORRALITO_GATE_TOKEN;
const catalog = Object.values(CARD_CATALOG);
const training = TRAINING_CARDS.map(card => {
  const face = practiceFace(card, card.lesson);
  return {
    ...face, id: card.id, practice: face, effectSummary: card.effect,
    originLabel: { zh: '训练专用 · 第 ' + card.lesson + ' 局', en: 'Training only · Game ' + card.lesson },
  };
});
const cards = [...catalog, { ...gate, id: gate.cardId }, ...training];
const filters = [
  ['all', '全部', 'All'], ['stage', '本阶段', 'Stage'], ['player', '玩家牌', 'Player'],
  ['enemy', '敌方', 'Enemy'], ['curse', '负面牌', 'Penalty'], ['token', '衍生', 'Token'],
  ['training', '训练专用', 'Training'],
] as const;
type Filter = typeof filters[number][0];
type Card = typeof cards[number];

function group(card: Card) {
  if ('practice' in card) return 'training';
  if (!('origin' in card) || card.isToken) return 'token';
  return card.origin === 'enemy' || card.origin === 'curse' ? card.origin : 'player';
}

function expense(card: Card, en: boolean) {
  if (!('cost' in card)) return en ? 'Created by Corralito' : '由存款冻结令生成';
  if (card.origin === 'enemy') return en ? 'Enemy deployment' : '敌方部署';
  const action = isMinionPlayCard('practice' in card ? card.practice : card) ? (en ? 'Unit' : '机构') : (en ? 'Policy' : '政策');
  const cost = Object.entries(card.cost).map(([k,v]) => k + ' −' + v).join(' · ');
  return action + ' × 1 · ' + (cost || (en ? 'No stat cost' : '无费用'));
}

function stageCards(state: GameState) {
  const stage = getStageConfig(state.stage, state.country);
  const inStage = new Set<Card['id']>([
    ...(state.mode === 'historical'
      ? stage.subturns.flatMap(turn => [...turn.historicalHand, ...turn.historicalHandRouteB ?? []])
      : stage.freeDeckBase),
    ...stage.subturns.flatMap(turn => turn.spawnEnemyIds ?? [turn.spawnEnemyId]),
    ...(state.nextEnemyWavePreview?.map(w => w.cardId) ?? []),
    ...state.drawPile, ...state.discardPile, ...state.exhaustPile,
    ...state.hand.map(c => c.cardId), ...state.playerOngoing.map(c => c.cardId),
    ...state.enemyMinions.map(c => c.cardId), ...state.playerMinions.map(c => c.cardId),
  ]);
  if (inStage.has('ar2_corralito')) inStage.add(gate.cardId);
  if (inStage.has('em_contagion_core')) inStage.add('em_panic_selloff');
  if (inStage.has('em_shadow_mint')) inStage.add('em_rogue_scrip');
  return inStage;
}

function DeskFace({card, lang}: {card: Card; lang: LanguageMode}) {
  const surface = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    if (!zoom) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.stopImmediatePropagation();
      setZoom(false);
    }
    window.addEventListener('keydown',dismiss,true);
    return () => window.removeEventListener('keydown',dismiss,true);
  },[zoom]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const en = lang === 'en';
  useEffect(() => {
    let current = true;
    const req = 'practice' in card
      ? { cardId: card.practice.id, practiceFace: card.practice, lang }
      : { cardId: card.id, lang };
    import('../scene/CardTextureCache').then(async ({ loadCardFaceArt, renderV3CardToCanvas }) => {
      if (!current) return;
      const art = await loadCardFaceArt(req);
      if (!current || !surface.current) return;
      if (!art) throw new Error('Unavailable artwork: ' + card.id);
      renderV3CardToCanvas(surface.current, req);
      setStatus('ready');
    }).catch(() => { if (current) setStatus('failed'); });
    return () => { current = false; };
  }, [card, lang]);

  return <div className="library-face" data-status={status} data-zoom={zoom}>
    <button type="button" onClick={() => setZoom(!zoom)} className="library-zoom"
      disabled={status !== 'ready'} aria-pressed={zoom}
      title={zoom ? (en ? 'Back' : '收起') : (en ? 'Enlarge card' : '放大牌面')}>
    <canvas ref={surface} width={640} height={960} role="img" data-testid="library-face"
      aria-label={en ? card.name.en + ' card face' : card.name.zh + '完整牌面'} />
    </button>
    {status !== 'ready' && <span role="status">{status === 'loading'
      ? (en ? 'Loading card…' : '正在读取牌面…')
      : (en ? 'Card image unavailable' : '牌面暂时无法载入')}</span>}
  </div>;
}

export function CardLibrary({state,lang}: {state?: GameState; lang: LanguageMode | 'zh'}) {
  const en = lang === 'en';
  const key = en ? 'en' : 'zh';
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<Card['id']>();
  const inStage = state && filter === 'stage' ? stageCards(state) : null;
  const needle = query.trim().toLowerCase();
  const visible = cards.filter(card => {
    if (filter === 'stage' ? !inStage?.has(card.id) : filter !== 'all' && filter !== group(card)) return false;
    if (!needle) return true;
    return [card.id, ...Object.values(card.name), ...Object.values(card.subtitle), ...Object.values(card.typeLabel),
      ...Object.values(card.effectSummary), 'origin' in card ? Object.values(card.originLabel).join(' ') : 'Token 衍生牌',
      expense(card, false), expense(card, true)]
      .join(' ').toLowerCase().includes(needle);
  });
  const current = visible.find(c => c.id === selected) ?? visible[0];

  const tokenCount = cards.filter(c => group(c) === 'token').length;
  const regularCatalogCount = catalog.filter(c => !c.isToken).length;
  return <section className="card-library" data-testid="card-library" aria-label={en ? 'Card library' : '卡牌库'}>
    <div className="library-tools">
      <label>
        <Search size={16} />
        <input type="search" placeholder={en ? 'Name or effect' : '搜索牌名或效果'} value={query}
          aria-label={en ? 'Find a card' : '搜索卡牌'} onChange={event => setQuery(event.target.value)} />
      </label>
      <div className="library-filters">
        {filters.filter(([id]) => id !== 'stage' || state).map(([id,zh,english]) =>
          <button type="button" aria-pressed={filter === id} key={id} data-testid={'library-filter-' + id}
            onClick={() => { setFilter(id); setSelected(undefined); }}>
            {en ? english : zh}
          </button>)}
      </div>
    </div>
    <div className="library-caption">
      <span aria-live="polite">{en ? `${visible.length} shown` : `显示 ${visible.length} 张`}</span>
      {filter === 'stage' ? (en ? 'Scenario pool and table · including alternate hands' : '剧本候选牌和场上牌，含分支手牌')
        : (en ? `${regularCatalogCount} catalog · ${tokenCount} tokens · ${training.length} training only` : `正式牌 ${regularCatalogCount} 张 · 衍生牌 ${tokenCount} 张 · 训练专用 ${training.length} 张`)}
    </div>
    {current ? <div className="library-pages">
      <div className="library-index archival-scroll" key={filter + needle}
        onKeyDown={event => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
          event.preventDefault();
          const target = event.target as HTMLButtonElement;
          const sibling = event.key === 'ArrowUp' ? target.previousElementSibling : target.nextElementSibling;
          if (sibling instanceof HTMLButtonElement) { sibling.focus(); sibling.click(); }
        }}>
        {visible.map(card => <button key={card.id} type="button" data-testid={`library-${card.id}`}
          aria-pressed={card.id === current.id} onClick={() => setSelected(card.id)}>
          <img src={card.artPath} alt="" loading="lazy" decoding="async" />
          <span>{card.name[key]}<small>{'practice' in card ? (en ? 'Training · ' : '训练 · ') : ''}
            {group(card) === 'token' ? (en ? 'Token' : '衍生牌') : card.typeLabel[key]}</small></span>
        </button>)}
      </div>
      <article key={current.id + key} className="library-page" data-testid="library-detail">
        <DeskFace card={current} lang={en ? 'en' : 'bilingual'} />
        <div className="library-copy archival-scroll" tabIndex={0}>
          <div className="library-heading">
            <h2>{current.name[key]}</h2>
            <span>
              {'originLabel' in current ? current.originLabel[key] : (en ? 'Token' : '衍生牌')}
            </span>
          </div>
          <p className="library-cost">{expense(current, en)}</p>
          <h3>{en ? 'Card effects' : '卡牌效果'}</h3>
          <p className="whitespace-pre-line">{current.effectSummary[key]}</p>
          <h3>{'practice' in current ? (en ? 'Training rule' : '训练规则') : (en ? 'Background' : '历史背景')}</h3>
          <p className="library-history">{current.historyNote[key]}</p>
          {'apConceptTag' in current && !('practice' in current) &&
            <p className="library-concept">{current.apConceptTag[key]}</p>}
        </div>
      </article>
    </div> : <div role="status" className="m-auto py-6">{en ? 'No match. Try another name or category.' : '没有匹配的卡牌，请更换关键词或分类。'}</div>}
  </section>;
}
