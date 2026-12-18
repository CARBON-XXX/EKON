import type { CardId, GameEvent } from '../engine/types';
import { BgmEngine, type BgmSceneMode, type BgmTensionLevel } from './BgmEngine';

export type AudioMode = 'FULL' | 'TABLETOP' | 'MUTE';
export type AudioSceneMode = BgmSceneMode;
export type AudioBattleTension = BgmTensionLevel;

export type AudioThemeKey =
  | 'atm_freeze'
  | 'crowd_protest'
  | 'radio_speech'
  | 'printing_press'
  | 'vault_lock'
  | 'bell_default'
  | 'mist_whisper'
  | 'policy_decree';

export type AudioSfxKey =
  | 'hover'
  | 'card_deploy'
  | 'stamp_slam'
  | 'flip_click'
  | 'wax_crack'
  | 'gold_clink'
  | 'pen_write'
  | 'danger_pulse'
  | 'victory'
  | 'defeat';

export interface PlayThemeOptions {
  /** Optional relative cue gain multiplier (e.g. `0.78` for softer enemy/crisis triggers). */
  gainScale?: number;
}

export const AMBIENT_CLIP_URL = './assets/audio/ambient_warroom.wav';

export const AUDIO_CLIP_PATHS: Record<AudioThemeKey, string> = {
  atm_freeze: './assets/audio/theme_atm_freeze.wav',
  crowd_protest: './assets/audio/theme_crowd_protest.wav',
  radio_speech: './assets/audio/theme_radio_speech.wav',
  printing_press: './assets/audio/theme_printing_press.wav',
  vault_lock: './assets/audio/theme_vault_lock.wav',
  bell_default: './assets/audio/theme_bell_default.wav',
  mist_whisper: './assets/audio/theme_mist_whisper.wav',
  policy_decree: './assets/audio/theme_policy_decree.wav',
};

export const AUDIO_SFX_PATHS: Record<AudioSfxKey, string> = {
  hover: './assets/audio/sfx_hover.wav',
  card_deploy: './assets/audio/sfx_card_deploy.wav',
  stamp_slam: './assets/audio/sfx_stamp_slam.wav',
  flip_click: './assets/audio/sfx_flip_click.wav',
  wax_crack: './assets/audio/sfx_wax_crack.wav',
  gold_clink: './assets/audio/sfx_gold_clink.wav',
  pen_write: './assets/audio/sfx_pen_write.wav',
  danger_pulse: './assets/audio/sfx_danger_pulse.wav',
  victory: './assets/audio/sfx_victory.wav',
  defeat: './assets/audio/sfx_defeat.wav',
};

/**
 * Exhaustive card-to-theme mapping covering all 36 catalog cards + 1 token.
 * Layer 2 warm archival policy & enemy clips play in 'FULL' mode (4.80s–5.35s with lush decay tails).
 * Vocal archival radio (`radio_speech`) is restricted STRICTLY to Argentina's 3 iconic
 * historical broadcast cards (`ar1_austral_plan`, `ar2_imf_blindaje`, `ar1_bcra_nationalize`).
 */
export const CARD_AUDIO_THEME_MAP: Record<CardId, AudioThemeKey> = {
  // Global (10) — zero human speech on generic policy cards
  gl_deficit_print: 'printing_press',
  gl_rate_hike: 'policy_decree',
  gl_fiscal_austerity: 'policy_decree',
  gl_fx_intervene: 'bell_default',
  gl_price_control: 'policy_decree',
  gl_reserve_pool: 'vault_lock',
  gl_ela_window: 'vault_lock',
  gl_tax_bureau: 'policy_decree',
  gl_capital_control: 'atm_freeze',
  gl_debt_restructure: 'bell_default',

  // Argentina Stage 1 (6)
  ar1_bcra_nationalize: 'radio_speech', // Iconic historic Argentine broadcast #1
  ar1_rodrigazo_adjust: 'crowd_protest',
  ar1_austral_plan: 'radio_speech', // Iconic historic Argentine broadcast #2
  ar1_price_commission: 'policy_decree',
  ar1_plan_bonex: 'atm_freeze',
  ar1_indep_charter_draft: 'policy_decree',

  // Argentina Stage 2 (6 + 1 token)
  ar2_currency_board: 'vault_lock',
  ar2_imf_blindaje: 'radio_speech', // Iconic historic Argentine broadcast #3
  ar2_patacones: 'printing_press',
  ar2_corralito: 'atm_freeze',
  ar2_sovereign_default: 'bell_default',
  ar2_pesification_shock: 'crowd_protest',
  ar2_corralito_gate: 'atm_freeze',

  // Cross-Country Comparators (5)
  intl_chile_float: 'policy_decree',
  intl_sweden_securum: 'vault_lock',
  intl_brazil_urv: 'policy_decree',
  intl_germany_rentenmark: 'policy_decree',
  intl_swiss_ela: 'vault_lock',

  // Enemy Minions (6)
  em_fiscal_deficit: 'printing_press',
  em_wage_price_spiral: 'crowd_protest',
  em_parallel_dollar: 'crowd_protest',
  em_sovereign_debt: 'bell_default',
  em_bank_run_mob: 'crowd_protest',
  em_speculative_attack: 'mist_whisper',

  // Curses (3)
  curse_patacon: 'printing_press',
  curse_black_fx: 'mist_whisper',
  curse_capital_flight: 'mist_whisper',
};

// Bumped to v2 so any stale 'MUTE' persisted in Round 1 testing never silences real users.
const STORAGE_KEY = 'ar_macro_game_audio_mode_v2';

// Round 2 Hi-Fi Studio Mix Targets (#51):
// - Ambient slashed to ~1/15th (0.032 FULL / 0.05 TABLETOP) + 680 Hz LP dark room warmth only.
// - BGM kept peaceful & RimWorld-paced (0.20 Menu / 0.18 Battle / 0.10 TABLETOP).
// - Tabletop Foley SFX clean, punchy Hi-Fi 44.1 kHz (0.34, HP 45 Hz only — ZERO low-pass muffling!).
// - Non-speech Policy & Enemy themes clean Hi-Fi 44.1 kHz (0.28, HP 55 Hz -> clean comp — ZERO LP/tape mud!),
//   with dedicated vintage radio branch (HP 220 Hz -> LP 3400 Hz -> gentle tape) ONLY for `radio_speech`.
const MASTER_GAIN_ACTIVE = 0.92;
const AMBIENT_GAIN_FULL = 0.032;
const AMBIENT_GAIN_TABLETOP = 0.05;
const BGM_GAIN_FULL_MENU = 0.20;
const BGM_GAIN_FULL_BATTLE = 0.18;
const BGM_GAIN_TABLETOP = 0.10;
const SFX_BUS_GAIN = 0.34;
const THEME_GAIN_CAP = 0.28;

const THEME_OVERLAP_FADEOUT_SEC = 0.85;
const HOVER_COOLDOWN_MS = 45;
const PEN_WRITE_COOLDOWN_MS = 160;
const PEN_WRITE_FADEOUT_SEC = 0.08;

const SFX_CUE_GAINS: Record<AudioSfxKey, number> = {
  hover: 0.44,
  card_deploy: 0.72,
  stamp_slam: 0.88,
  flip_click: 0.62,
  wax_crack: 0.72,
  gold_clink: 0.66,
  pen_write: 0.22,
  danger_pulse: 0.76,
  victory: 0.86,
  defeat: 0.86,
};

const THEME_CUE_GAINS: Record<AudioThemeKey, number> = {
  policy_decree: 0.92,
  vault_lock: 0.90,
  printing_press: 0.86,
  radio_speech: 0.82,
  atm_freeze: 0.86,
  bell_default: 0.84,
  mist_whisper: 0.78,
  crowd_protest: 0.78,
};

interface ActiveThemeVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  fadingOut: boolean;
}

type AudioModeListener = (mode: AudioMode) => void;

function createTapeSaturationCurve(amount = 2): Float32Array<ArrayBuffer> {
  const samples = 512;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    // Ultra-gentle analog warmth without adding harsh upper harmonics
    curve[i] = ((3 + amount) * x * 0.38) / (1 + amount * Math.abs(x) * 0.38);
  }
  return curve;
}

function detectQueryMute(): boolean {
  try {
    if (typeof window !== 'undefined' && window.location && typeof window.location.search === 'string') {
      const params = new URLSearchParams(window.location.search);
      const val = params.get('mute');
      return val === '1' || val === 'true';
    }
  } catch {
    // Ignore non-browser environments
  }
  return false;
}

function readPersistedMode(): AudioMode {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'FULL' || saved === 'TABLETOP' || saved === 'MUTE') {
        return saved;
      }
    }
  } catch {
    // Ignore storage restriction in sandboxed/headless environments
  }
  return 'FULL';
}

function writePersistedMode(mode: AudioMode): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, mode);
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * 4-Bus Offline Hi-Fi Audio Director for EKON (#51 Studio Mix):
 * - Bus 1 (Ambient): Whisper-quiet 680 Hz LP dark oak study room warmth (`ambientGain = 0.032 / 0.05`)
 * - Bus 2 (BGM): Quiet RimWorld-paced 3-track BGM (Original Dm Dossier + 2 Baroque Major Battle tracks, `bgmGain = 0.20 / 0.18 / 0.10`)
 * - Bus 3 (SFX): Clean, punchy 44.1 kHz CC0/PD tabletop Foley WAVs (`HP 45 Hz -> sfxGain = 0.34`, ZERO low-pass muffling!)
 * - Bus 4 (Split Themes, `themeGain = 0.28`, 0.85s smooth overlap cross-dissolve):
 *     - Bus 4A (`themeHiFiInput`): Clean transparent 44.1 kHz Hi-Fi chain (`HP 55 Hz -> gentle comp`, ZERO LP/tape mud) for all 7 non-speech themes
 *     - Bus 4B (`radioSpeechInput`): Dedicated vintage radio branch (`HP 220 Hz -> LP 3400 Hz -> gentle tape(3)`) ONLY for `radio_speech`
 * - Auto-play resilient: eager raw MP3 prefetch, automatic boot startup attempt, capture-phase multi-event
 *   gesture unlock, `AudioContext.statechange` recovery, and session-only `?mute=1` query mute.
 */
export class AudioDirector {
  private mode: AudioMode;
  private sessionMutedByQuery: boolean;
  private sceneMode: AudioSceneMode = 'menu';
  private briefingMuffled = false;
  private battleTension: AudioBattleTension = 'normal';

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxInput: AudioNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private themeHiFiInput: AudioNode | null = null;
  private radioSpeechInput: AudioNode | null = null;
  private radioGain: GainNode | null = null;
  private softNoiseBuffer: AudioBuffer | null = null;

  private bgmEngine: BgmEngine;

  private sfxBuffers = new Map<AudioSfxKey, AudioBuffer>();
  private loadingSfx = new Map<AudioSfxKey, Promise<AudioBuffer | null>>();
  private activePenWriteVoice: ActiveThemeVoice | null = null;

  private themeBuffers = new Map<AudioThemeKey, AudioBuffer>();
  private loadingThemes = new Map<AudioThemeKey, Promise<AudioBuffer | null>>();
  private activeThemeVoices = new Set<ActiveThemeVoice>();

  private ambientBuffer: AudioBuffer | null = null;
  private loadingAmbient: Promise<AudioBuffer | null> | null = null;
  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientFadeGain: GainNode | null = null;
  private wantAmbientPlaying = false;

  private listeners = new Set<AudioModeListener>();
  private unlockBound = false;
  private preloadStarted = false;
  private backgroundPaused = false;
  private wasRunningBeforeBgPause = false;
  private bgmStoppedForBgPause = false;
  private lastHoverAtMs = -Infinity;
  private lastPenWriteAtMs = -Infinity;

  private readonly boundOnCtxStateChange: () => void;

  constructor(initialMode?: AudioMode) {
    this.sessionMutedByQuery = initialMode === undefined && detectQueryMute();
    this.mode = initialMode ?? (this.sessionMutedByQuery ? 'MUTE' : readPersistedMode());

    this.bgmEngine = new BgmEngine(null, null, {
      initialVolume: 1.0,
      initialSceneMode: this.sceneMode,
      initialTension: this.battleTension,
    });

    this.boundOnCtxStateChange = () => {
      if (this.backgroundPaused) {
        if (this.ctx && this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        }
        return;
      }
      if (this.ctx && this.ctx.state === 'running') {
        this.onContextRunning();
      }
    };

    this.bindGestureUnlock();

    if (this.mode !== 'MUTE') {
      // Eagerly fetch menu BGM bytes immediately so unlock latency is <1ms
      void this.bgmEngine.prefetchRaw('dossier');
      // Attempt immediate auto-start (succeeds automatically if browser permits autoplay or navigation carried activation)
      if (typeof window !== 'undefined') {
        Promise.resolve().then(() => {
          this.tryAutoStart();
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // Mode & Scene State Management
  // -------------------------------------------------------------------------

  public getMode(): AudioMode {
    return this.mode;
  }

  public isSessionMutedByQuery(): boolean {
    return this.sessionMutedByQuery;
  }

  public setMode(next: AudioMode): void {
    if (this.mode === next) return;
    this.mode = next;
    // Explicit user toggle overrides any initial ?mute=1 query flag and persists cleanly
    this.sessionMutedByQuery = false;
    writePersistedMode(next);

    if (next === 'MUTE') {
      this.wasRunningBeforeBgPause = false;
      this.bgmStoppedForBgPause = false;
      this.fadeOutPenWriteVoice(PEN_WRITE_FADEOUT_SEC);
      this.fadeOutThemeVoices(0.35);
      this.stopAmbient(0.35);
      this.bgmEngine.stop(0.4);
    } else if (next === 'TABLETOP') {
      this.fadeOutThemeVoices(0.35);
      if (!this.backgroundPaused) {
        this.resumeAndStartBeds(0.9);
      }
    } else {
      // FULL
      if (!this.backgroundPaused) {
        this.resumeAndStartBeds(0.9);
      }
    }

    this.applyGainForMode();
    for (const fn of this.listeners) {
      try {
        fn(next);
      } catch {
        // Ignore subscriber error
      }
    }
  }

  public cycleMode(): AudioMode {
    const order: AudioMode[] = ['FULL', 'TABLETOP', 'MUTE'];
    const next = order[(order.indexOf(this.mode) + 1) % order.length];
    this.setMode(next);
    return next;
  }

  public subscribe(listener: AudioModeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSceneMode(): AudioSceneMode {
    return this.sceneMode;
  }

  public setSceneMode(mode: AudioSceneMode): void {
    if (this.sceneMode === mode) return;
    this.sceneMode = mode;
    try {
      this.bgmEngine.setSceneMode(mode);
    } catch {
      // Safe no-op
    }
    this.applyAmbientTone();
    this.applyBgmBusGain();
  }

  public setBriefingMuffled(active: boolean): void {
    const next = Boolean(active);
    if (this.briefingMuffled === next) return;
    this.briefingMuffled = next;
    try {
      this.bgmEngine.setBriefingMuffled(next);
    } catch {
      // Safe no-op
    }
    this.applyAmbientTone();
  }

  public getBriefingMuffled(): boolean {
    return this.briefingMuffled;
  }

  public setBattleTension(level: AudioBattleTension): void {
    if (this.battleTension === level) return;
    this.battleTension = level;
    try {
      this.bgmEngine.setBattleTension(level);
    } catch {
      // Safe no-op
    }
  }

  public getBattleTension(): AudioBattleTension {
    return this.battleTension;
  }

  public isBackgroundPaused(): boolean {
    return this.backgroundPaused;
  }

  /**
   * Suspend all Web Audio processing when the tab/window moves to the background,
   * and cleanly resume only if audio was running prior to pause and mode !== 'MUTE'.
   */
  public setBackgroundPaused(paused: boolean): void {
    const next = Boolean(paused);
    if (this.backgroundPaused === next) return;
    this.backgroundPaused = next;

    if (next) {
      this.wasRunningBeforeBgPause = Boolean(this.ctx && this.ctx.state === 'running');
      // If BgmEngine is sitting inside an inter-track silence gap timer (no active deck),
      // stop it cleanly so its setTimeout cannot call ctx.resume() while tabbed away.
      if (this.bgmEngine.isWantPlaying() && this.bgmEngine.getCurrentTrackId() === null) {
        this.bgmStoppedForBgPause = true;
        this.bgmEngine.stop(0);
      } else {
        this.bgmStoppedForBgPause = false;
      }

      if (this.ctx && this.ctx.state === 'running') {
        try {
          const p = this.ctx.suspend();
          if (p && typeof p.catch === 'function') {
            p.catch(() => {});
          }
        } catch {
          // Safe no-op in non-DOM / closed contexts
        }
      }
      return;
    }

    // Returning to foreground
    const shouldResume = this.wasRunningBeforeBgPause;
    const shouldRestartBgm = this.bgmStoppedForBgPause;
    this.wasRunningBeforeBgPause = false;
    this.bgmStoppedForBgPause = false;

    if (this.mode === 'MUTE' || !this.ctx) {
      return;
    }

    const restartGapBgmIfNeeded = () => {
      if (this.backgroundPaused || this.mode === 'MUTE') return;
      if (shouldRestartBgm && !this.bgmEngine.isPlaying()) {
        this.bgmEngine.start(0.6);
      }
    };

    if (shouldResume && this.ctx.state === 'suspended') {
      try {
        const p = this.ctx.resume();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            if (!this.backgroundPaused && this.ctx && this.ctx.state === 'running') {
              restartGapBgmIfNeeded();
            }
          }).catch(() => {});
        }
      } catch {
        // Safe no-op
      }
    } else if (shouldRestartBgm && this.ctx.state === 'running') {
      restartGapBgmIfNeeded();
    }
  }

  // -------------------------------------------------------------------------
  // Auto-Start, Gesture Unlock & 4-Bus AudioContext Graph
  // -------------------------------------------------------------------------

  private bindGestureUnlock(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const onGesture = () => {
      if (this.mode === 'MUTE') return;
      this.unlock();
    };
    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'pointerup',
      'mousedown',
      'click',
      'touchstart',
      'keydown',
    ];
    try {
      for (const ev of events) {
        window.addEventListener(ev, onGesture, { capture: true, passive: true });
      }
    } catch {
      // Ignore in non-DOM runtimes
    }
  }

  /**
   * Automatic boot startup attempt: prefetches BGM, creates AudioContext, attempts `resume()`,
   * and starts BGM + whisper-ambient immediately if browser allows autoplay (or hooks `statechange`
   * so the very first click/tap launches instantaneously).
   */
  public tryAutoStart(): void {
    if (this.mode === 'MUTE' || this.sessionMutedByQuery || this.backgroundPaused) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Arm BGM + whisper ambient intent so statechange launches them cleanly the instant ctx runs
    this.wantAmbientPlaying = true;
    void this.loadAmbientBuffer();
    this.bgmEngine.start(1.2);

    if (ctx.state === 'running') {
      this.onContextRunning();
      return;
    }

    try {
      const p = ctx.resume();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (this.ctx && this.ctx.state === 'running') {
            this.onContextRunning();
          }
        }).catch(() => {
          // Expected when Chrome requires a user gesture; capture-phase listeners will recover
        });
      }
    } catch {
      // Safe no-op
    }
  }

  public unlock(): void {
    if (this.mode === 'MUTE' || this.backgroundPaused) return;
    this.resumeAndStartBeds(1.2);
  }

  private resumeAndStartBeds(fadeSec: number): void {
    if (this.mode === 'MUTE' || this.backgroundPaused) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.wantAmbientPlaying = true;
    void this.loadAmbientBuffer();

    if (ctx.state === 'running') {
      this.onContextRunning(fadeSec);
      return;
    }

    // Request resume inside user gesture AND arm BGM intent (BgmEngine waits for running state)
    this.bgmEngine.start(fadeSec);
    try {
      const p = ctx.resume();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (this.ctx && this.ctx.state === 'running') {
            this.onContextRunning(fadeSec);
          }
        }).catch(() => {});
      }
    } catch {
      // Safe no-op
    }
  }

  private onContextRunning(fadeSec = 1.2): void {
    if (!this.ctx || this.ctx.state !== 'running' || this.mode === 'MUTE' || this.backgroundPaused) {
      return;
    }

    if (!this.preloadStarted) {
      this.preloadStarted = true;
      void this.preloadAll();
    }

    if (this.wantAmbientPlaying || !this.ambientSource) {
      this.startAmbient(Math.max(1.2, fadeSec));
    }
    if (!this.bgmEngine.isPlaying()) {
      this.bgmEngine.start(fadeSec);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;

    try {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;

      const ctx = new Ctor();

      // Master bus
      const master = ctx.createGain();
      master.gain.value = this.mode === 'MUTE' ? 0 : MASTER_GAIN_ACTIVE;
      master.connect(ctx.destination);

      // Bus 1: Whisper-Quiet Dark Study Room Tone (~1/15th old level, 680 Hz LP)
      const ambFilter = ctx.createBiquadFilter();
      ambFilter.type = 'lowpass';
      ambFilter.frequency.value = 680;
      ambFilter.Q.value = 0.62;

      const ambGain = ctx.createGain();
      ambGain.gain.value = this.getTargetAmbientGain();
      ambFilter.connect(ambGain);
      ambGain.connect(master);

      // Bus 2: 4-Track Adaptive BGM Bus (Original Dossier + 3 Inscryption Battle Tracks)
      const bgmGain = ctx.createGain();
      bgmGain.gain.value = this.getTargetBgmGain();
      bgmGain.connect(master);

      // Bus 3: Clean Hi-Fi Tabletop Foley SFX Bus (sub-mud HP 45 Hz only — ZERO low-pass muffling!)
      const sfxCleanHP = ctx.createBiquadFilter();
      sfxCleanHP.type = 'highpass';
      sfxCleanHP.frequency.value = 45;
      sfxCleanHP.Q.value = 0.65;

      const sfxGain = ctx.createGain();
      sfxGain.gain.value = this.mode === 'MUTE' ? 0 : SFX_BUS_GAIN;
      sfxCleanHP.connect(sfxGain);
      sfxGain.connect(master);

      // Bus 4 Shared Theme Output Gain
      const themeGain = ctx.createGain();
      themeGain.gain.value = this.mode === 'FULL' ? THEME_GAIN_CAP : 0;
      themeGain.connect(master);

      // Bus 4A: Clean, Transparent, Punchy Hi-Fi Theme Bus (ALL 7 non-speech themes — ZERO LP/tape mud!)
      const themeHiFiHP = ctx.createBiquadFilter();
      themeHiFiHP.type = 'highpass';
      themeHiFiHP.frequency.value = 55;
      themeHiFiHP.Q.value = 0.65;

      const themeHiFiComp = ctx.createDynamicsCompressor();
      themeHiFiComp.threshold.value = -14;
      themeHiFiComp.knee.value = 18;
      themeHiFiComp.ratio.value = 2.2;
      themeHiFiComp.attack.value = 0.006;
      themeHiFiComp.release.value = 0.16;

      themeHiFiHP.connect(themeHiFiComp);
      themeHiFiComp.connect(themeGain);

      // Bus 4B: Dedicated Vintage Archival Radio Branch (ONLY for `radio_speech` — 3 historical broadcast cards)
      const radioHP = ctx.createBiquadFilter();
      radioHP.type = 'highpass';
      radioHP.frequency.value = 220;
      radioHP.Q.value = 0.70;

      const radioLP = ctx.createBiquadFilter();
      radioLP.type = 'lowpass';
      radioLP.frequency.value = 3400;
      radioLP.Q.value = 0.72;

      const radioShaper = ctx.createWaveShaper();
      radioShaper.curve = createTapeSaturationCurve(3);
      radioShaper.oversample = '2x';

      radioHP.connect(radioLP);
      radioLP.connect(radioShaper);
      radioShaper.connect(themeGain);

      this.ctx = ctx;
      this.masterGain = master;
      this.ambientFilter = ambFilter;
      this.ambientGain = ambGain;
      this.bgmGain = bgmGain;
      this.sfxInput = sfxCleanHP;
      this.sfxGain = sfxGain;
      this.themeHiFiInput = themeHiFiHP;
      this.radioSpeechInput = radioHP;
      this.radioGain = themeGain;
      this.softNoiseBuffer = this.buildPinkishNoiseBuffer(ctx, 0.5);

      if (typeof ctx.addEventListener === 'function') {
        ctx.addEventListener('statechange', this.boundOnCtxStateChange);
      }

      // Attach BgmEngine and synchronize current scene/tension/briefing state
      this.bgmEngine.attach(ctx, bgmGain);
      this.bgmEngine.setSceneMode(this.sceneMode);
      this.bgmEngine.setBriefingMuffled(this.briefingMuffled);
      this.bgmEngine.setBattleTension(this.battleTension);

      return ctx;
    } catch {
      return null;
    }
  }

  private getTargetAmbientGain(): number {
    if (this.mode === 'MUTE') return 0;
    const base = this.mode === 'TABLETOP' ? AMBIENT_GAIN_TABLETOP : AMBIENT_GAIN_FULL;
    return this.briefingMuffled ? base * 0.85 : base;
  }

  private getTargetBgmGain(): number {
    if (this.mode === 'MUTE') return 0;
    if (this.mode === 'TABLETOP') return BGM_GAIN_TABLETOP;
    return this.sceneMode === 'battle' ? BGM_GAIN_FULL_BATTLE : BGM_GAIN_FULL_MENU;
  }

  private applyBgmBusGain(): void {
    if (!this.ctx || !this.bgmGain) return;
    try {
      this.bgmGain.gain.setTargetAtTime(this.getTargetBgmGain(), this.ctx.currentTime, 0.25);
    } catch {
      // Safe no-op
    }
  }

  private applyAmbientTone(): void {
    if (!this.ctx || !this.ambientFilter || !this.ambientGain) return;
    try {
      const now = this.ctx.currentTime;
      // Keep ambient strictly in warm low-frequency study warmth (<= 680 Hz)
      const cutoff = this.briefingMuffled ? 560 : 680;
      this.ambientFilter.frequency.setTargetAtTime(cutoff, now, 0.30);
      this.ambientGain.gain.setTargetAtTime(this.getTargetAmbientGain(), now, 0.22);
    } catch {
      // Safe no-op
    }
  }

  private applyGainForMode(): void {
    if (!this.ctx || !this.masterGain || !this.radioGain) return;
    try {
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(
        this.mode === 'MUTE' ? 0 : MASTER_GAIN_ACTIVE,
        now,
        0.04,
      );
      if (this.sfxGain) {
        this.sfxGain.gain.setTargetAtTime(this.mode === 'MUTE' ? 0 : SFX_BUS_GAIN, now, 0.04);
      }
      if (this.ambientGain) {
        this.ambientGain.gain.setTargetAtTime(this.getTargetAmbientGain(), now, 0.12);
      }
      if (this.bgmGain) {
        this.bgmGain.gain.setTargetAtTime(this.getTargetBgmGain(), now, 0.10);
      }
      this.radioGain.gain.setTargetAtTime(
        this.mode === 'FULL' ? THEME_GAIN_CAP : 0,
        now,
        0.06,
      );
    } catch {
      // Ignore Web Audio state errors
    }
  }

  private buildPinkishNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 0x51a7c3d1;
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.08) * 1.4));
    }
    return buf;
  }

  private canPlaySfx(): boolean {
    return this.mode === 'FULL' || this.mode === 'TABLETOP';
  }

  private canPlayTheme(): boolean {
    return this.mode === 'FULL';
  }

  private getActiveSfxEnv(): { ctx: AudioContext; target: AudioNode } | null {
    if (!this.canPlaySfx() || this.backgroundPaused) return null;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxInput) return null;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return { ctx, target: this.sfxInput };
  }

  // -------------------------------------------------------------------------
  // Bus 1: Whisper-Quiet Dark Room Tone Loop
  // -------------------------------------------------------------------------

  private loadAmbientBuffer(): Promise<AudioBuffer | null> {
    if (this.ambientBuffer) return Promise.resolve(this.ambientBuffer);
    if (this.loadingAmbient) return this.loadingAmbient;

    const ctx = this.ensureContext();
    if (!ctx || typeof fetch !== 'function') {
      return Promise.resolve(null);
    }

    const req = fetch(AMBIENT_CLIP_URL)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((ab) => (ab ? ctx.decodeAudioData(ab.slice(0)) : null))
      .then((decoded) => {
        if (decoded) {
          this.ambientBuffer = decoded;
        }
        this.loadingAmbient = null;
        return decoded ?? null;
      })
      .catch(() => {
        this.loadingAmbient = null;
        return null;
      });

    this.loadingAmbient = req;
    return req;
  }

  private startAmbient(fadeInSec = 1.6): void {
    if (this.mode === 'MUTE') return;
    this.wantAmbientPlaying = true;
    const ctx = this.ensureContext();
    if (!ctx || !this.ambientFilter) return;
    if (this.ambientSource) return;

    // Never schedule a loop source into a suspended context; pre-decode and let onContextRunning launch it
    if (ctx.state !== 'running') {
      void this.loadAmbientBuffer();
      return;
    }

    const spawn = (buffer: AudioBuffer | null) => {
      if (
        !buffer ||
        !this.wantAmbientPlaying ||
        this.mode === 'MUTE' ||
        this.ambientSource ||
        !this.ctx ||
        this.ctx.state !== 'running' ||
        !this.ambientFilter
      ) {
        return;
      }
      try {
        const now = this.ctx.currentTime;
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        src.loopStart = 0;
        src.loopEnd = buffer.duration;

        const fg = this.ctx.createGain();
        fg.gain.setValueAtTime(0.0001, now);
        fg.gain.linearRampToValueAtTime(1.0, now + Math.max(0.1, fadeInSec));

        src.connect(fg);
        fg.connect(this.ambientFilter);
        src.onended = () => {
          if (this.ambientSource === src) {
            this.ambientSource = null;
            this.ambientFadeGain = null;
          }
        };
        src.start(now);
        this.ambientSource = src;
        this.ambientFadeGain = fg;
      } catch {
        // Safe no-op
      }
    };

    if (this.ambientBuffer) {
      spawn(this.ambientBuffer);
    } else {
      void this.loadAmbientBuffer().then(spawn);
    }
  }

  private stopAmbient(fadeOutSec = 0.35): void {
    this.wantAmbientPlaying = false;
    const src = this.ambientSource;
    const fg = this.ambientFadeGain;
    this.ambientSource = null;
    this.ambientFadeGain = null;
    if (!src || !fg || !this.ctx) return;

    try {
      const now = this.ctx.currentTime;
      fg.gain.cancelScheduledValues(now);
      fg.gain.setValueAtTime(Math.max(0.0001, fg.gain.value), now);
      fg.gain.linearRampToValueAtTime(0.0001, now + Math.max(0.02, fadeOutSec));
      src.stop(now + Math.max(0.02, fadeOutSec) + 0.02);
    } catch {
      // Ignore already-stopped source
    }
  }

  // -------------------------------------------------------------------------
  // Bus 3: Real CC0/PD Recorded Tabletop Foley SFX (+ Gentle Soft Fallback)
  // -------------------------------------------------------------------------

  private loadSfxBuffer(key: AudioSfxKey): Promise<AudioBuffer | null> {
    const cached = this.sfxBuffers.get(key);
    if (cached) return Promise.resolve(cached);

    const inflight = this.loadingSfx.get(key);
    if (inflight) return inflight;

    const ctx = this.ensureContext();
    if (!ctx || typeof fetch !== 'function') {
      return Promise.resolve(null);
    }

    const url = AUDIO_SFX_PATHS[key];
    const req = fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((ab) => (ab ? ctx.decodeAudioData(ab.slice(0)) : null))
      .then((decoded) => {
        if (decoded) {
          this.sfxBuffers.set(key, decoded);
        }
        this.loadingSfx.delete(key);
        return decoded ?? null;
      })
      .catch(() => {
        this.loadingSfx.delete(key);
        return null;
      });

    this.loadingSfx.set(key, req);
    return req;
  }

  private playSfxSample(
    key: AudioSfxKey,
    options: { pitchJitter?: number; duckBgmAmount?: number; duckBgmSec?: number } = {},
  ): boolean {
    const env = this.getActiveSfxEnv();
    if (!env) return false;
    const { ctx, target } = env;

    const buffer = this.sfxBuffers.get(key);
    if (!buffer) {
      void this.loadSfxBuffer(key);
      return false;
    }

    try {
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = buffer;

      if (options.pitchJitter && options.pitchJitter > 0) {
        const delta = (Math.random() * 2 - 1) * options.pitchJitter;
        src.playbackRate.setValueAtTime(1.0 + delta, now);
      }

      const g = ctx.createGain();
      const cueGain = SFX_CUE_GAINS[key] ?? 0.65;
      g.gain.setValueAtTime(cueGain, now);

      src.connect(g);
      g.connect(target);
      src.start(now);

      if (options.duckBgmAmount && options.duckBgmAmount > 0 && this.mode === 'FULL') {
        this.bgmEngine.duck(
          options.duckBgmAmount,
          options.duckBgmSec ?? Math.max(1.8, buffer.duration * 0.85),
        );
      }
      return true;
    } catch {
      return false;
    }
  }

  private playSoftFallbackTone(
    freqStart: number,
    freqEnd: number,
    durSec: number,
    gainVal: number,
  ): void {
    const env = this.getActiveSfxEnv();
    if (!env) return;
    const { ctx, target } = env;
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqStart, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + durSec);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(Math.min(0.12, gainVal), t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + durSec);

      osc.connect(g);
      g.connect(target);
      osc.start(t);
      osc.stop(t + durSec + 0.02);
    } catch {
      // Safe no-op
    }
  }

  private playSoftFallbackPaper(centerHz: number, durSec: number, gainVal: number): void {
    const env = this.getActiveSfxEnv();
    if (!env || !this.softNoiseBuffer) return;
    const { ctx, target } = env;
    try {
      const t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.softNoiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(centerHz, t);
      bp.Q.value = 1.6;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(Math.min(0.10, gainVal), t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + durSec);

      src.connect(bp);
      bp.connect(g);
      g.connect(target);
      src.start(t);
      src.stop(t + durSec + 0.02);
    } catch {
      // Safe no-op
    }
  }

  public playHover(): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastHoverAtMs < HOVER_COOLDOWN_MS) return;
    this.lastHoverAtMs = nowMs;

    if (this.playSfxSample('hover', { pitchJitter: 0.03 })) return;
    this.playSoftFallbackPaper(1600, 0.045, 0.035);
  }

  public playCardDeploy(): void {
    if (this.playSfxSample('card_deploy', { pitchJitter: 0.025 })) return;
    this.playSoftFallbackPaper(1100, 0.07, 0.08);
    this.playSoftFallbackTone(135, 70, 0.08, 0.07);
  }

  public playStampSlam(): void {
    if (this.playSfxSample('stamp_slam', { pitchJitter: 0.02 })) return;
    this.playSoftFallbackTone(112, 50, 0.16, 0.10);
    this.playSoftFallbackPaper(780, 0.09, 0.07);
  }

  public playFlipClick(): void {
    if (this.playSfxSample('flip_click', { pitchJitter: 0.03 })) return;
    this.playSoftFallbackPaper(1800, 0.035, 0.06);
  }

  public playWaxCrack(): void {
    if (this.playSfxSample('wax_crack', { pitchJitter: 0.03 })) return;
    this.playSoftFallbackPaper(1600, 0.065, 0.08);
  }

  public playGoldClink(): void {
    if (this.playSfxSample('gold_clink', { pitchJitter: 0.025 })) return;
    this.playSoftFallbackTone(2350, 2320, 0.24, 0.05);
  }

  private fadeOutPenWriteVoice(fadeSeconds = PEN_WRITE_FADEOUT_SEC): void {
    const voice = this.activePenWriteVoice;
    this.activePenWriteVoice = null;
    if (!this.ctx || !voice || voice.fadingOut) return;
    voice.fadingOut = true;
    try {
      const now = this.ctx.currentTime;
      const dur = Math.max(0.02, fadeSeconds);
      const param = voice.gain.gain;
      const current = Math.max(0.0001, param.value);
      param.cancelScheduledValues(now);
      param.setValueAtTime(current, now);
      param.linearRampToValueAtTime(0.0001, now + dur);
      voice.source.stop(now + dur + 0.02);
    } catch {
      // Ignore already-stopped source
    }
  }

  public playPenWrite(): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastPenWriteAtMs < PEN_WRITE_COOLDOWN_MS) return;
    this.lastPenWriteAtMs = nowMs;

    const env = this.getActiveSfxEnv();
    if (!env) return;
    const { ctx, target } = env;

    // Smoothly fade out any previous pen stroke over 80ms so rapid card sweeps never stack!
    this.fadeOutPenWriteVoice(PEN_WRITE_FADEOUT_SEC);

    const buffer = this.sfxBuffers.get('pen_write');
    if (!buffer) {
      void this.loadSfxBuffer('pen_write');
      this.playSoftFallbackPaper(1450, 0.16, 0.02);
      return;
    }

    try {
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const delta = (Math.random() * 2 - 1) * 0.022;
      src.playbackRate.setValueAtTime(1.0 + delta, now);

      const g = ctx.createGain();
      const cueGain = SFX_CUE_GAINS.pen_write;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(cueGain, now + 0.018);

      src.connect(g);
      g.connect(target);

      const voice: ActiveThemeVoice = { source: src, gain: g, fadingOut: false };
      this.activePenWriteVoice = voice;

      src.onended = () => {
        if (this.activePenWriteVoice === voice) {
          this.activePenWriteVoice = null;
        }
        try {
          src.disconnect();
          g.disconnect();
        } catch {
          // Ignore already-disconnected nodes
        }
      };

      src.start(now);
    } catch {
      // Safe no-op
    }
  }

  public playDangerPulse(): void {
    if (this.playSfxSample('danger_pulse', { pitchJitter: 0.015 })) return;
    this.playSoftFallbackTone(155, 138, 0.45, 0.07);
  }

  public playVictory(): void {
    if (this.playSfxSample('victory', { duckBgmAmount: 0.58, duckBgmSec: 3.6 })) return;
    this.playSoftFallbackTone(293.66, 440.0, 0.65, 0.08);
  }

  public playDefeat(): void {
    if (this.playSfxSample('defeat', { duckBgmAmount: 0.58, duckBgmSec: 3.9 })) return;
    this.playSoftFallbackTone(174.61, 110.0, 0.85, 0.08);
  }

  // -------------------------------------------------------------------------
  // Bus 4: Warm De-Harshed Long-Tail Policy & Enemy Themes (0.85s Overlap Fade)
  // -------------------------------------------------------------------------

  private loadThemeBuffer(theme: AudioThemeKey): Promise<AudioBuffer | null> {
    const cached = this.themeBuffers.get(theme);
    if (cached) return Promise.resolve(cached);

    const inflight = this.loadingThemes.get(theme);
    if (inflight) return inflight;

    const ctx = this.ensureContext();
    if (!ctx || typeof fetch !== 'function') {
      return Promise.resolve(null);
    }

    const url = AUDIO_CLIP_PATHS[theme];
    const promise = fetch(url)
      .then((res) => {
        if (!res.ok) return null;
        return res.arrayBuffer();
      })
      .then((buf) => {
        if (!buf) return null;
        return ctx.decodeAudioData(buf.slice(0));
      })
      .then((decoded) => {
        if (decoded) {
          this.themeBuffers.set(theme, decoded);
        }
        this.loadingThemes.delete(theme);
        return decoded ?? null;
      })
      .catch(() => {
        this.loadingThemes.delete(theme);
        return null;
      });

    this.loadingThemes.set(theme, promise);
    return promise;
  }

  public async preloadAll(): Promise<void> {
    if (this.mode === 'MUTE') return;
    const sfxKeys = Object.keys(AUDIO_SFX_PATHS) as AudioSfxKey[];
    const themeKeys = Object.keys(AUDIO_CLIP_PATHS) as AudioThemeKey[];
    await Promise.all([
      this.loadAmbientBuffer(),
      this.bgmEngine.preload(),
      ...sfxKeys.map((k) => this.loadSfxBuffer(k)),
      ...themeKeys.map((k) => this.loadThemeBuffer(k)),
    ]);
  }

  public async preloadThemes(): Promise<void> {
    await this.preloadAll();
  }

  /**
   * Smoothly fade out any currently playing theme voice over `fadeSeconds` (default 0.85s)
   * without abruptly cutting off its natural reverberant tail.
   */
  private fadeOutThemeVoices(fadeSeconds = THEME_OVERLAP_FADEOUT_SEC): void {
    if (!this.ctx || this.activeThemeVoices.size === 0) return;
    const now = this.ctx.currentTime;
    const dur = Math.max(0.08, fadeSeconds);

    for (const voice of Array.from(this.activeThemeVoices)) {
      if (voice.fadingOut) continue;
      voice.fadingOut = true;
      try {
        const param = voice.gain.gain;
        const current = Math.max(0.0001, param.value);
        param.cancelScheduledValues(now);
        param.setValueAtTime(current, now);
        param.linearRampToValueAtTime(0.0001, now + dur);
        voice.source.stop(now + dur + 0.03);
      } catch {
        this.activeThemeVoices.delete(voice);
      }
    }
  }

  public playTheme(theme: AudioThemeKey, options: PlayThemeOptions = {}): void {
    if (!this.canPlayTheme() || this.backgroundPaused) return;
    const ctx = this.ensureContext();
    const targetBus = theme === 'radio_speech' ? this.radioSpeechInput : this.themeHiFiInput;
    if (!ctx || !targetBus) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const playDecoded = (buffer: AudioBuffer | null) => {
      const destBus = theme === 'radio_speech' ? this.radioSpeechInput : this.themeHiFiInput;
      if (!buffer || !this.canPlayTheme() || this.backgroundPaused || !this.ctx || !destBus) return;
      try {
        // Gently fade previous theme over 0.85s instead of abruptly chopping it off!
        this.fadeOutThemeVoices(THEME_OVERLAP_FADEOUT_SEC);

        const now = this.ctx.currentTime;
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;

        const baseCueGain = THEME_CUE_GAINS[theme] ?? 0.86;
        const scale =
          typeof options.gainScale === 'number' && Number.isFinite(options.gainScale)
            ? Math.max(0.1, Math.min(1.2, options.gainScale))
            : 1.0;
        const targetGain = baseCueGain * scale;

        const clipGain = this.ctx.createGain();
        clipGain.gain.setValueAtTime(0.0001, now);
        clipGain.gain.linearRampToValueAtTime(targetGain, now + 0.025);

        src.connect(clipGain);
        clipGain.connect(destBus);

        const voice: ActiveThemeVoice = { source: src, gain: clipGain, fadingOut: false };
        this.activeThemeVoices.add(voice);

        src.onended = () => {
          this.activeThemeVoices.delete(voice);
          try {
            src.disconnect();
            clipGain.disconnect();
          } catch {
            // Ignore already-disconnected nodes
          }
        };
        src.start(now);

        // Soft, non-intrusive BGM ducking during the core body of the policy clip
        this.bgmEngine.duck(0.28, Math.min(2.6, Math.max(1.6, buffer.duration * 0.48)));
      } catch {
        // Never throw on playback failure
      }
    };

    const cached = this.themeBuffers.get(theme);
    if (cached) {
      playDecoded(cached);
    } else {
      void this.loadThemeBuffer(theme).then(playDecoded);
    }
  }

  public playCardTheme(cardId: CardId): void {
    const theme = CARD_AUDIO_THEME_MAP[cardId] ?? 'policy_decree';
    const isEnemyOrCurse = cardId.startsWith('em_') || cardId.startsWith('curse_');
    this.playTheme(theme, isEnemyOrCurse ? { gainScale: 0.78 } : {});
  }

  /**
   * Convenience bridge mapping engine GameEvents to refined Foley + Warm Long-Tail Archival Cues.
   */
  public playEvent(event: GameEvent): void {
    switch (event.type) {
      case 'CARD_PLAYED':
        this.playCardDeploy();
        if (event.cardId) this.playCardTheme(event.cardId);
        break;
      case 'ENACTED_STAMP':
        this.playStampSlam();
        break;
      case 'MINION_SUMMONED':
        this.playCardDeploy();
        break;
      case 'SHIELD_FORTIFIED':
        this.playGoldClink();
        break;
      case 'BOSS_DAMAGED':
      case 'BOSS_POWER_UP':
        this.playFlipClick();
        break;
      case 'BOSS_ATTACK':
        this.playDangerPulse();
        this.playTheme('mist_whisper', { gainScale: 0.76 });
        break;
      case 'CURSE_INJECTED':
        this.playWaxCrack();
        this.playTheme('mist_whisper', { gainScale: 0.74 });
        break;
      case 'CURSE_PURGED':
      case 'CURSE_EXHAUSTED':
        this.playWaxCrack();
        break;
      case 'TRINITY_WARN_PULSE':
        this.playDangerPulse();
        break;
      case 'TRINITY_CRACK_SHOCK':
      case 'TRINITY_SHATTER':
        this.playWaxCrack();
        this.playDangerPulse();
        this.playTheme('bell_default', { gainScale: 0.80 });
        break;
      case 'OUTCOME_REACHED':
        if (event.outcome === 'defeat') {
          this.playDefeat();
        } else if (event.outcome === 'clean_victory' || event.outcome === 'pyrrhic_victory') {
          this.playVictory();
        }
        break;
      default:
        break;
    }
  }
}

export const audioDirector = new AudioDirector();
export default audioDirector;
