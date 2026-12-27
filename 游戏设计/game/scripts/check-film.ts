/**
 * Is the opening film whole? cut_opening_film.py makes the picture and build_film_sound.py what is heard with it, so one can be
 * renewed and the other forgotten. That has happened, and the film was mute without anything complaining.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FILM } from '../src/data/openingFilm';

const file = (name: string) => fileURLToPath(new URL(`../public/assets/film/${name}`, import.meta.url));
const check = (value: boolean, message: string) => {
  if (!value) throw new Error(message);
};

const KBIT = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const RATE = [44100, 48000, 32000];

/** Length in seconds, and the share of it in which something can be heard. Layer III in stereo only. */
function listen(name: string): { seconds: number; heard: number } {
  const data = readFileSync(file(name));
  const bits = (at: number, from: number, count: number) => {
    let value = 0;
    for (let i = from; i < from + count; i++) value = value * 2 + ((data[at + (i >> 3)] >> (7 - (i & 7))) & 1);
    return value;
  };
  let at = 0;
  if (data.toString('latin1', 0, 3) === 'ID3') at = 10 + data[6] * 0x200000 + data[7] * 0x4000 + data[8] * 0x80 + data[9];
  let seconds = 0;
  let heard = 0;
  while (at + 36 < data.length && data[at] === 0xff && (data[at + 1] & 0xfe) === 0xfa) {
    const kbit = KBIT[data[at + 2] >> 4];
    const rate = RATE[(data[at + 2] >> 2) & 3];
    check(Boolean(kbit && rate) && data[at + 3] >> 6 !== 3, `${name} cannot be read`);
    const sec = 1152 / rate;
    // The first frame may only describe the others
    if (!/Info|Xing/.test(data.toString('latin1', at + 36, at + 40))) {
      seconds += sec;
      // How much there is to say in each half of the frame, left and right
      const said = [0, 1, 2, 3].reduce((sum, part) => sum + bits(at + 4, 20 + part * 59, 12), 0);
      if (said > 400) heard += sec;
    }
    at += Math.floor((144000 * kbit) / rate) + ((data[at + 2] >> 1) & 1);
  }
  return { seconds, heard: heard / seconds };
}

for (const picture of ['opening.webm', 'opening.mp4']) {
  check(existsSync(file(picture)) && statSync(file(picture)).size > 5e6, `${picture} is missing`);
}
/** Thirty-two beats that go round, and half a second more at each end (src/audio/FilmSound.ts) */
const waiting = (FILM.vault / 11) * 32 + 1;
for (const [name, sec] of [['waiting.mp3', waiting], ['score.mp3', FILM.end], ['sounds.mp3', FILM.end]] as const) {
  check(existsSync(file(name)), `${name} is missing: run scripts/build_film_sound.py`);
  const { seconds, heard } = listen(name);
  check(seconds >= sec && seconds < sec + 0.2, `${name} is ${seconds.toFixed(2)} s long instead of ${sec.toFixed(2)}`);
  check(heard > 0.8, `${name} is silent for ${Math.round((1 - heard) * 100)} % of the time`);
  console.log(`  ${name.padEnd(12)} ${seconds.toFixed(2)} s, heard ${Math.round(heard * 100)} %`);
}
console.log('Opening film: picture and sound complete');
