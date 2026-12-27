/**
 * EKON adaptive BGM engine: standalone menu score + per-country phase-locked Normal/Climax decks.
 *
 * Signal graph:
 *
 *   [menu deck]      menu stem   \
 *   [battle deck]    normal stem  +-> deck.out -> tone (low-pass) -> held (telegram) -> duck -> volume -> destination
 *                    climax stem /        ^
 *   [transition FX]  swell + sub-impact --+
 *
 * - Menu views (`start`, `home`, `country_select`) play the dedicated `menu` track with an open filter (`TONE_OPEN_HZ`).
 * - Battle views play the active country's `normal` and `climax` stems phase-locked from the exact same `zeroAt` clock,
 *   each carrying 1 beat of wraparound padding (`padSec = 60 / bpm`) over `24` bars (`loopEnd = padSec + bars * barSec`).
 * - Crossing strictly above 65% crisis triggers a 2-beat-quantized surge with a synthesized riser swell + tonic sub-impact
 *   drop straight into the Climax stem; returning to <= 65% releases smoothly over 1.4s on the next bar boundary.
 *
 * Nothing is started while the context is suspended, and without Web Audio every call is a safe state-only no-op.
 */

export type BgmSceneMode = 'menu' | 'battle';
export type BgmTensionLevel = 'normal' | 'high';
/**
 * arrive: the room is still dark; think: it is the player's move; settle: the lever is down;
 * over: the match is decided and the machines stop
 */
export type BgmBattlePhase = 'arrive' | 'think' | 'settle' | 'over';
export type BgmCountryTrack = 'argentina' | 'germany' | 'zimbabwe';
export type BgmTrackId = 'menu' | BgmCountryTrack;

export const BGM_COUNTRY_TRACKS: readonly BgmCountryTrack[] = ['argentina', 'germany', 'zimbabwe'] as const;

/** Opening film & room-tone timing beat (126 BPM) kept exported for OpeningFilm.tsx and AudioDirector.ts. */
export const FILM_BEAT = 60 / 126;
export const BEAT = FILM_BEAT;
export const LOOP_PAD_SEC = BEAT;

export const CRISIS_CLIMAX_THRESHOLD = 65;

export interface CrisisStats {
  CT: number;
  FS: number;
  RO: number;
}

export interface BgmMenuTrackSpec {
  readonly id: 'menu';
  readonly url: string;
  readonly bpm: number;
  readonly bars: number;
  readonly beatSec: number;
  readonly barSec: number;
  readonly padSec: number;
  readonly loopSec: number;
}

export interface BgmCountryTrackSpec {
  readonly id: BgmCountryTrack;
  readonly normalUrl: string;
  readonly climaxUrl: string;
  readonly bpm: number;
  readonly bars: number;
  readonly beatSec: number;
  readonly barSec: number;
  readonly padSec: number;
  readonly loopSec: number;
  /** Tonic root in octave 2 (Hz) so transition swell & sub-impact lock harmonically to the country's key. */
  readonly tonicHz: number;
}

export type BgmTrackSpec = BgmMenuTrackSpec | BgmCountryTrackSpec;

function makeMenuSpec(url: string, bpm: number, bars: number): BgmMenuTrackSpec {
  const beatSec = 60 / bpm;
  const barSec = beatSec * 4;
  return {
    id: 'menu',
    url,
    bpm,
    bars,
    beatSec,
    barSec,
    padSec: beatSec,
    loopSec: bars * barSec,
  };
}

function makeCountrySpec(
  id: BgmCountryTrack,
  normalUrl: string,
  climaxUrl: string,
  bpm: number,
  bars: number,
  tonicHz: number,
): BgmCountryTrackSpec {
  const beatSec = 60 / bpm;
  const barSec = beatSec * 4;
  return {
    id,
    normalUrl,
    climaxUrl,
    bpm,
    bars,
    beatSec,
    barSec,
    padSec: beatSec,
    loopSec: bars * barSec,
    tonicHz,
  };
}

export const BGM_MENU_SPEC: BgmMenuTrackSpec = makeMenuSpec(
  './assets/audio/music/tracks/menu.mp3',
  105,
  24,
);

export const BGM_COUNTRY_SPECS: Readonly<Record<BgmCountryTrack, BgmCountryTrackSpec>> = {
  argentina: makeCountrySpec(
    'argentina',
    './assets/audio/music/tracks/argentina_normal.mp3',
    './assets/audio/music/tracks/argentina_climax.mp3',
    110.25,
    24,
    65.4064, // C2 (C Minor)
  ),
  germany: makeCountrySpec(
    'germany',
    './assets/audio/music/tracks/germany_normal.mp3',
    './assets/audio/music/tracks/germany_climax.mp3',
    112.5,
    24,
    73.4162, // D2 (D Minor / Phrygian)
  ),
  zimbabwe: makeCountrySpec(
    'zimbabwe',
    './assets/audio/music/tracks/zimbabwe_normal.mp3',
    './assets/audio/music/tracks/zimbabwe_climax.mp3',
    117.6,
    24,
    82.4069, // E2 (E Phrygian / Minor)
  ),
};

export const BGM_TRACK_SPECS: Readonly<Record<BgmTrackId, BgmTrackSpec>> = {
  menu: BGM_MENU_SPEC,
  argentina: BGM_COUNTRY_SPECS.argentina,
  germany: BGM_COUNTRY_SPECS.germany,
  zimbabwe: BGM_COUNTRY_SPECS.zimbabwe,
};

export const BGM_ASSET_URLS = {
  menu: BGM_MENU_SPEC.url,
  argentina_normal: BGM_COUNTRY_SPECS.argentina.normalUrl,
  argentina_climax: BGM_COUNTRY_SPECS.argentina.climaxUrl,
  germany_normal: BGM_COUNTRY_SPECS.germany.normalUrl,
  germany_climax: BGM_COUNTRY_SPECS.germany.climaxUrl,
  zimbabwe_normal: BGM_COUNTRY_SPECS.zimbabwe.normalUrl,
  zimbabwe_climax: BGM_COUNTRY_SPECS.zimbabwe.climaxUrl,
} as const;

export const TONE_HELD_HZ = 950;
export const TONE_OPEN_HZ = 17000;
const HELD_GAIN = 0.55;
const HELD_TAU_SEC = 0.28;

const DECK_CROSSFADE_SEC = 0.8;
const NORMAL_THINK_GAIN = 0.86;
const NORMAL_SETTLE_GAIN = 0.95;
const NORMAL_ARRIVE_GAIN = 0.72;
const CLIMAX_GAIN = 1.12;
const CLIMAX_MIN_LEAD_SEC = 0.22;
const CLIMAX_RELEASE_SEC = 1.4;

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

/**
 * Unified crisis severity percentage in [0, 100]:
 * whichever is more severe between Crisis Pressure (bossPower) and the lowest vital indicator deficit (100 - minStat).
 */
export function computeCrisisPercent(bossPower: number, stats: CrisisStats): number {
  const safeBoss = Number.isFinite(bossPower) ? bossPower : 0;
  const safeCT = Number.isFinite(stats.CT) ? stats.CT : 100;
  const safeFS = Number.isFinite(stats.FS) ? stats.FS : 100;
  const safeRO = Number.isFinite(stats.RO) ? stats.RO : 100;
  const bossCrisis = clamp(safeBoss, 0, 100);
  const statCrisis = clamp(100 - Math.min(safeCT, safeFS, safeRO), 0, 100);
  return Math.max(bossCrisis, statCrisis);
}

/** Strictly <= 65% stays on Normal; strictly > 65% switches to Climax. */
export function isCrisisClimax(bossPower: number, stats: CrisisStats): boolean {
  return computeCrisisPercent(bossPower, stats) > CRISIS_CLIMAX_THRESHOLD;
}

/**
 * Resolves battle tension while holding the current level steady during mid-settlement
 * animations (such as split-flap rise-then-drop) and post-outcome states.
 */
export function resolveBattleTension(
  current: BgmTensionLevel,
  bossPower: number,
  stats: CrisisStats,
  options: { settling: boolean; outcome: string },
): BgmTensionLevel {
  if (options.settling || options.outcome !== 'ongoing') return current;
  return isCrisisClimax(bossPower, stats) ? 'high' : 'normal';
}

/** Pick a random battle country track, optionally excluding the immediately previous pick to avoid repeats. */
export function pickRandomCountryTrack(
  exclude?: BgmCountryTrack,
  rng: () => number = Math.random,
): BgmCountryTrack {
  const pool = exclude
    ? BGM_COUNTRY_TRACKS.filter((id) => id !== exclude)
    : BGM_COUNTRY_TRACKS;
  const candidates = pool.length > 0 ? pool : BGM_COUNTRY_TRACKS;
  const raw = rng();
  const norm = Number.isFinite(raw) ? Math.min(0.999999999999, Math.max(0, raw)) : 0;
  return candidates[Math.floor(norm * candidates.length)];
}

/** Resolve which country's battle BGM should play given historical vs random campaign mode. */
export function resolveBattleCountryTrack(
  country: BgmCountryTrack,
  randomMode: boolean,
  randomTrack: BgmCountryTrack,
): BgmCountryTrack {
  return randomMode ? randomTrack : country;
}

/** Resolve the currently active track ID ('menu' vs active country track). */
export function resolveActiveBgmTrackId(
  sceneMode: BgmSceneMode,
  countryTrack: BgmCountryTrack,
): BgmTrackId {
  return sceneMode === 'menu' ? 'menu' : countryTrack;
}

export interface BgmEngineOptions {
  initialVolume?: number;
  initialSceneMode?: BgmSceneMode;
  initialCountryTrack?: BgmCountryTrack;
  initialTension?: BgmTensionLevel;
}

type DeckStemKey = 'menu' | 'normal' | 'climax';
type BufferKey = 'menu' | `${BgmCountryTrack}:normal` | `${BgmCountryTrack}:climax`;

interface StemVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

interface Deck {
  trackId: BgmTrackId;
  out: GainNode;
  /** The moment on the audio clock when bar 1 beat 1 begins. */
  zeroAt: number;
  bpm: number;
  bars: number;
  beatSec: number;
  barSec: number;
  padSec: number;
  loopSec: number;
  stems: Map<DeckStemKey, StemVoice>;
}

function getBufferKey(trackId: BgmTrackId, stem: DeckStemKey): BufferKey {
  if (trackId === 'menu' || stem === 'menu') return 'menu';
  return `${trackId}:${stem}`;
}

function getBufferUrl(key: BufferKey): string {
  if (key === 'menu') return BGM_MENU_SPEC.url;
  const [country, stem] = key.split(':') as [BgmCountryTrack, 'normal' | 'climax'];
  const spec = BGM_COUNTRY_SPECS[country];
  return stem === 'climax' ? spec.climaxUrl : spec.normalUrl;
}

export class BgmEngine {
  private ctx: AudioContext | null = null;
  private tone: BiquadFilterNode | null = null;
  private held: GainNode | null = null;
  private ducking: GainNode | null = null;
  private volumeGain: GainNode | null = null;
  private deck: Deck | null = null;
  private buffers = new Map<BufferKey, AudioBuffer>();
  private loading = new Set<BufferKey>();
  private noiseBuffer: AudioBuffer | null = null;
  private activeTransitionCleanup: (() => void) | null = null;
  private climaxSwitchPendingUntil = 0;
  private climaxReleaseWindow: readonly [start: number, end: number] | null = null;

  private sceneMode: BgmSceneMode;
  private countryTrack: BgmCountryTrack;
  private phase: BgmBattlePhase = 'think';
  private tension: BgmTensionLevel;
  private muffled = false;
  private volume: number;
  private wantPlaying = false;
  private fadeInSec = 1.2;
  private duckUntil = 0;
  private duckDepth = 0;

  /** Called once, as soon as anything of the score can be heard. */
  public onHeard: (() => void) | null = null;

  private readonly onStateChange = () => {
    if (this.ctx?.state === 'running') this.run();
  };

  constructor(ctx: AudioContext | null, destination: AudioNode | null, options: BgmEngineOptions = {}) {
    this.volume = options.initialVolume ?? 1;
    this.sceneMode = options.initialSceneMode ?? 'menu';
    this.countryTrack = options.initialCountryTrack ?? 'argentina';
    this.tension = options.initialTension ?? 'normal';
    if (ctx && destination) this.attach(ctx, destination);
  }

  public attach(ctx: AudioContext, destination: AudioNode): void {
    if (this.ctx) return;
    this.ctx = ctx;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.Q.value = 0.6;
    this.tone.frequency.value = this.toneHz();
    this.held = ctx.createGain();
    this.held.gain.value = this.heldGain();
    this.ducking = ctx.createGain();
    this.volumeGain = ctx.createGain();
    this.volumeGain.gain.value = this.volume;
    this.tone.connect(this.held).connect(this.ducking).connect(this.volumeGain).connect(destination);
    ctx.addEventListener?.('statechange', this.onStateChange);
    this.run();
  }

  // --- playing -------------------------------------------------------------------------------------------------------

  public start(fadeSec = 1.2): void {
    this.wantPlaying = true;
    this.fadeInSec = fadeSec;
    this.run();
  }

  public stop(fadeSec = 0.6): void {
    this.wantPlaying = false;
    this.cancelTransitionFx();
    this.close(fadeSec);
  }

  /** Bar 1 begins in `seconds`: the opening film ends on a downbeat, and the score takes over from it. */
  public restart(seconds: number): void {
    if (!this.wantPlaying) return;
    this.cancelTransitionFx();
    if (this.deck) this.close(0.03);
    this.fadeInSec = 0.01;
    this.run(Math.max(0.005, seconds));
  }

  public isPlaying(): boolean {
    return this.deck !== null && this.deck.stems.size > 0;
  }

  public isWantPlaying(): boolean {
    return this.wantPlaying;
  }

  private requiredStems(trackId: BgmTrackId): readonly DeckStemKey[] {
    return trackId === 'menu' ? (['menu'] as const) : (['normal', 'climax'] as const);
  }

  private run(delaySec = 0.01): void {
    const { ctx, tone } = this;
    if (!ctx || !tone || !this.wantPlaying || ctx.state !== 'running') return;

    const targetTrack = this.getActiveTrackId();

    // Crossfade cleanly if the active deck belongs to a different track
    if (this.deck && this.deck.trackId !== targetTrack) {
      this.cancelTransitionFx();
      this.close(DECK_CROSSFADE_SEC);
      this.fadeInSec = DECK_CROSSFADE_SEC;
    }

    const stems = this.requiredStems(targetTrack);
    const anyBuffered = stems.some((stem) => this.buffers.has(getBufferKey(targetTrack, stem)));

    // Kick off loads for any unbuffered stems first
    for (const stem of stems) {
      const key = getBufferKey(targetTrack, stem);
      if (!this.buffers.has(key)) void this.load(key);
    }

    // Wait until at least one stem of the target track is decoded before opening the deck clock,
    // so Bar 1 Beat 1 and the fade-in envelope are never consumed while fetching over the network.
    if (!this.deck) {
      if (!anyBuffered) return;
      const spec = BGM_TRACK_SPECS[targetTrack];
      const now = ctx.currentTime;
      const out = ctx.createGain();
      out.gain.setValueAtTime(0, now);
      out.gain.linearRampToValueAtTime(1, now + Math.max(0.01, this.fadeInSec));
      out.connect(tone);
      this.deck = {
        trackId: targetTrack,
        out,
        zeroAt: now + Math.max(0.005, delaySec),
        bpm: spec.bpm,
        bars: spec.bars,
        beatSec: spec.beatSec,
        barSec: spec.barSec,
        padSec: spec.padSec,
        loopSec: spec.loopSec,
        stems: new Map(),
      };
    }

    for (const stem of stems) {
      const key = getBufferKey(targetTrack, stem);
      if (this.buffers.has(key)) this.joinStem(stem, key);
    }
  }

  private async load(key: BufferKey): Promise<void> {
    if (this.loading.has(key) || !this.ctx || typeof fetch !== 'function') return;
    this.loading.add(key);
    try {
      const res = await fetch(getBufferUrl(key));
      if (!res.ok) return;
      const decoded = await this.ctx.decodeAudioData(await res.arrayBuffer());
      if (!this.ctx) return; // Disposed while fetching
      this.buffers.set(key, decoded);
      this.run();
    } catch {
      // Without this stem the sibling stem (or SFX/room tone) still plays cleanly
    } finally {
      this.loading.delete(key);
    }
  }

  /**
   * Join a stem to the active deck, phase-locked to `deck.zeroAt`.
   * Both `normal` and `climax` start from the exact same `deck.zeroAt` clock with `loopStart = padSec` and
   * `loopEnd = padSec + bars * barSec`, so switching between them is always beat- and bar-locked.
   */
  private joinStem(stem: DeckStemKey, key: BufferKey): void {
    const { ctx, deck } = this;
    const buffer = this.buffers.get(key);
    if (!ctx || !deck || !buffer || deck.stems.has(stem)) return;

    const now = ctx.currentTime;
    const at = Math.max(deck.zeroAt, now + 0.015);
    const late = at - deck.zeroAt > 0.35;
    const targetGain = this.stemTargetGain(stem, deck);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(late ? 0 : targetGain, now);
    if (late) gain.gain.setTargetAtTime(targetGain, at, 0.2);
    gain.connect(deck.out);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const safeLoopEnd = Math.min(buffer.duration, deck.padSec + deck.loopSec);
    const safeLoopStart = safeLoopEnd > deck.padSec + 0.05 ? deck.padSec : 0;
    const effectiveLoopLen = Math.max(0.05, safeLoopEnd - safeLoopStart);
    source.loopStart = safeLoopStart;
    source.loopEnd = safeLoopEnd;
    source.connect(gain);

    const elapsed = Math.max(0, at - deck.zeroAt);
    const offset = safeLoopStart + (elapsed % effectiveLoopLen);
    source.start(at, offset);
    deck.stems.set(stem, { source, gain });

    this.onHeard?.();
    this.onHeard = null;

    // If climax arrived slightly after normal while tension was already high, crossfade into it now
    if (stem === 'climax' && deck.trackId !== 'menu' && this.tension === 'high' && deck.stems.has('normal')) {
      const normalVoice = deck.stems.get('normal')!;
      normalVoice.gain.gain.cancelScheduledValues(now);
      normalVoice.gain.gain.setValueAtTime(normalVoice.gain.gain.value, now);
      normalVoice.gain.gain.setTargetAtTime(this.stemTargetGain('normal', deck), at, 0.2);
    }
  }

  private close(fadeSec: number): void {
    const { ctx, deck } = this;
    this.deck = null;
    this.climaxSwitchPendingUntil = 0;
    if (!ctx || !deck) return;
    const now = ctx.currentTime;
    const sec = Math.max(0.02, fadeSec);
    deck.out.gain.cancelScheduledValues(now);
    deck.out.gain.setValueAtTime(deck.out.gain.value, now);
    deck.out.gain.setTargetAtTime(0, now, sec / 4);
    for (const { source } of deck.stems.values()) {
      try {
        source.stop(now + sec + 0.06);
      } catch {
        // Already stopped
      }
    }
    globalThis.setTimeout(() => {
      try {
        deck.out.disconnect();
      } catch {
        // Already disconnected
      }
    }, (sec + 0.25) * 1000);
  }

  private switchDeck(fadeSec = DECK_CROSSFADE_SEC): void {
    this.cancelTransitionFx();
    if (this.deck) this.close(fadeSec);
    this.fadeInSec = fadeSec;
    this.run();
  }

  // --- mix, filter, & quantized normal <-> climax transitions --------------------------------------------------------

  private isClimaxAvailable(deck: Deck): boolean {
    if (deck.trackId === 'menu') return false;
    return deck.stems.has('climax') || this.buffers.has(getBufferKey(deck.trackId, 'climax'));
  }

  private stemTargetGain(stem: DeckStemKey, deck: Deck | null = this.deck): number {
    if (stem === 'menu') return 1;
    if (this.sceneMode === 'menu') return 0;
    if (this.phase === 'over') return 0;
    if (this.phase === 'arrive') return stem === 'normal' ? NORMAL_ARRIVE_GAIN : 0;

    const climaxActive = this.tension === 'high' && (!deck || this.isClimaxAvailable(deck));
    if (climaxActive) {
      return stem === 'climax' ? CLIMAX_GAIN : 0;
    }
    if (stem === 'climax') return 0;
    return this.phase === 'settle' ? NORMAL_SETTLE_GAIN : NORMAL_THINK_GAIN;
  }

  private toneHz(): number {
    // Dedicated menu BGM always plays clean & open (no muffled battle-loop hack)
    return this.sceneMode === 'battle' && this.muffled ? TONE_HELD_HZ : TONE_OPEN_HZ;
  }

  private heldGain(): number {
    return this.sceneMode === 'battle' && this.muffled ? HELD_GAIN : 1;
  }

  private nextGridTime(deck: Deck, unitSec: number, minLeadSec = 0.02): number {
    const now = this.ctx!.currentTime;
    if (unitSec <= 0) return now;
    const earliest = now + minLeadSec;
    const steps = Math.ceil((earliest - deck.zeroAt) / unitSec);
    return Math.max(earliest, deck.zeroAt + Math.max(0, steps) * unitSec);
  }

  private balance(unitSec: number, tau: number): void {
    const { ctx, deck } = this;
    if (!ctx || !deck || deck.trackId === 'menu') return;
    const now = ctx.currentTime;
    const at = unitSec > 0 ? this.nextGridTime(deck, unitSec, 0.015) : now;
    for (const [stem, { gain }] of deck.stems) {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.setTargetAtTime(this.stemTargetGain(stem, deck), at, tau);
    }
  }

  /**
   * Normal -> Climax: quantize to the next 2-beat (half-bar) boundary and fire a dark-synth riser swell +
   * tonic downbeat sub-impact drop right into the Climax slam.
   */
  private triggerNormalToClimax(): void {
    const { ctx, deck } = this;
    if (!ctx || !deck || deck.trackId === 'menu') return;
    if (this.phase === 'arrive' || this.phase === 'over') return;
    if (!this.isClimaxAvailable(deck)) return;

    this.cancelTransitionFx();
    this.climaxReleaseWindow = null;
    const now = ctx.currentTime;
    const halfBar = deck.beatSec * 2;
    const switchAt = this.nextGridTime(deck, halfBar, CLIMAX_MIN_LEAD_SEC);
    this.climaxSwitchPendingUntil = switchAt + 0.18;

    const normalVoice = deck.stems.get('normal');
    if (normalVoice) {
      const g = normalVoice.gain.gain;
      const cur = g.value;
      g.cancelScheduledValues(now);
      g.setValueAtTime(cur, now);
      g.setValueAtTime(cur, Math.max(now, switchAt - 0.03));
      g.linearRampToValueAtTime(0, switchAt + 0.16);
    }

    const climaxVoice = deck.stems.get('climax');
    if (climaxVoice) {
      const g = climaxVoice.gain.gain;
      const cur = g.value;
      g.cancelScheduledValues(now);
      g.setValueAtTime(cur, now);
      g.setValueAtTime(cur, Math.max(now, switchAt - 0.015));
      g.linearRampToValueAtTime(CLIMAX_GAIN, switchAt + 0.04);
    }

    this.triggerClimaxTransitionFx(now, switchAt, deck.trackId);
  }

  /**
   * Climax -> Normal: quantize to the next bar boundary with a smooth 1.4s release back to Normal.
   */
  private triggerClimaxToNormal(): void {
    const { ctx, deck } = this;
    this.cancelTransitionFx();
    this.climaxSwitchPendingUntil = 0;
    if (!ctx || !deck || deck.trackId === 'menu') return;
    if (this.phase === 'over') return;

    const now = ctx.currentTime;
    const switchAt = this.nextGridTime(deck, deck.barSec, 0.02);
    const releaseEnd = switchAt + CLIMAX_RELEASE_SEC;
    this.climaxReleaseWindow = [switchAt, releaseEnd];

    for (const [stem, { gain }] of deck.stems) {
      const g = gain.gain;
      const cur = g.value;
      g.cancelScheduledValues(now);
      g.setValueAtTime(cur, now);
      g.setValueAtTime(cur, switchAt);
      g.linearRampToValueAtTime(this.stemTargetGain(stem, deck), releaseEnd);
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (this.noiseBuffer) return this.noiseBuffer;
    if (typeof ctx.createBuffer !== 'function') return null;
    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.max(1, Math.floor(sampleRate * 2));
    const buf = ctx.createBuffer(2, length, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        // Pink-tinted dark noise so risers stay weighty rather than hissy
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = clamp((b0 + b1 + b2 + white * 0.22) * 0.65, -1, 1);
      }
    }
    this.noiseBuffer = buf;
    return buf;
  }

  /**
   * Built-in Web Audio dark electronic riser swell + downbeat sub-impact drop, tuned to the country's tonic.
   */
  private triggerClimaxTransitionFx(now: number, switchAt: number, country: BgmCountryTrack): void {
    const { ctx, tone } = this;
    if (!ctx || !tone || typeof ctx.createOscillator !== 'function') return;

    const spec = BGM_COUNTRY_SPECS[country];
    const tonicHz = spec.tonicHz;
    const riserDur = Math.max(0.08, switchAt - now);
    const fxBus = ctx.createGain();
    fxBus.gain.setValueAtTime(1, now);
    fxBus.connect(tone);

    const stoppables: Array<{ stop: (when?: number) => void }> = [];

    // 1. Filtered noise riser swell ramping into the 2-beat boundary
    const noiseBuf = this.getNoiseBuffer(ctx);
    if (noiseBuf) {
      const riserSrc = ctx.createBufferSource();
      riserSrc.buffer = noiseBuf;
      riserSrc.loop = true;

      const riserFilter = ctx.createBiquadFilter();
      riserFilter.type = 'bandpass';
      riserFilter.Q.value = 2.4;
      riserFilter.frequency.setValueAtTime(200, now);
      riserFilter.frequency.exponentialRampToValueAtTime(3600, switchAt);

      const riserGain = ctx.createGain();
      riserGain.gain.setValueAtTime(0.0005, now);
      riserGain.gain.exponentialRampToValueAtTime(0.28, Math.max(now + 0.04, switchAt - 0.015));
      riserGain.gain.linearRampToValueAtTime(0.0001, switchAt + 0.035);

      riserSrc.connect(riserFilter).connect(riserGain).connect(fxBus);
      riserSrc.start(now);
      riserSrc.stop(switchAt + 0.05);
      stoppables.push(riserSrc);

      // 2. Crisp concrete impact transient punch right on the downbeat
      const punchSrc = ctx.createBufferSource();
      punchSrc.buffer = noiseBuf;

      const punchFilter = ctx.createBiquadFilter();
      punchFilter.type = 'lowpass';
      punchFilter.Q.value = 1.2;
      punchFilter.frequency.setValueAtTime(1800, switchAt);
      punchFilter.frequency.exponentialRampToValueAtTime(130, switchAt + 0.14);

      const punchGain = ctx.createGain();
      punchGain.gain.setValueAtTime(0.0001, now);
      punchGain.gain.setValueAtTime(0.32, switchAt);
      punchGain.gain.exponentialRampToValueAtTime(0.0005, switchAt + 0.16);

      punchSrc.connect(punchFilter).connect(punchGain).connect(fxBus);
      punchSrc.start(switchAt);
      punchSrc.stop(switchAt + 0.18);
      stoppables.push(punchSrc);
    }

    // 3. Dark resonant sawtooth pitch-swell rising an octave into the drop (harmonically locked to tonic)
    const swellOsc = ctx.createOscillator();
    swellOsc.type = 'sawtooth';
    swellOsc.frequency.setValueAtTime(tonicHz, now);
    swellOsc.frequency.exponentialRampToValueAtTime(tonicHz * 2, switchAt);

    const swellFilter = ctx.createBiquadFilter();
    swellFilter.type = 'lowpass';
    swellFilter.Q.value = 3.2;
    swellFilter.frequency.setValueAtTime(320, now);
    swellFilter.frequency.exponentialRampToValueAtTime(2200, switchAt);

    const swellGain = ctx.createGain();
    swellGain.gain.setValueAtTime(0.0005, now);
    swellGain.gain.exponentialRampToValueAtTime(0.14, Math.max(now + 0.04, switchAt - 0.015));
    swellGain.gain.linearRampToValueAtTime(0.0001, switchAt + 0.025);

    swellOsc.connect(swellFilter).connect(swellGain).connect(fxBus);
    swellOsc.start(now);
    swellOsc.stop(switchAt + 0.04);
    stoppables.push(swellOsc);

    // 4. Downbeat sub-impact drop: heavy pitch-diving sub-boom landing on tonic sub-octave
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(tonicHz * 2, switchAt);
    subOsc.frequency.exponentialRampToValueAtTime(Math.max(30, tonicHz * 0.5), switchAt + 0.22);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.setValueAtTime(0.56, switchAt);
    subGain.gain.exponentialRampToValueAtTime(0.0005, switchAt + 0.95);

    subOsc.connect(subGain).connect(fxBus);
    subOsc.start(switchAt);
    subOsc.stop(switchAt + 1.0);
    stoppables.push(subOsc);

    let cleaned = false;
    const cleanupTimer = globalThis.setTimeout(() => {
      if (cleaned) return;
      cleaned = true;
      try {
        fxBus.disconnect();
      } catch {
        // Already disconnected
      }
      if (this.activeTransitionCleanup === cancel) this.activeTransitionCleanup = null;
    }, (riserDur + 1.15) * 1000);

    const cancel = () => {
      if (cleaned) return;
      cleaned = true;
      globalThis.clearTimeout(cleanupTimer);
      const t = this.ctx?.currentTime ?? now;
      try {
        fxBus.gain.cancelScheduledValues(t);
        fxBus.gain.setValueAtTime(fxBus.gain.value, t);
        fxBus.gain.linearRampToValueAtTime(0, t + 0.03);
      } catch {
        // Ignore
      }
      for (const node of stoppables) {
        try {
          node.stop(t + 0.04);
        } catch {
          // Already ended
        }
      }
      globalThis.setTimeout(() => {
        try {
          fxBus.disconnect();
        } catch {
          // Ignore
        }
      }, 60);
    };

    this.activeTransitionCleanup = cancel;
  }

  private cancelTransitionFx(): void {
    const cleanup = this.activeTransitionCleanup;
    this.activeTransitionCleanup = null;
    if (cleanup) cleanup();
  }

  private retune(tau: number): void {
    if (!this.ctx || !this.tone || !this.held) return;
    const now = this.ctx.currentTime;
    this.tone.frequency.cancelScheduledValues(now);
    this.tone.frequency.setTargetAtTime(this.toneHz(), now, tau);
    this.held.gain.cancelScheduledValues(now);
    this.held.gain.setTargetAtTime(this.heldGain(), now, tau);
  }

  // --- public state controls -----------------------------------------------------------------------------------------

  public setSceneMode(mode: BgmSceneMode): void {
    if (this.sceneMode === mode) return;
    this.sceneMode = mode;
    if (mode === 'menu') this.phase = 'think';
    this.retune(0.35);
    if (this.wantPlaying && this.ctx?.state === 'running') {
      this.switchDeck(DECK_CROSSFADE_SEC);
    }
  }

  public setCountryTrack(track: BgmCountryTrack): void {
    if (this.countryTrack === track) return;
    this.countryTrack = track;
    if (this.sceneMode === 'battle' && this.wantPlaying && this.ctx?.state === 'running') {
      this.switchDeck(DECK_CROSSFADE_SEC);
    }
  }

  public setBattlePhase(phase: BgmBattlePhase): void {
    if (this.phase === phase) return;
    const prev = this.phase;
    this.phase = phase;
    if (this.sceneMode !== 'battle' || !this.ctx || !this.deck) return;

    // Do not interrupt an in-flight quantized Normal -> Climax surge when settling finishes
    if (
      (phase === 'think' || phase === 'settle') &&
      this.tension === 'high' &&
      this.ctx.currentTime < this.climaxSwitchPendingUntil
    ) {
      return;
    }

    // Preserve an in-flight 1.4s Climax -> Normal release, retargeting only the normal stem's final level
    if (
      (phase === 'think' || phase === 'settle') &&
      this.tension === 'normal' &&
      this.climaxReleaseWindow &&
      this.ctx.currentTime < this.climaxReleaseWindow[1]
    ) {
      const normalVoice = this.deck.stems.get('normal');
      if (normalVoice) {
        const now = this.ctx.currentTime;
        const [switchAt, releaseEnd] = this.climaxReleaseWindow;
        const g = normalVoice.gain.gain;
        const cur = g.value;
        g.cancelScheduledValues(now);
        g.setValueAtTime(cur, now);
        if (switchAt > now) g.setValueAtTime(cur, switchAt);
        g.linearRampToValueAtTime(this.stemTargetGain('normal', this.deck), releaseEnd);
      }
      return;
    }

    if (prev === 'arrive' && (phase === 'think' || phase === 'settle') && this.tension === 'high') {
      this.triggerNormalToClimax();
      return;
    }

    if (phase === 'over') {
      this.cancelTransitionFx();
      this.climaxSwitchPendingUntil = 0;
      this.climaxReleaseWindow = null;
      this.balance(0, 0.14);
    } else if (phase === 'arrive') {
      this.cancelTransitionFx();
      this.climaxSwitchPendingUntil = 0;
      this.climaxReleaseWindow = null;
      this.balance(0, 0.04);
    } else if (phase === 'settle') {
      this.balance(this.deck.beatSec, 0.015);
    } else {
      this.balance(this.deck.barSec, 0.35);
    }
  }

  public setBattleTension(level: BgmTensionLevel): void {
    if (this.tension === level) return;
    this.tension = level;
    if (this.sceneMode !== 'battle') return;
    if (level === 'high') this.triggerNormalToClimax();
    else this.triggerClimaxToNormal();
  }

  public setBriefingMuffled(active: boolean): void {
    if (this.muffled === active) return;
    this.muffled = active;
    this.retune(HELD_TAU_SEC);
  }

  /** Makes room for a blow; a deeper or longer one that is still going on wins. */
  public duck(amount = 0.45, durationSec = 2): void {
    if (!this.ctx || !this.ducking) return;
    const now = this.ctx.currentTime;
    this.duckDepth = now < this.duckUntil ? Math.max(this.duckDepth, amount) : amount;
    this.duckUntil = Math.max(this.duckUntil, now + durationSec);
    const { gain } = this.ducking;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(1 - Math.min(1, this.duckDepth), now, 0.02);
    gain.setTargetAtTime(1, this.duckUntil, 0.16);
  }

  public setVolume(v: number): void {
    this.volume = Math.min(1, Math.max(0, v));
    if (this.ctx && this.volumeGain) {
      this.volumeGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public getSceneMode(): BgmSceneMode {
    return this.sceneMode;
  }

  public getCountryTrack(): BgmCountryTrack {
    return this.countryTrack;
  }

  public getActiveTrackId(): BgmTrackId {
    return resolveActiveBgmTrackId(this.sceneMode, this.countryTrack);
  }

  public getBriefingMuffled(): boolean {
    return this.muffled;
  }

  public getBattleTension(): BgmTensionLevel {
    return this.tension;
  }

  public getBattlePhase(): BgmBattlePhase {
    return this.phase;
  }

  public dispose(): void {
    this.stop(0);
    this.ctx?.removeEventListener?.('statechange', this.onStateChange);
    this.volumeGain?.disconnect();
    this.ctx = null;
    this.tone = null;
    this.held = null;
    this.ducking = null;
    this.volumeGain = null;
    this.noiseBuffer = null;
    this.buffers.clear();
  }
}

export default BgmEngine;
