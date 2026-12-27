/**
 * Prioritized chunked delivery for table assets and opening film:
 * - Concurrency-limited (6 in flight), range-resumable retries, stall timeout.
 * - Priority order: cover -> table core -> opening film (skipped on slow lines) -> audio & secondary images.
 * - Memory-safe: `releaseDelivered()` and `releaseFilm()` drop finished Blob references once uploaded to GPU or played,
 *   while preserving byte counters for progress reporting.
 */

const AT_ONCE = 6;
const TRIES = 5;
/** Nothing at all has come for so long: the line is dead, even if nobody has said so */
const DEAD_MS = 15_000;
/** The film is not even begun over a line slower than this: it would take half a minute and more */
const FILM_BYTES_PER_SEC = 350_000;

export type Load = 'table' | 'film';
/** What a file counts for until the server has said how long it is */
const USUAL_BYTES = 160_000;
const PICTURE_BYTES = 10_700_000;
const SOUND_BYTES = { score: 450_000, sounds: 300_000 };
/** The code that draws the table, and all files of the table, until it has asked for them */
const CODE_BYTES = 550_000;
const TABLE_BYTES = 6_000_000;

interface Parcel {
  file: Promise<Blob> | null;
  got: number;
  size: number;
  about: number;
}

const loads: Record<Load, Map<string, Parcel>> = { table: new Map(), film: new Map() };
/** What the browser fetches by itself before the table's turn comes; it is only known to be here or not */
const earlier = { got: 0, size: 0 };
let ordered = false;
const queue: Array<() => void> = [];
const watchers = new Set<() => void>();

let carrying = 0;
let busySince = 0;
let busyMs = 0;
let bytes = 0;
let cameAt = 0;

function turn(): Promise<void> {
  if (carrying >= AT_ONCE) return new Promise((go) => queue.push(go));
  if (carrying === 0) busySince = performance.now();
  carrying++;
  return Promise.resolve();
}

function done(): void {
  const next = queue.shift();
  if (next) return next();
  carrying--;
  if (carrying === 0) busyMs += performance.now() - busySince;
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The server is there and does not have it: asking again changes nothing */
class NotThere extends Error {}

async function carry(url: string, parcel: Parcel, signal?: AbortSignal): Promise<Blob> {
  const parts: BlobPart[] = [];
  let type = '';
  let edition = '';
  for (let attempt = 1; ; attempt++) {
    const call = new AbortController();
    const hangUp = () => call.abort();
    const began = performance.now();
    const listening = window.setInterval(() => {
      if (performance.now() - Math.max(began, cameAt) > DEAD_MS) hangUp();
    }, 1000);
    signal?.addEventListener('abort', hangUp);
    if (signal?.aborted) hangUp();
    try {
      // The rest of what is here already, unless the site has changed in between: then all of it
      const rest = { Range: `bytes=${parcel.got}-`, ...(edition ? { 'If-Range': edition } : {}) };
      const res = await fetch(url, { signal: call.signal, ...(parcel.got > 0 ? { headers: rest } : {}) });
      if (res.status >= 400 && res.status < 500) throw new NotThere(`${url}: ${res.status}`);
      if (!res.ok || !res.body) throw new Error(`${url}: ${res.status}`);
      if (parcel.got > 0 && res.status !== 206) {
        parts.length = 0;
        parcel.got = 0;
      }
      type = res.headers.get('content-type') ?? type;
      edition = res.headers.get('etag') ?? '';
      const length = res.headers.has('content-encoding') ? 0 : Number(res.headers.get('content-length'));
      if (length > 0) parcel.size = parcel.got + length;
      const reader = res.body.getReader();
      for (let piece = await reader.read(); !piece.done; piece = await reader.read()) {
        parts.push(piece.value as BlobPart);
        parcel.got += piece.value.byteLength;
        bytes += piece.value.byteLength;
        cameAt = performance.now();
        for (const watcher of watchers) watcher();
      }
      if (parcel.got < parcel.size) throw new Error(`${url}: broke off`);
      parcel.size = parcel.got;
      return new Blob(parts, { type });
    } catch (error) {
      if (attempt === TRIES || error instanceof NotThere || signal?.aborted) throw error;
      await pause(500 * 2 ** attempt);
    } finally {
      window.clearInterval(listening);
      signal?.removeEventListener('abort', hangUp);
    }
  }
}

/** Whoever asks again gets the same in-flight or cached Blob; if already released, re-fetches cleanly. */
export function deliver(url: string, load: Load = 'table', signal?: AbortSignal, about = USUAL_BYTES): Promise<Blob> {
  const parcels = loads[load];
  const known = parcels.get(url);
  if (known?.file) return known.file;
  const parcel: Parcel = known ?? { file: null, got: 0, size: 0, about };
  parcel.got = 0;
  const req = turn()
    .then(() => carry(url, parcel, signal))
    .finally(done);
  parcel.file = req;
  parcels.set(url, parcel);
  // Asked for afresh next time on failure
  req.catch(() => {
    if (parcel.file === req) parcels.delete(url);
  });
  return req;
}

/** Releases the retained Blob reference in memory after GPU upload/decoding while keeping byte progress intact. */
export function releaseDelivered(url: string, load: Load = 'table'): void {
  const parcel = loads[load].get(url);
  if (parcel) parcel.file = null;
}

let show!: () => void;
/** The room behind the cover can be lit: nothing else the menus need may hold that up */
export const coverIsHere = new Promise<void>((resolve) => {
  show = resolve;
});
export const coverHasCome = (): void => show();

let settle!: () => void;
let tableSettled = false;
/** Nothing for the table is on its way any more: it is here, or it will not come */
export const tableIsHere = new Promise<void>((resolve) => {
  settle = () => {
    if (tableSettled) return;
    tableSettled = true;
    resolve();
  };
});

/** Something that goes ahead of the table, and about how much it is: whoever waits for the table waits for it too */
export function goesAhead(here: Promise<unknown>, about: number): void {
  earlier.size += about;
  void here.then(() => {
    earlier.got += about;
  });
}

/** The scene has asked for all it needs */
export function tableIsOrdered(): void {
  ordered = true;
  const inflight = [...loads.table.values()].map((p) => p.file).filter((f): f is Promise<Blob> => f !== null);
  void Promise.allSettled(inflight).then(settle);
}

/** The film, and what is heard with it (audio/FilmSound.ts); that may be missing */
export interface Film {
  picture: string;
  score: Blob | null;
  sounds: Blob | null;
}

let film: Promise<Film | null> | null = null;
let filmObjectUrl: string | null = null;
let filmCalledOff = new AbortController();

/** The film, all of it, so that nothing can make it stand still. Null if it does not come. */
export function fetchFilm(): Promise<Film | null> {
  if (film) return film;
  const { signal } = filmCalledOff;
  const plays = (type: string) => document.createElement('video').canPlayType(type) !== '';
  const bring = (file: string, about: number) => deliver(`./assets/film/${file}`, 'film', signal, about);
  film = tableIsHere.then(async () => {
    if (signal.aborted || lineSpeed() < FILM_BYTES_PER_SEC) return null;
    const videoFile = plays('video/mp4; codecs="avc1.640028"') ? 'opening.mp4' : 'opening.webm';
    const [score, sounds, picture] = await Promise.all([
      bring('score.mp3', SOUND_BYTES.score).catch(() => null),
      bring('sounds.mp3', SOUND_BYTES.sounds).catch(() => null),
      bring(videoFile, PICTURE_BYTES).then(
        (blob) => {
          const objUrl = URL.createObjectURL(blob);
          filmObjectUrl = objUrl;
          // Drop duplicate Blob promise in map once ObjectURL owns the media data
          releaseDelivered(`./assets/film/${videoFile}`, 'film');
          return objUrl;
        },
        () => null,
      ),
    ]);
    releaseDelivered('./assets/film/score.mp3', 'film');
    releaseDelivered('./assets/film/sounds.mp3', 'film');
    if (picture === null) return null;
    return { picture, score, sounds };
  });
  return film;
}

/** Releases the opening film's ObjectURL and Blob buffers once playback finishes or is skipped. */
export function releaseFilm(): void {
  if (filmObjectUrl) {
    URL.revokeObjectURL(filmObjectUrl);
    filmObjectUrl = null;
  }
  for (const url of loads.film.keys()) {
    releaseDelivered(url, 'film');
  }
  loads.film.clear();
  film = null;
}

/** Nobody waits for it any longer. The next stage may ask again. */
export function callOffFilm(): void {
  if (!film && !filmObjectUrl) return;
  filmCalledOff.abort();
  filmCalledOff = new AbortController();
  releaseFilm();
}

/** The table is here, and the film too if anybody has asked for it */
export const lineIsFree = (): Promise<unknown> => tableIsHere.then(() => film);

/** How much of it is here, 0 to 1 */
export function shareOf(load: Load): number {
  let got = 0;
  let all = 0;
  for (const parcel of loads[load].values()) {
    got += parcel.got;
    all += parcel.size || Math.max(parcel.about, parcel.got);
  }
  if (load === 'table') {
    got += earlier.got + (ordered ? CODE_BYTES : 0);
    all += earlier.size + CODE_BYTES + (ordered ? 0 : TABLE_BYTES);
  }
  return all > 0 ? got / all : 0;
}

/** Bytes a second so far; what comes out of the browser's own store counts as very fast */
export function lineSpeed(): number {
  const ms = busyMs + (carrying > 0 ? performance.now() - busySince : 0);
  return ms > 0 ? (bytes / ms) * 1000 : Infinity;
}

/** At that speed */
export function filmSecondsLeft(): number {
  return ((1 - shareOf('film')) * (PICTURE_BYTES + SOUND_BYTES.score + SOUND_BYTES.sounds)) / lineSpeed();
}

/** Called with everything that arrives */
export function watchDelivery(watcher: () => void): () => void {
  watchers.add(watcher);
  return () => watchers.delete(watcher);
}
