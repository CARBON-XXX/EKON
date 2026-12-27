"""EKON National Score Composer — GERMANY (1914–1948: Weimar Hyperinflation, Rentenmark & DM).

Aesthetic: Buckshot Roulette x Brigador / Brigador Killers Dark Electronic Synth
  - Iron-Precision German EBM / Industrial March x Wagnerian Dark Synth Grandeur
  - Tempo: 112.5 BPM exact integer grid (step=5880, beat=23520, bar=94080, 24 bars = 51.2000s)
  - Key:   D Minor / D Phrygian (D1 = 36.7081 Hz, D2 = 73.416 Hz)
  - Shared 8-bar Monumental Passacaglia Progression (3 evolving cycles across 24 bars):
      Bar 0: Dm          (D2)   — Iron foundation
      Bar 1: Dm/C        (C2)   — Heavy Wagnerian bass descent
      Bar 2: BbMaj7(dk)  (Bb1)  — Cold dark authoritarian majesty
      Bar 3: Gm7         (G1)   — Gathering industrial pressure
      Bar 4: Asus4       (A1)   — Steel-tower dominant suspension
      Bar 5: A7(b9)      (A1)   — Tragic minor dominant tension
      Bar 6: Eb(b2)      (Eb2)  — Phrygian Neapolitan hyperinflation crush
      Bar 7: Dm          (D2)   — Iron hammer resolution back to tonic

Outputs (100% silent synthesis & objective QA):
  - WAV Archive:
      04_德国_普通_Germany_Normal.wav      (-15.5 LUFS, seamless 24-bar loop)
      05_德国_高潮_Germany_Climax.wav      (-12.0 LUFS, seamless 24-bar loop, +3.5 dB louder)
      06_德国_普通转高潮衔接试听_Germany_Transition.wav  (8 Normal -> Drop -> 10 Climax -> 4 Normal)
  - Game Runtime MP3s (1-beat wraparound pad = 23520 samples, 160 kbps):
      public/assets/audio/music/tracks/germany_normal.mp3
      public/assets/audio/music/tracks/germany_climax.mp3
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
    click,
    clock,
    convolve,
    crisis_siren,
    dark_hall,
    dark_hat,
    dark_organ,
    dark_strings,
    dark_tape_delay,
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
    mix,
    mono_low,
    moog_bass,
    noise,
    note_hz,
    note_midi,
    oberheim_brass,
    render_transition_demo,
    room_impulse,
    round_eq,
    samples,
    sidechain_duck,
    squash,
    stereo_chorus,
    stereo_widen,
    strike,
    sub_pedal,
    sweep,
    synth_arp,
    synth_lead,
    thump,
    timpani_hit,
    war_tom,
    write_wav,
)

GRID: TrackGrid = TRACK_GRIDS['germany']  # 112.5 BPM, 24 bars (step=5880, beat=23520, bar=94080)
D1_HZ = note_hz('D1')  # 36.7081 Hz

# ---------------------------------------------------------------------------
# Shared 8-Bar Monumental Harmonic Blueprint (100% Locked Between Normal & Climax)
# ---------------------------------------------------------------------------

# Bar-by-bar chord table for one 8-bar cycle:
#   bass_root: MIDI note name for EBM sequencer root (49-78 Hz punch zone)
#   sub_note:  MIDI note name for deep sub pedal foundation (36-65 Hz)
#   organ:     Cathedral organ voicing (solemn, dark, zero pop brightness)
#   strings:   Classical cello/viola ensemble voicing
#   brass:     Colossal Wagnerian Oberheim brass voicing (Climax)
#   ebm_semi:  16-step relative semitone offsets above bass_root (iron machine-locked German EBM)
#   arp_notes: 16-step cold FM/EBM arpeggio note names (strictly chord-locked D minor / Phrygian)

PROGRESSION_8BAR: List[Dict[str, object]] = [
    # Bar 0: Dm
    {
        'name': 'Dm',
        'bass_root': 'D2',
        'sub_note': 'D1',
        'timpani': 'D2',
        'organ': ('D2', 'A2', 'D3', 'F3', 'A3'),
        'strings': ('D2', 'A2', 'F3', 'D4'),
        'brass': ('D1', 'D2', 'A2', 'D3', 'F3', 'A3'),
        'ebm_semi': (0, 0, 12, 0,  0, 7, 12, 0,  0, 0, 12, 7,  0, 12, 3, 7),
        'arp_notes': ('D4', 'A4', 'F4', 'D4', 'A4', 'F4', 'D5', 'A4', 'D4', 'F4', 'A4', 'D5', 'A4', 'F4', 'E4', 'A4'),
    },
    # Bar 1: Dm/C
    {
        'name': 'Dm/C',
        'bass_root': 'C2',
        'sub_note': 'C2',
        'timpani': 'C2',
        'organ': ('C2', 'A2', 'D3', 'F3', 'A3'),
        'strings': ('C2', 'A2', 'F3', 'C4'),
        'brass': ('C2', 'A2', 'D3', 'F3', 'A3', 'D4'),
        'ebm_semi': (0, 0, 12, 0,  0, 9, 12, 0,  0, 0, 12, 9,  0, 12, 5, 9),
        'arp_notes': ('C4', 'A4', 'F4', 'D4', 'A4', 'F4', 'D5', 'A4', 'C4', 'F4', 'A4', 'C5', 'A4', 'F4', 'D4', 'A4'),
    },
    # Bar 2: BbMaj7(dark)
    {
        'name': 'BbMaj7(dark)',
        'bass_root': 'Bb1',
        'sub_note': 'Bb1',
        'timpani': 'Bb1',
        'organ': ('Bb1', 'F2', 'A2', 'D3', 'F3'),
        'strings': ('Bb1', 'F2', 'A2', 'D3'),
        'brass': ('Bb1', 'F2', 'A2', 'D3', 'F3', 'A3'),
        'ebm_semi': (0, 0, 12, 0,  0, 7, 12, 0,  0, 0, 12, 11, 0, 12, 7, 11),
        'arp_notes': ('Bb3', 'F4', 'A4', 'D4', 'F4', 'A4', 'D5', 'A4', 'Bb3', 'D4', 'F4', 'A4', 'D5', 'A4', 'F4', 'D4'),
    },
    # Bar 3: Gm7
    {
        'name': 'Gm7',
        'bass_root': 'G1',
        'sub_note': 'G1',
        'timpani': 'G1',
        'organ': ('G1', 'D2', 'Bb2', 'D3', 'F3'),
        'strings': ('G1', 'D2', 'Bb2', 'F3'),
        'brass': ('G1', 'G2', 'Bb2', 'D3', 'F3', 'Bb3'),
        'ebm_semi': (0, 0, 12, 0,  0, 7, 12, 0,  0, 0, 12, 10, 0, 12, 3, 7),
        'arp_notes': ('G3', 'D4', 'Bb4', 'F4', 'D4', 'Bb4', 'G4', 'F4', 'G3', 'Bb3', 'D4', 'F4', 'Bb4', 'G4', 'F4', 'D4'),
    },
    # Bar 4: Asus4
    {
        'name': 'Asus4',
        'bass_root': 'A1',
        'sub_note': 'A1',
        'timpani': 'A1',
        'organ': ('A1', 'E2', 'A2', 'D3', 'E3'),
        'strings': ('A1', 'E2', 'D3', 'A3'),
        'brass': ('A1', 'A2', 'D3', 'E3', 'A3', 'D4'),
        'ebm_semi': (0, 0, 12, 0,  0, 5, 12, 0,  0, 0, 12, 7,  0, 12, 5, 7),
        'arp_notes': ('A3', 'E4', 'D4', 'A4', 'E4', 'D5', 'A4', 'E4', 'A3', 'D4', 'E4', 'A4', 'D5', 'A4', 'E4', 'D4'),
    },
    # Bar 5: A7(b9)
    {
        'name': 'A7(b9)',
        'bass_root': 'A1',
        'sub_note': 'A1',
        'timpani': 'A1',
        'organ': ('A1', 'G2', 'Bb2', 'C#3', 'E3'),
        'strings': ('A1', 'E2', 'G2', 'Bb2', 'C#3'),
        'brass': ('A1', 'E2', 'G2', 'Bb2', 'C#3', 'A3'),
        'ebm_semi': (0, 0, 12, 1,  0, 7, 12, 1,  0, 10, 12, 13, 0, 12, 7, 10),
        'arp_notes': ('A3', 'E4', 'G4', 'Bb4', 'C#5', 'Bb4', 'G4', 'E4', 'A3', 'C#4', 'E4', 'G4', 'Bb4', 'C#5', 'Bb4', 'G4'),
    },
    # Bar 6: Eb(b2) — Phrygian Neapolitan crush
    {
        'name': 'Eb(b2)',
        'bass_root': 'Eb2',
        'sub_note': 'Eb1',
        'timpani': 'Eb2',
        'organ': ('Eb2', 'Bb2', 'Eb3', 'G3', 'Bb3'),
        'strings': ('Eb2', 'Bb2', 'G3', 'Eb4'),
        'brass': ('Eb1', 'Eb2', 'Bb2', 'Eb3', 'G3', 'Bb3'),
        'ebm_semi': (0, 0, 12, 0,  0, 7, 12, 0,  0, 0, 12, 7,  0, 12, 7, 0),
        'arp_notes': ('Eb4', 'Bb4', 'G4', 'Eb4', 'Bb4', 'G4', 'Eb5', 'Bb4', 'Eb4', 'G4', 'Bb4', 'Eb5', 'Bb4', 'G4', 'Eb4', 'Bb3'),
    },
    # Bar 7: Dm — Hammer resolution (+ Phrygian Eb->D turnaround on final 2 steps)
    {
        'name': 'Dm',
        'bass_root': 'D2',
        'sub_note': 'D1',
        'timpani': 'D2',
        'organ': ('D2', 'A2', 'D3', 'F3', 'A3'),
        'strings': ('D2', 'A2', 'F3', 'A3'),
        'brass': ('D1', 'D2', 'A2', 'D3', 'F3', 'A3'),
        'ebm_semi': (0, 0, 12, 0,  0, 7, 12, 0,  0, 0, 12, 7,  0, 3, 1, 0),
        'arp_notes': ('D4', 'A4', 'F4', 'D4', 'A4', 'F4', 'D5', 'A4', 'D4', 'F4', 'A4', 'D5', 'Eb5', 'D5', 'A4', 'F4'),
    },
]

# Climax Soaring Dark Heroic Melody — 3 Evolving 8-Bar Acts (strictly locked to PROGRESSION_8BAR)
# Crisp rhythmic phrasing with purposeful rests so the cold FM arps, 80s gated snare & iron percussion shine!
# Each tuple: (bar_index, step_in_bar, dur_steps, note_name, glide_from_note_or_None, gain_scale)
CLIMAX_MELODY: List[Tuple[int, float, float, str, str | None, float]] = [
    # --- ACT 1 (Bars 0-7): IRON MANIFESTO (stately, cutting Wagnerian brass-synth motif) ---
    (0, 0, 5.0, 'D4', None, 1.00),
    (0, 6, 2.0, 'F4', None, 0.90),
    (0, 8, 5.5, 'A4', 'F4', 1.08),
    (0, 14, 1.8, 'G4', None, 0.90),

    (1, 0, 5.0, 'F4', None, 1.00),
    (1, 6, 2.0, 'E4', None, 0.88),
    (1, 8, 3.5, 'D4', None, 0.96),
    (1, 12, 3.0, 'C4', None, 0.90),

    (2, 0, 3.5, 'D4', None, 0.96),
    (2, 4, 3.5, 'F4', None, 1.00),
    (2, 8, 3.5, 'A4', None, 1.06),
    (2, 12, 3.5, 'Bb4', 'A4', 1.12),

    (3, 0, 1.8, 'A4', None, 0.92),
    (3, 2, 5.5, 'G4', None, 1.00),
    (3, 8, 3.5, 'F4', None, 0.94),
    (3, 12, 3.0, 'D4', None, 0.90),

    (4, 0, 5.5, 'E4', None, 1.02),
    (4, 6, 1.8, 'D4', None, 0.90),
    (4, 8, 3.5, 'E4', None, 1.00),
    (4, 12, 3.5, 'A4', 'E4', 1.10),

    (5, 0, 5.5, 'Bb4', 'A4', 1.16),  # Iconic A7(b9) tragic flat-9 apex
    (5, 6, 1.8, 'A4', None, 0.96),
    (5, 8, 3.5, 'G4', None, 1.00),
    (5, 12, 3.0, 'E4', None, 0.94),

    (6, 0, 3.5, 'G4', None, 1.04),
    (6, 4, 3.5, 'Eb4', None, 1.00),
    (6, 8, 5.5, 'Bb4', 'Eb4', 1.18),  # Phrygian Neapolitan climax leap
    (6, 14, 1.8, 'G4', None, 0.92),

    (7, 0, 3.5, 'F4', None, 1.02),
    (7, 4, 1.8, 'E4', None, 0.92),
    (7, 6, 4.5, 'D4', None, 1.06),
    (7, 12, 3.5, 'A4', None, 1.14),   # Launches cleanly into Bar 8 Apex!

    # --- ACT 2 (Bars 8-15): WAGNERIAN APEX (Transition Drop Zone — Towering Brass-Horn Roar!) ---
    # Sits squarely in the monumental D4–Eb5 horn/brass register (massive weight, zero thin/piercing buzz)
    (8, 0, 5.5, 'D5', 'A4', 1.20),    # Massive heroic leap right on Bar 8 downbeat!
    (8, 6, 1.8, 'C5', None, 0.96),
    (8, 8, 3.5, 'A4', None, 1.06),
    (8, 12, 3.0, 'F4', None, 1.00),

    (9, 0, 3.5, 'A4', None, 1.04),
    (9, 4, 3.5, 'D5', 'A4', 1.14),
    (9, 8, 5.0, 'C5', None, 1.08),
    (9, 14, 1.8, 'A4', None, 0.96),

    (10, 0, 4.5, 'Bb4', None, 1.10),
    (10, 5, 2.5, 'A4', None, 1.02),
    (10, 8, 5.5, 'D5', 'A4', 1.18),   # Monumental brass crest over dark BbMaj7
    (10, 14, 1.8, 'C5', None, 1.00),

    (11, 0, 3.5, 'Bb4', None, 1.08),
    (11, 4, 3.5, 'A4', None, 1.04),
    (11, 8, 4.5, 'G4', None, 1.02),
    (11, 13, 2.5, 'F4', None, 0.96),

    (12, 0, 5.5, 'A4', None, 1.08),
    (12, 6, 5.0, 'D5', 'A4', 1.16),
    (12, 12, 3.5, 'E5', None, 1.14),  # Relentless dominant push

    (13, 0, 3.5, 'D5', None, 1.12),   # Dark Wagnerian descent through A7(b9)
    (13, 4, 5.5, 'C#5', None, 1.16),  # Iconic harmonic minor leading tone
    (13, 10, 2.0, 'A4', None, 1.04),
    (13, 12, 3.5, 'Bb4', None, 1.12), # Tragic b9 tension landing

    (14, 0, 3.5, 'Bb4', None, 1.08),
    (14, 4, 5.5, 'Eb5', 'Bb4', 1.18), # High Phrygian Neapolitan fanfare
    (14, 10, 1.8, 'D5', None, 1.04),
    (14, 12, 3.2, 'Bb4', None, 1.06),

    (15, 0, 3.5, 'A4', None, 1.08),
    (15, 4, 1.8, 'F4', None, 0.96),
    (15, 6, 5.0, 'D5', 'F4', 1.16),
    (15, 12, 1.8, 'A4', None, 1.00),
    (15, 14, 1.8, 'Bb4', None, 1.06),

    # --- ACT 3 (Bars 16-23): SIREN & IRON FINALE (Spacious Call-and-Response with Crisis Sirens!) ---
    (16, 0, 5.5, 'D5', None, 1.12),
    (16, 8, 3.5, 'A4', None, 1.00),

    (17, 0, 4.5, 'F4', None, 1.00),
    (17, 8, 6.0, 'D5', 'A4', 1.10),

    (18, 0, 5.5, 'D5', None, 1.12),
    (18, 8, 3.5, 'A4', None, 1.00),

    (19, 0, 5.0, 'Bb4', None, 1.06),
    (19, 8, 4.5, 'G4', None, 1.00),

    (20, 0, 5.5, 'A4', None, 1.06),
    (20, 8, 6.0, 'D5', 'A4', 1.12),

    (21, 0, 3.5, 'C#5', None, 1.12),
    (21, 4, 3.5, 'Bb4', None, 1.08),
    (21, 8, 4.5, 'A4', None, 1.04),

    (22, 0, 5.5, 'Eb5', 'Bb4', 1.16),  # Monumental Phrygian warning call
    (22, 8, 4.0, 'Bb4', None, 1.06),

    (23, 0, 4.5, 'F4', None, 1.04),
    (23, 6, 1.8, 'Eb4', None, 1.00),
    (23, 8, 5.5, 'D4', None, 1.12),    # Heavy iron resolution down into Bar 0!
]


# ---------------------------------------------------------------------------
# Shared Drum / Industrial Percussion Kits (Cached Once)
# ---------------------------------------------------------------------------


def _add_kick_knock(sig: np.ndarray, seed: int, knock_gain: float = 0.28) -> np.ndarray:
    """Add crisp 2.2-6.5 kHz industrial iron beater transient so kicks cut cleanly on every speaker."""
    beater = click(seed, 0.0085, 2000.0, 7200.0) * knock_gain
    out = sig.copy()
    k = min(len(out), len(beater))
    out[:k] += beater[:k]
    return out


def _add_snare_crisp(sig: np.ndarray, seed: int, snap_gain: float = 0.38) -> np.ndarray:
    """Layer a tight 4.2-10.5 kHz cold steel-wire snap onto gated_snare for dark industrial crack."""
    sec = 0.085
    wire = eq(noise(seed, sec, tilt=1.0), ('high', 4200.0), ('low', 10500.0), ('peak', 6400.0, 1.1, 3.5))
    wire *= fall(len(wire), 0.068)
    metal_tick = click(seed + 5, 0.0065, 3200.0, 9600.0) * 0.55
    crisp = edges(mix(sec, (0.0, wire, 1.0), (0.0, metal_tick, 0.85)), 0.0003, 0.014) * snap_gain
    out = sig.copy()
    k = min(len(out), len(crisp))
    out[:k, 0] += crisp[:k]
    out[:k, 1] += np.roll(crisp[:k], 7)
    return out


def _build_perc_kit() -> Dict[str, np.ndarray]:
    """Pre-synthesize industrial drum & printing-press/anvil hits with crisp dark metallic air."""
    kit: Dict[str, np.ndarray] = {}
    # Normal kicks: razor-tight, crisp, controlled sub + unmistakable 2.5-6 kHz industrial beater knock
    kit['kick_n0'] = _add_kick_knock(industrial_kick(punch=0.98, sub_hz=45.0, click_amt=0.64, iron_amt=0.26, decay_s=0.24, drive_amt=1.65, variant=0), 601, 0.30)
    kit['kick_n1'] = _add_kick_knock(industrial_kick(punch=0.92, sub_hz=45.0, click_amt=0.58, iron_amt=0.22, decay_s=0.22, drive_amt=1.55, variant=1), 602, 0.26)

    # Climax kicks: thunderous heavy 4-on-the-floor war-machine punch + sharp armored knock
    kit['kick_c0'] = _add_kick_knock(industrial_kick(punch=1.24, sub_hz=44.0, click_amt=0.76, iron_amt=0.40, decay_s=0.31, drive_amt=2.25, variant=0), 603, 0.38)
    kit['kick_c1'] = _add_kick_knock(industrial_kick(punch=1.12, sub_hz=44.0, click_amt=0.68, iron_amt=0.34, decay_s=0.27, drive_amt=2.05, variant=1), 604, 0.32)

    # Normal snares: cold, tight industrial snap with crisp steel-wire crack
    kit['snare_n0'] = _add_snare_crisp(gated_snare(gate_ms=135.0, shell_hz=184.0, iron_amt=0.46, wet=0.38, drive_amt=1.68, variant=0), 621, 0.34)
    kit['snare_n1'] = _add_snare_crisp(gated_snare(gate_ms=140.0, shell_hz=188.0, iron_amt=0.50, wet=0.40, drive_amt=1.72, variant=1), 622, 0.36)

    # Climax snares: colossal 80s concrete gated-reverb warehouse slam + razor cold steel crack
    kit['snare_c0'] = _add_snare_crisp(gated_snare(gate_ms=235.0, shell_hz=174.0, iron_amt=0.74, wet=0.76, drive_amt=2.20, variant=0), 631, 0.48)
    kit['snare_c1'] = _add_snare_crisp(gated_snare(gate_ms=245.0, shell_hz=178.0, iron_amt=0.78, wet=0.80, drive_amt=2.25, variant=1), 632, 0.50)
    kit['snare_c2'] = _add_snare_crisp(gated_snare(gate_ms=230.0, shell_hz=170.0, iron_amt=0.72, wet=0.74, drive_amt=2.15, variant=2), 633, 0.46)

    # Hats: crisp, cold industrial metallic hi-hats (clean 5-10.5 kHz metallic tick, zero bright pop fizz)
    for v in range(4):
        kit[f'hat_cl_{v}'] = dark_hat(open_=False, decay_s=0.036, bright_hz=10400.0, variant=v)
        kit[f'hat_op_{v}'] = dark_hat(open_=True, decay_s=0.145, bright_hz=10800.0, variant=v + 10)

    # War toms (tuned to D minor: A2=110, F2=87.3, D2=73.4)
    kit['tom_hi'] = war_tom(112.0, gate_ms=180.0, wet=0.42, drive_amt=2.05, variant=0)
    kit['tom_mid'] = war_tom(86.0, gate_ms=195.0, wet=0.46, drive_amt=2.10, variant=1)
    kit['tom_lo'] = war_tom(62.0, gate_ms=210.0, wet=0.50, drive_amt=2.20, variant=2)

    # EKON native German Weimar printing press, anvil iron & vault door strikes (full crisp metallic harmonics up to 9.5 kHz!)
    kit['press_a'] = eq(industrial_perc('press', rate=1.00, high_hz=320.0, low_hz=9200.0), ('peak', 1900.0, 1.2, 3.0), ('peak', 5800.0, 1.1, 3.2))
    kit['press_b'] = eq(industrial_perc('press2', rate=1.08, high_hz=360.0, low_hz=9600.0), ('peak', 2100.0, 1.3, 2.8), ('peak', 6400.0, 1.1, 3.5))
    kit['press_hi'] = eq(industrial_perc('press', rate=1.28, high_hz=500.0, low_hz=10200.0), ('peak', 2600.0, 1.2, 3.2), ('peak', 7200.0, 1.1, 4.0))
    kit['iron_anvil'] = eq(drive(industrial_perc('iron', rate=0.92, high_hz=260.0, low_hz=9400.0), 1.8), ('peak', 1500.0, 1.1, 3.5), ('peak', 5400.0, 1.2, 3.5))
    kit['iron_clang'] = eq(drive(industrial_perc('iron2', rate=1.14, high_hz=380.0, low_hz=9800.0), 1.7), ('peak', 2100.0, 1.2, 3.2), ('peak', 6600.0, 1.2, 4.0))
    kit['iron_boom'] = eq(drive(industrial_perc('iron', rate=0.50, high_hz=80.0, low_hz=3200.0), 2.1), ('peak', 420.0, 1.0, 3.0))
    kit['shut_a'] = eq(drive(industrial_perc('shut', rate=0.96, high_hz=260.0, low_hz=9000.0), 1.65), ('peak', 1600.0, 1.2, 2.5), ('peak', 5600.0, 1.2, 3.0))
    kit['shut_hi'] = eq(drive(industrial_perc('shut', rate=1.18, high_hz=420.0, low_hz=9800.0), 1.6), ('peak', 2400.0, 1.2, 2.8), ('peak', 6800.0, 1.2, 3.5))
    kit['bolt'] = eq(industrial_perc('bolt', rate=0.92, high_hz=380.0, low_hz=9400.0), ('peak', 5800.0, 1.1, 3.5))
    kit['latch'] = eq(industrial_perc('latch', rate=1.05, high_hz=480.0, low_hz=9800.0), ('peak', 6500.0, 1.1, 3.8))
    kit['key_tick'] = eq(industrial_perc('key1', rate=1.25, high_hz=680.0, low_hz=9600.0), ('peak', 6200.0, 1.1, 3.0))
    kit['door_slam'] = eq(drive(industrial_perc('door', rate=0.84, high_hz=90.0, low_hz=4600.0), 1.9), ('peak', 600.0, 1.0, 2.5))

    # Orchestral dark timpani tuned to key chord roots
    for n_name in ('D2', 'C2', 'Bb1', 'G1', 'A1', 'Eb2'):
        kit[f'timp_{n_name}'] = timpani_hit(note_hz(n_name), sec=1.55, hardness=0.82, drive_amt=1.75, seed=note_midi(n_name))

    return kit


def _make_riser(bars_dur: float, seed: int = 801, hi_end: float = 5400.0) -> np.ndarray:
    """Dark industrial filtered suction riser for bar-boundary turnarounds."""
    sec = GRID.bars_to_sec(bars_dur)
    r = sweep(
        noise(seed, sec, tilt=-1.5),
        np.geomspace(190.0, 1300.0, 20),
        np.geomspace(750.0, hi_end, 20),
    )
    env = bend(sec, (0.0, 0.0), (sec * 0.68, 0.30), (sec - 0.025, 1.0), (sec, 0.0))
    return eq(r * env, ('high', 180.0), ('low', hi_end))


# ---------------------------------------------------------------------------
# TRACK 1: GERMANY NORMAL (Crisis <= 75%, target -15.5 LUFS)
# ---------------------------------------------------------------------------


def compose_normal(kit: Dict[str, np.ndarray]) -> np.ndarray:
    """Relentless, taut, crystal-clear 112.5 BPM German EBM bass pulse + tight cold industrial
    kick/snare/printing-press percussion + brooding dark cathedral organ & ominous dark strings.
    Spacious enough for strategy while radiating unstoppable mechanical poise.
    """
    bass_buf = Loop(GRID)
    sub_buf = Loop(GRID)
    organ_buf = Loop(GRID)
    strings_buf = Loop(GRID)
    arp_buf = Loop(GRID)
    kick_buf = Loop(GRID)
    snare_buf = Loop(GRID)
    perc_buf = Loop(GRID)
    hats_buf = Loop(GRID)

    # EBM 16th-note accent velocity mask (razor-locked mechanical push)
    ebm_vel = (0.86, 0.56, 1.00, 0.68,  0.82, 0.60, 0.96, 0.66,  0.86, 0.58, 1.00, 0.72,  0.84, 0.64, 0.98, 0.76)

    bass_cache: Dict[Tuple[int, int, int], np.ndarray] = {}
    arp_cache: Dict[Tuple[int, str], np.ndarray] = {}
    organ_cache: Dict[int, np.ndarray] = {}
    str_cache: Dict[int, np.ndarray] = {}
    sub_cache: Dict[str, np.ndarray] = {}

    kick_steps: List[int] = []
    step_sec = GRID.step_sec
    bar_sec = GRID.bar_sec

    for bar in range(GRID.bars):
        m8 = bar % 8
        cycle = bar // 8  # 0: Cold Steel Establish | 1: Printing Press Engages | 2: Looming Dread
        ch = PROGRESSION_8BAR[m8]
        base_midi = note_midi(str(ch['bass_root']))
        first = bar * 16

        # 1. Machine-Locked 16th-Note German EBM Moog Sequencer Bass
        # 2 crisp filter tiers (Cycle 0 darker -> Cycle 1-2 tighter metallic bite)
        tier = 0 if cycle == 0 else 1
        open_amt = 0.42 if tier == 0 else 0.66
        ebm_semi: Sequence[int] = ch['ebm_semi']  # type: ignore[assignment]

        for s in range(16):
            midi_n = base_midi + ebm_semi[s]
            vel = ebm_vel[s]
            v_b = 1 if vel >= 0.90 else 0
            ckey = (midi_n, v_b, tier)
            if ckey not in bass_cache:
                c_start = 480.0 + 780.0 * open_amt * (0.74 + 0.26 * vel)
                c_end = 115.0 + 60.0 * open_amt
                bass_cache[ckey] = moog_bass(
                    note_hz(midi_n),
                    sec=step_sec * 0.94,
                    cutoff_start=c_start,
                    cutoff_end=c_end,
                    decay_s=0.044 + 0.020 * vel,
                    res=2.25,
                    drive_amt=2.35,
                    sub_mix=0.68 if ebm_semi[s] == 0 else 0.42,
                    pw=0.35,
                    octave_double=False,
                    seed=100 + midi_n,
                )
            bass_buf.put(first + s, bass_cache[ckey], gain=0.51 * vel * (1.00 + 0.02 * cycle), pan_pos=0.0)

        # 2. Deep Subterranean Pedal Anchor (smooth 1-bar sub foundation)
        sub_name = str(ch['sub_note'])
        if sub_name not in sub_cache:
            sub_cache[sub_name] = sub_pedal(note_hz(sub_name), bar_sec * 1.06, swell_s=0.14, drive_amt=1.45, harmonic_grit=0.14, seed=40 + note_midi(sub_name))
        sub_buf.put(first, sub_cache[sub_name], gain=0.40, pan_pos=0.0)

        # 3. Brooding Cathedral Pipe Organ (Monumental Weimar Gravitas, cached per chord)
        if m8 not in organ_cache:
            organ_cache[m8] = dark_organ(
                chord_hz(ch['organ']),  # type: ignore[arg-type]
                sec=bar_sec * 1.12,
                stops=(0.5, 1.0, 2.0, 3.0),
                stop_gains=(0.64, 1.0, 0.46, 0.18),
                cutoff=1450.0,
                swell_s=0.15,
                reed_bite=0.12,
                wind_noise=0.025,
                drive_amt=1.35,
                seed=200 + m8 * 7,
            )
        organ_buf.put(first, organ_cache[m8], gain=(0.66, 0.68, 0.70)[cycle])

        # 4. Ominous Filtered Dark Analog/Classical String Pads (cached per chord)
        if cycle >= 1 or m8 in (0, 2, 4, 6):
            if m8 not in str_cache:
                str_cache[m8] = dark_strings(
                    chord_hz(ch['strings']),  # type: ignore[arg-type]
                    sec=bar_sec * 1.25,
                    swell_s=0.32,
                    vibrato_hz=4.8,
                    vibrato_cents=12.0,
                    brightness=0.48,
                    seed=300 + m8 * 11,
                )
            strings_buf.put(first, str_cache[m8], gain=(0.38, 0.44, 0.50)[cycle])

        # 5. Subtle Cold EBM Sequencer Arp Counter-Pulse (enters Cycle 1-2 for quiet creeping dread)
        if cycle >= 1:
            arp_notes: Sequence[str] = ch['arp_notes']  # type: ignore[assignment]
            arp_steps = (0, 6, 10, 14) if cycle == 1 else (0, 3, 6, 8, 10, 12, 14)
            style_n = 'ebm' if cycle == 1 else 'fm_cold'
            for s in arp_steps:
                amidi = note_midi(arp_notes[s])
                akey = (amidi, style_n)
                if akey not in arp_cache:
                    arp_cache[akey] = synth_arp(
                        note_hz(amidi),
                        sec=step_sec * 1.15,
                        style=style_n,
                        cutoff_start=1450.0 if style_n == 'ebm' else 1900.0,
                        cutoff_end=260.0,
                        decay_s=0.052,
                        fm_ratio=2.0,
                        fm_index=2.0,
                        res=2.0,
                        drive_amt=1.65,
                        seed=400 + amidi,
                    )
                arp_buf.put(first + s, arp_cache[akey], gain=(0.0, 0.16, 0.22)[cycle], pan_pos=0.36 if s % 4 == 0 else -0.36)

        # 6. Tight Cold Industrial 4-on-the-Floor Kick + Crisp Snare + Printing Press Percussion
        k_steps = [0, 4, 8, 12]
        if bar % 4 == 3:
            k_steps.append(14)  # Mechanical turnaround double-step
        for s in k_steps:
            kick_buf.put(first + s, kit['kick_n0'] if s % 4 == 0 else kit['kick_n1'], gain=0.92 if s % 4 == 0 else 0.66)
            kick_steps.append(first + s)

        # Crisp cold industrial snare on 2 & 4
        for s in (4, 12):
            if m8 == 7 and cycle == 2 and s == 12:
                continue  # Brief breath for iron fill back to Bar 0
            snare_buf.put(first + s, kit['snare_n0'] if (bar + s) % 2 == 0 else kit['snare_n1'], gain=0.68)

        # Signature German Weimar Printing Press & Iron Latch Ostinato
        # Tightly syncopated mechanical clanks that never clutter the groove
        perc_buf.put(first + 2, kit['press_a'], gain=0.22 + 0.05 * cycle, pan_pos=-0.42)
        perc_buf.put(first + 10, kit['press_b'], gain=0.20 + 0.05 * cycle, pan_pos=0.42)
        if cycle >= 1:
            perc_buf.put(first + 6, kit['shut_a'], gain=0.17 + 0.03 * cycle, pan_pos=0.32)
            perc_buf.put(first + 14, kit['press_hi'], gain=0.16 + 0.03 * cycle, pan_pos=-0.34)
        if cycle == 2 and m8 in (4, 5, 6):
            perc_buf.put(first + 0, kit['iron_anvil'], gain=0.24, pan_pos=-0.22)
        if m8 == 0:
            # Deep vault iron resonance marking each 8-bar monument
            perc_buf.put(first + 0, kit['iron_boom'], gain=0.32, pan_pos=0.0)

        # Tight mechanical fills at Bar 7, 15, 23
        if m8 == 7:
            perc_buf.put(first + 14, kit['shut_a'], gain=0.30, pan_pos=-0.28)
            perc_buf.put(first + 15, kit['door_slam'], gain=0.28, pan_pos=0.28)
            if cycle == 2:
                snare_buf.put(first + 12, kit['tom_mid'], gain=0.52, pan_pos=-0.20)
                snare_buf.put(first + 14, kit['tom_lo'], gain=0.60, pan_pos=0.20)

        # Crisp cold industrial hi-hats (clean 16th groove, dark metallic precision)
        for s in range(16):
            if s % 4 == 2:
                hats_buf.put(first + s, kit[f'hat_op_{(bar + s) % 4}'], gain=0.28 + 0.03 * cycle, pan_pos=0.26)
            hat_v = (0.90, 0.40, 0.65, 0.48)[s % 4]
            hats_buf.put(first + s, kit[f'hat_cl_{(bar + s) % 4}'], gain=0.21 * hat_v, pan_pos=-0.24)

    # Subtle dark suction into Bar 16 and Bar 0
    perc_buf.put(15 * 16 + 8, _make_riser(0.5, seed=811, hi_end=3400.0), gain=0.16, pan_pos=0.0)
    perc_buf.put(23 * 16 + 8, _make_riser(0.5, seed=812, hi_end=3800.0), gain=0.20, pan_pos=0.0)

    # --- Mixing & Frequency Carving (Crystal Clear Strategy Space + Unstoppable EBM Groove) ---
    sc_bass = sidechain_duck(GRID, kick_steps, depth=0.66, release_s=0.125, hold_s=0.015)
    sc_pads = sidechain_duck(GRID, kick_steps, depth=0.42, release_s=0.15, hold_s=0.014)

    # EBM Bass: rock-solid mono sub below 170 Hz + slight dark stereo sheen above 170 Hz
    bass_pumped = bass_buf.x * sc_bass
    bass_lo = round_eq(bass_pumped.mean(axis=1), ('low', 175.0))
    bass_hi = stereo_chorus(
        round_eq(bass_pumped.mean(axis=1), ('high', 175.0), ('low', 3400.0), ('peak', 950.0, 1.1, 2.2)),
        depth_ms=2.2, rate_hz=0.24, wet=0.38, seed=21,
    )
    bass_bus = np.stack([bass_lo, bass_lo], axis=1) + bass_hi * 0.86

    sub_bus = round_eq(sub_buf.x * sc_bass, ('high', 30.0), ('low', 115.0))

    # Organ & Strings: carved out below 115 Hz and dipped slightly at 260 Hz so EBM bass slices clean
    harm_raw = (
        round_eq(organ_buf.x, ('high', 115.0), ('peak', 260.0, 1.1, -2.5), ('low', 2800.0))
        + round_eq(strings_buf.x, ('high', 145.0), ('peak', 280.0, 1.2, -2.2), ('low', 3200.0))
    )
    harm_bus = dark_hall(stereo_widen(harm_raw * sc_pads, width=1.18, above_hz=220.0), wet=0.32, t60=2.3, low=150.0, high=2400.0, seed=51)

    # Cold EBM Arp with circular dark ping-pong tape delay
    arp_bus = dark_tape_delay(
        round_eq(arp_buf.x, ('high', 260.0), ('low', 3800.0)),
        GRID, delay_steps=3.0, feedback=0.40, wet=0.36, cutoff=1750.0, ping_pong=True,
    ) * sc_pads

    # Drums & Industrial Press Bus (crisp dark metallic bite preserved, non-harsh)
    perc_wet = dark_hall(round_eq(perc_buf.x, ('high', 160.0), ('low', 9400.0)), wet=0.22, t60=1.25, low=240.0, high=4000.0, seed=53)
    drums_bus = (
        round_eq(kick_buf.x, ('high', 32.0), ('low', 7600.0), ('peak', 3100.0, 1.2, 2.0)) * 1.00
        + round_eq(snare_buf.x, ('high', 105.0), ('low', 9800.0), ('peak', 5500.0, 1.1, 1.6)) * 0.94
        + perc_wet * 0.94
        + round_eq(hats_buf.x, ('high', 3000.0), ('low', 10600.0)) * 1.02
    )
    drums_bus = around(drums_bus, lambda y: squash(drive(y, 1.18), threshold=0.46, ratio=2.6, attack=0.008, release=0.09), lead=1.5)

    full = bass_bus * 1.00 + sub_bus * 0.56 + harm_bus * 0.90 + arp_bus * 0.84 + drums_bus * 1.10

    # Master Normal: exact EBU R128 = -15.5 LUFS (synth_lib integrated_lufs is BS.1770-4!), dark crisp balance
    return master_track(
        full,
        target_lufs=-15.5,
        balance=(-3.9, -4.9, -5.9, -9.4, -14.4),
        low_cut=30.0,
        high_cut=11400.0,
        peak_db=-1.2,
        mono_below_hz=135.0,
        glue=True,
    )


# ---------------------------------------------------------------------------
# TRACK 2: GERMANY CLIMAX (Crisis > 75%, target -12.0 LUFS — +3.5 dB LOUDER!)
# ---------------------------------------------------------------------------


def compose_climax(kit: Dict[str, np.ndarray]) -> np.ndarray:
    """Full Iron-Curtain Fury! Phase-locked 112.5 BPM / 24 bars / exact same 8-bar progression:
      - Overdriven octave-doubled Moog EBM bass wall
      - Thunderous 4-on-the-floor kick + subterranean rumble + massive 80s gated concrete snare
        + relentless Weimar printing-press / anvil strikes + orchestral timpani & war toms
      - Huge 7-voice Wagnerian Oberheim brass + full-stop cathedral organ roaring together
      - Razor-sharp Brigador Killers cold FM arpeggio torrent
      - Soaring, passionate dark heroic synth/brass melody (Act 1 -> Bar 8 Apex -> Act 3 Finale)
      - Haunting low brass roar & detuned Phrygian crisis sirens across Bars 16-23!
    """
    bass_buf = Loop(GRID)
    sub_buf = Loop(GRID)
    organ_buf = Loop(GRID)
    brass_buf = Loop(GRID)
    strings_buf = Loop(GRID)
    arp_buf = Loop(GRID)
    lead_buf = Loop(GRID)
    siren_buf = Loop(GRID)
    kick_buf = Loop(GRID)
    snare_buf = Loop(GRID)
    perc_buf = Loop(GRID)
    timp_buf = Loop(GRID)
    hats_buf = Loop(GRID)

    # Full-power roaring EBM accent velocity (every 16th drives like heavy armor)
    ebm_vel = (0.96, 0.78, 1.00, 0.84,  0.94, 0.76, 1.00, 0.82,  0.96, 0.78, 1.00, 0.86,  0.96, 0.84, 1.00, 0.90)

    bass_cache: Dict[Tuple[int, int], np.ndarray] = {}
    arp_cache: Dict[Tuple[int, str], np.ndarray] = {}
    organ_cache: Dict[int, np.ndarray] = {}
    brass_cache: Dict[int, np.ndarray] = {}
    stab_cache: Dict[int, np.ndarray] = {}
    str_cache: Dict[int, np.ndarray] = {}
    sub_cache: Dict[str, np.ndarray] = {}

    kick_steps: List[int] = []
    step_sec = GRID.step_sec
    bar_sec = GRID.bar_sec

    for bar in range(GRID.bars):
        m8 = bar % 8
        cycle = bar // 8  # 0: Iron Onslaught | 1: Wagnerian Apex (Bar 8 Drop!) | 2: Siren & Iron Finale
        ch = PROGRESSION_8BAR[m8]
        base_midi = note_midi(str(ch['bass_root']))
        first = bar * 16

        # 1. Overdriven Octave-Doubled Moog EBM Bass Wall (Relentless 16th-Note Torrent)
        ebm_semi: Sequence[int] = ch['ebm_semi']  # type: ignore[assignment]
        for s in range(16):
            midi_n = base_midi + ebm_semi[s]
            vel = ebm_vel[s]
            v_b = 1 if vel >= 0.92 else 0
            ckey = (midi_n, v_b)
            if ckey not in bass_cache:
                c_start = 2450.0 if v_b == 1 else 1950.0
                c_end = 285.0
                bass_cache[ckey] = moog_bass(
                    note_hz(midi_n),
                    sec=step_sec * 0.96,
                    cutoff_start=c_start,
                    cutoff_end=c_end,
                    decay_s=0.056 + 0.022 * vel,
                    res=2.55,
                    drive_amt=3.35,
                    sub_mix=0.72 if ebm_semi[s] == 0 else 0.45,
                    pw=0.34,
                    octave_double=True,  # Colossal octave-doubled growl!
                    seed=150 + midi_n,
                )
            bass_buf.put(first + s, bass_cache[ckey], gain=0.50 * vel * (0.96 + 0.05 * cycle), pan_pos=0.0)

        # 2. Colossal Sub Pedal Wall
        sub_name = str(ch['sub_note'])
        if sub_name not in sub_cache:
            sub_cache[sub_name] = sub_pedal(note_hz(sub_name), bar_sec * 1.08, swell_s=0.09, drive_amt=1.85, harmonic_grit=0.28, seed=80 + note_midi(sub_name))
        sub_buf.put(first, sub_cache[sub_name], gain=0.46, pan_pos=0.0)

        # 3. Full-Stop Roaring Cathedral Pipe Organ (cached per chord)
        if m8 not in organ_cache:
            organ_cache[m8] = dark_organ(
                chord_hz(ch['organ']),  # type: ignore[arg-type]
                sec=bar_sec * 1.12,
                stops=(0.5, 1.0, 2.0, 3.0, 4.0),
                stop_gains=(0.75, 1.0, 0.64, 0.36, 0.24),
                cutoff=2650.0,
                swell_s=0.09,
                reed_bite=0.28,  # Full-organ brassy reed grandeur
                wind_noise=0.03,
                drive_amt=1.82,
                seed=260 + m8 * 7,
            )
        organ_buf.put(first, organ_cache[m8], gain=(0.64, 0.72, 0.75)[cycle])

        # 4. Huge 5-Voice Detuned Wagnerian Oberheim Brass Wall (cached per chord) + Fanfare Stabs
        if m8 not in brass_cache:
            brass_cache[m8] = oberheim_brass(
                chord_hz(ch['brass']),  # type: ignore[arg-type]
                sec=bar_sec * 1.14,
                cut_lo=280.0,
                cut_hi=2550.0,
                swell_s=0.20 if m8 in (0, 4, 6) else 0.30,
                res=1.55,
                drive_amt=2.60,
                detune=0.0085,
                voices=5,
                stereo_width=0.95,
                seed=340 + m8 * 13,
            )
        brass_buf.put(first, brass_cache[m8], gain=(0.74, 0.86, 0.84)[cycle])

        # Heavy Wagnerian Brass Stabs on dramatic structural accents (downbeat + off-beat iron punch)
        if m8 in (0, 2, 4, 5, 6):
            if m8 not in stab_cache:
                stab_cache[m8] = oberheim_brass(
                    chord_hz(ch['brass']),  # type: ignore[arg-type]
                    sec=GRID.steps_to_sec(3.2),
                    cut_lo=420.0,
                    cut_hi=2900.0,
                    swell_s=0.045,
                    release_s=0.14,
                    res=1.65,
                    drive_amt=2.85,
                    detune=0.009,
                    voices=5,
                    stereo_width=0.96,
                    seed=390 + m8,
                )
            brass_buf.put(first + 0, stab_cache[m8], gain=0.46 if cycle == 0 else 0.54)
            if m8 in (5, 6):
                # Urgent double-hit brass stab on beat 3.5 for crisis urgency!
                brass_buf.put(first + 10, stab_cache[m8], gain=0.40)

        # 5. Sweeping High-Urgency Dark Cello/Viola Ensemble (cached per chord)
        if m8 not in str_cache:
            str_cache[m8] = dark_strings(
                chord_hz(ch['strings']),  # type: ignore[arg-type]
                sec=bar_sec * 1.12,
                swell_s=0.22,
                vibrato_hz=5.6,
                vibrato_cents=16.0,
                brightness=0.76,
                seed=420 + m8 * 11,
            )
        strings_buf.put(first, str_cache[m8], gain=(0.48, 0.54, 0.54)[cycle])

        # 6. Razor-Sharp Brigador Killers Cold FM Arpeggio Torrent (Full 16th-Note Cascade!)
        arp_notes: Sequence[str] = ch['arp_notes']  # type: ignore[assignment]
        for s in range(16):
            amidi = note_midi(arp_notes[s])
            style_a = 'fm_cold' if (s % 2 == 0 or cycle >= 1) else 'ebm'
            akey = (amidi, style_a)
            if akey not in arp_cache:
                arp_cache[akey] = synth_arp(
                    note_hz(amidi),
                    sec=step_sec * 1.12,
                    style=style_a,
                    cutoff_start=2900.0 if style_a == 'fm_cold' else 2450.0,
                    cutoff_end=420.0,
                    decay_s=0.056,
                    fm_ratio=2.0,
                    fm_index=2.95,
                    res=2.3,
                    drive_amt=2.05,
                    seed=500 + amidi + (1 if style_a == 'ebm' else 0),
                )
            accent = 1.00 if s % 4 == 0 else (0.86 if s % 4 == 2 else 0.68)
            pan_a = -0.58 if s % 2 == 0 else 0.58
            arp_buf.put(first + s, arp_cache[akey], gain=(0.24, 0.31, 0.28)[cycle] * accent, pan_pos=pan_a)

        # 7. Thunderous 4-on-the-Floor Kick + Colossal 80s Gated Concrete Snare + Weimar Iron Anvil Fury
        is_end_cycle = m8 == 7
        k_steps = [0, 4, 8, 12]
        if bar % 2 == 1 and not is_end_cycle:
            k_steps.append(14)  # Driving industrial double-kick
        if cycle >= 1 and m8 in (2, 5, 6):
            k_steps.append(6)   # Aggressive armored off-beat kick
        if is_end_cycle:
            k_steps = [0, 4, 8, 10, 12] if cycle < 2 else [0, 4, 8, 10]

        for s in k_steps:
            kick_buf.put(first + s, kit['kick_c0'] if s % 4 == 0 else kit['kick_c1'], gain=1.06 if s % 4 == 0 else 0.84)
            kick_steps.append(first + s)

        # Colossal 80s Gated Concrete Snare on 2 & 4
        for s in (4, 12):
            if is_end_cycle and s == 12 and cycle >= 1:
                continue
            snare_buf.put(first + s, kit[f'snare_c{(bar + s) % 3}'], gain=0.94)

        # Relentless Weimar Printing-Press / Anvil / Iron Shut Percussion
        # Layered stereo machine hammer pattern — unmistakable industrial urgency!
        press_pattern = (
            (2, 'press_a', 0.34, -0.48),
            (6, 'shut_a', 0.32, 0.46),
            (10, 'press_b', 0.36, -0.46),
            (14, 'press_hi', 0.32, 0.50),
        )
        for s_p, k_name, g_p, pan_p in press_pattern:
            perc_buf.put(first + s_p, kit[k_name], gain=g_p * (1.0 + 0.12 * cycle), pan_pos=pan_p)

        # Heavy iron anvil crashes on bar accents and off-beats
        if m8 in (0, 2, 4, 6):
            perc_buf.put(first + 0, kit['iron_anvil'], gain=0.40, pan_pos=-0.34 if m8 % 4 == 0 else 0.34)
        if m8 in (1, 3, 5, 7) or cycle >= 1:
            perc_buf.put(first + 12, kit['iron_clang'], gain=0.34, pan_pos=0.40 if bar % 2 == 0 else -0.40)
        if cycle >= 1 and not is_end_cycle:
            # Extra double-time metallic bolts & printing press chatter
            perc_buf.put(first + 3, kit['bolt'], gain=0.26, pan_pos=-0.56)
            perc_buf.put(first + 11, kit['latch'], gain=0.26, pan_pos=0.56)
            perc_buf.put(first + 15, kit['shut_hi'], gain=0.28, pan_pos=0.42)

        # Monumental Orchestral Timpani hits on key chord landings + Bar 0 / 8 / 16 iron impacts!
        timp_key = f'timp_{ch["timpani"]}'
        if m8 in (0, 2, 4, 6):
            timp_buf.put(first + 0, kit[timp_key], gain=0.66 if m8 == 0 else 0.50)
        if m8 == 0:
            # Colossal iron vault boom marking every 8-bar structural hammer (incl. Bar 8 Transition Drop!)
            perc_buf.put(first + 0, kit['iron_boom'], gain=0.54, pan_pos=0.0)
            perc_buf.put(first + 0, kit['door_slam'], gain=0.44, pan_pos=0.0)

        # Thunderous Industrial War-Tom + Timpani Fills on Bar 7, 15, 23
        if is_end_cycle:
            if cycle == 0:
                snare_buf.put(first + 10, kit['tom_hi'], gain=0.72, pan_pos=-0.35)
                snare_buf.put(first + 13, kit['tom_mid'], gain=0.80, pan_pos=0.0)
                snare_buf.put(first + 14, kit['tom_lo'], gain=0.88, pan_pos=0.32)
                snare_buf.put(first + 15, kit['tom_lo'], gain=0.92, pan_pos=0.44)
                timp_buf.put(first + 14, kit['timp_Eb2'], gain=0.62)
                timp_buf.put(first + 15, kit['timp_D2'], gain=0.70)
            else:
                # Full-fury 80s gated war-tom + snare + anvil cascade into Bar 16 & Bar 0!
                snare_buf.put(first + 10, kit['snare_c1'], gain=0.84)
                snare_buf.put(first + 11, kit['tom_hi'], gain=0.78, pan_pos=-0.42)
                snare_buf.put(first + 12, kit['tom_hi'], gain=0.84, pan_pos=-0.22)
                snare_buf.put(first + 13, kit['tom_mid'], gain=0.90, pan_pos=0.05)
                snare_buf.put(first + 14, kit['tom_lo'], gain=0.96, pan_pos=0.30)
                snare_buf.put(first + 15, kit['tom_lo'], gain=1.00, pan_pos=0.48)
                perc_buf.put(first + 14, kit['iron_anvil'], gain=0.44, pan_pos=-0.35)
                perc_buf.put(first + 15, kit['door_slam'], gain=0.48, pan_pos=0.35)
                timp_buf.put(first + 12, kit['timp_A1'], gain=0.62)
                timp_buf.put(first + 14, kit['timp_Eb2'], gain=0.70)
                timp_buf.put(first + 15, kit['timp_D2'], gain=0.76)

        # Driving Dark Hi-Hats (aggressive 16th propulsion + crisp dark metallic air)
        for s in range(16):
            if s % 4 == 2 and not (is_end_cycle and s >= 12):
                hats_buf.put(first + s, kit[f'hat_op_{(bar + s) % 4}'], gain=0.36, pan_pos=0.30)
            hv = (0.96, 0.50, 0.74, 0.58)[s % 4]
            hats_buf.put(first + s, kit[f'hat_cl_{(bar + s) % 4}'], gain=0.24 * hv, pan_pos=-0.28)

    # 8. Towering Dual-Octave Wagnerian Brass-Synth Heroic Counter-Melody (massive, wide, zero thin buzz!)
    lead_cache: Dict[Tuple[str, str | None, float, bool], np.ndarray] = {}
    for idx_m, (bar, step_in, dur_st, n_name, glide_n, g_scale) in enumerate(CLIMAX_MELODY):
        cycle = bar // 8
        is_apex = cycle == 1 or g_scale >= 1.14
        lkey = (n_name, glide_n, dur_st, is_apex)
        if lkey not in lead_cache:
            f_note = note_hz(n_name)
            f_glide = note_hz(glide_n) if glide_n is not None else None
            dur_s = GRID.steps_to_sec(dur_st + 0.16)
            # Layer A: Wide dual-octave Oberheim dark horn/brass lead (massive cinematic grandeur!)
            brass_solo = oberheim_brass(
                [f_note * 0.5, f_note],
                sec=dur_s,
                cut_lo=340.0,
                cut_hi=2350.0 if is_apex else 1950.0,
                swell_s=0.055,
                release_s=min(0.11, dur_s * 0.25),
                res=1.35,
                drive_amt=2.35,
                detune=0.0075,
                voices=5,
                stereo_width=0.72,
                seed=700 + idx_m,
            )
            # Layer B: Cutting dark analog Moog-style heroic saw core (low FM, rock-solid sub-octave, tight vibrato)
            analog_core = synth_lead(
                f_note,
                sec=dur_s,
                style='heroic',
                cutoff_start=2350.0 if is_apex else 2000.0,
                cutoff_end=1050.0 if is_apex else 920.0,
                glide_from=f_glide,
                vibrato_hz=4.8,
                vibrato_cents=6.0,
                vibrato_delay=0.24,
                fm_amt=0.45,
                drive_amt=2.15,
                sub_oct=0.52,
                seed=900 + idx_m,
            )
            lead_cache[lkey] = brass_solo * 0.62 + analog_core * 0.54
        lead_buf.put(bar * 16 + step_in, lead_cache[lkey], gain=0.48 * g_scale)

    # 9. Haunting Low Brass Roar & Detuned Phrygian Crisis Sirens in Bars 16-23 (controlled dark cavernous depth!)
    siren_specs = [
        (16, 2.15, 'A3',  'Bb3', -0.68, 0.36),  # D minor b6 dread wail
        (18, 2.15, 'Bb3', 'C4',   0.68, 0.38),  # Escalating alarm
        (20, 2.15, 'A3',  'Bb3', -0.68, 0.40),  # Dominant siren lock
        (22, 2.05, 'Eb4', 'D4',   0.66, 0.42),  # Phrygian b2 collapse descent back to D!
    ]
    for s_bar, s_bars_dur, n_lo, n_hi, s_pan, s_gain in siren_specs:
        s_sig = crisis_siren(
            note_hz(n_lo),
            note_hz(n_hi),
            sec=GRID.bars_to_sec(s_bars_dur),
            cycles=1.0,
            drive_amt=2.15,
            cutoff=1420.0,
            seed=1100 + s_bar,
        )
        siren_buf.put(s_bar * 16, s_sig, gain=s_gain, pan_pos=s_pan)

    # Colossal low Wagnerian brass-foghorn roars anchoring Bars 16, 20, 22
    for horn_bar, horn_notes in ((16, ('D1', 'D2', 'A2')), (20, ('A1', 'E2', 'A2')), (22, ('Eb1', 'Eb2', 'Bb2'))):
        h_sig = oberheim_brass(
            chord_hz(horn_notes),
            sec=GRID.bars_to_sec(1.85),
            cut_lo=150.0,
            cut_hi=1120.0,
            swell_s=0.14,
            res=1.30,
            drive_amt=2.85,
            detune=0.010,
            voices=5,
            stereo_width=0.78,
            seed=1200 + horn_bar,
        )
        siren_buf.put(horn_bar * 16, h_sig, gain=0.40)

    # Dark industrial risers pushing into Bar 8 (Act 2), Bar 16 (Siren Act 3), and Bar 0 (Loop)
    siren_buf.put(7 * 16 + 4, _make_riser(0.75, seed=821, hi_end=5000.0), gain=0.22, pan_pos=0.0)
    siren_buf.put(15 * 16 + 4, _make_riser(0.75, seed=822, hi_end=5400.0), gain=0.24, pan_pos=0.0)
    siren_buf.put(23 * 16 + 4, _make_riser(0.75, seed=823, hi_end=5800.0), gain=0.26, pan_pos=0.0)

    # --- Mixing, Sidechain Pumping & Monumental Separation ---
    sc_bass = sidechain_duck(GRID, kick_steps, depth=0.72, release_s=0.12, hold_s=0.016)
    sc_wall = sidechain_duck(GRID, kick_steps, depth=0.58, release_s=0.14, hold_s=0.016)
    sc_lead = sidechain_duck(GRID, kick_steps, depth=0.34, release_s=0.11, hold_s=0.012)

    # 1. Roaring Octave-Doubled Moog EBM Bass Wall (mono sub < 165 Hz, ferocious wide midrange growl)
    bass_pumped = bass_buf.x * sc_bass
    bass_lo = round_eq(bass_pumped.mean(axis=1), ('low', 165.0))
    bass_hi = stereo_chorus(
        round_eq(bass_pumped.mean(axis=1), ('high', 165.0), ('low', 4600.0), ('peak', 1200.0, 1.1, 3.2)),
        depth_ms=2.8, rate_hz=0.28, wet=0.44, seed=31,
    )
    bass_bus = np.stack([bass_lo, bass_lo], axis=1) + bass_hi * 0.98

    sub_bus = round_eq(sub_buf.x * sc_bass, ('high', 29.0), ('low', 115.0))

    # 2. Wagnerian Brass + Full-Stop Cathedral Organ + Urgent Strings Wall
    wall_raw = (
        round_eq(organ_buf.x, ('high', 125.0), ('peak', 250.0, 1.1, -3.0), ('low', 3900.0)) * 0.84
        + round_eq(brass_buf.x, ('high', 110.0), ('peak', 240.0, 1.1, -2.8), ('peak', 1200.0, 1.0, 1.5), ('low', 4600.0)) * 1.00
        + round_eq(strings_buf.x, ('high', 165.0), ('peak', 280.0, 1.2, -2.6), ('low', 3800.0)) * 0.66
    )
    wall_bus = dark_hall(
        stereo_widen(wall_raw * sc_wall, width=1.30, above_hz=210.0),
        wet=0.28, t60=2.30, low=175.0, high=2900.0, seed=61,
    )

    # 3. Cold FM Arpeggio Torrent with Wide Ping-Pong Tape Delay (shimmering cold steel above 300 Hz!)
    arp_bus = dark_tape_delay(
        round_eq(arp_buf.x, ('high', 300.0), ('low', 5800.0), ('peak', 2350.0, 1.1, 2.2)),
        GRID, delay_steps=3.0, feedback=0.42, wet=0.38, cutoff=2550.0, ping_pong=True,
    ) * sc_wall

    # 4. Towering Wagnerian Brass-Synth Counter-Melody (thick cinematic core, recessed naturally into cathedral hall)
    lead_shaped = round_eq(
        lead_buf.x,
        ('high', 175.0),
        ('peak', 720.0, 0.9, 1.8),
        ('peak', 2350.0, 1.2, -2.2),
        ('low', 5200.0),
    )
    lead_delayed = dark_tape_delay(lead_shaped, GRID, delay_steps=3.0, feedback=0.30, wet=0.24, cutoff=2100.0, ping_pong=True)
    lead_bus = dark_hall(lead_delayed * sc_lead, wet=0.32, t60=2.25, low=200.0, high=3200.0, seed=63)

    # 5. Haunting Crisis Sirens & Low Brass Roars (Bars 16-23, cavernous depth behind lead)
    siren_bus = dark_hall(
        round_eq(siren_buf.x, ('high', 120.0), ('low', 2400.0)) * sc_wall,
        wet=0.40, t60=2.6, low=170.0, high=2100.0, seed=65,
    )

    # 6. Thunderous Kick + Subterranean Rumble + Colossal Gated Snare + Weimar Anvil/Press Percussion
    kick_rumble = around(
        kick_buf.x,
        lambda y: eq(convolve(y.mean(axis=1), room_impulse(39, 0.95, 1.15))[:len(y)], ('low', 110.0), ('low', 155.0), ('high', 34.0)),
        lead=1.2,
    )
    kick_rumble = drive(kick_rumble / max(1e-6, np.abs(kick_rumble).max()), 2.2) * sidechain_duck(GRID, kick_steps, depth=0.94, release_s=0.14, hold_s=0.020)

    perc_wet = dark_hall(round_eq(perc_buf.x, ('high', 155.0), ('low', 9800.0), ('peak', 3100.0, 1.1, 2.0), ('peak', 6000.0, 1.1, 1.8)), wet=0.26, t60=1.40, low=230.0, high=4800.0, seed=67)
    drums_bus = (
        round_eq(kick_buf.x, ('high', 30.0), ('low', 8000.0), ('peak', 55.0, 1.0, 1.5), ('peak', 3100.0, 1.2, 2.2)) * 1.20
        + kick_rumble * 0.26
        + round_eq(snare_buf.x, ('high', 95.0), ('low', 10000.0), ('peak', 1700.0, 1.0, 1.8), ('peak', 5800.0, 1.1, 2.0)) * 1.20
        + round_eq(timp_buf.x, ('high', 38.0), ('low', 2400.0)) * 0.82
        + perc_wet * 1.08
        + round_eq(hats_buf.x, ('high', 3000.0), ('low', 10800.0)) * 1.12
    )
    drums_bus = around(drums_bus, lambda y: squash(drive(y, 1.32), threshold=0.42, ratio=3.1, attack=0.008, release=0.095), lead=1.5)

    # Final Climax Sum (drums & EBM bass punch right through the colossal Wagnerian brass wall!)
    full = (
        bass_bus * 1.14
        + sub_bus * 0.50
        + wall_bus * 0.90
        + arp_bus * 0.96
        + lead_bus * 0.88
        + siren_bus * 0.72
        + drums_bus * 1.28
    )

    # Master Climax: exact EBU R128 = -12.0 LUFS (+3.5 LU over Normal!), massive punch + dark metallic air!
    return master_track(
        full,
        target_lufs=-12.0,
        balance=(-3.9, -4.7, -5.3, -7.8, -12.6),
        low_cut=29.0,
        high_cut=11400.0,
        peak_db=-1.1,
        mono_below_hz=135.0,
        glue=True,
    )


# ---------------------------------------------------------------------------
# Main Render, Export & Silent Quantitative Self-Check
# ---------------------------------------------------------------------------


def _measure_ebur128(path: str) -> Tuple[float, float]:
    """Measure true ITU-R BS.1770-4 EBU R128 Integrated LUFS and True Peak dBTP via FFmpeg."""
    out = subprocess.run(
        [FFMPEG, '-hide_banner', '-nostats', '-i', path, '-filter_complex', 'ebur128=peak=true', '-f', 'null', '-'],
        capture_output=True, text=True, check=True,
    ).stderr
    i_vals = re.findall(r'I:\s*([-\d.]+)\s*LUFS', out)
    tp_vals = re.findall(r'Peak:\s*([-\d.]+)\s*dBFS', out)
    return (float(i_vals[-1]) if i_vals else 0.0, float(tp_vals[-1]) if tp_vals else 0.0)


def main() -> None:
    t0 = time.perf_counter()
    print(
        f'=== EKON GERMANY COMPOSER | {GRID.bpm} BPM | {GRID.bars} bars '
        f'({GRID.total_sec:.4f}s, {GRID.total_samples} smp, pad={GRID.pad}) ===',
        flush=True,
    )

    kit = _build_perc_kit()
    print(f'  [kit] ready ({time.perf_counter() - t0:.2f}s)', flush=True)

    t1 = time.perf_counter()
    normal = compose_normal(kit)
    print(f'  [normal] synthesized & mastered ({time.perf_counter() - t1:.2f}s)', flush=True)

    t2 = time.perf_counter()
    climax = compose_climax(kit)
    print(f'  [climax] synthesized & mastered ({time.perf_counter() - t2:.2f}s)', flush=True)

    t3 = time.perf_counter()
    transition = render_transition_demo(
        normal,
        climax,
        GRID,
        normal_bars=8,
        climax_bars=10,
        tail_bars=4,
        root_hz=D1_HZ,
        seed=1923,  # 1923 Rentenmark stabilization year
    )
    print(f'  [transition] rendered ({time.perf_counter() - t3:.2f}s)', flush=True)

    # Exact required file paths
    wav_normal = os.path.join(WAV_ARCHIVE_DIR, '04_德国_普通_Germany_Normal.wav')
    wav_climax = os.path.join(WAV_ARCHIVE_DIR, '05_德国_高潮_Germany_Climax.wav')
    wav_trans = os.path.join(WAV_ARCHIVE_DIR, '06_德国_普通转高潮衔接试听_Germany_Transition.wav')
    mp3_normal = os.path.join(MP3_TRACKS_DIR, 'germany_normal.mp3')
    mp3_climax = os.path.join(MP3_TRACKS_DIR, 'germany_climax.mp3')

    info_n = export_track_pair(normal, wav_normal, mp3_normal, GRID.pad, kbps=160)
    info_c = export_track_pair(climax, wav_climax, mp3_climax, GRID.pad, kbps=160)
    write_wav(wav_trans, transition)

    print(f'  [export] normal: WAV {info_n["wav_kb"]} KB, MP3 {info_n["mp3_kb"]} KB', flush=True)
    print(f'  [export] climax: WAV {info_c["wav_kb"]} KB, MP3 {info_c["mp3_kb"]} KB', flush=True)
    print(f'  [export] transition: WAV {os.path.getsize(wav_trans) / 1024.0:.1f} KB', flush=True)

    # Silent objective QA report (reads back exported WAVs directly + FFmpeg EBU R128)
    qa_n = analyze_audio(wav_normal, GRID)
    qa_c = analyze_audio(wav_climax, GRID)
    qa_t = analyze_audio(wav_trans, GRID)
    ebu_n, tp_n = _measure_ebur128(wav_normal)
    ebu_c, tp_c = _measure_ebur128(wav_climax)
    ebu_t, tp_t = _measure_ebur128(wav_trans)
    delta_lufs = float(qa_c['lufs']) - float(qa_n['lufs'])
    delta_ebu = ebu_c - ebu_n

    print('\n--- SILENT OBJECTIVE QA ---', flush=True)
    print(format_analysis(qa_n, 'GERMANY_NORMAL'), flush=True)
    print(format_analysis(qa_c, 'GERMANY_CLIMAX'), flush=True)
    print(format_analysis(qa_t, 'GERMANY_TRANS '), flush=True)
    print(f'  EBU R128 (FFmpeg): Normal={ebu_n:.1f} LUFS (TP {tp_n:.1f} dBTP) | Climax={ebu_c:.1f} LUFS (TP {tp_c:.1f} dBTP) | Trans={ebu_t:.1f} LUFS (TP {tp_t:.1f} dBTP)', flush=True)
    print(f'  Normal -> Climax delta: synth_lib {delta_lufs:+.2f} dB | EBU R128 {delta_ebu:+.2f} LU (target ~ +3.5 dB)', flush=True)
    print(f'  Normal bar LUFS: {qa_n.get("bar_lufs")}', flush=True)
    print(f'  Climax bar LUFS: {qa_c.get("bar_lufs")}', flush=True)
    print(f'  Total runtime: {time.perf_counter() - t0:.2f}s', flush=True)


if __name__ == '__main__':
    main()
