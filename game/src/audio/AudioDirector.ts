import type { CardId, StatKey } from '../engine/types';
import type { CardFlightStyle } from '../sequencer/types';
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
  | 'card_hover'
  | 'card_deploy'
  | 'card_dissolve'
  | 'stat_deduct'
  | 'statue_ct'
  | 'statue_fs'
  | 'statue_ro'
  | 'cardSlide1' | 'cardSlide4' | 'cardPlace2' | 'cardPlace3' | 'cardShove1' | 'cardFan1'
  | 'stamp_slam'
  | 'flip_click'
  | 'split_flap'
  | 'split_flap_latch'
  | 'nixie_relay'
  | 'nixie_ignite'
  | 'wax_crack' | 'paper_burn' | 'ash_wind'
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
  card_hover: './assets/audio/sfx_card_hover.wav',
  cardSlide1: './assets/audio/sfx_cardSlide1.wav',
  cardSlide4: './assets/audio/sfx_cardSlide4.wav',
  cardPlace2: './assets/audio/sfx_cardPlace2.wav',
  cardPlace3: './assets/audio/sfx_cardPlace3.wav',
  cardShove1: './assets/audio/sfx_cardShove1.wav',
  cardFan1: './assets/audio/sfx_cardFan1.wav',
  card_deploy: './assets/audio/sfx_card_deploy.wav',
  card_dissolve: './assets/audio/sfx_card_dissolve.wav',
  stat_deduct: './assets/audio/sfx_stat_deduct.wav',
  statue_ct: './assets/audio/sfx_statue_ct.wav',
  statue_fs: './assets/audio/sfx_statue_fs.wav',
  statue_ro: './assets/audio/sfx_statue_ro.wav',
  stamp_slam: './assets/audio/sfx_stamp_slam.wav',
  flip_click: './assets/audio/sfx_flip_click.wav',
  split_flap: './assets/audio/sfx_split_flap.wav',
  split_flap_latch: './assets/audio/sfx_split_flap_latch.wav',
  nixie_relay: './assets/audio/sfx_nixie_relay.wav',
  nixie_ignite: './assets/audio/sfx_nixie_ignite.wav',
  wax_crack: './assets/audio/sfx_wax_crack.wav',
  paper_burn: './assets/audio/sfx_paper_burn.wav',
  ash_wind: './assets/audio/sfx_ash_wind.wav',
  gold_clink: './assets/audio/sfx_gold_clink.wav',
  pen_write: './assets/audio/sfx_pen_write.wav',
  danger_pulse: './assets/audio/sfx_danger_pulse.wav',
  victory: './assets/audio/sfx_victory.wav',
  defeat: './assets/audio/sfx_defeat.wav',
};

/**
 * Exhaustive card-to-theme mapping covering all 36 catalog cards + 1 token.
 * Layer 2 warm archival policy & enemy clips play in 'FULL' mode (4.80s–5.35s with lush decay tails).
 * Among playable cards, the archival broadcast is used by Argentina's three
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

  // Enemy Minions (14: 12 main + 2 spawned tokens)
  em_fiscal_deficit: 'printing_press',
  em_wage_price_spiral: 'crowd_protest',
  em_parallel_dollar: 'crowd_protest',
  em_sovereign_debt: 'bell_default',
  em_bank_run_mob: 'crowd_protest',
  em_speculative_attack: 'mist_whisper',
  em_flight_wave: 'mist_whisper',
  em_credit_downgrade: 'bell_default',
  em_panic_rumor: 'crowd_protest',
  em_vulture_fund: 'vault_lock',
  em_contagion_core: 'crowd_protest',
  em_shadow_mint: 'printing_press',
  em_panic_selloff: 'crowd_protest',
  em_rogue_scrip: 'printing_press',

  // Curses (3)
  curse_patacon: 'printing_press',
  curse_black_fx: 'mist_whisper',
  curse_capital_flight: 'mist_whisper',
};

// Bumped to v2 so any stale 'MUTE' persisted in Round 1 testing never silences real users.
const STORAGE_KEY = 'ar_macro_game_audio_mode_v2';

// Round 2 Hi-Fi Studio Mix Targets (#51):
// - Ambient: whisper-quiet 680 Hz LP dark room warmth in FULL (0.032), silent (0) in TABLETOP ('Effects Only').
// - BGM: peaceful RimWorld-paced 3-track BGM in FULL (0.20 Menu / 0.18 Battle), silent (0) in TABLETOP ('Effects Only').
// - Tabletop Foley SFX clean, punchy Hi-Fi 44.1 kHz (0.34, HP 45 Hz only — ZERO low-pass muffling!), active in FULL & TABLETOP.
// - Non-speech Policy & Enemy themes clean Hi-Fi 44.1 kHz (0.28, HP 55 Hz -> clean comp — ZERO LP/tape mud!), FULL only,
//   with dedicated vintage radio branch (HP 220 Hz -> LP 3400 Hz -> gentle tape) ONLY for `radio_speech`.
const MASTER_GAIN_ACTIVE = 0.92;
const AMBIENT_GAIN_FULL = 0.032;
const AMBIENT_GAIN_TABLETOP = 0;
const BGM_GAIN_FULL_MENU = 0.20;
const BGM_GAIN_FULL_BATTLE = 0.18;
const BGM_GAIN_TABLETOP = 0;
const SFX_BUS_GAIN = 0.34;
const THEME_GAIN_CAP = 0.28;

const THEME_OVERLAP_FADEOUT_SEC = 0.85;
const HOVER_COOLDOWN_MS = 38;
const PEN_WRITE_COOLDOWN_MS = 160;
const PEN_WRITE_FADEOUT_SEC = 0.08;
const COMBO_DECAY_MS = 4500;
const COMBO_PITCH_STEPS = [1.0, 1.0595, 1.1225, 1.1892, 1.2599, 1.3348] as const;

const SFX_CUE_GAINS: Record<AudioSfxKey, number> = {
  hover: 0.56,
  card_hover: 0.48,
  cardSlide1: 0.62,
  cardSlide4: 0.62,
  cardPlace2: 0.62,
  cardPlace3: 0.62,
  cardShove1: 0.62,
  cardFan1: 0.62,
  card_deploy: 0.72,
  card_dissolve: 0.90,
  stat_deduct: 0.78,
  statue_ct: 0.78,
  statue_fs: 0.80,
  statue_ro: 0.78,
  stamp_slam: 0.88,
  flip_click: 0.64,
  split_flap: 0.88,
  split_flap_latch: 0.94,
  nixie_relay: 0.68,
  nixie_ignite: 0.94,
  wax_crack: 0.76,
  paper_burn: 0.72,
  ash_wind: 0.72,
  gold_clink: 0.82,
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
 * - Bus 1 (Ambient): Whisper-quiet 680 Hz LP dark oak study room warmth (`0.032` FULL, `0` TABLETOP)
 * - Bus 2 (BGM): Quiet RimWorld-paced 3-track BGM (`0.20 / 0.18` FULL, `0` TABLETOP)
 * - Bus 3 (SFX): Clean, punchy 44.1 kHz tabletop & UI Foley WAVs (`HP 45 Hz -> sfxGain = 0.34`, active in FULL & TABLETOP)
 * - Bus 4 (Split Themes, `themeGain = 0.28` FULL only, 0.85s smooth overlap cross-dissolve):
 *     - Bus 4A (`themeHiFiInput`): Clean transparent 44.1 kHz Hi-Fi chain (`HP 55 Hz -> gentle comp`, ZERO LP/tape mud) for all 7 non-speech themes
 *     - Bus 4B (`radioSpeechInput`): Dedicated vintage radio branch (`HP 220 Hz -> LP 3400 Hz -> gentle tape(3)`) ONLY for `radio_speech`
 * - `TABLETOP` mode ('Effects Only / 仅界面音效'): silences BGM, ambient & themes while keeping all tactile tabletop/UI SFX active.
 */
export class AudioDirector {
  private mode: AudioMode;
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
  private themeGeneration = 0;
  private backgroundPaused = false;
  private wasRunningBeforeBgPause = false;
  private bgmStoppedForBgPause = false;
  private lastHoverAtMs = -Infinity;
  private lastCardHoverAtMs = -Infinity;
  private lastPenWriteAtMs = -Infinity;
  private lastGlobalDialTickMs = -Infinity;
  private lastStatDialTickMs: Record<StatKey, number> = {
    CT: -Infinity,
    FS: -Infinity,
    RO: -Infinity,
  };
  private comboStep = 0;
  private lastComboAtMs = -Infinity;

  private readonly boundOnCtxStateChange: () => void;

  constructor(initialMode?: AudioMode) {
    const mutedByQuery = initialMode === undefined && detectQueryMute();
    this.mode = initialMode ?? (mutedByQuery ? 'MUTE' : readPersistedMode());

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

    // Keep Web Audio and music decoding off the critical path until an actual gesture.
    this.bindGestureUnlock();
  }

  // -------------------------------------------------------------------------
  // Mode & Scene State Management
  // -------------------------------------------------------------------------

  public getMode(): AudioMode {
    return this.mode;
  }

  public setMode(next: AudioMode): void {
    if (this.mode === next) return;
    this.stopStatueStory();
    this.mode = next;
    this.themeGeneration++;
    writePersistedMode(next);

    if (next === 'MUTE') {
      this.wasRunningBeforeBgPause = false;
      this.bgmStoppedForBgPause = false;
      this.fadeOutPenWriteVoice(PEN_WRITE_FADEOUT_SEC);
      this.fadeOutThemeVoices(0.35);
      this.stopAmbient(0.35);
      this.bgmEngine.stop(0.4);
    } else if (next === 'TABLETOP') {
      // Effects Only: silence BGM, ambient bed, and long-tail themes while keeping tabletop/UI SFX active
      this.fadeOutThemeVoices(0.35);
      this.stopAmbient(0.35);
      this.bgmEngine.stop(0.4);
      if (!this.backgroundPaused) {
        this.ensureSfxContextRunning();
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
    this.themeGeneration++;
    if (mode === 'menu') this.fadeOutThemeVoices(0.22);
    if (mode === 'battle' && this.ctx?.state === 'running') this.warmBattleSounds();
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
    if (next) this.stopStatueStory();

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
      if (this.backgroundPaused || this.mode !== 'FULL') return;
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

  public unlock(): void {
    if (this.mode === 'MUTE' || this.backgroundPaused) return;
    if (this.mode === 'TABLETOP') {
      if (this.ctx?.state === 'running' && this.preloadStarted) return;
      this.ensureSfxContextRunning();
      return;
    }
    if (this.ctx?.state === 'running' && this.bgmEngine.isWantPlaying()) return;
    this.resumeAndStartBeds(1.2);
  }

  private ensureSfxContextRunning(): void {
    if (!this.canPlaySfx() || this.backgroundPaused) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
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
        }).catch(() => {});
      }
    } catch {
      // Safe no-op
    }
  }

  private resumeAndStartBeds(fadeSec: number): void {
    if (this.mode !== 'FULL' || this.backgroundPaused) return;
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
      void this.loadSfxBuffer('hover');
      void this.loadSfxBuffer('card_hover');
      void this.loadSfxBuffer('flip_click');
      void this.loadSfxBuffer('card_deploy');
      if (this.sceneMode === 'battle') this.warmBattleSounds();
    }

    if (this.mode === 'FULL') {
      if (this.wantAmbientPlaying || !this.ambientSource) {
        this.startAmbient(Math.max(1.2, fadeSec));
      }
      if (!this.bgmEngine.isWantPlaying()) {
        this.bgmEngine.start(fadeSec);
      }
    }
  }

  private warmBattleSounds(): void {
    if (!this.canPlaySfx()) return;
    for (const key of [
      'card_hover',
      'card_dissolve', 'stat_deduct', 'statue_ct', 'statue_fs', 'statue_ro',
      'split_flap', 'split_flap_latch', 'nixie_relay', 'nixie_ignite',
      'paper_burn', 'ash_wind', 'stamp_slam', 'wax_crack', 'gold_clink',
      'danger_pulse', 'pen_write', 'victory', 'defeat',
      'cardSlide1', 'cardSlide4', 'cardPlace2', 'cardPlace3', 'cardShove1', 'cardFan1',
    ] as const) {
      void this.loadSfxBuffer(key);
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
    if (this.mode !== 'FULL') return;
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
        this.mode !== 'FULL' ||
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
    options: { pitchJitter?: number; rate?: number; level?: number; duckBgmAmount?: number; duckBgmSec?: number } = {},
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

      const delta = (Math.random() * 2 - 1) * (options.pitchJitter ?? 0);
      src.playbackRate.setValueAtTime((options.rate ?? 1) + delta, now);

      const g = ctx.createGain();
      const cueGain = SFX_CUE_GAINS[key] ?? 0.65;
      g.gain.setValueAtTime(cueGain * (options.level ?? 1), now);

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

  private playTone(
    freqStart: number,
    freqEnd: number,
    durSec: number,
    gainVal: number,
    delaySec = 0,
  ): void {
    const env = this.getActiveSfxEnv();
    if (!env) return;
    const { ctx, target } = env;
    try {
      const t = ctx.currentTime + delaySec;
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

  private playPaper(centerHz: number, durSec: number, gainVal: number): void {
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
      bp.frequency.exponentialRampToValueAtTime(centerHz * 0.55, t + durSec);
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

  public playInterfaceClick(toggle: boolean): void {
    if (!this.playSfxSample('flip_click', { rate: toggle ? 1.45 : 1.13, level: 0.54, pitchJitter: 0.025 })) {
      this.playPaper(2800, 0.06, 0.085);
    }
    this.playTone(toggle ? 880 : 435, toggle ? 815 : 162, 0.086, 0.075);
  }

  public resetComboPitch(): void {
    this.comboStep = 0;
    this.lastComboAtMs = -Infinity;
  }

  private nextComboRate(): number {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastComboAtMs > COMBO_DECAY_MS) {
      this.comboStep = 0;
    }
    const rate = COMBO_PITCH_STEPS[Math.min(this.comboStep, COMBO_PITCH_STEPS.length - 1)];
    this.comboStep = Math.min(this.comboStep + 1, COMBO_PITCH_STEPS.length - 1);
    this.lastComboAtMs = nowMs;
    return rate;
  }

  public playHover(slotNorm?: number): void {
    // Mouse motion cannot unlock audio. Don't queue stale hover sounds behind a suspended context.
    if (this.ctx?.state !== 'running') return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastHoverAtMs < HOVER_COOLDOWN_MS) return;
    this.lastHoverAtMs = nowMs;

    const clamped =
      typeof slotNorm === 'number' && Number.isFinite(slotNorm)
        ? Math.max(-1, Math.min(1, slotNorm))
        : 0;
    // Crisp Balatro-inspired ascending mechanical ratchet ripple across hand card slots
    const rate = 0.90 + (clamped + 1) * 0.14;
    if (this.playSfxSample('hover', { rate, pitchJitter: 0.01 })) return;
    this.playTone(1174.66 * rate, 1174.66 * rate * 1.01, 0.045, 0.035);
  }

  /**
   * Crisp, dry, refreshing cardstock-on-cardstock paper rustle when hovering or switching
   * between hand cards (zero metallic/crystalline tones).
   */
  public playCardHover(slotNorm?: number): void {
    // Mouse motion cannot unlock audio. Don't queue stale hover sounds behind a suspended context.
    if (this.ctx?.state !== 'running') return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastCardHoverAtMs < HOVER_COOLDOWN_MS) return;
    this.lastCardHoverAtMs = nowMs;

    const clamped =
      typeof slotNorm === 'number' && Number.isFinite(slotNorm)
        ? Math.max(-1, Math.min(1, slotNorm))
        : 0;
    // Subtle natural tonal lift left-to-right across the card fan + organic paper grain jitter
    const rate = 0.94 + (clamped + 1) * 0.065;
    if (this.playSfxSample('card_hover', { rate, pitchJitter: 0.022 })) return;
    // Pure procedural dry paper-rustle fallback (zero sine/metallic tones)
    this.playPaper(2600 * rate, 0.085, 0.05);
    this.playPaper(5200 * rate, 0.07, 0.032);
  }

  public playDragReady(armed: boolean): void {
    const rate = armed ? 1.34 : 0.88;
    if (!this.playSfxSample('flip_click', { rate, level: 0.36, pitchJitter: 0.015 })) {
      this.playPaper(armed ? 2400 : 1400, 0.035, 0.045);
    }
    this.playTone(armed ? 640 : 420, armed ? 780 : 320, 0.055, 0.04);
  }

  public playTargetLock(): void {
    if (!this.playSfxSample('flip_click', { rate: 1.54, level: 0.38, pitchJitter: 0.012 })) {
      this.playPaper(2900, 0.03, 0.045);
    }
    this.playTone(940, 1080, 0.048, 0.042);
  }

  public playPaperSlide(opening = true): void {
    const key: AudioSfxKey = opening ? 'cardSlide1' : 'cardSlide4';
    const rate = opening ? 1.04 : 0.92;
    if (!this.playSfxSample(key, { rate, level: 0.72, pitchJitter: 0.02 })) {
      this.playPaper(opening ? 1950 : 1350, 0.14, 0.075);
    }
  }

  /**
   * Subtle physical prop impact cue when a conduit touches a statue before deferred numerical settlement:
   * CT candle whoosh/sputter, FS gold vault rattle/clink, RO factory steam chug/iron shudder.
   */
  private story?: GainNode;
  private stopStatueStory() {
    if (!this.story) return;
    const channel = this.story;
    this.story = undefined;
    try {
      channel.gain.setTargetAtTime(0, channel.context.currentTime, 0.015);
    } catch {
      // Safe no-op
    }
  }

  /**
   * Subtle tactile micro-tap for clicks 1 & 2 inside Statues Close-Up view before the 3-click inspection trigger.
   */
  public playStatueTap(stat: StatKey, clickCount: number): void {
    const baseRate = stat === 'CT' ? 1.24 : stat === 'FS' ? 1.08 : 0.96;
    const stepBoost = clickCount >= 2 ? 1.12 : 1.0;
    if (!this.playSfxSample('flip_click', { rate: baseRate * stepBoost, level: 0.30, pitchJitter: 0.01 })) {
      this.playTone(980 * baseRate * stepBoost, 960 * baseRate * stepBoost, 0.035, 0.025);
    }
  }

  /**
   * Refactored Miniature Physical Prop Foley triggered ONLY via 3 rapid clicks in Statues Close-Up view:
   * - CT Candle: match-strike ignition flare + antique brass ruler harmonic ping
   * - FS Vault: 3 brass combination-tumbler ratchet clicks + solid 999.9 bullion bar clink
   * - RO Factory: 4 miniature brass flywheel wind-up clicks + crisp brass steam-valve chirp
   */
  public async playStatueStory(stat: StatKey): Promise<void> {
    const env = this.getActiveSfxEnv();
    if (!env) return;
    this.stopStatueStory();
    const { ctx, target } = env;

    const channel = (this.story = ctx.createGain());
    channel.gain.value = 1.0;
    channel.connect(target);

    const key: AudioSfxKey =
      stat === 'CT' ? 'statue_ct' : stat === 'FS' ? 'statue_fs' : 'statue_ro';
    const buffer = this.sfxBuffers.get(key) ?? (await this.loadSfxBuffer(key));
    if (this.story !== channel || !buffer) return;

    try {
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.setValueAtTime(1.0 + (Math.random() * 2 - 1) * 0.012, now);

      const g = ctx.createGain();
      g.gain.setValueAtTime(SFX_CUE_GAINS[key] ?? 0.78, now);
      src.connect(g).connect(channel);
      src.onended = () => {
        if (this.story === channel) this.story = undefined;
        try {
          src.disconnect();
          g.disconnect();
          channel.disconnect();
        } catch {
          // Ignore already-disconnected nodes
        }
      };
      src.start(now);
    } catch {
      // Safe no-op
    }
  }

  /**
   * Crisp physical mechanical detent cue when a conduit touches a statue before settlement:
   * Zero muddy steam/pink-noise hiss — dry reverse-ratchet iron stop on loss, bright brass latch on gain.
   */
  public playStatueTouch(stat: StatKey, isLoss: boolean): void {
    if (this.ctx?.state !== 'running' || this.backgroundPaused || !this.canPlaySfx()) return;
    const statRate = stat === 'CT' ? 1.06 : stat === 'FS' ? 1.14 : 0.94;
    if (isLoss) {
      if (!this.playSfxSample('stat_deduct', { rate: statRate, level: 0.78, pitchJitter: 0.015 })) {
        this.playSfxSample('flip_click', { rate: 0.74 * statRate, level: 0.56 });
      }
    } else {
      this.playSfxSample('flip_click', { rate: 1.18 * statRate, level: 0.52, pitchJitter: 0.012 });
      const rootHz = stat === 'CT' ? 587.33 : stat === 'FS' ? 698.46 : 440.0;
      this.playTone(rootHz * 1.5, rootHz * 1.5, 0.095, 0.032, 0.01);
    }
  }

  public playPageFlip(tabIndex = 0): void {
    const rate = 0.98 + Math.max(0, Math.min(3, tabIndex)) * 0.065;
    if (!this.playSfxSample('cardFan1', { rate, level: 0.56, pitchJitter: 0.018 })) {
      this.playPaper(1820 * rate, 0.1, 0.065);
    }
  }

  public playCardDeploy(style: CardFlightStyle | 'curse' | 'enemy' = 'policy'): void {
    const rate = { policy: 1, unit: 0.84, pierce: 1.25, regime: 0.93, shock: 0.74, curse: 1.12, enemy: 0.8 }[style];
    if (!this.playSfxSample('card_deploy', { rate, pitchJitter: 0.035 })) {
      this.playPaper(1100 * rate, 0.12, 0.095);
    }
    switch (style) {
      case 'unit': // A solid guard piece settles onto the desk.
        this.playTone(176, 82, 0.15, 0.12);
        this.playTone(252, 122, 0.11, 0.08, 0.052);
        break;
      case 'regime': // Brass latch, then a short bell.
        this.playTone(1175, 1170, 0.27, 0.065);
        this.playTone(1760, 1750, 0.18, 0.045, 0.052);
        break;
      case 'pierce':
        this.playPaper(3900, 0.22, 0.1);
        this.playTone(330, 988, 0.19, 0.073);
        break;
      case 'shock':
      case 'enemy':
        this.playTone(style === 'shock' ? 240 : 155, 55, 0.34, 0.12);
        this.playPaper(640, 0.23, 0.095);
        break;
      case 'curse':
        this.playTone(470, 110, 0.26, 0.092);
        this.playTone(488, 115, 0.21, 0.05, 0.028);
        break;
      case 'policy':
        this.playTone(135, 70, 0.08, 0.07);
    }
  }

  public playPracticeCard(cardId: CardId): void {
    const sounds: Partial<Record<CardId,AudioSfxKey>> = {
      ar1_indep_charter_draft:'cardSlide1', gl_price_control:'cardPlace2',
      gl_rate_hike:'cardShove1', gl_ela_window:'cardSlide4',
      gl_reserve_pool:'cardPlace3', curse_capital_flight:'cardFan1',
    };
    const key = sounds[cardId];
    if (key) this.playSfxSample(key,{pitchJitter:0.018});
  }

  public playPropAir(stat: StatKey, loss: boolean): void {
    // Crisp tactile mechanical detent accent for statue wheel settlement
    if (loss) {
      const rate = stat === 'CT' ? 1.08 : stat === 'FS' ? 1.15 : 0.96;
      this.playSfxSample('stat_deduct', { rate, level: 0.54, pitchJitter: 0.015 });
    } else {
      this.playSfxSample('flip_click', { rate: stat === 'RO' ? 1.08 : 1.24, level: 0.36, pitchJitter: 0.015 });
    }
  }

  public playCurseExit(
    ashOnly: boolean,
    options?: { chainIndex?: number; somber?: boolean },
  ): void {
    let rate = 1.0;
    if (options?.somber) {
      rate = 0.92;
    } else if (options?.chainIndex !== undefined && options.chainIndex > 0) {
      const idx = Math.min(options.chainIndex, COMBO_PITCH_STEPS.length - 1);
      rate = COMBO_PITCH_STEPS[idx];
      this.comboStep = Math.max(this.comboStep, Math.min(idx + 1, COMBO_PITCH_STEPS.length - 1));
      this.lastComboAtMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    } else {
      rate = this.nextComboRate();
    }

    const played = this.playSfxSample(ashOnly ? 'ash_wind' : 'paper_burn', {
      rate,
      pitchJitter: 0.016,
      duckBgmAmount: 0.24,
      duckBgmSec: 0.52,
    });
    if (played) {
      if (!options?.somber && (options?.chainIndex ?? 0) > 0) {
        const rootHz = ashOnly ? 783.99 : 523.25;
        this.playTone(rootHz * rate, rootHz * rate * 1.12, 0.14, 0.048, 0.014);
      }
      return;
    }
    if (ashOnly) {
      this.playPaper(1850 * rate, 0.36, 0.11);
      this.playSfxSample('cardFan1', { rate: 0.86 * rate, level: 0.5 });
      return;
    }
    this.playWaxCrack(true);
    this.playPaper(740 * rate, 0.34, 0.13);
    this.playTone(215 * rate, 67, 0.28, 0.08);
  }

  public playStatCue(stat: StatKey, loss = false): void {
    const root = { CT: 587.33, RO: 220, FS: 880 }[stat];
    this.playTone(root, root, 0.16, 0.09);
    const answer = root * (loss ? 0.75 : 1.5);
    this.playTone(answer, answer * 0.99, 0.25, 0.065, 0.068);
  }

  /**
   * Progressive Mechanical Wheel Ratchet Tick for 3D Statue Pedestal Rolling Drums:
   * - Pitch & intensity evolve dynamically across `stepIndex / totalSteps` and scale with `totalSteps`
   * - Gains climb up a bright musical brass scale; losses descend into urgent low mechanical detents
   * - Entering danger zone (<= 25) adds a taut metallic tension accent
   */
  public playDialTick(params: {
    stat: StatKey;
    stepIndex: number;
    totalSteps: number;
    direction: 1 | -1;
    currentValue: number;
  }): void {
    if (this.ctx?.state !== 'running' || this.backgroundPaused || !this.canPlaySfx()) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastStatDialTickMs[params.stat] < 30) return;
    if (nowMs - this.lastGlobalDialTickMs < 18) return;
    this.lastStatDialTickMs[params.stat] = nowMs;
    this.lastGlobalDialTickMs = nowMs;

    const { stat, stepIndex, totalSteps, direction, currentValue } = params;
    const progress = Math.max(0, Math.min(1, stepIndex / Math.max(1, totalSteps)));
    const rootHz = stat === 'CT' ? 587.33 : stat === 'FS' ? 698.46 : 440.0;

    if (direction > 0) {
      // Gain: authentic two-part brass ratchet tooth engagement (steel pawl click + rising warm brass tooth snap)
      const climbSemitones = progress * Math.min(11, 2.4 + totalSteps * 0.48);
      const pitchMult = Math.pow(2, climbSemitones / 12);
      const clickRate = Math.min(1.9, 0.94 * pitchMult);
      const clickLevel = 0.34 + progress * 0.22;
      if (!this.playSfxSample('flip_click', { rate: clickRate, level: clickLevel, pitchJitter: 0.008 })) {
        this.playPaper(1850 * clickRate, 0.026, 0.045);
      }
      // Low mechanical brass escapement body + crisp rising chime overtone
      this.playTone(195 * Math.min(1.35, pitchMult), 108, 0.036, 0.042);
      const toneHz = rootHz * 0.86 * pitchMult;
      this.playTone(toneHz, toneHz * 1.03, 0.062, 0.028 + progress * 0.026, 0.008);
    } else {
      // Loss: weighty descending steel ratchet pawl bite + low hollow brass detent body
      const dropSemitones = progress * Math.min(9.5, 2.2 + totalSteps * 0.44);
      const pitchMult = Math.pow(2, -dropSemitones / 12);
      const clickRate = Math.max(0.54, 0.92 * pitchMult);
      const clickLevel = 0.36 + progress * 0.2;
      if (!this.playSfxSample('flip_click', { rate: clickRate, level: clickLevel, pitchJitter: 0.01 })) {
        this.playPaper(1300 * clickRate, 0.03, 0.048);
      }
      const bodyHz = rootHz * 0.54 * pitchMult;
      this.playTone(bodyHz, bodyHz * 0.72, 0.072, 0.044 + progress * 0.022);
      if (currentValue <= 25) {
        this.playTone(1080, 840, 0.048, 0.036, 0.008);
      }
    }
  }

  /**
   * Final Mechanical Detent Lock-In Chime when a Statue Wheel finishes rolling to its target reading.
   * Scales duration, harmonic richness, and weight cleanly with delta magnitude and sign.
   */
  public playDialLatch(params: { stat: StatKey; delta: number; finalValue: number }): void {
    if (this.ctx?.state !== 'running' || this.backgroundPaused || !this.canPlaySfx()) return;
    const { stat, delta, finalValue } = params;
    const mag = Math.abs(delta);
    if (mag === 0) return;

    const rootHz = stat === 'CT' ? 587.33 : stat === 'FS' ? 698.46 : 440.0;

    if (delta > 0) {
      if (mag >= 12) {
        // Major surge: triumphant vault brass lock + 3-note ascending chime
        this.playSfxSample('gold_clink', { rate: 1.22, level: 0.76, pitchJitter: 0.012 });
        this.playTone(rootHz, rootHz, 0.18, 0.055);
        this.playTone(rootHz * 1.25, rootHz * 1.25, 0.22, 0.058, 0.042);
        this.playTone(rootHz * 1.5, rootHz * 1.49, 0.28, 0.064, 0.086);
      } else if (mag >= 6) {
        // Medium gain: bright gold clink + clean rising fifth lock
        this.playSfxSample('gold_clink', { rate: 1.12, level: 0.58, pitchJitter: 0.015 });
        this.playTone(rootHz, rootHz, 0.14, 0.048);
        this.playTone(rootHz * 1.5, rootHz * 1.49, 0.2, 0.054, 0.045);
      } else {
        // Small gain: crisp subtle brass lock detent
        this.playSfxSample('gold_clink', { rate: 1.02, level: 0.4, pitchJitter: 0.015 });
        this.playTone(rootHz * 1.12, rootHz * 1.12, 0.13, 0.042);
      }
    } else {
      const enteringDanger = finalValue <= 25;
      if (mag >= 12 || enteringDanger) {
        // Heavy loss or critical danger threshold: crisp reverse-ratchet dead-stop + taut metallic drop
        this.playSfxSample('stat_deduct', { rate: 0.88, level: 0.94, pitchJitter: 0.012 });
        if (enteringDanger) {
          this.playTone(622.25, 554.37, 0.18, 0.048, 0.042);
        }
      } else if (mag >= 6) {
        // Medium loss: solid dry reverse-ratchet iron detent stop
        if (!this.playSfxSample('stat_deduct', { rate: 1.0, level: 0.76, pitchJitter: 0.012 })) {
          this.playSfxSample('flip_click', { rate: 0.72, level: 0.56 });
        }
      } else {
        // Small cost: crisp mechanical pawl click + brief dry stop
        if (!this.playSfxSample('stat_deduct', { rate: 1.14, level: 0.58, pitchJitter: 0.012 })) {
          this.playSfxSample('flip_click', { rate: 0.82, level: 0.48 });
        }
      }
    }
  }

  public playTrainingCue(cue: StatKey | 'curse' | 'draw' | 'win' | 'fail' | 'turn'): void {
    switch (cue) {
      case 'win': return this.playVictory();
      case 'fail': return this.playDefeat();
      case 'turn': return this.playStampSlam();
      case 'draw': return this.playCardDeploy();
      case 'curse': return this.playCardDeploy('curse');
      default:
        this.playCardDeploy();
        this.playStatCue(cue);
    }
  }

  /**
   * Solemn archival reveal cue when a newly played enemy card gets its close-up spotlight.
   * Uses a low resonant brass/chamber chord + muted cardstock settle so the player notices the new threat immediately.
   */
  public playEnemyReveal(isTaunt = false): void {
    if (!this.canPlaySfx()) return;
    this.playSfxSample('cardPlace2', { rate: isTaunt ? 0.86 : 0.94, level: 0.56, pitchJitter: 0.015 });
    // Deep solemn chamber-bass + brass fifth/minor-second tension overtone (subtle, non-piercing)
    if (isTaunt) {
      this.playTone(110, 98, 0.42, 0.072);
      this.playTone(164.81, 155.56, 0.36, 0.044, 0.045);
      this.playTone(233.08, 220, 0.28, 0.026, 0.09);
    } else {
      this.playTone(130.81, 123.47, 0.38, 0.064);
      this.playTone(196.0, 185.0, 0.32, 0.036, 0.045);
    }
  }

  public playStampSlam(escalate = false, heavy = false): void {
    const combo = escalate ? this.nextComboRate() : 1;
    const rate = heavy ? 0.88 : 1 + (combo - 1) * 0.55;
    if (
      !this.playSfxSample('stamp_slam', {
        rate,
        level: heavy ? 1.05 : 1.0,
        pitchJitter: 0.016,
        duckBgmAmount: heavy ? 0.34 : 0,
        duckBgmSec: heavy ? 0.9 : 0,
      })
    ) {
      this.playPaper(780 * rate, heavy ? 0.14 : 0.09, heavy ? 0.095 : 0.075);
    }
    // Layered tactile desk-thud sub body (heavier low-end slam contrast on Shock Policies)
    if (heavy) {
      this.playTone(96, 36, 0.24, 0.12);
      this.playTone(68, 32, 0.26, 0.095, 0.018);
    } else {
      this.playTone(112 * rate, 44, 0.14, 0.105);
    }
  }

  public playFlipClick(): void {
    if (this.playSfxSample('flip_click', { pitchJitter: 0.03 })) return;
    this.playPaper(1800, 0.035, 0.06);
  }

  /**
   * Subtle brass gear-train & catch-pawl arming engagement right before a Solari split-flap cascade starts.
   */
  public playSplitFlapWindup(): void {
    if (!this.canPlaySfx() || this.backgroundPaused) return;
    if (!this.playSfxSample('flip_click', { rate: 0.86, level: 0.56, pitchJitter: 0.015 })) {
      this.playPaper(1400, 0.035, 0.055);
    }
    this.playTone(155, 225, 0.075, 0.048);
  }

  /**
   * Authentic Solari di Udine split-flap card drop + double elastic flutter clack
   * for the Left Enemy HQ Crisis Pressure display.
   */
  public playSplitFlap(options?: {
    direction?: 1 | -1 | 0;
    stepIndex?: number;
    totalSteps?: number;
    drum?: 'ones' | 'tens';
    level?: number;
  }): void {
    if (!this.canPlaySfx() || this.backgroundPaused) return;
    const dir = options?.direction ?? 0;
    const step = Math.max(0, options?.stepIndex ?? 0);
    const total = Math.max(1, options?.totalSteps ?? 1);
    const progress = Math.min(1, step / total);
    const drumBias = options?.drum === 'tens' ? 0.90 : 1.0;
    // Organic mechanical pitch progression: pressure relief climbs crisply; pressure surge adds heavy drum weight
    const baseRate =
      (dir < 0 ? 1.00 + progress * 0.16 : dir > 0 ? 0.98 - progress * 0.10 : 1.0) * drumBias;
    const level = options?.level ?? (0.82 + progress * 0.16);
    if (!this.playSfxSample('split_flap', { rate: baseRate, level, pitchJitter: 0.022 })) {
      this.playSfxSample('flip_click', { rate: baseRate * 0.92, level: level * 0.85, pitchJitter: 0.02 });
      this.playPaper(2200 * baseRate, 0.045, 0.075);
      this.playTone(230 * baseRate, 115 * baseRate, 0.055, 0.068);
    }
  }

  /**
   * Weighty final Solari drum brake + brass catch-pawl detent lock-in when the Left Split-Flap score settles.
   */
  public playSplitFlapLatch(delta: number): void {
    if (!this.canPlaySfx() || this.backgroundPaused) return;
    const rate = delta < 0 ? 1.08 : delta > 0 ? 0.91 : 1.0;
    if (!this.playSfxSample('split_flap_latch', { rate, level: 0.96, pitchJitter: 0.012 })) {
      this.playSfxSample('flip_click', { rate: 1.15 * rate, level: 0.64 });
    }
    if (delta < 0) {
      // Crisis Pressure reduced: crisp ascending antique-brass harmonic confirmation
      this.playTone(587.33, 880.0, 0.16, 0.048, 0.014);
    } else if (delta > 0) {
      // Crisis Pressure rose: heavy cast-iron warning detent weight
      this.playTone(174.61, 116.54, 0.18, 0.056, 0.01);
    }
  }

  /**
   * Fast glass-enclosed reed-relay click + tiny cathode ionization spark during the Nixie "slot machine" sweep.
   */
  public playNixieRelayStep(stepIndex = 0, totalSteps = 8): void {
    if (!this.canPlaySfx() || this.backgroundPaused) return;
    const progress = Math.min(1, Math.max(0, stepIndex) / Math.max(1, totalSteps));
    // Musical slight rise in relay pitch + subtle rising HV cathode-charge ping as slot-machine approaches lock-in
    const rate = 0.94 + progress * 0.28;
    const level = 0.68 + progress * 0.28;
    if (!this.playSfxSample('nixie_relay', { rate, level, pitchJitter: 0.016 })) {
      this.playSfxSample('flip_click', { rate: 1.32 * rate, level: 0.42, pitchJitter: 0.015 });
    }
    const pingHz = 1318.51 * (0.96 + progress * 0.34);
    this.playTone(pingHz, pingHz * 1.04, 0.042, 0.022 + progress * 0.014);
  }

  /**
   * Authentic Burroughs/IN-18 Nixie tube wave-advance ignition:
   * authoritative relay lock-in + warm 120Hz high-voltage neon plasma bloom + singing borosilicate glass chord.
   */
  public playNixieIgnite(options?: { waveNumber?: number; surgeOnly?: boolean; shattered?: boolean }): void {
    if (!this.canPlaySfx() || this.backgroundPaused) return;
    const wave = options?.waveNumber ?? 2;
    const rate = options?.shattered
      ? 0.76
      : options?.surgeOnly
        ? 0.96
        : wave >= 3
          ? 1.08
          : 1.0;
    const level = options?.surgeOnly ? 0.92 : 1.04;
    if (
      !this.playSfxSample('nixie_ignite', {
        rate,
        level,
        pitchJitter: 0.01,
        duckBgmAmount: 0.24,
        duckBgmSec: 0.75,
      })
    ) {
      this.playSfxSample('flip_click', { rate: 1.38 * rate, level: 0.62 });
      this.playTone(120 * rate, 120 * rate, 0.34, 0.06, 0.015);
      this.playTone(1760 * rate, 1750 * rate, 0.30, 0.042, 0.02);
    }
    if (options?.shattered) {
      this.playTone(320, 74, 0.28, 0.068, 0.02);
    }
  }

  public playWaxCrack(escalate = false): void {
    const combo = escalate ? this.nextComboRate() : 1;
    const rate = 1 + (combo - 1) * 0.55;
    if (this.playSfxSample('wax_crack', { rate, pitchJitter: 0.022 })) return;
    this.playPaper(1600 * rate, 0.065, 0.08);
  }

  public playGoldClink(escalate = false): void {
    const rate = escalate ? this.nextComboRate() : 1;
    const clampedRate = 0.98 + (rate - 1) * 0.55;
    if (this.playSfxSample('gold_clink', { rate: clampedRate, level: 1.0, pitchJitter: 0.012 })) return;
    this.playTone(1174.66 * clampedRate, 1760.0 * clampedRate, 0.16, 0.055);
  }

  public playHitImpact(): void {
    const rate = this.nextComboRate();
    const sfxRate = 0.94 + (rate - 1) * 0.6;
    if (!this.playSfxSample('cardShove1', { rate: sfxRate, level: 0.92, pitchJitter: 0.02 })) {
      this.playPaper(1400 * sfxRate, 0.075, 0.085);
    }
    this.playTone(185 * sfxRate, 66, 0.11, 0.095);
  }

  /**
   * Heavy blunt crack + cast-iron dead-stop thud when an enemy hits 0 HP and becomes incapacitated
   * during the player's action phase (distinct from End-Turn paper-shred liquidation `playKillImpact`).
   */
  public playIncapacitateImpact(): void {
    const combo = this.nextComboRate();
    const crackRate = 0.84 + (combo - 1) * 0.45;
    const stopRate = 0.78 + (combo - 1) * 0.3;
    if (!this.playSfxSample('wax_crack', { rate: crackRate, level: 0.96, pitchJitter: 0.016 })) {
      this.playPaper(1250 * crackRate, 0.08, 0.09);
    }
    this.playSfxSample('stat_deduct', { rate: stopRate, level: 0.76, pitchJitter: 0.012 });
    this.playTone(132 * (0.94 + (combo - 1) * 0.22), 40, 0.18, 0.115);
  }

  public playKillImpact(sweepStep?: number): void {
    let rate: number;
    if (typeof sweepStep === 'number' && sweepStep >= 0) {
      const idx = Math.min(sweepStep, COMBO_PITCH_STEPS.length - 1);
      rate = COMBO_PITCH_STEPS[idx];
      this.comboStep = Math.max(this.comboStep, Math.min(idx + 1, COMBO_PITCH_STEPS.length - 1));
      this.lastComboAtMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    } else {
      rate = this.nextComboRate();
    }
    const dissolveRate = 0.98 + (rate - 1) * 0.62;
    // Crisp mechanical brass cancellation stamp + cascading dry strip-shred + clean harmonic chime
    if (!this.playSfxSample('card_dissolve', { rate: dissolveRate, level: 1.0, pitchJitter: 0.012 })) {
      this.playSfxSample('wax_crack', { rate: dissolveRate, level: 1.0, pitchJitter: 0.015 });
    }
    this.playTone(138 * (0.96 + (rate - 1) * 0.28), 44, 0.18, 0.11);
    if (typeof sweepStep === 'number' && sweepStep >= 1) {
      // Escalating Balatro-style brass harmonic glint on consecutive sweep kills
      this.playTone(587.33 * rate, 880 * rate, 0.14, 0.052, 0.018);
    }
  }

  /**
   * Liquidation Symphony (`overkill`): Heavy crimson/molten-gold wax fracture + sub-weight hammer slam.
   */
  public playOverkillSlam(overkillDmg = 4): void {
    const weightBoost = Math.min(1.18, 1.0 + Math.max(0, overkillDmg) * 0.015);
    this.playSfxSample('stamp_slam', {
      rate: 0.84,
      level: 1.05 * weightBoost,
      pitchJitter: 0.014,
      duckBgmAmount: 0.32,
      duckBgmSec: 0.85,
    });
    this.playSfxSample('card_dissolve', { rate: 0.92, level: 0.92, pitchJitter: 0.012 });
    this.playSfxSample('wax_crack', { rate: 0.88, level: 0.88, pitchJitter: 0.015 });
    this.playTone(94, 34, 0.25, 0.12);
    this.playTone(68, 30, 0.28, 0.10, 0.02);
  }

  /**
   * Liquidation Symphony (`chain_break`): Distinct metallic/tactile cue for Guard breach, Booster sever, or Spawner collapse.
   */
  public playChainBreak(
    role: 'guard' | 'booster' | 'spawner' | 'spawned' = 'guard',
    stepIndex = 0,
  ): void {
    const stepRate = COMBO_PITCH_STEPS[Math.min(Math.max(0, stepIndex), COMBO_PITCH_STEPS.length - 1)];
    if (role === 'guard') {
      // Forged wrought-iron barrier snap + metallic clatter
      this.playSfxSample('wax_crack', { rate: 0.92, level: 1.0, pitchJitter: 0.014 });
      this.playSfxSample('gold_clink', { rate: 0.82, level: 0.86, pitchJitter: 0.015 });
      this.playSfxSample('card_dissolve', { rate: 0.98, level: 0.82, pitchJitter: 0.012 });
      this.playTone(150, 46, 0.18, 0.11);
      this.playTone(1480, 620, 0.12, 0.055, 0.012);
    } else if (role === 'booster') {
      // Reverse-shorting descending brass detent powering off enemy aura
      this.playSfxSample('stat_deduct', { rate: 0.92, level: 0.92, pitchJitter: 0.014 });
      this.playSfxSample('card_dissolve', { rate: 1.04, level: 0.86, pitchJitter: 0.012 });
      this.playTone(784, 311.13, 0.20, 0.068);
      this.playTone(142, 48, 0.16, 0.10);
    } else if (role === 'spawner') {
      // Mother-card core fracture triggering domino cascade
      this.playSfxSample('card_dissolve', { rate: 0.94, level: 1.0, pitchJitter: 0.014 });
      this.playSfxSample('wax_crack', { rate: 0.86, level: 0.94, pitchJitter: 0.015 });
      this.playTone(124, 38, 0.22, 0.115);
    } else {
      // Cascading domino collapse of spawned tokens (escalating semitone snaps)
      this.playSfxSample('wax_crack', { rate: 1.04 * stepRate, level: 0.88, pitchJitter: 0.014 });
      this.playSfxSample('flip_click', { rate: 1.12 * stepRate, level: 0.65, pitchJitter: 0.012 });
      this.playTone(220 * stepRate, 88, 0.11, 0.075);
    }
  }

  /**
   * Liquidation Symphony (`boss_shatter`): Monumental P = 0 Crisis Shatter bell chord & triumphant brass resonance.
   */
  public playBossShatter(): void {
    this.playSfxSample('card_dissolve', {
      rate: 0.88,
      level: 1.05,
      duckBgmAmount: 0.62,
      duckBgmSec: 2.8,
    });
    this.playSfxSample('gold_clink', { rate: 1.18, level: 1.0, pitchJitter: 0.01 });
    this.playSfxSample('danger_pulse', { rate: 1.06, level: 0.88, pitchJitter: 0.01 });
    // Deep sub-shatter impact + monumental D-major antique brass chord (D5 -> F#5 -> A5 -> D6)
    this.playTone(88, 32, 0.34, 0.12);
    this.playTone(587.33, 587.33, 0.55, 0.08, 0.03);
    this.playTone(739.99, 739.99, 0.62, 0.075, 0.09);
    this.playTone(880.0, 880.0, 0.72, 0.08, 0.15);
    this.playTone(1174.66, 1170.0, 0.85, 0.07, 0.22);
  }

  /**
   * Ceremonial Manhattan Project 2/2 golden-wax seal detonation + resonant vault fanfare.
   */
  public playProjectComplete(): void {
    this.playSfxSample('stamp_slam', {
      rate: 0.92,
      level: 1.0,
      duckBgmAmount: 0.42,
      duckBgmSec: 1.6,
    });
    this.playSfxSample('gold_clink', { rate: 1.16, level: 1.0, pitchJitter: 0.01 });
    this.playTone(110, 42, 0.24, 0.11);
    this.playTone(587.33, 587.33, 0.32, 0.068, 0.025);
    this.playTone(880.0, 880.0, 0.42, 0.072, 0.085);
    this.playTone(1174.66, 1172.0, 0.48, 0.06, 0.145);
  }

  /**
   * Quick KARDS-style institution auto-attack (`gl_tax_bureau`) or shield counter-attack strike.
   */
  public playInstitutionStrike(isRetaliate = false): void {
    const rate = isRetaliate ? 1.18 : 1.08;
    if (!this.playSfxSample('cardShove1', { rate, level: 0.82, pitchJitter: 0.018 })) {
      this.playPaper(1750 * rate, 0.065, 0.08);
    }
    this.playSfxSample('flip_click', { rate: isRetaliate ? 1.38 : 1.24, level: 0.62, pitchJitter: 0.015 });
    this.playTone(isRetaliate ? 240 : 196, 78, 0.10, 0.085);
    if (isRetaliate) {
      this.playTone(880, 1174.66, 0.09, 0.045, 0.012);
    }
  }

  /**
   * Subtle warm ascending filament chime when Damage-to-Recovery (`打击回流`) restores RO / FS.
   */
  public playDamageRecovery(): void {
    this.playSfxSample('gold_clink', { rate: 1.14, level: 0.56, pitchJitter: 0.015 });
    this.playTone(440, 659.25, 0.18, 0.055);
    this.playTone(659.25, 880, 0.20, 0.048, 0.045);
  }

  /**
   * Snappy staggered Enemy HQ Dealer wave slam (rapid 130-160ms tabletop slaps).
   */
  public playWaveCardSlam(index = 0): void {
    const rate = Math.max(0.72, 0.90 - index * 0.045);
    if (!this.playSfxSample('card_deploy', { rate, level: 0.94, pitchJitter: 0.016 })) {
      this.playPaper(920 * rate, 0.11, 0.09);
    }
    this.playTone(148 * rate, 52, 0.16, 0.105);
  }

  public playComboChime(kind: 'gold' | 'tick' = 'gold'): void {
    const rate = this.nextComboRate();
    if (kind === 'gold') {
      if (!this.playSfxSample('flip_click', { rate: 0.96 + (rate - 1) * 0.7, level: 0.85 })) {
        this.playPaper(1950 * rate, 0.05, 0.06);
      }
      this.playTone(587.33 * rate, 880 * rate, 0.15, 0.058, 0.016);
    } else {
      if (!this.playSfxSample('flip_click', { rate: 1.04 + (rate - 1) * 0.75, level: 0.65 })) {
        this.playPaper(2200 * rate, 0.04, 0.05);
      }
      this.playTone(659.25 * rate, 652 * rate, 0.1, 0.042);
    }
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
      this.playPaper(1450, 0.16, 0.02);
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
    this.playTone(155, 138, 0.45, 0.07);
  }

  public playVictory(): void {
    if (this.playSfxSample('victory', { duckBgmAmount: 0.58, duckBgmSec: 3.6 })) return;
    this.playTone(293.66, 440.0, 0.65, 0.08);
  }

  public playDefeat(): void {
    if (this.playSfxSample('defeat', { duckBgmAmount: 0.58, duckBgmSec: 3.9 })) return;
    this.playTone(174.61, 110.0, 0.85, 0.08);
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

    const generation = ++this.themeGeneration;
    const playDecoded = (buffer: AudioBuffer | null) => {
      if (generation !== this.themeGeneration) return;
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
    this.playTheme(theme, { gainScale: isEnemyOrCurse ? 0.62 : 0.82 });
  }
}

export const audioDirector = new AudioDirector();
export default audioDirector;

/** Use one delegated listener across menus, settings, dialogs, training and the in-game archive. */
export function installInterfaceAudio(): () => void {
  const control = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return null;
    const el = target.closest('button, [role="button"], [role="tab"], [role="switch"], [role="radio"]');
    return el?.matches(':disabled, [aria-disabled="true"], [data-sound="off"]') ? null : el;
  };

  const hover = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return;
    const el = control(event.target);
    if (!el || (event.relatedTarget instanceof Node && el.contains(event.relatedTarget))) return;
    audioDirector.playHover();
  };
  const click = (event: MouseEvent) => {
    const el = control(event.target);
    if (!el || el.getAttribute('data-sound') === 'card') return;
    const toggle = el.matches('[role="tab"], [role="switch"], [role="radio"], [aria-pressed]');
    audioDirector.playInterfaceClick(toggle);
  };

  document.addEventListener('pointerover', hover, true);
  document.addEventListener('click', click, true);
  return () => {
    document.removeEventListener('pointerover', hover, true);
    document.removeEventListener('click', click, true);
  };
}
