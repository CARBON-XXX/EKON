"""EKON Main Menu / Start Screen BGM Composer (`compose_menu.py` — v3 Round-2 Revision).

Track spec:
  - Grid: 105 BPM, 24 bars (54.857s exact loop; beat=25200, step=6300, bar=100800 @ 44.1 kHz)
  - Key:  D Minor / D Phrygian (D1=36.71 Hz, D2=73.42 Hz)
  - Style: Buckshot Roulette razor-crisp underground industrial pulse x Brigador "Solo Nobre" /
           "A New Age" monumental dark analog grandeur.
  - Round-2 Fixes (addressing @music-critic #10):
      1. Un-muffled dark industrial spectrum: trim excess 20-100 Hz sub buildup (~33-37%), open
         crisp dark transients across 1.5-5 kHz (~11-14%) and 5-14 kHz (~2-4%) via tight kick
         knock, cracking 80s gated concrete snare, dark metallic hats & clockwork vault relays.
      2. Rebuilt Act III climax lead: replaced thin/buzzy high FM lead with a towering, wide,
         octave-thickened dark Oberheim/Moog analog brass heroic lead recessed into cathedral
         space — monumental, warm, roaring, zero 1.5-3 kHz buzz.
      3. Energized Bars 0-7 (~-15.2 LUFS right at 0:00) + decisive Bar 23 turnaround fill
         (timpani + war-tom roll + brass resolution swell) for zero energy cliff at loop wrap.
      4. Calibrated to exact EBU R128 Integrated -14.7 LUFS, True Peak <= -1.2 dBTP.
  - Outputs:
      WAV: 游戏设计/BGM配乐小样/00_主界面开始_Menu_Start.wav (bare seamless loop)
      MP3: game/public/assets/audio/music/tracks/menu.mp3 (1-beat pad = 25200 samples, 160 kbps)
"""

from __future__ import annotations

import os
import sys
import time

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import synth_lib as sl  # noqa: E402

GRID = sl.TRACK_GRIDS['menu']  # 105 BPM, 24 bars (beat=25200, step=6300, bar=100800)

WAV_OUT = os.path.join(sl.WAV_ARCHIVE_DIR, '00_主界面开始_Menu_Start.wav')
MP3_OUT = os.path.join(sl.MP3_TRACKS_DIR, 'menu.mp3')

# ---------------------------------------------------------------------------
# 8-Bar Monumental D Minor / D Phrygian Harmonic Cycle (repeated x3 = 24 bars)
# ---------------------------------------------------------------------------
BASS_ROOT_BY_BAR = ('D2', 'D2', 'D2', 'C2', 'Bb1', 'Bb1', 'G1', 'Eb2')

ORGAN_CHORDS_2BAR = (
    ('D2', 'A2', 'D3', 'F3'),       # Bars 0-1: Dm iron cathedral
    ('D2', 'Bb2', 'D3', 'F3'),      # Bars 2-3: Dm(b6)/D -> gathering shadow
    ('Bb1', 'F2', 'Bb2', 'D3'),     # Bars 4-5: BbMaj monumental grandeur
    ('G1', 'D2', 'A2', 'Eb3'),      # Bars 6-7: Gm -> Phrygian Eb/A crush
)

BRASS_CHORDS_BY_BAR = (
    ('D2', 'A2', 'D3', 'F3'),       # Bar 0: Dm
    ('D2', 'A2', 'E3', 'F3'),       # Bar 1: Dm(add9)
    ('D2', 'Bb2', 'D3', 'F3'),      # Bar 2: Dm(b6)/D
    ('C2', 'G2', 'C3', 'E3'),       # Bar 3: C5 dark shadow turn
    ('Bb1', 'F2', 'Bb2', 'D3'),     # Bar 4: Bb monumental
    ('Bb1', 'F2', 'A2', 'D3'),      # Bar 5: BbMaj7 dark majesty
    ('G1', 'D2', 'G2', 'Bb2'),      # Bar 6: Gm7 pressure build
    ('Eb2', 'A2', 'Db3', 'Eb3'),    # Bar 7: Eb(b2)/A7(b9) Phrygian resolve -> Dm
)

STRING_CHORDS_2BAR = (
    ('D3', 'F3', 'A3'),             # Bars 0-1
    ('D3', 'F3', 'Bb3'),            # Bars 2-3
    ('Bb2', 'D3', 'A3'),            # Bars 4-5
    ('G2', 'Bb2', 'E3'),            # Bars 6-7
)


def _heroic_brass_lead(
    nt: str,
    dur_steps: float,
    glide_from: str | None,
    climax: bool,
    seed: int,
) -> np.ndarray:
    """Wide, towering dark Oberheim-Moog octave-stacked heroic brass lead.
    Zero thin 1.5-3 kHz FM buzz: built from warm detuned analog saw/pulse brass voices
    + muscular octave-below Moog body, smoothly shaped for grand cathedral projection.
    """
    sec_n = GRID.steps_to_sec(dur_steps + 0.42)
    f0 = sl.note_hz(nt)

    # Core Layer 1: Wide 7-voice Oberheim heroic brass horn (unison + octave below in climax!)
    horn_freqs = [f0, f0 * 0.5] if climax else [f0, f0 * 0.5]
    brass_horn = sl.oberheim_brass(
        horn_freqs,
        sec=sec_n,
        cut_lo=340.0,
        cut_hi=2600.0 if climax else 2050.0,
        swell_s=0.065 if climax else 0.09,
        release_s=min(0.16, sec_n * 0.28),
        res=1.32,
        drive_amt=2.35 if climax else 2.05,
        detune=0.0065,
        voices=7 if climax else 5,
        stereo_width=0.74,
        seed=seed,
    )

    # Core Layer 2: Warm roaring Moog analog unison lead with subtle portamento glide (zero FM buzz!)
    fg = sl.note_hz(glide_from) if glide_from else None
    moog_core = sl.moog_bass(
        f0,
        sec=sec_n,
        cutoff_start=2350.0 if climax else 1850.0,
        cutoff_end=980.0 if climax else 760.0,
        decay_s=max(0.18, sec_n * 0.42),
        res=1.45,
        drive_amt=2.20 if climax else 1.90,
        sub_mix=0.45,
        pw=0.40,
        glide_from=fg,
        octave_double=False,
        seed=seed + 37,
    )
    moog_st = sl.stereo_chorus(moog_core, depth_ms=2.6, rate_hz=0.35, wet=0.42, seed=seed + 71)

    # Subtle noble air sheen above 3.5 kHz so it feels cinematic & open, while smoothing 2.1 kHz
    combined = brass_horn * 0.68 + moog_st * 0.44
    combined = sl.eq(
        combined,
        ('high', 150.0),
        ('peak', 620.0, 0.9, 2.2),       # rich brass chest
        ('peak', 2250.0, 1.3, -2.8),     # tame buzzy upper-mid clash
        ('highshelf', 3800.0, 0.7, 2.0), # noble analog brass sheen
        ('low', 7200.0),
    )
    return sl.edges(combined, 0.014, min(0.08, sec_n * 0.25))


def compose_menu() -> np.ndarray:
    t0 = time.perf_counter()
    r = sl.dice(403)
    bars = GRID.bars

    kick_bus = sl.Loop(GRID)
    snare_bus = sl.Loop(GRID)
    perc_bus = sl.Loop(GRID)
    sub_bus = sl.Loop(GRID)
    bass_bus = sl.Loop(GRID)
    organ_bus = sl.Loop(GRID)
    brass_bus = sl.Loop(GRID)
    strings_bus = sl.Loop(GRID)
    arp_bus = sl.Loop(GRID)
    lead_bus = sl.Loop(GRID)
    fx_bus = sl.Loop(GRID)

    # Pre-synthesize razor-crisp dark industrial drums (tight 2-4 kHz knock + cracking 80s snare!)
    k_main = sl.industrial_kick(punch=1.12, sub_hz=47.0, click_amt=0.78, iron_amt=0.26, decay_s=0.25, drive_amt=1.80, variant=0)
    k_ghost = sl.industrial_kick(punch=0.92, sub_hz=49.0, click_amt=0.62, iron_amt=0.18, decay_s=0.19, drive_amt=1.58, variant=1)

    sn_big = sl.gated_snare(gate_ms=225.0, shell_hz=184.0, iron_amt=0.58, wet=0.66, drive_amt=1.92, variant=0)
    sn_alt = sl.gated_snare(gate_ms=210.0, shell_hz=190.0, iron_amt=0.52, wet=0.60, drive_amt=1.85, variant=1)
    sn_tight = sl.gated_snare(gate_ms=165.0, shell_hz=192.0, iron_amt=0.52, wet=0.52, drive_amt=1.80, variant=2)

    tom_hi = sl.war_tom(122.0, gate_ms=185.0, wet=0.46, drive_amt=2.0, variant=0)
    tom_mid = sl.war_tom(90.0, gate_ms=200.0, wet=0.48, drive_amt=2.0, variant=1)
    tom_lo = sl.war_tom(64.0, gate_ms=220.0, wet=0.52, drive_amt=2.1, variant=2)

    hats_c = [sl.dark_hat(open_=False, decay_s=0.036, bright_hz=11800.0, variant=i) for i in range(4)]
    hat_o = sl.dark_hat(open_=True, decay_s=0.150, bright_hz=11200.0, variant=2)
    # Dark industrial metallic crash / vault ring for Act downbeats
    crash_raw = sl.eq(
        sl.plate(888, 290.0, 1.9, 1.45, bright=0.92, damping=7200.0, contact=0.00025, count=64)
        + sl.noise(889, 1.9, tilt=1.5) * sl.fall(sl.samples(1.9), 1.35) * 0.45,
        ('high', 2400.0), ('low', 11500.0), ('peak', 5600.0, 1.0, 2.5),
    )
    crash_st = sl.stereo_chorus(crash_raw, depth_ms=3.0, rate_hz=0.4, wet=0.5, seed=88) * 0.55

    timp_d = sl.timpani_hit(sl.note_hz('D2'), sec=1.75, hardness=0.84, drive_amt=1.65, seed=11)
    timp_a = sl.timpani_hit(sl.note_hz('A1'), sec=1.50, hardness=0.82, drive_amt=1.60, seed=12)
    timp_bb = sl.timpani_hit(sl.note_hz('Bb1'), sec=1.65, hardness=0.82, drive_amt=1.60, seed=13)
    timp_eb = sl.timpani_hit(sl.note_hz('Eb2'), sec=1.35, hardness=0.86, drive_amt=1.65, seed=14)

    # Sharp EKON vault/clockwork percussion (open up to 8.8 kHz for tactile bite!)
    clicks = [sl.industrial_perc(k, rate=rt, high_hz=620.0, low_hz=9200.0)
              for k, rt in (('key1', 1.18), ('key2', 1.02), ('key4', 1.12), ('key6', 1.28))]
    bolt_l = sl.industrial_perc('bolt', rate=0.92, high_hz=420.0, low_hz=8400.0)
    latch_r = sl.industrial_perc('latch', rate=0.98, high_hz=460.0, low_hz=8800.0)
    press_hit = sl.industrial_perc('press', rate=0.94, high_hz=320.0, low_hz=7600.0)
    shut_hit = sl.industrial_perc('shut', rate=0.96, high_hz=340.0, low_hz=8200.0)
    iron_boom = sl.eq(sl.strike('iron', 0.48), ('high', 120.0), ('low', 3600.0))

    # -----------------------------------------------------------------------
    # 1. RHYTHM SECTION (Unmistakable 105 BPM Buckshot Roulette x Brigador Drive)
    # -----------------------------------------------------------------------
    kick_steps: list[int] = []

    for bar in range(bars):
        act = bar // 8       # 0: Gripping Vault Drive, 1: Monumental Rise, 2: Sovereign Apex
        m8 = bar % 8
        s0 = bar * 16

        # --- Kicks (authoritative from beat 1 of Bar 0!) ---
        k_pat = [0, 4, 8, 12]
        if act == 0:
            if m8 in (1, 3, 5):
                k_pat.append(14)
            if m8 == 7:
                k_pat = [0, 4, 8, 10]
            k_g = 1.00
        elif act == 1:
            if m8 in (1, 5):
                k_pat.append(14)
            if m8 == 3:
                k_pat.append(10)
            if m8 == 7:
                k_pat = [0, 4, 8, 10]
            k_g = 1.04
        else:
            if m8 in (1, 3, 5):
                k_pat.append(14)
            if m8 == 4:
                k_pat.append(6)
            if m8 == 7:
                # Decisive turnaround bar driving cleanly into Bar 0!
                k_pat = [0, 4, 8, 10]
            k_g = 1.08

        for s in k_pat:
            kick_bus.put(s0 + s, k_main if s % 4 == 0 else k_ghost, gain=k_g if s % 4 == 0 else k_g * 0.74)
            kick_steps.append(s0 + s)

        # --- Cracking 80s Gated Concrete Snares & War-Toms ---
        if act == 0:
            # Immediate cracking industrial backbeat on 2 & 4 right from Bar 0!
            for s in (4, 12):
                if m8 == 7 and s == 12:
                    continue
                if bar < 4:
                    snare_bus.put(s0 + s, sn_tight, gain=0.74 if s == 4 else 0.84)
                    perc_bus.put(s0 + s, press_hit if s == 4 else shut_hit, gain=0.40, pan=-0.16 if s == 4 else 0.16)
                else:
                    snare_bus.put(s0 + s, sn_alt if s == 4 else sn_big, gain=0.86 if s == 4 else 0.92)
            if m8 == 7:
                snare_bus.put(s0 + 10, tom_hi, gain=0.72, pan=-0.38)
                snare_bus.put(s0 + 12, tom_mid, gain=0.84, pan=0.0)
                snare_bus.put(s0 + 14, tom_lo, gain=0.94, pan=0.34)
                snare_bus.put(s0 + 15, sn_big, gain=0.78)
        elif act == 1:
            for s in (4, 12):
                if m8 == 7 and s == 12:
                    continue
                snare_bus.put(s0 + s, sn_big if bar % 2 == 0 else sn_alt, gain=0.96)
            if m8 == 7:
                snare_bus.put(s0 + 10, tom_hi, gain=0.78, pan=-0.38)
                snare_bus.put(s0 + 12, tom_mid, gain=0.88, pan=-0.05)
                snare_bus.put(s0 + 14, tom_lo, gain=0.98, pan=0.32)
                snare_bus.put(s0 + 15, sn_big, gain=0.86)
        else:
            for s in (4, 12):
                if m8 == 7 and s == 12:
                    continue
                snare_bus.put(s0 + s, sn_big if bar % 2 == 0 else sn_alt, gain=1.04)
            if m8 in (1, 5):
                perc_bus.put(s0 + 15, shut_hit, gain=0.34, pan=0.36)
            if m8 == 3:
                snare_bus.put(s0 + 14, tom_mid, gain=0.74, pan=-0.26)
                snare_bus.put(s0 + 15, tom_lo, gain=0.82, pan=0.30)
            if m8 == 7:
                # Decisive Bar-23 turnaround fill slamming back into Bar 0 Beat 1!
                snare_bus.put(s0 + 10, tom_hi, gain=0.80, pan=-0.40)
                snare_bus.put(s0 + 12, tom_mid, gain=0.88, pan=-0.12)
                snare_bus.put(s0 + 13, tom_mid, gain=0.76, pan=0.12)
                snare_bus.put(s0 + 14, tom_lo, gain=0.98, pan=0.36)
                snare_bus.put(s0 + 15, sn_big, gain=0.92)

        # --- Crisp Dark Hats & Mechanical War-Room Clockwork (Live from 0:00!) ---
        for s in range(16):
            if s % 2 == 0:
                clk = clicks[(s // 2 + bar) % len(clicks)]
                clk_g = (0.26 if s % 4 == 0 else 0.17) * (1.05 if act == 0 else 0.92)
                perc_bus.put(s0 + s, clk, gain=clk_g, pan=-0.36 if (s // 2) % 2 == 0 else 0.36)

            hat_scale = (0.30, 0.34, 0.38)[act]
            accent = (1.00, 0.44, 0.80, 0.52)[s % 4] * r.uniform(0.90, 1.08)
            perc_bus.put(s0 + s, hats_c[(s + bar) % 4], gain=hat_scale * accent, pan=0.24 if s % 2 else -0.22)

            # Open dark industrial hat on every offbeat 8th right from Bar 0!
            if s % 4 == 2 and not (m8 == 7 and s >= 12):
                o_gain = 0.28 if act == 0 else (0.34 if act == 1 else 0.38)
                perc_bus.put(s0 + s, hat_o, gain=o_gain, pan=0.32)

        # Metallic vault-bolt counter-rhythm (3-against-4 industrial precision from Bar 2 onward)
        if bar >= 2 and m8 != 7:
            for s, p_v in ((3, -0.48), (6, 0.50), (11, -0.44), (14, 0.48)):
                perc_bus.put(s0 + s, bolt_l if p_v < 0 else latch_r, gain=0.24 if act == 0 else (0.28 if act == 1 else 0.32), pan=p_v)

        # --- Monumental Timpani, Dark Crash & Vault Iron Structural Accents ---
        if m8 == 0:
            fx_bus.put(s0, timp_d, gain=0.88 if act == 0 else (0.94 if act == 1 else 1.02))
            fx_bus.put(s0, iron_boom, gain=0.48 if act == 0 else 0.54)
            fx_bus.put(s0, crash_st, gain=0.44 if act == 0 else (0.54 if act == 1 else 0.62))
        elif m8 == 4:
            fx_bus.put(s0, timp_bb, gain=0.72 if act == 0 else 0.84)
            if act >= 1:
                fx_bus.put(s0, crash_st, gain=0.32)
        elif m8 == 7:
            fx_bus.put(s0, timp_eb, gain=0.68 if act == 0 else 0.80)
            # Authoritative timpani turnaround roll into Beat 1 of the next Act / Loop!
            for s_r, g_r in ((10, 0.34), (12, 0.48), (13, 0.58), (14, 0.72), (15, 0.86)):
                fx_bus.put(s0 + s_r, timp_a, gain=g_r * (0.85 if act == 0 else 1.0))

    # -----------------------------------------------------------------------
    # 2. TIGHT SUB PEDAL & ROARING 16TH-NOTE MOOG ANALOG BASSLINE
    # -----------------------------------------------------------------------
    bass_cache: dict[tuple[str, int, bool], np.ndarray] = {}

    def get_bass(note_name: str, open_lvl: float, accent: float, oct_dbl: bool, seed: int) -> np.ndarray:
        bucket = int(round(open_lvl * 8)) * 10 + int(round(accent * 4))
        key = (note_name, bucket, oct_dbl)
        if key not in bass_cache:
            f0 = sl.note_hz(note_name)
            # Open cutoff enough so the Moog growls with unmistakable analog grit in 300-2200 Hz!
            c_hi = 760.0 + 1550.0 * open_lvl * (0.65 + 0.35 * accent)
            c_lo = 165.0 + 130.0 * open_lvl
            bass_cache[key] = sl.moog_bass(
                f0,
                sec=GRID.steps_to_sec(1.06),
                cutoff_start=c_hi,
                cutoff_end=c_lo,
                decay_s=0.056 + 0.024 * accent,
                res=2.25,
                drive_amt=2.70 if not oct_dbl else 2.95,
                sub_mix=0.44,  # controlled sub so 20-100 Hz stays tight (~34%), never bloats to 51%!
                pw=0.36,
                octave_double=oct_dbl,
                seed=seed,
            )
        return bass_cache[key]

    bass_acc_a = (0.78, 0.58, 1.00, 0.76, 0.76, 0.58, 0.98, 0.74, 0.80, 0.58, 1.00, 0.78, 0.82, 0.62, 0.98, 0.86)
    bass_acc_b = (0.80, 0.60, 1.00, 0.78, 0.74, 0.62, 0.98, 0.76, 0.82, 0.60, 1.00, 0.80, 0.88, 0.70, 1.00, 0.90)

    # Controlled subterranean sub-pedal (keeps foundation massive without overwhelming mids/highs)
    sub_notes_2bar = ('D1', 'D1', 'Bb1', 'G1')
    for b in range(0, bars, 2):
        idx = (b % 8) // 2
        act = b // 8
        sp = sl.sub_pedal(sl.note_hz(sub_notes_2bar[idx]), GRID.bars_to_sec(2.05), swell_s=0.14, drive_amt=1.55, harmonic_grit=0.26, seed=50 + b)
        sub_bus.put(b * 16, sp, gain=0.28 if act == 0 else (0.31 if act == 1 else 0.34))

    for bar in range(bars):
        act = bar // 8
        m8 = bar % 8
        s0 = bar * 16
        root = BASS_ROOT_BY_BAR[m8]
        mask = bass_acc_a if bar % 2 == 0 else bass_acc_b

        if act == 0:
            open_lvl = 0.54 + 0.22 * (m8 / 7.0)
        elif act == 1:
            open_lvl = 0.68 + 0.18 * (m8 / 7.0)
        else:
            open_lvl = 0.84 + 0.14 * (m8 / 6.0) if m8 < 7 else 0.74

        oct_dbl = (act == 2)

        for s, acc in enumerate(mask):
            note = root
            if m8 == 1 and s in (14, 15):
                note = 'C2'
            elif m8 == 3 and s in (14, 15):
                note = 'B1' if act == 2 else 'C2'
            elif m8 == 5 and s in (12, 13, 14, 15):
                note = 'A1'
            elif m8 == 6 and s >= 8:
                note = 'A1'
            elif m8 == 7:
                if 8 <= s < 14:
                    note = 'A1'
                elif s >= 14:
                    note = 'Db2' if act >= 1 else 'A1'

            sig = get_bass(note, open_lvl, acc, oct_dbl, seed=120 + m8 * 17 + s)
            g = (0.58 if act == 0 else (0.61 if act == 1 else 0.64)) * acc
            bass_bus.put(s0 + s, sig, gain=g)

    # -----------------------------------------------------------------------
    # 3. MONUMENTAL CATHEDRAL ORGAN, WIDE OBERHEIM BRASS & DARK CELLO STRINGS
    # -----------------------------------------------------------------------
    for bar in range(0, bars, 2):
        act = bar // 8
        c_idx = (bar % 8) // 2
        dur = GRID.bars_to_sec(2.16)

        org_freqs = sl.chord_hz(ORGAN_CHORDS_2BAR[c_idx])
        if act == 0:
            stops, sgains, cut = (0.5, 1.0, 2.0, 3.0, 4.0), (0.62, 1.0, 0.62, 0.28, 0.18), 2650.0
            og = 0.72
        elif act == 1:
            stops, sgains, cut = (0.5, 1.0, 2.0, 3.0, 4.0), (0.64, 1.0, 0.62, 0.30, 0.20), 2850.0
            og = 0.68
        else:
            stops, sgains, cut = (0.5, 1.0, 2.0, 3.0, 4.0), (0.68, 1.0, 0.68, 0.36, 0.24), 3200.0
            og = 0.78
        org = sl.dark_organ(org_freqs, dur, stops=stops, stop_gains=sgains, cutoff=cut, swell_s=0.14, wind_noise=0.042, drive_amt=1.55, seed=300 + bar)
        organ_bus.put(bar * 16, org, gain=og)

        str_freqs = sl.chord_hz(STRING_CHORDS_2BAR[c_idx])
        bright = 0.62 if act == 0 else (0.72 if act == 1 else 0.82)
        st_sig = sl.dark_strings(str_freqs, dur, swell_s=0.38, vibrato_hz=4.9, vibrato_cents=11.0, brightness=bright, seed=420 + bar)
        strings_bus.put(bar * 16, st_sig, gain=0.54 if act == 0 else (0.58 if act == 1 else 0.64))

    # Wide 7-voice Oberheim OB-Xa Brass Wall (rich, open, monumental across all 24 bars!)
    for bar in range(bars):
        act = bar // 8
        m8 = bar % 8

        if act == 0:
            if m8 in (0, 2, 4, 6):
                ch = ('D2', 'A2', 'D3', 'F3') if m8 == 0 else BRASS_CHORDS_BY_BAR[m8]
                br = sl.oberheim_brass(
                    sl.chord_hz(ch),
                    GRID.bars_to_sec(2.15),
                    cut_lo=280.0, cut_hi=1750.0 if m8 in (0, 4) else 1550.0,
                    swell_s=0.18 if m8 == 0 else 0.42,
                    res=1.40, drive_amt=2.35, voices=7, seed=510 + bar,
                )
                brass_bus.put(bar * 16, br, gain=0.74 if m8 == 0 else 0.66)
        elif act == 1:
            if m8 in (0, 2, 4):
                br = sl.oberheim_brass(
                    sl.chord_hz(BRASS_CHORDS_BY_BAR[m8]),
                    GRID.bars_to_sec(2.15),
                    cut_lo=300.0, cut_hi=2100.0, swell_s=0.30, res=1.45, drive_amt=2.40, voices=7, seed=520 + bar,
                )
                brass_bus.put(bar * 16, br, gain=0.78)
            elif m8 in (6, 7):
                br = sl.oberheim_brass(
                    sl.chord_hz(BRASS_CHORDS_BY_BAR[m8]),
                    GRID.bars_to_sec(1.15),
                    cut_lo=320.0, cut_hi=2350.0, swell_s=0.16, res=1.48, drive_amt=2.50, voices=7, seed=530 + bar,
                )
                brass_bus.put(bar * 16, br, gain=0.84)
        else:
            # Act III: towering Brigador brass chords; Bar 23 swells decisively into Bar 0!
            c_hi = 2550.0 if m8 < 7 else 2400.0
            sw = 0.14 if m8 in (0, 4, 6) else (0.36 if m8 == 7 else 0.26)
            br = sl.oberheim_brass(
                sl.chord_hz(BRASS_CHORDS_BY_BAR[m8]),
                GRID.bars_to_sec(1.18),
                cut_lo=320.0, cut_hi=c_hi, swell_s=sw, res=1.46, drive_amt=2.55, voices=7, seed=540 + bar,
            )
            brass_bus.put(bar * 16, br, gain=0.88 if m8 < 7 else 0.84)

    # -----------------------------------------------------------------------
    # 4. RAZOR-CRISP INDUSTRIAL FM SEQUENCER ARP (Live from Bar 0 for Instant Grip!)
    # -----------------------------------------------------------------------
    arp_cache: dict[tuple[str, str, int], np.ndarray] = {}

    def get_arp(note_name: str, style: str, bright: int, seed: int) -> np.ndarray:
        key = (note_name, style, bright)
        if key not in arp_cache:
            # Clear dark presence in 2.6-4.8 kHz so the war-room sequencer cuts cleanly!
            c_hi = 2800.0 + 750.0 * bright
            arp_cache[key] = sl.synth_arp(
                sl.note_hz(note_name),
                sec=GRID.steps_to_sec(1.32),
                style=style,
                cutoff_start=c_hi,
                cutoff_end=460.0,
                decay_s=0.052,
                fm_ratio=2.0,
                fm_index=2.5 + 0.35 * bright,
                res=2.0,
                drive_amt=1.90,
                seed=seed,
            )
        return arp_cache[key]

    arp_chords_by_bar = (
        ('D4', 'A4', 'F4', 'A4', 'D4', 'E4', 'F4', 'A4'),
        ('D4', 'A4', 'F4', 'E4', 'D4', 'A3', 'D4', 'F4'),
        ('D4', 'Bb4', 'F4', 'Bb4', 'D4', 'A4', 'F4', 'D4'),
        ('C4', 'G4', 'E4', 'G4', 'C4', 'A4', 'E4', 'C4'),
        ('Bb3', 'F4', 'D4', 'F4', 'Bb3', 'A4', 'F4', 'D4'),
        ('Bb3', 'F4', 'D4', 'A4', 'F4', 'D4', 'C4', 'A3'),
        ('G3', 'D4', 'Bb4', 'D4', 'A3', 'E4', 'G4', 'A4'),
        ('Eb4', 'Bb4', 'G4', 'Eb4', 'A3', 'Db4', 'E4', 'A4'),
    )

    for bar in range(bars):
        act = bar // 8
        m8 = bar % 8
        seq_notes = arp_chords_by_bar[m8]
        s0 = bar * 16

        if act == 0:
            # Starts immediately on Bar 0 (8th-note icy radar pulse -> fuller in bars 4-7)
            for i, nt in enumerate(seq_notes):
                sig = get_arp(nt, 'fm_cold', 1 if bar >= 4 else 0, seed=600 + i + m8 * 8)
                g = (0.28 if i % 2 == 0 else 0.21) * (0.88 if bar < 4 else 1.0)
                arp_bus.put(s0 + i * 2, sig, gain=g, pan=-0.50 if i % 2 == 0 else 0.50)
        elif act == 1:
            for i, nt in enumerate(seq_notes):
                sig = get_arp(nt, 'fm_cold', 1, seed=610 + i + m8 * 8)
                arp_bus.put(s0 + i * 2, sig, gain=0.33 if i % 2 == 0 else 0.25, pan=-0.54 if i % 2 == 0 else 0.54)
                if i in (2, 6):
                    sig_g = get_arp(seq_notes[(i + 1) % 8], 'ebm', 1, seed=618 + i)
                    arp_bus.put(s0 + i * 2 + 1, sig_g, gain=0.20, pan=0.40 if i == 2 else -0.40)
        else:
            limit = 16 if m8 < 7 else 12
            for s in range(limit):
                nt = seq_notes[s % len(seq_notes)]
                style = 'fm_cold' if s % 2 == 0 else 'ebm'
                sig = get_arp(nt, style, 2, seed=620 + s + m8 * 16)
                g = (0.36 if s % 4 == 0 else (0.27 if s % 2 == 0 else 0.20))
                arp_bus.put(s0 + s, sig, gain=g, pan=0.58 * (-1 if s % 2 == 0 else 1))

    # -----------------------------------------------------------------------
    # 5. TOWERING DARK OBERHEIM-MOOG HEROIC BRASS THEME (Wide, Warm, Monumental!)
    # -----------------------------------------------------------------------
    # Act II (Bars 8-15): Commanding dark horn motif in warm D4-G4 register
    theme_act2 = (
        (0, 0,  6.0, 'D4', None),
        (0, 8,  4.0, 'F4', None),
        (0, 12, 4.0, 'E4', 'F4'),
        (1, 0,  8.0, 'D4', 'E4'),
        (1, 12, 4.0, 'A3', None),
        (2, 0,  8.0, 'Bb3', 'A3'),
        (2, 10, 6.0, 'D4', None),
        (3, 0,  8.0, 'C4', 'D4'),
        (3, 12, 4.0, 'A3', None),
        (4, 0,  6.0, 'Bb3', None),
        (4, 6,  2.0, 'D4', None),
        (4, 8,  8.0, 'F4', 'D4'),
        (5, 0,  6.0, 'E4', 'F4'),
        (5, 6,  6.0, 'D4', 'E4'),
        (6, 0,  6.0, 'G4', None),
        (6, 8,  4.0, 'F4', 'G4'),
        (6, 12, 4.0, 'E4', 'F4'),
        (7, 0,  6.0, 'Eb4', 'E4'),
        (7, 8,  6.0, 'Db4', 'Eb4'),
    )

    # Act III (Bars 16-23): Sovereign Anthem — roaring octave-stacked brass lead (D4-Bb4 + D3-Bb3)
    theme_act3 = (
        (0, 0,  6.0, 'D4', 'Db4'),
        (0, 6,  2.0, 'F4', None),
        (0, 8,  4.0, 'A4', 'F4'),
        (0, 12, 4.0, 'G4', 'A4'),
        (1, 0,  8.0, 'F4', 'G4'),
        (1, 10, 6.0, 'E4', 'F4'),
        (2, 0,  8.0, 'F4', 'E4'),
        (2, 10, 6.0, 'D4', None),
        (3, 0,  8.0, 'E4', 'D4'),
        (3, 12, 4.0, 'C4', None),
        (4, 0,  6.0, 'D4', 'C4'),
        (4, 6,  2.0, 'F4', None),
        (4, 8,  8.0, 'Bb4', 'F4'),
        (5, 0,  6.0, 'A4', 'Bb4'),
        (5, 6,  6.0, 'F4', 'A4'),
        (6, 0,  6.0, 'G4', None),
        (6, 6,  2.0, 'F4', None),
        (6, 8,  4.0, 'E4', 'F4'),
        (6, 12, 4.0, 'D4', 'E4'),
        (7, 0,  6.0, 'Eb4', 'D4'),
        (7, 8,  6.0, 'A3', 'Eb4'),
    )

    for idx, (b_off, st, dur_s, nt, gl) in enumerate(theme_act2):
        sig = _heroic_brass_lead(nt, dur_s, gl, climax=False, seed=700 + idx)
        lead_bus.put((8 + b_off) * 16 + st, sig, gain=0.56)

    for idx, (b_off, st, dur_s, nt, gl) in enumerate(theme_act3):
        sig = _heroic_brass_lead(nt, dur_s, gl, climax=True, seed=800 + idx)
        lead_bus.put((16 + b_off) * 16 + st, sig, gain=0.66 if b_off < 7 else 0.58)

    # -----------------------------------------------------------------------
    # 6. ATMOSPHERIC TRANSITION RISERS (Bars 7, 15, and subtle Bar 23 loop-pull)
    # -----------------------------------------------------------------------
    for rise_bar, g_r in ((7, 0.30), (15, 0.36), (23, 0.28)):
        sec_r = GRID.bars_to_sec(1.0)
        riser = sl.sweep(
            sl.noise(910 + rise_bar, sec_r),
            np.geomspace(260.0, 2200.0, 20),
            np.geomspace(980.0, 7800.0, 20),
        )
        riser *= sl.bend(sec_r, (0.0, 0.0), (sec_r * 0.72, 0.36), (sec_r - 0.022, 1.0), (sec_r, 0.0))
        fx_bus.put(rise_bar * 16, riser, gain=g_r)

    # -----------------------------------------------------------------------
    # 7. BUS PROCESSING, CLEAN SEPARATION & OPEN DARK CINEMATIC MIX
    # -----------------------------------------------------------------------
    kick_raw = kick_bus.render()
    # Tight dark cellar kick rumble (strictly controlled so 20-100 Hz stays punchy, not bloated!)
    rumble = sl.around(
        kick_raw,
        lambda y: sl.eq(
            sl.convolve(y.mean(axis=1), sl.room_impulse(37, 0.72, 0.90))[:len(y)],
            ('high', 44.0), ('low', 115.0),
        ),
        lead=0.95,
    )
    rumble_st = sl.ensure_stereo(rumble) / max(1e-6, float(np.abs(rumble).max()))
    rumble_st = sl.drive(rumble_st, 1.65) * sl.sidechain_duck(GRID, kick_steps, depth=0.94, release_s=0.13)

    duck_bass = sl.sidechain_duck(GRID, kick_steps, depth=0.58, release_s=0.12)
    duck_pads = sl.sidechain_duck(GRID, kick_steps, depth=0.38, release_s=0.14)
    duck_lead = sl.sidechain_duck(GRID, kick_steps, depth=0.22, release_s=0.10)

    # Rolling Moog bass: rock-solid mono below 165 Hz, roaring analog grit above
    bass_sig = bass_bus.render() * duck_bass
    bass_lo = sl.round_eq(bass_sig.mean(axis=1), ('high', 42.0), ('low', 165.0))
    bass_hi = sl.stereo_chorus(
        sl.round_eq(bass_sig.mean(axis=1), ('high', 165.0), ('low', 4400.0)),
        depth_ms=2.2, rate_hz=0.25, wet=0.36, seed=19,
    )
    bass_final = np.stack([bass_lo, bass_lo], axis=1) + bass_hi * 0.96

    sub_final = sl.round_eq(sub_bus.render(), ('high', 36.0), ('low', 98.0)) * sl.sidechain_duck(GRID, kick_steps, depth=0.72, release_s=0.14)

    # Cathedral organ & dark cello ensemble
    organ_clean = sl.round_eq(organ_bus.render(), ('high', 145.0), ('peak', 280.0, 1.0, -3.0), ('low', 7200.0))
    strings_clean = sl.round_eq(strings_bus.render(), ('high', 165.0), ('peak', 300.0, 1.1, -2.2), ('low', 7400.0))
    organ_strings_wet = sl.dark_hall(organ_clean + strings_clean, wet=0.30, t60=2.3, low=160.0, high=4200.0, seed=43, predelay_ms=22.0) * duck_pads

    # Wide Oberheim brass wall
    brass_clean = sl.round_eq(brass_bus.render(), ('high', 140.0), ('peak', 260.0, 1.0, -2.5), ('low', 8200.0))
    brass_wet = sl.dark_hall(sl.stereo_widen(brass_clean, width=1.22, above_hz=260.0), wet=0.28, t60=2.0, low=160.0, high=4400.0, seed=47, predelay_ms=18.0) * duck_pads

    # Crisp icy FM sequencer arp (lively 2-6 kHz clarity!)
    arp_clean = sl.round_eq(arp_bus.render(), ('high', 280.0), ('peak', 3200.0, 1.0, 2.0), ('low', 9800.0))
    arp_wet = sl.dark_tape_delay(arp_clean, GRID, delay_steps=3.0, feedback=0.40, wet=0.36, cutoff=3400.0, ping_pong=True)
    arp_wet = sl.dark_hall(arp_wet, wet=0.18, t60=1.35, low=300.0, high=5200.0, seed=53) * duck_lead

    # Towering Oberheim-Moog Heroic Brass Lead (recessed organically into cathedral space, zero buzz!)
    lead_clean = sl.round_eq(lead_bus.render(), ('high', 180.0), ('low', 7400.0))
    lead_wet = sl.dark_tape_delay(lead_clean, GRID, delay_steps=3.0, feedback=0.30, wet=0.22, cutoff=2800.0, ping_pong=True)
    lead_wet = sl.dark_hall(lead_wet, wet=0.36, t60=2.25, low=200.0, high=4200.0, seed=59, predelay_ms=26.0) * duck_lead

    # Razor-crisp dark drums & mechanical percussion bus
    perc_clean = sl.round_eq(perc_bus.render(), ('high', 280.0), ('highshelf', 5200.0, 0.7, 2.5), ('low', 12800.0))
    perc_wet = sl.dark_hall(perc_clean, wet=0.14, t60=1.0, low=380.0, high=6800.0, seed=61, predelay_ms=10.0) * sl.sidechain_duck(GRID, kick_steps, depth=0.22, release_s=0.085)

    snare_clean = sl.round_eq(snare_bus.render(), ('high', 115.0), ('peak', 2800.0, 1.0, 2.4), ('highshelf', 4800.0, 0.7, 1.8), ('low', 10500.0))
    drums_bus = kick_raw * 0.96 + rumble_st * 0.10 + snare_clean * 1.06 + perc_wet * 1.12
    drums_bus = sl.around(drums_bus, lambda y: sl.squash(sl.drive(y, 1.12), threshold=0.48, ratio=2.5, attack=0.012, release=0.090), lead=1.5)

    fx_wet = sl.dark_hall(sl.round_eq(fx_bus.render(), ('high', 42.0), ('low', 11800.0)), wet=0.26, t60=2.1, low=110.0, high=5200.0, seed=67)

    raw_mix = (
        drums_bus * 1.04
        + sub_final * 0.30
        + bass_final * 0.86
        + organ_strings_wet * 0.70
        + brass_wet * 0.82
        + arp_wet * 0.68
        + lead_wet * 0.68
        + fx_wet * 0.72
    )

    # Open, punchy dark industrial mastering spectral target:
    # Sub(30-120): ~33-36%, LM(120-400): ~27-30%, Mid(400-1.5k): ~21-24%, Pres(1.5-5k): ~11-14%, Air(5-14k): ~2.5-4%
    # (Using target band power ratios in dB; no aggressive >3k killing!)
    master_balance = (-4.6, -5.2, -6.4, -9.0, -14.8)
    mastered = sl.master_track(
        raw_mix,
        target_lufs=-14.7,
        balance=master_balance,
        low_cut=32.0,
        high_cut=14200.0,
        peak_db=-1.30,
        mono_below_hz=135.0,
        glue=True,
    )
    print(f'Synthesized Menu BGM v3 in {time.perf_counter() - t0:.2f}s', flush=True)
    return mastered


def main() -> None:
    audio = compose_menu()
    info = sl.export_track_pair(audio, WAV_OUT, MP3_OUT, pad_samples=GRID.pad, kbps=160)
    stats = sl.analyze_audio(WAV_OUT, grid=GRID)
    print(sl.format_analysis(stats, 'MENU WAV v3'))
    print('Per-bar LUFS:', stats.get('bar_lufs'))
    print(f"Exported WAV ({info['wav_kb']} KB): {WAV_OUT}")
    print(f"Exported MP3 ({info['mp3_kb']} KB, pad={info['pad_samples']}): {MP3_OUT}")


if __name__ == '__main__':
    main()
