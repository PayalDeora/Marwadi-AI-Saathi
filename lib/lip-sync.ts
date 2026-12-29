/**
 * Real-time acoustic + Devanagari/Latin viseme lip-sync engine.
 *
 * Combines passive Web Audio API formant analysis on the remote Agora audio
 * track (zero playback duplication — the node is never wired to destination)
 * with optional transcript-derived phoneme cues so mouth articulation tracks
 * actual speech syllables, vowel rounding, sibilants, and bilabial closures.
 */

export type VisemeId = 'rest' | 'MBP' | 'FV' | 'S' | 'L' | 'AA' | 'E' | 'O' | 'U';

export type MouthShape = {
  /** Vertical jaw openness: 0 (closed) to 1 (wide open). */
  open: number;
  /** Horizontal lip width factor: ~0.52 (rounded "oo") to ~1.30 (wide "ee"). */
  width: number;
  /** Upper/lower teeth visibility: 0 to 1. */
  teeth: number;
  /** Tongue visibility inside open mouth: 0 to 1. */
  tongue: number;
  /** Bilabial lip press (m/b/p closure): 0 to 1. */
  lipPress: number;
  /** Natural warm corner lift: 0 to 1. */
  smile: number;
  /** Overall normalized speech energy: 0 to 1. */
  energy: number;
  /** Current dominant viseme label for diagnostics/expression synergy. */
  viseme: VisemeId;
};

export const REST_MOUTH: MouthShape = {
  open: 0,
  width: 1,
  teeth: 0.14,
  tongue: 0,
  lipPress: 0,
  smile: 0.65,
  energy: 0,
  viseme: 'rest',
};

const VISEME_SHAPES: Record<VisemeId, Omit<MouthShape, 'energy' | 'viseme'>> = {
  rest: { open: 0, width: 1.0, teeth: 0.14, tongue: 0.0, lipPress: 0.0, smile: 0.65 },
  MBP: { open: 0.02, width: 0.96, teeth: 0.0, tongue: 0.0, lipPress: 0.95, smile: 0.25 },
  FV: { open: 0.18, width: 0.98, teeth: 0.88, tongue: 0.05, lipPress: 0.35, smile: 0.35 },
  S: { open: 0.24, width: 1.12, teeth: 0.96, tongue: 0.18, lipPress: 0.0, smile: 0.45 },
  L: { open: 0.42, width: 1.04, teeth: 0.58, tongue: 0.82, lipPress: 0.0, smile: 0.45 },
  AA: { open: 0.92, width: 1.06, teeth: 0.62, tongue: 0.52, lipPress: 0.0, smile: 0.35 },
  E: { open: 0.48, width: 1.24, teeth: 0.78, tongue: 0.28, lipPress: 0.0, smile: 0.72 },
  O: { open: 0.64, width: 0.68, teeth: 0.18, tongue: 0.22, lipPress: 0.0, smile: 0.1 },
  U: { open: 0.36, width: 0.56, teeth: 0.08, tongue: 0.1, lipPress: 0.0, smile: 0.05 },
};

export function getVisemeShape(viseme: VisemeId | undefined, intensity = 1): MouthShape {
  const safeViseme: VisemeId = viseme && viseme in VISEME_SHAPES ? viseme : 'rest';
  const base = VISEME_SHAPES[safeViseme];
  const k = clamp01(intensity);
  return {
    open: base.open * k,
    width: 1 + (base.width - 1) * k,
    teeth: REST_MOUTH.teeth + (base.teeth - REST_MOUTH.teeth) * k,
    tongue: base.tongue * k,
    lipPress: base.lipPress * k,
    smile: REST_MOUTH.smile + (base.smile - REST_MOUTH.smile) * k,
    energy: k,
    viseme: safeViseme,
  };
}

/**
 * Maps a streaming Devanagari (Hindi / Marwadi) or Latin phrase into a compact
 * sequence of viseme cues so consonant/vowel transitions feel crisp even on
 * short words or fallback volume-only streams.
 */
export function textToVisemes(text: string): VisemeId[] {
  if (!text) return [];
  const cues: VisemeId[] = [];
  const clean = text.trim().slice(-64);

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i].toLowerCase();
    const next = clean[i + 1]?.toLowerCase() ?? '';
    let v: VisemeId | null = null;

    if (ch === ' ' || ch === ',' || ch === '.' || ch === '।' || ch === '?' || ch === '!') {
      v = 'rest';
    } else if ('पबभम'.includes(ch) || 'mbp'.includes(ch)) {
      v = 'MBP';
    } else if ('फव'.includes(ch) || 'fv'.includes(ch)) {
      v = 'FV';
    } else if ('सशषजज़छचझ'.includes(ch) || 'szcxj'.includes(ch) || (ch === 's' && next === 'h')) {
      v = 'S';
    } else if ('तथदधनटठडढणलरळ'.includes(ch) || 'tdnlr'.includes(ch)) {
      v = 'L';
    } else if ('आाअा'.includes(ch) || 'a'.includes(ch)) {
      v = 'AA';
    } else if ('अ'.includes(ch)) {
      v = 'AA';
    } else if ('इईिीएऐेै'.includes(ch) || 'eiy'.includes(ch)) {
      v = 'E';
    } else if ('ओऔोौ'.includes(ch) || 'o'.includes(ch)) {
      v = 'O';
    } else if ('उऊुू'.includes(ch) || 'uw'.includes(ch)) {
      v = 'U';
    } else if ('कखगघङहय'.includes(ch) || 'kgqh'.includes(ch)) {
      v = 'AA';
    }

    if (v && cues[cues.length - 1] !== v) {
      cues.push(v);
    }
  }

  return cues;
}

export type AnalyzableAudioTrack = {
  getMediaStreamTrack?: () => MediaStreamTrack | null;
  getVolumeLevel?: () => number;
};

type AcousticSnapshot = {
  hasLiveSpectrum: boolean;
  rms: number;
  lowRatio: number;
  f1Ratio: number;
  f2Ratio: number;
  sibilantRatio: number;
  dipClosed: boolean;
};

/**
 * Passive Web Audio FFT analyzer bound to a single remote MediaStreamTrack.
 * Never connects to `audioContext.destination` so remote playback stays untouched.
 */
export class AudioLipSyncAnalyser {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private boundTrackId: string | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private timeData: Uint8Array<ArrayBuffer> | null = null;
  private noiseFloor = 0.012;
  private prevRms = 0;
  private smoothEnergy = 0;
  private lastPeakMs = 0;

  attach(track: AnalyzableAudioTrack | undefined | null): boolean {
    const mediaTrack = track?.getMediaStreamTrack?.() ?? null;
    if (!mediaTrack || mediaTrack.readyState === 'ended') {
      this.detach();
      return false;
    }

    if (this.boundTrackId === mediaTrack.id && this.analyser && this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }

    this.detach();

    const AudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!AudioCtx) return false;

    try {
      const ctx = new AudioCtx();
      const stream = new MediaStream([mediaTrack]);
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.42;
      analyser.minDecibels = -85;
      analyser.maxDecibels = -12;
      // Passive observation only: do NOT connect to ctx.destination.
      source.connect(analyser);

      this.ctx = ctx;
      this.source = source;
      this.analyser = analyser;
      this.boundTrackId = mediaTrack.id;
      this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.timeData = new Uint8Array(new ArrayBuffer(analyser.fftSize));

      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return true;
    } catch {
      this.detach();
      return false;
    }
  }

  sample(nowMs: number, track?: AnalyzableAudioTrack | null): AcousticSnapshot {
    if (track) {
      this.attach(track);
    }

    if (!this.ctx || !this.analyser || !this.freqData || !this.timeData || this.ctx.state !== 'running') {
      const fallbackRaw = safeGetVolume(track);
      const rms = clamp01(fallbackRaw * 1.45);
      const dipClosed = this.prevRms - rms > 0.14 && rms < 0.22;
      this.prevRms = rms;
      return {
        hasLiveSpectrum: false,
        rms,
        lowRatio: 0.25,
        f1Ratio: 0.35,
        f2Ratio: 0.25,
        sibilantRatio: 0.15,
        dipClosed,
      };
    }

    this.analyser.getByteTimeDomainData(this.timeData);
    this.analyser.getByteFrequencyData(this.freqData);

    // Time-domain RMS for responsive syllable attack/release.
    let sumSq = 0;
    for (let i = 0; i < this.timeData.length; i += 1) {
      const centered = (this.timeData[i] - 128) / 128;
      sumSq += centered * centered;
    }
    const rawRms = Math.sqrt(sumSq / this.timeData.length);

    // Slowly track ambient noise floor so silence rests naturally while soft speech still moves.
    if (rawRms < this.noiseFloor) {
      this.noiseFloor = this.noiseFloor * 0.92 + rawRms * 0.08;
    } else if (rawRms < 0.045) {
      this.noiseFloor = this.noiseFloor * 0.992 + rawRms * 0.008;
    }

    const gated = Math.max(0, rawRms - Math.min(0.025, this.noiseFloor * 1.35));
    const normalizedRms = clamp01(gated * 5.2);
    this.smoothEnergy = this.smoothEnergy * 0.35 + normalizedRms * 0.65;

    // Frequency band energy ratios using actual sample rate.
    const binHz = this.ctx.sampleRate / this.analyser.fftSize;
    const bandEnergy = (loHz: number, hiHz: number) => {
      const start = Math.max(1, Math.floor(loHz / binHz));
      const end = Math.min(this.freqData!.length - 1, Math.ceil(hiHz / binHz));
      if (end <= start) return 0;
      let sum = 0;
      for (let i = start; i <= end; i += 1) {
        const v = this.freqData![i] / 255;
        sum += v * v;
      }
      return Math.sqrt(sum / (end - start));
    };

    const low = bandEnergy(110, 420);
    const f1 = bandEnergy(420, 960);
    const f2 = bandEnergy(1050, 2450);
    const sib = bandEnergy(3200, 7400);
    const total = Math.max(0.0001, low + f1 + f2 + sib);

    const lowRatio = low / total;
    const f1Ratio = f1 / total;
    const f2Ratio = f2 / total;
    const sibilantRatio = sib / total;

    // Detect brief rapid drop during active voicing (plosive/bilabial closure).
    const drop = this.prevRms - normalizedRms;
    if (normalizedRms > 0.32) {
      this.lastPeakMs = nowMs;
    }
    const dipClosed = drop > 0.16 && normalizedRms < 0.24 && nowMs - this.lastPeakMs < 240;
    this.prevRms = normalizedRms;

    return {
      hasLiveSpectrum: true,
      rms: this.smoothEnergy,
      lowRatio,
      f1Ratio,
      f2Ratio,
      sibilantRatio,
      dipClosed,
    };
  }

  detach(): void {
    try {
      this.source?.disconnect();
    } catch {
      // Ignore disconnect errors on already-closed nodes.
    }
    try {
      this.analyser?.disconnect();
    } catch {
      // Ignore disconnect errors.
    }
    if (this.ctx && this.ctx.state !== 'closed') {
      this.ctx.close().catch(() => {});
    }
    this.source = null;
    this.analyser = null;
    this.ctx = null;
    this.freqData = null;
    this.timeData = null;
    this.boundTrackId = null;
    this.prevRms = 0;
    this.smoothEnergy = 0;
  }
}

/**
 * Compute target mouth shape for the current frame from acoustics, agent state,
 * optional live transcript visemes, and subtle natural cadence fallback.
 */
export function computeTargetMouth(params: {
  isSpeaking: boolean;
  isListening: boolean;
  isThinking: boolean;
  acoustic: AcousticSnapshot;
  visemeCues: VisemeId[];
  nowMs: number;
}): MouthShape {
  const { isSpeaking, isListening, isThinking, acoustic, visemeCues, nowMs } = params;

  if (!isSpeaking) {
    if (isListening) {
      return { ...REST_MOUTH, smile: 0.78 };
    }
    if (isThinking) {
      return { ...REST_MOUTH, smile: 0.28, width: 0.92, teeth: 0.04 };
    }
    return REST_MOUTH;
  }

  const cueViseme =
    visemeCues.length > 0
      ? visemeCues[Math.floor(nowMs / 105) % visemeCues.length]
      : null;

  // Use live acoustic energy when available; only engage gentle speech cadence
  // when WebRTC reports SPEAKING while the audio meter momentarily reads silence.
  let energy = acoustic.rms;
  let usingCadenceFallback = false;
  if (energy < 0.035) {
    const pauseGate = Math.sin(nowMs * 0.0052) > -0.32 ? 1 : 0.04;
    const syllable =
      0.34 +
      0.38 * Math.abs(Math.sin(nowMs * 0.0175)) * (0.65 + 0.35 * Math.cos(nowMs * 0.0073));
    energy = clamp01(syllable * pauseGate);
    usingCadenceFallback = true;
  }

  // Silence gap between words closes the mouth cleanly.
  if (energy < 0.055) {
    return { ...REST_MOUTH, smile: 0.55, energy };
  }

  if (acoustic.hasLiveSpectrum && !usingCadenceFallback) {
    let viseme: VisemeId;
    let target: MouthShape;

    if (acoustic.dipClosed) {
      viseme = 'MBP';
      target = getVisemeShape('MBP', clamp01(0.75 + energy * 0.25));
    } else if (acoustic.sibilantRatio > 0.33 && energy > 0.08) {
      viseme = 'S';
      target = getVisemeShape('S', clamp01(0.5 + energy * 0.6));
    } else if (acoustic.f1Ratio > acoustic.f2Ratio * 1.15 && acoustic.f1Ratio > 0.28) {
      viseme = 'AA';
      target = {
        open: clamp01(0.28 + energy * 0.72),
        width: 1.0 + energy * 0.08,
        teeth: clamp01(0.32 + energy * 0.36),
        tongue: clamp01(0.18 + energy * 0.42),
        lipPress: 0,
        smile: 0.35,
        energy,
        viseme,
      };
    } else if (acoustic.f2Ratio > acoustic.lowRatio * 1.08 && acoustic.f2Ratio > 0.24) {
      viseme = 'E';
      target = {
        open: clamp01(0.18 + energy * 0.46),
        width: 1.14 + energy * 0.14,
        teeth: clamp01(0.58 + energy * 0.34),
        tongue: clamp01(0.12 + energy * 0.24),
        lipPress: 0,
        smile: 0.68,
        energy,
        viseme,
      };
    } else if (acoustic.lowRatio > 0.36 && energy > 0.1) {
      viseme = energy > 0.48 ? 'O' : 'U';
      target = {
        open: clamp01(0.18 + energy * 0.56),
        width: viseme === 'O' ? 0.68 : 0.56,
        teeth: 0.12,
        tongue: 0.16,
        lipPress: 0,
        smile: 0.08,
        energy,
        viseme,
      };
    } else {
      viseme = cueViseme && cueViseme !== 'rest' ? cueViseme : 'L';
      target = getVisemeShape(viseme, clamp01(0.4 + energy * 0.65));
    }

    // Lightly blend Devanagari/Latin text cue into live acoustics for sharper consonants.
    if (cueViseme && cueViseme !== 'rest' && !acoustic.dipClosed) {
      const cueShape = getVisemeShape(cueViseme, energy);
      const blend = 0.22;
      target = {
        open: lerp(target.open, cueShape.open, blend * 0.7),
        width: lerp(target.width, cueShape.width, blend),
        teeth: lerp(target.teeth, cueShape.teeth, blend),
        tongue: lerp(target.tongue, cueShape.tongue, blend),
        lipPress: lerp(target.lipPress, cueShape.lipPress, blend * 0.8),
        smile: lerp(target.smile, cueShape.smile, blend),
        energy,
        viseme: target.viseme,
      };
    }

    return { ...target, energy };
  }

  // Fallback path (no MediaStreamTrack FFT available yet): combine real volume
  // level with the live transcript's Devanagari/Latin viseme sequence.
  const viseme: VisemeId =
    cueViseme && cueViseme !== 'rest'
      ? cueViseme
      : (['AA', 'E', 'O', 'L', 'S', 'AA', 'MBP', 'E'][Math.floor(nowMs / 115) % 8] as VisemeId);

  const shape = getVisemeShape(viseme, clamp01(0.35 + energy * 0.72));
  return { ...shape, energy };
}

/**
 * Asymmetric frame-rate-independent smoothing: jaws open snappily (attack) and
 * close slightly softer (release), matching real human speech biomechanics.
 */
export function stepMouthShape(current: MouthShape, target: MouthShape, dtSec: number): MouthShape {
  const dt = Math.min(0.05, Math.max(0.001, dtSec));
  const openRate = target.open > current.open ? 24 : 15;
  const generalRate = 17;
  const energyRate = target.energy > current.energy ? 22 : 12;

  const alphaOpen = 1 - Math.exp(-openRate * dt);
  const alphaGeneral = 1 - Math.exp(-generalRate * dt);
  const alphaEnergy = 1 - Math.exp(-energyRate * dt);

  return {
    open: lerp(current.open, target.open, alphaOpen),
    width: lerp(current.width, target.width, alphaGeneral),
    teeth: lerp(current.teeth, target.teeth, alphaGeneral),
    tongue: lerp(current.tongue, target.tongue, alphaGeneral),
    lipPress: lerp(current.lipPress, target.lipPress, alphaOpen),
    smile: lerp(current.smile, target.smile, 1 - Math.exp(-9 * dt)),
    energy: lerp(current.energy, target.energy, alphaEnergy),
    viseme: target.viseme,
  };
}

function safeGetVolume(track?: AnalyzableAudioTrack | null): number {
  try {
    return track?.getVolumeLevel?.() ?? 0;
  } catch {
    return 0;
  }
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
