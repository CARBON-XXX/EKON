"""EKON — Argentina BGM Composer (`compose_argentina.py`, v3).

Historical theme: Argentina (1946–2002 monetary crises, sovereign debt, currency board collapse).
Musical identity: Buckshot Roulette x Brigador dark electronic synth infused with
unmistakable Dark Cyberpunk Tango 3-3-2 habanera/milonga syncopation (steps 0, 3, 6, 8, 11, 14)
in C Minor / C Harmonic Minor.

Grid:
  - 110.25 BPM, 24 bars (52.2449s exact seamless loop)
  - step = 6000 samples, beat = 24000 samples, bar = 96000 samples, pad = 24000 samples @ 44.1 kHz
  - Normal (Crisis <= 75%): target -15.5 LUFS (EBU R128), crisp dark tango-industrial pulse & moody reed/cello
  - Climax (Crisis >  75%): target -12.0 LUFS (EBU R128, +3.5 LU louder), roaring 16th Moog wall, colossal
    80s gated concrete snare, massive Oberheim epic brass, monumental brass-layered dark tango lead &
    ominous low brass swells in bars 16-23
  - Both share exact tempo, bar count, and bar-by-bar chord grid for phase-locked live switching!

Outputs:
  - /Users/zzn/Desktop/经济小组作业/游戏设计/BGM配乐小样/01_阿根廷_普通_Argentina_Normal.wav
  - /Users/zzn/Desktop/经济小组作业/游戏设计/BGM配乐小样/02_阿根廷_高潮_Argentina_Climax.wav
  - /Users/zzn/Desktop/经济小组作业/游戏设计/BGM配乐小样/03_阿根廷_普通转高潮衔接试听_Argentina_Transition.wav
  - /Users/zzn/Desktop/经济小组作业/游戏设计/game/public/assets/audio/music/tracks/argentina_normal.mp3
  - /Users/zzn/Desktop/经济小组作业/游戏设计/game/public/assets/audio/music/tracks/argentina_climax.mp3

ABSOLUTE RULE: 100% silent file rendering & silent inspection. Never play audio out loud.
"""

from __future__ import annotations

import os
import subprocess
import sys
import time
from dataclasses import dataclass

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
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
    chord_hz,
    crisis_siren,
    dark_hall,
    dark_hat,
    dark_organ,
    dark_strings,
    dark_tape_delay,
    export_track_pair,
    format_analysis,
    gated_snare,
    industrial_kick,
    industrial_perc,
    master_track,
    moog_bass,
    note_hz,
    oberheim_brass,
    render_transition_demo,
    round_eq,
    sidechain_duck,
    squash,
    stereo_chorus,
    stereo_widen,
    sub_pedal,
    synth_arp,
    synth_lead,
    timpani_hit,
    war_tom,
    write_wav,
)

GRID: TrackGrid = TRACK_GRIDS['argentina']
C1_HZ: float = note_hz('C1')  # 32.7032 Hz

OUT_NORMAL_WAV = os.path.join(WAV_ARCHIVE_DIR, '01_阿根廷_普通_Argentina_Normal.wav')
OUT_CLIMAX_WAV = os.path.join(WAV_ARCHIVE_DIR, '02_阿根廷_高潮_Argentina_Climax.wav')
OUT_TRANS_WAV = os.path.join(WAV_ARCHIVE_DIR, '03_阿根廷_普通转高潮衔接试听_Argentina_Transition.wav')
OUT_NORMAL_MP3 = os.path.join(MP3_TRACKS_DIR, 'argentina_normal.mp3')
OUT_CLIMAX_MP3 = os.path.join(MP3_TRACKS_DIR, 'argentina_climax.mp3')

# ---------------------------------------------------------------------------
# Shared 24-Bar Harmonic Plan (3 Evolving 8-Bar Cycles in C Minor / Harmonic Minor)
# Exact Bar-by-Bar Lock Between Normal and Climax!
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class HalfBarChord:
    name: str
    bass: str                    # Moog bass root note
    sub: str                     # Deep sub pedal note (32-65 Hz)
    pad: tuple[str, ...]         # Wide Oberheim brass / bandoneon voicing
    cello: tuple[str, ...]       # Dark cello/viola voicing
    arp: tuple[str, ...]         # Ordered harmonic-minor tango arp tones
    low_brass: tuple[str, ...]   # Ominous deep brass voicing for bars 16-23


CHORDS: dict[str, HalfBarChord] = {
    'Cm': HalfBarChord(
        name='Cm',
        bass='C2',
        sub='C1',
        pad=('C3', 'G3', 'Eb4', 'G4'),
        cello=('C2', 'G2', 'Eb3'),
        arp=('C3', 'Eb3', 'G3', 'C4', 'G3', 'Eb3', 'D3', 'G3'),
        low_brass=('C2', 'G2', 'C3', 'Eb3'),
    ),
    'Cm/Bb': HalfBarChord(
        name='Cm/Bb',
        bass='Bb1',
        sub='Bb1',
        pad=('Bb2', 'G3', 'C4', 'Eb4'),
        cello=('Bb1', 'G2', 'Eb3'),
        arp=('Bb2', 'Eb3', 'G3', 'C4', 'G3', 'Eb3', 'Bb2', 'G3'),
        low_brass=('Bb1', 'G2', 'C3', 'Eb3'),
    ),
    'AbMaj7': HalfBarChord(
        name='AbMaj7',
        bass='Ab1',
        sub='Ab1',
        pad=('Ab2', 'Eb3', 'G3', 'C4'),
        cello=('Ab1', 'Eb2', 'C3'),
        arp=('Ab2', 'C3', 'Eb3', 'G3', 'C4', 'G3', 'Eb3', 'C3'),
        low_brass=('Ab1', 'Eb2', 'Ab2', 'C3'),
    ),
    'Fm7': HalfBarChord(
        name='Fm7',
        bass='F1',
        sub='F1',
        pad=('F2', 'C3', 'Eb3', 'Ab3'),
        cello=('F2', 'C3', 'Ab3'),
        arp=('F2', 'Ab2', 'C3', 'Eb3', 'F3', 'Eb3', 'C3', 'Ab2'),
        low_brass=('F1', 'C2', 'F2', 'Ab2'),
    ),
    'Gsus4': HalfBarChord(
        name='Gsus4',
        bass='G1',
        sub='G1',
        pad=('G2', 'C3', 'D3', 'G3'),
        cello=('G2', 'C3', 'D3'),
        arp=('G2', 'C3', 'D3', 'G3', 'C4', 'G3', 'D3', 'C3'),
        low_brass=('G1', 'D2', 'G2', 'C3'),
    ),
    'G7b9': HalfBarChord(
        name='G7b9',
        bass='G1',
        sub='G1',
        pad=('G2', 'B2', 'F3', 'Ab3'),
        cello=('G2', 'B2', 'F3'),
        arp=('G2', 'B2', 'D3', 'F3', 'Ab3', 'F3', 'D3', 'B2'),
        low_brass=('G1', 'B1', 'D2', 'F2', 'Ab2'),
    ),
    'Fm': HalfBarChord(
        name='Fm',
        bass='F1',
        sub='F1',
        pad=('F2', 'Ab2', 'C3', 'F3'),
        cello=('F2', 'Ab2', 'C3'),
        arp=('F2', 'Ab2', 'C3', 'F3', 'Ab3', 'F3', 'C3', 'Ab2'),
        low_brass=('F1', 'C2', 'F2', 'Ab2'),
    ),
    'Ddim7': HalfBarChord(
        name='Ddim7',
        bass='D2',
        sub='D1',
        pad=('D3', 'F3', 'Ab3', 'B3'),
        cello=('D2', 'Ab2', 'B2'),
        arp=('D3', 'F3', 'Ab3', 'B3', 'D4', 'B3', 'Ab3', 'F3'),
        low_brass=('D2', 'F2', 'Ab2', 'B2'),
    ),
}

BAR_PROGRESSION: list[tuple[str, str]] = [
    # Cycle 1 (Bars 0-7): Establishing iron tango tension
    ('Cm', 'Cm'),           # 0
    ('Cm/Bb', 'Cm/Bb'),     # 1
    ('AbMaj7', 'AbMaj7'),   # 2
    ('Fm7', 'Fm7'),         # 3
    ('Gsus4', 'G7b9'),      # 4
    ('Cm', 'Fm'),           # 5
    ('AbMaj7', 'AbMaj7'),   # 6
    ('G7b9', 'G7b9'),       # 7
    # Cycle 2 (Bars 8-15): Transition drop & surging dramatic expansion
    ('Cm', 'Cm'),           # 8  <-- Transition Demo slams Climax right here!
    ('Cm/Bb', 'Cm/Bb'),     # 9
    ('AbMaj7', 'AbMaj7'),   # 10
    ('Fm7', 'Fm7'),         # 11
    ('Gsus4', 'G7b9'),      # 12
    ('Cm', 'Fm'),           # 13
    ('AbMaj7', 'Ddim7'),    # 14  (piercing tango diminished 7th tension!)
    ('G7b9', 'G7b9'),       # 15
    # Cycle 3 (Bars 16-23): Sovereign default climax & ominous low brass finale
    ('Cm', 'Cm'),           # 16
    ('Cm/Bb', 'Cm/Bb'),     # 17
    ('AbMaj7', 'AbMaj7'),   # 18  <-- Transition Demo drops smoothly back to Normal here!
    ('Fm7', 'Fm7'),         # 19
    ('Gsus4', 'G7b9'),      # 20
    ('Cm', 'Fm'),           # 21
    ('AbMaj7', 'Ddim7'),    # 22
    ('G7b9', 'G7b9'),       # 23
]
assert len(BAR_PROGRESSION) == GRID.bars == 24

# Iconic Dark Cyberpunk Tango 3-3-2 Habanera/Milonga Accent Grid
TANGO_ACCENTS = (0, 3, 6, 8, 11, 14)

# ---------------------------------------------------------------------------
# Fast Deterministic Voice Cache
# ---------------------------------------------------------------------------


class VoiceCache:
    def __init__(self) -> None:
        self._store: dict[tuple, np.ndarray] = {}

    def get(self, key: tuple, builder) -> np.ndarray:
        hit = self._store.get(key)
        if hit is None:
            hit = builder()
            self._store[key] = hit
        return hit


CACHE = VoiceCache()


def _kick(climax: bool, variant: int = 0) -> np.ndarray:
    """Tight, punchy Buckshot Roulette industrial kick with crisp 2-4.5 kHz beater knock (zero sub bloat)."""
    return CACHE.get(
        ('kick', climax, variant),
        lambda: industrial_kick(
            punch=1.18 if climax else 1.02,
            sub_hz=48.0 if climax else 46.5,
            click_amt=0.98 if climax else 0.88,
            iron_amt=0.38 if climax else 0.24,
            decay_s=0.25 if climax else 0.22,
            drive_amt=2.05 if climax else 1.72,
            variant=variant,
        ),
    )


def _snare(climax: bool, variant: int = 0) -> np.ndarray:
    if climax:
        return CACHE.get(
            ('snare_climax', variant),
            lambda: gated_snare(
                gate_ms=235.0,
                shell_hz=184.0,
                iron_amt=0.84,
                wet=0.78,
                drive_amt=2.15,
                variant=variant,
            ),
        )
    # Normal: razor-tight underground industrial snare with crisp 3-8 kHz wire crack
    return CACHE.get(
        ('snare_norm', variant),
        lambda: gated_snare(
            gate_ms=112.0,
            shell_hz=206.0,
            iron_amt=0.52,
            wet=0.36,
            drive_amt=1.72,
            variant=variant,
        ),
    )


def _hat(open_: bool, variant: int = 0, bright: float = 12200.0) -> np.ndarray:
    return CACHE.get(
        ('hat', open_, variant, round(bright, 0)),
        lambda: dark_hat(open_=open_, bright_hz=bright, variant=variant),
    )


def _perc(kind: str, rate: float = 1.0, hi: float = 320.0, lo: float = 9800.0) -> np.ndarray:
    return CACHE.get(
        ('perc', kind, round(rate, 3), hi, lo),
        lambda: industrial_perc(kind=kind, rate=rate, high_hz=hi, low_hz=lo),
    )


def _tom(pitch_hz: float, variant: int = 0) -> np.ndarray:
    return CACHE.get(
        ('tom', round(pitch_hz, 1), variant),
        lambda: war_tom(pitch_hz=pitch_hz, gate_ms=205.0, wet=0.50, drive_amt=2.10, variant=variant),
    )


def _timpani(note_name: str, hardness: float = 0.84, seed: int = 0) -> np.ndarray:
    return CACHE.get(
        ('timp', note_name, round(hardness, 2), seed % 2),
        lambda: timpani_hit(pitch_hz=note_hz(note_name), sec=1.65, hardness=hardness, drive_amt=1.70, seed=seed % 2),
    )


def _moog(
    note_name: str,
    steps: float,
    cut_hi: float,
    cut_lo: float,
    decay_s: float,
    res: float,
    drive_amt: float,
    sub_mix: float,
    octave_double: bool = False,
    glide_from: str | None = None,
    seed: int = 0,
) -> np.ndarray:
    key = (
        'moog', note_name, round(steps, 2), round(cut_hi, -1), round(cut_lo, -1),
        round(decay_s, 3), round(res, 2), round(drive_amt, 2), round(sub_mix, 2),
        octave_double, glide_from, seed % 3,
    )
    return CACHE.get(
        key,
        lambda: moog_bass(
            freq=note_hz(note_name),
            sec=GRID.steps_to_sec(steps),
            cutoff_start=cut_hi,
            cutoff_end=cut_lo,
            decay_s=decay_s,
            res=res,
            drive_amt=drive_amt,
            sub_mix=sub_mix,
            pw=0.35,
            glide_from=note_hz(glide_from) if glide_from else None,
            octave_double=octave_double,
            seed=seed % 3,
        ),
    )


def _arp_note(
    note_name: str,
    steps: float,
    style: str,
    cut_hi: float,
    cut_lo: float,
    decay_s: float,
    drive_amt: float,
    seed: int = 0,
) -> np.ndarray:
    key = (
        'arp', note_name, round(steps, 2), style, round(cut_hi, -1),
        round(cut_lo, -1), round(decay_s, 3), round(drive_amt, 2), seed % 2,
    )
    return CACHE.get(
        key,
        lambda: synth_arp(
            freq=note_hz(note_name),
            sec=GRID.steps_to_sec(steps),
            style=style,
            cutoff_start=cut_hi,
            cutoff_end=cut_lo,
            decay_s=decay_s,
            fm_ratio=2.0,
            fm_index=2.55,
            res=2.25,
            drive_amt=drive_amt,
            seed=seed % 2,
        ),
    )


def _bandoneon_stab(chord_key: str, steps: float, climax: bool, seed: int = 0) -> np.ndarray:
    key = ('band_stab', chord_key, round(steps, 2), climax, seed % 2)
    ch = CHORDS[chord_key]
    return CACHE.get(
        key,
        lambda: dark_organ(
            freqs=chord_hz(ch.pad),
            sec=GRID.steps_to_sec(steps),
            stops=(0.5, 1.0, 2.0, 3.0),
            stop_gains=(0.38, 1.0, 0.72, 0.44) if climax else (0.34, 1.0, 0.66, 0.36),
            cutoff=3600.0 if climax else 2900.0,
            swell_s=0.016 if steps <= 3.5 else 0.080,
            reed_bite=0.78 if climax else 0.72,
            wind_noise=0.055,
            drive_amt=2.05 if climax else 1.65,
            seed=seed % 2,
        ),
    )


def _oberheim_cached(chord_key: str, half_bar: bool, cycle: int, climax: bool) -> np.ndarray:
    c_tier = min(2, cycle)
    key = ('ob_brass', chord_key, half_bar, c_tier, climax)
    ch = CHORDS[chord_key]
    sec = GRID.steps_to_sec(8.6) if half_bar else GRID.bars_to_sec(1.06)
    if climax:
        cut_hi = 2250.0 + 320.0 * c_tier
        return CACHE.get(
            key,
            lambda: oberheim_brass(
                freqs=chord_hz(ch.pad),
                sec=sec,
                cut_lo=380.0,
                cut_hi=cut_hi,
                swell_s=0.22 if half_bar else 0.36,
                res=1.55,
                drive_amt=2.65,
                detune=0.0092,
                voices=5,
                stereo_width=0.95,
                seed=100 + c_tier * 17 + len(chord_key),
            ),
        )
    return CACHE.get(
        key,
        lambda: oberheim_brass(
            freqs=chord_hz(ch.pad[:3]),
            sec=sec,
            cut_lo=200.0,
            cut_hi=720.0 + 160.0 * c_tier,
            swell_s=0.40 if half_bar else 0.68,
            res=1.22,
            drive_amt=1.75,
            detune=0.0072,
            voices=5,
            stereo_width=0.82,
            seed=200 + c_tier * 17 + len(chord_key),
        ),
    )


def _cello_cached(chord_key: str, half_bar: bool, cycle: int, climax: bool) -> np.ndarray:
    c_tier = min(2, cycle)
    key = ('cello_pad', chord_key, half_bar, c_tier, climax)
    ch = CHORDS[chord_key]
    sec = GRID.steps_to_sec(8.8) if half_bar else GRID.bars_to_sec(1.08)
    return CACHE.get(
        key,
        lambda: dark_strings(
            freqs=chord_hz(ch.cello),
            sec=sec,
            swell_s=(0.24 if half_bar else 0.36) if climax else (0.36 if half_bar else 0.56),
            vibrato_hz=5.2 if climax else 4.8,
            vibrato_cents=12.0 if climax else 10.0,
            brightness=0.78 if climax else (0.52 + 0.08 * c_tier),
            seed=300 + c_tier * 13 + len(chord_key),
        ),
    )


def _low_brass_cached(chord_key: str, half_bar: bool) -> np.ndarray:
    key = ('low_brass', chord_key, half_bar)
    ch = CHORDS[chord_key]
    sec = GRID.steps_to_sec(8.6) if half_bar else GRID.bars_to_sec(1.08)
    return CACHE.get(
        key,
        lambda: oberheim_brass(
            freqs=chord_hz(ch.low_brass),
            sec=sec,
            cut_lo=210.0,
            cut_hi=1480.0,
            swell_s=0.24 if half_bar else 0.38,
            res=1.65,
            drive_amt=3.05,
            detune=0.0105,
            voices=5,
            stereo_width=0.84,
            seed=700 + len(chord_key),
        ),
    )


# ---------------------------------------------------------------------------
# Bass Pattern Helpers (Dark Cyberpunk Tango 3-3-2 + Chromatic Tango Leading)
# ---------------------------------------------------------------------------


def _next_bar_root(bar_idx: int) -> str:
    nxt = BAR_PROGRESSION[(bar_idx + 1) % GRID.bars][0]
    return CHORDS[nxt].bass


def _octave_up(note_name: str) -> str:
    if note_name[-1].isdigit():
        return note_name[:-1] + str(int(note_name[-1]) + 1)
    return note_name


def _fifth_note(chord_key: str) -> str:
    return {
        'Cm': 'G2',
        'Cm/Bb': 'G2',
        'AbMaj7': 'Eb2',
        'Fm7': 'C2',
        'Fm': 'C2',
        'Gsus4': 'D2',
        'G7b9': 'D2',
        'Ddim7': 'Ab2',
    }[chord_key]


def _leading_pickup(chord_key: str, next_root: str) -> str:
    if chord_key == 'G7b9':
        return 'B1'   # Fierce leading tone B1 -> C2
    if chord_key == 'Ddim7':
        return 'Ab1'  # Ab1 -> G1 tango gravity
    if chord_key == 'Cm/Bb':
        return 'A1'   # Chromatic tango descent Bb1 -> A1 -> Ab1!
    if chord_key == 'AbMaj7' and next_root == 'F1':
        return 'G1'   # Passing step Ab1 -> G1 -> F1
    return _fifth_note(chord_key)


# ---------------------------------------------------------------------------
# Drum & Industrial Tango Percussion Builders
# ---------------------------------------------------------------------------


def build_drums(climax: bool) -> tuple[np.ndarray, list[float]]:
    """Build razor-tight industrial + 3-3-2 dark tango percussion bus with vivid upper transients."""
    kick_loop = Loop(GRID)
    snare_loop = Loop(GRID)
    perc_loop = Loop(GRID)
    hat_loop = Loop(GRID)
    tom_loop = Loop(GRID)
    kick_steps: list[float] = []

    for b in range(GRID.bars):
        base = b * 16
        cycle = b // 8
        in_cycle = b % 8

        # --- KICK: Tight pounding 4-on-the-floor + Argentina 3-3-2 tango drive ---
        for s in (0, 4, 8, 12):
            step = base + s
            g = 1.02 if s in (0, 8) else 0.92
            if climax:
                g *= 1.12
            kick_loop.put(step, _kick(climax, (b + s) % 4), gain=g, pan_pos=0.0)
            kick_steps.append(step)

        if climax:
            kick_loop.put(base + 6, _kick(True, (b + 1) % 4), gain=0.74, pan_pos=0.0)
            kick_steps.append(base + 6)
            if in_cycle in (1, 3, 5, 6, 7):
                kick_loop.put(base + 14, _kick(True, (b + 2) % 4), gain=0.78, pan_pos=0.0)
                kick_steps.append(base + 14)
            if in_cycle in (3, 7):
                kick_loop.put(base + 15, _kick(True, 3), gain=0.72, pan_pos=0.0)
        else:
            if b % 2 == 0:
                kick_loop.put(base + 6, _kick(False, 1), gain=0.56, pan_pos=0.0)
            else:
                kick_loop.put(base + 14, _kick(False, 2), gain=0.62, pan_pos=0.0)

        # --- SNARE: Crisp underground crack (Normal) vs COLOSSAL 80s gated concrete snare (Climax) ---
        for s in (4, 12):
            g = (1.36 if s == 12 else 1.24) if climax else (0.94 if s == 12 else 0.86)
            snare_loop.put(base + s, _snare(climax, (b + s) % 3), gain=g, pan_pos=0.0)

        if in_cycle in (4, 5, 7):
            snare_loop.put(
                base + 11,
                _snare(climax, 2),
                gain=0.88 if climax else 0.50,
                pan_pos=-0.12 if climax else 0.12,
            )
        if climax and in_cycle == 7:
            snare_loop.put(base + 14, _snare(True, 0), gain=0.98, pan_pos=0.0)
            snare_loop.put(base + 15, _snare(True, 1), gain=1.08, pan_pos=0.0)

        # --- TANGO 3-3-2 METALLIC / VAULT PERCUSSION (steps 0, 3, 6, 8, 11, 14) ---
        # Crisp mechanical vault/rim strikes with alive 3-9 kHz dark steel bite
        tango_kit = [
            (0, 'wood', 1.00, 0.48, -0.22),
            (3, 'latch', 1.15, 0.86, 0.36),
            (6, 'bolt', 1.08, 0.90, -0.38),
            (8, 'wood', 1.08, 0.46, 0.22),
            (11, 'catch', 1.12, 0.82, 0.40),
            (14, 'shut', 1.18, 0.94, -0.34),
        ]
        for s, kind, rate, g_base, p_val in tango_kit:
            mult = (1.12 if cycle >= 1 else 1.00) if not climax else 1.32
            perc_loop.put(base + s, _perc(kind, rate, 300.0, 9800.0), gain=g_base * mult, pan_pos=p_val)

        # Extra crisp telegraph/vault key micro-ticks on tango off-accents for dark metallic air
        perc_loop.put(base + 3, _perc('key2', 1.16, 1200.0, 11500.0), gain=0.58 if climax else 0.50, pan_pos=-0.46)
        perc_loop.put(base + 11, _perc('key5', 1.12, 1200.0, 11500.0), gain=0.58 if climax else 0.50, pan_pos=0.46)

        if climax:
            perc_loop.put(base + 0, _perc('press', 0.98, 220.0, 8200.0), gain=0.68, pan_pos=-0.30)
            perc_loop.put(base + 6, _perc('iron', 1.20, 460.0, 9600.0), gain=0.66, pan_pos=0.46)
            perc_loop.put(base + 11, _perc('press2', 1.08, 280.0, 8600.0), gain=0.66, pan_pos=-0.44)
            if in_cycle in (0, 4, 5):
                perc_loop.put(base + 14, _perc('iron2', 0.96, 360.0, 9200.0), gain=0.70, pan_pos=0.38)
        elif cycle >= 1 and in_cycle in (0, 4):
            perc_loop.put(base + 6, _perc('iron', 1.26, 480.0, 8800.0), gain=0.42, pan_pos=0.44)

        # --- HI-HATS: Crisp dark metallic 16th-note pulse locked to 3-3-2 tango accents ---
        for s in range(16):
            is_accent = s in TANGO_ACCENTS
            is_offbeat = (s % 4 == 2)
            if climax:
                open_h = (s in (2, 10, 14))
                g = 0.94 if is_accent else (0.82 if is_offbeat else 0.48)
                bright = 12800.0 if open_h else 11600.0
                pan_h = 0.28 if (s % 2 == 0) else -0.28
                hat_loop.put(base + s, _hat(open_h, (b + s) % 4, bright), gain=g, pan_pos=pan_h)
            else:
                # Normal: tight, crystal-clear dark industrial hats from Bar 0 (never muffled!)
                if s in (0, 2, 3, 6, 8, 10, 11, 14) or (cycle >= 1 and s in (4, 12, 15)):
                    open_h = (s == 14 and b % 2 == 1) or (s == 6 and cycle == 2 and b % 2 == 0)
                    g = 0.84 if is_accent else (0.64 if is_offbeat else 0.40)
                    pan_h = 0.30 if (s % 2 == 0) else -0.24
                    hat_loop.put(base + s, _hat(open_h, (b + s) % 4, 11800.0), gain=g, pan_pos=pan_h)

        # --- WAR TOMS & TIMPANI ---
        if climax:
            if in_cycle == 0:
                tom_loop.put(base + 0, _timpani('C2', 0.88, seed=b), gain=1.00, pan_pos=-0.12)
            elif in_cycle == 2:
                tom_loop.put(base + 0, _timpani('Ab1', 0.84, seed=b), gain=0.84, pan_pos=0.14)
            elif in_cycle == 4:
                tom_loop.put(base + 0, _timpani('G1', 0.86, seed=b), gain=0.88, pan_pos=-0.10)
            elif in_cycle == 5:
                tom_loop.put(base + 8, _timpani('F1', 0.86, seed=b), gain=0.84, pan_pos=0.12)
            if cycle == 2 and in_cycle in (6, 7):
                tom_loop.put(base + 0, _timpani('G1' if in_cycle == 7 else 'Ab1', 0.90, seed=b + 1), gain=0.92, pan_pos=0.0)

            if in_cycle == 3:
                tom_loop.put(base + 11, _tom(106.0, 0), gain=0.80, pan_pos=-0.38)
                tom_loop.put(base + 14, _tom(84.0, 1), gain=0.86, pan_pos=0.38)
            elif in_cycle == 7:
                tom_loop.put(base + 10, _tom(118.0, 0), gain=0.84, pan_pos=-0.46)
                tom_loop.put(base + 12, _tom(98.0, 1), gain=0.90, pan_pos=-0.15)
                tom_loop.put(base + 14, _tom(80.0, 2), gain=0.96, pan_pos=0.25)
                tom_loop.put(base + 15, _tom(68.0, 0), gain=1.02, pan_pos=0.46)
        else:
            if in_cycle == 0:
                tom_loop.put(base + 0, _timpani('C2', 0.66, seed=b), gain=0.40, pan_pos=0.0)
            if in_cycle == 7:
                tom_loop.put(base + 14, _tom(84.0, 1), gain=0.42, pan_pos=0.24)

    # Polish drum bus: controlled sub + razor-crisp upper transient punch (preserves natural crest!)
    k_sig = round_eq(
        kick_loop.render(),
        ('high', 38.0),
        ('lowshelf', 72.0, 0.707, -2.5),  # prevent sub overload while keeping visceral chest punch
        ('peak', 64.0, 1.3, 1.2),
        ('peak', 250.0, 1.4, -3.2),
        ('peak', 3100.0, 1.1, 4.2 if climax else 3.5),  # unmistakable industrial beater knock!
        ('low', 8200.0),
    )
    s_sig = round_eq(
        snare_loop.render(),
        ('high', 115.0),
        ('peak', 200.0, 1.2, 2.0),
        ('peak', 3100.0, 1.0, 4.2 if climax else 3.5),
        ('highshelf', 5600.0, 0.707, 3.2 if climax else 2.6),
        ('low', 12000.0),
    )
    p_sig = dark_hall(
        round_eq(
            perc_loop.render(),
            ('high', 260.0),
            ('peak', 2800.0, 1.1, 3.5),
            ('highshelf', 5800.0, 0.707, 2.5),
            ('low', 11500.0),
        ),
        wet=0.22 if climax else 0.16,
        t60=1.20,
        low=260.0,
        high=5200.0,
        seed=53,
    )
    h_sig = round_eq(
        hat_loop.render(),
        ('high', 3800.0),
        ('peak', 7200.0, 1.0, 2.6),
        ('low', 13500.0),
    )
    t_sig = round_eq(tom_loop.render(), ('high', 48.0), ('lowshelf', 85.0, 0.707, -2.0), ('low', 4200.0))

    bus = (
        k_sig * (1.06 if climax else 0.96)
        + s_sig * (1.32 if climax else 0.96)
        + p_sig * (0.82 if climax else 0.76)
        + h_sig * (0.86 if climax else 0.76)
        + t_sig * (0.88 if climax else 0.48)
    )
    # Light transient-preserving parallel glue (keeps Climax crest >= 12 dB!)
    glued = around(bus, lambda y: squash(y, threshold=0.48, ratio=2.4, attack=0.015, release=0.075), lead=1.2)
    return 0.74 * bus + 0.30 * glued, kick_steps


# ---------------------------------------------------------------------------
# Moog Bass & Subterranean Sub Pedal Builders (De-Mudded & Tight!)
# ---------------------------------------------------------------------------


def build_bass_and_sub(climax: bool, kick_steps: list[float]) -> np.ndarray:
    """Build tight, roaring Moog 24dB/oct tango bassline + disciplined subterranean sub pedal."""
    bass_loop = Loop(GRID)
    sub_loop = Loop(GRID)

    for b in range(GRID.bars):
        base = b * 16
        c_first, c_second = BAR_PROGRESSION[b]
        nxt_root = _next_bar_root(b)
        cycle = b // 8

        # --- SUB PEDAL (strictly disciplined so 20-100 Hz stays at 33-39%, never 60% mud!) ---
        if c_first == c_second:
            ch = CHORDS[c_first]
            sub_sig = sub_pedal(
                note_hz(ch.sub),
                GRID.bars_to_sec(1.0),
                swell_s=0.10 if climax else 0.16,
                drive_amt=1.70 if climax else 1.40,
                harmonic_grit=0.30 if climax else 0.22,
                seed=b,
            )
            sub_loop.put(base, sub_sig, gain=0.52 if climax else 0.42, pan_pos=0.0)
        else:
            for half_idx, ck in enumerate((c_first, c_second)):
                ch = CHORDS[ck]
                sub_sig = sub_pedal(
                    note_hz(ch.sub),
                    GRID.steps_to_sec(8.0),
                    swell_s=0.07,
                    drive_amt=1.70 if climax else 1.40,
                    harmonic_grit=0.30 if climax else 0.22,
                    seed=b * 2 + half_idx,
                )
                sub_loop.put(base + half_idx * 8, sub_sig, gain=0.52 if climax else 0.42, pan_pos=0.0)

        # --- MOOG BASS ---
        if not climax:
            # NORMAL: Razor-crisp, elastic 3-3-2 tango-industrial Moog bassline
            pattern = [
                (0, 2.75, 1.00, False),
                (3, 2.65, 0.94, False),
                (6, 1.85, 0.98, True),
                (8, 2.75, 0.98, False),
                (11, 2.65, 0.92, False),
                (14, 1.85, 0.96, False),
            ]
            if cycle >= 1:
                pattern.append((10, 0.95, 0.68, False))
            if cycle == 2:
                pattern.append((2, 0.95, 0.66, False))

            prev_note: str | None = None
            for s, dur, vel, use_oct in sorted(pattern, key=lambda x: x[0]):
                ck = c_first if s < 8 else c_second
                ch = CHORDS[ck]
                note = ch.bass
                if use_oct:
                    note = _octave_up(ch.bass) if (b % 2 == 0) else _fifth_note(ck)
                elif s == 14:
                    note = _leading_pickup(ck, nxt_root)
                elif s == 11 and c_first == c_second and b % 2 == 1:
                    note = _fifth_note(ck)

                cut_hi = (1480.0 + 190.0 * cycle) * (1.14 if s in (0, 6, 8, 14) else 0.92)
                sig = _moog(
                    note_name=note,
                    steps=dur,
                    cut_hi=cut_hi,
                    cut_lo=165.0,
                    decay_s=0.085,
                    res=2.45,
                    drive_amt=2.55,
                    sub_mix=0.46,  # tight low-end discipline, vivid upper analog bite!
                    octave_double=False,
                    glide_from=prev_note if s in (6, 14) else None,
                    seed=b * 16 + s,
                )
                bass_loop.put(base + s, sig, gain=vel * 0.90, pan_pos=0.0)
                prev_note = note
        else:
            # CLIMAX: Colossal roaring 16th-note distorted Moog bass wall with razor 3-3-2 tango accents!
            prev_note = None
            for s in range(16):
                ck = c_first if s < 8 else c_second
                ch = CHORDS[ck]
                is_tango = s in TANGO_ACCENTS

                if s == 14:
                    note = _leading_pickup(ck, nxt_root)
                elif s == 15:
                    note = 'B1' if ck == 'G7b9' else (_octave_up(ch.bass) if b % 2 == 1 else _leading_pickup(ck, nxt_root))
                elif s in (3, 11):
                    note = _octave_up(ch.bass) if (s == 3 or b % 2 == 0) else _fifth_note(ck)
                elif s == 6:
                    note = _fifth_note(ck) if (b % 2 == 0) else _octave_up(ch.bass)
                elif s in (2, 10):
                    note = _octave_up(ch.bass)
                else:
                    note = ch.bass

                cut_hi = (2750.0 if is_tango else 1480.0) + 140.0 * cycle
                sig = _moog(
                    note_name=note,
                    steps=1.08 if is_tango else 0.92,
                    cut_hi=cut_hi,
                    cut_lo=230.0 if is_tango else 165.0,
                    decay_s=0.072 if is_tango else 0.048,
                    res=2.55 if is_tango else 2.10,
                    drive_amt=3.45 if is_tango else 2.90,
                    sub_mix=0.42,  # clean sub budget, ferocious mid-high analog snarl!
                    octave_double=is_tango or (cycle >= 1),
                    glide_from=prev_note if s in (6, 14, 15) else None,
                    seed=b * 16 + s,
                )
                vel = 1.08 if is_tango else 0.72
                bass_loop.put(base + s, sig, gain=vel * 1.00, pan_pos=0.0)
                prev_note = note

    bass_st = round_eq(
        bass_loop.render(),
        ('high', 44.0),
        ('lowshelf', 95.0, 0.707, -3.8),  # keep 20-100 Hz ultra-tight & un-bloated!
        ('peak', 260.0, 1.3, -2.2),
        ('peak', 1150.0, 1.0, 3.8 if climax else 2.4),
        ('peak', 2400.0, 1.2, 2.2 if climax else 1.4),
        ('low', 5600.0 if climax else 3800.0),
    )
    if climax:
        bass_st = stereo_widen(bass_st, width=1.28, above_hz=260.0)

    sub_st = round_eq(sub_loop.render(), ('high', 36.0), ('low', 92.0))
    sc_bass = sidechain_duck(GRID, kick_steps, depth=0.60 if climax else 0.50, release_s=0.13)
    sc_sub = sidechain_duck(GRID, kick_steps, depth=0.78 if climax else 0.66, release_s=0.15)
    return bass_st * sc_bass * (1.02 if climax else 0.88) + sub_st * sc_sub * (0.48 if climax else 0.42)


# ---------------------------------------------------------------------------
# Bandoneon-Inspired Dark Reed Synth + Oberheim Epic Brass + Dark Cello Swells
# ---------------------------------------------------------------------------


def build_harmony_and_strings(climax: bool, kick_steps: list[float]) -> np.ndarray:
    """Build Bandoneon dark reed chords, colossal Oberheim brass wall (Climax),
    dark cello swells, and ominous low brass swells in bars 16-23 (Climax).
    """
    reed_loop = Loop(GRID)
    brass_loop = Loop(GRID)
    cello_loop = Loop(GRID)
    low_brass_loop = Loop(GRID)

    normal_cello_line: dict[int, list[tuple[float, str, float]]] = {
        8:  [(0, 'G3', 6), (6, 'Eb3', 2), (8, 'C3', 6), (14, 'D3', 2)],
        9:  [(0, 'Eb3', 6), (6, 'G3', 2), (8, 'Bb3', 6), (14, 'G3', 2)],
        10: [(0, 'C4', 6), (6, 'G3', 2), (8, 'Eb3', 8)],
        11: [(0, 'F3', 6), (6, 'Ab3', 2), (8, 'G3', 4), (12, 'F3', 4)],
        12: [(0, 'G3', 8), (8, 'Ab3', 4), (12, 'B3', 4)],
        13: [(0, 'C4', 8), (8, 'F3', 6), (14, 'Eb3', 2)],
        14: [(0, 'Eb3', 8), (8, 'D3', 4), (12, 'F3', 4)],
        15: [(0, 'G3', 6), (6, 'F3', 2), (8, 'D3', 4), (12, 'B2', 4)],
        16: [(0, 'C4', 6), (6, 'Eb4', 2), (8, 'G3', 8)],
        17: [(0, 'Bb3', 6), (6, 'G3', 2), (8, 'Eb3', 8)],
        18: [(0, 'C4', 8), (8, 'G3', 6), (14, 'Eb3', 2)],
        19: [(0, 'Ab3', 6), (6, 'F3', 2), (8, 'Eb3', 4), (12, 'D3', 4)],
        20: [(0, 'C3', 4), (4, 'D3', 4), (8, 'Ab3', 4), (12, 'B3', 4)],
        21: [(0, 'C4', 8), (8, 'Ab3', 6), (14, 'F3', 2)],
        22: [(0, 'G3', 8), (8, 'B3', 4), (12, 'D4', 4)],
        23: [(0, 'G3', 6), (6, 'F3', 2), (8, 'D3', 4), (12, 'B2', 4)],
    }

    for b in range(GRID.bars):
        base = b * 16
        c_first, c_second = BAR_PROGRESSION[b]
        cycle = b // 8
        in_cycle = b % 8

        # --- BANDONEON-INSPIRED DARK DETUNED REED CHORDS (Tango Marcato Syncopation!) ---
        if not climax:
            reed_loop.put(base + 0, _bandoneon_stab(c_first, 3.0, False, seed=b), gain=0.78, pan_pos=-0.32)
            reed_loop.put(base + 3, _bandoneon_stab(c_first, 2.0, False, seed=b + 1), gain=0.56, pan_pos=0.38)
            reed_loop.put(base + 6, _bandoneon_stab(c_first, 1.8, False, seed=b), gain=0.66, pan_pos=-0.22)
            reed_loop.put(base + 8, _bandoneon_stab(c_second, 4.4 if c_first != c_second else 3.0, False, seed=b + 1), gain=0.72, pan_pos=0.28)
            if in_cycle in (1, 3, 4, 5, 7) or cycle >= 1:
                reed_loop.put(base + 14, _bandoneon_stab(c_second, 1.8, False, seed=b), gain=0.62, pan_pos=-0.36)
        else:
            for s, dur, g, pv in (
                (0, 2.8, 0.88, -0.44),
                (3, 2.1, 0.72, 0.44),
                (6, 1.85, 0.84, -0.36),
                (8, 2.8, 0.86, 0.40),
                (11, 2.0, 0.68, -0.46),
                (14, 1.8, 0.82, 0.46),
            ):
                ck = c_first if s < 8 else c_second
                reed_loop.put(base + s, _bandoneon_stab(ck, dur, True, seed=b + s), gain=g, pan_pos=pv)

        # --- OBERHEIM EPIC BRASS WALL (escalates cleanly across all 3 cycles!) ---
        cycle_brass_gain = (1.12, 1.24, 1.36)[cycle] if climax else (0.38 + 0.06 * cycle)
        if c_first == c_second:
            br = _oberheim_cached(c_first, False, cycle, climax)
            brass_loop.put(base, br, gain=cycle_brass_gain, pan_pos=0.0)
        else:
            for half_idx, ck in enumerate((c_first, c_second)):
                br = _oberheim_cached(ck, True, cycle, climax)
                brass_loop.put(base + half_idx * 8, br, gain=cycle_brass_gain * 1.03, pan_pos=0.0)

        # --- DARK CLASSICAL CELLO SWELLS ---
        if c_first == c_second:
            cel = _cello_cached(c_first, False, cycle, climax)
            cello_loop.put(base, cel, gain=0.72 if climax else 0.56, pan_pos=0.0)
        else:
            for half_idx, ck in enumerate((c_first, c_second)):
                cel = _cello_cached(ck, True, cycle, climax)
                cello_loop.put(base + half_idx * 8, cel, gain=0.74 if climax else 0.58, pan_pos=0.0)

        if not climax and b in normal_cello_line:
            for st_off, note_nm, dur_st in normal_cello_line[b]:
                solo = CACHE.get(
                    ('cello_solo', note_nm, round(dur_st, 1)),
                    lambda n=note_nm, d=dur_st: dark_strings(
                        freqs=[note_hz(n)],
                        sec=GRID.steps_to_sec(d + 0.35),
                        swell_s=0.13,
                        vibrato_hz=5.0,
                        vibrato_cents=11.0,
                        brightness=0.66,
                        seed=500 + len(n),
                    ),
                )
                cello_loop.put(base + st_off, solo, gain=0.48, pan_pos=-0.18 if (b % 2 == 0) else 0.18)

        # --- CLIMAX BARS 16-23: OMINOUS LOW BRASS SWELLS ---
        if climax and b >= 16:
            if c_first == c_second:
                low_brass_loop.put(base, _low_brass_cached(c_first, False), gain=1.18, pan_pos=0.0)
            else:
                for half_idx, ck in enumerate((c_first, c_second)):
                    low_brass_loop.put(base + half_idx * 8, _low_brass_cached(ck, True), gain=1.22, pan_pos=0.0)

    if climax:
        siren1 = crisis_siren(note_hz('C3'), note_hz('Eb3'), GRID.bars_to_sec(3.8), cycles=1.0, drive_amt=2.30, cutoff=1650.0, seed=81)
        siren2 = crisis_siren(note_hz('G3'), note_hz('Ab3'), GRID.bars_to_sec(3.8), cycles=1.5, drive_amt=2.40, cutoff=1850.0, seed=82)
        low_brass_loop.put(16 * 16 + 2, siren1, gain=0.40, pan_pos=-0.48)
        low_brass_loop.put(20 * 16 + 2, siren2, gain=0.46, pan_pos=0.48)

    reed_sig = round_eq(
        reed_loop.render(),
        ('high', 210.0),
        ('peak', 1200.0, 1.3, 2.2),
        ('peak', 2900.0, 1.2, 2.2 if not climax else 0.5),
        ('low', 6800.0 if climax else 5600.0),
    )
    reed_sig = dark_tape_delay(reed_sig, GRID, delay_steps=3.0, feedback=0.38, wet=0.28, cutoff=2800.0)
    reed_sig = dark_hall(reed_sig, wet=0.26, t60=1.85, low=200.0, high=3800.0, seed=61)

    brass_sig = round_eq(
        brass_loop.render(),
        ('high', 170.0),
        ('peak', 340.0, 1.2, -2.2),
        ('peak', 1450.0, 1.0, 2.4 if climax else 0.5),
        ('peak', 3200.0, 1.1, 2.6 if climax else 1.2),  # dark analog brass sizzle & grandeur!
        ('low', 8200.0 if climax else 4200.0),
    )
    brass_sig = stereo_chorus(brass_sig, depth_ms=3.4, rate_hz=0.26, wet=0.36, seed=62)
    brass_sig = stereo_widen(brass_sig, width=1.36 if climax else 1.16, above_hz=240.0)
    brass_sig = dark_hall(brass_sig, wet=0.34 if climax else 0.26, t60=2.45, low=170.0, high=4200.0, seed=63)

    cello_sig = round_eq(
        cello_loop.render(),
        ('high', 165.0),
        ('peak', 250.0, 1.3, 1.4),
        ('peak', 2600.0, 1.3, 1.2),
        ('low', 4800.0),
    )
    cello_sig = dark_hall(cello_sig, wet=0.30, t60=2.15, low=165.0, high=3400.0, seed=64)

    sc_pad = sidechain_duck(GRID, kick_steps, depth=0.54 if climax else 0.40, release_s=0.14)
    sc_reed = sidechain_duck(GRID, kick_steps, depth=0.40 if climax else 0.30, release_s=0.12)

    total = (
        reed_sig * sc_reed * (0.72 if climax else 0.72)
        + brass_sig * sc_pad * (1.26 if climax else 0.54)
        + cello_sig * sc_pad * (0.64 if climax else 0.62)
    )

    if climax:
        # Keep ominous low brass firmly above 105 Hz so it adds cinematic menace without 20-100 Hz mud!
        lb_sig = round_eq(low_brass_loop.render(), ('high', 105.0), ('peak', 210.0, 1.1, 2.5), ('peak', 920.0, 1.0, 2.2), ('low', 3000.0))
        lb_sig = dark_hall(lb_sig, wet=0.36, t60=2.55, low=130.0, high=2600.0, seed=65)
        sc_lb = sidechain_duck(GRID, kick_steps, depth=0.60, release_s=0.16)
        total += lb_sig * sc_lb * 0.90

    return total


# ---------------------------------------------------------------------------
# Dark Cyberpunk Tango Synth Arp (Driving 16th-Note Harmonic Minor Pulse)
# ---------------------------------------------------------------------------


def build_tango_arp(climax: bool, kick_steps: list[float]) -> np.ndarray:
    """Build crisp dark tango harmonic-minor sequencer arp with cutting upper-mid edge."""
    arp_loop = Loop(GRID)

    for b in range(GRID.bars):
        base = b * 16
        c_first, c_second = BAR_PROGRESSION[b]
        cycle = b // 8

        # Keep Normal Cycle 0 sleek & cool, weave subtle FM tango glint from bar 2 onward
        if not climax and b < 2:
            continue

        for s in range(16):
            ck = c_first if s < 8 else c_second
            tones = CHORDS[ck].arp
            is_accent = s in TANGO_ACCENTS

            if not climax:
                if s not in TANGO_ACCENTS:
                    continue
                note = tones[(s + b) % len(tones)]
                sig = _arp_note(
                    note_name=note,
                    steps=1.30,
                    style='fm_cold',
                    cut_hi=2850.0 + 260.0 * cycle,
                    cut_lo=320.0,
                    decay_s=0.056,
                    drive_amt=1.80,
                    seed=b + s,
                )
                pan_v = -0.46 if (s % 2 == 0) else 0.46
                g = 0.34 if b < 8 else (0.52 if cycle == 1 else 0.60)
                arp_loop.put(base + s, sig, gain=g, pan_pos=pan_v)
            else:
                note = tones[(s * 2 + b) % len(tones)] if (s % 4 == 3) else tones[s % len(tones)]
                if (ck == 'Ddim7' and s >= 12) or (cycle == 2 and s in (6, 14)):
                    note = _octave_up(note)
                sig = _arp_note(
                    note_name=note,
                    steps=0.98,
                    style='analog' if is_accent else 'fm_cold',
                    cut_hi=4200.0 if is_accent else 2750.0,
                    cut_lo=360.0,
                    decay_s=0.064 if is_accent else 0.044,
                    drive_amt=2.35 if is_accent else 1.90,
                    seed=b + s,
                )
                pan_v = -0.56 if (s % 2 == 0) else 0.56
                arp_loop.put(base + s, sig, gain=0.84 if is_accent else 0.58, pan_pos=pan_v)

    sig = round_eq(
        arp_loop.render(),
        ('high', 260.0),
        ('peak', 3200.0, 1.1, 3.0),
        ('low', 8200.0 if climax else 6400.0),
    )
    sig = dark_tape_delay(sig, GRID, delay_steps=3.0, feedback=0.42, wet=0.34, cutoff=3200.0, ping_pong=True)
    sig = dark_hall(sig, wet=0.22, t60=1.6, low=280.0, high=4200.0, seed=71)
    sc = sidechain_duck(GRID, kick_steps, depth=0.46 if climax else 0.34, release_s=0.11)
    return sig * sc * (0.80 if climax else 0.58)


# ---------------------------------------------------------------------------
# Climax Exclusive: Monumental Brass-Thickened Dark Tango Lead (Clear 3-Cycle Escalation!)
# ---------------------------------------------------------------------------

# Format per bar: list of (step_offset, note_name, duration_steps, glide_bool, velocity)
CLIMAX_LEAD_SCORE: dict[int, list[tuple[float, str, float, bool, float]]] = {
    # Cycle 1 (Bars 0-7): Dark low-mid iron tango declaration (C4-F5), leaves huge space for brass & snare!
    0:  [(0, 'G4', 3.0, False, 0.94), (3, 'Eb4', 3.0, False, 0.88), (6, 'C4', 2.0, False, 0.86),
         (8, 'G4', 5.5, True, 0.98)],
    1:  [(0, 'Eb4', 3.0, False, 0.90), (3, 'G4', 3.0, False, 0.94), (6, 'C5', 2.0, True, 1.00),
         (8, 'Bb4', 6.0, False, 0.96)],
    2:  [(0, 'C5', 3.0, False, 0.98), (3, 'G4', 3.0, False, 0.90), (6, 'Eb4', 2.0, False, 0.86),
         (8, 'Ab4', 6.0, True, 0.94)],
    3:  [(0, 'Ab4', 5.5, False, 0.96), (6, 'G4', 2.0, False, 0.90),
         (8, 'F4', 4.0, False, 0.92), (12, 'D4', 3.5, False, 0.88)],
    4:  [(0, 'G4', 6.0, False, 0.96),
         (8, 'Ab4', 4.0, False, 1.02), (12, 'B4', 4.0, True, 1.04)],
    5:  [(0, 'C5', 5.5, False, 1.06), (6, 'Eb5', 2.0, True, 1.02),
         (8, 'F5', 5.5, True, 1.06), (14, 'Eb5', 2.0, False, 0.96)],
    6:  [(0, 'C5', 6.0, False, 1.00), (6, 'Ab4', 2.0, False, 0.90),
         (8, 'G4', 6.0, False, 0.94)],
    7:  [(0, 'B4', 3.0, False, 1.02), (3, 'D5', 3.0, False, 1.04), (6, 'F5', 2.0, True, 1.06),
         (8, 'D5', 4.0, False, 1.00), (12, 'B4', 3.5, False, 1.04)],

    # Cycle 2 (Bars 8-15 — Transition Demo slams directly here!): High soaring heroic tango expansion!
    8:  [(0, 'C5', 5.5, False, 1.12), (6, 'Eb5', 2.0, True, 1.08),
         (8, 'D5', 3.0, False, 1.04), (11, 'C5', 3.0, False, 1.02), (14, 'G4', 2.0, False, 0.96)],
    9:  [(0, 'C5', 3.0, False, 1.04), (3, 'Eb5', 3.0, False, 1.06), (6, 'G5', 2.0, True, 1.12),
         (8, 'F5', 5.5, False, 1.08), (14, 'Eb5', 2.0, False, 1.00)],
    10: [(0, 'Eb5', 6.0, False, 1.10), (6, 'C5', 2.0, False, 0.98),
         (8, 'G5', 5.5, True, 1.12), (14, 'Eb5', 2.0, False, 1.02)],
    11: [(0, 'F5', 5.5, False, 1.08), (6, 'Eb5', 2.0, False, 1.02),
         (8, 'C5', 5.5, False, 1.00)],
    12: [(0, 'G5', 6.0, False, 1.14), (6, 'F5', 2.0, False, 1.04),
         (8, 'D5', 4.0, False, 1.04), (12, 'B4', 3.5, False, 1.08)],
    13: [(0, 'C5', 3.0, False, 1.08), (3, 'Eb5', 3.0, False, 1.08), (6, 'G5', 2.0, True, 1.12),
         (8, 'Ab5', 5.5, True, 1.14), (14, 'F5', 2.0, False, 1.04)],
    14: [(0, 'Eb5', 6.0, False, 1.06), (6, 'C5', 2.0, False, 0.98),
         (8, 'B4', 3.0, True, 1.08), (11, 'D5', 3.0, False, 1.08), (14, 'F5', 2.0, False, 1.10)],
    15: [(0, 'Ab5', 3.0, True, 1.14), (3, 'G5', 3.0, False, 1.10), (6, 'F5', 2.0, False, 1.06),
         (8, 'D5', 4.0, False, 1.04), (12, 'B4', 3.5, False, 1.06)],

    # Cycle 3 (Bars 16-23): Sovereign crisis apotheosis — monumental octave-doubled brass-lead peak!
    16: [(0, 'C5', 6.0, False, 1.14), (6, 'Eb5', 2.0, True, 1.10),
         (8, 'G5', 6.5, True, 1.16)],
    17: [(0, 'F5', 3.0, False, 1.08), (3, 'Eb5', 3.0, False, 1.06), (6, 'D5', 2.0, False, 1.02),
         (8, 'Bb4', 6.0, False, 1.06)],
    18: [(0, 'C5', 3.0, False, 1.08), (3, 'Eb5', 3.0, False, 1.10), (6, 'G5', 2.0, True, 1.14),
         (8, 'Ab5', 6.0, True, 1.16), (14, 'G5', 2.0, False, 1.10)],
    19: [(0, 'F5', 5.5, False, 1.10), (6, 'Eb5', 2.0, False, 1.06),
         (8, 'C5', 5.5, False, 1.04)],
    20: [(0, 'D5', 5.5, False, 1.10), (6, 'C5', 2.0, False, 1.04),
         (8, 'B4', 3.0, True, 1.12), (11, 'D5', 3.0, False, 1.12), (14, 'G5', 2.0, True, 1.16)],
    21: [(0, 'Eb5', 5.5, False, 1.12), (6, 'G5', 2.0, True, 1.16),
         (8, 'Ab5', 5.5, True, 1.18), (14, 'F5', 2.0, False, 1.08)],
    22: [(0, 'Eb5', 6.0, False, 1.10), (6, 'C5', 2.0, False, 1.04),
         (8, 'B4', 2.0, True, 1.10), (10, 'D5', 2.0, False, 1.12),
         (12, 'F5', 2.0, False, 1.14), (14, 'Ab5', 2.0, True, 1.18)],
    23: [(0, 'G5', 5.5, False, 1.14), (6, 'F5', 2.0, False, 1.10),
         (8, 'D5', 4.0, False, 1.08), (12, 'B4', 3.5, False, 1.10)],
}


def build_climax_lead(kick_steps: list[float]) -> np.ndarray:
    """Monumental cinematic dark analog brass-unison + thickened octave tango synth lead.
    Zero thin/buzzy 1.5-3 kHz harshness — broad, roaring, wide in dark hall space, escalating
    distinctly from Cycle 1 -> Cycle 2 -> Cycle 3!
    """
    lead_loop = Loop(GRID)
    prev_hz: float | None = None

    for b in range(GRID.bars):
        base = b * 16
        cycle = b // 8
        for st_off, note_nm, dur_st, do_glide, vel in CLIMAX_LEAD_SCORE[b]:
            f0 = note_hz(note_nm)
            g_from = prev_hz if (do_glide and prev_hz is not None) else None
            sec = GRID.steps_to_sec(dur_st + 0.24)

            # Layer 1: Warm, thick heroic dark analog supersaw lead with deep sub-octave chest
            # (low fm_amt & restrained vibrato eliminates all thin/buzzy artifacts!)
            hero = synth_lead(
                freq=f0,
                sec=sec,
                style='heroic',
                cutoff_start=2350.0 + 250.0 * cycle,
                cutoff_end=920.0,
                glide_from=g_from,
                vibrato_hz=4.9,
                vibrato_cents=9.0 if dur_st >= 3.0 else 5.0,
                vibrato_delay=0.18,
                fm_amt=0.35,      # smooth analog roar, zero harsh FM buzz!
                drive_amt=2.45,
                sub_oct=0.72,     # massive chest weight!
                seed=900 + b * 16 + int(st_off),
            )
            c_gain = (0.76, 0.88, 0.96)[cycle]
            lead_loop.put(base + st_off, hero, gain=vel * c_gain, pan_pos=0.0)

            # Layer 2: Wide cinematic Oberheim analog brass unison reinforcing the melody
            # (Lower octave + unison pair -> colossal Hans Zimmer / Brigador monumental weight!)
            brass_notes = [f0 * 0.5, f0] if cycle >= 1 else [f0 * 0.5]
            br_unison = oberheim_brass(
                freqs=brass_notes,
                sec=sec,
                cut_lo=320.0,
                cut_hi=1850.0 + 260.0 * cycle,
                swell_s=0.075 if dur_st <= 3.0 else 0.14,
                release_s=min(0.14, sec * 0.25),
                res=1.35,
                drive_amt=2.35,
                detune=0.0085,
                voices=5,
                stereo_width=0.88,
                seed=1300 + b * 16 + int(st_off),
            )
            lead_loop.put(base + st_off, br_unison, gain=vel * (0.68 if cycle == 0 else (0.84 if cycle == 1 else 0.98)), pan_pos=0.0)

            # Layer 3 (Cycle 2 & 3 escalation): subtle dark tango bandoneon-reed warmth & Cycle 3 octave sheen
            if cycle >= 1:
                reed_warm = synth_lead(
                    freq=f0 * 0.5 if cycle == 1 else f0,
                    sec=sec,
                    style='reed',
                    cutoff_start=1950.0,
                    cutoff_end=820.0,
                    glide_from=(g_from * 0.5 if (g_from and cycle == 1) else g_from),
                    vibrato_hz=5.1,
                    vibrato_cents=8.0,
                    vibrato_delay=0.16,
                    fm_amt=0.38,
                    drive_amt=2.15,
                    sub_oct=0.45,
                    seed=1700 + b * 16 + int(st_off),
                )
                lead_loop.put(base + st_off, reed_warm, gain=vel * (0.36 if cycle == 1 else 0.44), pan_pos=0.0)

            prev_hz = f0

    # Sculpt wide, warm, soaring monumental tone (zero buzzy 2-3 kHz honk!)
    sig = round_eq(
        lead_loop.render(),
        ('high', 175.0),
        ('peak', 540.0, 1.0, 2.8),    # huge orchestral brass chest
        ('peak', 1100.0, 1.2, 1.2),   # commanding focal core
        ('peak', 2350.0, 1.1, -3.4),  # smooth out any narrow buzzy reed resonance!
        ('highshelf', 4200.0, 0.707, 1.2),
        ('low', 7200.0),
    )
    sig = stereo_chorus(sig, depth_ms=3.5, rate_hz=0.32, wet=0.40, seed=78)
    sig = stereo_widen(sig, width=1.32, above_hz=260.0)
    sig = dark_tape_delay(sig, GRID, delay_steps=3.0, feedback=0.42, wet=0.36, cutoff=2400.0, ping_pong=True)
    sig = dark_hall(sig, wet=0.46, t60=2.55, low=210.0, high=3600.0, seed=79, predelay_ms=28.0)
    sc = sidechain_duck(GRID, kick_steps, depth=0.28, release_s=0.10)
    return sig * sc * 0.66


# ---------------------------------------------------------------------------
# Full Track Assembly, Mastering & Independent Spectral / EBU R128 Verification
# ---------------------------------------------------------------------------


def compose_stage(climax: bool) -> np.ndarray:
    """Compose either Normal (`climax=False`) or Climax (`climax=True`) on the exact shared 24-bar grid."""
    t0 = time.perf_counter()
    tag = 'Climax' if climax else 'Normal'
    print(f'[Argentina/{tag}] Rendering drums & 3-3-2 tango industrial percussion...')
    drums, kick_steps = build_drums(climax)
    print(f'[Argentina/{tag}] Rendering Moog bass & tight subterranean sub pedal...')
    bass = build_bass_and_sub(climax, kick_steps)
    print(f'[Argentina/{tag}] Rendering Bandoneon dark reeds, Oberheim brass & cello swells...')
    harmony = build_harmony_and_strings(climax, kick_steps)
    print(f'[Argentina/{tag}] Rendering harmonic-minor tango arp...')
    arp = build_tango_arp(climax, kick_steps)

    mix_bus = (
        drums * (1.28 if climax else 1.14)
        + bass * (1.06 if climax else 0.94)
        + harmony * (1.16 if climax else 0.92)
        + arp * (0.96 if climax else 0.80)
    )

    if climax:
        print(f'[Argentina/{tag}] Rendering monumental brass-thickened dark tango lead...')
        lead = build_climax_lead(kick_steps)
        mix_bus += lead * 0.90

    # Disciplined 5-band dark balance:
    # (Sub 30-120, LowMid 120-400, Mid 400-1500, Presence 1500-5000, Air 5000-14000)
    # Targets: 20-100 Hz ~33-38%, Pres 1.5-5k ~9-14%, Air 5k+ ~1.8-3.5% (dark, roaring, never muffled!)
    if climax:
        balance = (0.0, -0.5, -1.6, -4.4, -10.2)
        target_lufs = -12.0
        high_cut = 14200.0
        peak_db = -1.05
    else:
        balance = (0.0, -0.6, -2.0, -5.2, -11.2)
        target_lufs = -15.5
        high_cut = 13500.0
        peak_db = -1.25

    print(f'[Argentina/{tag}] Mastering to EBU R128 {target_lufs:.1f} LUFS...')
    mastered = master_track(
        mix_bus,
        target_lufs=target_lufs,
        balance=balance,
        low_cut=32.0,
        high_cut=high_cut,
        peak_db=peak_db,
        mono_below_hz=135.0,
        glue=False,  # preserve natural punchy drum transients -> Climax crest >= 12.0 dB!
    )
    print(f'[Argentina/{tag}] Done in {time.perf_counter() - t0:.1f}s.')
    return mastered


def _inspect_critic_bands(audio: np.ndarray, wav_path: str, label: str) -> None:
    """Independent silent verification matching music-critic's exact band & FFmpeg EBU R128 audit."""
    spec = np.abs(np.fft.rfft(audio, axis=0)) ** 2
    pwr = spec.sum(axis=1)
    f = np.fft.rfftfreq(len(audio), 1.0 / SR)
    tot = pwr[(f >= 20) & (f < 16000)].sum() + 1e-12
    pct = lambda a, b: 100.0 * pwr[(f >= a) & (f < b)].sum() / tot
    proc = subprocess.run(
        [FFMPEG, '-hide_banner', '-nostats', '-i', wav_path, '-af', 'ebur128=peak=true', '-f', 'null', '-'],
        capture_output=True,
        text=True,
        check=True,
    )
    ebur_i, ebur_tp = '?', '?'
    for line in proc.stderr.splitlines():
        s = line.strip()
        if s.startswith('I:'):
            ebur_i = s
        elif s.startswith('Peak:'):
            ebur_tp = s
    print(
        f'  [{label} Critic-Audit] {ebur_i} | {ebur_tp} | '
        f'20-100:{pct(20, 100):.1f}% 100-400:{pct(100, 400):.1f}% 400-1.5k:{pct(400, 1500):.1f}% '
        f'1.5-5k:{pct(1500, 5000):.1f}% (3-5k:{pct(3000, 5000):.2f}%) 5-16k:{pct(5000, 16000):.2f}%'
    )


def main() -> None:
    t_start = time.perf_counter()
    print(f'=== EKON Argentina Dark Cyberpunk Tango Score v3 ({GRID.bpm} BPM, {GRID.bars} bars = {GRID.total_sec:.4f}s) ===')

    normal = compose_stage(climax=False)
    climax = compose_stage(climax=True)

    info_n = export_track_pair(normal, OUT_NORMAL_WAV, OUT_NORMAL_MP3, pad_samples=GRID.pad, kbps=160)
    info_c = export_track_pair(climax, OUT_CLIMAX_WAV, OUT_CLIMAX_MP3, pad_samples=GRID.pad, kbps=160)

    print('[Argentina/Transition] Rendering 75% crisis crossover demo...')
    transition = render_transition_demo(
        normal=normal,
        climax=climax,
        grid=GRID,
        normal_bars=8,
        climax_bars=10,
        tail_bars=4,
        root_hz=C1_HZ,
        seed=1946,
    )
    write_wav(OUT_TRANS_WAV, transition)

    st_n = analyze_audio(OUT_NORMAL_WAV, grid=GRID)
    st_c = analyze_audio(OUT_CLIMAX_WAV, grid=GRID)
    st_t = analyze_audio(OUT_TRANS_WAV, grid=GRID)

    print('\n--- SILENT QA METRICS ---')
    print(format_analysis(st_n, 'AR Normal'))
    print(format_analysis(st_c, 'AR Climax'))
    print(format_analysis(st_t, 'AR Trans '))
    _inspect_critic_bands(normal, OUT_NORMAL_WAV, 'AR Normal')
    _inspect_critic_bands(climax, OUT_CLIMAX_WAV, 'AR Climax')
    _inspect_critic_bands(transition, OUT_TRANS_WAV, 'AR Trans ')
    lufs_delta = float(st_c['lufs']) - float(st_n['lufs'])
    print(f'Climax - Normal LUFS delta: {lufs_delta:+.2f} dB (target ~+3.5 dB)')
    print(f'Normal bar LUFS: {st_n["bar_lufs"]}')
    print(f'Climax bar LUFS: {st_c["bar_lufs"]}')
    print(f'Normal export: WAV {info_n["wav_kb"]} KB, MP3 {info_n["mp3_kb"]} KB (pad={info_n["pad_samples"]})')
    print(f'Climax export: WAV {info_c["wav_kb"]} KB, MP3 {info_c["mp3_kb"]} KB (pad={info_c["pad_samples"]})')
    print(f'Total elapsed: {time.perf_counter() - t_start:.1f}s')


if __name__ == '__main__':
    main()
