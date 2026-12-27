/**
 * What is heard with the opening film. `scripts/build_film_sound.py` makes it:
 *
 *   waiting   goes round on black, while the date is typed and the table is set
 *   score     the music of the film
 *   sounds    what is seen in it
 *
 * The picture itself is always mute. Some browsers refuse to start a film that can be heard unless somebody clicks at that very
 * moment, while the audio clock runs from the first click on. So the sound is played here and held to the picture's clock.
 */
import { FILM } from '../data/openingFilm';

const WAITING_URL = './assets/film/waiting.mp3';
/** The coin turns in the same tempo, so the film can fall in on any beat of the loop */
const BEAT = FILM.vault / 11;
const WAITING_SEC = BEAT * 32;
/** The file begins and ends with so much more of the loop */
const WAITING_PAD_SEC = 0.5;

/** What MP3 puts in front of a recording. Not every browser takes it away again; then the recording is too long. */
const LEAD_SEC = 1105 / 44100;
const leadOf = (buffer: AudioBuffer, sec: number) => (buffer.duration > sec + 0.01 ? LEAD_SEC : 0);

/** A picture is seen this long after its time has come */
const SCREEN_SEC = 0.02;
/** From here on eye and ear disagree */
const DRIFT_SEC = 0.06;
/** This is no drift: somebody has skipped */
const LEAP_SEC = 0.3;
/** Both clocks tick in steps; so many frames tell what is drift and what is not */
const FRAMES = 16;

const FADE_SEC = 0.03;
/** Whoever skips lands in the loudest bar of all */
const LATE_FADE_SEC = 0.25;

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

export class FilmSound {
  private ctx: AudioContext | null = null;
  private music: GainNode | null = null;
  private effects: GainNode | null = null;
  private withMusic = true;

  /** The film is on, from the date to its last picture */
  private on = false;
  private bedFile: Promise<AudioBuffer | null> | null = null;
  private bed: (Voice & { zeroAt: number }) | null = null;
  private files: ReadonlyArray<Blob | null> = [];
  private tracks: ReadonlyArray<AudioBuffer | null> = [];
  /** What is playing, and the moment on the audio clock at which the film began */
  private reel: { voices: Voice[]; zeroAt: number } | null = null;
  private drift: number[] = [];

  public attach(ctx: AudioContext, out: AudioNode): void {
    if (this.ctx) return;
    this.ctx = ctx;
    this.music = ctx.createGain();
    this.music.gain.value = this.withMusic ? 1 : 0;
    this.music.connect(out);
    this.effects = ctx.createGain();
    this.effects.connect(out);
    if (this.on) void this.begin();
    void this.decode();
  }

  /** Without it only what is seen can be heard */
  public setMusic(on: boolean): void {
    this.withMusic = on;
    if (this.ctx && this.music) this.music.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.08);
  }

  /** So that it can be heard at once when the screen goes black */
  public prepare(): Promise<AudioBuffer | null> {
    const { ctx } = this;
    if (!ctx) return Promise.resolve(null);
    this.bedFile ??= fetch(WAITING_URL, { priority: 'low' } as RequestInit)
      .then(async (res) => (res.ok ? ctx.decodeAudioData(await res.arrayBuffer()) : null))
      .catch(() => null)
      .then((buffer) => {
        if (!buffer) this.bedFile = null;
        return buffer;
      });
    return this.bedFile;
  }

  /** The screen is black */
  public async begin(): Promise<void> {
    this.on = true;
    const asked = performance.now();
    const buffer = await this.prepare();
    const { ctx, music } = this;
    if (!buffer || !ctx || !music || !this.on || this.bed || this.reel) return;
    const now = ctx.currentTime + 0.01;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + (performance.now() - asked > 400 ? 1.2 : 0.1));
    gain.connect(music);
    const source = ctx.createBufferSource();
    const start = WAITING_PAD_SEC + leadOf(buffer, WAITING_SEC + 2 * WAITING_PAD_SEC);
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = start;
    source.loopEnd = start + WAITING_SEC;
    source.connect(gain);
    source.start(now, start);
    this.bed = { source, gain, zeroAt: now };
  }

  /** From here to the next beat, in seconds */
  public toBeat(): number {
    if (!this.ctx || !this.bed) return 0;
    const since = this.ctx.currentTime - this.bed.zeroAt;
    return BEAT - (((since % BEAT) + BEAT) % BEAT);
  }

  /** The film's own sound has come. Resolves when it can be played. */
  public thread(score: Blob | null, sounds: Blob | null): Promise<void> {
    this.files = [score, sounds];
    return this.decode();
  }

  private async decode(): Promise<void> {
    const { ctx, files } = this;
    if (!ctx || files.length === 0) return;
    const open = async (file: Blob | null) => {
      try {
        return file && (await ctx.decodeAudioData(await file.arrayBuffer()));
      } catch {
        return null;
      }
    };
    const tracks = await Promise.all(files.map(open));
    if (this.files === files) {
      this.tracks = tracks;
      // Drop raw Blob references once decoded into AudioBuffers
      this.files = [];
    }
  }

  /** The picture has moved on to `t`. Starts the sound, and sets it right should the two ever part. */
  public follow(t: number): void {
    const { ctx } = this;
    if (!ctx || ctx.state !== 'running' || !this.tracks.some(Boolean)) return;
    // What is played now is heard later, through some headphones a good deal
    const latency = Math.min(0.4, ctx.outputLatency || ctx.baseLatency || 0);
    const zeroAt = ctx.currentTime + SCREEN_SEC - latency - t;
    if (this.reel) {
      const off = zeroAt - this.reel.zeroAt;
      this.drift.push(off);
      if (this.drift.length > FRAMES) this.drift.shift();
      const usual = [...this.drift].sort((a, b) => a - b)[this.drift.length >> 1];
      if (Math.abs(off) < LEAP_SEC && (this.drift.length < FRAMES || Math.abs(usual) < DRIFT_SEC)) return;
    }
    this.play(zeroAt);
  }

  private play(zeroAt: number): void {
    const { ctx } = this;
    if (!ctx) return;
    this.halt(FADE_SEC);
    const now = ctx.currentTime + 0.01;
    const from = now - zeroAt;
    const voices: Voice[] = [];
    [this.music, this.effects].forEach((out, i) => {
      const buffer = this.tracks[i];
      if (!buffer || !out || from >= FILM.end) return;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(from > 0.1 ? 0 : 1, now);
      gain.gain.linearRampToValueAtTime(1, now + (from > FILM.paper ? LATE_FADE_SEC : FADE_SEC));
      gain.connect(out);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(gain);
      source.start(now + Math.max(0, -from), leadOf(buffer, FILM.end) + Math.max(0, from));
      source.stop(zeroAt + FILM.end);
      voices.push({ source, gain });
    });
    this.reel = { voices, zeroAt };
    this.drift = [];
    // Better the music of the black screen than none
    if (this.tracks[0]) this.leaveBed(from < BEAT ? 1.2 : 0.3);
  }

  /** The picture stands still */
  public hold(): void {
    this.halt(0.05);
  }

  /** The film is over in `seconds`, by the picture's clock. Returns the same by the clock of what is heard. */
  public close(seconds: number): number {
    this.on = false;
    if (!this.ctx || !this.reel) return seconds;
    return Math.max(0, this.reel.zeroAt + FILM.end - this.ctx.currentTime);
  }

  /** It is gone, whether it has been seen to the end or not. Releases decoded film PCM buffers to save RAM. */
  public end(): void {
    if (this.on) this.leaveBed(0.3);
    this.on = false;
    this.halt(0.2);
    this.files = [];
    this.tracks = [];
    this.bedFile = null;
  }

  /** Something else takes over from what was heard on black */
  public leaveBed(sec: number): void {
    const { bed } = this;
    this.bed = null;
    if (bed) this.fade(bed, sec);
  }

  private halt(sec: number): void {
    const { reel } = this;
    this.reel = null;
    reel?.voices.forEach((voice) => this.fade(voice, sec));
  }

  private fade({ source, gain }: Voice, sec: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, sec / 4);
    source.onended = () => gain.disconnect();
    source.stop(now + sec * 1.3);
  }
}
