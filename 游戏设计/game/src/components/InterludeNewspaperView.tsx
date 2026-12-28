import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { audioDirector } from '../audio/AudioDirector';
import type { InterludeNewspaperMeta } from '../data/interludeNewspapers';
import type { LanguageMode, StageNumber } from '../engine/types';
import { getActiveVisualStyle, subscribeVisualStyle } from '../settings/graphicsSettings';
import { filmGrain } from './filmGrain';
import './interludeNewspaper.css';

export interface InterludeNewspaperViewProps {
  newspaper: InterludeNewspaperMeta;
  lang: LanguageMode;
  onProceed: () => void;
  onBack?: () => void;
}

type ZoomLevel = 1 | 1.5 | 2.2;
const ZOOM_LEVELS: readonly ZoomLevel[] = [1, 1.5, 2.2];
const ZH_ORDINAL: Record<StageNumber, string> = { 1: '一', 2: '二', 3: '三', 4: '四' };
const CONTROLS = 'button, a[href], input, select, textarea, [tabindex="0"]';
const getFocusable = (scope: HTMLElement) =>
  Array.from(scope.querySelectorAll<HTMLElement>(CONTROLS)).filter(
    (el) => !el.matches(':disabled') && el.getClientRects().length > 0,
  );

/**
 * Full-viewport 3D Cycles historical newspaper briefing shown between campaign stages.
 * Keeps a centered 16:9 stage locked to the hero photograph's exact framing so diegetic
 * hotspots (broadsheet, brass magnifier, lower-right red push-button box) remain pixel-aligned
 * across every viewport aspect ratio.
 */
export const InterludeNewspaperView: React.FC<InterludeNewspaperViewProps> = ({
  newspaper,
  lang,
  onProceed,
  onBack,
}) => {
  const en = lang === 'en';
  const say = (zh: string, english: string) => (en ? english : zh);

  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoom, setZoom] = useState<ZoomLevel>(1);
  const [notesOpen, setNotesOpen] = useState(false);
  const [buttonHot, setButtonHot] = useState(false);
  const [heroLoaded, setHeroLoaded] = useState(false);
  const [heroError, setHeroError] = useState(false);
  const [flatError, setFlatError] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const lightboxRef = useRef<HTMLDivElement>(null);
  const lightboxCloseRef = useRef<HTMLButtonElement>(null);
  const proceedBtnRef = useRef<HTMLButtonElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const proceededRef = useRef(false);
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
    moved: false,
  });

  const visualStyle = useSyncExternalStore(subscribeVisualStyle, getActiveVisualStyle);
  const grainBg = useMemo(() => (visualStyle === 'gritty' ? filmGrain(1) : 'none'), [visualStyle]);

  // Reset per-issue view state cleanly if the newspaper prop switches while mounted
  useEffect(() => {
    proceededRef.current = false;
    setZoomOpen(false);
    setZoom(1);
    setNotesOpen(false);
    setHeroLoaded(false);
    setHeroError(false);
    setFlatError(false);
  }, [newspaper.id]);

  // Move focus cleanly into the modal on mount for keyboard accessibility
  useEffect(() => {
    const prev = document.activeElement;
    proceedBtnRef.current?.focus({ preventScroll: true });
    return () => {
      if (prev instanceof HTMLElement && prev.isConnected) {
        prev.focus({ preventScroll: true });
      }
    };
  }, []);

  const openMagnifier = useCallback(() => {
    audioDirector.playPageFlip(0);
    setZoom(1);
    setZoomOpen(true);
  }, []);

  const closeMagnifier = useCallback(() => {
    audioDirector.playPageFlip(1);
    setZoomOpen(false);
    setZoom(1);
    setIsDragging(false);
  }, []);

  const toggleNotes = useCallback(() => {
    audioDirector.playPageFlip(2);
    setNotesOpen((prev) => !prev);
  }, []);

  const handleProceed = useCallback(() => {
    if (proceededRef.current) return;
    proceededRef.current = true;
    audioDirector.playStampSlam();
    onProceed();
  }, [onProceed]);

  const handleBack = useCallback(() => {
    if (!onBack) return;
    audioDirector.playPageFlip(1);
    onBack();
  }, [onBack]);

  const applyZoom = useCallback((nextZoom: ZoomLevel, focusRatio?: { rx: number; ry: number }) => {
    const vp = viewportRef.current;
    const prevScrollW = vp?.scrollWidth ?? 0;
    const prevScrollH = vp?.scrollHeight ?? 0;
    const cx =
      focusRatio?.rx ??
      (vp && prevScrollW > 0 ? (vp.scrollLeft + vp.clientWidth / 2) / prevScrollW : 0.5);
    const cy =
      focusRatio?.ry ??
      (vp && prevScrollH > 0 ? (vp.scrollTop + vp.clientHeight / 2) / prevScrollH : 0.35);

    const idx = ZOOM_LEVELS.indexOf(nextZoom);
    dragRef.current.moved = false;
    audioDirector.playPageFlip(idx >= 0 ? idx : 0);
    setZoom(nextZoom);

    window.requestAnimationFrame(() => {
      const el = viewportRef.current;
      if (!el) return;
      if (nextZoom === 1) {
        el.scrollTo({ left: 0, top: 0 });
      } else {
        const targetLeft = Math.max(0, cx * el.scrollWidth - el.clientWidth / 2);
        const targetTop = Math.max(0, cy * el.scrollHeight - el.clientHeight / 2);
        el.scrollTo({ left: targetLeft, top: targetTop });
      }
    });
  }, []);

  // Move focus cleanly into the lightbox when opened and restore on close
  useEffect(() => {
    if (!zoomOpen) return;
    const before = document.activeElement;
    lightboxCloseRef.current?.focus({ preventScroll: true });
    return () => {
      if (before instanceof HTMLElement && before.isConnected) {
        before.focus({ preventScroll: true });
      }
    };
  }, [zoomOpen]);

  // Keyboard shortcuts & focus trap inside the modal (Esc closes lightbox / notes drawer; +/-/0 control zoom)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        const scope = zoomOpen && lightboxRef.current ? lightboxRef.current : rootRef.current;
        if (!scope) return;
        const items = getFocusable(scope);
        if (!items.length) return;
        const idx = items.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey) {
          if (idx <= 0) {
            e.preventDefault();
            items[items.length - 1]?.focus();
          }
        } else if (idx < 0 || idx >= items.length - 1) {
          e.preventDefault();
          items[0]?.focus();
        }
        return;
      }
      if (e.key === 'Escape') {
        if (zoomOpen) {
          e.preventDefault();
          e.stopPropagation();
          closeMagnifier();
          return;
        }
        if (notesOpen) {
          e.preventDefault();
          e.stopPropagation();
          audioDirector.playPageFlip(1);
          setNotesOpen(false);
          return;
        }
      }
      if (!zoomOpen) return;
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        const nextIdx = Math.min(ZOOM_LEVELS.length - 1, ZOOM_LEVELS.indexOf(zoom) + 1);
        if (ZOOM_LEVELS[nextIdx] !== zoom) applyZoom(ZOOM_LEVELS[nextIdx]);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        const prevIdx = Math.max(0, ZOOM_LEVELS.indexOf(zoom) - 1);
        if (ZOOM_LEVELS[prevIdx] !== zoom) applyZoom(ZOOM_LEVELS[prevIdx]);
      } else if (e.key === '0') {
        e.preventDefault();
        if (zoom !== 1) applyZoom(1);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [zoomOpen, notesOpen, zoom, closeMagnifier, applyZoom]);

  // Drag-to-pan handlers inside the high-res flat-proof lightbox
  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current.moved = false;
    if (zoom <= 1 || e.button !== 0) return;
    const vp = viewportRef.current;
    if (!vp) return;
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: vp.scrollLeft,
      scrollTop: vp.scrollTop,
      moved: false,
    };
    vp.setPointerCapture(e.pointerId);
    setIsDragging(true);
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const vp = viewportRef.current;
    if (!drag.active || !vp) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      drag.moved = true;
    }
    vp.scrollLeft = drag.scrollLeft - dx;
    vp.scrollTop = drag.scrollTop - dy;
  };

  const endViewportDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const vp = viewportRef.current;
    if (!drag.active) return;
    drag.active = false;
    if (vp && vp.hasPointerCapture(e.pointerId)) {
      vp.releasePointerCapture(e.pointerId);
    }
    setIsDragging(false);
  };

  const handleFlatSheetClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragRef.current.moved) {
      dragRef.current.moved = false;
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = rect.width > 0 ? Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) : 0.5;
    const ry = rect.height > 0 ? Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)) : 0.35;
    const nextZoom: ZoomLevel = zoom === 1 ? 1.5 : zoom === 1.5 ? 2.2 : 1;
    applyZoom(nextZoom, { rx, ry });
  };

  const proceedLabel = en
    ? `Enter Stage ${newspaper.toStage}`
    : `进入第${ZH_ORDINAL[newspaper.toStage]}阶段`;

  const dialogLabel = en
    ? `${newspaper.paperName.en} — ${newspaper.issueDate.en}: ${newspaper.headline.en}`
    : `${newspaper.paperName.zh}（${newspaper.issueDate.zh}）：${newspaper.headline.zh}`;

  const renderDigestDrawer = (inLightbox: boolean) => (
    <aside
      className={`interlude-drawer ${inLightbox ? 'interlude-drawer--lightbox' : ''}`}
      aria-label={say('历史头版要点摘录', 'English Front-Page Digest')}
      data-testid="interlude-newspaper-notes"
    >
      <div className="interlude-drawer-head">
        <div>
          <p className="interlude-drawer-kicker">
            {en ? newspaper.paperName.en : newspaper.paperName.zh} ·{' '}
            {en ? newspaper.issueDate.en : newspaper.issueDate.zh}
          </p>
          <h3>{en ? newspaper.headline.en : newspaper.headline.zh}</h3>
          <p className="interlude-drawer-original">{newspaper.originalHeadline}</p>
        </div>
        <button
          type="button"
          className="interlude-icon-btn"
          data-sound="off"
          aria-label={say('关闭要点摘录', 'Close notes')}
          onClick={toggleNotes}
        >
          ×
        </button>
      </div>

      <p className="interlude-drawer-lead">{en ? newspaper.kicker.en : newspaper.kicker.zh}</p>

      <div className="interlude-drawer-section-bar">
        <span>{en ? newspaper.summaryHeading.en : newspaper.summaryHeading.zh}</span>
      </div>

      <ol className="interlude-drawer-list">
        {newspaper.summaryPoints.map((pt, idx) => (
          <li key={idx}>
            <strong>{en ? pt.title.en : pt.title.zh}</strong>
            <p>{en ? pt.body.en : pt.body.zh}</p>
          </li>
        ))}
      </ol>

      <blockquote className="interlude-drawer-quote">
        <p className="interlude-drawer-quote-orig">{newspaper.periodQuote.original}</p>
        <p className="interlude-drawer-quote-tr">
          {en ? newspaper.periodQuote.translation.en : newspaper.periodQuote.translation.zh}
        </p>
      </blockquote>

      <p className="interlude-drawer-foot">
        {en ? newspaper.nextStageLabel.en : newspaper.nextStageLabel.zh}
      </p>
    </aside>
  );

  return (
    <div
      ref={rootRef}
      className="interlude-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={dialogLabel}
      data-testid="interlude-newspaper-modal"
      data-lang={en ? 'en' : 'zh'}
      onKeyDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (zoomOpen) closeMagnifier();
      }}
    >
      {/* Centered 16:9 stage locked to the Blender Cycles hero framing */}
      <div className="interlude-stage" data-loaded={heroLoaded || undefined}>
        {!heroError ? (
          <img
            className="interlude-hero-img"
            src={newspaper.heroImagePath}
            alt={dialogLabel}
            draggable={false}
            decoding="async"
            onLoad={() => setHeroLoaded(true)}
            onError={() => setHeroError(true)}
          />
        ) : (
          <div className="interlude-hero-fallback">
            <div className="interlude-fallback-sheet">
              <p className="interlude-fallback-paper">
                {en ? newspaper.paperName.en : newspaper.paperName.zh} · {newspaper.issueMeta}
              </p>
              <p className="interlude-fallback-date">
                {en ? newspaper.issueDate.en : newspaper.issueDate.zh}
              </p>
              <h2>{en ? newspaper.headline.en : newspaper.headline.zh}</h2>
              <p className="interlude-fallback-orig">{newspaper.originalHeadline}</p>
              <p className="interlude-fallback-kicker">
                {en ? newspaper.kicker.en : newspaper.kicker.zh}
              </p>
              <ul>
                {newspaper.summaryPoints.map((pt, idx) => (
                  <li key={idx}>
                    <b>{en ? pt.title.en : pt.title.zh}</b> — {en ? pt.body.en : pt.body.zh}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* Diegetic Hotspot 1: Central Historical Broadsheet -> opens flat-proof zoom lightbox */}
        <button
          type="button"
          className="interlude-hotspot interlude-hotspot-paper"
          data-sound="off"
          data-testid="interlude-newspaper-zoom-hotspot"
          aria-label={say('点击放大阅读头版', 'Click to magnify high-resolution front page')}
          onClick={openMagnifier}
        >
          <span className="interlude-paper-hint" aria-hidden="true">
            <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="8.5" cy="8.5" r="5.5" />
              <path d="M13 13l4.2 4.2M6.2 8.5h4.6M8.5 6.2v4.6" strokeLinecap="round" />
            </svg>
            {say('点击放大阅读头版', 'Click to Magnify Front Page')}
          </span>
        </button>

        {/* Diegetic Hotspot 2: Antique Brass Magnifying Glass (left desk) -> opens zoom lightbox */}
        <button
          type="button"
          className="interlude-hotspot interlude-hotspot-magnifier"
          data-sound="off"
          aria-label={say('用放大镜看头版', 'Inspect front page with magnifying glass')}
          onClick={openMagnifier}
        />

        {/* Diegetic Hotspot 3: 3D Industrial Red Push-Button Switch Box (lower-right: 75.3%..92.2%, 77.2%..92.9%) */}
        <button
          type="button"
          className="interlude-hotspot interlude-hotspot-button"
          data-hot={buttonHot || undefined}
          data-sound="off"
          data-testid="interlude-newspaper-switch-hotspot"
          aria-label={proceedLabel}
          onMouseEnter={() => setButtonHot(true)}
          onMouseLeave={() => setButtonHot(false)}
          onFocus={() => setButtonHot(true)}
          onBlur={() => setButtonHot(false)}
          onClick={handleProceed}
        >
          <i className="interlude-red-cap-glow" aria-hidden="true" />
        </button>
      </div>

      {/* Subtle archival issue badge in upper-left desk margin */}
      <div className="interlude-issue-tag" aria-hidden="true">
        <span className="interlude-issue-paper">
          {en ? newspaper.paperName.en : newspaper.paperName.zh}
        </span>
        <span className="interlude-issue-sep">·</span>
        <span>{en ? newspaper.issueDate.en : newspaper.issueDate.zh}</span>
        {/* The mastheads are those of real papers, but these pages were never printed */}
        <span className="interlude-issue-sep">·</span>
        <span>{say('本游戏仿制的版面，不是当年原报', 'A page made for this game, not the real issue')}</span>
      </div>

      {/* Unobtrusive top-right pill controls */}
      <div className="interlude-top-controls">
        <button
          type="button"
          className="interlude-pill"
          data-sound="off"
          data-testid="interlude-newspaper-magnify-btn"
          onClick={openMagnifier}
        >
          <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <circle cx="8.5" cy="8.5" r="5.5" />
            <path d="M13 13l4.2 4.2M6.2 8.5h4.6M8.5 6.2v4.6" strokeLinecap="round" />
          </svg>
          <span>{say('放大头版', 'Magnify Front Page')}</span>
        </button>

        <button
          type="button"
          className={`interlude-pill interlude-pill--notes ${en ? 'interlude-pill--en-highlight' : ''}`}
          data-active={notesOpen || undefined}
          data-sound="off"
          data-testid="interlude-newspaper-notes-toggle"
          aria-expanded={notesOpen}
          onClick={toggleNotes}
        >
          <span>
            {en
              ? notesOpen
                ? 'Hide English Notes'
                : 'English Notes'
              : notesOpen
                ? '收起要点摘要'
                : '要点速览'}
          </span>
        </button>
      </div>

      {/* Optional bilingual / English reader drawer on main stage */}
      {notesOpen && !zoomOpen && renderDigestDrawer(false)}

      {/* Bottom action bar: optional subtle back-to-plan pill on left + tactile proceed button on right */}
      <div className="interlude-bottom-bar">
        {onBack ? (
          <button
            type="button"
            className="interlude-pill interlude-back-pill"
            data-testid="interlude-newspaper-back"
            data-sound="off"
            onClick={handleBack}
          >
            <span>{say('← 重选开局方案', '← Change Plan')}</span>
          </button>
        ) : (
          <span aria-hidden="true" />
        )}
        <button
          ref={proceedBtnRef}
          type="button"
          className="interlude-proceed-btn"
          data-testid="interlude-newspaper-proceed"
          data-sound="off"
          onMouseEnter={() => setButtonHot(true)}
          onMouseLeave={() => setButtonHot(false)}
          onFocus={() => setButtonHot(true)}
          onBlur={() => setButtonHot(false)}
          onClick={handleProceed}
        >
          <span className="interlude-proceed-dot" aria-hidden="true" />
          <span>{proceedLabel}</span>
          <span className="interlude-proceed-arrow" aria-hidden="true">
            →
          </span>
        </button>
      </div>

      {/* High-Resolution Flat-Proof Reading Lightbox */}
      {zoomOpen && (
        <div
          ref={lightboxRef}
          className="interlude-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={say('头版阅读器', 'High-Resolution Front Page Reader')}
          data-testid="interlude-newspaper-lightbox"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeMagnifier();
          }}
        >
          <header className="interlude-lightbox-bar">
            <div className="interlude-lightbox-meta">
              <strong>{en ? newspaper.paperName.en : newspaper.paperName.zh}</strong>
              <span>{en ? newspaper.issueDate.en : newspaper.issueDate.zh}</span>
              <em>{en ? newspaper.headline.en : newspaper.headline.zh}</em>
            </div>

            <div className="interlude-zoom-group" role="group" aria-label={say('缩放倍率', 'Zoom level')}>
              {ZOOM_LEVELS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  className="interlude-zoom-btn"
                  data-active={zoom === lvl || undefined}
                  data-sound="off"
                  data-testid={`interlude-zoom-${lvl}`}
                  aria-pressed={zoom === lvl}
                  onClick={() => applyZoom(lvl)}
                >
                  {lvl}×
                </button>
              ))}
            </div>

            <div className="interlude-lightbox-actions">
              <button
                type="button"
                className="interlude-pill interlude-pill--compact"
                data-active={notesOpen || undefined}
                data-sound="off"
                aria-expanded={notesOpen}
                onClick={toggleNotes}
              >
                {en
                  ? notesOpen
                    ? 'Hide English Notes'
                    : 'English Notes'
                  : notesOpen
                    ? '收起摘要'
                    : '要点摘要'}
              </button>
              <button
                ref={lightboxCloseRef}
                type="button"
                className="interlude-pill interlude-pill--compact interlude-pill--close"
                data-sound="off"
                data-testid="interlude-lightbox-close"
                onClick={closeMagnifier}
              >
                {say('关闭', 'Close')} <kbd>Esc</kbd>
              </button>
            </div>
          </header>

          <div className="interlude-lightbox-body">
            <div
              ref={viewportRef}
              className="interlude-lightbox-viewport"
              data-zoom={zoom}
              data-dragging={isDragging || undefined}
              onPointerDown={handleViewportPointerDown}
              onPointerMove={handleViewportPointerMove}
              onPointerUp={endViewportDrag}
              onPointerCancel={endViewportDrag}
            >
              <div
                className="interlude-lightbox-sheet-wrap"
                style={{ '--zoom': zoom } as React.CSSProperties}
                onClick={handleFlatSheetClick}
              >
                {!flatError ? (
                  <img
                    className="interlude-flat-img"
                    src={newspaper.flatImagePath}
                    alt={dialogLabel}
                    draggable={false}
                    decoding="async"
                    onError={() => setFlatError(true)}
                  />
                ) : (
                  <div className="interlude-fallback-sheet interlude-fallback-sheet--flat">
                    <p className="interlude-fallback-paper">
                      {en ? newspaper.paperName.en : newspaper.paperName.zh} · {newspaper.issueMeta}
                    </p>
                    <h2>{en ? newspaper.headline.en : newspaper.headline.zh}</h2>
                    <p className="interlude-fallback-orig">{newspaper.originalHeadline}</p>
                    <p className="interlude-fallback-kicker">
                      {en ? newspaper.kicker.en : newspaper.kicker.zh}
                    </p>
                    <ul>
                      {newspaper.summaryPoints.map((pt, idx) => (
                        <li key={idx}>
                          <b>{en ? pt.title.en : pt.title.zh}</b> — {en ? pt.body.en : pt.body.zh}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>

            {notesOpen && renderDigestDrawer(true)}
          </div>

          <footer className="interlude-lightbox-foot">
            <span>
              {zoom > 1
                ? say('按住左键拖拽或滚轮浏览全文 · 点击报面切换倍率', 'Drag or scroll to pan · Click sheet to cycle zoom')
                : say('点击报面局部放大至 1.5× / 2.2× · 支持 + / − / Esc 快捷键', 'Click front page to zoom 1.5× / 2.2× · Shortcuts: + / − / Esc')}
            </span>
          </footer>
        </div>
      )}

      {visualStyle === 'gritty' && (
        <i className="interlude-grain" style={{ backgroundImage: grainBg }} aria-hidden="true" />
      )}
    </div>
  );
};
