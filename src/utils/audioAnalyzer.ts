import type { AcousticFeatures, VocalPattern } from '../types';
import { EMBEDDED_CAT_SOUNDS_BASE64 } from '../data/embeddedCatSounds';

/**
 * Decodes an audio Blob using Web Audio API and extracts acoustic metrics:
 * dominant fundamental pitch (Hz), pitch variance, RMS energy, duration,
 * 40-bar normalized waveform envelope, and 16-band spectrum profile.
 */
export function extractAcousticFeaturesFromBuffer(audioBuffer: AudioBuffer): AcousticFeatures {
  const channelData = audioBuffer.getChannelData(0);
  const sampleRate = audioBuffer.sampleRate;
  const durationSec = Math.max(0.2, Number(audioBuffer.duration.toFixed(2)));

  // 1. RMS Energy
  let sumSq = 0;
  for (let i = 0; i < channelData.length; i++) {
    sumSq += channelData[i] * channelData[i];
  }
  const rmsEnergy = Math.sqrt(sumSq / Math.max(1, channelData.length));

  // 2. 40-bar waveform envelope
  const barCount = 40;
  const blockSize = Math.max(1, Math.floor(channelData.length / barCount));
  const waveformBars: number[] = [];
  let maxBar = 0.001;
  for (let b = 0; b < barCount; b++) {
    const start = b * blockSize;
    const end = Math.min(channelData.length, start + blockSize);
    let peak = 0;
    for (let i = start; i < end; i++) {
      const v = Math.abs(channelData[i]);
      if (v > peak) peak = v;
    }
    waveformBars.push(peak);
    if (peak > maxBar) maxBar = peak;
  }
  const normalizedBars = waveformBars.map((v) => Math.max(8, Math.round((v / maxBar) * 100)));

  // 3. Autocorrelation pitch estimation across up to 8 active windows
  const windowSize = Math.min(2048, channelData.length);
  const pitchSamples: number[] = [];
  const step = Math.max(windowSize, Math.floor(channelData.length / 8));

  for (let offset = 0; offset + windowSize <= channelData.length; offset += step) {
    const slice = channelData.subarray(offset, offset + windowSize);
    const hz = estimatePitchAutocorrelation(slice, sampleRate);
    if (hz >= 45 && hz <= 2200) {
      pitchSamples.push(hz);
    }
  }

  const dominantHz =
    pitchSamples.length > 0
      ? Math.round(pitchSamples.reduce((a, b) => a + b, 0) / pitchSamples.length)
      : 480;

  const pitchVariance =
    pitchSamples.length > 1
      ? Math.round(
          Math.sqrt(
            pitchSamples.reduce((acc, p) => acc + Math.pow(p - dominantHz, 2), 0) /
              pitchSamples.length
          )
        )
      : 38;

  // 4. Vocal burst segmentation for repetitionCount & inter-burst interval
  const frameSize = Math.max(128, Math.floor(sampleRate * 0.025)); // 25ms frames
  const frameRms: number[] = [];
  let maxFrameRms = 0;
  for (let start = 0; start < channelData.length; start += frameSize) {
    const end = Math.min(channelData.length, start + frameSize);
    let sq = 0;
    for (let i = start; i < end; i++) {
      sq += channelData[i] * channelData[i];
    }
    const val = Math.sqrt(sq / Math.max(1, end - start));
    frameRms.push(val);
    if (val > maxFrameRms) maxFrameRms = val;
  }

  const activeThreshold = Math.max(0.012, maxFrameRms * 0.24);
  const rawBursts: Array<{ startFrame: number; endFrame: number }> = [];
  let inBurst = false;
  let burstStart = 0;
  for (let f = 0; f < frameRms.length; f++) {
    if (frameRms[f] >= activeThreshold) {
      if (!inBurst) {
        inBurst = true;
        burstStart = f;
      }
    } else if (inBurst) {
      rawBursts.push({ startFrame: burstStart, endFrame: f - 1 });
      inBurst = false;
    }
  }
  if (inBurst) {
    rawBursts.push({ startFrame: burstStart, endFrame: frameRms.length - 1 });
  }

  // Merge tiny gaps (< 100ms = 4 frames) and filter ultra-short clicks (< 75ms = 3 frames)
  const mergedBursts: Array<{ startFrame: number; endFrame: number }> = [];
  for (const b of rawBursts) {
    const prev = mergedBursts[mergedBursts.length - 1];
    if (prev && b.startFrame - prev.endFrame <= 4) {
      prev.endFrame = b.endFrame;
    } else {
      mergedBursts.push({ ...b });
    }
  }
  const vocalBursts = mergedBursts.filter((b) => b.endFrame - b.startFrame + 1 >= 3);
  const repetitionCount = Math.max(1, Math.min(50, vocalBursts.length));

  let averageIntervalSec = 0;
  if (vocalBursts.length >= 2) {
    let gapSumSec = 0;
    for (let k = 1; k < vocalBursts.length; k++) {
      const gapFrames = Math.max(0, vocalBursts[k].startFrame - vocalBursts[k - 1].endFrame - 1);
      gapSumSec += (gapFrames * frameSize) / sampleRate;
    }
    averageIntervalSec = Math.min(30, Number((gapSumSec / (vocalBursts.length - 1)).toFixed(2)));
  }

  // 5. Pitch contour direction
  let pitchContour = '일정한 톤';
  if (pitchSamples.length < 2) {
    pitchContour = '단일 발성';
  } else {
    const mid = Math.floor(pitchSamples.length / 2);
    const earlyAvg = pitchSamples.slice(0, mid).reduce((a, b) => a + b, 0) / mid;
    const lateAvg =
      pitchSamples.slice(mid).reduce((a, b) => a + b, 0) / Math.max(1, pitchSamples.length - mid);
    if (lateAvg - earlyAvg > 35) {
      pitchContour = '상승 톤';
    } else if (earlyAvg - lateAvg > 35) {
      pitchContour = '하강 톤';
    } else if (pitchVariance > 75) {
      pitchContour = '음높이 변화 큼';
    }
  }

  // 6. Volume trend over active vocalized frames
  const activeFrames = frameRms.filter((r) => r >= activeThreshold * 0.7);
  let volumeTrend = '비교적 일정함';
  if (activeFrames.length >= 4) {
    const half = Math.floor(activeFrames.length / 2);
    const earlyVol = activeFrames.slice(0, half).reduce((a, b) => a + b, 0) / half;
    const lateVol =
      activeFrames.slice(half).reduce((a, b) => a + b, 0) / Math.max(1, activeFrames.length - half);
    if (lateVol > earlyVol * 1.22) {
      volumeTrend = '점점 커짐';
    } else if (lateVol < earlyVol * 0.78) {
      volumeTrend = '점점 잦아듦';
    } else if (repetitionCount >= 2) {
      volumeTrend = '강약 반복';
    }
  }

  // 7. Coarse 16-band energy profile via Goertzel/DFT bins across 80Hz..2400Hz
  const spectrumBands = computeSpectralBands(channelData, sampleRate, 16);

  return {
    dominantHz,
    pitchVariance,
    durationSec,
    rmsEnergy: Number(rmsEnergy.toFixed(4)),
    repetitionCount,
    averageIntervalSec,
    pitchContour,
    volumeTrend,
    waveformBars: normalizedBars,
    spectrumBands,
  };
}

export async function extractAcousticFeatures(blob: Blob): Promise<AcousticFeatures> {
  const { features } = await prepareAudioForAnalysis(blob);
  return features;
}

export async function prepareAudioForAnalysis(
  blob: Blob
): Promise<{ features: AcousticFeatures; wavBlob: Blob }> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const features = extractAcousticFeaturesFromBuffer(audioBuffer);
    const wavBlob = encodeWavFromAudioBuffer(audioBuffer);
    return { features, wavBlob };
  } finally {
    await ctx.close();
  }
}

function estimatePitchAutocorrelation(buf: Float32Array, sampleRate: number): number {
  let rms = 0;
  for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / buf.length);
  if (rms < 0.008) return -1;

  const minLag = Math.floor(sampleRate / 2200);
  const maxLag = Math.min(buf.length - 1, Math.floor(sampleRate / 45));
  let bestLag = -1;
  let bestCorr = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    let normA = 0;
    let normB = 0;
    const limit = buf.length - lag;
    for (let i = 0; i < limit; i += 2) {
      const a = buf[i];
      const b = buf[i + lag];
      corr += a * b;
      normA += a * a;
      normB += b * b;
    }
    const denom = Math.sqrt(normA * normB) || 1;
    const normalized = corr / denom;
    if (normalized > bestCorr && normalized > 0.35) {
      bestCorr = normalized;
      bestLag = lag;
    }
  }

  return bestLag > 0 ? sampleRate / bestLag : -1;
}

function computeSpectralBands(data: Float32Array, sampleRate: number, bandCount: number): number[] {
  const n = Math.min(2048, data.length);
  const start = Math.max(0, Math.floor((data.length - n) / 2));
  const magnitudes: number[] = [];
  let maxMag = 0.0001;

  for (let b = 0; b < bandCount; b++) {
    const freq = 90 + b * 140; // 90Hz to ~2190Hz
    const omega = (2 * Math.PI * freq) / sampleRate;
    let cosSum = 0;
    let sinSum = 0;
    for (let i = 0; i < n; i++) {
      const sample = data[start + i];
      cosSum += sample * Math.cos(omega * i);
      sinSum += sample * Math.sin(omega * i);
    }
    const mag = Math.sqrt(cosSum * cosSum + sinSum * sinSum) / n;
    magnitudes.push(mag);
    if (mag > maxMag) maxMag = mag;
  }

  return magnitudes.map((m) => Math.max(10, Math.round((m / maxMag) * 100)));
}

/**
 * Encodes any AudioBuffer into a clean 16kHz mono PCM WAV Blob using averaged downsampling
 * to prevent high-frequency aliasing or clicking artifacts.
 */
export function encodeWavFromAudioBuffer(audioBuffer: AudioBuffer): Blob {
  const numChannels = 1;
  const targetSampleRate = Math.min(16000, audioBuffer.sampleRate);
  const source = audioBuffer.getChannelData(0);
  const ratio = audioBuffer.sampleRate / targetSampleRate;
  const maxSamples = targetSampleRate * 20;
  const targetLength = Math.min(maxSamples, Math.max(1600, Math.floor(source.length / ratio)));
  const samples = new Float32Array(targetLength);

  if (ratio <= 1.01) {
    const copyLen = Math.min(source.length, targetLength);
    for (let i = 0; i < copyLen; i++) {
      samples[i] = source[i];
    }
  } else {
    for (let i = 0; i < targetLength; i++) {
      const startIdx = Math.floor(i * ratio);
      const endIdx = Math.min(source.length, Math.max(startIdx + 1, Math.floor((i + 1) * ratio)));
      let sum = 0;
      for (let j = startIdx; j < endIdx; j++) {
        sum += source[j];
      }
      samples[i] = sum / (endIdx - startIdx);
    }
  }

  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, targetSampleRate, true);
  view.setUint32(28, targetSampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function writeString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

/**
 * Converts a Blob into a Base64 string (without data URL prefix).
 */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('오디오 데이터를 읽지 못했습니다.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Synthesizes a smooth multi-harmonic feline vocalization WAV Blob using Web Audio
 * OfflineAudioContext without mid-note amplitude discontinuities or clicks.
 */
export async function synthesizeCatSampleWav(pattern: VocalPattern): Promise<Blob> {
  const sampleRate = 16000;
  const duration = pattern.synthProfile.durationSec;
  const offline = new OfflineAudioContext(1, Math.ceil(sampleRate * duration), sampleRate);

  const { startHz, peakHz, endHz, modulationHz, pulses } = pattern.synthProfile;
  const pulseDur = duration / pulses;

  for (let p = 0; p < pulses; p++) {
    const t0 = p * pulseDur + 0.01;
    const activeDur = Math.max(0.12, pulseDur * 0.86);
    const tEnd = t0 + activeDur;
    const tPeak = t0 + activeDur * 0.38;
    const attackEnd = Math.min(tPeak, t0 + Math.min(0.07, activeDur * 0.25));
    const releaseStart = Math.max(attackEnd + 0.01, tEnd - Math.min(0.12, activeDur * 0.35));

    // Fundamental + 2nd harmonic for warm vocal tract timbre without harsh aliasing
    const osc1 = offline.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(Math.max(30, startHz), t0);
    osc1.frequency.exponentialRampToValueAtTime(Math.max(30, peakHz), tPeak);
    osc1.frequency.exponentialRampToValueAtTime(Math.max(30, endHz), tEnd);

    const osc2 = offline.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(Math.max(60, startHz * 2), t0);
    osc2.frequency.exponentialRampToValueAtTime(Math.max(60, peakHz * 2), tPeak);
    osc2.frequency.exponentialRampToValueAtTime(Math.max(60, endHz * 2), tEnd);

    const osc2Gain = offline.createGain();
    osc2Gain.gain.value = pattern.id === 'content_purr' ? 0.35 : 0.28;

    // Subtle vibrato / trill modulation
    const lfo = offline.createOscillator();
    const lfoGain = offline.createGain();
    lfo.frequency.value = modulationHz;
    lfoGain.gain.value = pattern.id === 'content_purr' ? 10 : 16;
    lfo.connect(lfoGain);
    lfoGain.connect(osc1.frequency);

    // Warm lowpass vocal formant filter
    const filter = offline.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(3600, Math.max(320, peakHz * 2.4)), t0);
    filter.Q.value = pattern.id === 'content_purr' ? 1.0 : 1.8;

    // Strictly continuous envelope (0 -> peak -> hold -> 0) with zero clicks
    const amp = offline.createGain();
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.linearRampToValueAtTime(0.42, attackEnd);
    amp.gain.setValueAtTime(0.42, releaseStart);
    amp.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(amp);
    amp.connect(offline.destination);

    osc1.start(t0);
    osc2.start(t0);
    lfo.start(t0);
    osc1.stop(tEnd + 0.01);
    osc2.stop(tEnd + 0.01);
    lfo.stop(tEnd + 0.01);
  }

  const rendered = await offline.startRendering();
  return encodeWavFromAudioBuffer(rendered);
}

/**
 * Encodes a compact 8kHz mono PCM WAV Blob (up to maxSeconds) for persistent storage
 * inside Firestore documents when raw audio is larger than 200KB.
 */
function encodeCompactWavFromBuffer(audioBuffer: AudioBuffer, maxSeconds = 8): Blob {
  const targetSampleRate = Math.min(8000, audioBuffer.sampleRate);
  const source = audioBuffer.getChannelData(0);
  const ratio = audioBuffer.sampleRate / targetSampleRate;
  const maxSamples = targetSampleRate * maxSeconds;
  const targetLength = Math.min(maxSamples, Math.max(800, Math.floor(source.length / ratio)));
  const samples = new Float32Array(targetLength);

  if (ratio <= 1.01) {
    for (let i = 0; i < Math.min(source.length, targetLength); i++) {
      samples[i] = source[i];
    }
  } else {
    for (let i = 0; i < targetLength; i++) {
      const startIdx = Math.floor(i * ratio);
      const endIdx = Math.min(source.length, Math.max(startIdx + 1, Math.floor((i + 1) * ratio)));
      let sum = 0;
      for (let j = startIdx; j < endIdx; j++) {
        sum += source[j];
      }
      samples[i] = sum / (endIdx - startIdx);
    }
  }

  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetSampleRate, true);
  view.setUint32(28, targetSampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Encodes recorded/uploaded audio into a compact `data:audio/...;base64,...` URI
 * bounded to <= 280,000 characters for safe Firestore persistence.
 */
export async function encodeAudioForStorage(rawBlob: Blob): Promise<string | undefined> {
  const MAX_LEN = 275000;
  try {
    const rawCleanMime = (rawBlob.type || 'audio/webm').split(';')[0].trim().toLowerCase();
    if (rawBlob.size > 0 && rawBlob.size <= 195000 && /^audio\/[a-z0-9.+-]+$/.test(rawCleanMime)) {
      const b64 = await blobToBase64(rawBlob);
      const dataUrl = `data:${rawCleanMime};base64,${b64}`;
      if (dataUrl.length <= MAX_LEN) {
        return dataUrl;
      }
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(await rawBlob.arrayBuffer());
      for (const secCap of [8, 5, 3]) {
        const compactWav = encodeCompactWavFromBuffer(decoded, secCap);
        const b64 = await blobToBase64(compactWav);
        const dataUrl = `data:audio/wav;base64,${b64}`;
        if (dataUrl.length <= MAX_LEN) {
          return dataUrl;
        }
      }
    } finally {
      await ctx.close();
    }
  } catch {
    // Skip audio storage if codec cannot be compacted cleanly
  }
  return undefined;
}

const patternAudioBlobCache = new Map<string, Blob>();
const patternAudioBytesCache = new Map<string, Uint8Array>();

function decodeBase64ToBytes(base64: string): Uint8Array {
  const binaryStr = atob(base64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return bytes;
}

/**
 * Synchronously returns the raw MP3 bytes for a built-in vocal pattern.
 */
export function getPatternMp3BytesSync(patternId: string): Uint8Array | null {
  const cached = patternAudioBytesCache.get(patternId);
  if (cached) return cached;

  const b64 = EMBEDDED_CAT_SOUNDS_BASE64[patternId];
  if (!b64) return null;

  const bytes = decodeBase64ToBytes(b64);
  patternAudioBytesCache.set(patternId, bytes);
  return bytes;
}

/**
 * Synchronously returns a valid audio/mpeg Blob for a built-in vocal pattern.
 */
export function getPatternMp3BlobSync(patternId: string): Blob | null {
  const cached = patternAudioBlobCache.get(patternId);
  if (cached) return cached;

  const bytes = getPatternMp3BytesSync(patternId);
  if (!bytes) return null;

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const mp3Blob = new Blob([copy.buffer], { type: 'audio/mpeg' });
  patternAudioBlobCache.set(patternId, mp3Blob);
  return mp3Blob;
}

/**
 * Resolves the situational cat vocalization MP3 Blob from synchronous embedded
 * MP3 bytes, memory cache, or network fetch, falling back to Web Audio
 * synthesis only if unavailable.
 */
export async function fetchPatternAudioBlob(pattern: VocalPattern): Promise<Blob> {
  const syncBlob = getPatternMp3BlobSync(pattern.id);
  if (syncBlob) {
    return syncBlob;
  }

  if (pattern.sampleMp3Url) {
    try {
      const res = await fetch(pattern.sampleMp3Url, {
        credentials: 'include',
        cache: 'default',
      });
      if (res.ok) {
        const blob = await res.blob();
        if (blob.size > 256 && !blob.type.includes('text/html')) {
          const mp3Blob = blob.type ? blob : new Blob([blob], { type: 'audio/mpeg' });
          patternAudioBlobCache.set(pattern.id, mp3Blob);
          return mp3Blob;
        }
      }
    } catch {
      // Fall back to local synthesis below
    }
  }
  return synthesizeCatSampleWav(pattern);
}

/**
 * Plays a short acoustic preview of any database vocal pattern using its situational MP3
 * (synchronously via embedded MP3 Blob, with URL and Web Audio WAV fallback).
 */
export async function playPatternPreview(
  pattern: VocalPattern,
  onEnded?: () => void
): Promise<HTMLAudioElement> {
  const syncBlob = getPatternMp3BlobSync(pattern.id);
  if (syncBlob) {
    const url = URL.createObjectURL(syncBlob);
    const audio = new Audio(url);
    audio.onended = () => {
      URL.revokeObjectURL(url);
      onEnded?.();
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      onEnded?.();
    };
    await audio.play();
    return audio;
  }

  if (pattern.sampleMp3Url) {
    try {
      const audio = new Audio(pattern.sampleMp3Url);
      if (onEnded) {
        audio.onended = onEnded;
        audio.onerror = onEnded;
      }
      await audio.play();
      return audio;
    } catch {
      // Fall back to synthesized WAV if direct URL playback fails
    }
  }

  const audioBlob = await fetchPatternAudioBlob(pattern);
  const url = URL.createObjectURL(audioBlob);
  const audio = new Audio(url);
  audio.onended = () => {
    URL.revokeObjectURL(url);
    onEnded?.();
  };
  audio.onerror = () => {
    URL.revokeObjectURL(url);
    onEnded?.();
  };
  await audio.play();
  return audio;
}

/**
 * Plays saved recorded audio if present; otherwise plays the pattern's situational MP3
 * (with Web Audio WAV fallback). Returns the active HTMLAudioElement.
 */
export async function playSavedOrPatternAudio(
  audioDataUrl: string | undefined,
  pattern: VocalPattern,
  onEnded?: () => void
): Promise<HTMLAudioElement> {
  if (audioDataUrl && audioDataUrl.startsWith('data:audio/')) {
    const audio = new Audio(audioDataUrl);
    if (onEnded) {
      audio.onended = onEnded;
      audio.onerror = onEnded;
    }
    await audio.play();
    return audio;
  }

  return playPatternPreview(pattern, onEnded);
}
