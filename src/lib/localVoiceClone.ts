/**
 * Local Zero-Shot Speaker Voice Cloning Profile & Acoustic Transfer Engine.
 * Extracts fundamental frequency (F0), vocal tract formant brightness (spectral centroid),
 * and spectral envelope ratios directly from each speaker's live WebRTC/LiveKit audio track
 * and synthesizes pitch/formant-cloned translated speech locally via /api/tts/clone (no external cloning API).
 */

export interface SpeakerVoiceProfile {
  speakerKey: string;
  f0Hz: number; // Estimated fundamental pitch in Hz (75..320)
  brightnessHz: number; // Spectral centroid / formant brightness
  lowGainDb: number; // Vocal chest resonance (-6..+6 dB)
  midGainDb: number; // Formant presence (-6..+6 dB)
  highGainDb: number; // Air / sibilance brightness (-6..+6 dB)
  sampleCount: number;
  updatedAt: number;
}

const speakerVoiceProfiles = new Map<string, SpeakerVoiceProfile>();
const activeTrackAnalyzers = new Map<string, () => void>();

/**
 * Autocorrelation F0 fundamental frequency estimator on a live speech frame.
 */
function estimatePitchHz(buffer: Float32Array, sampleRate: number): number | null {
  let rms = 0;
  for (let i = 0; i < buffer.length; i++) {
    rms += buffer[i] * buffer[i];
  }
  rms = Math.sqrt(rms / buffer.length);
  if (rms < 0.018) return null;

  const minLag = Math.max(16, Math.floor(sampleRate / 340)); // 340 Hz upper human speech F0
  const maxLag = Math.min(buffer.length >> 1, Math.floor(sampleRate / 72)); // 72 Hz lower human speech F0
  if (maxLag <= minLag) return null;

  let bestLag = -1;
  let bestCorr = 0;
  let zeroLagEnergy = 0;
  for (let i = 0; i < buffer.length - maxLag; i++) {
    zeroLagEnergy += buffer[i] * buffer[i];
  }
  if (zeroLagEnergy < 1e-6) return null;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    for (let i = 0; i < buffer.length - maxLag; i++) {
      corr += buffer[i] * buffer[i + lag];
    }
    const normalized = corr / zeroLagEnergy;
    if (normalized > bestCorr) {
      bestCorr = normalized;
      bestLag = lag;
    }
  }

  if (bestLag <= 0 || bestCorr < 0.42) return null;
  const f0 = sampleRate / bestLag;
  if (f0 < 75 || f0 > 330) return null;
  return f0;
}

function estimateSpectralShape(
  freqBins: Uint8Array,
  sampleRate: number,
  fftSize: number
): { centroidHz: number; lowRatio: number; midRatio: number; highRatio: number } {
  const nyquist = sampleRate / 2;
  const binHz = nyquist / freqBins.length;
  let weightedSum = 0;
  let totalMag = 0;
  let lowSum = 0;
  let midSum = 0;
  let highSum = 0;

  for (let i = 1; i < freqBins.length; i++) {
    const hz = i * binHz;
    if (hz > 6000) break;
    const mag = freqBins[i];
    totalMag += mag;
    weightedSum += hz * mag;
    if (hz < 450) lowSum += mag;
    else if (hz < 2200) midSum += mag;
    else highSum += mag;
  }

  if (totalMag < 10) {
    return { centroidHz: 1400, lowRatio: 0.35, midRatio: 0.45, highRatio: 0.2 };
  }

  // fftSize referenced for clarity
  void fftSize;
  return {
    centroidHz: weightedSum / totalMag,
    lowRatio: lowSum / totalMag,
    midRatio: midSum / totalMag,
    highRatio: highSum / totalMag,
  };
}

/**
 * Attaches a lightweight local zero-shot acoustic voice profiler to a speaker's MediaStreamTrack.
 * Safely deduplicates per speakerKey + track.id.
 */
export function attachSpeakerVoiceProfiler(speakerKey: string, track: MediaStreamTrack): void {
  if (typeof window === 'undefined' || !speakerKey || !track || track.kind !== 'audio') return;
  const key = `${speakerKey.toLowerCase()}::${track.id}`;
  if (activeTrackAnalyzers.has(key)) return;

  const AudioCtxCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtxCtor) return;

  let disposed = false;
  let audioCtx: AudioContext | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let analyser: AnalyserNode | null = null;
  let timerId: number | null = null;

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    activeTrackAnalyzers.delete(key);
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
    try {
      source?.disconnect();
      analyser?.disconnect();
    } catch {
      /* ignore */
    }
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  };

  try {
    audioCtx = new AudioCtxCtor();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.5;
    source = audioCtx.createMediaStreamSource(new MediaStream([track]));
    source.connect(analyser);

    const timeBuf = new Float32Array(analyser.fftSize);
    const freqBuf = new Uint8Array(analyser.frequencyBinCount);
    const normalizedSpeaker = speakerKey.toLowerCase();

    timerId = window.setInterval(() => {
      if (disposed || !analyser || !audioCtx || track.readyState === 'ended') {
        if (track.readyState === 'ended') cleanup();
        return;
      }
      if (audioCtx.state === 'suspended') {
        void audioCtx.resume().catch(() => {});
        return;
      }

      analyser.getFloatTimeDomainData(timeBuf);
      const f0 = estimatePitchHz(timeBuf, audioCtx.sampleRate);
      if (!f0) return;

      analyser.getByteFrequencyData(freqBuf);
      const shape = estimateSpectralShape(freqBuf, audioCtx.sampleRate, analyser.fftSize);

      const existing = speakerVoiceProfiles.get(normalizedSpeaker);
      const alpha = existing ? Math.max(0.08, 1 / Math.min(20, existing.sampleCount + 1)) : 1;
      const nextF0 = existing ? existing.f0Hz * (1 - alpha) + f0 * alpha : f0;
      const nextCentroid = existing
        ? existing.brightnessHz * (1 - alpha) + shape.centroidHz * alpha
        : shape.centroidHz;

      // Map speaker spectral energy balance into gentle formant EQ offsets (-5..+5 dB)
      const lowGainDb = Math.max(-5, Math.min(5, (shape.lowRatio - 0.34) * 18));
      const midGainDb = Math.max(-5, Math.min(5, (shape.midRatio - 0.44) * 16));
      const highGainDb = Math.max(-5, Math.min(5, (shape.highRatio - 0.22) * 18));

      speakerVoiceProfiles.set(normalizedSpeaker, {
        speakerKey: normalizedSpeaker,
        f0Hz: Math.round(nextF0 * 10) / 10,
        brightnessHz: Math.round(nextCentroid),
        lowGainDb: Math.round(lowGainDb * 10) / 10,
        midGainDb: Math.round(midGainDb * 10) / 10,
        highGainDb: Math.round(highGainDb * 10) / 10,
        sampleCount: (existing?.sampleCount || 0) + 1,
        updatedAt: Date.now(),
      });
    }, 320);

    track.addEventListener('ended', cleanup, { once: true });
    activeTrackAnalyzers.set(key, cleanup);
  } catch {
    cleanup();
  }
}

export function getSpeakerVoiceProfile(speakerKey?: string): SpeakerVoiceProfile | null {
  if (!speakerKey) return null;
  const direct = speakerVoiceProfiles.get(speakerKey.toLowerCase());
  if (direct) return direct;
  // Return most recently updated speaker profile if exact key isn't matched
  let latest: SpeakerVoiceProfile | null = null;
  for (const profile of speakerVoiceProfiles.values()) {
    if (!latest || profile.updatedAt > latest.updatedAt) {
      latest = profile;
    }
  }
  return latest;
}

export function clearSpeakerVoiceProfilers(): void {
  for (const cleanup of Array.from(activeTrackAnalyzers.values())) {
    cleanup();
  }
  activeTrackAnalyzers.clear();
}

/**
 * Builds the local zero-shot voice-cloned TTS URL (/api/tts/clone) carrying the speaker's
 * acoustic F0 pitch & spectral formant signature for zero-shot vocal-tract transfer.
 */
export function buildClonedTtsUrl(
  text: string,
  targetLang: string,
  profile: SpeakerVoiceProfile | null
): string {
  const params = new URLSearchParams({
    lang: targetLang,
    text: text.slice(0, 420),
  });
  if (profile && profile.sampleCount >= 2) {
    params.set('f0', String(Math.round(profile.f0Hz)));
    params.set('brightness', String(Math.round(profile.brightnessHz)));
    params.set('lowDb', String(profile.lowGainDb));
    params.set('midDb', String(profile.midGainDb));
    params.set('highDb', String(profile.highGainDb));
    return `/api/tts/clone?${params.toString()}`;
  }
  return `/api/tts?${params.toString()}`;
}
