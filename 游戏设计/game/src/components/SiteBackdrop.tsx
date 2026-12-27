import React, { useMemo, useState, useSyncExternalStore } from 'react';
import type { LanguageMode } from '../engine/types';
import type { AudioMode } from '../audio/AudioDirector';
import { coverHasCome } from '../net/delivery';
import { getActiveVisualStyle, subscribeVisualStyle, type VisualStyle } from '../settings/graphicsSettings';
import pictures from '../data/sitePictures.json';
import { filmGrain } from './filmGrain';
import './battleHud.css';
import './site.css';

/**
 * The pages outside a match are photographs of real things (scripts/build_site_pictures.py). Everything on them is placed in
 * units of a hundredth of the picture's height, `--u`, from the middle of the window.
 */
export type PictureName = keyof typeof pictures;
export type Box = readonly [left: number, top: number, width: number, height: number];

const ROOM_PICTURES = new Set(['room_dark', 'room_lit', 'room_dealer', 'room_dossiers', 'room_manual']);

export const at = ([x, y, w, h]: Box, turn = 0): React.CSSProperties =>
  ({
    '--x': x,
    '--y': y,
    '--w': w,
    '--h': h,
    ...(turn ? { transform: `rotate(${-turn}rad)` } : {}),
  }) as React.CSSProperties;

/** Something to take hold of. What lies in it is still placed from the middle of the window. */
export const hold = (box: Box): React.CSSProperties => ({ ...at(box), '--ox': box[0], '--oy': box[1] }) as React.CSSProperties;

/** A box round a point, for what is written on a thing */
export const around = (x: number, y: number, w: number, h: number, turn = 0): React.CSSProperties =>
  at([x - w / 2, y - h / 2, w, h], turn);

const url = (name: string, style: VisualStyle) =>
  style === 'gritty' && ROOM_PICTURES.has(name) ? `./assets/site/gritty/${name}.webp` : `./assets/site/${name}.webp`;

export const Cutout: React.FC<{ name: PictureName; className?: string; alt?: string }> = ({ name, className = '', alt = '' }) => {
  const visualStyle = useSyncExternalStore(subscribeVisualStyle, getActiveVisualStyle);
  return (
    <img
      className={`site-piece ${className}`}
      style={at(pictures[name].window as unknown as Box)}
      src={url(name, visualStyle)}
      alt={alt}
      draggable={false}
      decoding="async"
    />
  );
};

/** The whole picture: 2.4 : 1, so there is something to see at the sides of any window */
export const Scene: React.FC<{ name: string; className?: string; onHere?: () => void }> = ({ name, className = '', onHere }) => {
  const visualStyle = useSyncExternalStore(subscribeVisualStyle, getActiveVisualStyle);
  return (
    <img
      className={`site-piece site-scene ${className}`}
      style={at([-120, -50, 240, 100])}
      src={url(name, visualStyle)}
      alt=""
      draggable={false}
      decoding="async"
      onLoad={onHere}
      onError={onHere}
      {...{ fetchpriority: 'high' }}
    />
  );
};

/** Film grain over whatever the pages show, below their dialogs. Rendered only in `'gritty'` visual style. */
export const Grain: React.FC<{ fine: boolean }> = ({ fine }) => {
  const visualStyle = useSyncExternalStore(subscribeVisualStyle, getActiveVisualStyle);
  const bg = useMemo(() => (visualStyle === 'gritty' ? filmGrain(fine ? 1 : 2) : 'none'), [visualStyle, fine]);
  if (visualStyle !== 'gritty') return null;
  return <div className="site-grain" data-fine={fine || undefined} style={{ backgroundImage: bg }} aria-hidden="true" />;
};

export interface SiteBackdropProps {
  /** Before anybody has come in, only what glows by itself can be made out */
  lit: boolean;
  /** The lamp is just catching */
  striking: boolean;
  /** The camera's move, the same as that of the page in front */
  className: string;
}

let litRoomIsHere = false;

/**
 * The room behind the cover and the main menu. One element for both, so the light goes on without a cut. It stays dark until
 * all of the lit picture is here: over a slow line half of it would light up before the rest.
 */
export const SiteBackdrop: React.FC<SiteBackdropProps> = ({ lit, striking, className }) => {
  const [here, setHere] = useState<'no' | 'yes' | 'late'>(litRoomIsHere ? 'yes' : 'no');
  const on = lit && here !== 'no';
  const arrive = () => {
    litRoomIsHere = true;
    coverHasCome();
    setHere((was) => (was === 'no' && lit ? 'late' : was === 'no' ? 'yes' : was));
  };
  return (
    <div className={`site site-page site-room ${className}`} aria-hidden="true">
      <div className="site-stage">
        <Scene name="room_dark" />
        <Scene name="room_lit" onHere={arrive} className={`site-lit ${on && (striking || here === 'late') ? 'site-strike' : ''} ${on ? '' : 'site-off'}`} />
      </div>
    </div>
  );
};

export interface SiteToolsProps {
  /** Start of the test ids */
  page: 'home' | 'country';
  lang: LanguageMode;
  audioMode: AudioMode;
  onToggleLang: () => void;
  onCycleAudio: () => void;
  onOpenSettings: () => void;
}

/** Plain words over the picture for everything that is not the game */
export const SiteTools: React.FC<React.PropsWithChildren<SiteToolsProps>> = ({
  page,
  lang,
  audioMode,
  onToggleLang,
  onCycleAudio,
  onOpenSettings,
  children,
}) => {
  const en = lang === 'en';
  const sound = audioMode === 'FULL' ? (en ? 'All' : '全部') : audioMode === 'TABLETOP' ? (en ? 'Table only' : '仅桌面') : en ? 'Off' : '关闭';
  return (
    <div className="site-tools">
      {children}
      <button type="button" className="site-word" onClick={onCycleAudio} data-testid={`${page}-toggle-audio`} data-sound="off">
        {en ? 'Sound' : '声音'} <em>{sound}</em>
      </button>
      <button
        type="button"
        className="site-word"
        onClick={onToggleLang}
        data-testid={`${page}-toggle-lang`}
        aria-label={en ? 'Switch language to Chinese' : 'Switch language to English'}
        lang={en ? 'en' : 'zh-CN'}
      >
        {en ? 'Ch/En' : '中/英'}
      </button>
      <button type="button" className="site-word" onClick={onOpenSettings} data-testid={`${page}-btn-settings`}>
        {en ? 'Settings' : '设置'}
      </button>
    </div>
  );
};
