"""EKON — Zimbabwe BGM Composer (`compose_zimbabwe.py`) — V3 Final Master

2000–2019 Hyperinflation Storm & Multicurrency Crucible.
Aesthetic: Buckshot Roulette x Brigador Killers High-Energy Dark Electronic Synth.
Signature National Identity (100% dark dystopian electronic — zero cliché safari tropes):
  - Polyrhythmic 3-against-4 Industrial War-Drums & Metallic Steel Percussion over
    a razor-tight Buckshot Roulette underground techno kick.
  - Crystal-sharp Icy Industrial FM Steel-Kalimba / Marimba Percussive Plucks in E Phrygian
    with 3-step ping-pong dark tape delay.
  - Scorching Moog/Acid resonant analog basslines, colossal Oberheim apocalyptic brass
    walls, crisp 3–10 kHz dark steel transients & gated concrete snare crack, and a
    monumental, tight-vibrato E Phrygian distorted synth lead across 3 evolving 8-bar cycles.

Grid & Key (Strict Phase-Locked Normal <-> Climax Architecture):
  - Tempo: 117.6 BPM (step=5625, beat=22500, bar=90000 samples @ 44.1 kHz)
  - Length: 24 bars exact loop (2,160,000 samples = 48.9796 s)
  - Key: E Phrygian / E Minor (E1=41.2034 Hz, E2=82.4069 Hz)
  - 8-bar urgent progression (3 evolving cycles across 24 bars):
      Bar 0: Em       | Bar 1: F(b2)/E  | Bar 2: G5       | Bar 3: Am
      Bar 4: C(dark)  | Bar 5: B7(b9)   | Bar 6: F(b2)    | Bar 7: Em

Outputs:
  - /Users/zzn/Desktop/经济小组作业/游戏设计/BGM配乐小样/07_津巴布韦_普通_Zimbabwe_Normal.wav
  - /Users/zzn/Desktop/经济小组作业/游戏设计/BGM配乐小样/08_津巴布韦_高潮_Zimbabwe_Climax.wav
  - /Users/zzn/Desktop/经济小组作业/游戏设计/BGM配乐小样/09_津巴布韦_普通转高潮衔接试听_Zimbabwe_Transition.wav
  - /Users/zzn/Desktop/经济小组作业/游戏设计/game/public/assets/audio/music/tracks/zimbabwe_normal.mp3
  - /Users/zzn/Desktop/经济小组作业/游戏设计/game/public/assets/audio/music/tracks/zimbabwe_climax.mp3

ABSOLUTE RULE: 100% silent file rendering & analysis. Never play audio out loud.
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
import time
from typing import Dict, List, Sequence, Tuple

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from synth_lib import (  # noqa: E402
    FFMPEG,
    MP3_TRACKS_DIR,
    SR,
    TRACK_GRIDS,
    WAV_ARCHIVE_DIR,
    Loop,
    TrackGrid,
    analyze_audio,
    around,
    bend,
    chord_hz,
    convolve,
    crisis_siren,
    dark_hall,
    dark_hat,
    dark_organ,
    dark_strings,
    dark_tape_delay,
    db,
    dice,
    drive,
    edges,
    eq,
    export_track_pair,
    fall,
    format_analysis,
    gated_reverb_ir,
    gated_snare,
    industrial_kick,
    industrial_perc,
    master_track,
    mono_low,
    moog_bass,
    noise,
    note_hz,
    note_midi,
    oberheim_brass,
    render_transition_demo,
    rod,
    room_impulse,
    round_eq,
    samples,
    sidechain_duck,
    squash,
    stereo_chorus,
    stereo_widen,
    sub_pedal,
    sweep,
    synth_arp,
    synth_lead,
    thump,
    timpani_hit,
    war_tom,
    write_wav,
)

# ---------------------------------------------------------------------------
# Grid & Shared Harmonic Architecture (117.6 BPM, 24 Bars, E Phrygian / Em)
# ---------------------------------------------------------------------------

GRID: TrackGrid = TRACK_GRIDS['zimbabwe']  # 117.6 BPM, 24 bars, step=5625, beat=22500, bar=90000
E1_HZ: float = note_hz('E1')  # 41.20344 Hz

SUB_ROOTS_8: Tuple[str, ...] = (
    'E1', 'E1', 'G1', 'A1', 'C2', 'B1', 'F1', 'E1',
)

CHORD_VOICINGS_8: Tuple[Tuple[str, ...], ...] = (
    ('E2', 'B2', 'E3', 'G3'),       # 0: Em
    ('E2', 'C3', 'F3', 'A3'),       # 1: F(b2)/E
    ('G2', 'D3', 'G3', 'D4'),       # 2: G5 (stark dark power chord)
    ('A2', 'E3', 'A3', 'C4'),       # 3: Am
    ('C2', 'G2', 'C3', 'G3'),       # 4: C(dark)
    ('B1', 'F#2', 'C3', 'D#3'),     # 5: B7(b9)
    ('F2', 'C3', 'E3', 'F3'),       # 6: F(b2) dark Phrygian cliff
    ('E2', 'B2', 'E3', 'G3'),       # 7: Em
)

CLIMAX_BRASS_8: Tuple[Tuple[str, ...], ...] = (
    ('E2', 'B2', 'E3', 'G3', 'B3'),     # 0: Em
    ('E2', 'C3', 'F3', 'A3', 'C4'),     # 1: F(b2)/E
    ('G2', 'D3', 'G3', 'D4', 'G4'),     # 2: G5 towering fifths
    ('A2', 'E3', 'A3', 'C4', 'E4'),     # 3: Am
    ('C2', 'G2', 'C3', 'G3', 'B3'),     # 4: C(dark) sinister Maj7 shadow
    ('B1', 'A2', 'C3', 'D#3', 'F#3'),   # 5: B7(b9) razor dominant crisis
    ('F2', 'C3', 'F3', 'A3', 'E4'),     # 6: F(b2) scorching Phrygian cliff
    ('E2', 'B2', 'E3', 'G3', 'E4'),     # 7: Em roaring tonic return
)

PLUCK_POOLS_8: Tuple[Tuple[str, ...], ...] = (
    ('E4', 'B3', 'G4', 'F4', 'E3', 'B4'),       # 0: Em
    ('F4', 'C4', 'E4', 'A3', 'F3', 'E4'),       # 1: F(b2)/E
    ('G4', 'D4', 'B3', 'G3', 'F4', 'D4'),       # 2: G5
    ('A4', 'E4', 'C4', 'A3', 'G4', 'E4'),       # 3: Am
    ('C4', 'G4', 'E4', 'B3', 'G3', 'C4'),       # 4: C(dark)
    ('B3', 'D#4', 'C4', 'F#4', 'A4', 'D#4'),    # 5: B7(b9)
    ('F4', 'C4', 'E4', 'A4', 'F3', 'C4'),       # 6: F(b2)
    ('E4', 'B3', 'G4', 'F4', 'E3', 'B4'),       # 7: Em
)


# ---------------------------------------------------------------------------
# EBU R128 Exact Loudness Calibration Helper (100% Silent Pipe to FFmpeg)
# ---------------------------------------------------------------------------


def measure_ebur128(x: np.ndarray) -> Tuple[float, float]:
    """Measure exact ITU-R BS.1770 / EBU R128 Integrated LUFS and True Peak dBTP via FFmpeg."""
    pcm = np.clip(x, -1.0, 1.0).astype('<f4').tobytes()
    proc = subprocess.run(
        [
            FFMPEG, '-hide_banner', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-',
            '-af', 'ebur128=peak=true', '-f', 'null', '-',
        ],
        input=pcm,
        capture_output=True,
        check=True,
    )
    err = proc.stderr.decode('utf-8', errors='replace')
    lufs_hits = re.findall(r'I:\s+([-\d.]+)\s+LUFS', err)
    tp_hits = re.findall(r'Peak:\s+([-\d.]+)\s+dBFS', err)
    return float(lufs_hits[-1]), float(tp_hits[-1])


def calibrate_ebur128(x: np.ndarray, target_lufs: float, peak_db: float = -1.1) -> np.ndarray:
    """Fine-tune mastered stereo audio so true EBU R128 Integrated LUFS hits `target_lufs`
    within ±0.1 LU while guaranteeing true peak <= `peak_db`.
    """
    y = x.copy()
    top = db(peak_db)
    for _ in range(2):
        cur_lufs, _ = measure_ebur128(y)
        diff = target_lufs - cur_lufs
        if abs(diff) < 0.08:
            break
        y = y * db(diff)
        # Transparent soft-knee safety limiter only above knee
        knee = top * 0.82
        mag = np.abs(y).max(axis=1)
        over = np.maximum(0.0, mag - knee)
        gain = np.where(
            mag > knee,
            (knee + (top - knee) * np.tanh(over / max(1e-9, top - knee))) / np.maximum(mag, 1e-12),
            1.0,
        )
        y = y * gain[:, None]
    _, cur_tp = measure_ebur128(y)
    if cur_tp > peak_db + 0.05:
        y = y * db(peak_db - cur_tp)
    return y


# ---------------------------------------------------------------------------
# Zimbabwe-Specific High-Definition Dark Industrial Percussion Helpers
# ---------------------------------------------------------------------------


def make_steel_clang(pitch_hz: float, sec: float = 0.24, seed: int = 0) -> np.ndarray:
    """Cold industrial steel-bar / kalimba-tine anvil strike with crisp 4–10 kHz metallic bite."""
    bar_hit = rod(seed, pitch_hz, sec, t60=sec * 0.82, bright=0.80, damping=7800.0, contact=0.0002, bent=0.015)
    spark = eq(noise(seed + 11, 0.022), ('high', 3600.0), ('low', 11200.0), ('peak', 6800.0, 1.2, 4.0)) * fall(samples(0.022), 0.016)
    out = np.zeros(len(bar_hit), dtype=np.float64)
    out += bar_hit * 0.84
    out[:len(spark)] += spark * 0.56
    out = eq(
        drive(out, 1.65),
        ('high', 440.0),
        ('low', 11000.0),
        ('peak', min(4200.0, pitch_hz * 2.6), 1.3, 3.0),
    )
    return edges(out, 0.0003, min(0.022, sec * 0.25))


def make_tight_rim_snare(variant: int = 0) -> np.ndarray:
    """Crisp, dry, knife-sharp dark industrial rim/bolt backbeat for Normal mode with clean
    3.5–10 kHz metallic wire snap so Normal pulses with precision without losing headroom.
    """
    shell = thump(0.11, 310.0 + 18.0 * variant, 172.0, 0.010, 0.080, 2.15)
    wire = eq(
        noise(910 + variant, 0.12),
        ('high', 1600.0), ('low', 10800.0),
        ('peak', 4200.0, 1.0, 4.2), ('peak', 7600.0, 1.2, 3.5),
    ) * fall(samples(0.12), 0.072)
    bolt = industrial_perc('bolt' if variant % 2 == 0 else 'latch', rate=1.12 + 0.06 * variant, high_hz=480.0, low_hz=9200.0)
    raw = np.zeros(samples(0.14), dtype=np.float64)
    for src, g in ((shell, 0.76), (wire, 0.72), (bolt, 0.66)):
        n = min(len(raw), len(src))
        raw[:n] += src[:n] * g
    return edges(eq(drive(raw, 1.62), ('high', 160.0), ('low', 10500.0)), 0.0003, 0.014)


def make_climax_concrete_snare(variant: int = 0) -> np.ndarray:
    """Colossal 80s gated-reverb concrete snare upgraded with vivid 3.5–10 kHz steel-wire crack
    & metallic concrete splash (fixes >3 kHz muffled rolloff while staying 100% dark & brutal!).
    """
    base = gated_snare(gate_ms=220.0, shell_hz=184.0, iron_amt=0.66, wet=0.68, drive_amt=2.05, variant=variant)
    # Crisp dark steel snare-wire crack + gated upper-air splash (3.2–10.2 kHz)
    wire_sec = 0.24
    wire_raw = eq(
        noise(970 + variant, wire_sec),
        ('high', 2600.0), ('low', 10600.0),
        ('peak', 4600.0, 1.0, 4.5), ('peak', 7800.0, 1.1, 3.8),
    ) * fall(samples(wire_sec), 0.165)
    ir_hi = gated_reverb_ir(seed=105 + variant, gate_ms=210.0, low=1800.0, high=9800.0, peak_hz=5200.0)
    wire_wet = convolve(wire_raw, ir_hi)[:len(base)] * 0.42
    out = base.copy()
    n_w = min(len(out), len(wire_raw))
    out[:n_w, 0] += wire_raw[:n_w] * 0.48
    out[:n_w, 1] += wire_raw[:n_w] * 0.48
    n_g = min(len(out), len(wire_wet))
    out[:n_g] += wire_wet[:n_g]
    return edges(eq(out, ('high', 95.0), ('low', 10800.0)), 0.0004, 0.024)


def make_crisp_dark_hat(open_: bool, climax: bool, variant: int = 0) -> np.ndarray:
    """High-definition dark industrial metallic hi-hat: crystal 5–11.5 kHz steel shimmer with
    zero bright pop harshness. Keeps 5–14 kHz band alive and razor-tight!
    """
    d_s = (0.155 if climax else 0.125) if open_ else 0.040
    base = dark_hat(open_=open_, decay_s=d_s, bright_hz=11500.0, variant=variant)
    sec = len(base) / SR
    shimmer = eq(
        noise(820 + variant + (50 if open_ else 0), sec),
        ('high', 5600.0), ('low', 11800.0), ('peak', 8200.0, 1.1, 4.0),
    ) * fall(len(base), d_s * 0.92)
    raw = base * 0.75 + shimmer[:len(base)] * (0.62 if climax else 0.56)
    return edges(eq(raw, ('high', 3800.0), ('low', 11600.0)), 0.0003, min(0.012, sec * 0.25))


def make_kick_rumble(kick_buf: np.ndarray, kick_steps: Sequence[float], depth: float = 0.92, gain: float = 0.26) -> np.ndarray:
    """Subterranean Buckshot Roulette concrete kick rumble tucked cleanly beneath kicks."""
    rumble = around(
        kick_buf,
        lambda y: eq(
            convolve(y.mean(axis=1), room_impulse(39, 0.90, 1.10))[:len(y)],
            ('high', 36.0), ('low', 115.0), ('low', 155.0),
        ),
        lead=1.10,
    )
    peak = max(1e-6, float(np.abs(rumble).max()))
    rumble = drive(rumble / peak, 2.15) * sidechain_duck(GRID, kick_steps, depth=depth, release_s=0.14, hold_s=0.022)
    return rumble * gain


# ---------------------------------------------------------------------------
# Cached Note Synthesizers
# ---------------------------------------------------------------------------


class NoteBank:
    """Per-render cache for repeated synth/drum voices."""

    def __init__(self, climax: bool):
        self.climax = climax
        self._bass: Dict[Tuple, np.ndarray] = {}
        self._pluck: Dict[Tuple, np.ndarray] = {}
        self._arp_hi: Dict[Tuple, np.ndarray] = {}
        self._sub: Dict[str, np.ndarray] = {}

        if climax:
            self.kicks = [
                eq(
                    industrial_kick(punch=1.20, sub_hz=44.5, click_amt=0.84, iron_amt=0.38, decay_s=0.30, drive_amt=2.05, variant=i),
                    ('peak', 3200.0, 1.1, 3.2),
                )
                for i in range(3)
            ]
            self.snares = [make_climax_concrete_snare(i) for i in range(3)]
            self.toms = {
                'lo': war_tom(pitch_hz=note_hz('E2'), gate_ms=185.0, wet=0.42, drive_amt=2.3, variant=0),
                'f2': war_tom(pitch_hz=note_hz('F2'), gate_ms=175.0, wet=0.40, drive_amt=2.25, variant=1),
                'mid': war_tom(pitch_hz=note_hz('B2'), gate_ms=165.0, wet=0.38, drive_amt=2.15, variant=2),
                'hi': war_tom(pitch_hz=note_hz('E3'), gate_ms=145.0, wet=0.36, drive_amt=2.05, variant=0),
            }
            self.timpani = {
                'E1': timpani_hit(note_hz('E2'), sec=1.45, hardness=0.86, drive_amt=1.78, seed=11),
                'B1': timpani_hit(note_hz('B1'), sec=1.35, hardness=0.82, drive_amt=1.72, seed=12),
                'F1': timpani_hit(note_hz('F2'), sec=1.35, hardness=0.84, drive_amt=1.74, seed=13),
                'A1': timpani_hit(note_hz('A1'), sec=1.35, hardness=0.82, drive_amt=1.72, seed=14),
            }
        else:
            self.kicks = [
                eq(
                    industrial_kick(punch=0.98, sub_hz=45.0, click_amt=0.66, iron_amt=0.24, decay_s=0.25, drive_amt=1.70, variant=i),
                    ('peak', 3100.0, 1.1, 2.8),
                )
                for i in range(3)
            ]
            self.rim_snares = [make_tight_rim_snare(i) for i in range(3)]
            self.toms = {
                'lo': war_tom(pitch_hz=note_hz('E2'), gate_ms=125.0, wet=0.24, drive_amt=1.80, variant=0),
                'f2': war_tom(pitch_hz=note_hz('F2'), gate_ms=120.0, wet=0.24, drive_amt=1.80, variant=1),
                'mid': war_tom(pitch_hz=note_hz('B2'), gate_ms=110.0, wet=0.22, drive_amt=1.75, variant=2),
                'hi': war_tom(pitch_hz=note_hz('E3'), gate_ms=100.0, wet=0.20, drive_amt=1.70, variant=0),
            }

        self.hats_c = [make_crisp_dark_hat(open_=False, climax=climax, variant=i) for i in range(5)]
        self.hats_o = [make_crisp_dark_hat(open_=True, climax=climax, variant=i) for i in range(3)]

        self.clangs = [
            make_steel_clang(note_hz('E4'), 0.22, seed=301),
            make_steel_clang(note_hz('B4'), 0.18, seed=302),
            make_steel_clang(note_hz('F4'), 0.21, seed=303),
            make_steel_clang(note_hz('G4'), 0.19, seed=304),
        ]

        self.perc = {
            'press': industrial_perc('press', rate=1.02, high_hz=260.0, low_hz=7200.0),
            'press_hi': industrial_perc('press2', rate=1.18, high_hz=340.0, low_hz=8600.0),
            'iron': industrial_perc('iron', rate=0.92, high_hz=300.0, low_hz=6800.0),
            'iron_lo': industrial_perc('iron2', rate=0.62, high_hz=180.0, low_hz=4200.0),
            'shut': industrial_perc('shut', rate=1.00, high_hz=280.0, low_hz=7800.0),
            'bolt': industrial_perc('bolt', rate=1.08, high_hz=400.0, low_hz=9200.0),
            'latch': industrial_perc('latch', rate=1.14, high_hz=460.0, low_hz=9600.0),
            'catch': industrial_perc('catch', rate=0.98, high_hz=360.0, low_hz=8200.0),
        }

    def sub(self, note_name: str) -> np.ndarray:
        if note_name not in self._sub:
            self._sub[note_name] = sub_pedal(
                note_hz(note_name),
                GRID.bars_to_sec(1.06),
                swell_s=0.14 if self.climax else 0.20,
                drive_amt=1.72 if self.climax else 1.38,
                harmonic_grit=0.25 if self.climax else 0.15,
                seed=900 + note_midi(note_name),
            )
        return self._sub[note_name]

    def bass(
        self,
        note_name: str,
        steps_dur: float,
        open_bucket: int,
        accent: bool = False,
        glide_from: str | None = None,
    ) -> np.ndarray:
        key = (note_name, round(steps_dur, 2), open_bucket, accent, glide_from)
        if key not in self._bass:
            f0 = note_hz(note_name)
            g_hz = note_hz(glide_from) if glide_from is not None else None
            sec = GRID.steps_to_sec(steps_dur)
            open_norm = open_bucket / 6.0
            if self.climax:
                c_start = 1280.0 + 1450.0 * open_norm + (560.0 if accent else 0.0)
                c_end = 200.0 + 170.0 * open_norm
                sig = moog_bass(
                    f0, sec,
                    cutoff_start=c_start,
                    cutoff_end=c_end,
                    decay_s=0.056 if not accent else 0.085,
                    res=2.75 if accent else 2.38,
                    drive_amt=3.25 if accent else 2.88,
                    sub_mix=0.66,
                    pw=0.35,
                    glide_from=g_hz,
                    octave_double=True,
                    seed=100 + note_midi(note_name) * 7 + open_bucket,
                )
            else:
                c_start = 600.0 + 780.0 * open_norm + (340.0 if accent else 0.0)
                c_end = 138.0 + 95.0 * open_norm
                sig = moog_bass(
                    f0, sec,
                    cutoff_start=c_start,
                    cutoff_end=c_end,
                    decay_s=0.054 if not accent else 0.074,
                    res=2.25 if accent else 2.00,
                    drive_amt=2.58 if accent else 2.32,
                    sub_mix=0.62,
                    pw=0.37,
                    glide_from=g_hz,
                    octave_double=False,
                    seed=200 + note_midi(note_name) * 7 + open_bucket,
                )
            self._bass[key] = sig
        return self._bass[key]

    def metallic_pluck(self, note_name: str, steps_dur: float, bright_bucket: int, accent: bool = False) -> np.ndarray:
        """Icy industrial FM steel-kalimba/marimba pluck in E Phrygian with crystal steel attack."""
        key = (note_name, round(steps_dur, 2), bright_bucket, accent)
        if key not in self._pluck:
            f0 = note_hz(note_name)
            sec = GRID.steps_to_sec(steps_dur)
            b_norm = bright_bucket / 4.0
            if self.climax:
                c_start = 3600.0 + 1800.0 * b_norm + (700.0 if accent else 0.0)
                fm_idx = 3.2 + 0.9 * b_norm + (0.6 if accent else 0.0)
                drv = 2.18 if accent else 1.90
            else:
                c_start = 2900.0 + 1600.0 * b_norm + (600.0 if accent else 0.0)
                fm_idx = 2.80 + 0.85 * b_norm + (0.55 if accent else 0.0)
                drv = 1.95 if accent else 1.72
            metal = synth_arp(
                f0, sec, style='metallic',
                cutoff_start=c_start, cutoff_end=440.0,
                decay_s=0.082 if accent else 0.060,
                fm_index=fm_idx, drive_amt=drv,
                seed=400 + note_midi(note_name) * 5 + bright_bucket,
            )
            cold = synth_arp(
                f0, sec, style='fm_cold',
                cutoff_start=c_start * 1.08, cutoff_end=400.0,
                decay_s=0.052, fm_ratio=2.0, fm_index=2.55, drive_amt=1.78,
                seed=500 + note_midi(note_name) * 5 + bright_bucket,
            )
            sig = eq(
                metal * 0.76 + cold * 0.42,
                ('high', 250.0),
                ('peak', 3400.0, 1.1, 3.2),
                ('highshelf', 5600.0, 0.707, 2.4),
                ('low', 9800.0),
            )
            self._pluck[key] = sig
        return self._pluck[key]

    def hi_arp(self, note_name: str, steps_dur: float, bright_bucket: int) -> np.ndarray:
        """Crisp cold 16th-note Brigador Killers metallic shimmer for Climax Cycles 1 & 2."""
        key = (note_name, round(steps_dur, 2), bright_bucket)
        if key not in self._arp_hi:
            f0 = note_hz(note_name)
            sec = GRID.steps_to_sec(steps_dur)
            c_start = 3200.0 + 700.0 * bright_bucket
            self._arp_hi[key] = eq(
                synth_arp(
                    f0, sec, style='fm_cold',
                    cutoff_start=c_start, cutoff_end=520.0,
                    decay_s=0.048, fm_ratio=2.0, fm_index=2.70,
                    drive_amt=2.00, seed=650 + note_midi(note_name) * 3 + bright_bucket,
                ),
                ('high', 560.0),
                ('peak', 4200.0, 1.2, 2.5),
                ('low', 9500.0),
            )
        return self._arp_hi[key]


# ---------------------------------------------------------------------------
# Drum & 3-Against-4 Polyrhythmic Industrial War-Drum Matrix
# ---------------------------------------------------------------------------


def build_drums_and_polyrhythm(bank: NoteBank, climax: bool) -> Tuple[np.ndarray, List[float]]:
    """Build Zimbabwe's signature rhythm engine."""
    r = dice(888 if climax else 777)
    kick_buf = Loop(GRID)
    snare_buf = Loop(GRID)
    tom_buf = Loop(GRID)
    metal_buf = Loop(GRID)
    hat_buf = Loop(GRID)
    kick_steps: List[float] = []

    for bar in range(GRID.bars):
        first = bar * 16
        cycle = bar // 8
        m8 = bar % 8
        is_fill_8 = (m8 == 7)
        is_fill_24 = (bar == 23)

        # 1. THUNDEROUS UNDERGROUND TECHNO KICK
        if is_fill_24 and climax:
            k_steps = [0, 4, 8, 10]
        elif is_fill_8 and climax and bar == 15:
            k_steps = [0, 4, 8]
        else:
            k_steps = [0, 4, 8, 12]
            if climax:
                if m8 in (1, 3, 6):
                    k_steps.append(14)
                if m8 == 5:
                    k_steps.extend([6, 14])
                if m8 == 7 and not is_fill_24:
                    k_steps.extend([10, 14])
                if cycle == 2 and m8 in (0, 2, 4):
                    k_steps.append(15)
            else:
                if m8 in (3, 7):
                    k_steps.append(14)
                if cycle >= 1 and m8 == 5:
                    k_steps.append(6)

        for s in sorted(set(k_steps)):
            main_beat = (s % 4 == 0)
            g = (1.08 if main_beat else 0.78) if climax else (0.98 if main_beat else 0.72)
            kick_buf.put(first + s, bank.kicks[0 if main_beat else (1 if s == 14 else 2)], gain=g)
            kick_steps.append(float(first + s))

        # 2. SNARE / BACKBEAT
        for s in (4, 12):
            if climax:
                if (bar in (15, 23)) and s == 12:
                    continue
                snare_buf.put(first + s, bank.snares[(bar + s) % 3], gain=1.08 if cycle < 2 else 1.15)
                if m8 == 5 and cycle >= 1 and s == 12:
                    snare_buf.put(first + 15, bank.snares[2], gain=0.72)
            else:
                # Immediately crisp from Bar 0 so loop return Bar 23 -> Bar 0 has zero energy cliff!
                snare_buf.put(first + s, bank.rim_snares[(bar + s) % 3], gain=0.72 if cycle == 0 else 0.78)

        # 3. SIGNATURE 3-AGAINST-4 POLYRHYTHMIC INDUSTRIAL WAR-TOMS & METALLIC CLANGS
        if bar % 2 == 0:
            poly_steps_2bar = (0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30)
            for idx_p, ps in enumerate(poly_steps_2bar):
                abs_step = first + ps
                if is_fill_24 and ps >= 24:
                    continue
                pan_p = (-0.60, 0.56, -0.38, 0.44, -0.64, 0.62)[idx_p % 6]
                tom_key = ('lo', 'mid', 'f2', 'hi', 'lo', 'mid')[idx_p % 6]
                tk = 'mid' if ps in (0, 16) else tom_key

                if climax:
                    tom_g = (0.68 if idx_p % 3 == 0 else 0.52) * (1.0 + 0.14 * (cycle == 2))
                    tom_buf.put(abs_step, bank.toms[tk], gain=tom_g, pan_pos=pan_p)

                    clang_sig = bank.clangs[(idx_p + bar) % len(bank.clangs)]
                    metal_buf.put(abs_step, clang_sig, gain=0.44 if idx_p % 2 == 0 else 0.28, pan_pos=-pan_p * 0.85)
                    if idx_p in (1, 3, 5, 7, 9, 10):
                        p_name = ('bolt', 'press_hi', 'latch', 'shut', 'catch', 'press')[idx_p % 6]
                        metal_buf.put(abs_step, bank.perc[p_name], gain=0.40, pan_pos=pan_p * 0.72)
                else:
                    tom_g = (0.44 if idx_p % 3 == 0 else 0.32) * (0.95 if cycle == 0 else 1.10)
                    tom_buf.put(abs_step, bank.toms[tk], gain=tom_g, pan_pos=pan_p)
                    if idx_p % 2 == 1:
                        metal_buf.put(
                            abs_step,
                            bank.clangs[(idx_p + bar) % len(bank.clangs)],
                            gain=0.32 if cycle == 0 else 0.36,
                            pan_pos=-pan_p * 0.78,
                        )
                    elif idx_p in (0, 6, 12, 18, 24) and cycle >= 1:
                        metal_buf.put(abs_step, bank.perc['bolt' if idx_p % 4 == 0 else 'latch'], gain=0.28, pan_pos=pan_p * 0.7)

        # 4. CLIMAX HEAVY INDUSTRIAL IRON ANVILS & MONUMENTAL TIMPANI IMPACTS
        if climax:
            if m8 in (0, 4, 5, 6):
                iron_sig = bank.perc['iron_lo' if m8 in (0, 6) else 'iron']
                metal_buf.put(first, iron_sig, gain=0.56 if m8 == 0 else 0.42, pan_pos=-0.35 if m8 % 2 == 0 else 0.35)
            if m8 in (1, 3, 5, 7):
                metal_buf.put(first + 6, bank.perc['press'], gain=0.38, pan_pos=0.45)
                metal_buf.put(first + 14, bank.perc['shut'], gain=0.34, pan_pos=-0.42)

            if m8 == 0:
                tom_buf.put(first, bank.timpani['E1'], gain=0.76)
            elif m8 == 3:
                tom_buf.put(first, bank.timpani['A1'], gain=0.60)
            elif m8 == 5:
                tom_buf.put(first, bank.timpani['B1'], gain=0.70)
                tom_buf.put(first + 8, bank.timpani['B1'], gain=0.56)
            elif m8 == 6:
                tom_buf.put(first, bank.timpani['F1'], gain=0.72)

        # 5. DRAMATIC WAR-TOM FILLS AT 8-BAR & 24-BAR BOUNDARIES (Clean seam return!)
        if is_fill_24:
            if climax:
                fill_seq = [
                    (10, 'hi', 0.84, -0.50), (11, 'mid', 0.80, -0.20),
                    (12, 'mid', 0.92, 0.15), (13, 'f2', 0.94, 0.35),
                    (14, 'lo', 1.02, -0.25), (15, 'lo', 0.88, 0.25),
                ]
                for fs, tk, fg, fp in fill_seq:
                    tom_buf.put(first + fs, bank.toms[tk], gain=fg, pan_pos=fp)
                snare_buf.put(first + 12, bank.snares[0], gain=0.88)
                snare_buf.put(first + 14, bank.snares[1], gain=0.96)
            else:
                tom_buf.put(first + 12, bank.toms['mid'], gain=0.52, pan_pos=-0.30)
                tom_buf.put(first + 14, bank.toms['f2'], gain=0.58, pan_pos=0.15)
                tom_buf.put(first + 15, bank.toms['lo'], gain=0.56, pan_pos=0.35)
        elif is_fill_8:
            if climax:
                tom_buf.put(first + 11, bank.toms['hi'], gain=0.72, pan_pos=-0.45)
                tom_buf.put(first + 13, bank.toms['mid'], gain=0.82, pan_pos=0.0)
                tom_buf.put(first + 14, bank.toms['f2'], gain=0.88, pan_pos=0.35)
                tom_buf.put(first + 15, bank.toms['lo'], gain=0.96, pan_pos=0.45)
                if bar == 15:
                    snare_buf.put(first + 12, bank.snares[1], gain=0.92)
                    snare_buf.put(first + 15, bank.snares[2], gain=0.88)
            else:
                tom_buf.put(first + 14, bank.toms['mid'], gain=0.48, pan_pos=-0.25)
                tom_buf.put(first + 15, bank.toms['lo'], gain=0.54, pan_pos=0.25)

        # 6. CRISP DARK INDUSTRIAL HI-HATS (Vivid 5–11 kHz steel groove!)
        for s in range(16):
            if is_fill_24 and climax and s >= 12:
                continue
            if s % 4 == 2:
                oh_g = (0.58 if cycle >= 1 else 0.50) if climax else (0.36 if cycle >= 1 else 0.30)
                hat_buf.put(first + s, bank.hats_o[(s + bar) % 3], gain=oh_g, pan_pos=0.28)
            poly_boost = 1.30 if (first + s) % 3 == 0 else 1.0
            base_g = (0.38 if climax else 0.28) * (0.95, 0.45, 0.76, 0.58)[s % 4] * poly_boost
            hat_buf.put(
                first + s,
                bank.hats_c[(s + bar) % 5],
                gain=base_g * r.uniform(0.88, 1.12),
                pan_pos=-0.28 if s % 2 == 0 else 0.22,
            )

    rumble = make_kick_rumble(kick_buf.x, kick_steps, depth=0.92, gain=0.26 if climax else 0.16)
    metal_wet = dark_hall(metal_buf.x, wet=0.26 if climax else 0.18, t60=1.20, low=340.0, high=6800.0, seed=57)
    duck_tops = sidechain_duck(GRID, kick_steps, depth=0.34 if climax else 0.22, release_s=0.095)

    toms_clean = round_eq(tom_buf.x, ('high', 64.0))
    bus = (
        kick_buf.x * (1.06 if climax else 0.96)
        + rumble
        + snare_buf.x * (1.08 if climax else 0.90)
        + toms_clean * (0.90 if climax else 0.78)
        + (metal_wet + hat_buf.x) * duck_tops
    )
    bus = around(
        bus,
        lambda y: squash(drive(y, 1.24 if climax else 1.14), threshold=0.39 if climax else 0.44, ratio=3.2 if climax else 2.5, attack=0.008, release=0.09),
        lead=1.5,
    )
    return bus, kick_steps


# ---------------------------------------------------------------------------
# Scorching Moog/Acid Bassline & Subterranean Sub Pedal
# ---------------------------------------------------------------------------


def build_bass_and_sub(bank: NoteBank, kick_steps: Sequence[float], climax: bool) -> np.ndarray:
    """Build Zimbabwe's scorching analog bass torrent."""
    bass_buf = Loop(GRID)
    sub_buf = Loop(GRID)

    BAR_BASS_MAP = (
        ('E2', 'E2', 'F2', 'E3'),
        ('E2', 'F2', 'E2', 'F2'),
        ('G2', 'G2', 'F2', 'D2'),
        ('A1', 'A1', 'C2', 'E2'),
        ('C2', 'C2', 'B1', 'G2'),
        ('B1', 'C2', 'D#2', 'B2'),
        ('F1', 'F1', 'G1', 'F2'),
        ('E1', 'E2', 'F2', 'E2'),
    )

    norm_mask = (
        (0, 1.4, False), (2, 1.0, True), (3, 1.2, False), (6, 1.4, True),
        (8, 1.3, False), (10, 1.0, True), (11, 1.2, False), (14, 1.4, True),
    )
    clim_accents = (False, False, True, True, False, False, True, False, False, True, True, False, True, False, True, True)

    for bar in range(GRID.bars):
        first = bar * 16
        cycle = bar // 8
        m8 = bar % 8
        root_n, acc_n, turn_n, hi_n = BAR_BASS_MAP[m8]

        sub_buf.put(first, bank.sub(SUB_ROOTS_8[m8]), gain=0.60 if climax else 0.36)

        open_base = (2.2 + 1.5 * cycle + (1.4 if m8 in (5, 6) else 0.4 * (m8 / 7.0))) if climax else (
            1.6 + 1.0 * cycle + (0.9 if m8 in (5, 6) else 0.3 * (m8 / 7.0))
        )
        open_bucket = int(np.clip(round(open_base), 0, 6))

        if climax:
            prev_n = root_n
            for s in range(16):
                is_acc = clim_accents[s]
                if s in (14, 15):
                    cur_n = turn_n if s == 14 else (hi_n if m8 == 5 else root_n)
                elif s in (6, 10) and is_acc:
                    cur_n = hi_n if (cycle >= 1 and s == 10) else acc_n
                elif s == 3 and m8 in (1, 5, 7):
                    cur_n = acc_n
                else:
                    cur_n = root_n

                glide = prev_n if (is_acc and cur_n != prev_n and s in (6, 10, 14, 15)) else None
                dur_s = 1.05 if s % 2 == 0 else 0.92
                sig = bank.bass(cur_n, dur_s, open_bucket, accent=is_acc, glide_from=glide)
                vel = 0.88 if is_acc else (0.64 if s % 4 == 0 else 0.74)
                bass_buf.put(first + s, sig, gain=0.50 * vel)
                prev_n = cur_n
        else:
            prev_n = root_n
            for s, dur_s, is_acc in norm_mask:
                if s == 14:
                    cur_n = turn_n
                elif s == 6 and m8 in (1, 5):
                    cur_n = acc_n
                elif s == 10 and cycle >= 1 and m8 in (0, 2, 4):
                    cur_n = acc_n
                else:
                    cur_n = root_n
                glide = prev_n if (s == 14 and cur_n != prev_n) else None
                sig = bank.bass(cur_n, dur_s, open_bucket, accent=is_acc, glide_from=glide)
                vel = 0.86 if is_acc else 0.72
                bass_buf.put(first + s, sig, gain=0.46 * vel)
                prev_n = cur_n

    duck_bass = sidechain_duck(GRID, kick_steps, depth=0.66 if climax else 0.56, release_s=0.125, hold_s=0.016)
    duck_sub = sidechain_duck(GRID, kick_steps, depth=0.78 if climax else 0.68, release_s=0.145, hold_s=0.020)

    bass_pumped = bass_buf.x * duck_bass
    b_mono = bass_pumped.mean(axis=1)
    b_lo = round_eq(b_mono, ('high', 34.0), ('low', 165.0))
    b_hi_raw = round_eq(b_mono, ('high', 165.0), ('peak', 240.0, 1.0, -2.0), ('low', 4400.0 if climax else 2800.0))
    b_hi = stereo_chorus(b_hi_raw, depth_ms=2.8 if climax else 2.0, rate_hz=0.28, wet=0.42 if climax else 0.30, seed=31)
    bass_st = np.stack([b_lo, b_lo], axis=1) + b_hi * (0.96 if climax else 0.88)

    sub_st = mono_low(sub_buf.x * duck_sub, cutoff=135.0)
    return bass_st + sub_st


# ---------------------------------------------------------------------------
# Icy Industrial FM Metallic Plucks (Kalimba/Marimba Polyrhythmic DNA)
# ---------------------------------------------------------------------------


def build_metallic_plucks(bank: NoteBank, kick_steps: Sequence[float], climax: bool) -> np.ndarray:
    """Zimbabwe's unmistakable electronic signature: icy FM metallic marimba/kalimba-inspired
    plucks weaving 3-against-4 E Phrygian interlocking patterns through dark ping-pong tape delay.
    """
    pluck_buf = Loop(GRID)
    hi_arp_buf = Loop(GRID)

    poly_a = (0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30)
    poly_b = (2, 8, 14, 20, 26, 31)

    for bar in range(GRID.bars):
        first = bar * 16
        cycle = bar // 8
        m8 = bar % 8
        pool = PLUCK_POOLS_8[m8]

        if bar % 2 == 0:
            pool_next = PLUCK_POOLS_8[(m8 + 1) % 8]
            for idx, ps in enumerate(poly_a):
                use_pool = pool if ps < 16 else pool_next
                n_idx = (idx + cycle * 2 + (bar // 2)) % len(use_pool)
                note_name = use_pool[n_idx]
                accent = (idx % 3 == 0) or (ps in (0, 18, 30))
                b_bucket = min(4, cycle + (2 if climax else 1) + (1 if m8 in (4, 5, 6) else 0))
                dur_s = 1.65 if accent else 1.20
                sig = bank.metallic_pluck(note_name, dur_s, b_bucket, accent=accent)
                pan_p = (-0.58, 0.52, -0.34, 0.60, -0.44, 0.36)[idx % 6]
                gain = (0.46 if accent else 0.34) if climax else (0.50 if accent else 0.36)
                pluck_buf.put(first + ps, sig, gain=gain, pan_pos=pan_p)

            if climax or cycle >= 1:
                for idx2, ps2 in enumerate(poly_b):
                    use_pool = pool if ps2 < 16 else pool_next
                    note_name = use_pool[(idx2 * 2 + 1) % len(use_pool)]
                    b_bucket = min(4, cycle + 1)
                    sig = bank.metallic_pluck(note_name, 0.95, b_bucket, accent=False)
                    pan_p = 0.64 if idx2 % 2 == 0 else -0.64
                    g2 = 0.32 if climax else (0.24 if cycle == 1 else 0.30)
                    pluck_buf.put(first + ps2, sig, gain=g2, pan_pos=pan_p)

        if climax and cycle >= 1:
            hi_notes = [f'{n[:-1]}{int(n[-1]) + 1}' if int(n[-1]) <= 4 else n for n in pool[:4]]
            for s in range(16):
                anote = hi_notes[(s + bar) % 3] if s % 4 != 3 else hi_notes[3]
                sig = bank.hi_arp(anote, 0.80, bright_bucket=1 if cycle == 1 else 2)
                vel = 0.85 if s % 3 == 0 else 0.48
                pan_p = -0.74 if s % 2 == 0 else 0.74
                hi_arp_buf.put(first + s, sig, gain=(0.17 if cycle == 1 else 0.21) * vel, pan_pos=pan_p)

    plucks_delayed = dark_tape_delay(
        pluck_buf.x, GRID, delay_steps=3.0,
        feedback=0.44 if climax else 0.42,
        wet=0.38 if climax else 0.35,
        cutoff=3200.0 if climax else 2800.0,
        ping_pong=True,
    )
    arp_delayed = dark_tape_delay(
        hi_arp_buf.x, GRID, delay_steps=3.0,
        feedback=0.36, wet=0.28, cutoff=3200.0, ping_pong=True,
    ) if climax else np.zeros_like(plucks_delayed)

    duck = sidechain_duck(GRID, kick_steps, depth=0.36 if climax else 0.26, release_s=0.105)
    combined = (plucks_delayed + arp_delayed) * duck
    combined = round_eq(combined, ('high', 260.0), ('peak', 3400.0, 1.0, 2.2), ('low', 10200.0 if climax else 8600.0))
    return dark_hall(combined, wet=0.22 if climax else 0.20, t60=1.55, low=280.0, high=5200.0, seed=63)


# ---------------------------------------------------------------------------
# Colossal Oberheim Apocalyptic Brass, Dark Strings & Cathedral Organ
# ---------------------------------------------------------------------------


def build_brass_and_pads(kick_steps: Sequence[float], climax: bool) -> np.ndarray:
    """Build cinematic scale & harmonic weight with chord caching."""
    brass_buf = Loop(GRID)
    pad_buf = Loop(GRID)
    siren_buf = Loop(GRID)

    brass_base: List[np.ndarray] = []
    organ_base: List[np.ndarray] = []
    strings_2bar: List[np.ndarray] = []
    stabs_b56: Dict[int, np.ndarray] = {}

    if climax:
        for m8 in range(8):
            freqs_b = chord_hz(CLIMAX_BRASS_8[m8])
            cut_hi = 1950.0 + (480.0 if m8 in (5, 6) else 0.0)
            brass_base.append(
                oberheim_brass(
                    freqs_b, GRID.bars_to_sec(1.16),
                    cut_lo=260.0, cut_hi=cut_hi,
                    swell_s=0.20 if m8 in (0, 5, 6) else 0.32,
                    release_s=0.22,
                    res=1.55, drive_amt=2.65,
                    detune=0.0095, voices=5, stereo_width=0.95,
                    seed=1100 + m8,
                )
            )
            organ_base.append(
                dark_organ(
                    chord_hz(CHORD_VOICINGS_8[m8]),
                    GRID.bars_to_sec(1.12),
                    stops=(0.5, 1.0, 2.0, 3.0),
                    stop_gains=(0.65, 1.0, 0.54, 0.24),
                    cutoff=2400.0, swell_s=0.12, reed_bite=0.22,
                    drive_amt=1.65, seed=1300 + m8,
                )
            )
            if m8 in (5, 6):
                stabs_b56[m8] = oberheim_brass(
                    freqs_b[1:], GRID.steps_to_sec(3.4),
                    cut_lo=380.0, cut_hi=2650.0,
                    swell_s=0.035, release_s=0.14,
                    res=1.65, drive_amt=2.80,
                    detune=0.0085, voices=5, stereo_width=0.92,
                    seed=1200 + m8,
                )
        for pair in range(4):
            m8 = pair * 2
            str_notes = list(CHORD_VOICINGS_8[m8][1:]) + [CLIMAX_BRASS_8[m8][-1]]
            strings_2bar.append(
                dark_strings(
                    chord_hz(str_notes), GRID.bars_to_sec(2.14),
                    swell_s=0.34, brightness=0.72, seed=1400 + pair,
                )
            )
        horn_blast = oberheim_brass(
            chord_hz(['E1', 'E2', 'B2', 'E3', 'G3']),
            GRID.bars_to_sec(1.85),
            cut_lo=220.0, cut_hi=2050.0,
            swell_s=0.075, res=1.35, drive_amt=2.95,
            detune=0.010, voices=5, stereo_width=0.96,
            seed=1500,
        )
    else:
        for m8 in range(8):
            freqs_n = chord_hz(CHORD_VOICINGS_8[m8])
            cut_hi = 760.0 + (180.0 if m8 in (5, 6) else 0.0)
            brass_base.append(
                oberheim_brass(
                    freqs_n, GRID.bars_to_sec(1.18),
                    cut_lo=170.0, cut_hi=cut_hi,
                    swell_s=0.48, res=1.30, drive_amt=1.90,
                    detune=0.0078, voices=5, stereo_width=0.86,
                    seed=2100 + m8,
                )
            )
        for pair in range(4):
            m8 = pair * 2
            strings_2bar.append(
                dark_strings(
                    chord_hz(CHORD_VOICINGS_8[m8][1:]),
                    GRID.bars_to_sec(2.20),
                    swell_s=0.60, brightness=0.50, seed=2200 + pair,
                )
            )
        herald_norm = oberheim_brass(
            chord_hz(['E1', 'E2', 'B2', 'G3']),
            GRID.bars_to_sec(1.70),
            cut_lo=165.0, cut_hi=940.0,
            swell_s=0.24, res=1.25, drive_amt=2.05,
            detune=0.008, voices=5, stereo_width=0.88,
            seed=2300,
        )

    for bar in range(GRID.bars):
        first = bar * 16
        cycle = bar // 8
        m8 = bar % 8

        if climax:
            b_sig = brass_base[m8]
            if cycle == 0:
                b_sig = eq(b_sig, ('low', 1950.0))
            elif cycle == 2:
                b_sig = eq(b_sig, ('highshelf', 1100.0, 0.707, 2.5))
            brass_buf.put(first, b_sig, gain=0.76 if cycle < 2 else 0.86)

            if m8 in stabs_b56:
                brass_buf.put(first + 6, stabs_b56[m8], gain=0.54)
                brass_buf.put(first + 12, stabs_b56[m8], gain=0.60)

            pad_buf.put(first, organ_base[m8], gain=0.40 if cycle == 0 else (0.46 if cycle == 1 else 0.52))
            if bar % 2 == 0:
                pad_buf.put(first, strings_2bar[m8 // 2], gain=0.38 if cycle < 2 else 0.46)
            if m8 == 0:
                brass_buf.put(first, horn_blast, gain=0.74 if cycle < 2 else 0.82)
        else:
            b_sig = brass_base[m8]
            if cycle == 2:
                b_sig = eq(b_sig, ('highshelf', 850.0, 0.707, 2.0))
            brass_buf.put(first, b_sig, gain=0.54 if cycle == 0 else (0.58 if cycle == 1 else 0.62))
            if bar % 2 == 0:
                pad_buf.put(first, strings_2bar[m8 // 2], gain=0.32 if cycle == 0 else 0.38)
            if bar in (0, 16):
                brass_buf.put(first, herald_norm, gain=0.44)

    if climax:
        siren_l = eq(
            crisis_siren(note_hz('E4'), note_hz('F4'), GRID.bars_to_sec(2.05), cycles=1.0, drive_amt=2.15, cutoff=1350.0, seed=1601),
            ('high', 320.0), ('low', 1450.0),
        )
        siren_r = eq(
            crisis_siren(note_hz('E4'), note_hz('F4'), GRID.bars_to_sec(2.05), cycles=1.0, drive_amt=2.15, cutoff=1350.0, seed=1602),
            ('high', 320.0), ('low', 1450.0),
        )
        for s_bar, (sir, p_pos) in zip((16, 18, 20, 22), ((siren_l, -0.78), (siren_r, 0.78), (siren_l, -0.78), (siren_r, 0.78))):
            siren_buf.put(s_bar * 16, sir, gain=0.18, pan_pos=p_pos)

        for r_bar in (7, 15, 23):
            sec_r = GRID.bars_to_sec(1.0)
            riser = sweep(noise(1700 + r_bar, sec_r), np.geomspace(260.0, 1850.0, 20), np.geomspace(980.0, 7400.0, 20))
            riser *= bend(sec_r, (0.0, 0.0), (sec_r * 0.65, 0.36), (sec_r - 0.03, 1.0), (sec_r, 0.0))
            siren_buf.put(r_bar * 16, riser, gain=0.28 if r_bar < 23 else 0.32)
    else:
        for r_bar in (15, 23):
            sec_r = GRID.bars_to_sec(1.0)
            riser = sweep(noise(2700 + r_bar, sec_r), np.geomspace(220.0, 1100.0, 16), np.geomspace(700.0, 4200.0, 16))
            riser *= bend(sec_r, (0.0, 0.0), (sec_r * 0.70, 0.28), (sec_r - 0.03, 0.85), (sec_r, 0.0))
            siren_buf.put(r_bar * 16, riser, gain=0.15)

    duck_pad = sidechain_duck(GRID, kick_steps, depth=0.46 if climax else 0.34, release_s=0.13)
    combined = round_eq((brass_buf.x + pad_buf.x) * duck_pad, ('high', 125.0), ('peak', 280.0, 0.9, -2.0)) + round_eq(siren_buf.x, ('high', 240.0))
    combined = stereo_widen(combined, width=1.22 if climax else 1.12, above_hz=260.0)
    return dark_hall(combined, wet=0.30 if climax else 0.24, t60=2.30, low=150.0, high=3600.0 if climax else 2400.0, seed=71)


# ---------------------------------------------------------------------------
# Monumental, Tight-Vibrato E Phrygian Distorted Synth Lead (Climax Centerpiece!)
# ---------------------------------------------------------------------------


def build_climax_lead(kick_steps: Sequence[float]) -> np.ndarray:
    """24-bar towering, passionate, iron-disciplined E Phrygian distorted synth lead for Climax!
    V3 Upgrade:
      - Tight cinematic vibrato (`7.0 cents`, zero cheesy wobble!)
      - Rich double-octave analog-brass weight (`sub_oct=0.56`) fused with scorching acid grit
      - Smooth 2–3.5 kHz sculpting so it sits with commanding cinema-score authority inside the mix!
    """
    lead_buf = Loop(GRID)

    melody: List[Tuple[int, float, float, str, str | None, float]] = [
        # --- CYCLE 0 (Bars 0–7): Command & Ignition ---
        (0, 0.0, 5.5, 'E4', 'B3', 1.04),
        (0, 6.0, 2.8, 'G4', None, 0.96),
        (0, 9.0, 4.5, 'F4', 'G4', 1.02),
        (1, 0.0, 5.5, 'E4', 'F4', 1.00),
        (1, 6.0, 5.5, 'A4', 'E4', 1.08),
        (2, 0.0, 5.0, 'G4', 'A4', 1.02),
        (2, 6.0, 3.0, 'B4', 'G4', 1.08),
        (2, 10.0, 5.2, 'D5', 'B4', 1.12),
        (3, 0.0, 5.5, 'C5', 'D5', 1.10),
        (3, 6.0, 6.0, 'A4', 'C5', 1.02),
        (4, 0.0, 5.5, 'G4', 'A4', 1.00),
        (4, 6.0, 5.8, 'C5', 'G4', 1.12),
        (5, 0.0, 3.8, 'D#4', 'E4', 1.06),
        (5, 4.0, 3.5, 'F#4', 'D#4', 1.02),
        (5, 8.0, 3.8, 'C5', 'F#4', 1.16),
        (5, 12.0, 3.6, 'B4', 'C5', 1.08),
        (6, 0.0, 5.8, 'A4', 'B4', 1.08),
        (6, 6.0, 6.2, 'F4', 'A4', 1.08),
        (7, 0.0, 6.0, 'E4', 'F4', 1.04),
        (7, 10.0, 2.6, 'G4', None, 0.98),
        (7, 13.0, 2.8, 'B4', 'G4', 1.08),

        # --- CYCLE 1 (Bars 8–15): Hyperinflation Blaze ---
        (8, 0.0, 6.2, 'E5', 'B4', 1.14),
        (8, 8.0, 3.5, 'D5', 'E5', 1.02),
        (8, 12.0, 3.5, 'B4', None, 1.00),
        (9, 0.0, 3.5, 'F5', 'E5', 1.12),
        (9, 4.0, 3.5, 'E5', 'F5', 1.08),
        (9, 8.0, 5.5, 'C5', 'E5', 1.06),
        (10, 0.0, 2.6, 'G4', None, 0.98),
        (10, 3.0, 2.6, 'B4', None, 1.04),
        (10, 6.0, 2.6, 'D5', None, 1.10),
        (10, 9.0, 2.6, 'B4', None, 1.02),
        (10, 12.0, 3.8, 'D5', 'B4', 1.12),
        (11, 0.0, 6.0, 'E5', 'D5', 1.14),
        (11, 6.0, 5.5, 'C5', 'E5', 1.06),
        (12, 0.0, 3.0, 'G4', 'A4', 1.00),
        (12, 3.0, 3.0, 'C5', 'G4', 1.06),
        (12, 6.0, 5.8, 'E5', 'C5', 1.14),
        (13, 0.0, 5.2, 'D#5', 'E5', 1.16),
        (13, 6.0, 3.5, 'C5', 'D#5', 1.10),
        (13, 10.0, 5.5, 'B4', 'C5', 1.08),
        (14, 0.0, 5.5, 'F5', 'B4', 1.14),
        (14, 6.0, 3.5, 'E5', 'F5', 1.10),
        (14, 10.0, 5.5, 'A4', 'E5', 1.06),
        (15, 0.0, 5.5, 'B4', 'A4', 1.08),
        (15, 8.0, 2.6, 'C5', 'B4', 1.08),
        (15, 11.0, 2.4, 'D5', 'C5', 1.12),
        (15, 13.5, 2.4, 'E5', 'D5', 1.16),

        # --- CYCLE 2 (Bars 16–23): Apocalyptic Meltdown ---
        (16, 0.0, 8.5, 'E5', 'B4', 1.16),
        (16, 10.0, 2.6, 'D5', None, 1.06),
        (16, 13.0, 2.8, 'B4', None, 1.06),
        (17, 0.0, 6.0, 'F5', 'E5', 1.14),
        (17, 6.0, 3.0, 'E5', None, 1.10),
        (17, 9.0, 5.0, 'C5', 'E5', 1.08),
        (18, 0.0, 5.5, 'D5', 'C5', 1.14),
        (18, 6.0, 3.0, 'B4', None, 1.04),
        (18, 9.0, 6.5, 'D5', 'B4', 1.14),
        (19, 0.0, 5.5, 'E5', 'D5', 1.14),
        (19, 6.0, 3.5, 'C5', 'E5', 1.08),
        (19, 10.0, 5.5, 'A4', 'C5', 1.06),
        (20, 0.0, 3.0, 'C5', 'A4', 1.08),
        (20, 3.0, 3.0, 'E5', 'C5', 1.14),
        (20, 6.0, 5.5, 'D5', 'E5', 1.12),
        (21, 0.0, 5.5, 'D#5', 'D5', 1.16),
        (21, 6.0, 3.5, 'C5', 'D#5', 1.12),
        (21, 10.0, 5.5, 'B4', 'C5', 1.10),
        (22, 0.0, 5.8, 'F5', 'B4', 1.16),
        (22, 6.0, 3.5, 'E5', 'F5', 1.12),
        (22, 10.0, 5.5, 'C5', 'E5', 1.08),
        (23, 0.0, 5.5, 'B4', 'C5', 1.14),
        (23, 6.0, 2.8, 'G4', None, 1.04),
        (23, 9.0, 2.8, 'F4', 'G4', 1.06),
        (23, 12.0, 3.2, 'B3', 'F4', 1.02),  # ends cleanly right before Bar 0 E4 downbeat!
    ]

    for idx, (bar, st, dur_st, note_name, g_from, g_mult) in enumerate(melody):
        cycle = bar // 8
        f0 = note_hz(note_name)
        g_hz = note_hz(g_from) if g_from is not None else None
        sec = GRID.steps_to_sec(dur_st)

        # Layer 1: Towering double-octave dark analog brass-saw lead (tight 7-cent cinematic vibrato!)
        hero_sig = synth_lead(
            f0, sec, style='heroic',
            cutoff_start=2350.0 + 220.0 * cycle,
            cutoff_end=980.0 + 120.0 * cycle,
            glide_from=g_hz,
            vibrato_hz=5.0, vibrato_cents=7.0, vibrato_delay=0.18,
            fm_amt=0.58,
            drive_amt=2.25,
            sub_oct=0.56,
            seed=3500 + idx,
        )
        # Layer 2: Focused scorching acid-FM harmonic bite (adds Zimbabwe urgency without buzz!)
        acid_sig = synth_lead(
            f0, sec, style='acid',
            cutoff_start=2500.0 + 240.0 * cycle,
            cutoff_end=1100.0 + 130.0 * cycle,
            glide_from=g_hz,
            vibrato_hz=5.1, vibrato_cents=7.5, vibrato_delay=0.16,
            fm_amt=0.78 + 0.10 * cycle,
            drive_amt=2.35,
            sub_oct=0.40,
            seed=3100 + idx,
        )
        combined_note = hero_sig * 0.70 + acid_sig * 0.34
        lead_buf.put(bar * 16 + st, combined_note, gain=0.39 * g_mult)

    lead_eq = round_eq(
        lead_buf.x,
        ('high', 190.0),
        ('peak', 950.0, 0.85, 2.2),
        ('peak', 2550.0, 1.3, -2.2),
        ('low', 5400.0),
    )
    lead_del = dark_tape_delay(lead_eq, GRID, delay_steps=3.0, feedback=0.38, wet=0.30, cutoff=2350.0, ping_pong=True)
    lead_wet = dark_hall(lead_del, wet=0.30, t60=2.10, low=220.0, high=3400.0, seed=83)
    duck = sidechain_duck(GRID, kick_steps, depth=0.26, release_s=0.10)
    return lead_wet * duck


# ---------------------------------------------------------------------------
# Subtle Dark Counter-Motif for Normal (Keeps Normal Exciting Yet Controlled)
# ---------------------------------------------------------------------------


def build_normal_counter_motif(kick_steps: Sequence[float]) -> np.ndarray:
    """Sparse, brooding, low-register darksynth horn/lead motif entering in Normal Cycles 1 & 2."""
    motif_buf = Loop(GRID)
    phrases = [
        (8, 0.0, 6.0, 'E3', None, 0.72),
        (9, 0.0, 6.0, 'F3', 'E3', 0.78),
        (10, 8.0, 6.0, 'G3', 'F3', 0.76),
        (12, 0.0, 6.0, 'C4', 'G3', 0.78),
        (13, 8.0, 6.0, 'B3', 'C4', 0.82),
        (14, 0.0, 6.0, 'F3', 'B3', 0.76),
        (16, 0.0, 6.0, 'E4', 'B3', 0.80),
        (17, 0.0, 6.0, 'F4', 'E4', 0.84),
        (18, 6.0, 6.0, 'G4', 'F4', 0.80),
        (19, 8.0, 6.0, 'A4', 'G4', 0.82),
        (21, 0.0, 6.0, 'D#4', 'E4', 0.86),
        (21, 8.0, 6.0, 'C4', 'D#4', 0.84),
        (22, 0.0, 6.0, 'F4', 'C4', 0.84),
        (23, 0.0, 5.5, 'E4', 'F4', 0.80),
    ]
    for idx, (bar, st, dur_st, note_name, g_from, g_mult) in enumerate(phrases):
        sig = synth_lead(
            note_hz(note_name), GRID.steps_to_sec(dur_st),
            style='heroic',
            cutoff_start=1550.0, cutoff_end=680.0,
            glide_from=note_hz(g_from) if g_from else None,
            vibrato_hz=4.8, vibrato_cents=6.5, vibrato_delay=0.22,
            fm_amt=0.40, drive_amt=1.70, sub_oct=0.48,
            seed=4100 + idx,
        )
        motif_buf.put(bar * 16 + st, sig, gain=0.20 * g_mult)

    out = dark_tape_delay(motif_buf.x, GRID, delay_steps=3.0, feedback=0.35, wet=0.30, cutoff=1550.0, ping_pong=True)
    out = dark_hall(round_eq(out, ('high', 175.0), ('low', 2800.0)), wet=0.26, t60=1.95, low=200.0, high=2400.0, seed=85)
    return out * sidechain_duck(GRID, kick_steps, depth=0.30, release_s=0.11)


# ---------------------------------------------------------------------------
# Full Track Assembly & Exact EBU R128 Mastering
# ---------------------------------------------------------------------------


def render_zimbabwe_normal() -> np.ndarray:
    """Render Zimbabwe Normal (Crisis <= 75%, exact EBU R128 target -15.5 LUFS)."""
    bank = NoteBank(climax=False)
    drums, kick_steps = build_drums_and_polyrhythm(bank, climax=False)
    bass = build_bass_and_sub(bank, kick_steps, climax=False)
    plucks = build_metallic_plucks(bank, kick_steps, climax=False)
    pads = build_brass_and_pads(kick_steps, climax=False)
    motif = build_normal_counter_motif(kick_steps)

    mix_raw = (
        drums * 1.06
        + bass * 0.90
        + plucks * 1.08
        + pads * 0.62
        + motif * 0.50
    )

    # 5-band dark hi-fi target: tight sub (~35%), clean LM, vivid metallic Pres (~10-12%), crisp dark Air (~2-3%)
    balance_normal = (-4.0, -5.2, -6.6, -8.8, -13.2)
    mastered = master_track(
        mix_raw,
        target_lufs=-16.3,  # pre-aim near EBU R128 -15.5
        balance=balance_normal,
        low_cut=29.0,
        high_cut=13200.0,
        peak_db=-1.3,
        mono_below_hz=135.0,
        glue=True,
    )
    return calibrate_ebur128(mastered, target_lufs=-15.5, peak_db=-1.2)


def render_zimbabwe_climax() -> np.ndarray:
    """Render Zimbabwe Climax (Crisis > 75%, exact EBU R128 target -12.0 LUFS — +3.5 LU louder!)."""
    bank = NoteBank(climax=True)
    drums, kick_steps = build_drums_and_polyrhythm(bank, climax=True)
    bass = build_bass_and_sub(bank, kick_steps, climax=True)
    plucks = build_metallic_plucks(bank, kick_steps, climax=True)
    pads = build_brass_and_pads(kick_steps, climax=True)
    lead = build_climax_lead(kick_steps)

    mix_raw = (
        drums * 1.20
        + bass * 1.02
        + plucks * 0.88
        + pads * 0.96
        + lead * 0.84
    )

    # 5-band roaring hi-fi target: colossal sub (~33-36%), thick mids, vivid Pres (~13-15%), crisp dark Air (~2.5-3.5%)
    balance_climax = (-3.8, -5.0, -5.8, -7.8, -12.2)
    mastered = master_track(
        mix_raw,
        target_lufs=-12.8,  # pre-aim near EBU R128 -12.0
        balance=balance_climax,
        low_cut=28.0,
        high_cut=13800.0,
        peak_db=-1.2,
        mono_below_hz=135.0,
        glue=True,
    )
    return calibrate_ebur128(mastered, target_lufs=-12.0, peak_db=-1.1)


# ---------------------------------------------------------------------------
# Entry Point
# ---------------------------------------------------------------------------


def main() -> None:
    t0 = time.time()
    print(f'[zimbabwe] Grid: {GRID.bpm} BPM, {GRID.bars} bars, {GRID.total_samples} samples ({GRID.total_sec:.4f}s)')

    print('[zimbabwe] Synthesizing Normal (EBU R128 target -15.5 LUFS)...')
    t1 = time.time()
    normal = render_zimbabwe_normal()
    print(f'[zimbabwe] Normal rendered in {time.time() - t1:.1f}s')

    print('[zimbabwe] Synthesizing Climax (EBU R128 target -12.0 LUFS)...')
    t2 = time.time()
    climax = render_zimbabwe_climax()
    print(f'[zimbabwe] Climax rendered in {time.time() - t2:.1f}s')

    print('[zimbabwe] Rendering Transition Demo (8 bars Normal -> Drop -> 10 bars Climax -> 4 bars Normal)...')
    transition = render_transition_demo(
        normal, climax, GRID,
        normal_bars=8, climax_bars=10, tail_bars=4,
        root_hz=E1_HZ, seed=2008,
    )

    wav_normal = os.path.join(WAV_ARCHIVE_DIR, '07_津巴布韦_普通_Zimbabwe_Normal.wav')
    wav_climax = os.path.join(WAV_ARCHIVE_DIR, '08_津巴布韦_高潮_Zimbabwe_Climax.wav')
    wav_trans = os.path.join(WAV_ARCHIVE_DIR, '09_津巴布韦_普通转高潮衔接试听_Zimbabwe_Transition.wav')
    mp3_normal = os.path.join(MP3_TRACKS_DIR, 'zimbabwe_normal.mp3')
    mp3_climax = os.path.join(MP3_TRACKS_DIR, 'zimbabwe_climax.mp3')

    print('[zimbabwe] Exporting WAV + 1-beat padded MP3 pairs...')
    info_n = export_track_pair(normal, wav_normal, mp3_normal, GRID.pad, kbps=160)
    info_c = export_track_pair(climax, wav_climax, mp3_climax, GRID.pad, kbps=160)
    os.makedirs(os.path.dirname(wav_trans), exist_ok=True)
    write_wav(wav_trans, transition)

    st_n = analyze_audio(wav_normal, grid=GRID)
    st_c = analyze_audio(wav_climax, grid=GRID)
    st_t = analyze_audio(wav_trans, grid=GRID)
    ebu_n, tp_n = measure_ebur128(normal)
    ebu_c, tp_c = measure_ebur128(climax)
    ebu_t, tp_t = measure_ebur128(transition)

    print('\n=== ZIMBABWE V3 FINAL SILENT QA METRICS ===')
    print(format_analysis(st_n, 'Normal'))
    print(format_analysis(st_c, 'Climax'))
    print(format_analysis(st_t, 'Transition'))
    print(f'EBU R128 Exact: Normal={ebu_n:.2f} LUFS (TP {tp_n:.2f} dBTP) | '
          f'Climax={ebu_c:.2f} LUFS (TP {tp_c:.2f} dBTP) | '
          f'Delta={ebu_c - ebu_n:+.2f} LU | Transition={ebu_t:.2f} LUFS (TP {tp_t:.2f} dBTP)')
    print(f'Normal bar LUFS: {st_n.get("bar_lufs")}')
    print(f'Climax bar LUFS: {st_c.get("bar_lufs")}')
    print(f'Files: Normal WAV {info_n["wav_kb"]} KB / MP3 {info_n["mp3_kb"]} KB | '
          f'Climax WAV {info_c["wav_kb"]} KB / MP3 {info_c["mp3_kb"]} KB | '
          f'Transition WAV {round(os.path.getsize(wav_trans) / 1024.0, 1)} KB')
    print(f'Total render time: {time.time() - t0:.2f}s')


if __name__ == '__main__':
    main()
