/**
 * What takes long over a slow line: the files the table is built from, and the opening film. They come through here a few at a
 * time, so that whatever a page needs at once still gets through, and again from where they broke off if the line breaks. They
 * are counted, so that whoever waits can be told how far it is. The table comes first, then the film, and everything that can
 * wait for them (the score, the sounds of the table, what is only held up later) does.
 */

const AT_ONCE = 6;
const TRIES = 5;
/** Nothing at all has come for so long: the line is dead, even if nobody has said so */
const DEAD_MS = 15_000;
/** The film is not even begun over a line slower than this: it would take half a minute and more */
const FILM_BYTES_PER_SEC = 350_000;

export type Load = 'table' | 'film';
/** What a file counts for until the server has said how long it is */
const USUAL_BYTES: Record<Load, number> = { table: 160_000, film: 10_700_000 };
/** The code that draws the table, and all files of the table, until it has asked for them */
const CODE_BYTES = 550_000;
const TABLE_BYTES = 6_000_000;

interface Parcel {
  file: Promise<Blob>;
  got: number;
  size: number;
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

/** Whoever asks again gets the same one */
export function deliver(url: string, load: Load = 'table', signal?: AbortSignal): Promise<Blob> {
  const parcels = loads[load];
  const known = parcels.get(url);
  if (known) return known.file;
  const parcel = { got: 0, size: 0 } as Parcel;
  parcel.file = turn()
    .then(() => carry(url, parcel, signal))
    .finally(done);
  parcels.set(url, parcel);
  // Asked for afresh next time
  parcel.file.catch(() => parcels.delete(url));
  return parcel.file;
}

let show!: () => void;
/** The room behind the cover can be lit: nothing else the menus need may hold that up */
export const coverIsHere = new Promise<void>((resolve) => {
  show = resolve;
});
export const coverHasCome = (): void => show();

let settle!: () => void;
/** Nothing for the table is on its way any more: it is here, or it will not come */
export const tableIsHere = new Promise<void>((resolve) => {
  settle = resolve;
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
  void Promise.allSettled([...loads.table.values()].map((parcel) => parcel.file)).then(settle);
}

let film: Promise<string | null> | null = null;
let filmCalledOff = new AbortController();

/** The film, all of it, so that nothing can make it stand still. Null if it does not come. */
export function fetchFilm(): Promise<string | null> {
  if (film) return film;
  const { signal } = filmCalledOff;
  const plays = (type: string) => document.createElement('video').canPlayType(type) !== '';
  const url = `./assets/film/opening.${plays('video/mp4; codecs="avc1.640028"') ? 'mp4' : 'webm'}`;
  film = tableIsHere.then(async () => {
    if (signal.aborted || lineSpeed() < FILM_BYTES_PER_SEC) return null;
    return deliver(url, 'film', signal).then(URL.createObjectURL, () => null);
  });
  return film;
}

/** Nobody waits for it any longer. The next stage may ask again. */
export function callOffFilm(): void {
  if (!film) return;
  filmCalledOff.abort();
  filmCalledOff = new AbortController();
  film = null;
}

/** The table is here, and the film too if anybody has asked for it */
export const lineIsFree = (): Promise<unknown> => tableIsHere.then(() => film);

/** How much of it is here, 0 to 1 */
export function shareOf(load: Load): number {
  let got = 0;
  let all = 0;
  for (const parcel of loads[load].values()) {
    got += parcel.got;
    all += parcel.size || Math.max(USUAL_BYTES[load], parcel.got);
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
  return ((1 - shareOf('film')) * USUAL_BYTES.film) / lineSpeed();
}

/** Called with everything that arrives */
export function watchDelivery(watcher: () => void): () => void {
  watchers.add(watcher);
  return () => watchers.delete(watcher);
}
