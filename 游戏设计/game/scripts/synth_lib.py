"""EKON Shared Hardware-Modeled Dark Electronic DSP & Synthesis Library (`synth_lib.py`).

Pure NumPy + FFmpeg (reusing `sound_kit.py` primitives & EKON's recorded iron/vault strikes).
Zero external dependencies beyond `numpy`. All synthesis and QA is 100% silent file-based.

Aesthetic core:
  - Buckshot Roulette: subterranean sub weight, crisp industrial techno kick/pulse, tight pocket.
  - Brigador / Brigador Killers: roaring 24 dB/oct Moog basslines, wide Oberheim analog brass
    walls, 80s dark gated-reverb concrete drums, razor FM/analog dystopian leads, classical dark
    cello/cathedral organ weight.
  - Strictly dark, grand, roaring — never cheap 8-bit beep, plastic thin synth, or bright pop.
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
import wave
from dataclasses import dataclass
from functools import lru_cache
from typing import Callable, Iterable, Sequence

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from sound_kit import (  # noqa: E402,F401
    AUDIO,
    BANDS,
    FFMPEG,
    SR,
    _response,
    bend,
    click,
    clock,
    convolve,
    cut,
    db,
    desk,
    dice,
    drive,
    edges,
    eq,
    fall,
    in_room,
    loudness,
    mix,
    noise,
    pan,
    plate,
    ring,
    rod,
    room_impulse,
    samples,
    speed,
    squash,
    stretch,
    strike,
    sweep,
    thump,
    voice,
    write_wav,
)

# ---------------------------------------------------------------------------
# Project Paths & Pitch Utilities
# ---------------------------------------------------------------------------

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
GAME_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, '..'))
WAV_ARCHIVE_DIR = os.path.abspath(os.path.join(GAME_DIR, '..', 'BGM配乐小样'))
MP3_TRACKS_DIR = os.path.abspath(os.path.join(AUDIO, 'music', 'tracks'))

SEMI = 2.0 ** (1.0 / 12.0)

_NOTE_OFFSETS = {
    'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11,
}
_NOTE_RE = re.compile(r'^([A-Ga-g])([#b]?)(-?\d+)$')


def midi_hz(midi: float) -> float:
    """Convert MIDI note number (A4=69 -> 440 Hz, C1=24 -> 32.703 Hz) to frequency in Hz."""
    return 440.0 * (2.0 ** ((float(midi) - 69.0) / 12.0))


def note_midi(name: str) -> int:
    """Parse note name like 'D1', 'Bb2', 'F#3', 'Eb4' into MIDI note number."""
    m = _NOTE_RE.match(name.strip())
    if not m:
        raise ValueError(f'Invalid note name: {name!r}')
    letter, acc, octv = m.group(1).upper(), m.group(2), int(m.group(3))
    off = _NOTE_OFFSETS[letter] + (1 if acc == '#' else (-1 if acc == 'b' else 0))
    return (octv + 1) * 12 + off


def note_hz(note: str | int | float) -> float:
    """Convert note name ('D2', 'Eb3') or MIDI number (int/float <= 127) to Hz.
    Note: strings always parse as note names; numbers <= 127 are treated as MIDI notes;
    if you already have Hz, pass it directly or use `semi_hz()`.
    """
    if isinstance(note, str):
        return midi_hz(note_midi(note))
    val = float(note)
    return midi_hz(val) if val <= 127.0 else val


def semi_hz(root_hz: float, semitones: float) -> float:
    """Transpose `root_hz` by `semitones`."""
    return float(root_hz) * (SEMI ** float(semitones))


def chord_hz(notes: Iterable[str | int | float]) -> list[float]:
    """Convert a sequence of note names / MIDI numbers / Hz values into a list of Hz."""
    return [note_hz(n) for n in notes]


# ---------------------------------------------------------------------------
# Exact Integer Sample-Locked TrackGrid & Circular Loop Buffer
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class TrackGrid:
    """Exact integer sample-locked musical grid at 44.1 kHz."""

    bpm: float
    bars: int = 24
    sr: int = SR

    def __post_init__(self) -> None:
        exact_step = self.sr * 60.0 / (self.bpm * 4.0)
        if abs(exact_step - round(exact_step)) > 1e-4:
            raise ValueError(
                f'BPM {self.bpm} does not yield integer 16th-step samples at {self.sr} Hz '
                f'(got {exact_step:.6f})'
            )

    @property
    def step(self) -> int:
        return int(round(self.sr * 60.0 / (self.bpm * 4.0)))

    @property
    def beat(self) -> int:
        return self.step * 4

    @property
    def bar(self) -> int:
        return self.step * 16

    @property
    def pad(self) -> int:
        """1-beat wraparound pad for seamless MP3 encoding."""
        return self.beat

    @property
    def total_steps(self) -> int:
        return self.bars * 16

    @property
    def total_samples(self) -> int:
        return self.bars * self.bar

    @property
    def step_sec(self) -> float:
        return self.step / self.sr

    @property
    def beat_sec(self) -> float:
        return self.beat / self.sr

    @property
    def bar_sec(self) -> float:
        return self.bar / self.sr

    @property
    def total_sec(self) -> float:
        return self.total_samples / self.sr

    def steps_to_sec(self, steps: float) -> float:
        return float(steps) * self.step_sec

    def bars_to_sec(self, bars: float) -> float:
        return float(bars) * self.bar_sec

    def step_to_sample(self, step: float) -> int:
        return int(round(float(step) * self.step))


TRACK_GRIDS: dict[str, TrackGrid] = {
    'menu': TrackGrid(105.0, 24),       # beat=25200, step=6300, bar=100800
    'argentina': TrackGrid(110.25, 24), # beat=24000, step=6000, bar=96000
    'germany': TrackGrid(112.5, 24),    # beat=23520, step=5880, bar=94080
    'zimbabwe': TrackGrid(117.6, 24),   # beat=22500, step=5625, bar=90000
}


def ensure_stereo(x: np.ndarray, pan_pos: float = 0.0) -> np.ndarray:
    """Convert mono to stereo with equal-power pan, or apply gentle balance shift to stereo."""
    if x.ndim not in (1, 2):
        raise ValueError(f'Expected 1D mono or 2D stereo array, got shape {x.shape}')
    if x.ndim == 1:
        return pan(x, float(np.clip(pan_pos, -1.0, 1.0)))
    if abs(pan_pos) < 1e-6:
        return x
    p = float(np.clip(pan_pos, -1.0, 1.0))
    angle = (p + 1.0) * np.pi * 0.25
    # Preserve stereo width while nudging balance
    left_g = np.cos(angle) * np.sqrt(2.0)
    right_g = np.sin(angle) * np.sqrt(2.0)
    out = np.empty_like(x)
    out[:, 0] = x[:, 0] * left_g
    out[:, 1] = x[:, 1] * right_g
    return out


class Loop:
    """Stereo exact-bar circular audio buffer with wraparound tail placement."""

    def __init__(self, grid: TrackGrid, bars: int | None = None):
        self.grid = grid
        self.bars = grid.bars if bars is None else int(bars)
        self.n = self.bars * grid.bar
        self.x = np.zeros((self.n, 2), dtype=np.float64)

    def put(
        self,
        step: float,
        sig: np.ndarray,
        gain: float = 1.0,
        pan_pos: float = 0.0,
        *,
        pan: float | None = None,
        where: float | None = None,
    ) -> None:
        """Place `sig` at 16th-note `step` with circular wraparound.
        Accepts positional `pan_pos` or keyword `pan=` / `where=` for convenience.
        """
        if sig.size == 0 or gain == 0.0:
            return
        p = pan_pos
        if pan is not None:
            p = pan
        elif where is not None:
            p = where
        st = ensure_stereo(sig, p) * float(gain)
        n = self.n
        at = int(round(float(step) * self.grid.step)) % n
        pos = 0
        rem = len(st)
        while rem > 0:
            k = min(rem, n - at)
            self.x[at:at + k] += st[pos:pos + k]
            pos += k
            rem -= k
            at = 0

    def add(self, audio: np.ndarray, gain: float = 1.0) -> None:
        """Add a full-length mono or stereo array into the loop buffer."""
        if audio.ndim == 1:
            audio = np.stack([audio, audio], axis=1)
        m = min(self.n, len(audio))
        self.x[:m] += audio[:m] * float(gain)

    def render(self) -> np.ndarray:
        return self.x.copy()


# ---------------------------------------------------------------------------
# Circular Effects (Zero Seam Clicks Across Loop Boundary)
# ---------------------------------------------------------------------------

_EQ_ALIASES = {
    'lowpass': 'low',
    'lp': 'low',
    'highpass': 'high',
    'hp': 'high',
    'bandpass': 'band',
    'bp': 'band',
    'bell': 'peak',
    'ls': 'lowshelf',
    'hs': 'highshelf',
}


def _norm_stages(stages: Sequence[tuple]) -> list[tuple]:
    out = []
    for st in stages:
        kind = _EQ_ALIASES.get(st[0], st[0])
        out.append((kind, *st[1:]))
    return out


def around(x: np.ndarray, effect: Callable[[np.ndarray], np.ndarray], lead: float = 2.2) -> np.ndarray:
    """Apply a stateful effect seamlessly across the circular loop boundary."""
    k = min(len(x), max(1, samples(lead)))
    y = effect(np.concatenate([x[-k:], x], axis=0))
    return y[k:k + len(x)]


def round_eq(x: np.ndarray, *stages) -> np.ndarray:
    """Zero-seam circular FFT biquad EQ matching the exact buffer length."""
    if not stages:
        return x.copy()
    normed = _norm_stages(stages)
    f = np.fft.rfftfreq(len(x), 1.0 / SR)
    h = np.ones(len(f), dtype=np.complex128)
    for st in normed:
        h *= _response(st[0], f, st[1], st[2] if len(st) > 2 else 0.707, st[3] if len(st) > 3 else 0.0)
    spec = np.fft.rfft(x, axis=0)
    return np.fft.irfft(spec * (h if x.ndim == 1 else h[:, None]), len(x), axis=0)


def mono_low(x: np.ndarray, cutoff: float = 140.0) -> np.ndarray:
    """Collapse stereo sub energy below `cutoff` Hz to mono while keeping upper stereo field intact."""
    if x.ndim == 1:
        return np.stack([x, x], axis=1)
    lo = round_eq(x.mean(axis=1), ('low', cutoff, 0.707))
    hi = round_eq(x, ('high', cutoff, 0.707))
    return np.stack([lo, lo], axis=1) + hi


def stereo_widen(x: np.ndarray, width: float = 1.25, above_hz: float = 200.0) -> np.ndarray:
    """Mid/Side widening strictly above `above_hz` so low-end punch remains rock-solid center."""
    if x.ndim == 1:
        return np.stack([x, x], axis=1)
    lo = round_eq(x, ('low', above_hz, 0.707))
    hi = round_eq(x, ('high', above_hz, 0.707))
    mid = 0.5 * (hi[:, 0] + hi[:, 1])
    side = 0.5 * (hi[:, 0] - hi[:, 1]) * float(width)
    wide_hi = np.stack([mid + side, mid - side], axis=1)
    return lo + wide_hi


@lru_cache(maxsize=16)
def gated_reverb_ir(
    seed: int = 91,
    gate_ms: float = 215.0,
    low: float = 165.0,
    high: float = 4400.0,
    peak_hz: float = 1150.0,
) -> np.ndarray:
    """1980s dark concrete gated-reverb stereo impulse response (dense burst + abrupt gate)."""
    sec = (gate_ms + 75.0) / 1000.0
    t = clock(sec)
    gate_s = gate_ms / 1000.0
    env = np.where(
        t < 0.006,
        t / 0.006,
        np.where(
            t < gate_s,
            0.90 + 0.10 * np.exp(-(t - 0.006) / 0.095),
            np.exp(-((t - gate_s) / 0.015) ** 2),
        ),
    )
    out = []
    for side in range(2):
        r = dice(seed + side)
        n = r.standard_normal(len(t))
        # Early metallic concrete reflections inside first 28ms
        for d_ms, amp in ((4.2, 0.55), (9.8, 0.48), (16.5, 0.42), (24.1, 0.35)):
            idx = samples((d_ms + r.uniform(-1.0, 1.0)) / 1000.0)
            if idx < len(n):
                n[idx] += r.choice((-1.0, 1.0)) * amp * 4.0
        shaped = eq(
            n * env,
            ('high', low),
            ('low', high),
            ('low', high * 1.45),
            ('peak', peak_hz, 1.0, 3.0),
        )
        out.append(shaped)
    ir = np.stack(out, axis=1)
    return ir / (np.sqrt((ir ** 2).sum() / 2.0) + 1e-9)


def dark_hall(
    x: np.ndarray,
    wet: float = 0.28,
    t60: float = 2.2,
    low: float = 115.0,
    high: float = 2400.0,
    seed: int = 41,
    predelay_ms: float = 16.0,
) -> np.ndarray:
    """Dark subterranean concrete/cathedral hall reverb with pre-delay and seamless loop wrap."""
    if wet <= 0.0:
        return ensure_stereo(x).copy()
    st = ensure_stereo(x)
    ir = room_impulse(seed, t60, t60 * 1.35)
    pre_n = samples(predelay_ms / 1000.0)

    def _apply(y: np.ndarray) -> np.ndarray:
        conv = convolve(y, ir)[:len(y)]
        if pre_n > 0 and pre_n < len(conv):
            conv = np.concatenate([np.zeros((pre_n, 2)), conv[:-pre_n]], axis=0)
        tail = eq(conv, ('high', low), ('low', high), ('low', high * 1.35))
        return y + tail * wet

    return around(st, _apply, lead=min(len(st) / SR, t60 * 1.35 + predelay_ms / 1000.0))


def dark_tape_delay(
    x: np.ndarray,
    grid_or_step: TrackGrid | int,
    delay_steps: float = 3.0,
    feedback: float = 0.44,
    wet: float = 0.34,
    cutoff: float = 1650.0,
    ping_pong: bool = True,
    taps: int = 7,
) -> np.ndarray:
    """Circular stereo dark tape delay: each repeat rolls off darker and gains warm tape grit."""
    st = ensure_stereo(x)
    step_n = grid_or_step.step if isinstance(grid_or_step, TrackGrid) else int(grid_or_step)
    d = int(round(delay_steps * step_n))
    acc = np.zeros_like(st)
    tap = st.copy()
    for i in range(1, taps + 1):
        src = tap[:, ::-1] if ping_pong else tap
        tap = np.roll(src, d, axis=0)
        cut_i = max(420.0, cutoff * (0.80 ** (i - 1)))
        tap = round_eq(tap, ('high', 180.0), ('low', cut_i))
        tap = np.tanh(tap * 1.25) / 1.25 * (feedback ** i)
        acc += tap
    return st + acc * wet


def stereo_chorus(
    x: np.ndarray,
    depth_ms: float = 3.6,
    rate_hz: float = 0.30,
    wet: float = 0.46,
    seed: int = 11,
) -> np.ndarray:
    """Circular-safe Juno/Oberheim BBD stereo chorus (LFO quantized to exact loop integer cycles)."""
    n = len(x)
    t = np.arange(n, dtype=np.float64) / SR
    sec = n / SR
    qrate = max(1, round(rate_hz * sec)) / sec if sec >= 2.0 else rate_hz
    idx = np.arange(n, dtype=np.float64)
    st = ensure_stereo(x)
    out = np.zeros((n, 2), dtype=np.float64)
    r = dice(seed)
    base_d = samples(0.0115)
    amp_d = samples(depth_ms / 1000.0)
    dry_g = 1.0 - 0.35 * wet
    for side, ph in enumerate((0.0, np.pi * 0.68)):
        mod = base_d + amp_d * np.sin(2.0 * np.pi * qrate * t + ph + r.uniform(-0.1, 0.1))
        pos = (idx - mod) % n
        i0 = np.floor(pos).astype(np.int64)
        frac = pos - i0
        i1 = (i0 + 1) % n
        src = st[:, side]
        delayed = src[i0] * (1.0 - frac) + src[i1] * frac
        out[:, side] = dry_g * src + wet * delayed
    return out


def sidechain_duck(
    grid_or_n: TrackGrid | int,
    kick_steps: Iterable[float],
    depth: float = 0.68,
    release_s: float = 0.14,
    hold_s: float = 0.018,
    attack_s: float = 0.003,
    step_samples: int | None = None,
) -> np.ndarray:
    """Smooth pumping sidechain gain curve `(N, 1)` aligned to `kick_steps` (zero click attack)."""
    if isinstance(grid_or_n, TrackGrid):
        n = grid_or_n.total_samples
        step_n = grid_or_n.step
    else:
        n = int(grid_or_n)
        if step_samples is None:
            raise ValueError('step_samples is required when grid_or_n is an integer sample count')
        step_n = int(step_samples)

    gain = np.ones(n, dtype=np.float64)
    dur = attack_s + hold_s + release_s * 2.2
    t = np.arange(max(4, samples(dur)), dtype=np.float64) / SR
    att_n = max(1e-5, attack_s)
    rel_n = max(1e-4, release_s)
    env = np.where(
        t < att_n,
        t / att_n,
        np.where(t < att_n + hold_s, 1.0, np.exp(-((t - att_n - hold_s) / rel_n) * 3.5)),
    )
    dip = 1.0 - float(np.clip(depth, 0.0, 0.98)) * env
    offsets = np.arange(len(dip), dtype=np.int64)
    for s in kick_steps:
        at = (offsets + int(round(float(s) * step_n))) % n
        gain[at] = np.minimum(gain[at], dip)
    return gain[:, None]


# ---------------------------------------------------------------------------
# Fast Vectorized Band-Limited Additive + 4-Pole Resonant Filter Core
# ---------------------------------------------------------------------------


def _res_saw_pulse_synth(
    f_inst: np.ndarray,
    fc: np.ndarray,
    res: float,
    max_h: int,
    saw_w: float = 1.0,
    pw_w: float = 0.0,
    pw: float = 0.38,
    phase0: float = 0.0,
    rolloff_exp: float = 1.0,
    seed: int = 0,
    chunk: int = 16384,
) -> np.ndarray:
    """Ultra-fast float32 complex-recurrence band-limited saw/pulse oscillator through a
    time-varying 24 dB/oct 4-pole resonant low-pass filter. Alias-free, lush analog warmth.
    """
    n = len(f_inst)
    r = dice(seed)
    f_min = float(max(20.0, np.min(f_inst)))
    fc_max = float(max(80.0, np.max(fc)))
    # 4-pole filter attenuates >40 dB above ~3.6*fc_max; cap harmonics safely below Nyquist
    eff_h = int(min(max_h, max(4, min(SR * 0.44, fc_max * 3.8) / f_min)))

    ks = np.arange(1, eff_h + 1, dtype=np.float64)
    amp_saw = saw_w / (ks ** rolloff_exp)
    amp_pw = pw_w * (2.0 / (ks * np.pi)) * np.sin(ks * np.pi * pw) if pw_w > 0.0 else 0.0
    amp = (amp_saw + amp_pw).astype(np.float32)
    ph_jit = r.uniform(-0.28, 0.28, eff_h)
    cos_j = np.cos(ph_jit).astype(np.float32)
    sin_j = np.sin(ph_jit).astype(np.float32)

    phase_all = (2.0 * np.pi * np.cumsum(f_inst) / SR + phase0) % (2.0 * np.pi)
    f_arr32 = f_inst.astype(np.float32)
    inv_fc_all = (1.0 / np.maximum(25.0, fc)).astype(np.float32)
    out = np.zeros(n, dtype=np.float32)
    inv_res_sq = np.float32(1.0 / (max(0.35, float(res)) ** 2))
    nyq_hi = np.float32(SR * 0.44)
    inv_nyq_w = np.float32(1.0 / 1200.0)
    c81 = np.float32(0.81 * 0.81)  # 0.90**4

    for start in range(0, n, chunk):
        end = min(n, start + chunk)
        ph1 = phase_all[start:end].astype(np.float32)
        c1 = np.cos(ph1)
        s1 = np.sin(ph1)
        ck = c1.copy()
        sk = s1.copy()
        acc = np.zeros(end - start, dtype=np.float32)
        f_c = f_arr32[start:end]
        inv_fc = inv_fc_all[start:end]

        for idx in range(eff_h):
            k = idx + 1
            a_k = amp[idx]
            if abs(a_k) > 1e-6:
                fk = f_c * np.float32(k)
                x = fk * inv_fc
                x2 = x * x
                dm = np.float32(1.0) - x2
                mag = a_k / np.sqrt((dm * dm + x2 * inv_res_sq) * (np.float32(1.0) + c81 * x2 * x2))
                if fk.max() > nyq_hi - np.float32(1200.0):
                    mag = mag * np.clip((nyq_hi - fk) * inv_nyq_w, np.float32(0.0), np.float32(1.0))
                # sin(k*ph + jit) = sk * cos_j + ck * sin_j
                acc += (sk * cos_j[idx] + ck * sin_j[idx]) * mag
            if k < eff_h:
                nc = ck * c1 - sk * s1
                sk = sk * c1 + ck * s1
                ck = nc

        out[start:end] = acc

    return out.astype(np.float64)


def _freq_trajectory(freq: float, sec: float, glide_from: float | None = None, glide_s: float = 0.055) -> np.ndarray:
    t = clock(sec)
    if glide_from is None or abs(glide_from - freq) < 1e-3:
        return np.full(len(t), float(freq), dtype=np.float64)
    # Smooth exponential pitch glide (portamento)
    tau = max(0.008, min(glide_s, sec * 0.45))
    return float(freq) + (float(glide_from) - float(freq)) * np.exp(-t / tau)


# ---------------------------------------------------------------------------
# Hardware-Modeled Instruments (Dark, Grand, Roaring — Zero Plastic/Toy Sound)
# ---------------------------------------------------------------------------


def moog_bass(
    freq: float,
    sec: float,
    cutoff_start: float = 1280.0,
    cutoff_end: float = 140.0,
    decay_s: float = 0.072,
    res: float = 2.25,
    drive_amt: float = 2.65,
    sub_mix: float = 0.66,
    pw: float = 0.37,
    glide_from: float | None = None,
    octave_double: bool = False,
    seed: int = 0,
) -> np.ndarray:
    """Roaring Moog Sub 37 / Minimoog dual-oscillator 24 dB/oct resonant bass with clean sub
    foundation and asymmetric analog diode saturation. Returns mono.
    """
    t = clock(sec)
    f_base = _freq_trajectory(freq, sec, glide_from, glide_s=0.048)
    # Hardware punch pitch transient at note onset
    punch = 1.0 + 0.013 * np.exp(-t / 0.0085)
    f1 = f_base * punch
    f2 = f_base * 1.0046 * punch

    fc = cutoff_end + (cutoff_start - cutoff_end) * np.exp(-t / max(0.008, decay_s))
    max_h = int(np.clip(5800.0 / max(freq, 24.0), 10, 52))

    osc1 = _res_saw_pulse_synth(f1, fc, res, max_h, saw_w=1.0, pw_w=0.0, seed=seed)
    osc2 = _res_saw_pulse_synth(f2, fc, res, max_h, saw_w=0.25, pw_w=0.82, pw=pw, seed=seed + 17)
    y = (osc1 + 0.78 * osc2) * 0.34

    if octave_double:
        max_h2 = int(np.clip(5400.0 / max(freq * 2.0, 48.0), 8, 30))
        osc_hi = _res_saw_pulse_synth(f1 * 2.002, fc * 1.15, res * 0.9, max_h2, saw_w=0.85, pw_w=0.35, pw=0.42, seed=seed + 31)
        y += osc_hi * 0.24

    # Rock-solid sub-sine locked to fundamental (+ subtle sub-octave warmth if freq >= 55 Hz)
    ph_sub = 2.0 * np.pi * np.cumsum(f_base) / SR
    sub = np.sin(ph_sub) + (0.34 * np.sin(0.5 * ph_sub) if freq >= 55.0 else 0.0)
    raw = y + sub * sub_mix
    sat = drive(raw, drive_amt, bias=0.14)
    return edges(sat, 0.0016, min(0.022, sec * 0.25))


def sub_pedal(
    freq: float,
    sec: float,
    swell_s: float = 0.20,
    drive_amt: float = 1.55,
    harmonic_grit: float = 0.20,
    seed: int = 0,
) -> np.ndarray:
    """Massive 35–85 Hz subterranean analog sub-bass pedal with subtle audible overtone anchor.
    Returns mono.
    """
    t = clock(sec)
    r = dice(seed)
    drift = 1.0 + 0.0012 * np.sin(2.0 * np.pi * 0.24 * t + r.uniform(0, 6.28))
    ph = 2.0 * np.pi * np.cumsum(float(freq) * drift) / SR
    # Fundamental + dark 2nd/3rd warm overtones so small speakers still feel its menace
    sig = np.sin(ph) + harmonic_grit * 0.55 * np.sin(2.0 * ph + 0.2) + harmonic_grit * 0.22 * np.sin(3.0 * ph + 0.5)
    sig = drive(sig * 0.72, drive_amt, bias=0.06)
    sig = eq(sig, ('high', 30.0), ('low', 210.0))
    att = min(swell_s, sec * 0.30)
    rel = min(0.28, sec * 0.25)
    env = bend(sec, (0.0, 0.0), (att, 1.0), (max(att + 0.01, sec - rel), 0.90), (sec, 0.0))
    return sig * env


def oberheim_brass(
    freqs: Sequence[float] | float,
    sec: float,
    cut_lo: float = 220.0,
    cut_hi: float = 1280.0,
    swell_s: float = 0.55,
    release_s: float | None = None,
    res: float = 1.40,
    drive_amt: float = 2.25,
    detune: float = 0.008,
    voices: int = 5,
    stereo_width: float = 0.88,
    seed: int = 0,
) -> np.ndarray:
    """Wide 5–7 voice detuned Oberheim OB-Xa / CS-80 style dark monumental analog brass wall.
    Returns stereo `(N, 2)`.
    """
    t = clock(sec)
    r = dice(seed)
    f_list = np.atleast_1d(np.asarray(freqs, dtype=np.float64))
    voices = max(3, int(voices))
    # Dynamic brass filter trajectory: commanding swell, sustained blaze, dark shadow retreat
    sustain_end = sec * 0.62 if release_s is None else max(swell_s, sec - release_s)
    env_f = (1.0 - np.exp(-t / max(0.035, swell_s))) * np.exp(
        -np.maximum(0.0, t - sustain_end) / max(0.22, (sec - sustain_end) * 0.85 + 0.15)
    )
    fc = cut_lo + (cut_hi - cut_lo) * env_f

    detunes = np.linspace(-detune, detune, voices)
    pans = np.linspace(-stereo_width, stereo_width, voices)
    out = np.zeros((len(t), 2), dtype=np.float64)

    for i_f, f0 in enumerate(f_list):
        max_h = int(np.clip(max(3600.0, cut_hi * 2.6) / max(f0, 28.0), 8, 34))
        for v_i, (det, p_val) in enumerate(zip(detunes, pans)):
            drift = 1.0 + 0.0018 * np.sin(2.0 * np.pi * r.uniform(0.16, 0.44) * t + r.uniform(0, 6.28))
            # Subtle CS-80 brass pitch lip-scoop on attack
            scoop = 1.0 - 0.005 * np.exp(-t / 0.045)
            f_inst = f0 * (1.0 + det) * drift * scoop
            v_sig = _res_saw_pulse_synth(
                f_inst, fc, res, max_h, saw_w=1.0, pw_w=0.22, pw=0.45,
                phase0=r.uniform(0, 6.28), rolloff_exp=1.03, seed=seed + i_f * 97 + v_i * 13,
            )
            angle = (p_val + 1.0) * np.pi * 0.25
            out[:, 0] += v_sig * np.cos(angle)
            out[:, 1] += v_sig * np.sin(angle)

    norm = 1.0 / (max(1.0, voices * 0.48) * (len(f_list) ** 0.62))
    out = drive(out * norm, drive_amt, bias=0.09)
    att = min(0.18, swell_s * 0.45, sec * 0.18)
    rel = min(0.35, sec * 0.24) if release_s is None else min(release_s, sec * 0.45)
    amp = bend(sec, (0.0, 0.0), (att, 1.0), (max(att + 0.01, sec - rel), 0.86), (sec, 0.0))
    return out * amp[:, None]


def dark_organ(
    freqs: Sequence[float] | float,
    sec: float,
    stops: Sequence[float] = (0.5, 1.0, 2.0, 3.0, 4.0),
    stop_gains: Sequence[float] = (0.68, 1.0, 0.52, 0.24, 0.16),
    cutoff: float = 1850.0,
    swell_s: float = 0.16,
    reed_bite: float = 0.0,
    wind_noise: float = 0.03,
    drive_amt: float = 1.45,
    seed: int = 0,
) -> np.ndarray:
    """Solemn cathedral pipe organ (16'/8'/4'/2-2/3'/2' stops) with stereo pipe spread and air chiff.
    Set `reed_bite` (0.3–0.8) for dark bandoneon/harmonium reed-organ texture. Returns stereo `(N, 2)`.
    """
    t = clock(sec)
    r = dice(seed)
    f_list = np.atleast_1d(np.asarray(freqs, dtype=np.float64))
    out = np.zeros((len(t), 2), dtype=np.float64)

    # Slight wind-chest slow pressure breath
    breath = 1.0 + 0.025 * np.sin(2.0 * np.pi * 0.35 * t + r.uniform(0, 6.28))

    for i_f, f0 in enumerate(f_list):
        # Spread pipes gently across the cathedral loft by pitch
        base_pan = float(np.clip(((np.log2(max(f0, 30.0) / 130.0)) * 0.35), -0.68, 0.68))
        note_l = np.zeros(len(t), dtype=np.float64)
        note_r = np.zeros(len(t), dtype=np.float64)
        for st_ratio, st_g in zip(stops, stop_gains):
            fp = f0 * float(st_ratio)
            if fp < 26.0 or fp > SR * 0.38:
                continue
            # Slight authentic pipe chorus detune between L/R ranks
            d_l = fp * (1.0 + r.uniform(-0.0018, -0.0004))
            d_r = fp * (1.0 + r.uniform(0.0004, 0.0018))
            ph_l = 2.0 * np.pi * d_l * t + r.uniform(0, 6.28)
            ph_r = 2.0 * np.pi * d_r * t + r.uniform(0, 6.28)
            # Pipe fundamental + slight 2nd/3rd flue/reed overtones
            ov2 = 0.20 + 0.38 * reed_bite
            ov3 = 0.08 + 0.28 * reed_bite
            ov5 = 0.14 * reed_bite
            sig_l = np.sin(ph_l) + ov2 * np.sin(2.0 * ph_l) + ov3 * np.sin(3.0 * ph_l) + ov5 * np.sin(5.0 * ph_l)
            sig_r = np.sin(ph_r) + ov2 * np.sin(2.0 * ph_r) + ov3 * np.sin(3.0 * ph_r) + ov5 * np.sin(5.0 * ph_r)
            # Subtle pipe chiff onset on upper pipes
            chiff = 1.0 - np.exp(-t / (0.015 + 0.012 / max(0.5, st_ratio)))
            note_l += sig_l * st_g * chiff
            note_r += sig_r * st_g * chiff

        # Band-limited air chiff from pipe mouths
        if wind_noise > 0.0:
            air = eq(noise(seed + i_f * 19, sec, tilt=-3.0), ('band', min(2200.0, f0 * 4.5), 1.4)) * wind_noise
            note_l += air
            note_r += np.roll(air, 47)

        angle = (base_pan + 1.0) * np.pi * 0.25
        out[:, 0] += note_l * np.cos(angle)
        out[:, 1] += note_r * np.sin(angle)

    norm = 1.0 / (2.2 * (len(f_list) ** 0.60))
    out = out * norm * breath[:, None]
    out = eq(out, ('high', 38.0), ('low', cutoff), ('low', cutoff * 1.45))
    if reed_bite > 0.05:
        out = eq(out, ('peak', 920.0, 1.3, 3.5 * reed_bite), ('peak', 2100.0, 1.6, 2.5 * reed_bite))
    out = drive(out, drive_amt, bias=0.05)
    att = min(swell_s, sec * 0.20)
    rel = min(0.24, sec * 0.22)
    env = bend(sec, (0.0, 0.0), (att, 1.0), (max(att + 0.01, sec - rel), 0.92), (sec, 0.0))
    return out * env[:, None]


def dark_strings(
    freqs: Sequence[float] | float,
    sec: float,
    swell_s: float = 0.45,
    vibrato_hz: float = 5.1,
    vibrato_cents: float = 14.0,
    brightness: float = 0.55,
    seed: int = 0,
) -> np.ndarray:
    """Classical dark cello/viola ensemble with delayed vibrato, rosin bow air, and wooden
    body formants. Returns stereo `(N, 2)`.
    """
    t = clock(sec)
    r = dice(seed)
    f_list = np.atleast_1d(np.asarray(freqs, dtype=np.float64))
    out = np.zeros((len(t), 2), dtype=np.float64)

    cut_hi = 750.0 + 1750.0 * float(np.clip(brightness, 0.0, 1.0))
    vib_depth = (2.0 ** (vibrato_cents / 1200.0)) - 1.0
    vib_env = 1.0 - np.exp(-np.maximum(0.0, t - 0.14) / 0.35)
    fc = np.full(len(t), cut_hi, dtype=np.float64)

    for i_f, f0 in enumerate(f_list):
        max_h = int(np.clip(3800.0 / max(f0, 45.0), 8, 28))
        # 4 players per note across left/right cello-viola desks
        for p_idx, (det, pan_v) in enumerate(((-0.0055, -0.72), (-0.0018, -0.24), (0.0020, 0.24), (0.0058, 0.72))):
            v_rate = vibrato_hz * r.uniform(0.92, 1.08)
            vib = 1.0 + vib_depth * vib_env * np.sin(2.0 * np.pi * v_rate * t + r.uniform(0, 6.28))
            f_inst = f0 * (1.0 + det) * vib
            # Bowed string harmonic rolloff ~ 1/k^1.25 with slight pulse coloration
            v_sig = _res_saw_pulse_synth(
                f_inst, fc, res=0.85, max_h=max_h, saw_w=0.90, pw_w=0.22, pw=0.32,
                phase0=r.uniform(0, 6.28), rolloff_exp=1.22, seed=seed + i_f * 53 + p_idx * 11,
            )
            angle = (pan_v + 1.0) * np.pi * 0.25
            out[:, 0] += v_sig * np.cos(angle)
            out[:, 1] += v_sig * np.sin(angle)

    # Subtle rosin bow friction texture
    rosin = eq(noise(seed + 404, sec, tilt=-2.5), ('high', 1100.0), ('low', 4200.0)) * 0.032
    out[:, 0] += rosin
    out[:, 1] += np.roll(rosin, 61)

    # Authentic cello/viola wooden chest formants (warm 230 Hz, woody 520 Hz, nasal bite 1180 Hz)
    norm = 1.0 / (2.6 * (len(f_list) ** 0.62))
    out = eq(
        out * norm,
        ('high', 55.0),
        ('peak', 235.0, 1.3, 3.2),
        ('peak', 540.0, 1.6, 2.2),
        ('peak', 1220.0, 1.8, 1.6),
        ('low', cut_hi * 1.15),
        ('low', 3600.0),
    )
    out = drive(out, 1.35, bias=0.04)
    att = min(swell_s, sec * 0.35)
    rel = min(0.38, sec * 0.28)
    env = bend(sec, (0.0, 0.0), (att, 1.0), (max(att + 0.01, sec - rel), 0.88), (sec, 0.0))
    return out * env[:, None]


def synth_lead(
    freq: float,
    sec: float,
    style: str = 'heroic',
    cutoff_start: float = 2400.0,
    cutoff_end: float = 950.0,
    glide_from: float | None = None,
    vibrato_hz: float = 4.6,
    vibrato_cents: float = 7.0,
    vibrato_delay: float = 0.22,
    fm_amt: float = 0.85,
    drive_amt: float = 2.15,
    sub_oct: float = 0.44,
    seed: int = 0,
) -> np.ndarray:
    """Soaring, passionate, cutting dark analog/FM lead for Climax sections.
    Styles:
      - 'heroic': thick 3-voice detuned dark analog saw + sub-octave + noble subtle vibrato (epic & roaring)
      - 'razor': Brigador Killers cold metallic FM + distorted analog saw bite
      - 'reed': Argentina dark cyberpunk bandoneon/brass-reed passion lead
      - 'acid': Zimbabwe scorching resonant acid-FM darksynth lead
    Returns stereo `(N, 2)`.
    """
    t = clock(sec)
    r = dice(seed)
    f_base = _freq_trajectory(freq, sec, glide_from, glide_s=0.045)
    vib_depth = (2.0 ** (vibrato_cents / 1200.0)) - 1.0
    vib_env = 1.0 - np.exp(-np.maximum(0.0, t - vibrato_delay) / 0.24)
    vib = 1.0 + vib_depth * vib_env * np.sin(2.0 * np.pi * vibrato_hz * t + r.uniform(0, 6.28))
    f_inst = f_base * vib

    if style == 'razor':
        res, dets, pw, fm_r, fm_m = 2.0, (-0.0052, 0.0, 0.0054), 0.34, 2.0, fm_amt * 1.25
        dec_f = max(0.04, sec * 0.35)
    elif style == 'reed':
        res, dets, pw, fm_r, fm_m = 1.45, (-0.0062, 0.0, 0.0066), 0.30, 3.0, fm_amt * 0.85
        dec_f = max(0.10, sec * 0.55)
    elif style == 'acid':
        res, dets, pw, fm_r, fm_m = 2.8, (-0.0040, 0.0, 0.0042), 0.36, 1.5, fm_amt * 1.05
        dec_f = max(0.035, sec * 0.28)
    else:  # 'heroic'
        res, dets, pw, fm_r, fm_m = 1.45, (-0.0058, 0.0, 0.0060), 0.42, 2.0, fm_amt * 0.65
        dec_f = max(0.08, sec * 0.48)

    fc = cutoff_end + (cutoff_start - cutoff_end) * np.exp(-t / dec_f)
    max_h = int(np.clip(5400.0 / max(freq, 80.0), 8, 28))

    # 3-voice stereo supersaw/pulse core
    out = np.zeros((len(t), 2), dtype=np.float64)
    pans = (-0.54, 0.0, 0.54)
    for i_v, (det, pv) in enumerate(zip(dets, pans)):
        v_sig = _res_saw_pulse_synth(
            f_inst * (1.0 + det), fc, res, max_h,
            saw_w=1.0, pw_w=0.40, pw=pw,
            phase0=r.uniform(0, 6.28), rolloff_exp=1.06, seed=seed + i_v * 23,
        )
        angle = (pv + 1.0) * np.pi * 0.25
        out[:, 0] += v_sig * np.cos(angle)
        out[:, 1] += v_sig * np.sin(angle)

    # Cutting FM metallic/brass transient & harmonic edge (controlled so it never sounds shrill/siren-like)
    if fm_m > 0.01:
        ph_c = 2.0 * np.pi * np.cumsum(f_inst) / SR
        idx_env = fm_m * (0.28 + 0.72 * np.exp(-t / max(0.025, sec * 0.22)))
        mod = np.sin(fm_r * ph_c) + 0.24 * np.sin(3.01 * ph_c) * np.exp(-t / 0.035)
        fm_l = np.sin(ph_c + idx_env * mod)
        fm_r_sig = np.sin(ph_c * 1.003 + idx_env * mod * 0.92 + 0.6)
        out[:, 0] += fm_l * 0.36
        out[:, 1] += fm_r_sig * 0.36

    # Sub-octave analog muscle so lead has chest & weight, never thin or piercing
    if sub_oct > 0.0:
        ph_sub = 2.0 * np.pi * np.cumsum(f_inst * 0.5) / SR
        sub_body = np.sin(ph_sub) + 0.38 * np.sin(2.0 * ph_sub)
        out[:, 0] += sub_body * sub_oct
        out[:, 1] += sub_body * sub_oct

    out = drive(out * 0.42, drive_amt, bias=0.09)
    stages = [('high', 140.0), ('low', max(cutoff_start * 1.35, 3200.0)), ('low', 4800.0)]
    if style == 'reed':
        stages.append(('peak', 1080.0, 1.4, 2.8))
    elif style == 'heroic':
        stages.append(('peak', 920.0, 1.0, 1.8))
    out = eq(out, *stages)

    att = 0.007 if style in ('razor', 'acid') else 0.018
    rel = min(0.065, sec * 0.24)
    env = bend(sec, (0.0, 0.0), (att, 1.0), (max(att + 0.01, sec - rel), 0.86), (sec, 0.0))
    return out * env[:, None]


def synth_arp(
    freq: float,
    sec: float,
    style: str = 'fm_cold',
    cutoff_start: float = 2300.0,
    cutoff_end: float = 340.0,
    decay_s: float = 0.062,
    fm_ratio: float = 2.0,
    fm_index: float = 2.6,
    res: float = 2.1,
    drive_amt: float = 1.85,
    seed: int = 0,
) -> np.ndarray:
    """Crisp, driving 16th/8th analog/FM sequencer arp.
    Styles:
      - 'fm_cold': Brigador Killers icy metallic FM stab/arp
      - 'ebm': German industrial resonant saw/pulse sequencer pluck
      - 'metallic': Zimbabwe dark industrial FM kalimba/marimba-steel percussive pluck
      - 'analog': classic warm dark resonant analog arp
    Returns mono.
    """
    t = clock(sec)
    r = dice(seed)

    if style == 'metallic':
        # Dark steel-bar / industrial kalimba-FM hybrid: clear pitch + inharmonic metallic knock
        idx_env = fm_index * np.exp(-t / max(0.014, decay_s * 0.75)) + 0.18 * fm_index * np.exp(-t / max(0.05, sec * 0.6))
        ph = 2.0 * np.pi * float(freq) * t
        mod_metal = np.sin(2.756 * ph + r.uniform(0, 1.0)) + 0.45 * np.sin(4.02 * ph) * np.exp(-t / 0.022)
        body = np.sin(ph + idx_env * mod_metal) + 0.42 * np.sin(ph) * np.exp(-t / max(0.04, decay_s * 1.4))
        knock = eq(noise(seed + 7, sec), ('band', min(3200.0, freq * 3.5), 1.5)) * np.exp(-t / 0.008) * 0.45
        raw = (body + knock) * fall(len(t), max(0.08, decay_s * 2.8))
        shaped = eq(drive(raw * 0.75, drive_amt), ('high', 170.0), ('low', max(cutoff_start, 2400.0)))
        return edges(shaped, 0.0008, min(0.018, sec * 0.25))

    if style == 'fm_cold':
        idx_env = fm_index * np.exp(-t / max(0.015, decay_s)) + 0.30 * fm_index * np.exp(-t / max(0.05, sec * 0.7))
        ph = 2.0 * np.pi * float(freq) * t
        mod1 = np.sin(fm_ratio * ph + r.uniform(0, 1.5))
        mod2 = 0.40 * np.sin(3.01 * ph + r.uniform(0, 1.5)) * np.exp(-t / 0.030)
        c1 = np.sin(ph + idx_env * (mod1 + mod2))
        c2 = np.sin(ph * 1.0038 + 0.85 * idx_env * mod1 + 0.65)
        raw = (c1 + 0.70 * c2) * 0.55
        env = bend(sec, (0.0, 0.0), (0.0025, 1.0), (min(sec * 0.4, decay_s * 1.8), 0.48), (sec, 0.0))
        shaped = eq(drive(raw * env, drive_amt), ('high', 210.0), ('low', cutoff_start), ('low', cutoff_start * 1.35))
        return edges(shaped, 0.0008, min(0.020, sec * 0.25))

    # 'ebm' or 'analog'
    fc = cutoff_end + (cutoff_start - cutoff_end) * np.exp(-t / max(0.010, decay_s))
    f_arr = np.full(len(t), float(freq), dtype=np.float64)
    max_h = int(np.clip(5800.0 / max(freq, 60.0), 8, 34))
    pw_w = 0.75 if style == 'ebm' else 0.35
    sig1 = _res_saw_pulse_synth(f_arr, fc, res, max_h, saw_w=1.0, pw_w=pw_w, pw=0.34, seed=seed)
    sig2 = _res_saw_pulse_synth(f_arr * 1.0042, fc, res, max_h, saw_w=0.7, pw_w=0.4, pw=0.45, seed=seed + 13)
    raw = (sig1 + 0.65 * sig2) * 0.40
    env = bend(sec, (0.0, 0.0), (0.0025, 1.0), (min(sec * 0.45, decay_s * 2.2), 0.52), (sec, 0.0))
    shaped = eq(drive(raw * env, drive_amt, bias=0.08), ('high', 160.0), ('low', max(cutoff_start * 1.4, 3400.0)))
    return edges(shaped, 0.0008, min(0.020, sec * 0.25))


# ---------------------------------------------------------------------------
# Heavy Industrial Drums, Timpani & Crisis Effects
# ---------------------------------------------------------------------------


def industrial_kick(
    punch: float = 1.0,
    sub_hz: float = 46.0,
    click_amt: float = 0.65,
    iron_amt: float = 0.24,
    decay_s: float = 0.27,
    drive_amt: float = 1.75,
    variant: int = 0,
) -> np.ndarray:
    """Subterranean Buckshot Roulette x Brigador industrial kick with tight 2-4 kHz knock. Returns mono."""
    sec = max(0.32, decay_s + 0.08)
    hi_hz = (210.0 if variant % 2 == 0 else 188.0) * (0.85 + 0.15 * punch)
    body = thump(sec, hi_hz, sub_hz, 0.015, decay_s, 2.35 * punch)
    sub_tail = thump(sec, sub_hz * 1.60, max(38.0, sub_hz - 2.0), 0.038, decay_s * 0.84, 1.5)
    # Crisp 2-4.5 kHz industrial beater knock so kick cuts through dense bass & brass
    knock = click(610 + variant, 0.0065, 1600.0, 5600.0) * click_amt
    snap_hi = click(640 + variant, 0.0038, 2800.0, 7200.0) * (click_amt * 0.55)
    wood = eq(strike('wood', 1.22), ('high', 220.0), ('low', 3800.0)) * 0.38 * punch
    door = eq(strike('door', 1.08), ('high', 180.0), ('low', 1800.0)) * iron_amt
    raw = mix(sec + 0.02, (0, body, 0.90), (0, sub_tail, 0.34), (0, knock, 0.72), (0, snap_hi, 0.48), (0, wood, 0.42), (0, door, 1.0))
    return eq(drive(raw, drive_amt + 0.12 * (variant % 3)), ('high', 36.0), ('peak', 2800.0, 1.2, 2.5), ('low', 6600.0))


def gated_snare(
    gate_ms: float = 215.0,
    shell_hz: float = 182.0,
    iron_amt: float = 0.52,
    wet: float = 0.62,
    drive_amt: float = 1.85,
    variant: int = 0,
) -> np.ndarray:
    """Colossal 80s dark gated-reverb concrete snare with crisp crack & EKON iron slam.
    Returns stereo `(N, 2)`.
    """
    shell = thump(0.20, shell_hz * 1.55 + 14.0 * (variant % 3), shell_hz * 0.86, 0.013, 0.14, 2.25)
    # Crisp dark snare wire snap extending cleanly through 3-8 kHz
    wire = eq(
        noise(730 + variant, 0.23),
        ('high', 900.0), ('low', 8600.0), ('peak', 2800.0, 1.0, 4.5), ('peak', 5400.0, 1.1, 3.0),
    ) * fall(samples(0.23), 0.16)
    crack = click(750 + variant, 0.008, 1800.0, 8200.0) * 0.85
    shut = eq(strike('shut', 0.94 + 0.05 * (variant % 3)), ('high', 240.0), ('low', 6800.0)) * iron_amt
    anvil = eq(strike('iron', 1.12 + 0.06 * (variant % 3)), ('high', 520.0), ('low', 6200.0)) * (iron_amt * 0.62)
    dry = mix(0.30, (0, shell, 0.94), (0, wire, 0.86), (0, crack, 0.68), (0, shut, 1.0), (0, anvil, 1.0))
    dry = drive(dry, drive_amt)
    ir = gated_reverb_ir(seed=91 + (variant % 2) * 4, gate_ms=gate_ms, high=4600.0)
    splash = convolve(dry, ir) * wet
    total = np.zeros((max(len(dry), len(splash)), 2), dtype=np.float64)
    total[:len(dry), 0] += dry * 0.88
    total[:len(dry), 1] += dry * 0.88
    total[:len(splash)] += splash
    return edges(eq(total, ('high', 105.0), ('peak', 3200.0, 1.1, 2.2), ('low', 9400.0)), 0.0004, 0.022)


def war_tom(
    pitch_hz: float = 86.0,
    gate_ms: float = 195.0,
    wet: float = 0.44,
    drive_amt: float = 2.0,
    variant: int = 0,
) -> np.ndarray:
    """Heavy dark industrial war-tom / 80s Simmons gated electronic tom. Returns stereo `(N, 2)`."""
    body = thump(0.40, pitch_hz * 1.55, pitch_hz * 0.72, 0.030, 0.30, drive_amt)
    skin = eq(strike('wood', 0.92 + 0.08 * (variant % 3)), ('low', 3600.0)) * 0.44
    slap = click(680 + variant, 0.007, 1400.0, 5200.0) * 0.45
    dry = eq(mix(0.42, (0, body, 0.94), (0, skin, 0.46), (0, slap, 0.48)), ('high', 52.0), ('low', 4200.0))
    dry = drive(dry, 1.45)
    ir = gated_reverb_ir(seed=97, gate_ms=gate_ms, high=3400.0)
    splash = convolve(dry, ir) * wet
    out = np.zeros((max(len(dry), len(splash)), 2), dtype=np.float64)
    out[:len(dry), 0] += dry * 0.90
    out[:len(dry), 1] += dry * 0.90
    out[:len(splash)] += splash
    return edges(out, 0.0007, 0.026)


def dark_hat(
    open_: bool = False,
    decay_s: float | None = None,
    bright_hz: float = 11500.0,
    variant: int = 0,
) -> np.ndarray:
    """Crisp, dark industrial electronic hi-hat (6-osc metallic cluster + shaped transient air). Returns mono."""
    d_s = (0.16 if open_ else 0.038) if decay_s is None else float(decay_s)
    sec = max(0.044, d_s * 1.25)
    t = clock(sec)
    ratios = (263.0, 391.0, 521.0, 683.0, 811.0, 1019.0)
    metal = sum(np.sign(np.sin(2.0 * np.pi * f * 4.4 * t + variant)) for f in ratios) / len(ratios)
    hiss = noise(760 + variant, sec)
    raw = 0.48 * metal + 0.52 * hiss
    shaped = eq(raw, ('high', 3600.0), ('low', bright_hz), ('peak', 6400.0, 1.1, 3.0))
    return edges(shaped * fall(len(t), d_s), 0.0004, min(0.012, sec * 0.25))


def timpani_hit(
    pitch_hz: float = 73.416,
    sec: float = 1.65,
    hardness: float = 0.72,
    drive_amt: float = 1.55,
    seed: int = 0,
) -> np.ndarray:
    """Monumental orchestral/cinematic dark timpani hit with true kettledrum modal overtones.
    Returns stereo `(N, 2)`.
    """
    t = clock(sec)
    # Authentic circular membrane modes (preferred modes 1.0, 1.50, 1.98, 2.44, 2.91)
    ratios = np.array([1.0, 1.504, 1.985, 2.442, 2.91])
    gains = np.array([1.0, 0.52, 0.34, 0.20, 0.12]) * (0.7 + 0.6 * hardness) ** np.array([0, 0.4, 0.8, 1.1, 1.4])
    t60s = np.array([sec * 0.92, sec * 0.58, sec * 0.36, sec * 0.22, sec * 0.14])
    # Initial membrane pitch stretch drop on heavy strike
    stretch_env = 1.0 + 0.045 * hardness * np.exp(-t / 0.042)
    ph = 2.0 * np.pi * np.cumsum(float(pitch_hz) * stretch_env) / SR
    r = dice(seed)
    body = np.zeros(len(t), dtype=np.float64)
    for rt, g, d in zip(ratios, gains, t60s):
        body += g * np.sin(rt * ph + r.uniform(-0.3, 0.3)) * fall(len(t), max(0.05, d))
    # Felt-mallet impact thud
    mallet = thump(0.18, pitch_hz * 2.4, pitch_hz * 0.95, 0.018, 0.14, 1.8) * (0.45 + 0.45 * hardness)
    dry = mix(sec, (0, body * 0.72, 1.0), (0, mallet, 0.55))
    dry = eq(drive(dry, drive_amt, bias=0.06), ('high', 34.0), ('low', 1600.0))
    wet = convolve(dry, room_impulse(seed + 19, 1.45, 1.75))[:len(dry)] * 0.36
    out = np.stack([dry * 0.88, dry * 0.88], axis=1) + eq(wet, ('high', 85.0), ('low', 1400.0))
    return edges(out, 0.001, 0.08)


def crisis_siren(
    freq_lo: float,
    freq_hi: float,
    sec: float,
    cycles: float = 1.0,
    drive_amt: float = 2.15,
    cutoff: float = 1550.0,
    seed: int = 0,
) -> np.ndarray:
    """Dreadful dual-detuned dystopian brass/air-raid crisis siren (Brigador signature). Returns mono."""
    t = clock(sec)
    r = dice(seed)
    f_curve = freq_lo + (freq_hi - freq_lo) * (0.5 - 0.5 * np.cos(2.0 * np.pi * cycles * t / max(0.1, sec)))
    ph1 = 2.0 * np.pi * np.cumsum(f_curve) / SR + r.uniform(0, 6.28)
    ph2 = 2.0 * np.pi * np.cumsum(f_curve * 1.0055) / SR + r.uniform(0, 6.28)
    horn = 0.55 * np.sin(0.5 * ph1)
    for k in range(1, 11):
        w = 1.0 / (k ** 0.95)
        horn += w * (0.62 * np.sin(k * ph1) + 0.45 * np.sin(k * ph2))
    shaped = eq(
        drive(horn / 2.6, drive_amt, bias=0.08),
        ('high', 140.0),
        ('low', cutoff),
        ('low', cutoff * 1.35),
        ('peak', 560.0, 1.0, 3.0),
    )
    att = min(0.45, sec * 0.22)
    rel = min(0.50, sec * 0.24)
    env = bend(sec, (0.0, 0.0), (att, 1.0), (max(att + 0.01, sec - rel), 0.92), (sec, 0.0))
    return shaped * env


def industrial_perc(
    kind: str = 'press',
    rate: float = 1.0,
    high_hz: float = 240.0,
    low_hz: float = 3400.0,
) -> np.ndarray:
    """Dark-shaped EKON recorded industrial iron/vault/press/key strike. Returns mono."""
    return eq(strike(kind, rate), ('high', high_hz), ('low', low_hz))


# ---------------------------------------------------------------------------
# Transition Demo Renderer (Normal -> Dramatic Riser + Sub Drop -> Climax -> Normal)
# ---------------------------------------------------------------------------


def render_transition_demo(
    normal: np.ndarray,
    climax: np.ndarray,
    grid: TrackGrid,
    normal_bars: int = 8,
    climax_bars: int = 10,
    tail_bars: int = 4,
    root_hz: float = 36.7081,
    seed: int = 77,
) -> np.ndarray:
    """Render a seamless audition WAV demonstrating the 75% crisis crossover:
      - `normal_bars` (default 8) bars of Normal
      - 2-beat dark tension riser + sub-impact drop right on bar `normal_bars` downbeat
      - `climax_bars` (default 10) bars of phase-locked Climax (sliced from exact bar offset!)
      - `tail_bars` (default 4) bars smooth release back to phase-locked Normal

    Preserves the authentic loudness jump between Normal and Climax!
    """
    norm_st = ensure_stereo(normal)
    clim_st = ensure_stereo(climax)
    bar_n = grid.bar
    total_bars = normal_bars + climax_bars + tail_bars
    total_n = total_bars * bar_n

    def _tile(arr: np.ndarray, target_n: int) -> np.ndarray:
        reps = int(np.ceil(target_n / len(arr)))
        return np.tile(arr, (reps, 1))[:target_n]

    n_full = _tile(norm_st, total_n)
    c_full = _tile(clim_st, total_n)

    sw_in = normal_bars * bar_n          # Exact Bar 8 downbeat
    sw_out = (normal_bars + climax_bars) * bar_n  # Exact Bar 18 downbeat

    # Smooth sample-accurate crossfade envelopes:
    # - Normal -> Climax: razor-tight 18ms slam right onto bar 8 downbeat
    # - Climax -> Normal: smooth 1.4s release starting at bar 18 downbeat
    g_clim = np.zeros(total_n, dtype=np.float64)
    slam_n = samples(0.018)
    rel_n = min(samples(1.40), tail_bars * bar_n // 2)

    g_clim[sw_in - slam_n:sw_in] = np.linspace(0.0, 1.0, slam_n) ** 1.5
    g_clim[sw_in:sw_out] = 1.0
    g_clim[sw_out:sw_out + rel_n] = np.cos(np.linspace(0.0, np.pi * 0.5, rel_n)) ** 2
    g_norm = 1.0 - g_clim

    # Slight 2-beat high-pass tension lift on Normal right before the drop (heightens impact!)
    riser_n = grid.beat * 2
    r_start = max(0, sw_in - riser_n)
    base = n_full * g_norm[:, None] + c_full * g_clim[:, None]
    if sw_in > r_start:
        pre_slice = base[r_start:sw_in]
        hp_slice = eq(pre_slice, ('high', 240.0))
        lift = (np.linspace(0.0, 1.0, sw_in - r_start) ** 2.2)[:, None] * 0.65
        base[r_start:sw_in] = pre_slice * (1.0 - lift) + hp_slice * lift

    # 2-beat dark riser: upward noise sweep + tense rising metallic/brass pitch whine
    riser_sec = riser_n / SR
    t_r = np.arange(riser_n, dtype=np.float64) / SR
    noise_rise = sweep(
        noise(seed, riser_sec),
        np.geomspace(180.0, 1250.0, 24),
        np.geomspace(680.0, 5200.0, 24),
    )
    # Rising octave dissonant synth tension tone
    f_rise = np.geomspace(root_hz * 2.0, root_hz * 4.0, riser_n)
    ph_r = 2.0 * np.pi * np.cumsum(f_rise) / SR
    tone_rise = eq(drive(np.sin(ph_r) + 0.5 * np.sin(2.0 * ph_r + 0.4), 2.1), ('high', 140.0), ('low', 2800.0))
    r_env = (t_r / max(1e-4, riser_sec)) ** 2.1
    # Cut 8ms before downbeat for dramatic micro-breath before the slam
    cut_n = min(riser_n // 8, samples(0.010))
    if cut_n > 0:
        r_env[-cut_n:] *= np.linspace(1.0, 0.0, cut_n)
    riser_sig = (noise_rise * 0.55 + tone_rise * 0.24) * r_env
    riser_st = np.stack([riser_sig, np.roll(riser_sig, 29)], axis=1) * 0.48
    base[r_start:r_start + riser_n] += riser_st

    # Massive Sub-Impact Drop right on Bar 8 downbeat
    imp_sec = min(1.8, climax_bars * grid.bar_sec * 0.25)
    sub_boom = thump(imp_sec, max(98.0, root_hz * 3.0), max(34.0, root_hz), 0.055, imp_sec * 0.78, 2.4)
    iron_crash = eq(strike('iron', 0.48), ('low', 1800.0)) * 0.55
    door_slam = eq(strike('door', 0.82), ('low', 1400.0)) * 0.45
    imp_mono = mix(imp_sec, (0, sub_boom, 0.90), (0, iron_crash, 0.65), (0, door_slam, 0.55))
    imp_st = convolve(imp_mono, gated_reverb_ir(seed=seed + 3, gate_ms=260.0))[:len(imp_mono)] * 0.42
    imp_st += np.stack([imp_mono, imp_mono], axis=1) * 0.85
    imp_st = edges(eq(imp_st, ('high', 30.0), ('low', 3200.0)), 0.0005, 0.12) * 0.58

    k = min(len(imp_st), total_n - sw_in)
    base[sw_in:sw_in + k] += imp_st[:k]

    # Gentle safety limiter preserving true dynamics (peak <= -1.0 dB)
    top = db(-1.0)
    peak = float(np.abs(base).max())
    if peak > top * 0.92:
        # Soft-knee limiter only touching transient spikes above -1.6 dB
        knee = top * 0.84
        mag = np.abs(base)
        over = np.maximum(0.0, mag - knee)
        scale = np.where(mag > knee, (knee + (top - knee) * np.tanh(over / max(1e-9, top - knee))) / np.maximum(mag, 1e-12), 1.0)
        base = base * scale

    return edges(base, 0.015, 0.35)


# ---------------------------------------------------------------------------
# Mastering, Seamless Loop Pair Export & Objective QA Analyzer
# ---------------------------------------------------------------------------


def integrated_lufs(x: np.ndarray) -> float:
    """ITU-R BS.1770-4 / EBU R128 gated K-weighted integrated loudness in LUFS (matches ffmpeg ebur128)."""
    y = round_eq(x, ('highshelf', 1681.97, 0.7071, 4.0), ('high', 38.13, 0.5003))
    p_sig = (y ** 2) if y.ndim == 1 else (y ** 2).sum(axis=1)
    # 400ms block with 100ms hop per EBU R128 gating spec
    blk = samples(0.4)
    hop = samples(0.1)
    if len(p_sig) < blk:
        return float(-0.691 + 10.0 * np.log10(float(p_sig.mean()) + 1e-12))
    cs = np.concatenate([[0.0], np.cumsum(p_sig)])
    starts = np.arange(0, len(p_sig) - blk + 1, hop)
    z = (cs[starts + blk] - cs[starts]) / blk
    # Absolute gate (-70 LUFS) then relative gate (-10 LU below ungated mean)
    abs_mask = (-0.691 + 10.0 * np.log10(z + 1e-12)) > -70.0
    if not np.any(abs_mask):
        return -70.0
    z_abs = z[abs_mask]
    rel_thresh_lufs = -0.691 + 10.0 * np.log10(float(z_abs.mean()) + 1e-12) - 10.0
    rel_mask = (-0.691 + 10.0 * np.log10(z_abs + 1e-12)) > rel_thresh_lufs
    z_final = z_abs[rel_mask] if np.any(rel_mask) else z_abs
    return float(-0.691 + 10.0 * np.log10(float(z_final.mean()) + 1e-12))


def _soft_limit_stereo(x: np.ndarray, ceiling_db: float = -1.1) -> np.ndarray:
    """Transparent look-free soft-knee master peak limiter (never clips, preserves punch)."""
    top = db(ceiling_db)
    knee = top * 0.80
    peak_env = np.abs(x).max(axis=1) if x.ndim == 2 else np.abs(x)
    over = np.maximum(0.0, peak_env - knee)
    gain = np.where(
        peak_env > knee,
        (knee + (top - knee) * np.tanh(over / max(1e-9, top - knee))) / np.maximum(peak_env, 1e-12),
        1.0,
    )
    return x * (gain[:, None] if x.ndim == 2 else gain)


def master_track(
    x: np.ndarray,
    target_lufs: float = -14.5,
    balance: Sequence[float] | None = None,
    low_cut: float = 30.0,
    high_cut: float = 14500.0,
    peak_db: float = -1.15,
    mono_below_hz: float = 135.0,
    glue: bool = True,
) -> np.ndarray:
    """Master a stereo seamless loop:
      1. DC removal
      2. Mono-below-135 Hz sub anchoring
      3. Optional 5-band dark spectral balance (`voice`)
      4. Circular global HPF/LPF polish
      5. Gentle circular bus glue compression
      6. Exact target LUFS calibration + transparent soft-knee limiter (true peak <= `peak_db`)
    """
    y = ensure_stereo(x).astype(np.float64)
    y = y - y.mean(axis=0, keepdims=True)
    if mono_below_hz > 0.0:
        y = mono_low(y, mono_below_hz)
    if balance is not None:
        y = around(y, lambda s: voice(s, balance, reach=6.5), lead=1.5)
    y = round_eq(y, ('high', low_cut, 0.707), ('low', high_cut, 0.707))

    if glue:
        # Normalize temporarily to ~-15 LUFS so bus glue threshold behaves consistently
        cur = integrated_lufs(y)
        y = y * db(-15.0 - cur)
        y = around(y, lambda s: squash(s, threshold=0.46, ratio=2.4, attack=0.012, release=0.11), lead=1.5)

    # Iterative LUFS + ceiling convergence (2 passes guarantee exact LUFS & safe true peak)
    for _ in range(3):
        cur = integrated_lufs(y)
        y = y * db(target_lufs - cur)
        y = _soft_limit_stereo(y, ceiling_db=peak_db)

    # Final hard true-peak guard (4x oversampled check)
    tp = _measure_true_peak_linear(y)
    max_allowed = db(peak_db)
    if tp > max_allowed:
        y = y * (max_allowed / tp)
    return y


def export_track_pair(
    audio: np.ndarray,
    wav_path: str,
    mp3_path: str,
    pad_samples: int,
    kbps: int = 160,
) -> dict[str, object]:
    """Write exact bare seamless loop WAV to `wav_path` AND 1-beat wraparound-padded seamless MP3
    (`[audio[-pad:], audio, audio[:pad]]`) to `mp3_path`.
    """
    st = ensure_stereo(audio)
    os.makedirs(os.path.dirname(os.path.abspath(wav_path)), exist_ok=True)
    os.makedirs(os.path.dirname(os.path.abspath(mp3_path)), exist_ok=True)

    write_wav(wav_path, st)

    pad = int(pad_samples)
    ringed = np.concatenate([st[-pad:], st, st[:pad]], axis=0)
    subprocess.run(
        [
            FFMPEG, '-v', 'error', '-y',
            '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-',
            '-c:a', 'libmp3lame', '-b:a', f'{int(kbps)}k',
            '-map_metadata', '-1', mp3_path,
        ],
        input=np.clip(ringed, -1.0, 1.0).astype('<f4').tobytes(),
        check=True,
    )
    return {
        'wav_path': wav_path,
        'mp3_path': mp3_path,
        'wav_kb': round(os.path.getsize(wav_path) / 1024.0, 1),
        'mp3_kb': round(os.path.getsize(mp3_path) / 1024.0, 1),
        'samples': len(st),
        'pad_samples': pad,
    }


def _read_audio_file(path: str) -> tuple[np.ndarray, int]:
    ext = os.path.splitext(path)[1].lower()
    if ext == '.wav':
        with wave.open(path, 'rb') as wf:
            ch = wf.getnchannels()
            sw = wf.getsampwidth()
            sr = wf.getframerate()
            raw = wf.readframes(wf.getnframes())
        if sw == 2:
            arr = np.frombuffer(raw, dtype='<i2').astype(np.float64) / 32768.0
        elif sw == 4:
            arr = np.frombuffer(raw, dtype='<i4').astype(np.float64) / 2147483648.0
        else:
            raise ValueError(f'Unsupported WAV sample width: {sw}')
        if ch > 1:
            arr = arr.reshape(-1, ch)
        return arr, sr
    raw = subprocess.run(
        [FFMPEG, '-v', 'error', '-i', path, '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'],
        capture_output=True,
        check=True,
    ).stdout
    return np.frombuffer(raw, dtype='<f4').astype(np.float64).reshape(-1, 2), SR


def _measure_true_peak_linear(x: np.ndarray) -> float:
    """Fast 4x oversampled true-peak estimation (windowed around top sample peaks)."""
    abs_x = np.abs(x)
    sample_peak = float(abs_x.max())
    if sample_peak < 1e-9:
        return 0.0
    # Inspect 2048-sample windows around the highest peaks for speed + exactness
    flat = abs_x.max(axis=1) if x.ndim == 2 else abs_x
    top_idx = int(np.argmax(flat))
    win = 1024
    lo = max(0, top_idx - win)
    hi = min(len(x), top_idx + win)
    seg = x[lo:hi]
    if seg.ndim == 1:
        seg = seg[:, None]
    tp = sample_peak
    m = len(seg)
    for c in range(seg.shape[1]):
        sp = np.fft.rfft(seg[:, c])
        wide = np.zeros(m * 2 + 1, dtype=np.complex128)
        wide[:len(sp)] = sp
        up = np.fft.irfft(wide, m * 4) * 4.0
        tp = max(tp, float(np.abs(up).max()))
    return tp


def analyze_audio(path_or_array: str | np.ndarray, grid: TrackGrid | None = None) -> dict[str, object]:
    """Objective silent QA report for a WAV/MP3 path or numpy audio array.
    Returns LUFS, peak dBFS, true peak dBFS, crest factor dB, 5-band energy percentages,
    and loop-seam click delta.
    """
    if isinstance(path_or_array, str):
        x, sr = _read_audio_file(path_or_array)
    else:
        x = np.asarray(path_or_array, dtype=np.float64)
        sr = SR

    n = len(x)
    ch = 1 if x.ndim == 1 else x.shape[1]
    lufs_val = integrated_lufs(x)
    short_lufs = float(loudness(x, window=min(3.0, n / sr)))

    sample_peak = float(np.abs(x).max())
    true_peak = _measure_true_peak_linear(x)
    rms = float(np.sqrt(np.mean(x ** 2)))
    peak_dbfs = float(20.0 * np.log10(max(1e-12, sample_peak)))
    true_peak_dbfs = float(20.0 * np.log10(max(1e-12, true_peak)))
    rms_dbfs = float(20.0 * np.log10(max(1e-12, rms)))
    crest_db = peak_dbfs - rms_dbfs

    # 5-band spectral energy distribution
    spec = np.abs(np.fft.rfft(x, axis=0)) ** 2
    power = spec if x.ndim == 1 else spec.sum(axis=1)
    freqs = np.fft.rfftfreq(n, 1.0 / sr)
    band_names = ('sub_30_120', 'lowmid_120_400', 'mid_400_1500', 'pres_1500_5000', 'air_5000_14000')
    raw_e = [float(power[(freqs >= a) & (freqs < b)].sum()) for a, b in BANDS]
    total_e = sum(raw_e) + 1e-12
    band_pct = {name: round(100.0 * val / total_e, 2) for name, val in zip(band_names, raw_e)}

    # Loop-seam discontinuity check (end -> start jump compared to typical adjacent-sample step)
    seam_jump = float(np.abs(x[-1] - x[0]).max())
    typ_step = float(np.percentile(np.abs(np.diff(x, axis=0)), 95)) + 1e-12
    seam_ratio = seam_jump / typ_step

    res: dict[str, object] = {
        'samples': n,
        'channels': ch,
        'sr': sr,
        'duration_sec': round(n / sr, 4),
        'lufs': round(lufs_val, 2),
        'short_max_lufs': round(short_lufs, 2),
        'peak_dbfs': round(peak_dbfs, 2),
        'true_peak_dbfs': round(true_peak_dbfs, 2),
        'crest_db': round(crest_db, 2),
        'band_pct': band_pct,
        'seam_delta': round(seam_jump, 5),
        'seam_ratio': round(seam_ratio, 2),
    }

    if grid is not None and n >= grid.bar:
        n_bars = n // grid.bar
        bar_lufs = []
        for b in range(n_bars):
            seg = x[b * grid.bar:(b + 1) * grid.bar]
            bar_lufs.append(round(integrated_lufs(seg), 1))
        res['bar_lufs'] = bar_lufs

    return res


def format_analysis(stats: dict[str, object], label: str = '') -> str:
    """Pretty one-block summary string for `analyze_audio()` output."""
    bp = stats['band_pct']
    prefix = f'[{label}] ' if label else ''
    return (
        f'{prefix}{stats["duration_sec"]:.2f}s ({stats["samples"]} smp) | '
        f'LUFS {stats["lufs"]:.2f} (3s-max {stats["short_max_lufs"]:.2f}) | '
        f'Peak {stats["peak_dbfs"]:.2f} dB (TP {stats["true_peak_dbfs"]:.2f} dB) | '
        f'Crest {stats["crest_db"]:.1f} dB | '
        f'Seam {stats["seam_delta"]:.4f} ({stats["seam_ratio"]:.2f}x) | '
        f'Bands Sub:{bp["sub_30_120"]:.1f}% LM:{bp["lowmid_120_400"]:.1f}% '
        f'Mid:{bp["mid_400_1500"]:.1f}% Pres:{bp["pres_1500_5000"]:.1f}% Air:{bp["air_5000_14000"]:.1f}%'
    )
