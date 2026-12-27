import {
  BEAT,
  BGM_ASSET_URLS,
  BGM_COUNTRY_SPECS,
  BGM_COUNTRY_TRACKS,
  BGM_MENU_SPEC,
  BGM_TRACK_SPECS,
  BgmEngine,
  CRISIS_CLIMAX_THRESHOLD,
  FILM_BEAT,
  LOOP_PAD_SEC,
  TONE_HELD_HZ,
  TONE_OPEN_HZ,
  computeCrisisPercent,
  isCrisisClimax,
  pickRandomCountryTrack,
  resolveActiveBgmTrackId,
  resolveBattleCountryTrack,
  resolveBattleTension,
  type BgmCountryTrack,
} from './BgmEngine';
import { AudioDirector } from './AudioDirector';

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

function assertClose(actual: number, expected: number, eps: number, msg: string): void {
  if (!Number.isFinite(actual) || Math.abs(actual - expected) > eps) {
    throw new Error(`Assertion failed: ${msg} (expected ${expected} ± ${eps}, got ${actual})`);
  }
}

// ---------------------------------------------------------------------------
// 1. Strict 65% Crisis Threshold (computeCrisisPercent, isCrisisClimax & resolveBattleTension)
// ---------------------------------------------------------------------------

assert(CRISIS_CLIMAX_THRESHOLD === 65, 'CRISIS_CLIMAX_THRESHOLD must equal 65');

const crisisCases: Array<{
  label: string;
  bossPower: number;
  stats: { CT: number; FS: number; RO: number };
  expectedPct: number;
  expectedClimax: boolean;
}> = [
  { label: 'calm start', bossPower: 0, stats: { CT: 100, FS: 100, RO: 100 }, expectedPct: 0, expectedClimax: false },
  { label: 'mid-game normal', bossPower: 50, stats: { CT: 60, FS: 55, RO: 70 }, expectedPct: 50, expectedClimax: false },
  { label: '64% boundary stays normal', bossPower: 64, stats: { CT: 36, FS: 80, RO: 80 }, expectedPct: 64, expectedClimax: false },
  { label: 'exact 65% boss stays normal', bossPower: 65, stats: { CT: 80, FS: 80, RO: 80 }, expectedPct: 65, expectedClimax: false },
  { label: 'exact 65% minStat=35 stays normal', bossPower: 20, stats: { CT: 35, FS: 80, RO: 80 }, expectedPct: 65, expectedClimax: false },
  { label: 'exact 65% on both stays normal', bossPower: 65, stats: { CT: 35, FS: 35, RO: 35 }, expectedPct: 65, expectedClimax: false },
  { label: '65.01% boss triggers climax', bossPower: 65.01, stats: { CT: 90, FS: 90, RO: 90 }, expectedPct: 65.01, expectedClimax: true },
  { label: 'bossPower=66 triggers climax', bossPower: 66, stats: { CT: 80, FS: 80, RO: 80 }, expectedPct: 66, expectedClimax: true },
  { label: 'CT=34 triggers climax (66%)', bossPower: 10, stats: { CT: 34, FS: 80, RO: 80 }, expectedPct: 66, expectedClimax: true },
  { label: 'FS=34 triggers climax (66%)', bossPower: 10, stats: { CT: 80, FS: 34, RO: 80 }, expectedPct: 66, expectedClimax: true },
  { label: 'RO=34 triggers climax (66%)', bossPower: 10, stats: { CT: 80, FS: 80, RO: 34 }, expectedPct: 66, expectedClimax: true },
  { label: 'max picks higher between boss and stat deficit', bossPower: 40, stats: { CT: 12, FS: 60, RO: 60 }, expectedPct: 88, expectedClimax: true },
  { label: 'max picks boss when higher than stat deficit', bossPower: 92, stats: { CT: 30, FS: 60, RO: 60 }, expectedPct: 92, expectedClimax: true },
  { label: 'clamps negative boss and >100 stats to 0', bossPower: -15, stats: { CT: 120, FS: 110, RO: 105 }, expectedPct: 0, expectedClimax: false },
  { label: 'clamps >100 boss to 100', bossPower: 140, stats: { CT: 50, FS: 50, RO: 50 }, expectedPct: 100, expectedClimax: true },
  { label: 'clamps negative stat to 100 crisis', bossPower: 0, stats: { CT: -10, FS: 80, RO: 80 }, expectedPct: 100, expectedClimax: true },
];

for (const tc of crisisCases) {
  const pct = computeCrisisPercent(tc.bossPower, tc.stats);
  const climax = isCrisisClimax(tc.bossPower, tc.stats);
  assertClose(pct, tc.expectedPct, 1e-9, `computeCrisisPercent(${tc.label})`);
  assert(climax === tc.expectedClimax, `isCrisisClimax(${tc.label}): expected ${tc.expectedClimax}, got ${climax}`);
}

// Mid-settlement split-flap rise-then-drop must never trigger a transient climax:
// e.g. boss pressure starts at 58, flips UP to 74 (>65) during enemy_hq_flap_up, then drops to 52 (<=65)
{
  let tension: 'normal' | 'high' = 'normal';
  tension = resolveBattleTension(tension, 74, { CT: 65, FS: 65, RO: 65 }, { settling: true, outcome: 'ongoing' });
  assert(tension === 'normal', 'mid-settlement rise above 65 keeps tension locked at normal');
  tension = resolveBattleTension(tension, 52, { CT: 65, FS: 65, RO: 65 }, { settling: true, outcome: 'ongoing' });
  assert(tension === 'normal', 'mid-settlement drop back to 52 stays normal');
  tension = resolveBattleTension(tension, 52, { CT: 65, FS: 65, RO: 65 }, { settling: false, outcome: 'ongoing' });
  assert(tension === 'normal', 'settled at 52 remains normal');

  // If final settled value truly exceeds 65, climax triggers once settlement finishes
  tension = resolveBattleTension(tension, 72, { CT: 65, FS: 65, RO: 65 }, { settling: true, outcome: 'ongoing' });
  assert(tension === 'normal', 'still locked while settling even if heading to 72');
  tension = resolveBattleTension(tension, 66, { CT: 65, FS: 65, RO: 65 }, { settling: false, outcome: 'ongoing' });
  assert(tension === 'high', 'settled at 66 (>65) enters climax');

  // High tension stays held during settlement even if mid-step drops, then releases once settled <= 65
  tension = resolveBattleTension(tension, 40, { CT: 80, FS: 80, RO: 80 }, { settling: true, outcome: 'ongoing' });
  assert(tension === 'high', 'high tension holds steady while settling');
  tension = resolveBattleTension(tension, 65, { CT: 35, FS: 80, RO: 80 }, { settling: false, outcome: 'ongoing' });
  assert(tension === 'normal', 'settled at exact 65 releases back to normal');

  // Non-ongoing outcomes freeze tension updates
  tension = resolveBattleTension('normal', 90, { CT: 10, FS: 10, RO: 10 }, { settling: false, outcome: 'defeat' });
  assert(tension === 'normal', 'outcome !== ongoing does not trigger climax');
}

// ---------------------------------------------------------------------------
// 2. Track Metadata, Film Beat Compatibility & 7 MP3 Asset URLs
// ---------------------------------------------------------------------------

assertClose(BEAT, 60 / 126, 1e-12, 'BEAT preserves 126 BPM for OpeningFilm.tsx');
assertClose(FILM_BEAT, 60 / 126, 1e-12, 'FILM_BEAT equals 60 / 126');
assertClose(LOOP_PAD_SEC, BEAT, 1e-12, 'LOOP_PAD_SEC preserves room.mp3 padding');

assert(BGM_COUNTRY_TRACKS.length === 3, 'Exactly 3 country tracks');
assert(
  BGM_COUNTRY_TRACKS.join(',') === 'argentina,germany,zimbabwe',
  'BGM_COUNTRY_TRACKS contains argentina, germany, zimbabwe',
);

// Menu spec
assert(BGM_MENU_SPEC.url === './assets/audio/music/tracks/menu.mp3', 'menu URL matches');
assert(BGM_MENU_SPEC.bpm === 105, 'menu BPM = 105');
assert(BGM_MENU_SPEC.bars === 24, 'menu bars = 24');
assertClose(BGM_MENU_SPEC.padSec, 60 / 105, 1e-12, 'menu 1-beat pad');
assertClose(BGM_MENU_SPEC.beatSec * 44100, 25200, 1e-6, 'menu beat = 25200 samples @ 44.1kHz');
assertClose(BGM_MENU_SPEC.loopSec, 24 * 4 * (60 / 105), 1e-9, 'menu loopSec = 24 bars');
assert(BGM_TRACK_SPECS.menu === BGM_MENU_SPEC, 'BGM_TRACK_SPECS.menu wired');

// Country specs
const expectedCountries: Array<{
  id: BgmCountryTrack;
  bpm: number;
  bars: number;
  beatSamples: number;
  normalUrl: string;
  climaxUrl: string;
}> = [
  {
    id: 'argentina',
    bpm: 110.25,
    bars: 24,
    beatSamples: 24000,
    normalUrl: './assets/audio/music/tracks/argentina_normal.mp3',
    climaxUrl: './assets/audio/music/tracks/argentina_climax.mp3',
  },
  {
    id: 'germany',
    bpm: 112.5,
    bars: 24,
    beatSamples: 23520,
    normalUrl: './assets/audio/music/tracks/germany_normal.mp3',
    climaxUrl: './assets/audio/music/tracks/germany_climax.mp3',
  },
  {
    id: 'zimbabwe',
    bpm: 117.6,
    bars: 24,
    beatSamples: 22500,
    normalUrl: './assets/audio/music/tracks/zimbabwe_normal.mp3',
    climaxUrl: './assets/audio/music/tracks/zimbabwe_climax.mp3',
  },
];

for (const exp of expectedCountries) {
  const spec = BGM_COUNTRY_SPECS[exp.id];
  assert(spec.id === exp.id, `${exp.id} id`);
  assert(spec.bpm === exp.bpm, `${exp.id} bpm`);
  assert(spec.bars === exp.bars, `${exp.id} bars`);
  assert(spec.normalUrl === exp.normalUrl, `${exp.id} normalUrl`);
  assert(spec.climaxUrl === exp.climaxUrl, `${exp.id} climaxUrl`);
  assertClose(spec.beatSec, 60 / exp.bpm, 1e-12, `${exp.id} beatSec`);
  assertClose(spec.padSec, 60 / exp.bpm, 1e-12, `${exp.id} padSec`);
  assertClose(spec.barSec, (60 / exp.bpm) * 4, 1e-12, `${exp.id} barSec`);
  assertClose(spec.loopSec, exp.bars * 4 * (60 / exp.bpm), 1e-9, `${exp.id} loopSec`);
  assertClose(spec.beatSec * 44100, exp.beatSamples, 1e-6, `${exp.id} integer beat sample count`);
  assert(BGM_TRACK_SPECS[exp.id] === spec, `BGM_TRACK_SPECS[${exp.id}] wired`);
}

const allUrls = Object.values(BGM_ASSET_URLS);
assert(allUrls.length === 7, 'Exactly 7 MP3 track asset URLs');
assert(new Set(allUrls).size === 7, 'All 7 MP3 track asset URLs are unique');

// ---------------------------------------------------------------------------
// 3. Country & Scene Track Selection Routing
// ---------------------------------------------------------------------------

for (const c of BGM_COUNTRY_TRACKS) {
  assert(resolveActiveBgmTrackId('menu', c) === 'menu', `menu mode always resolves to menu (even when country=${c})`);
  assert(resolveActiveBgmTrackId('battle', c) === c, `battle mode resolves to ${c}`);
  assert(resolveBattleCountryTrack(c, false, 'zimbabwe') === c, `historical mode selects exact country ${c}`);
  assert(resolveBattleCountryTrack('argentina', true, c) === c, `random mode locks rolled track ${c}`);
}

// Headless BgmEngine state routing
const headless = new BgmEngine(null, null);
assert(headless.getSceneMode() === 'menu', 'default sceneMode is menu');
assert(headless.getActiveTrackId() === 'menu', 'default active track is menu');
headless.setCountryTrack('germany');
assert(headless.getCountryTrack() === 'germany', 'countryTrack updates to germany');
assert(headless.getActiveTrackId() === 'menu', 'menu scene stays on menu track');
headless.setSceneMode('battle');
assert(headless.getActiveTrackId() === 'germany', 'battle scene activates germany');
headless.setCountryTrack('zimbabwe');
assert(headless.getActiveTrackId() === 'zimbabwe', 'battle scene switches to zimbabwe');
headless.setBattleTension('high');
assert(headless.getBattleTension() === 'high', 'tension updates to high');
headless.setSceneMode('menu');
assert(headless.getActiveTrackId() === 'menu', 'returning to menu activates menu track');
headless.dispose();

// ---------------------------------------------------------------------------
// 4. pickRandomCountryTrack Distribution & Non-Repeat Guarantees
// ---------------------------------------------------------------------------

{
  const counts: Record<BgmCountryTrack, number> = { argentina: 0, germany: 0, zimbabwe: 0 };
  const trials = 3000;
  for (let i = 0; i < trials; i++) {
    counts[pickRandomCountryTrack()] += 1;
  }
  for (const c of BGM_COUNTRY_TRACKS) {
    assert(counts[c] > 750 && counts[c] < 1250, `uniform distribution for ${c}: got ${counts[c]}/${trials}`);
  }
}

for (const excluded of BGM_COUNTRY_TRACKS) {
  const seen = new Set<BgmCountryTrack>();
  for (let i = 0; i < 400; i++) {
    const picked = pickRandomCountryTrack(excluded);
    assert(picked !== excluded, `pickRandomCountryTrack(${excluded}) must never repeat ${excluded}`);
    seen.add(picked);
  }
  assert(seen.size === 2, `pickRandomCountryTrack(${excluded}) reaches both remaining tracks`);
}

{
  let prev: BgmCountryTrack | undefined;
  for (let i = 0; i < 200; i++) {
    const next = pickRandomCountryTrack(prev);
    assert(next !== prev, `sequential roll #${i} repeated ${prev}`);
    prev = next;
  }
}

// Deterministic edge RNG values
for (const edge of [0, 0.33, 0.34, 0.66, 0.67, 0.999999, 1, -0.5, Number.NaN]) {
  const picked = pickRandomCountryTrack(undefined, () => edge);
  assert(BGM_COUNTRY_TRACKS.includes(picked), `edge rng=${edge} produced valid track`);
  const pickedEx = pickRandomCountryTrack('germany', () => edge);
  assert(pickedEx !== 'germany' && BGM_COUNTRY_TRACKS.includes(pickedEx), `edge rng=${edge} respected exclude`);
}

// ---------------------------------------------------------------------------
// 5. Silent Mock Web Audio Engine Verification (Phase Lock, Filter & Transitions)
// ---------------------------------------------------------------------------

interface ParamEvent {
  type: 'set' | 'linear' | 'exp' | 'target';
  value: number;
  time: number;
  extra?: number;
}

class MockAudioParam {
  public value: number;
  public events: ParamEvent[] = [];
  constructor(initial = 1) {
    this.value = initial;
  }
  setValueAtTime(v: number, t: number): void {
    this.value = v;
    this.events.push({ type: 'set', value: v, time: t });
  }
  linearRampToValueAtTime(v: number, t: number): void {
    this.value = v;
    this.events.push({ type: 'linear', value: v, time: t });
  }
  exponentialRampToValueAtTime(v: number, t: number): void {
    this.value = v;
    this.events.push({ type: 'exp', value: v, time: t });
  }
  setTargetAtTime(v: number, t: number, tau: number): void {
    this.value = v;
    this.events.push({ type: 'target', value: v, time: t, extra: tau });
  }
  cancelScheduledValues(_t: number): void {
    // Recorded implicitly by subsequent events
  }
}

class MockNode {
  public connectedTo: MockNode[] = [];
  connect<T extends MockNode>(dest: T): T {
    this.connectedTo.push(dest);
    return dest;
  }
  disconnect(): void {
    this.connectedTo = [];
  }
}

class MockGainNode extends MockNode {
  public gain = new MockAudioParam(1);
}

class MockBiquadFilterNode extends MockNode {
  public type: BiquadFilterType = 'lowpass';
  public Q = new MockAudioParam(1);
  public frequency = new MockAudioParam(1000);
}

class MockBufferSourceNode extends MockNode {
  public buffer: AudioBuffer | null = null;
  public loop = false;
  public loopStart = 0;
  public loopEnd = 0;
  public startedAt: number | null = null;
  public startedOffset: number | null = null;
  public stoppedAt: number | null = null;
  start(when = 0, offset = 0): void {
    this.startedAt = when;
    this.startedOffset = offset;
  }
  stop(when = 0): void {
    this.stoppedAt = when;
  }
}

class MockOscillatorNode extends MockNode {
  public type: OscillatorType = 'sine';
  public frequency = new MockAudioParam(440);
  public startedAt: number | null = null;
  public stoppedAt: number | null = null;
  start(when = 0): void {
    this.startedAt = when;
  }
  stop(when = 0): void {
    this.stoppedAt = when;
  }
}

class MockAudioContext {
  public state: AudioContextState = 'running';
  public currentTime = 10.0;
  public sampleRate = 44100;
  public filters: MockBiquadFilterNode[] = [];
  public gains: MockGainNode[] = [];
  public sources: MockBufferSourceNode[] = [];
  public oscillators: MockOscillatorNode[] = [];
  private listeners = new Map<string, Set<() => void>>();

  createGain(): MockGainNode {
    const g = new MockGainNode();
    this.gains.push(g);
    return g;
  }
  createBiquadFilter(): MockBiquadFilterNode {
    const f = new MockBiquadFilterNode();
    this.filters.push(f);
    return f;
  }
  createBufferSource(): MockBufferSourceNode {
    const s = new MockBufferSourceNode();
    this.sources.push(s);
    return s;
  }
  createOscillator(): MockOscillatorNode {
    const o = new MockOscillatorNode();
    this.oscillators.push(o);
    return o;
  }
  createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer {
    const channelData = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      duration: length / sampleRate,
      length,
      numberOfChannels: channels,
      sampleRate,
      getChannelData: (ch: number) => channelData[ch],
    } as unknown as AudioBuffer;
  }
  async decodeAudioData(ab: ArrayBuffer): Promise<AudioBuffer> {
    const tag = new TextDecoder().decode(new Uint8Array(ab));
    const duration = 65; // Longer than any 24-bar + 2-beat-pad track
    return { duration, tag } as unknown as AudioBuffer;
  }
  addEventListener(ev: string, fn: () => void): void {
    if (!this.listeners.has(ev)) this.listeners.set(ev, new Set());
    this.listeners.get(ev)!.add(fn);
  }
  removeEventListener(ev: string, fn: () => void): void {
    this.listeners.get(ev)?.delete(fn);
  }
}

async function runMockWebAudioTests(): Promise<void> {
  const originalFetch = globalThis.fetch;
  const fetchedUrls: string[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    fetchedUrls.push(url);
    const bytes = new TextEncoder().encode(url);
    return {
      ok: true,
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    } as Response;
  }) as typeof fetch;

  try {
    const ctx = new MockAudioContext();
    const dest = new MockNode();
    const engine = new BgmEngine(
      ctx as unknown as AudioContext,
      dest as unknown as AudioNode,
      { initialSceneMode: 'menu' },
    );

    const toneFilter = ctx.filters[0];
    assert(toneFilter !== undefined, 'tone filter created on attach');
    assert(toneFilter.frequency.value === TONE_OPEN_HZ, `menu filter must be open at ${TONE_OPEN_HZ} Hz`);

    engine.start(0.5);
    await new Promise((r) => setTimeout(r, 20));

    assert(fetchedUrls.includes('./assets/audio/music/tracks/menu.mp3'), 'menu track fetched');
    assert(engine.isPlaying(), 'menu deck is playing');
    assert(ctx.sources.length === 1, 'menu deck starts 1 source');
    const menuSrc = ctx.sources[0];
    assertClose(menuSrc.loopStart, BGM_MENU_SPEC.padSec, 1e-9, 'menu loopStart = 1-beat pad');
    assertClose(menuSrc.loopEnd, BGM_MENU_SPEC.padSec + BGM_MENU_SPEC.loopSec, 1e-9, 'menu loopEnd = pad + 24 bars');

    // Switch to battle (Germany)
    ctx.currentTime = 15.0;
    engine.setCountryTrack('germany');
    engine.setSceneMode('battle');
    await new Promise((r) => setTimeout(r, 25));

    assert(menuSrc.stoppedAt !== null, 'old menu deck stops on crossfade to battle');
    assert(fetchedUrls.includes('./assets/audio/music/tracks/germany_normal.mp3'), 'germany normal fetched');
    assert(fetchedUrls.includes('./assets/audio/music/tracks/germany_climax.mp3'), 'germany climax fetched');

    const battleSources = ctx.sources.slice(1);
    assert(battleSources.length === 2, 'battle deck starts both normal and climax sources');
    const [normSrc, climSrc] = battleSources;
    const de = BGM_COUNTRY_SPECS.germany;

    assertClose(normSrc.loopStart, de.padSec, 1e-9, 'germany normal loopStart');
    assertClose(normSrc.loopEnd, de.padSec + de.loopSec, 1e-9, 'germany normal loopEnd');
    assertClose(climSrc.loopStart, de.padSec, 1e-9, 'germany climax loopStart');
    assertClose(climSrc.loopEnd, de.padSec + de.loopSec, 1e-9, 'germany climax loopEnd');

    // Phase-lock check: both sources resolve to the exact same loop position at any timestamp
    assert(normSrc.startedAt !== null && climSrc.startedAt !== null, 'both battle stems started');
    assert(normSrc.startedOffset !== null && climSrc.startedOffset !== null, 'both battle stems have offsets');
    const normPhaseZero = normSrc.startedAt! - (normSrc.startedOffset! - de.padSec);
    const climPhaseZero = climSrc.startedAt! - (climSrc.startedOffset! - de.padSec);
    assertClose(normPhaseZero, climPhaseZero, 1e-9, 'normal and climax share exact phase-locked zeroAt');

    const normGain = normSrc.connectedTo[0] as MockGainNode;
    const climGain = climSrc.connectedTo[0] as MockGainNode;
    assertClose(normGain.gain.value, 0.86, 1e-6, 'initial normal think gain = 0.86');
    assertClose(climGain.gain.value, 0, 1e-6, 'initial climax gain = 0');

    // Settle lifts normal gain to 0.95
    ctx.currentTime = 16.0;
    engine.setBattlePhase('settle');
    const lastSettleNorm = normGain.gain.events[normGain.gain.events.length - 1];
    assertClose(lastSettleNorm.value, 0.95, 1e-6, 'settle normal gain = 0.95');

    // Return to think
    ctx.currentTime = 17.0;
    engine.setBattlePhase('think');
    const lastThinkNorm = normGain.gain.events[normGain.gain.events.length - 1];
    assertClose(lastThinkNorm.value, 0.86, 1e-6, 'think normal gain = 0.86');

    // Normal -> High: quantized to next 2-beat boundary + swell & sub-impact oscillators!
    ctx.currentTime = 18.1;
    const oscBefore = ctx.oscillators.length;
    engine.setBattleTension('high');

    const climaxRamp = climGain.gain.events.find((e) => e.type === 'linear' && Math.abs(e.value - 1.12) < 1e-6);
    assert(climaxRamp !== undefined, 'climax ramps to 1.12 on normal -> high');
    const switchAt = climaxRamp!.time - 0.04;
    const halfBar = de.beatSec * 2;
    const halfBarIndex = (switchAt - normPhaseZero) / halfBar;
    assertClose(halfBarIndex, Math.round(halfBarIndex), 1e-5, 'normal -> high quantized to 2-beat half-bar boundary');
    assert(ctx.oscillators.length >= oscBefore + 2, 'normal -> high triggers riser swell + sub-impact oscillators');

    const normalDrop = normGain.gain.events[normGain.gain.events.length - 1];
    assert(normalDrop.type === 'linear' && normalDrop.value === 0, 'normal ramps to 0 on climax');

    // High -> Normal: quantized to next bar boundary with smooth 1.4s release!
    ctx.currentTime = 24.3;
    engine.setBattlePhase('settle');
    engine.setBattleTension('normal');
    // Immediately leaving settle -> think right after tension drops must not cut short the 1.4s release
    engine.setBattlePhase('think');
    const climReleaseEnd = climGain.gain.events[climGain.gain.events.length - 1];
    const climReleaseHold = climGain.gain.events[climGain.gain.events.length - 2];
    assert(climReleaseEnd.type === 'linear' && climReleaseEnd.value === 0, 'climax ramps back to 0');
    assertClose(climReleaseEnd.time - climReleaseHold.time, 1.4, 1e-6, 'high -> normal release lasts 1.4s');
    const barIndex = (climReleaseHold.time - normPhaseZero) / de.barSec;
    assertClose(barIndex, Math.round(barIndex), 1e-5, 'high -> normal quantized to next bar boundary');

    const normReleaseEnd = normGain.gain.events[normGain.gain.events.length - 1];
    assertClose(normReleaseEnd.value, 0.86, 1e-6, 'normal returns to 0.86');

    // Muffled briefing in battle vs open filter in menu
    engine.setBriefingMuffled(true);
    assertClose(toneFilter.frequency.value, TONE_HELD_HZ, 1e-6, 'battle muffled sets filter to TONE_HELD_HZ');
    engine.setSceneMode('menu');
    assertClose(toneFilter.frequency.value, TONE_OPEN_HZ, 1e-6, 'menu mode always restores open TONE_OPEN_HZ');

    engine.dispose();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

// ---------------------------------------------------------------------------
// 6. Forced-Kill SFX Cold-Cache Deferred Playback Verification
// ---------------------------------------------------------------------------

async function runColdCacheKillSfxTest(): Promise<void> {
  const fetched: string[] = [];
  const startedSources: MockBufferSourceNode[] = [];
  const originalWindow = (globalThis as Record<string, unknown>).window;
  const originalFetch = globalThis.fetch;

  class MockSfxContext extends MockAudioContext {
    createDynamicsCompressor() {
      return Object.assign(new MockNode(), {
        threshold: new MockAudioParam(-3.5),
        knee: new MockAudioParam(3),
        ratio: new MockAudioParam(20),
        attack: new MockAudioParam(0.001),
        release: new MockAudioParam(0.09),
      });
    }
    createConvolver() {
      return Object.assign(new MockNode(), { normalize: false, buffer: null });
    }
    createStereoPanner() {
      return Object.assign(new MockNode(), { pan: new MockAudioParam(0) });
    }
    override createBufferSource(): MockBufferSourceNode {
      const s = super.createBufferSource();
      (s as unknown as { playbackRate: MockAudioParam; onended: (() => void) | null }).playbackRate =
        new MockAudioParam(1);
      (s as unknown as { onended: (() => void) | null }).onended = null;
      startedSources.push(s);
      return s;
    }
  }

  (globalThis as Record<string, unknown>).window = {
    AudioContext: MockSfxContext,
    addEventListener: () => {},
    location: { search: '' },
  };
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString();
    fetched.push(url);
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(16) } as Response;
  }) as typeof fetch;

  try {
    const dir = new AudioDirector('TABLETOP');
    // Fire boss forced-kill shatter & overkill slam completely cold (buffers not yet decoded)
    dir.playBossShatter();
    dir.playOverkillSlam(8, 0);
    await new Promise((r) => setTimeout(r, 30));

    assert(fetched.includes('./assets/audio/fx/shatter.flac'), 'playBossShatter fetches shatter.flac');
    assert(fetched.includes('./assets/audio/fx/overkill_1.flac'), 'playOverkillSlam fetches overkill_1.flac');
    assert(fetched.includes('./assets/audio/fx/overkill_2.flac'), 'playOverkillSlam fetches overkill_2.flac');
    const played = startedSources.filter((s) => s.startedAt !== null);
    assert(played.length >= 3, `cold-cache forced-kill cues must still play once decoded (played=${played.length})`);
  } finally {
    if (originalWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = originalWindow;
    globalThis.fetch = originalFetch;
  }
}

await runMockWebAudioTests();
await runColdCacheKillSfxTest();
console.log('OK — bgmRouting: 65% crisis threshold, settled tension gating, forced-kill SFX cold-cache playback, 7 track specs & phase-locked Normal<->Climax transitions');
