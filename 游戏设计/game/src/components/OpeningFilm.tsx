import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LanguageMode } from '../engine/types';
import { audioDirector } from '../audio/AudioDirector';
import { BEAT } from '../audio/BgmEngine';
import { ARRIVAL, CARD, FILM, type FilmAct, type FilmScript } from '../data/openingFilm';
import { callOffFilm, fetchFilm, filmSecondsLeft, releaseFilm } from '../net/delivery';
import { useShare } from '../net/useShare';
import { DEFAULT_GRAPHICS_SETTINGS, type VisualStyle } from '../settings/graphicsSettings';
import { filmGrain } from './filmGrain';
import { Photograph } from './Held';
import { TelegramSheet } from './TelegramSheet';
import type { TelegramText } from './telegramFace';
import './battleHud.css';
import './openingFilm.css';

export interface OpeningFilmProps {
  script: FilmScript;
  lang: LanguageMode;
  /** The table has been drawn since this act began. `card` and `holding` wait for that. */
  drawn: boolean;
  paused: boolean;
  reducedMotion: boolean;
  visualStyle?: VisualStyle;
  /** No table in three dimensions to arrive at */
  flat: boolean;
  /** What the film's telegram says when it lies on the table */
  telegram: TelegramText;
  onAct: (act: FilmAct) => void;
  onGone: () => void;
}

/** A film that has not arrived by then is left out */
const VIDEO_LIMIT_SEC = 10;
/** Should it ever stand still for so long, it is over */
const STILL_SEC = 3;

/**
 * How near the film's camera is to the telegram when it stops, in units of the photograph (Held.tsx), which was taken from
 * 200.539 away. The film covers the window and the photograph is fitted into it, so their scales part with its shape.
 */
function nearness(): number {
  const shape = window.innerWidth / window.innerHeight;
  const scale = (5.26 * Math.max(1, (shape * 9) / 16)) / Math.min(1, 0.602 * shape);
  return 200.539 * (1 - 1 / scale);
}

/** Letters that appear one after the other. The compositor shows them, so they keep time while the table loads. */
const Typed: React.FC<{ text: string; from: number; step: number }> = ({ text, from, step }) => {
  let at = 0;
  return (
    <>
      {text.split(' ').map((word, w) => {
        const letters = [...word].map((letter, i) => (
          <b key={i} style={{ animationDelay: `${(from + at++ * step).toFixed(3)}s` }}>
            {letter}
          </b>
        ));
        at++;
        return (
          <React.Fragment key={w}>
            {w > 0 && ' '}
            <span className="opening-word">{letters}</span>
          </React.Fragment>
        );
      })}
    </>
  );
};

/**
 * The way into a stage. On black, the date is typed while the table is set behind it. Then the film: a coin turns into a
 * vault wheel, the wheel into a printing press, and the press throws a telegram over the lens
 * (scripts/build_opening_film.py); the table stands still meanwhile, so that nothing makes the film stutter.
 * Sound is driven independently via Web Audio (FilmSound.ts) so browsers never block playback.
 * On exit or unmount, the <video> decoder buffer and ObjectURL are released immediately to save RAM.
 */
export const OpeningFilm: React.FC<OpeningFilmProps> = ({
  script,
  lang,
  drawn,
  paused,
  reducedMotion,
  visualStyle = DEFAULT_GRAPHICS_SETTINGS.visualStyle,
  flat,
  telegram,
  onAct,
  onGone,
}) => {
  const en = lang === 'en';
  const video = useRef<HTMLVideoElement>(null);
  const [act, setAct] = useState<FilmAct>('card');
  const [slow, setSlow] = useState(false);
  /** The date has been typed and has stood long enough */
  const [read, setRead] = useState(false);
  const [hurried, setHurried] = useState(false);
  const [loaded, setLoaded] = useState<'no' | 'yes' | 'failed'>('no');
  const [film, setFilm] = useState<string | null>(null);
  const [dated, setDated] = useState(true);
  const [words, setWords] = useState('');
  const grain = useMemo(() => (visualStyle === 'gritty' ? filmGrain() : 'none'), [visualStyle]);
  const [near, setNear] = useState(nearness);
  useEffect(() => {
    const resized = () => setNear(nearness());
    window.addEventListener('resize', resized);
    return () => window.removeEventListener('resize', resized);
  }, []);
  const calls = useRef({ onAct, onGone });
  calls.current = { onAct, onGone };
  /** When the first beat of the score falls */
  const downbeat = useRef<number | null>(null);

  const year = en ? script.year.en : script.year.zh;
  const place = en ? script.place.en : script.place.zh;
  const step = en ? CARD.key.en : CARD.key.zh;
  const placeAt = CARD.wait + year.length * step + CARD.pause;
  const typedAt = placeAt + place.length * step;

  useEffect(() => calls.current.onAct(act), [act]);

  // Music from the first moment on black; without a film it goes on until the table's own takes over.
  // Also release the video decoder & Blob URL as soon as OpeningFilm unmounts.
  useEffect(() => {
    audioDirector.beginFilm();
    return () => {
      audioDirector.leaveFilm();
      const el = video.current;
      if (el) {
        el.pause();
        el.removeAttribute('src');
        el.load();
      }
      releaseFilm();
    };
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    let gone = false;
    void fetchFilm().then(async (reel) => {
      if (reel && !gone) await audioDirector.threadFilm(reel.score, reel.sounds);
      if (gone) return;
      if (reel) setFilm(reel.picture);
      else setLoaded('failed');
    });
    return () => {
      gone = true;
    };
  }, [reducedMotion]);

  // Given up: whatever has not come yet makes way for the rest
  useEffect(() => {
    if (act !== 'card' && !film) callOffFilm();
  }, [act, film]);

  // Once the film moves into telegram/table acts, release <video> backing frames immediately
  useEffect(() => {
    if (act !== 'telegram' && act !== 'table') return;
    const el = video.current;
    if (el) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    setFilm(null);
    releaseFilm();
  }, [act]);

  useEffect(() => {
    if (hurried || reducedMotion) return;
    const struck = (text: string, from: number) => [...text].flatMap((letter, i) => (letter === ' ' ? [] : [from + i * step]));
    return audioDirector.playTypedLine([...struck(year, CARD.wait), ...struck(place, placeAt)]);
    // The line is typed once, in the language it began in
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hurried]);

  // On black: until the date has been read, the table has been drawn and the film is there
  useEffect(() => {
    if (act !== 'card' || paused || read) return;
    const timer = window.setTimeout(() => setRead(true), (typedAt + CARD.read) * 1000);
    return () => window.clearTimeout(timer);
  }, [act, paused, read, typedAt]);
  useEffect(() => {
    if (act !== 'card' || paused || !drawn || !(read || hurried)) return;
    if (reducedMotion) setAct('table');
    else if (loaded === 'yes' && !hurried) {
      const timer = window.setTimeout(() => setAct('playing'), audioDirector.secondsToFilmBeat() * 1000);
      return () => window.clearTimeout(timer);
    } else if (loaded === 'yes') setAct('playing');
    else if (loaded === 'failed' || hurried) setAct('holding');
    else {
      const hopeless = !film && filmSecondsLeft() > VIDEO_LIMIT_SEC;
      const timer = window.setTimeout(() => setLoaded('failed'), hopeless ? 0 : VIDEO_LIMIT_SEC * 1000);
      return () => window.clearTimeout(timer);
    }
  }, [act, paused, drawn, read, hurried, loaded, reducedMotion, film]);

  // Whatever is late says so
  const onCard = act === 'card' && (read || hurried);
  const waiting = (onCard || act === 'holding') && !drawn ? 'table' : onCard && !film && !reducedMotion ? 'film' : null;
  const share = useShare(slow ? waiting : null);
  useEffect(() => {
    setSlow(false);
    if (!waiting || paused) return;
    const timer = window.setTimeout(() => setSlow(true), hurried ? 150 : 700);
    return () => window.clearTimeout(timer);
  }, [waiting, paused, hurried]);

  // The picture runs on its own; what is heard and the words follow its clock
  useEffect(() => {
    if (act !== 'playing') return;
    const lines = script.lines.map((l) => ({ at: l.at, text: en ? l.text.en : l.text.zh }));
    const perChar = en ? 0.036 : 0.075;
    let frame = 0;
    let before = '';
    let moved = { to: video.current?.currentTime ?? 0, at: performance.now() };
    const tick = () => {
      const el = video.current;
      const t = el?.currentTime ?? 0;
      const now = performance.now();
      if (t !== moved.to && el && !el.paused && !el.seeking) audioDirector.followFilm(t);
      if (t !== moved.to || el?.paused) moved = { to: t, at: now };
      else if (now - moved.at > STILL_SEC * 1000) setAct('holding');
      if (downbeat.current === null && t > FILM.end - 0.2) {
        downbeat.current = performance.now() + audioDirector.playFilmEnd(FILM.end - t) * 1000;
      }
      setDated(t < script.from + CARD.linger);
      const line = t < FILM.paper ? lines.filter((l) => t >= l.at).at(-1) : undefined;
      const next = line ? line.text.slice(0, Math.floor((t - line.at) / perChar)) : '';
      if (next !== before) {
        if (next.length > before.length) audioDirector.playTypeKey();
        before = next;
        setWords(next);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      audioDirector.holdFilm();
    };
  }, [act, script, en]);

  useEffect(() => {
    const el = video.current;
    if (!el || act !== 'playing') return;
    if (paused) {
      el.pause();
      audioDirector.holdFilm();
      return;
    }
    // Refused even without a sound: go on without it
    el.play().catch(() => setAct('holding'));
  }, [act, paused]);

  useEffect(() => {
    if (act === 'holding' && !paused && drawn) setAct(flat ? 'table' : 'telegram');
  }, [act, drawn, paused, flat]);

  // Each step waits for the next beat of the score. A pause starts the step again: whoever looked away reads it from the start.
  useEffect(() => {
    if (paused || (act !== 'telegram' && act !== 'table')) return;
    // Without the film nobody has called the score yet
    if (downbeat.current === null) {
      downbeat.current = performance.now() + audioDirector.playFilmEnd(0) * 1000;
    }
    const since = (performance.now() - downbeat.current) / 1000;
    const least = act === 'table' ? ARRIVAL.rise + ARRIVAL.breath : hurried ? ARRIVAL.fade + ARRIVAL.quick : ARRIVAL.fade + ARRIVAL.back + ARRIVAL.read;
    const onBeat = Math.ceil((since + least) / BEAT) * BEAT - since;
    const timer = window.setTimeout(() => (act === 'telegram' ? setAct('table') : calls.current.onGone()), onBeat * 1000);
    return () => window.clearTimeout(timer);
  }, [act, paused, hurried]);

  /** Skipping still goes through the telegram, so there is one way in and never a cut. Skipping again cuts that short too. */
  const skip = useCallback(() => {
    const el = video.current;
    setHurried(true);
    if (act === 'telegram') setAct('table');
    else if (el && (act === 'playing' || act === 'card')) {
      el.currentTime = act === 'playing' && el.currentTime >= FILM.skip ? FILM.end - 0.12 : FILM.skip;
    }
  }, [act]);

  const skippable = act === 'card' || act === 'playing' || act === 'telegram';
  useEffect(() => {
    if (!skippable || paused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.key === 'Tab') return;
      if (e.key !== ' ' && e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      skip();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [skippable, paused, skip]);

  return (
    <div
      className="opening-film"
      data-phase={act}
      data-testid="opening-film"
      style={{ '--film-grain': grain, '--film-fade': `${ARRIVAL.fade}s`, '--draw-back': `${hurried ? ARRIVAL.quick : ARRIVAL.back}s`, '--near': near.toFixed(2) } as React.CSSProperties}
      onClick={skip}
    >
      {!flat && !reducedMotion && (
        <div className="opening-sheet" aria-hidden="true">
          <Photograph of="wire">
            <TelegramSheet text={telegram} lang={lang} />
          </Photograph>
          <i className="opening-heat" />
        </div>
      )}
      <div className="opening-picture">
        {film && (
          <video
            ref={video}
            src={film}
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
            onLoadedMetadata={(e) => {
              const from = hurried ? FILM.skip : script.from;
              if (e.currentTarget.currentTime < from) e.currentTarget.currentTime = from;
            }}
            onCanPlay={() => setLoaded((l) => (l === 'no' ? 'yes' : l))}
            onEnded={() => setAct((a) => (a === 'playing' ? 'holding' : a))}
            onError={() => {
              setLoaded('failed');
              setAct((a) => (a === 'playing' ? 'holding' : a));
            }}
          />
        )}
        {visualStyle === 'gritty' && <div className="opening-grain" aria-hidden="true" />}
      </div>
      <div className="opening-bar" data-side="top" aria-hidden="true" />
      <div className="opening-bar" data-side="bottom" aria-hidden="true" />
      <div className="hud-ui opening-words" aria-hidden="true">
        <div className="opening-date" data-gone={dated && (act === 'card' || act === 'playing') ? undefined : 'true'}>
          <strong>
            <Typed text={year} from={CARD.wait} step={step} />
          </strong>
          <span>
            <Typed text={place} from={placeAt} step={step} />
            <i style={{ animationDelay: `${typedAt.toFixed(3)}s` }} />
          </span>
        </div>
        <p>
          {words}
          {words && <i />}
        </p>
      </div>
      <p className="hud-sr" role="status">
        {year} {place} {script.lines.map((l) => (en ? l.text.en : l.text.zh)).join(' ')}
        {act === 'telegram' && ` ${en ? `${telegram.headlineEn}. ${telegram.bodyEn}` : `${telegram.headline}。${telegram.body}`}`}
      </p>
      {skippable && (
        <button type="button" className="hud-ui opening-skip" data-testid="briefing-dismiss-btn" data-sound="off">
          <kbd>{en ? 'Space' : '空格'}</kbd> {en ? 'Skip' : '跳过'}
        </button>
      )}
      {slow && waiting && (
        <p className="hud-ui opening-wait" data-testid="battle-loading-curtain">
          {waiting === 'film' ? (en ? 'Threading the film' : '正在装片') : en ? 'Setting the table' : '正在布置牌桌'} {share}%
        </p>
      )}
    </div>
  );
};
