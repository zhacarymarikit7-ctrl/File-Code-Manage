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

// 1-second minimal silent WAV data URI used to unlock mobile iOS/Android
// media-playback speaker routing during a user gesture.
const SILENT_UNLOCK_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

/**
 * Original, royalty-free relaxing study soundscapes generated live with Web Audio API.
 * Works completely offline with zero copyrighted files or external requests.
 * Tuned with upper harmonics and dynamics compression so chords remain warm and
 * audible on both headphones and small smartphone speakers.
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
    filterCutoff: 1150,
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
    filterCutoff: 1050,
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
    filterCutoff: 1350,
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
    filterCutoff: 980,
    hasRain: true,
  },
];

export class AmbientMusicEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private mobileUnlockAudio: HTMLAudioElement | null = null;
  private timerId: number | null = null;
  private step = 0;
  private playing = false;
  private preset: AmbientTrackPreset = AMBIENT_TRACKS[0];
  private volume = 0.65;
  private muted = false;
  private rainEnabled = true;
  private visibilityBound = false;

  private handleVisibilityOrPageShow = (): void => {
    if (!this.playing || !this.ctx) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => undefined);
    }
  };

  private bindResumeListeners(): void {
    if (this.visibilityBound || typeof window === 'undefined') return;
    this.visibilityBound = true;
    document.addEventListener('visibilitychange', this.handleVisibilityOrPageShow);
    window.addEventListener('pageshow', this.handleVisibilityOrPageShow);
    window.addEventListener('focus', this.handleVisibilityOrPageShow);
  }

  private unbindResumeListeners(): void {
    if (!this.visibilityBound || typeof window === 'undefined') return;
    this.visibilityBound = false;
    document.removeEventListener('visibilitychange', this.handleVisibilityOrPageShow);
    window.removeEventListener('pageshow', this.handleVisibilityOrPageShow);
    window.removeEventListener('focus', this.handleVisibilityOrPageShow);
  }

  private configureMobileAudioSession(): void {
    if (typeof navigator === 'undefined') return;
    try {
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (nav.audioSession && nav.audioSession.type !== 'playback') {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // Ignore browsers without AudioSession API
    }
  }

  private triggerMobileAudioUnlockElement(): void {
    if (typeof window === 'undefined') return;
    try {
      if (!this.mobileUnlockAudio) {
        const el = new Audio(SILENT_UNLOCK_WAV) as HTMLAudioElement & { playsInline?: boolean };
        el.playsInline = true;
        el.setAttribute('playsinline', '');
        el.setAttribute('webkit-playsinline', '');
        el.preload = 'auto';
        el.loop = false;
        el.volume = 0.01;
        this.mobileUnlockAudio = el;
      }
      const el = this.mobileUnlockAudio;
      if (el.paused) {
        el.currentTime = 0;
        const p = el.play();
        if (p && typeof p.then === 'function') {
          void p
            .then(() => {
              el.pause();
            })
            .catch(() => undefined);
        }
      }
    } catch {
      // Ignore unlock element errors
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    this.configureMobileAudioSession();
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor({ latencyHint: 'playback' });

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.01;
      comp.release.value = 0.25;

      const master = this.ctx.createGain();
      master.gain.value = this.muted ? 0 : this.volume;

      comp.connect(master);
      master.connect(this.ctx.destination);

      this.compressor = comp;
      this.masterGain = master;
      this.bindResumeListeners();
    }
    return this.ctx;
  }

  private playSilentPulse(ctx: AudioContext): void {
    try {
      const buf = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Ignore if context cannot start buffer yet
    }
  }

  /**
   * Call synchronously inside mobile user gestures (`click` / `touchend` / `keydown`)
   * so iOS Safari and Android Chrome unlock speaker output immediately.
   */
  public unlockFromGesture(): void {
    const ctx = this.ensureContext();
    this.triggerMobileAudioUnlockElement();
    if (!ctx) return;
    if (ctx.state !== 'running') {
      try {
        void ctx.resume().catch(() => undefined);
      } catch {
        // Ignore resume errors
      }
    }
    this.playSilentPulse(ctx);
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
      data[i] = (b0 + b1 + b2) * 0.34;
    }
    return buffer;
  }

  private startRainLayer(): void {
    const ctx = this.ctx;
    const bus = this.compressor || this.masterGain;
    if (!ctx || !bus || this.rainSource) return;

    const src = ctx.createBufferSource();
    src.buffer = this.createRainBuffer(ctx);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1150;

    const gain = ctx.createGain();
    const shouldHear = this.rainEnabled && this.preset.hasRain;
    gain.gain.value = shouldHear ? 0.2 : 0.0001;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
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
    const bus = this.compressor || this.masterGain;
    if (!ctx || !bus || !this.playing) return;

    const chord = this.preset.chords[this.step % this.preset.chords.length];
    const barDuration = (60 / this.preset.bpm) * 4;
    const now = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const startCutoff = Math.max(1600, this.preset.filterCutoff * 1.65);
    const endCutoff = Math.max(760, this.preset.filterCutoff * 0.85);
    filter.frequency.setValueAtTime(startCutoff, now);
    filter.frequency.exponentialRampToValueAtTime(endCutoff, now + barDuration);
    filter.Q.value = 0.7;

    const chordGain = ctx.createGain();
    chordGain.gain.setValueAtTime(0.0001, now);
    chordGain.gain.linearRampToValueAtTime(0.32, now + 0.35);
    chordGain.gain.exponentialRampToValueAtTime(0.002, now + barDuration + 0.9);

    filter.connect(chordGain);
    chordGain.connect(bus);

    chord.forEach((freq, idx) => {
      // Fundamental body voice
      const osc = ctx.createOscillator();
      osc.type = this.preset.waveform;
      osc.frequency.setValueAtTime(freq, now);
      osc.detune.setValueAtTime((idx - 1.5) * 4.5, now);
      osc.connect(filter);
      osc.start(now + idx * 0.04);
      osc.stop(now + barDuration + 1.1);

      // Octave upper-harmonic layer (350-800+ Hz) so phone speakers reproduce chords clearly
      const harmonicOsc = ctx.createOscillator();
      harmonicOsc.type = 'triangle';
      harmonicOsc.frequency.setValueAtTime(freq * 2, now);
      harmonicOsc.detune.setValueAtTime((idx - 1.5) * 6, now);

      const harmonicGain = ctx.createGain();
      harmonicGain.gain.setValueAtTime(0.38, now);

      harmonicOsc.connect(harmonicGain);
      harmonicGain.connect(filter);
      harmonicOsc.start(now + idx * 0.04);
      harmonicOsc.stop(now + barDuration + 1.1);
    });

    // Soft electric-piano / bell melody accent note clearly audible on phone speakers
    if (this.step % 2 === 0 || Math.random() > 0.35) {
      const noteFreq =
        this.preset.accentNotes[
          Math.floor(Math.random() * this.preset.accentNotes.length)
        ];
      const accentStart = now + barDuration * 0.3;
      const accentOsc = ctx.createOscillator();
      accentOsc.type = 'triangle';
      accentOsc.frequency.setValueAtTime(noteFreq, accentStart);

      const accentGain = ctx.createGain();
      accentGain.gain.setValueAtTime(0.0001, accentStart);
      accentGain.gain.linearRampToValueAtTime(0.14, accentStart + 0.08);
      accentGain.gain.exponentialRampToValueAtTime(0.0001, now + barDuration * 0.95);

      accentOsc.connect(accentGain);
      accentGain.connect(bus);
      accentOsc.start(accentStart);
      accentOsc.stop(now + barDuration + 0.15);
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

    this.triggerMobileAudioUnlockElement();

    if (ctx.state !== 'running') {
      try {
        const resumePromise = ctx.resume();
        this.playSilentPulse(ctx);
        await resumePromise;
      } catch {
        return false;
      }
    }

    if ((ctx.state as string) !== 'running') {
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
    if (this.mobileUnlockAudio) {
      try {
        this.mobileUnlockAudio.pause();
      } catch {
        // Ignore
      }
    }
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
      this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.05);
    } catch {
      this.masterGain.gain.value = target;
    }
  }

  private updateRainGain(): void {
    if (!this.ctx || !this.rainGain) return;
    const target = this.rainEnabled && this.preset.hasRain ? 0.2 : 0.0001;
    try {
      this.rainGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.rainGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
    } catch {
      this.rainGain.gain.value = target;
    }
  }

  public dispose(): void {
    this.pause();
    this.unbindResumeListeners();
    if (this.mobileUnlockAudio) {
      this.mobileUnlockAudio.src = '';
      this.mobileUnlockAudio = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
      this.compressor = null;
      this.masterGain = null;
    }
  }
}
