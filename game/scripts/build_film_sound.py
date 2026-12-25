"""Scores the opening film: three files that the game plays in step with the picture (src/audio/FilmSound.ts).

    python3 scripts/build_film_sound.py [--out DIR] [--only waiting,score,sounds] [--wav]

waiting   strings, a clock and a heart in the dark, while the date is typed and the table is set; a loop
score     the music of the film, from the coin to the telegram
sounds    what is seen: the coin, the wheel, the bolts, the door, the press, the paper

They are kept apart from the picture on purpose. The film can be cut again without losing them, and the game can play them
where browsers refuse a film with sound. scripts/build_opening_film.py says when the wheel stops and the door swings.

The music is in D like the score of the game, and nearly as fast; each shot is given the tempo at which a whole number of beats
fits into it, so that every cut falls on one. The telegram slaps on the lens one beat before the end and takes the sound with it:
the game's own score comes in out of silence, and in step.
"""

import argparse
import math
import os
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from build_music import BPM, anvil, kick, steam  # noqa: E402
from build_sfx import card, creak, debris, generator, groan, key, paper, scrape  # noqa: E402
from orchestra import blow, blown, bowed, crash, drums, hz, in_hall, kettle, roll, snares, struck, swell  # noqa: E402
from sound_kit import (  # noqa: E402
    FFMPEG, SR, bend, clock, db, dice, drive, edges, eq, in_room, loudness, mix, noise, pan, rod, samples, squash, strike, sweep, thump, voice,
    write_wav,
)

VAULT, PRESS, END = 5.4, 12.2333, 18.9  # src/data/openingFilm.ts
# in the vault, counted from its first picture
WHEEL_SPEED, WHEEL_STOP = 1.9, 1.75
LOCKS = (WHEEL_STOP + 0.10, WHEEL_STOP + 0.60)
SWING, OPEN, RUSH = 2.55, 5.30, 3.55
SLAP = END - 60 / BPM
PAPER = PRESS + 4.35  # the telegram tears loose

COIN, DOOR, MACHINE = 0, 1, 2
SHOTS = ((0.0, VAULT, 11), (VAULT, PRESS, 14), (PRESS, SLAP, 13))  # from, to, beats
WAIT_BEAT = VAULT / 11
WAIT_BEATS = 32
PAD = 0.5  # the loop is written with so much of its end before it, and of its beginning after it


def when(shot, beat):
    start, end, beats = SHOTS[shot]
    return start + (end - start) * beat / beats


# --- the music -------------------------------------------------------------------------------------------------------

class Stage:
    """The players in their groups, each group at its own distance from the listener"""

    HALL = {'figure': 0.11, 'strings': 0.26, 'brass': 0.30, 'drums': 0.27, 'bronze': 0.20, 'low': 0.10}

    def __init__(self, sec, wrap=False):
        self.sec, self.wrap = sec, wrap
        self.blows = []  # (time, how far the strings and the brass step back for it)
        self.groups = {name: np.zeros((samples(sec + 4), 2)) for name in self.HALL}

    def put(self, group, at, sound, loud=None, window=0.3):
        """`loud`: how loud its loudest moment is, in LUFS"""
        if loud is not None:
            sound = sound * db(loud - loudness(sound, min(window, len(sound) / SR)))
        sound = sound if sound.ndim == 2 else pan(sound, 0)
        track, i = self.groups[group], samples(at)
        if i < 0:
            sound, i = sound[-i:], 0
        n = min(len(sound), len(track) - i)
        track[i:i + n] += sound[:n]

    def heard(self, only=None):
        out = np.zeros((samples(self.sec + 7), 2))
        back = np.ones(samples(self.sec + 4))
        for at, depth in self.blows:
            i = samples(at)
            back[i:i + samples(0.45)] *= 1 - depth * edges(np.exp(-clock(0.45) / 0.11), 0.004, 0.05)[:len(back) - i]
        for name, track in self.groups.items():
            if only is None or name in only:
                y = in_hall(track * back[:, None] if name in ('strings', 'brass') else track, self.HALL[name])[:len(out)]
                out[:len(y)] += y
        n = samples(self.sec)
        if self.wrap:
            for i in range(n, len(out), n):
                out[:len(out[i:i + n])] += out[i:i + n]
        return out[:n]


# what each harmony gives to the figure of the low strings: the note it insists on, and the four it reaches for
FIGURES = {
    'Dm': ('D3', 'F3', 'A3', 'F3', 'E3'), 'Bb': ('Bb2', 'D3', 'F3', 'D3', 'C3'), 'F': ('A2', 'C3', 'F3', 'C3', 'G3'),
    'C': ('G2', 'C3', 'E3', 'C3', 'D3'), 'A': ('A2', 'C#3', 'E3', 'C#3', 'E3'), 'Gm': ('G2', 'Bb2', 'D3', 'Bb2', 'A2'),
}
CHORDS = {'Dm': ('A3', 'D4', 'F4'), 'Bb': ('Bb3', 'D4', 'F4'), 'F': ('A3', 'C4', 'F4'), 'C': ('G3', 'C4', 'E4'), 'A': ('A3', 'C#4', 'E4'), 'Gm': ('Bb3', 'D4', 'G4')}
ROOTS = {'Dm': 'D', 'Bb': 'Bb', 'F': 'F', 'C': 'C', 'A': 'A', 'Gm': 'G'}
REACH = {3: 1, 6: 2, 11: 3, 14: 4}  # three, three, two: where the figure leaves its note
LEAN = {0: 1.0, 3: 0.92, 6: 0.95, 8: 0.9, 11: 0.92, 14: 0.95}


def figure(stage, shot, first, last, harmony, level, loud, voices, every=1):
    """Sixteenths. `voices` are (instrument, octaves up, loudness against the first)"""
    for s in range(int(first * 4), int(last * 4), every):
        beat = s / 4
        chord = [name for at, name in harmony if at <= beat][-1]
        step = (s - int([at for at, _ in harmony if at <= beat][-1] * 4)) % 16
        notes = FIGURES[chord]
        lean = LEAN.get(step, 0.78)
        now = float(np.interp(beat, *zip(*level)))
        for kind, up, quieter in voices:
            f = hz(notes[REACH.get(step, 0)]) * 2 ** up
            x = struck(kind, f, round(max(0.1, now * lean), 2), take=s)
            stage.put('figure', when(shot, beat) - 0.012, x * db(loud + quieter + 14 * (now * lean - 1)) * 1.9)


def long(stage, group, kind, shot, beat, beats, note, level, loud, up=0, **how):
    make = bowed if group == 'strings' else blown
    a, b = when(shot, beat), when(shot, beat + beats)
    f = hz(note) * 2 ** up
    stage.put(group, a - (0.03 if group == 'strings' else 0.012), make(kind, f, b - a, level, seed=int(f) + int(beat * 8), **how), loud)


def marked(sec, now):
    """Struck, then out of the way of whatever moves underneath; a long note comes back at its end"""
    return (0, now), (0.10, now * 0.86), (0.32, now * 0.60), (max(0.33, sec * 0.7), now * 0.60), (max(0.34, sec * 0.93), now * (0.86 if sec > 0.8 else 0.55)), (max(0.35, sec * 0.95), 0.0 if sec > 0.3 else now * 0.5)


def pads(stage, shot, harmony, end, levels, loud):
    ends = [at for at, _ in harmony[1:]] + [end]
    for (at, chord), stop in zip(harmony, ends):
        a, b = (float(np.interp(v, *zip(*levels))) for v in (at, stop))
        sec = when(shot, stop) - when(shot, at)
        for k, note in enumerate(CHORDS[chord]):
            long(stage, 'strings', ('viola', 'viola', 'violin')[k], shot, at, stop - at, note, ((0, a), (sec, b)), loud + 14 * (max(a, b) - 1), players=7, where=(0.25, 0.1, -0.35)[k], width=0.25, attack=0.16)
        root = ROOTS[chord]
        long(stage, 'strings', 'bass', shot, at, stop - at, root + ('2' if root in 'DCF' else '1'), ((0, a), (sec, b)), loud + 5 + 12 * (max(a, b) - 1), players=5, where=0.35, width=0.2, attack=0.06)


def pound(stage, shot, first, last, steps, pitch, loud, players, hard, t60, level):
    """War drums on the given sixteenths of each bar"""
    for s in range(int(first * 4), int(last * 4)):
        hit = steps.get(s % 16)
        if hit:
            now = hit * float(np.interp(s / 4, *zip(*level)))
            stage.put('drums', when(shot, s / 4), drums(pitch, 0.9, players, seed=s % 7, t60=t60, hard=hard), loud + 16 * (now - 1))
            if pitch < 80:
                stage.blows.append((when(shot, s / 4), 0.42 * now))


def landing(stage, at, loud, seed):
    """What a cut lands on: all the low brass there is, every drum, the big cymbals, and the floor"""
    for kind, note, players, less in (('trombone', 'D2', 3, 0), ('trombone', 'A2', 3, -2), ('trombone', 'D3', 3, -1), ('tuba', 'D1', 2, -2), ('horn', 'D3', 4, -3), ('horn', 'F3', 3, -6)):
        stage.put('brass', at, blown(kind, hz(note), 1.5, ((0, 1), (0.22, 0.86), (0.75, 0.52), (1.5, 0.28)), players=players, seed=seed * 9 + len(note) + players, accent=0.55, attack=0.03, release=0.5, width=0.5), loud + less)
    stage.put('strings', at, bowed('bass', hz('D1') * 2, 1.6, ((0, 1), (1.6, 0.4)), players=6, seed=seed, attack=0.02), loud - 4)
    stage.put('drums', at, drums(56, 1, 7, seed=seed, t60=1.25, hard=0.45, spread=0.005), loud + 3)
    stage.put('drums', at, drums(118, 1, 5, seed=seed + 1, t60=0.7, hard=0.85, spread=0.006), loud - 1)
    stage.put('drums', at, snares(1, seed=seed, players=5), loud - 5)
    stage.put('bronze', at, crash(seed), loud - 6)
    stage.put('low', at, blow(), loud + 1)


def air_drawn_in(sec, seed):
    return sweep(noise(seed, sec), np.geomspace(180, 1500, 12), np.geomspace(700, 11000, 12)) * bend(sec, (0, 0), (sec * 0.7, 0.28), (sec - 0.03, 1), (sec, 0))


def score():
    stage = Stage(END)

    # The coin: strings that hold their breath, a figure that begins under them, and drums a long way off
    harmony = ((0, 'Dm'), (3, 'Dm'), (7, 'Dm'))
    long(stage, 'strings', 'bass', COIN, 0, 11, 'D1', ((0, 0.62), (0.7, 0.48), (3.0, 0.52), (5.3, 0.95)), -18, up=1, players=6, tremolo=0.5, where=0.35, attack=0.07)
    long(stage, 'strings', 'cello', COIN, 0, 11, 'D2', ((0, 0.62), (0.7, 0.44), (3.0, 0.48), (5.3, 0.9)), -20, players=6, tremolo=0.8, where=0.3, attack=0.09)
    long(stage, 'strings', 'viola', COIN, 0, 7, 'A3', ((0, 0.55), (0.7, 0.36), (3.4, 0.42)), -23.5, players=7, tremolo=0.9, where=0.05, attack=0.12)
    for note, where in (('D5', -0.5), ('A5', -0.3)):
        long(stage, 'strings', 'violin', COIN, 0, 7, note, ((0, 0.34), (1.6, 0.38), (3.4, 0.32)), -25, players=9, tremolo=1.0, where=where, attack=0.35)
    for half in range(22):
        stage.put('drums', when(COIN, half / 2), pan(key(half, 1.35 if half % 2 else 1.1), 0.3 * (-1) ** half), -34 + 0.35 * half)
    # ... and slide upwards when the coin turns its face to us
    for note, to, where in (('D5', 'D6', -0.45), ('A4', 'G#5', 0.0), ('F4', 'C#5', 0.3)):
        a, b = when(COIN, 7), when(COIN, 11)
        stage.put('strings', a, bowed('violin', hz(note), b - a, ((0, 0.28), (1.0, 0.45), (b - a, 1)), players=10, seed=int(hz(note)), tremolo=0.9, to=hz(to), where=where, attack=0.25, release=0.05), -18.5)
    figure(stage, COIN, 3, 11, harmony, ((3, 0.55), (7, 0.66), (11, 0.95)), -13, (('cello', 0, 0), ('viola', 1, -4)), every=2)
    figure(stage, COIN, 9, 11, harmony, ((7, 0.55), (11, 0.95)), -14.5, (('viola', 1, 0),))
    for beat, beats, note, a, b in ((1, 2, 'A3', 0.34, 0.42), (3, 2, 'D4', 0.42, 0.50), (5, 2, 'F4', 0.48, 0.58), (7, 2, 'G4', 0.55, 0.68), (9, 2, 'A4', 0.66, 0.98)):
        long(stage, 'brass', 'horn', COIN, beat, beats, note, ((0, a), (1.0, b)), -21.5 + 10 * (b - 0.5), players=4, accent=0.1, attack=0.09, release=0.25, where=-0.25)
    for beat, strength in ((0, 0.5), (3, 0.55), (5, 0.6), (7, 0.7), (8, 0.62), (9, 0.8), (9.5, 0.6), (10, 0.9)):
        stage.put('drums', when(COIN, beat), drums(54, 0.8, 4, seed=int(beat), t60=1.2, hard=0.2), -17 + 14 * (strength - 0.9))
        stage.put('drums', when(COIN, beat), kettle(hz('D2'), strength, seed=int(beat)), -21 + 14 * (strength - 0.9))
    stage.put('drums', when(COIN, 7), roll(when(COIN, 11) - when(COIN, 7) - 0.02, ((0, 0.12), (1.0, 0.35), (1.95, 1.0)), seed=1), -21)
    for s in range(12):
        stage.put('drums', when(COIN, 9.5 + s / 8), drums(100, 0.7, 3, seed=s, t60=0.4, hard=0.6), -27 + 0.75 * s)
    stage.put('bronze', when(COIN, 6), swell(when(COIN, 11) - when(COIN, 6), 1), -19)
    stage.put('bronze', when(COIN, 7), air_drawn_in(when(COIN, 11) - when(COIN, 7), 801), -23)

    # The vault: the blow, then the horns have the tune
    harmony = ((0, 'Dm'), (4, 'Bb'), (8, 'F'), (10, 'C'), (12, 'A'))
    level = ((0, 0.70), (4, 0.78), (8, 0.86), (12, 0.94), (14, 1.0))
    landing(stage, VAULT, -14.5, 1)
    figure(stage, DOOR, 0.5, 14, harmony, level, -10.5, (('cello', 0, 0), ('viola', 1, -1.5)))
    figure(stage, DOOR, 8, 14, harmony, level, -14.5, (('violin', 2, 0),))
    pads(stage, DOOR, harmony, 14, ((0, 0.45), (4, 0.52), (8, 0.66), (14, 0.95)), -27)
    tune = ((0, 2, 'D4'), (2, 2, 'A4'), (4, 3, 'Bb4'), (7, 1, 'A4'), (8, 1.5, 'C5'), (9.5, 0.5, 'A4'), (10, 1, 'G4'), (11, 1, 'C5'), (12, 1, 'A4'), (13, 1, 'C#5'))
    for beat, beats, note in tune:
        now = float(np.interp(beat, (0, 4, 8, 14), (0.80, 0.84, 0.92, 1.0)))
        held = marked(beats * 0.488, now)
        long(stage, 'brass', 'horn', DOOR, beat, beats, note, held, -16.0 + 8 * (now - 1), players=5, accent=0.35, where=-0.2)
        long(stage, 'brass', 'trombone', DOOR, beat, beats, note, held, -19.0 + 8 * (now - 1), up=-1, players=3, accent=0.4, where=0.3)
        if beat >= 8:
            long(stage, 'strings', 'violin', DOOR, beat, beats, note, held, -20.0, players=12, where=-0.4, attack=0.05)
            long(stage, 'strings', 'violin', DOOR, beat, beats, note, held, -23.0, up=1, players=10, where=-0.45, attack=0.05)
    rise = ((0, 0.72), (4, 0.80), (8, 0.92), (14, 1.0))
    pound(stage, DOOR, 1, 14, {0: 1.0, 6: 0.80, 8: 0.9, 14: 0.78}, 60, -13, 6, 0.4, 1.0, rise)
    pound(stage, DOOR, 1, 14, {3: 0.8, 7: 0.62, 11: 0.85, 12: 0.7, 13: 0.62, 15: 0.72}, 108, -17, 4, 0.75, 0.6, rise)
    for s in range(16, 56):
        accent = {0: 0.62, 4: 0.95, 7: 0.6, 10: 0.7, 12: 0.95, 14: 0.7, 15: 0.62}.get(s % 16)
        if accent:
            stage.put('drums', when(DOOR, s / 4), snares(accent, seed=s, players=4, flam=0.028 if s % 8 == 4 else 0), -23.5 + 12 * (accent - 1) + 3 * s / 56)
    for beat, chord in harmony[1:]:
        stage.put('drums', when(DOOR, beat), kettle(hz(ROOTS[chord] + '2'), 0.9, seed=beat), -19)
    stage.put('bronze', when(DOOR, 8), crash(3, 2.6), -24)
    stage.put('bronze', when(DOOR, 10), swell(when(DOOR, 14) - when(DOOR, 10), 2), -19)
    stage.put('drums', when(DOOR, 12), roll(when(DOOR, 14) - when(DOOR, 12) - 0.02, ((0, 0.25), (0.94, 1.0)), seed=2), -21)
    for s in range(8):
        stage.put('drums', when(DOOR, 12 + s / 4), drums(92 + 5 * s, 0.9, 4, seed=s, t60=0.5, hard=0.7), -21 + 0.7 * s)

    # The press: everybody, and iron on two and four
    harmony = ((0, 'Dm'), (4, 'Bb'), (8, 'Gm'), (10, 'A'))
    level = ((0, 0.92), (8, 0.97), (13, 1.0))
    landing(stage, PRESS, -13.5, 2)
    figure(stage, MACHINE, 0.25, 13, harmony, level, -8.5, (('cello', 0, 0), ('viola', 1, -1), ('violin', 2, -3.5)))
    pads(stage, MACHINE, harmony, 13, ((0, 0.7), (13, 0.95)), -29)
    tune = ((0, 3, 'D5'), (3, 0.5, 'E5'), (3.5, 0.5, 'F5'), (4, 2, 'F5'), (6, 1, 'D5'), (7, 1, 'F5'), (8, 2, 'G5'), (10, 3, 'A5'))
    for beat, beats, note in tune:
        held = marked(beats * 0.476, 1.0)
        long(stage, 'brass', 'horn', MACHINE, beat, beats, note, held, -15.5, up=-1, players=6, accent=0.4, where=-0.2)
        long(stage, 'brass', 'trumpet', MACHINE, beat, beats, note, held, -19.5, players=3, accent=0.35, where=0.12)
        long(stage, 'strings', 'violin', MACHINE, beat, beats, note, held, -18.5, players=12, where=-0.4, attack=0.04)
        long(stage, 'strings', 'violin', MACHINE, beat, beats, note, held, -22.0, up=1, players=10, where=-0.45, attack=0.04)
    for s in range(0, 52):  # the low brass keeps time with the machine
        step = s % 16
        if s and step in (0, 3, 6, 8, 11, 14):
            root = ROOTS[[name for at, name in harmony if at <= s / 4][-1]]
            for kind, octave, less in (('trombone', '2', 0), ('tuba', '1', 1), ('trombone', '3', -5)):
                stage.put('brass', when(MACHINE, s / 4) - 0.008, blown(kind, hz(root + octave), 0.12, 0.95 * LEAN[step], players=3, seed=s + len(kind), accent=0.5, attack=0.02, release=0.10, where=0.3), -19.5 + less)
    pound(stage, MACHINE, 0.25, 13, {0: 1.0, 4: 0.72, 6: 0.8, 8: 0.95, 12: 0.72, 14: 0.85}, 60, -12, 6, 0.45, 0.9, ((0, 0.95), (13, 1.0)))
    pound(stage, MACHINE, 0.25, 13, {2: 0.6, 3: 0.88, 7: 0.7, 10: 0.66, 11: 0.92, 13: 0.7, 15: 0.8}, 112, -15.5, 4, 0.8, 0.55, ((0, 0.92), (13, 1.0)))
    for b in range(13):
        stage.put('drums', when(MACHINE, b), kick(b % 2), -16)
        if b % 2:
            stage.put('drums', when(MACHINE, b), pan(anvil(b % 3), 0.12), -17.5)
    for s in range(1, 52):
        accent = {4: 1.0, 12: 1.0, 3: 0.75, 6: 0.78, 11: 0.78, 14: 0.8}.get(s % 16, 0.5)
        stage.put('drums', when(MACHINE, s / 4), snares(accent, seed=s, players=4), -21.5 + 13 * (accent - 1) + 3 * s / 52)
    for beat, loud in ((4, -22), (8, -22), (10, -20)):
        stage.put('bronze', when(MACHINE, beat), crash(int(beat), 2.4), loud)
    stage.put('drums', when(MACHINE, 10), roll(SLAP - when(MACHINE, 10), ((0, 0.3), (1.4, 1.0)), seed=3), -20)
    for s in range(12):
        stage.put('drums', when(MACHINE, 10 + s / 4), drums(88 + 4 * s, 0.95, 4, seed=s, t60=0.45, hard=0.75), -20 + 0.45 * s)
    stage.put('bronze', when(MACHINE, 9), swell(SLAP - when(MACHINE, 9), 3), -18)
    stage.put('bronze', when(MACHINE, 9), air_drawn_in(SLAP - when(MACHINE, 9), 831), -21)
    a = when(MACHINE, 10)
    stage.put('strings', a, bowed('violin', hz('A5'), SLAP - a, ((0, 0.6), (SLAP - a, 1)), players=10, seed=5, tremolo=0.9, to=hz('D6'), where=-0.1, attack=0.2, release=0.03), -20)
    return stage


def waiting():
    """Eight bars that can go round for as long as it takes. Most people hear only the first two."""
    sec = WAIT_BEATS * WAIT_BEAT
    stage = Stage(sec, wrap=True)
    at = lambda beat: beat * WAIT_BEAT
    stage.put('low', 0, blow(2.8, 32, 70, 0.4), -19)
    for half in (0, 16):
        long_ = at(16)
        stage.put('strings', at(half), bowed('bass', hz('D2'), long_, ((0, 0.40), (2.0, 0.60), (5.0, 0.42), (long_, 0.40)), players=6, seed=half, tremolo=0.45, where=0.35, attack=0.35, release=0.8), -20)
        stage.put('strings', at(half), bowed('cello', hz('D2' if half else 'A2'), long_, ((0, 0.30), (2.2, 0.55), (long_, 0.32)), players=6, seed=half + 1, tremolo=0.85, where=0.3, attack=0.5, release=0.8), -23)
        for note, where in (('D4', 0.05), ('A4', -0.3), (('F4', 'Eb4')[half > 0], -0.5)):
            stage.put('strings', at(half), bowed('violin' if note == 'A4' else 'viola', hz(note), long_, ((0, 0.16), (1.7, 0.44), (4.2, 0.26), (6.2, 0.40), (long_, 0.18)), players=8, seed=int(hz(note)), tremolo=1.0, where=where, attack=0.7, release=0.9), -24.5)
    # the call that the horns will turn into a tune
    for beat, beats, note, now in ((2, 1.5, 'D4', 0.44), (3.5, 3, 'A4', 0.52), (10, 1.5, 'D4', 0.40), (11.5, 3, 'Bb4', 0.50), (18, 1.5, 'D4', 0.44), (19.5, 3, 'A4', 0.52), (26, 1.5, 'F4', 0.42), (27.5, 3, 'E4', 0.46)):
        stage.put('brass', at(beat), blown('horn', hz(note), at(beats), ((0, now), (at(beats) * 0.5, now * 1.05), (at(beats), now * 0.6)), players=4, seed=int(beat * 2), accent=0.08, attack=0.10, release=0.45, where=-0.3), -21.5)
    for beat in range(0, WAIT_BEATS, 2):
        for late, less in ((0, 0), (0.36, -4)):
            stage.put('drums', at(beat + late), drums(52, 0.7, 3, seed=beat, t60=0.8, hard=0.12), -21.5 + less)
    for half in range(WAIT_BEATS * 2):
        stage.put('drums', at(half / 2), pan(key(half, 1.35 if half % 2 else 1.1), 0.3 * (-1) ** half), -35 if half % 2 else -33)
    return stage


# --- what is seen ----------------------------------------------------------------------------------------------------

def coin():
    sec = VAULT + 0.1
    t = clock(sec)
    u = np.clip(t / (VAULT - 1 / 30), 0, 1)
    tumble = 4.62 * math.pi * (1 - u) ** 1.9
    rate = np.abs(np.gradient(tumble, 1 / SR))
    ring = sum(np.sin(2 * np.pi * f * t + p) * a * np.exp(-6.908 * t / d) for f, a, d, p in (
        (3120, 1, 4.6, 0), (3137, 0.7, 4.0, 1), (4985, 0.55, 2.6, 2), (7630, 0.35, 1.5, 0.5), (11050, 0.2, 0.8, 1.5)))
    ring = ring * (0.35 + 0.65 * np.cos(tumble) ** 2) * np.minimum(1, t / 0.0008)
    air = sweep(noise(800, sec), 220, 2300) * (rate / rate.max()) * np.abs(np.sin(tumble)) ** 2
    iron = strike('iron', 0.7)[::-1]
    return mix(sec, (0.03, key(3, 1.5), 0.35), (0.03, ring, 0.20), (0, air, 0.50), (VAULT - len(iron) / SR, iron, 0.80))


def vault():
    sec = PRESS - VAULT + 0.05
    turn = lambda t: WHEEL_SPEED * (t - t ** 3 / (3 * WHEEL_STOP ** 2))
    ticks, k, t = [], 0, 0.0
    while t < WHEEL_STOP - 0.004:
        if turn(t) >= k * 2 * math.pi / 40:
            ticks.append((t, key(k, 0.85 + 0.02 * (k % 4)), 0.40))
            k += 1
        t += 0.001
    r = dice(810)
    # twenty-four bolts draw in, one after another round the door; the last one is the heaviest
    first, last = LOCKS
    locks = [(first + (last - first) * i / 24, strike(('bolt', 'catch', 'latch', 'shut')[i % 4], r.uniform(0.62, 0.9)), r.uniform(0.22, 0.36) * (0.7 + 0.5 * i / 24)) for i in range(24)]
    long_ = OPEN - SWING
    door = mix(long_ + 0.2, (0, groan(811, long_, 42, ((0, 0), (0.35, 1), (long_ * 0.7, 0.75), (long_, 0))), 0.8),
               (0, scrape(812, long_ * 0.9, 0.30, ((0, 0), (0.15, 1), (0.7, 0.6), (1, 0))), 0.42),
               (0.08, creak(813, long_ * 0.75, np.array([14, 40, 52, 30, 14]), 300, np.array([0.3, 1, 0.8, 0.5, 0.15])), 0.34))
    breath = sweep(noise(814, 2.6, -1), np.geomspace(1700, 140, 10), np.geomspace(8800, 800, 10)) * bend(2.6, (0, 0), (0.05, 1), (0.8, 0.5), (2.6, 0))
    rush = sec - RUSH
    fast = sweep(noise(815, rush, -1), np.geomspace(80, 700, 12), np.geomspace(400, 11000, 12)) * bend(
        rush, (0, 0), (rush * 0.5, 0.10), (rush * 0.85, 0.46), (rush - 0.02, 1), (rush, 0))
    engine = generator(rush, 20, 150, ((0, 0), (rush * 0.5, 0.26), (rush - 0.02, 1), (rush, 0)))
    gold = [(3.55 + 0.075 * i, rod(820 + i, r.uniform(2300, 5200), 1.0, 0.7, 0.5, 9000), 0.026 * r.uniform(0.4, 1)) for i in range(26)]
    return mix(sec, (0, strike('iron', 0.55), 0.7), (0, strike('door', 0.7), 0.6), (0, scrape(816, WHEEL_STOP, 0.75, ((0, 1), (0.6, 0.6), (1, 0.2))), 0.15), *ticks,
               (WHEEL_STOP, strike('iron', 0.72), 0.85), (WHEEL_STOP, strike('shut', 0.7), 0.6), *locks,
               (last, strike('iron', 0.55), 0.95), (last, strike('door', 0.75), 0.7), (last, thump(1.0, 130, 36, 0.04, 0.8, 2.2), 0.85),
               (SWING - 0.03, breath, 0.55), (SWING, door, 0.8), *gold, (RUSH, fast, 1.1), (RUSH, engine, 0.26))


def press():
    """Seen in slow motion: half the blows at first, all of them once the telegram comes"""
    sec = END - PRESS
    beat, stop = (SLAP - PRESS) / 13, SLAP - PRESS
    parts = [(0, strike('iron', 0.5), 0.7), (0, strike('press', 0.62), 0.6)]
    for b in range(13):
        late = b >= 8
        if late or b % 4 == 0:
            parts.append((b * beat, strike('press', 0.86), 0.5))
        if b % 4 == 2 or (late and b % 2 == 0):
            parts.append((b * beat, strike('press2', 0.86), 0.42))
        parts.append((b * beat + beat / 2, steam(b % 5, 0.14), 0.10 + 0.006 * b))
    machine = mix(sec, *[(k * beat / 2, strike(('catch', 'key3', 'bolt', 'key2')[k % 4], 0.7), 0.20) for k in range(26)])
    r = dice(830)
    sheets = [(r.uniform(0.3, stop - 0.5), eq(card(k, r.uniform(0.5, 0.95)), ('high', 380)), r.uniform(0.10, 0.28)) for k in range(34)]
    by = lambda seed, s, low, high: sweep(noise(seed, s, -1), np.array([low, low * 2.4, low * 0.8]), np.array([high, high * 2.2, high * 0.6])) * bend(s, (0, 0), (s * 0.45, 1), (s, 0))
    at, flaps = PAPER - PRESS, []
    while at < stop - 0.06:
        u = (at - (PAPER - PRESS)) / (SLAP - PAPER)
        flaps.append((at, card(len(flaps), 0.62 + 0.38 * u), 0.10 + 0.50 * u))
        at += 0.17 - 0.105 * u
    return mix(sec, *parts, (0, machine), *sheets, (0.7, by(832, 1.1, 180, 1200), 0.7), (2.3, by(833, 1.2, 140, 1000), 0.8), (3.7, by(835, 1.0, 180, 1300), 0.7),
               *flaps, (0.5, debris(834, 2.6, 12, 0.55, 0.95), 0.10))


def sounds():
    dry = mix(END, (0, coin(), 0.75), (VAULT, vault(), 1.0), (PRESS, press(), 1.05))
    # further to the sides than the picture: a cinema, not a table
    wide = in_room(dry, 0.42)[:samples(END)]
    return wide + pan(eq(noise(840, END, -4), ('low', 300)) * bend(END, (0, 0), (1.5, 0.5), (VAULT - 0.1, 1), (VAULT + 0.1, 0.4), (PRESS, 1), (SLAP, 0.6), (END, 0.3)), -0.7) * 0.05


def slap():
    beat = END - SLAP
    return in_room(mix(beat, (0, card(0, 0.7), 1.0), (0.004, card(2, 0.55), 0.8), (0, thump(0.3, 150, 60, 0.02, 0.18, 1.6), 0.5),
                       (0.03, paper(1, 0.30, ((0, 1), (0.3, 0.35), (1, 0))), 0.35)), 0.2)


# --- putting it on tape ----------------------------------------------------------------------------------------------

def behind_paper(x, left):
    """From the slap on, everything is heard through the sheet; `left` is how much of it"""
    under = eq(x, ('low', 210), ('low', 330)) * left
    on = bend(END, (0, 0), (SLAP - 0.004, 0), (SLAP + 0.02, 1), (END, 1))[:, None]
    return x * (1 - on) + under * on


def limit(x, top=0.93, ahead=0.004, release=0.09):
    """Steps back just before a peak comes, so that it is not cut off"""
    hop = 16
    count, k = -(-len(x) // hop), int(ahead * SR / hop)
    level = np.pad(np.abs(x).max(1), (0, count * hop - len(x))).reshape(count, hop).max(1)
    need = np.pad(np.minimum(1, top / np.maximum(level, 1e-9)), (0, k), constant_values=1)
    need = np.min([need[i:count + i] for i in range(k + 1)], 0)
    back, state = 1 - math.exp(-hop / (release * SR)), 1.0
    for i, now in enumerate(need):
        state = now if now < state else state + (now - state) * back
        need[i] = state
    gain = np.convolve(np.pad(need, (k, 0), mode='edge'), np.ones(k + 1) / (k + 1), 'valid')
    return np.clip(x * np.interp(np.arange(len(x)), np.arange(count) * hop + hop / 2, gain)[:, None], -top, top)


def master(x, balance, loud, reach=5.0, ratio=1.8):
    """An old print, but a big one: warm, held together, and never clipped"""
    x = eq(x - x.mean(0), ('high', 28))
    x = voice(x, balance, reach)
    x = x * db(-15 - loudness(x, min(6.0, len(x) / SR)))
    x = drive(squash(x, 0.30, ratio, 0.028, 0.22), 1.3)
    for _ in range(2):
        x = limit(x * db(loud - loudness(x, min(6.0, len(x) / SR))))
    return x


# the quiet pages are brought closer: a small speaker has to play them as well
FADER = (0, 6.0), (3.0, 4.5), (5.2, 1.0), (VAULT, 0), (VAULT + 0.6, 0.5), (VAULT + 1.3, 3.0), (VAULT + 4, 2.0), (PRESS, 0), (PRESS + 1.2, -1.2), (SLAP, 1.2), (END, 1.2)


def gasps(before=0.105, left=0.10):
    """Everybody stops for a tenth of a second before each blow. That is what makes it one."""
    points = [(0, 1)]
    for cut in (VAULT, PRESS):
        points += [(cut - before, 1), (cut - before + 0.045, left), (cut - 0.012, left), (cut - 0.002, 1)]
    return bend(END, *points, (END, 1))


def score_track():
    x = score().heard()
    x = x * (10 ** (bend(END, *FADER) / 20) * gasps())[:, None]
    x = master(x, (-6, -5, -6, -9, -14), -14.0)
    return edges(behind_paper(x, 0.45), 0.004, 0.012)


def sounds_track():
    x = master(sounds(), (-7, -6, -6, -8, -11), -20.5, ratio=2.4)
    x = mix(END, (0, behind_paper(x, 0.7)), (SLAP, slap() * db(-15 - loudness(slap(), 0.1))))
    return edges(np.clip(x, -0.98, 0.98), 0.004, 0.012)


def waiting_track():
    x = waiting().heard()
    n = len(x)
    # filters that remember what came before: run over three rounds, keep the middle one
    x = master(np.concatenate([x, x, x]), (-7, -5, -6, -11, -18), -20.0)[n:2 * n]
    pad = samples(PAD)
    return np.concatenate([x[-pad:], x, x[:pad]])


TRACKS = {'waiting': (waiting_track, 112), 'score': (score_track, 192), 'sounds': (sounds_track, 128)}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', default=os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'film'))
    ap.add_argument('--only', default='')
    ap.add_argument('--wav', action='store_true', help='also write them as WAV, to look at')
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    for name, (make, kbps) in TRACKS.items():
        if args.only and name not in args.only.split(','):
            continue
        x = make()
        assert loudness(x, 3.0) > -26, f'{name} is all but silent'
        path = os.path.join(args.out, f'{name}.mp3')
        subprocess.run([FFMPEG, '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', '-map_metadata', '-1', path],
                       input=x.astype('<f4').tobytes(), check=True)
        if args.wav:
            write_wav(os.path.join(args.out, f'{name}.wav'), x)
        print(f'{name:8} {len(x) / SR:7.4f} s  loud {loudness(x, 6.0):6.1f}  peak {np.abs(x).max():.2f}  {os.path.getsize(path) / 1024:.0f} KB')


if __name__ == '__main__':
    main()
