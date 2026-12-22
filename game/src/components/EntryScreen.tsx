import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { LanguageMode } from '../engine/types';
import './editorialShell.css';

export function EntryScreen({ onEnter }: { onEnter: () => void }) {
  return (
    <main
      className="ekon-cover ed-entry-root fixed inset-0 flex flex-col overflow-hidden"
      data-testid="entry-screen"
    >
      <div className="ed-entry-frame">
        {/* Corner Registration Marks */}
        <span className="ed-corner-mark ed-corner-tl" aria-hidden="true" />
        <span className="ed-corner-mark ed-corner-tr" aria-hidden="true" />
        <span className="ed-corner-mark ed-corner-bl" aria-hidden="true" />
        <span className="ed-corner-mark ed-corner-br" aria-hidden="true" />

        {/* Top Issue & Year Registration Bar */}
        <div className="ed-entry-reg-row">
          <span>NO. 001 · INAUGURAL ISSUE</span>
          <span className="ed-entry-reg-center hidden sm:flex" aria-hidden="true">
            <span className="ed-entry-reg-tick" />
            <span>CENTRAL BANK QUARTERLY</span>
            <span className="ed-entry-reg-tick" />
          </span>
          <span>1914 — 2019</span>
        </div>

        {/* Golden-Ratio Centered Cover Composition */}
        <div className="ed-entry-center">
          <svg
            aria-hidden="true"
            viewBox="-116 -116 232 232"
            className="entry-seal ed-entry-seal"
          >
            <g stroke="currentColor" fill="none">
              <circle r="112" strokeWidth="0.7" strokeOpacity="0.48" />
              <circle r="106" strokeWidth="1.15" />
              <circle r="101" strokeWidth="2.8" strokeDasharray="1 3.2" />
              {Array.from({ length: 36 }, (_, i) => (
                <ellipse
                  key={i}
                  rx="22"
                  ry="97"
                  strokeWidth=".62"
                  strokeOpacity="0.88"
                  transform={`rotate(${5 * i})`}
                />
              ))}
              <circle r="73" fill="#0d1c1c" strokeWidth="1.2" />
              <circle r="67" strokeWidth="0.9" />
              <circle r="60" strokeWidth="1.1" strokeDasharray="1 5" />
            </g>
            <text
              y="27"
              fill="currentColor"
              fontFamily="Times New Roman, serif"
              fontSize="82"
              textAnchor="middle"
            >
              E
            </text>
          </svg>

          <h1 className="ed-entry-masthead">EKON</h1>

          <div className="ed-ornament-rule" aria-hidden="true">
            <span className="ed-ornament-diamond" />
          </div>

          <p className="ed-entry-en-sub">Economic Kinetics of Nations</p>
          <p className="ed-entry-zh-sub">国家经济动力学</p>

          <div className="ed-entry-cta-wrap">
            <button
              autoFocus
              type="button"
              onClick={onEnter}
              data-testid="enter-game"
              className="ed-wax-cta"
            >
              <span className="ed-wax-seal-dot" aria-hidden="true" />
              <span className="font-songti text-base tracking-[0.2em]">点击进入</span>
              <span className="h-3.5 w-[1px] bg-[#f4d7b2]/45" aria-hidden="true" />
              <span className="font-times text-xs tracking-[0.24em] uppercase opacity-95">
                Enter
              </span>
              <ArrowRight size={16} className="ed-wax-arrow" />
            </button>
          </div>
        </div>

        {/* Bottom Archival Seal Registration Bar */}
        <div className="ed-entry-reg-row">
          <span>MONETARY POLICY DOSSIER</span>
          <span className="ed-entry-reg-center hidden sm:flex" aria-hidden="true">
            <span className="ed-entry-reg-tick" />
            <span>ARCHIVE SEAL · CLASSIFIED</span>
            <span className="ed-entry-reg-tick" />
          </span>
          <span>VOL. I · FOLIO 01</span>
        </div>
      </div>
    </main>
  );
}

export class SceneBoundary extends React.Component<
  React.PropsWithChildren<{ lang: LanguageMode }>
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const en = this.props.lang === 'en';
    return (
      <div
        className="ekon-cover ed-entry-root fixed inset-0 flex flex-col items-center justify-center"
        role="alert"
      >
        <div className="ed-entry-frame items-center justify-center gap-6 text-center">
          <p className="font-songti text-lg text-[#f3ede0] max-w-xl leading-relaxed">
            {en
              ? 'Failed to load the table. Check whether the local game server is running.'
              : '页面加载失败，请检查本地游戏服务是否正在运行。'}
          </p>
          <button
            type="button"
            className="ed-wax-cta font-songti tracking-[0.14em]"
            onClick={() => window.location.reload()}
          >
            {en ? 'Reload game' : '重新加载游戏'}
          </button>
        </div>
      </div>
    );
  }
}
