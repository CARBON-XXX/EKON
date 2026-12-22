import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { LanguageMode } from '../engine/types';

export function EntryScreen({onEnter}: {onEnter: () => void}) {
  return (
    <main className="ekon-cover fixed inset-0 flex flex-col items-center justify-center" data-testid="entry-screen">
      <svg aria-hidden="true" viewBox="-110 -110 220 220" className="entry-seal">
        <g stroke="currentColor" fill="none">
          <circle r="105" /><circle r="101" strokeWidth="3" strokeDasharray="1 3" />
          {Array.from({length: 36}, (_, i) =>
            <ellipse key={i} rx="22" ry="97" strokeWidth=".65" transform={`rotate(${5*i})`} />)}
          <circle r="72" fill="#102122" /><circle r="67" /><circle r="60" strokeDasharray="1 5" />
        </g>
        <text y="27" fill="currentColor" fontFamily="Times New Roman, serif" fontSize="83" textAnchor="middle">E</text>
      </svg>
      <h1 className="font-times text-5xl font-bold tracking-[.27em] pl-[.27em] mt-6">EKON</h1>
      <p className="font-songti tracking-[.28em] pl-[.28em] mt-3 text-[#d4bb91]">国家经济动力学</p>
      <button autoFocus type="button" onClick={onEnter} data-testid="enter-game" className="ekon-access ekon-btn">
        点击进入 <span className="font-times text-sm tracking-widest">Enter</span><ArrowRight size={17} />
      </button>
    </main>
  );
}

export class SceneBoundary extends React.Component<React.PropsWithChildren<{lang: LanguageMode}>> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    if (!this.state.failed) return this.props.children;
    const en = this.props.lang === 'en';
    return (
      <div className="ekon-cover fixed inset-0 flex flex-col items-center justify-center" role="alert">
        <p>{en ? 'Failed to load the table. Check whether the local game server is running.' : '页面加载失败，请检查本地游戏服务是否正在运行。'}</p>
        <button className="ekon-btn ekon-access" onClick={() => window.location.reload()}>
          {en ? 'Reload game' : '重新加载游戏'}
        </button>
      </div>
    );
  }
}
