export interface AmbientTrackPreset {
  id: string;
  title: string;
  subtitle: string;
  vibe: string;
  bpm: number;
  chords: number[][];
  accentNotes: number[];
  waveform: OscillatorType;
  filterCutoff: number;
  hasRain: boolean;
}

/**
 * Original, royalty-free relaxing study soundscapes generated live with Web Audio API.
 * Works completely offline with zero copyrighted files or external requests.
 */
export const AMBIENT_TRACKS: AmbientTrackPreset[] = [
  {
    id: 'midnight-lofi',
    title: 'Midnight Lo-Fi Keys',
    subtitle: 'Warm electric-piano 7th chords for late-night coding',
    vibe: 'Chill',
    bpm: 64,
    // Cmaj7 -> Am7 -> Fmaj7 -> G6
    chords: [
      [130.81, 164.81, 196.0, 246.94],
      [110.0, 164.81, 196.0, 261.63],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 329.63],
    ],
    accentNotes: [523.25, 493.88, 440.0, 392.0, 329.63],
    waveform: 'triangle',
    filterCutoff: 900,
    hasRain: true,
  },
  {
    id: 'rainy-campus',
    title: 'Rainy Campus Window',
    subtitle: 'Soft rain ambience over mellow felt-piano intervals',
    vibe: 'Calm',
    bpm: 56,
    // Fmaj7 -> Em7 -> Dm7 -> Cmaj7
    chords: [
      [174.61, 220.0, 261.63, 329.63],
      [164.81, 196.0, 246.94, 293.66],
      [146.83, 174.61, 220.0, 261.63],
      [130.81, 164.81, 196.0, 246.94],
    ],
    accentNotes: [523.25, 587.33, 659.25, 440.0, 392.0],
    waveform: 'sine',
    filterCutoff: 760,
    hasRain: true,
  },
  {
    id: 'sunset-opm',
    title: 'Golden Hour Chords',
    subtitle: 'Dreamy indie-acoustic major-7th progressions',
    vibe: 'Warm',
    bpm: 72,
    // Dmaj7 -> Bm7 -> Gmaj7 -> A6
    chords: [
      [146.83, 185.0, 220.0, 277.18],
      [123.47, 146.83, 185.0, 220.0],
      [196.0, 246.94, 293.66, 369.99],
      [220.0, 277.18, 329.63, 369.99],
    ],
    accentNotes: [554.37, 587.33, 493.88, 440.0, 369.99],
    waveform: 'triangle',
    filterCutoff: 1100,
    hasRain: false,
  },
  {
    id: 'deep-focus-pad',
    title: 'Deep Focus Drift',
    subtitle: 'Slow analog pad wash for uninterrupted flow state',
    vibe: 'Focus',
    bpm: 48,
    // EbMaj7 -> Cm9 -> AbMaj7 -> Bb6
    chords: [
      [155.56, 196.0, 233.08, 293.66],
      [130.81, 155.56, 196.0, 233.08],
      [207.65, 261.63, 311.13, 392.0],
      [233.08, 293.66, 349.23, 392.0],
    ],
    accentNotes: [466.16, 587.33, 622.25, 392.0],
    waveform: 'sine',
    filterCutoff: 680,
    hasRain: true,
  },
];

export class AmbientMusicEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private timerId: number | null = null;
  private step = 0;
  private playing = false;
  private preset: AmbientTrackPreset = AMBIENT_TRACKS[0];
  private volume = 0.35;
  private muted = false;
  private rainEnabled = true;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  private createRainBuffer(ctx: AudioContext): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    // Gentle pink-like soft noise for soothing vinyl/rain warmth
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2) * 0.25;
    }
    return buffer;
  }

  private startRainLayer(): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master || this.rainSource) return;

    const src = ctx.createBufferSource();
    src.buffer = this.createRainBuffer(ctx);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;

    const gain = ctx.createGain();
    const shouldHear = this.rainEnabled && this.preset.hasRain;
    gain.gain.value = shouldHear ? 0.14 : 0.0001;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start();

    this.rainSource = src;
    this.rainGain = gain;
  }

  private stopRainLayer(): void {
    if (this.rainSource) {
      try {
        this.rainSource.stop();
        this.rainSource.disconnect();
      } catch {
        // Ignore already-stopped source
      }
      this.rainSource = null;
    }
    this.rainGain = null;
  }

  private triggerChord(): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master || !this.playing) return;

    const chord = this.preset.chords[this.step % this.preset.chords.length];
    const barDuration = (60 / this.preset.bpm) * 4;
    const now = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(this.preset.filterCutoff, now);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(320, this.preset.filterCutoff * 0.55),
      now + barDuration
    );
    filter.Q.value = 0.7;

    const chordGain = ctx.createGain();
    chordGain.gain.setValueAtTime(0.0001, now);
    chordGain.gain.linearRampToValueAtTime(0.14, now + 0.55);
    chordGain.gain.exponentialRampToValueAtTime(0.001, now + barDuration + 0.8);

    filter.connect(chordGain);
    chordGain.connect(master);

    chord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = this.preset.waveform;
      // Subtle detune for warm lo-fi chorus feel
      osc.frequency.setValueAtTime(freq, now);
      osc.detune.setValueAtTime((idx - 1.5) * 4.5, now);
      osc.connect(filter);
      osc.start(now + idx * 0.045);
      osc.stop(now + barDuration + 1.1);
    });

    // Occasional soft high bell/keys accent note
    if (this.step % 2 === 0 || Math.random() > 0.45) {
      const noteFreq =
        this.preset.accentNotes[
          Math.floor(Math.random() * this.preset.accentNotes.length)
        ];
      const accentOsc = ctx.createOscillator();
      accentOsc.type = 'sine';
      accentOsc.frequency.setValueAtTime(noteFreq, now + barDuration * 0.35);

      const accentGain = ctx.createGain();
      accentGain.gain.setValueAtTime(0.0001, now + barDuration * 0.35);
      accentGain.gain.linearRampToValueAtTime(0.045, now + barDuration * 0.35 + 0.12);
      accentGain.gain.exponentialRampToValueAtTime(0.0001, now + barDuration * 0.95);

      accentOsc.connect(accentGain);
      accentGain.connect(master);
      accentOsc.start(now + barDuration * 0.35);
      accentOsc.stop(now + barDuration + 0.1);
    }

    this.step = (this.step + 1) % this.preset.chords.length;
  }

  private scheduleLoop(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    const barMs = Math.max(2500, Math.round((60 / this.preset.bpm) * 4000));
    this.triggerChord();
    this.timerId = window.setInterval(() => {
      if (this.playing) this.triggerChord();
    }, barMs);
  }

  public async start(preset?: AmbientTrackPreset): Promise<boolean> {
    if (preset) {
      this.preset = preset;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return false;
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (ctx.state !== 'running') {
        return false;
      }
    } catch {
      return false;
    }
    this.playing = true;
    this.step = 0;
    this.updateGain();
    this.startRainLayer();
    this.updateRainGain();
    this.scheduleLoop();
    return true;
  }

  public pause(): void {
    this.playing = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.stopRainLayer();
  }

  public setPreset(preset: AmbientTrackPreset): void {
    this.preset = preset;
    this.updateRainGain();
    if (this.playing) {
      this.step = 0;
      this.scheduleLoop();
    }
  }

  public setVolume(value: number): void {
    this.volume = Math.max(0, Math.min(1, value));
    this.updateGain();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.updateGain();
  }

  public setRainEnabled(enabled: boolean): void {
    this.rainEnabled = enabled;
    this.updateRainGain();
  }

  private updateGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted ? 0 : this.volume;
    try {
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    } catch {
      this.masterGain.gain.value = target;
    }
  }

  private updateRainGain(): void {
    if (!this.ctx || !this.rainGain) return;
    const target = this.rainEnabled && this.preset.hasRain ? 0.14 : 0.0001;
    try {
      this.rainGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.15);
    } catch {
      this.rainGain.gain.value = target;
    }
  }

  public dispose(): void {
    this.pause();
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
