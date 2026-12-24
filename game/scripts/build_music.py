"""Builds the score: four loops that run in step at 126 beats per minute, and the air of the room.

    python3 scripts/build_music.py [--out DIR] [--only air,pulse,drums,lead,room]

air    drones, wind and a crowd far off            always there
pulse  bass, a heart behind the wall, clockwork    always there
drums  kick, anvil, steam                          at the table; loud while the turn is being settled
lead   low brass, sirens                           when the bank is about to fall

Everything is made here: synthesis plus hits on iron cut from the project's own recordings. The loops have different
lengths, so the same bars rarely meet twice. Each file is `PAD` seconds of the loop's end, the loop, and `PAD` seconds of its
beginning: played from PAD to PAD + length it closes without a seam although MP3 cannot start or stop on a given sample.
"""

import argparse
import os
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from sound_kit import (  # noqa: E402
    AUDIO, FFMPEG, SR, _response, bend, click, clock, convolve, cut, db, dice, drive, edges, eq, fall, in_room, loudness, mix,
    noise, pan, room_impulse, samples, squash, stretch, strike, sweep, thump, voice, write_wav,
)

BPM = 126
STEP = SR * 60 // BPM // 4  # a sixteenth: 5250 samples exactly
BAR = STEP * 16
PAD = STEP * 4
D = 36.7081  # D1, the only key there is


class Loop:
    """A stereo track of whole bars; what rings on past its end is heard at its beginning."""

    def __init__(self, bars):
        self.bars = bars
        self.x = np.zeros((bars * BAR, 2))

    def put(self, step, sound, gain=1.0, where=0.0):
        sound = (pan(sound, where) if sound.ndim == 1 else sound) * gain
        at, n = int(round(step * STEP)) % len(self.x), len(self.x)
        while len(sound):
            k = min(len(sound), n - at)
            self.x[at:at + k] += sound[:k]
            sound, at = sound[k:], 0


def around(x, effect, lead=1.6):
    """Runs an effect with memory over a loop as if the loop had been playing before"""
    k = samples(lead)
    return effect(np.concatenate([x[-k:], x]))[k:k + len(x)]


def round_eq(x, *stages):
    f = np.fft.rfftfreq(len(x), 1 / SR)
    h = np.ones(len(f), complex)
    for stage in stages:
        h *= _response(stage[0], f, stage[1], stage[2] if len(stage) > 2 else 0.707, stage[3] if len(stage) > 3 else 0)
    return np.fft.irfft(np.fft.rfft(x, axis=0) * (h if x.ndim == 1 else h[:, None]), len(x), axis=0)


def hall(x, wet, t60=1.9, low=140, high=3200):
    """A hall made of the same concrete, for things that are far away or huge"""
    impulse = room_impulse(31, t60, t60 * 1.3)
    return around(x, lambda y: y + eq(convolve(y, impulse)[:len(y)], ('high', low), ('low', high)) * wet, t60 * 1.3)


def ducked(bars, steps, depth=0.8, back=0.20):
    """Gain that gives way to the kick on the given steps of the loop"""
    n = bars * BAR
    gain = np.ones(n)
    t = np.arange(samples(back * 1.8)) / SR
    dip = 1 - depth * np.where(t < 0.03, 1, np.exp(-((t - 0.03) / back) * 3.2))
    for s in steps:
        at = (np.arange(len(t)) + int(s * STEP)) % n
        gain[at] = np.minimum(gain[at], dip)
    return gain[:, None]


# --- voices ----------------------------------------------------------------------------------------------------------

def reed(freqs, sec, bright, dark, closing, resonance=1.3, amount=2.0, seed=0, top=7000):
    """Detuned saw voices through a closing filter, then overdriven; harmonics are summed, so nothing folds back"""
    t, r = clock(sec), dice(seed)
    edge = dark + (bright - dark) * np.exp(-t / closing)
    y = np.zeros(len(t))
    for f in np.atleast_1d(freqs):
        for k in range(1, int(min(70, top / f)) + 1):
            x = k * f / edge
            y += np.sin(2 * np.pi * k * f * t + r.uniform(0, 1.2)) / k / np.sqrt((1 - x * x) ** 2 + (x / resonance) ** 2)
    return drive(y / (1.4 * len(np.atleast_1d(freqs)) ** 0.7), amount)


def kick(i):
    body = mix(0.42, (0, thump(0.40, 232, 48, 0.020, 0.30, 2.8)), (0, click(700, 0.006, 900, 8000), 0.5), (0, strike('wood', 1.25), 0.4), (0, strike('door', 1.2), 0.18))
    return drive(body, 1.5 + 0.2 * i)


def heart():
    return eq(thump(0.34, 128, 46, 0.026, 0.27, 2.0), ('low', 240))


def anvil(i):
    rasp = eq(noise(710 + i, 0.24), ('high', 900), ('peak', 2100, 1, 5)) * fall(samples(0.24), 0.20)
    return drive(mix(0.7, (0, strike('shut', 0.92)), (0, strike('iron', 1.15 + 0.06 * i), 0.5), (0, rasp, 0.55), (0, thump(0.16, 230, 120, 0.02, 0.11), 0.7)), 1.6)


def steam(i, sec=0.11):
    return eq(noise(720 + i, sec), ('high', 5200), ('high', 5200), ('peak', 8200, 1.2, 4)) * bend(sec, (0, 1), (sec * 0.25, 0.5), (sec, 0))


def tick(i, rate=1.0):
    return strike(('key1', 'key2', 'key4', 'key6', 'key3')[i % 5], rate)


# --- the four loops --------------------------------------------------------------------------------------------------

def pulse(bars=16):
    r, bass, rest = dice(1), Loop(bars), Loop(bars)
    beat = heart()
    # two bars of a gallop on one note; every fourth bar leans on the semitone above
    gallop = ((2, 1.0), (3, 0.7), (6, 0.95), (7, 0.7), (10, 1.0), (11, 0.7), (14, 0.95), (15, 0.75)), ((1, 0.5), (2, 1.0), (3, 0.7), (6, 1.0), (7, 0.6), (9, 0.5), (10, 1.0), (11, 0.7), (13, 0.6), (14, 1.0), (15, 0.8))
    turn = {3: {14: 2 ** (1 / 12), 15: 2 ** (1 / 12)}, 7: {10: 2 ** (1 / 12), 11: 2 ** (1 / 12), 14: 2 ** (-2 / 12), 15: 2 ** (-2 / 12)}}
    for bar in range(bars):
        opening = 0.5 - 0.5 * np.cos(2 * np.pi * bar / bars)
        for s, level in gallop[bar % 2]:
            f = 2 * D * turn.get(bar % 8, {}).get(s, 1)
            bass.put(bar * 16 + s, edges(reed((f, f * 1.004), 0.135, 520 + 1900 * opening * level, 190 + 190 * opening, 0.040, 1.9, 3.0, seed=s), 0.002, 0.012), 0.42 * level)
        for q in range(4):
            rest.put(bar * 16 + q * 4, beat, 0.85 if q % 2 == 0 else 0.7)
        for e in range(8):
            rest.put(bar * 16 + e * 2, tick(e % 2, 1.3 if e % 2 == 0 else 1.02), 0.15 if e % 4 else 0.21, -0.35 if e % 2 else 0.35)
        for s in range(16):
            level = (0.55, 0.2, 0.38, 0.24)[s % 4] * r.uniform(0.8, 1.1)
            rest.put(bar * 16 + s, steam(s % 5, 0.035), 0.11 * level, 0.2 * (-1) ** s)
    # a telegraph next door sends the same three letters
    morse = [0, 2, 4, 8, 12, 16, 20, 24, 26, 28]
    for start in (bars * 16 // 2 + 2, bars * 16 - 38):
        for k, s in enumerate(morse):
            rest.put(start + s, eq(tick(3, 1.7), ('high', 900)), 0.13, -0.6)
            rest.put(start + s + (0.9 if not 3 <= k <= 5 else 2.6), eq(tick(1, 1.5), ('high', 700)), 0.08, -0.6)
    far = in_room(eq(strike('iron', 0.55), ('low', 1300)), 0.9)
    for at in (3 * 16 + 12, 11 * 16 + 8):
        rest.put(at, far, 0.13, 0.0)
    low = bass.x * ducked(bars, range(0, bars * 16, 4), 0.7, 0.14)
    return hall(low + rest.x, 0.16, 1.2, 260, 4200)


def drums(bars=32):
    r, hits, metal, tops = dice(2), Loop(bars), Loop(bars), Loop(bars)
    beats, kicks = [], [kick(0), kick(1)]
    for bar in range(bars):
        fill, first = bar % 16 == 15, bar * 16
        steps = [0, 4, 8, 12]
        if bar % 4 == 3:
            steps += [14]
        if bar % 8 == 5:
            steps += [7]
        if bar % 8 == 7:
            steps += [10, 15]
        if fill:
            steps = [0, 3, 6]
        for s in steps:
            hits.put(first + s, kicks[s % 4 != 0], 1.0 if s % 4 == 0 else 0.72)
            beats.append(first + s)
        for s in (4, 12):
            if not (fill and s == 12):
                metal.put(first + s, anvil(bar % 3), 0.62, 0.06)
        if bar % 2:
            metal.put(first + 15, anvil(1), 0.16, 0.3)
        if bar % 4 == 2:
            metal.put(first + 7, anvil(2), 0.2, -0.3)
        if bar % 16 >= 8:  # sheet iron, three against four
            for s, where in ((3, -0.5), (6, 0.5), (11, -0.35), (14, 0.35)):
                metal.put(first + s, eq(strike(('bolt', 'latch', 'catch', 'bolt')[s % 4], 0.8), ('high', 220)), 0.30, where)
        if bar % 2 == 0:
            metal.put(first + 6, strike('press', 1.0), 0.24, -0.4)
        if fill:
            for k in range(8):
                metal.put(first + 8 + k, strike('door' if k % 2 else 'shut', 0.8 + 0.09 * k), 0.24 + 0.06 * k, 0.6 * (-1) ** k * (1 - k / 9))
        for s in range(16):
            if s % 4 == 2 and not fill:
                tops.put(first + s, steam(s % 5, 0.15), 0.34, 0.15)
            tops.put(first + s, steam((s + bar) % 5, 0.03), 0.17 * (1.0, 0.45, 0.7, 0.55)[s % 4] * r.uniform(0.8, 1.15), -0.25)
    rumble = around(hits.x, lambda y: eq(convolve(y.mean(1), room_impulse(33, 1.1, 1.3))[:len(y)], ('low', 110), ('low', 160), ('high', 38)), 1.3)
    rumble = drive(rumble / np.abs(rumble).max(), 2.0) * ducked(bars, beats, 0.95, 0.16)
    metal = hall(metal.x, 0.34, 1.5, 300, 5200)
    all_ = hits.x * 0.95 + rumble * 0.30 + (metal + tops.x) * ducked(bars, beats, 0.35, 0.10)
    return around(all_, lambda y: squash(drive(y, 1.25), 0.42, 3, 0.012, 0.11))


def lead(bars=32):
    stabs, wide = Loop(bars), Loop(bars)
    semitone = 2 ** (1 / 12)
    riff = {0: ((0, 0), (3, 0), (6, 1), (8, 0), (11, 0), (14, -2)), 1: ((0, 0), (3, 0), (6, 1), (8, 3), (11, 1), (14, 0))}
    for bar in range(bars):
        part = bar // 8
        if part == 2:
            continue
        for s, up in riff[bar % 2]:
            f = 2 * D * semitone ** up
            voices = (f, f * 1.006, f * 0.994, f * 2.003) if part else (f, f * 1.006, f * 0.994)
            sec = 0.21 if s not in (8, 14) else 0.16
            stab = edges(reed(voices, sec, 1500 + 500 * part, 220, 0.075, 1.1, 2.4, seed=s + bar % 2), 0.004, 0.03)
            stabs.put(bar * 16 + s, stab, 0.5 if s % 8 else 0.62, 0.12 * (-1) ** s)
    for bar in range(0, bars, 8):  # the big one: brass and iron
        sec = 3.4
        f = np.array([D, D * 1.004, 2 * D, 2 * D * 1.003, 3 * D * 0.999, 4 * D * 1.002])
        blow = reed(f, sec, 260, 1100, 0.5, 0.9, 3.0, seed=bar) * bend(sec, (0, 0), (0.05, 1), (0.9, 0.75), (sec, 0))
        wide.put(bar * 16, mix(sec, (0, blow, 0.8), (0, strike('iron', 0.5), 0.8), (0, thump(1.2, 110, 36, 0.05, 1.0, 2.2), 0.8)), 0.62)
    # two sirens that never agree
    for bar, where in ((16, -0.6), (18, 0.6), (20, -0.6), (22, 0.6)):
        sec = 2 * BAR / SR * 1.05
        t = clock(sec)
        bow = 4 * D * semitone ** 7 * (1 + (semitone - 1) * (0.5 - 0.5 * np.cos(2 * np.pi * t / (BAR / SR)))) * (1.003 if where > 0 else 1)
        phase = 2 * np.pi * np.cumsum(bow) / SR
        horn = sum(np.sin(phase * k) / k ** 0.8 for k in range(1, 12))
        wide.put(bar * 16, eq(drive(horn / 3, 1.5), ('low', 1500), ('high', 180)) * bend(sec, (0, 0), (0.5, 1), (sec - 0.6, 1), (sec, 0)), 0.17, where)
        for s in range(0, 32, 2):  # under them the riff is only a rhythm
            stabs.put(bar * 16 + s, edges(reed((2 * D, 2 * D * 1.005), 0.10, 900, 160, 0.03, 1.5, 2.2, seed=s), 0.002, 0.015), 0.34 if s % 6 else 0.5)
    for bar in (14, 30):  # air is drawn in before it starts again
        sec = 2 * BAR / SR
        wide.put(bar * 16, sweep(noise(740 + bar, sec), np.geomspace(300, 2400, 16), np.geomspace(1200, 12000, 16)) * bend(sec, (0, 0), (sec * 0.7, 0.35), (sec - 0.03, 1), (sec, 0)), 0.34)
    beats = [b * 4 for b in range(bars * 4)]
    return hall(stabs.x * ducked(bars, beats, 0.45, 0.12) + wide.x, 0.30, 1.9, 160, 3600)


def air(bars=24):
    n, sec = bars * BAR, bars * BAR / SR
    t = np.arange(n) / SR
    whole = lambda f: round(f * sec) / sec
    out = np.zeros((n, 2))
    for side in range(2):
        r = dice(50 + side)
        y = np.zeros(n)
        for f, level in ((D, 0.8), (2 * D, 1.0), (3 * D, 0.5), (4 * D * 2 ** (1 / 12), 0.16)):
            for off in (0.997, 1.0, 1.0035):
                slow = 0.5 + 0.5 * np.sin(2 * np.pi * whole(r.uniform(0.05, 0.16)) * t + r.uniform(0, 6))
                for k in range(1, 9):
                    y += level / k * np.sin(2 * np.pi * whole(f * off * k) * t + r.uniform(0, 6)) * (slow if k > 2 else 0.6 + 0.4 * slow) / (1 + (k * f / 420) ** 2)
        wind = np.fft.irfft(np.fft.rfft(dice(60 + side).standard_normal(n)) * (np.maximum(20, np.fft.rfftfreq(n, 1 / SR)) / 1000) ** -0.75, n)
        wind = round_eq(wind, ('band', 480, 0.7)) * (0.55 + 0.45 * np.sin(2 * np.pi * whole(0.066) * t + side * 2))
        out[:, side] = y / 7 + wind * 0.10
    crowd = np.concatenate([cut('theme_crowd_protest.wav', 1.3, 3.6, 0.05, 0.05), cut('theme_crowd_protest.wav', 1.3, 3.6, 0.05, 0.05)[::-1]])
    for side in range(2):
        far = stretch(np.roll(crowd, side * 9000), n / len(crowd) + 0.01, 4096, 70 + side)[:n]
        blend = np.linspace(0, 1, SR)
        far[:SR] = far[:SR] * blend + far[-SR:] * (1 - blend) if len(far) >= SR else far[:SR]
        far = np.pad(far, (0, n - len(far)))
        far[-SR:] *= np.linspace(1, 0, SR) ** 0.5
        out[:, side] += round_eq(far / np.abs(far).max(), ('high', 260), ('low', 900), ('low', 1300)) * 0.30 * (0.5 - 0.5 * np.cos(2 * np.pi * whole(0.045) * t))
    loop = Loop(bars)
    loop.x = out
    for at, rate, where in ((6 * 16 + 5, 0.42, -0.5), (15 * 16 + 9, 0.36, 0.5), (21 * 16 + 2, 0.5, 0.1)):
        loop.put(at, eq(in_room(strike('iron', rate), 0.9), ('low', 1000)), 0.4, where)
    return hall(loop.x, 0.22, 2.4, 90, 2200)


def room(sec=24):
    """What is heard when nothing happens: a tube lamp, a fan in the wall, water in a pipe"""
    n = samples(sec)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for side in range(2):
        f = np.maximum(15, np.fft.rfftfreq(n, 1 / SR))
        low = np.fft.irfft(np.fft.rfft(dice(80 + side).standard_normal(n)) * (f / 200) ** -1.1, n)
        out[:, side] = round_eq(low, ('low', 300), ('high', 45)) * 0.20 * (1 + 0.12 * np.sin(2 * np.pi * 7 * t))
        hiss = np.fft.irfft(np.fft.rfft(dice(84 + side).standard_normal(n)) * (f / 1000) ** -0.4, n)
        out[:, side] += round_eq(hiss, ('high', 500), ('low', 5200)) * 0.012
    hum = sum(np.sin(2 * np.pi * 50 * k * t + k) * a for k, a in ((2, 1), (4, 0.6), (6, 0.45), (8, 0.22), (10, 0.18), (12, 0.12), (18, 0.07), (24, 0.05)))
    flutter = 0.8 + 0.2 * np.sin(2 * np.pi * 0.25 * t) * np.sin(2 * np.pi * (5 / 24) * t)
    out += (hum * flutter)[:, None] * 0.030 * np.array([0.8, 1.1])
    r = dice(88)
    for _ in range(9):  # drops
        at, x = int(r.uniform(0, n)), thump(0.05, r.uniform(900, 1500), r.uniform(1700, 2600), 0.012, 0.03, 1)
        drop = eq(in_room(x, 1.4), ('high', 500)) * r.uniform(0.006, 0.016)
        idx = (np.arange(len(drop)) + at) % n
        out[idx] += drop
    return out


# ---------------------------------------------------------------------------------------------------------------------

# loudness, and where the energy sits: below 120 Hz, to 400, to 1500, to 5000, above
LOOPS = {
    'air': (air, -27.0, (-4, -4, -9, -19, -32)), 'pulse': (pulse, -19.5, (-4, -5, -8, -13, -17)), 'drums': (drums, -15.5, (-4, -6, -8, -10, -13)),
    'lead': (lead, -18.5, (-6, -4, -6, -11, -20)), 'room': (room, -32.0, None),
}


def encode(x, path, pad, kbps):
    ringed = np.concatenate([x[-pad:], x, x[:pad]])
    subprocess.run([FFMPEG, '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', '-map_metadata', '-1', path],
                   input=np.clip(ringed, -1, 1).astype('<f4').tobytes(), check=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', default=os.path.join(AUDIO, 'music'))
    ap.add_argument('--only', default='')
    ap.add_argument('--wav', action='store_true', help='also write the bare loops as WAV, to look at')
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    for name, (make, loud, balance) in LOOPS.items():
        if args.only and name not in args.only.split(','):
            continue
        x = make()
        x = x - x.mean(0)
        if balance:
            x = around(x, lambda y: voice(y, balance, 8.0))
        x = x * db(loud - loudness(x, len(x) / SR))
        top = np.abs(x).max()
        if top > 0.92:
            x = 0.95 * np.tanh(x / 0.95)
        path = os.path.join(args.out, f'{name}.mp3')
        encode(x, path, PAD, 112 if name != 'room' else 64)
        if args.wav:
            write_wav(os.path.join(args.out, f'{name}.wav'), x)
        print(f'{name:6} {len(x) / SR:7.4f} s ({len(x)} samples)  loud {loudness(x, len(x) / SR):6.1f}  peak {20 * np.log10(top):5.1f}  {os.path.getsize(path) / 1024:.0f} KB')


if __name__ == '__main__':
    main()
