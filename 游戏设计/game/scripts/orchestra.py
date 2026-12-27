"""An orchestra made of numbers: bowed strings, brass, war drums, snares, timpani, cymbals, and the hall they sit in.

Every section is made of players: each has an instrument of its own (sound box, bow, bell), is a little out of tune and a
little early or late, and gets brighter as well as louder. That, and the hall, is what tells a section from an organ stop.
Used by build_film_sound.py; everything comes out in stereo, at 44.1 kHz.
"""

from functools import lru_cache

import numpy as np

from sound_kit import SR, _fast, clock, convolve, dice, drive, edges, eq, fall, noise, pan, samples, thump

POINTS = 2048
SHADES = 6  # each voice exists this many times, from dark to bright
SEMITONES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def hz(name):
    """'D4' or 'Bb2' in Hz"""
    step, rest = SEMITONES[name[0]], name[1:]
    while rest[0] in '#b':
        step, rest = step + (1 if rest[0] == '#' else -1), rest[1:]
    return 440 * 2 ** ((step + 12 * (int(rest) + 1) - 69) / 12)


# --- what all instruments have in common -----------------------------------------------------------------------------

def _period(f, amplitudes):
    count = int(min(SR * 0.45 / f, POINTS // 2 - 1))
    k = np.arange(1, count + 1)
    spectrum = np.zeros(POINTS // 2 + 1, complex)
    spectrum[1:count + 1] = -0.5j * POINTS * amplitudes(k * f, k)
    y = np.fft.irfft(spectrum, POINTS)
    return np.append(y, y[0])


def _play(shades, freq, bright, start):
    """Reads the period at the speed of the pitch, from the shade that belongs to each moment"""
    at = (np.cumsum(freq) / SR + start) % 1.0 * POINTS
    i = at.astype(int)
    part = at - i
    shade = np.clip(bright, 0, 1) * (SHADES - 1)
    s = np.minimum(shade.astype(int), SHADES - 2)
    more = shade - s
    dark = shades[s, i] * (1 - part) + shades[s, i + 1] * part
    light = shades[s + 1, i] * (1 - part) + shades[s + 1, i + 1] * part
    return dark * (1 - more) + light * more


def _wander(r, n, speed):
    """A curve that drifts around 0 with about `speed` turns a second"""
    count = int(n / SR * speed * 2) + 4
    points = r.standard_normal(count)
    x = np.linspace(0, count - 3, n)
    i = x.astype(int)
    u = x - i
    u = u * u * (3 - 2 * u)
    return points[i] * (1 - u) + points[i + 1] * u


def _shape(x, gain, tail=0.06):
    """Runs the sound through a body: `gain` is its response in Hz. Nothing sounds before it is struck (minimum phase)."""
    n = _fast(len(x) + samples(tail))
    f = np.fft.rfftfreq(n, 1 / SR)
    cepstrum = np.fft.irfft(np.log(np.maximum(gain(f), 1e-4)), n)
    cepstrum[1:n // 2] *= 2
    cepstrum[n // 2 + 1:] = 0
    return np.fft.irfft(np.fft.rfft(x, n) * np.exp(np.fft.rfft(cepstrum)), n)[:len(x)]


def _resonances(f, peaks):
    f = np.maximum(f, 1.0)
    return 1 + sum(g / np.sqrt(1 + (q * (f / p - p / f)) ** 2) for p, g, q in peaks)


def _curve(level, n):
    """`level` is a number or (time, value) points; times run on after the last one"""
    if np.ndim(level) == 0:
        return np.full(n, float(level))
    times, values = zip(*level)
    return np.interp(np.arange(n) / SR, times, values)


# --- strings ---------------------------------------------------------------------------------------------------------

# sound box (Hz, height, sharpness), below and above which it falls silent, and how dark and bright the string gets
BOXES = {
    'violin': (((275, 1.6, 11), (460, 2.2, 15), (545, 2.2, 15), (700, 1.0, 14), (860, 1.2, 16), (1030, 1.0, 16), (1280, 1.0, 14), (2600, 1.7, 2.0)), 185, 5200, 1300, 7200),
    'viola': (((222, 1.6, 11), (365, 2.0, 14), (445, 2.0, 14), (600, 1.0, 14), (760, 1.1, 15), (930, 0.9, 15), (1150, 0.9, 13), (2000, 1.5, 1.9)), 125, 4400, 1000, 6000),
    'cello': (((102, 1.4, 11), (178, 1.9, 13), (222, 1.9, 13), (310, 0.9, 12), (425, 1.2, 13), (570, 1.2, 13), (760, 0.9, 12), (1450, 1.5, 1.7)), 62, 3600, 800, 5000),
    'bass': (((62, 1.2, 9), (102, 1.7, 11), (146, 1.2, 11), (212, 1.2, 11), (300, 0.9, 11), (430, 0.9, 10), (820, 1.2, 1.5)), 38, 2600, 500, 3400),
}


def _box(kind, r):
    """One maker's instrument: the family's sound box and two dozen small resonances that are its own"""
    peaks, low, high, _, _ = BOXES[kind]
    shift = r.uniform(0.95, 1.05)
    own = [(p * r.uniform(0.96, 1.04), r.uniform(-0.45, 0.95), r.uniform(13, 28)) for p in np.geomspace(low * 2.2, 7500, 26)]

    def gain(f):
        g = _resonances(f, [(p * shift, h, q) for p, h, q in peaks]) * np.maximum(0.12, _resonances(f, own))
        return g / np.sqrt(1 + (low / np.maximum(f, 1)) ** 6) / np.sqrt(1 + (f / high) ** 4)
    return gain


def _string(kind, f, r):
    """A bowed string pulls the bridge like a saw; where the bow stands, some harmonics are weaker"""
    _, _, _, dark, light = BOXES[kind]
    bow = r.uniform(0.075, 0.12)
    return np.stack([_period(f, lambda h, k, edge=edge: (0.45 + 0.55 * np.abs(np.sin(np.pi * k * bow))) / k / (1 + (h / edge) ** 2.4))
                     for edge in np.geomspace(dark, light, SHADES)])


def bowed(kind, f, sec, level, players=8, seed=0, tremolo=0.0, to=None, where=0.0, width=0.3, attack=0.11, release=0.30, vibrato=1.0):
    """A long note. `tremolo` 0…1 shakes the bow, `to` slides to another pitch, `level` is loudness and brightness, 0…1."""
    n = samples(sec + release)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    pitch = np.full(n, float(f)) if to is None else f * (to / f) ** np.clip(t / sec, 0, 1) ** 1.6
    for p in range(players):
        r = dice(9000 + seed * 64 + p)
        late = abs(r.normal(0, 0.028))
        cents = r.normal(0, 5.5) + 3.5 * _wander(r, n, 0.9)
        cents = cents + vibrato * r.uniform(9, 17) * np.sin(2 * np.pi * np.cumsum(r.uniform(5.1, 6.5) + 0.35 * _wander(r, n, 1.2)) / SR + r.uniform(0, 6)) * np.clip((t - 0.18) / 0.5, 0, 1)
        push = _curve(level, n) * np.clip((t - late) / attack, 0, 1) ** 0.7 * np.clip((sec + release - t) / release, 0, 1) ** 1.5
        push = push * (1 + 0.07 * _wander(r, n, 2.5))
        grit = 0.020
        if tremolo:
            speed = r.uniform(12.5, 15.5)
            stroke = np.abs(np.sin(np.pi * np.cumsum(speed * (1 + 0.12 * _wander(r, n, 5))) / SR + r.uniform(0, 3))) ** 0.6
            push, grit = push * (1 - tremolo * 0.78 * (1 - stroke)), 0.045
        push = np.maximum(push, 0)
        y = _play(_string(kind, f if to is None else max(f, to), r), pitch * 2 ** (cents / 1200), push, r.random())
        y = (y + grit * r.standard_normal(n) * (0.4 + push)) * push ** 1.35
        out += pan(_shape(y, _box(kind, r)), np.clip(where + width * (2 * (p + 0.5) / players - 1), -1, 1))
    return out / players ** 0.62 * 0.34


@lru_cache(maxsize=None)
def _spiccato(kind, f, strength, take, players):
    n = samples(0.46)
    out = np.zeros((n, 2))
    for p in range(players):
        r = dice(12000 + take * 512 + p + int(f * 7))
        t = np.arange(n) / SR - max(0.0, r.normal(0.010, 0.006))
        on = np.clip(t, 0, None)
        ring = r.uniform(0.85, 1.2)
        body = (1 - np.exp(-on / 0.0055)) * (0.80 * np.exp(-on / (0.050 * ring)) + 0.20 * np.exp(-on / (0.15 * ring))) * (t > 0)
        cents = r.normal(0, 6) + 22 * np.exp(-on / 0.012)
        y = _play(_string(kind, f, r), f * 2 ** (cents / 1200), (0.35 + 0.65 * strength) * (0.35 + 0.65 * np.exp(-on / 0.075)), r.random()) * body
        # the hair catches the string: a scratch first, and the sound box answers with a knock
        scratch = r.standard_normal(n) * np.exp(-on / 0.009) * (1 - np.exp(-on / 0.0012)) * (t > 0)
        y = y + scratch * (0.10 + 0.16 * strength)
        out += pan(_shape(y, _box(kind, r)), 0.42 * (2 * (p + 0.5) / players - 1))
    return out / players ** 0.6 * 0.62 * strength ** 1.1


def struck(kind, f, strength, take=0, players=7):
    """A short stroke that leaves the string at once"""
    return _spiccato(kind, round(float(f), 3), round(float(strength), 2), take % 3, players)


# --- brass -----------------------------------------------------------------------------------------------------------

# darkest and brightest edge, how steeply it falls beyond, and the bell
BELLS = {
    'horn': (330, 2100, 2.7, ((430, 1.0, 1.2), (820, 0.5, 1.6)), 90),
    'trombone': (420, 3300, 2.5, ((560, 0.9, 1.3), (1300, 0.6, 1.8)), 60),
    'trumpet': (900, 5600, 2.6, ((1250, 1.0, 1.4), (2500, 0.5, 2.0)), 170),
    'tuba': (180, 1250, 2.6, ((250, 0.9, 1.1), (520, 0.4, 1.6)), 28),
}


def _lips(kind, f, r):
    dark, light, steep, _, _ = BELLS[kind]
    tone = r.uniform(0.92, 1.08)
    return np.stack([_period(f, lambda h, k, edge=edge: 1 / (1 + (h / (edge * tone)) ** steep) / k ** 0.28)
                     for edge in np.geomspace(dark, light, SHADES)])


def blown(kind, f, sec, level, players=4, seed=0, accent=0.35, where=0.0, width=0.22, attack=0.045, release=0.16):
    """A note of a brass section. It is bent up into its pitch, spits when `accent`ed, and is as bright as it is loud."""
    n = samples(sec + release)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    _, _, _, bell, low = BELLS[kind]
    for p in range(players):
        r = dice(15000 + seed * 64 + p)
        late = abs(r.normal(0, 0.011))
        on = np.clip(t - late, 0, None)
        cents = r.normal(0, 4.5) + 2.6 * _wander(r, n, 1.6) - r.uniform(28, 55) * np.exp(-on / 0.024) + 3.0 * np.sin(2 * np.pi * r.uniform(4.6, 5.6) * t + r.uniform(0, 6)) * np.clip((t - 0.4) / 0.6, 0, 1)
        push = _curve(level, n) * (1 - np.exp(-on / attack * 2.6)) * np.clip((sec + release - t) / release, 0, 1) ** 1.3
        push = np.maximum(0, push * (1 + accent * np.exp(-on / 0.085)) * (1 + 0.045 * _wander(r, n, 5)))
        y = _play(_lips(kind, f, r), f * 2 ** (cents / 1200), push ** 1.15, r.random() * 0.05)
        y = (y + 0.018 * r.standard_normal(n)) * push ** 1.25
        own = [(q * r.uniform(0.95, 1.05), r.uniform(-0.25, 0.4), r.uniform(5, 11)) for q in np.geomspace(300, 5000, 12)]
        y = _shape(y, lambda h: _resonances(h, bell) * np.maximum(0.3, _resonances(h, own)) / np.sqrt(1 + (low / np.maximum(h, 1)) ** 4))
        out += pan(y, np.clip(where + width * (2 * (p + 0.5) / players - 1), -1, 1))
    return out / players ** 0.6 * 0.20


# --- drums -----------------------------------------------------------------------------------------------------------

SKIN = ((1.0, 1.0, 1.0), (1.593, 0.75, 0.62), (2.136, 0.55, 0.46), (2.296, 0.45, 0.42), (2.653, 0.40, 0.36), (2.918, 0.32, 0.30), (3.156, 0.28, 0.27), (3.50, 0.24, 0.24), (4.06, 0.2, 0.2), (4.6, 0.16, 0.17))


@lru_cache(maxsize=None)
def _skin(seed, pitch, t60, hard):
    r = dice(17000 + seed)
    n = samples(t60 * 1.15)
    t = np.arange(n) / SR
    glide = 1 + 0.16 * np.exp(-t / 0.028)
    y = np.zeros(n)
    for ratio, height, length in SKIN:
        f = pitch * ratio * r.uniform(0.985, 1.015)
        y += height * ratio ** (hard - 0.55) * np.sin(2 * np.pi * np.cumsum(f * glide) / SR + r.uniform(-0.4, 0.4)) * np.exp(-6.908 * t / (t60 * length))
    # the stick on the hide, and the air it pushes out of the barrel
    stick = eq(r.standard_normal(n) * np.exp(-t / 0.0045), ('low', 1200 + 3200 * hard), ('high', 220))
    slap = eq(r.standard_normal(n) * np.exp(-t / 0.021), ('band', pitch * 5.5, 0.9))
    return edges(drive(y / 3.0 + stick * (0.30 + 0.5 * hard) + slap * 0.9, 1.5), 0.0006, 0.05)


def drums(pitch, strength=1.0, players=5, seed=0, t60=0.9, hard=0.5, spread=0.007, width=0.6):
    """Several men, each with a drum as tall as himself, striking together as well as men do"""
    n = samples(t60 * 1.15 + 0.05)
    out = np.zeros((n, 2))
    r = dice(18000 + seed)
    for p in range(players):
        y = _skin(seed % 4 * 16 + p, pitch * (0.90 + 0.20 * p / max(1, players - 1)), t60, round(hard * (0.7 + 0.3 * strength), 2))
        at = samples(abs(r.normal(0, spread))) if p else 0
        out[at:at + len(y)] += pan(y * r.uniform(0.75, 1.0), width * (2 * (p + 0.5) / players - 1) if players > 1 else 0)
    return out / players ** 0.55 * strength ** 1.2


@lru_cache(maxsize=None)
def _snare(take, hard):
    r = dice(19000 + take)
    n = samples(0.34)
    t = np.arange(n) / SR
    head = sum(g * np.sin(2 * np.pi * f * r.uniform(0.98, 1.02) * t * (1 + 0.05 * np.exp(-t / 0.01))) * np.exp(-6.908 * t / d) for f, g, d in ((188, 1, 0.13), (335, 0.8, 0.10), (476, 0.5, 0.08), (640, 0.35, 0.06), (910, 0.2, 0.05)))
    wires = eq(r.standard_normal(n) * (0.75 * np.exp(-t / 0.034) + 0.25 * np.exp(-t / 0.095)) * (1 - np.exp(-t / 0.0012)), ('high', 1300), ('low', 9500), ('peak', 4200, 0.8, 5))
    stick = eq(r.standard_normal(n) * np.exp(-t / 0.0016), ('high', 1500))
    return edges(drive(head * 0.42 + wires * (0.45 + 0.35 * hard) + stick * (0.3 + 0.5 * hard), 1.3), 0.0003, 0.05)


def snares(strength=1.0, seed=0, players=4, spread=0.006, flam=0.0):
    """Field drums. `flam` seconds before the stroke, a light one."""
    r = dice(20000 + seed)
    out = np.zeros((samples(0.42), 2))
    for p in range(players):
        y = _snare((seed * 3 + p) % 9, round(strength, 1)) * r.uniform(0.8, 1.0)
        place = 0.5 * (2 * (p + 0.5) / players - 1)
        at = samples(abs(r.normal(0, spread)) + flam)
        out[at:at + len(y)] += pan(y, place)
        if flam:
            early = samples(abs(r.normal(0, spread)))
            out[early:early + len(y)] += pan(y, place) * 0.32
    return out / players ** 0.6 * strength ** 1.3 * 0.8


def roll(sec, level, seed=0, players=4, rate=25.0):
    """The snares press into the skin: more strokes than can be counted"""
    out = np.zeros((samples(sec + 0.4), 2))
    r = dice(21000 + seed)
    for p in range(players):
        at = r.uniform(0, 0.03)
        while at < sec:
            now = float(np.interp(at, *zip(*level))) if np.ndim(level) else level
            y = _snare(int(r.integers(0, 9)), 0.3) * now ** 1.2 * r.uniform(0.6, 1.0)
            i = samples(at)
            out[i:i + len(y)] += pan(y, 0.5 * (2 * (p + 0.5) / players - 1))
            at += r.uniform(0.8, 1.2) / rate
    return out / players ** 0.6 * 0.55


def kettle(f, strength=1.0, seed=0, t60=1.5):
    """Timpani: the only drums with a note"""
    r = dice(22000 + seed)
    n = samples(t60 * 1.1)
    t = np.arange(n) / SR
    y = sum(g * np.sin(2 * np.pi * f * k * r.uniform(0.997, 1.003) * t + r.uniform(-0.3, 0.3)) * np.exp(-6.908 * t / (t60 * d))
            for k, g, d in ((1, 1, 1), (1.504, 0.62, 0.8), (1.742, 0.2, 0.3), (2.0, 0.42, 0.62), (2.494, 0.28, 0.5), (2.98, 0.2, 0.4), (3.46, 0.14, 0.32)))
    beat = eq(r.standard_normal(n) * np.exp(-t / 0.007), ('low', 900 + 1600 * strength), ('high', 90))
    return pan(edges(drive(y * 0.45 + beat * 0.6, 1.2), 0.001, 0.08), 0.1) * strength ** 1.2


def _bronze(seed, count, low=260, high=15500):
    r = dice(23000 + seed)
    f = np.sort(low * (high / low) ** (r.random(count) ** 0.62))
    return r, f, (f / 1000) ** -0.18 * r.uniform(0.3, 1.0, count)


def crash(seed=0, sec=3.4, strength=1.0):
    """Two plates of bronze: everything at once, and the highest is gone first"""
    n = samples(sec)
    t = (np.arange(n) / SR).astype(np.float32)
    out = np.zeros((n, 2))
    for side in range(2):
        r, f, g = _bronze(seed * 2 + side, 300)
        for one, height in zip(f, g):
            out[:, side] += height * np.sin(np.float32(2 * np.pi * one) * t + np.float32(r.uniform(0, 6.28))) * np.exp(-t * np.float32(6.908 / (sec * 1.05 * (one / 900) ** -0.42)))
        out[:, side] += noise(23500 + seed * 2 + side, sec) * 9 * np.exp(-t / 0.05)
    return edges(out / 26 * (1 - np.exp(-t / 0.004))[:, None], 0.0005, 0.4) * strength


def swell(sec, seed=0, curve=2.2):
    """A hanging cymbal under two soft mallets: it wakes from the bottom up, and is cut off when it is loudest"""
    n = samples(sec)
    t = (np.arange(n) / SR).astype(np.float32)
    u = t / np.float32(sec)
    out = np.zeros((n, 2))
    for side in range(2):
        r, f, g = _bronze(40 + seed * 2 + side, 260)
        for one, height in zip(f, g):
            slow = curve + 2.6 * max(0.0, np.log2(one / 500) / 5)
            beat = 1 + 0.22 * np.sin(np.float32(2 * np.pi * r.uniform(9, 13)) * t + np.float32(r.uniform(0, 6)))
            out[:, side] += height * u ** np.float32(slow) * beat * np.sin(np.float32(2 * np.pi * one) * t + np.float32(r.uniform(0, 6.28)))
    return edges(out / 22, 0.01, 0.012)


def blow(sec=2.6, low=30, high=76, slide=0.30):
    """The floor gives way"""
    return pan(thump(sec, high, low, slide, sec * 0.8, 1.8), 0)


# --- the hall --------------------------------------------------------------------------------------------------------

@lru_cache(maxsize=None)
def hall_impulse(t60=1.75, sec=2.3, before=0.020):
    """A stage for recording: wide and wooden. Without the direct sound."""
    t = clock(sec)
    sides = []
    for side in range(2):
        r = dice(24000 + side)
        x = np.zeros(len(t))
        for i, ms in enumerate((0, 6.1, 11.7, 17.9, 23.2, 31.6, 38.4, 47.7, 58.3, 71.9)):
            x[samples(before + (ms + r.uniform(0, 3.4)) / 1000)] += r.choice((-1, 1)) * 0.85 ** i
        x = eq(x, ('low', 6500), ('high', 110)) * 0.8
        tail = r.standard_normal(len(t)) * np.clip((t - before) / 0.055, 0, 1) ** 0.8
        for low, high, length, level in ((45, 160, 1.12, 0.62), (160, 600, 1.05, 0.9), (600, 2200, 0.95, 0.85), (2200, 5200, 0.66, 0.62), (5200, 11000, 0.38, 0.42)):
            x += eq(tail, ('high', low), ('high', low), ('low', high), ('low', high)) * fall(len(t), t60 * length) * level * 0.10
        sides.append(x)
    y = edges(np.stack(sides, 1), 0.0001, 0.35)
    return y / np.sqrt((y ** 2).sum() / 2)


def in_hall(x, wet, length=None):
    y = convolve(x, hall_impulse()) * wet
    y[:len(x)] += x if x.ndim == 2 else np.stack([x, x], 1)
    return y if length is None else y[:length]
