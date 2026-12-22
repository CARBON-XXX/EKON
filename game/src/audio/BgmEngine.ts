/**
 * Standalone 3-Track Web Audio BGM Controller for EKON.
 *
 * Manages 1 shared archival Menu/Dossier track + 2 serene Baroque Chamber x RimWorld Battle tracks:
 *   - `dossier`       (`./assets/audio/bgm_dossier.mp3`)       — ExhibitHome & CountrySelectView (Original Dm 90 BPM Papers Please x KARDS, quietened)
 *   - `baroque_study` (`./assets/audio/bgm_baroque_study.mp3`) — Battle 1: Baroque G Major Study (4/4, 72 BPM, lute + continuo + wooden flute)
 *   - `baroque_salon` (`./assets/audio/bgm_baroque_salon.mp3`) — Battle 2: Baroque D Major Sarabande (3/4, 76 BPM, lute-stop harp + solo cello)
 *
 * Dual-Deck Signal Graph:
 *   [Deck A: source -> deckGainA] --+
 *                                   +--> sceneFilter(LP) -> briefingGain -> duckGain -> volumeGain -> destination
 *   [Deck B: source -> deckGainB] --+
 *
 * Features:
 * - RimWorld OST minimalist pacing: strictly non-repeating 2-track alternation in battle with
 *   a peaceful 4.5-6.0s silence gap between tracks so the room breathes naturally.
 * - Eager raw MP3 pre-fetching (`prefetchRaw()`) BEFORE `AudioContext` is created/unlocked.
 * - NEVER schedules `AudioBufferSourceNode.start()` or gain ramps into a suspended `AudioContext`;
 *   listens to `ctx.statechange` AND `ctx.resume().then(...)`, pre-decoding while suspended and
 *   launching immediately the instant `ctx.state === 'running'`.
 * - Smooth crossfades (1.5s) on `menu <-> battle` transitions.
 * - Non-destructive briefing muffling (`setBriefingMuffled`) via LP ~950 Hz + 0.55x gain.
 * - Zero external dependencies; 100% safe no-op in headless/non-DOM environments.
 */

export type BgmTrackId = 'dossier' | 'baroque_study' | 'baroque_salon';
export type BgmSceneMode = 'menu' | 'battle';
export type BgmTensionLevel = 'normal' | 'high';

export const BGM_TRACK_URLS: Record<BgmTrackId, string> = {
  dossier: './assets/audio/bgm_dossier.mp3',
  baroque_study: './assets/audio/bgm_baroque_study.mp3',
  baroque_salon: './assets/audio/bgm_baroque_salon.mp3',
};

export const DEFAULT_BGM_URL = BGM_TRACK_URLS.dossier;

const BATTLE_TRACK_IDS: readonly BgmTrackId[] = ['baroque_study', 'baroque_salon'];

export interface BgmEngineOptions {
  /** Override any track URL(s). Defaults to `BGM_TRACK_URLS`. */
  urls?: Partial<Record<BgmTrackId, string>>;
  /** Legacy single-URL override (maps to `baroque_study` if provided). */
  url?: string;
  /** Initial linear volume multiplier (0..1). Defaults to `1.0`. */
  initialVolume?: number;
  /** Initial scene mode (`'menu'` or `'battle'`). Defaults to `'menu'`. */
  initialSceneMode?: BgmSceneMode;
  /** Initial battle tension level (`'normal'` or `'high'`). Defaults to `'normal'`. */
  initialTension?: BgmTensionLevel;
  /** Default fade-in duration in seconds for `start()`. Defaults to `1.2`. */
  defaultFadeInSec?: number;
  /** Default fade-out duration in seconds for `stop()`. Defaults to `0.6`. */
  defaultFadeOutSec?: number;
  /** Crossfade duration between menu and battle tracks in seconds. Defaults to `1.6`. */
  crossfadeSec?: number;
  /** Minimum peaceful RimWorld-style silence gap between battle tracks in seconds. Defaults to `4.5`. */
  gapMinSec?: number;
  /** Maximum peaceful RimWorld-style silence gap between battle tracks in seconds. Defaults to `6.0`. */
  gapMaxSec?: number;
}

interface ActiveDeck {
  trackId: BgmTrackId;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

const FILTER_OPEN_HZ = 11500;
const FILTER_OPEN_Q = 0.65;
const FILTER_BRIEFING_HZ = 950;
const FILTER_BRIEFING_Q = 0.62;
const BRIEFING_GAIN_DUCKED = 0.55;
const MENU_BREATH_GAP_SEC = 4.0;

const BRIEFING_TRANSITION_TAU_SEC = 0.28;
const VOLUME_TRANSITION_TAU_SEC = 0.05;
const DUCK_ATTACK_SEC = 0.06;
const DUCK_RELEASE_SEC = 0.48;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export class BgmEngine {
  private ctx: AudioContext | null = null;
  private destination: AudioNode | null = null;

  private sceneFilter: BiquadFilterNode | null = null;
  private briefingGain: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private volumeGain: GainNode | null = null;

  private activeDeck: ActiveDeck | null = null;
  private fadingDecks = new Set<ActiveDeck>();

  // Raw MP3 ArrayBuffers can be eagerly prefetched BEFORE AudioContext exists/unlocks
  private rawBuffers = new Map<BgmTrackId, ArrayBuffer>();
  private rawPromises = new Map<BgmTrackId, Promise<ArrayBuffer | null>>();

  // Decoded Web AudioBuffers (ready for instant <1ms launch once ctx.state === 'running')
  private buffers = new Map<BgmTrackId, AudioBuffer>();
  private decodePromises = new Map<BgmTrackId, Promise<AudioBuffer | null>>();

  private readonly urls: Record<BgmTrackId, string>;
  private readonly defaultFadeInSec: number;
  private readonly defaultFadeOutSec: number;
  private readonly crossfadeSec: number;
  private readonly gapMinSec: number;
  private readonly gapMaxSec: number;

  private sceneMode: BgmSceneMode;
  private battleTension: BgmTensionLevel;
  private briefingMuffled = false;
  private volume: number;

  private wantPlaying = false;
  private pendingFadeInSec: number;
  private transitionSeq = 0;
  private gapTimer: ReturnType<typeof setTimeout> | null = null;
  private duckRestoreAt = 0;
  private disposed = false;

  // Strictly non-repeating 2-track battle alternation state
  private nextBattleTrack: BgmTrackId;
  private lastBattleTrack: BgmTrackId | null = null;
  private backgroundPreloadStarted = false;

  private readonly boundOnCtxStateChange: () => void;

  constructor(
    ctx?: AudioContext | null,
    destination?: AudioNode | null,
    options: BgmEngineOptions = {},
  ) {
    this.urls = {
      ...BGM_TRACK_URLS,
      ...(options.url ? { baroque_study: options.url } : {}),
      ...(options.urls ?? {}),
    };
    this.volume = clamp(options.initialVolume ?? 1.0, 0, 1);
    this.sceneMode = options.initialSceneMode ?? 'menu';
    this.battleTension = options.initialTension ?? 'normal';
    this.defaultFadeInSec = Math.max(0, options.defaultFadeInSec ?? 1.2);
    this.defaultFadeOutSec = Math.max(0, options.defaultFadeOutSec ?? 0.6);
    this.crossfadeSec = Math.max(0.2, options.crossfadeSec ?? 1.6);
    this.gapMinSec = Math.max(0.1, options.gapMinSec ?? 4.5);
    this.gapMaxSec = Math.max(this.gapMinSec, options.gapMaxSec ?? 6.0);
    this.pendingFadeInSec = this.defaultFadeInSec;
    this.nextBattleTrack = BATTLE_TRACK_IDS[Math.random() < 0.5 ? 0 : 1];

    this.boundOnCtxStateChange = () => {
      this.handleCtxStateChange();
    };

    if (ctx && destination) {
      this.attach(ctx, destination);
    }
  }

  /**
   * Eagerly fetch raw MP3 bytes into memory BEFORE AudioContext is created or unlocked,
   * so playback starts instantaneously the moment AudioContext transitions to `'running'`.
   */
  public async prefetchRaw(trackId?: BgmTrackId): Promise<boolean> {
    const primary: BgmTrackId =
      trackId ?? (this.sceneMode === 'menu' ? 'dossier' : this.peekNextBattleTrack());
    const ab = await this.fetchRawBuffer(primary);
    return ab !== null;
  }

  /**
   * Attach (or re-attach) to an AudioContext and destination node (typically AudioDirector's `bgmGain`).
   * Safe to call lazily after user-gesture AudioContext unlock or early during boot.
   */
  public attach(ctx: AudioContext, destination: AudioNode): void {
    if (this.disposed) return;
    if (this.ctx === ctx && this.destination === destination && this.volumeGain) {
      return;
    }

    const switchingCtx = this.ctx !== null && this.ctx !== ctx;
    this.teardownGraph();
    if (switchingCtx) {
      this.buffers.clear();
      this.decodePromises.clear();
      this.backgroundPreloadStarted = false;
    }

    this.ctx = ctx;
    this.destination = destination;

    try {
      const muffled = this.isEffectiveBriefingMuffled();

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = muffled ? FILTER_BRIEFING_HZ : FILTER_OPEN_HZ;
      filter.Q.value = muffled ? FILTER_BRIEFING_Q : FILTER_OPEN_Q;

      const bGain = ctx.createGain();
      bGain.gain.value = muffled ? BRIEFING_GAIN_DUCKED : 1.0;

      const dGain = ctx.createGain();
      dGain.gain.value = 1.0;

      const vGain = ctx.createGain();
      vGain.gain.value = this.volume;

      filter.connect(bGain);
      bGain.connect(dGain);
      dGain.connect(vGain);
      vGain.connect(destination);

      this.sceneFilter = filter;
      this.briefingGain = bGain;
      this.duckGain = dGain;
      this.volumeGain = vGain;

      if (typeof ctx.addEventListener === 'function') {
        ctx.addEventListener('statechange', this.boundOnCtxStateChange);
      }
    } catch {
      this.teardownGraph();
      return;
    }

    if (this.wantPlaying) {
      this.start(this.pendingFadeInSec);
    }
  }

  /**
   * Preload and decode the requested track (or the active scene's primary track if omitted) first,
   * then lazily warm up remaining tracks in the background so startup is instant.
   */
  public async preload(trackId?: BgmTrackId): Promise<boolean> {
    const primary: BgmTrackId =
      trackId ?? (this.sceneMode === 'menu' ? 'dossier' : this.peekNextBattleTrack());
    if (!this.ctx) {
      return this.prefetchRaw(primary);
    }
    const buf = await this.loadTrackBuffer(primary);
    if (buf) {
      this.kickoffBackgroundPreload(primary);
    }
    return buf !== null;
  }

  /**
   * Start playback for the active scene (`dossier` in `'menu'`, alternating Baroque duo in `'battle'`)
   * with a smooth fade-in.
   *
   * Safe against Chrome autoplay suspension: NEVER schedules a source into a suspended context;
   * prefetches & pre-decodes immediately, requests `ctx.resume()`, and launches seamlessly the
   * instant `ctx.state === 'running'`. Repeated calls recover cleanly if audio was suspended.
   */
  public start(fadeSec?: number): void {
    if (this.disposed) return;
    const fade = Math.max(0, fadeSec ?? this.defaultFadeInSec);
    this.wantPlaying = true;
    this.pendingFadeInSec = fade;

    const primaryTrack: BgmTrackId =
      this.sceneMode === 'menu' ? 'dossier' : this.peekNextBattleTrack();

    void this.fetchRawBuffer(primaryTrack);

    if (!this.ctx || !this.sceneFilter) return;

    void this.loadTrackBuffer(primaryTrack);

    if (this.ctx.state !== 'running') {
      this.requestResumeAndLaunch();
      return;
    }

    if (this.activeDeck) {
      this.rampDeckGainTo(this.activeDeck, 1.0, Math.min(fade, 0.35));
      return;
    }

    if (this.gapTimer !== null) {
      return;
    }

    this.beginActiveScenePlayback(fade, false);
  }

  /**
   * Smoothly fade out and stop active BGM playback and cancel any pending inter-track gap timer.
   */
  public stop(fadeSec?: number): void {
    this.wantPlaying = false;
    this.transitionSeq += 1;
    this.clearGapTimer();

    const fade = Math.max(0, fadeSec ?? this.defaultFadeOutSec);
    if (this.activeDeck) {
      const deck = this.activeDeck;
      this.activeDeck = null;
      this.fadeOutAndRetireDeck(deck, fade);
    }
    for (const deck of Array.from(this.fadingDecks)) {
      this.fadeOutAndRetireDeck(deck, Math.min(fade, 0.25));
    }
  }

  /**
   * Smoothly crossfade between `'menu'` (`bgm_dossier`) and `'battle'` (2-track Baroque alternation).
   * Shared screens (`home` & `country_select`) both pass `'menu'` and never restart the track.
   */
  public setSceneMode(mode: BgmSceneMode): void {
    if (this.sceneMode === mode) return;
    this.sceneMode = mode;

    if (mode === 'menu' && this.briefingMuffled) {
      this.briefingMuffled = false;
    }
    this.applyBriefingFilterState();

    const targetPreview: BgmTrackId =
      mode === 'menu' ? 'dossier' : this.peekNextBattleTrack();
    if (!this.wantPlaying || !this.ctx || !this.sceneFilter || this.disposed) {
      return;
    }

    if (this.ctx.state !== 'running') {
      void this.loadTrackBuffer(targetPreview);
      this.requestResumeAndLaunch();
      return;
    }

    this.clearGapTimer();
    const targetTrack: BgmTrackId =
      mode === 'menu' ? 'dossier' : this.drawNextBattleTrack();

    if (this.activeDeck && this.activeDeck.trackId === targetTrack) {
      return;
    }

    this.launchTrack(targetTrack, this.crossfadeSec, true);
  }

  /**
   * Smoothly apply/remove archival low-pass muffling + gentle ducking when `SubturnBriefingModal`
   * is open in battle. NEVER cuts or switches the currently playing track!
   */
  public setBriefingMuffled(active: boolean): void {
    const next = Boolean(active);
    if (this.briefingMuffled === next) return;
    this.briefingMuffled = next;
    this.applyBriefingFilterState();
  }

  /**
   * Record battle crisis tension (`'normal'` or `'high'`) without interrupting the serene
   * Baroque chamber flow or forcing a dark/gloomy track switch.
   */
  public setBattleTension(level: BgmTensionLevel): void {
    this.battleTension = level;
  }

  /**
   * Temporarily duck BGM volume during prominent policy audio clips or victory/defeat stingers.
   *
   * @param amount Attenuation depth in `[0, 0.9]` (e.g. `0.45` ducks BGM by 45% to `0.55x`).
   * @param durationSec Hold duration in seconds before smoothly recovering back to `1.0`.
   */
  public duck(amount = 0.45, durationSec = 2.0): void {
    if (this.disposed || !this.ctx || !this.duckGain) return;

    const depth = clamp(amount, 0, 0.9);
    const hold = clamp(durationSec, 0.05, 15.0);
    const targetGain = clamp(1.0 - depth, 0.1, 1.0);

    try {
      const now = this.ctx.currentTime;
      const releaseStart = Math.max(this.duckRestoreAt, now + DUCK_ATTACK_SEC + hold);
      this.duckRestoreAt = releaseStart;

      const param = this.duckGain.gain;
      const current = clamp(param.value, 0.05, 1.0);
      param.cancelScheduledValues(now);
      param.setValueAtTime(current, now);
      const dipTarget = Math.min(current, targetGain);
      param.linearRampToValueAtTime(dipTarget, now + DUCK_ATTACK_SEC);
      param.setValueAtTime(dipTarget, releaseStart);
      param.linearRampToValueAtTime(1.0, releaseStart + DUCK_RELEASE_SEC);
    } catch {
      // Safe no-op
    }
  }

  /**
   * Set linear BGM volume multiplier in `[0, 1]`.
   */
  public setVolume(v: number): void {
    this.volume = clamp(v, 0, 1);
    if (!this.ctx || !this.volumeGain) return;
    try {
      const now = this.ctx.currentTime;
      this.volumeGain.gain.setTargetAtTime(this.volume, now, VOLUME_TRANSITION_TAU_SEC);
    } catch {
      // Safe no-op
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public getSceneMode(): BgmSceneMode {
    return this.sceneMode;
  }

  public getBriefingMuffled(): boolean {
    return this.briefingMuffled;
  }

  public getBattleTension(): BgmTensionLevel {
    return this.battleTension;
  }

  public getCurrentTrackId(): BgmTrackId | null {
    return this.activeDeck ? this.activeDeck.trackId : null;
  }

  public isLoaded(trackId?: BgmTrackId): boolean {
    if (trackId) return this.buffers.has(trackId);
    return this.buffers.size > 0;
  }

  /** Returns true when actively outputting audio or waiting in an inter-track ambient gap. */
  public isPlaying(): boolean {
    return this.wantPlaying && (this.activeDeck !== null || this.gapTimer !== null);
  }

  /** Returns true whenever playback has been requested (including while waiting for AudioContext unlock). */
  public isWantPlaying(): boolean {
    return this.wantPlaying && !this.disposed;
  }

  public dispose(): void {
    this.disposed = true;
    this.stop(0);
    this.teardownGraph();
    this.rawBuffers.clear();
    this.rawPromises.clear();
    this.buffers.clear();
    this.decodePromises.clear();
  }

  // -------------------------------------------------------------------------
  // Suspended AudioContext Recovery
  // -------------------------------------------------------------------------

  private requestResumeAndLaunch(): void {
    if (!this.ctx || this.disposed) return;
    try {
      const res = this.ctx.resume();
      if (res && typeof res.then === 'function') {
        res
          .then(() => {
            this.handleCtxStateChange();
          })
          .catch(() => {
            // Autoplay blocked until user gesture; statechange / next start() will recover
          });
      }
    } catch {
      // Ignore in closed/headless contexts
    }
  }

  private handleCtxStateChange(): void {
    if (this.disposed || !this.ctx || !this.sceneFilter) return;
    if (this.ctx.state !== 'running') return;

    this.applyBriefingFilterState();
    this.setVolume(this.volume);

    if (this.wantPlaying && !this.activeDeck && this.gapTimer === null) {
      this.beginActiveScenePlayback(this.pendingFadeInSec, false);
    }
  }

  private beginActiveScenePlayback(fadeSec: number, crossfadeFromActive: boolean): void {
    if (!this.ctx || this.ctx.state !== 'running' || this.disposed) return;
    const nextTrack: BgmTrackId =
      this.sceneMode === 'menu' ? 'dossier' : this.drawNextBattleTrack();
    this.launchTrack(nextTrack, fadeSec, crossfadeFromActive);
  }

  // -------------------------------------------------------------------------
  // Strictly Non-Repeating 2-Track Baroque Alternation
  // -------------------------------------------------------------------------

  private peekNextBattleTrack(): BgmTrackId {
    if (this.lastBattleTrack === 'baroque_study') return 'baroque_salon';
    if (this.lastBattleTrack === 'baroque_salon') return 'baroque_study';
    return this.nextBattleTrack;
  }

  private drawNextBattleTrack(): BgmTrackId {
    const pick = this.peekNextBattleTrack();
    this.lastBattleTrack = pick;
    this.nextBattleTrack = pick === 'baroque_study' ? 'baroque_salon' : 'baroque_study';
    return pick;
  }

  // -------------------------------------------------------------------------
  // Deck Playback, Crossfade & RimWorld Breathing Silence Gap
  // -------------------------------------------------------------------------

  private launchTrack(trackId: BgmTrackId, fadeSec: number, crossfadeFromActive: boolean): void {
    const seq = ++this.transitionSeq;

    const cached = this.buffers.get(trackId);
    if (cached) {
      this.mountDeck(trackId, cached, fadeSec, crossfadeFromActive);
      this.kickoffBackgroundPreload(trackId);
      return;
    }

    void this.loadTrackBuffer(trackId).then((decoded) => {
      if (!decoded || this.disposed || !this.wantPlaying || seq !== this.transitionSeq) {
        return;
      }
      this.mountDeck(trackId, decoded, fadeSec, crossfadeFromActive);
      this.kickoffBackgroundPreload(trackId);
    });
  }

  private mountDeck(
    trackId: BgmTrackId,
    buffer: AudioBuffer,
    fadeInSec: number,
    crossfadeFromActive: boolean,
  ): void {
    if (!this.ctx || !this.sceneFilter || this.disposed) return;

    if (this.ctx.state !== 'running') {
      this.requestResumeAndLaunch();
      return;
    }

    if (this.activeDeck) {
      const prev = this.activeDeck;
      this.activeDeck = null;
      this.fadeOutAndRetireDeck(prev, crossfadeFromActive ? fadeInSec : 0.35);
    }

    try {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = false;

      const gain = this.ctx.createGain();
      if (fadeInSec <= 0.005) {
        gain.gain.setValueAtTime(1.0, now);
      } else {
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(1.0, now + fadeInSec);
      }

      src.connect(gain);
      gain.connect(this.sceneFilter);

      const deck: ActiveDeck = { trackId, source: src, gain };
      this.activeDeck = deck;

      src.onended = () => {
        this.fadingDecks.delete(deck);
        try {
          src.disconnect();
          gain.disconnect();
        } catch {
          // Ignore disconnect errors on ended nodes
        }

        if (this.activeDeck !== deck) {
          return;
        }
        this.activeDeck = null;

        if (!this.wantPlaying || this.disposed) return;
        this.scheduleNextTrackAfterAmbientGap();
      };

      src.start(now);
    } catch {
      this.activeDeck = null;
    }
  }

  private scheduleNextTrackAfterAmbientGap(): void {
    this.clearGapTimer();
    const seq = this.transitionSeq;

    const gapSec =
      this.sceneMode === 'battle'
        ? this.gapMinSec + Math.random() * (this.gapMaxSec - this.gapMinSec)
        : MENU_BREATH_GAP_SEC;

    const nextTrack: BgmTrackId =
      this.sceneMode === 'menu' ? 'dossier' : this.drawNextBattleTrack();
    void this.loadTrackBuffer(nextTrack);

    this.gapTimer = globalThis.setTimeout(() => {
      this.gapTimer = null;
      if (this.disposed || !this.wantPlaying || seq !== this.transitionSeq) {
        return;
      }
      if (!this.ctx || this.ctx.state !== 'running') {
        this.requestResumeAndLaunch();
        return;
      }
      this.launchTrack(nextTrack, Math.min(this.defaultFadeInSec, 1.2), false);
    }, Math.round(gapSec * 1000));
  }

  private clearGapTimer(): void {
    if (this.gapTimer !== null) {
      globalThis.clearTimeout(this.gapTimer);
      this.gapTimer = null;
    }
  }

  private fadeOutAndRetireDeck(deck: ActiveDeck, fadeSec: number): void {
    if (!this.ctx) {
      try {
        deck.source.stop();
        deck.source.disconnect();
        deck.gain.disconnect();
      } catch {
        // Ignore
      }
      return;
    }

    this.fadingDecks.add(deck);
    try {
      const now = this.ctx.currentTime;
      const param = deck.gain.gain;
      param.cancelScheduledValues(now);
      const current = clamp(param.value, 0.0001, 1.0);
      param.setValueAtTime(current, now);

      if (fadeSec <= 0.005) {
        param.setValueAtTime(0, now);
        deck.source.stop(now);
      } else {
        param.linearRampToValueAtTime(0.0001, now + fadeSec);
        deck.source.stop(now + fadeSec + 0.025);
      }
    } catch {
      this.fadingDecks.delete(deck);
    }
  }

  private rampDeckGainTo(deck: ActiveDeck, target: number, durationSec: number): void {
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const param = deck.gain.gain;
      param.cancelScheduledValues(now);
      param.setValueAtTime(clamp(param.value, 0.0001, 1.0), now);
      param.linearRampToValueAtTime(clamp(target, 0.0001, 1.0), now + Math.max(0.02, durationSec));
    } catch {
      // Safe no-op
    }
  }

  // -------------------------------------------------------------------------
  // Briefing Muffling & Eager Raw + Lazy Decode Pipeline
  // -------------------------------------------------------------------------

  private isEffectiveBriefingMuffled(): boolean {
    return this.briefingMuffled && this.sceneMode === 'battle';
  }

  private applyBriefingFilterState(): void {
    if (!this.ctx || !this.sceneFilter || !this.briefingGain) return;
    try {
      const now = this.ctx.currentTime;
      const muffled = this.isEffectiveBriefingMuffled();
      this.sceneFilter.frequency.setTargetAtTime(
        muffled ? FILTER_BRIEFING_HZ : FILTER_OPEN_HZ,
        now,
        BRIEFING_TRANSITION_TAU_SEC,
      );
      this.sceneFilter.Q.setTargetAtTime(
        muffled ? FILTER_BRIEFING_Q : FILTER_OPEN_Q,
        now,
        BRIEFING_TRANSITION_TAU_SEC,
      );
      this.briefingGain.gain.setTargetAtTime(
        muffled ? BRIEFING_GAIN_DUCKED : 1.0,
        now,
        BRIEFING_TRANSITION_TAU_SEC,
      );
    } catch {
      // Safe no-op
    }
  }

  private fetchRawBuffer(trackId: BgmTrackId): Promise<ArrayBuffer | null> {
    const cached = this.rawBuffers.get(trackId);
    if (cached) return Promise.resolve(cached);

    const inflight = this.rawPromises.get(trackId);
    if (inflight) return inflight;

    if (this.disposed || typeof fetch !== 'function') {
      return Promise.resolve(null);
    }

    const url = this.urls[trackId];
    const req = fetch(url)
      .then((res) => {
        if (!res.ok) return null;
        return res.arrayBuffer();
      })
      .then((ab) => {
        if (ab && !this.disposed) {
          this.rawBuffers.set(trackId, ab);
        }
        this.rawPromises.delete(trackId);
        return ab ?? null;
      })
      .catch(() => {
        this.rawPromises.delete(trackId);
        return null;
      });

    this.rawPromises.set(trackId, req);
    return req;
  }

  private loadTrackBuffer(trackId: BgmTrackId): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(trackId);
    if (cached) return Promise.resolve(cached);

    const inflight = this.decodePromises.get(trackId);
    if (inflight) return inflight;

    if (this.disposed || !this.ctx) {
      return Promise.resolve(null);
    }

    const ctx = this.ctx;
    const req = this.fetchRawBuffer(trackId)
      .then((ab) => {
        if (!ab || this.disposed) return null;
        return ctx.decodeAudioData(ab.slice(0));
      })
      .then((decoded) => {
        if (decoded && !this.disposed) {
          this.buffers.set(trackId, decoded);
        }
        this.decodePromises.delete(trackId);
        return decoded ?? null;
      })
      .catch(() => {
        this.decodePromises.delete(trackId);
        return null;
      });

    this.decodePromises.set(trackId, req);
    return req;
  }

  private kickoffBackgroundPreload(excludeTrack: BgmTrackId): void {
    if (excludeTrack === 'dossier' || this.backgroundPreloadStarted || this.disposed) return;
    this.backgroundPreloadStarted = true;

    const rest: BgmTrackId[] = (['dossier', ...BATTLE_TRACK_IDS] as BgmTrackId[]).filter(
      (id) => id !== excludeTrack && !this.buffers.has(id),
    );
    void (async () => {
      for (const id of rest) {
        if (this.disposed) return;
        await this.loadTrackBuffer(id);
      }
    })();
  }

  private teardownGraph(): void {
    this.clearGapTimer();
    if (this.ctx && typeof this.ctx.removeEventListener === 'function') {
      try {
        this.ctx.removeEventListener('statechange', this.boundOnCtxStateChange);
      } catch {
        // Ignore
      }
    }

    const allDecks: ActiveDeck[] = [
      ...(this.activeDeck ? [this.activeDeck] : []),
      ...Array.from(this.fadingDecks),
    ];
    this.activeDeck = null;
    this.fadingDecks.clear();

    for (const deck of allDecks) {
      try {
        deck.source.onended = null;
        deck.source.stop();
        deck.source.disconnect();
        deck.gain.disconnect();
      } catch {
        // Ignore
      }
    }
    try {
      this.sceneFilter?.disconnect();
      this.briefingGain?.disconnect();
      this.duckGain?.disconnect();
      this.volumeGain?.disconnect();
    } catch {
      // Ignore
    }
    this.sceneFilter = null;
    this.briefingGain = null;
    this.duckGain = null;
    this.volumeGain = null;
    this.ctx = null;
    this.destination = null;
  }
}

export default BgmEngine;
