import { centralApiClient } from './centralApiClient';
import {
  buildClonedTtsUrl,
  getSpeakerVoiceProfile,
  type SpeakerVoiceProfile,
} from './localVoiceClone';

export interface TranslationLanguageOption {
  code: string;
  label: string;
  speechLang: string;
}

export const TRANSLATION_LANGUAGES: TranslationLanguageOption[] = [
  { code: 'off', label: 'Off (Original Speech)', speechLang: 'en-US' },
  { code: 'en', label: 'English', speechLang: 'en-US' },
  { code: 'es', label: 'Spanish (Español)', speechLang: 'es-ES' },
  { code: 'fr', label: 'French (Français)', speechLang: 'fr-FR' },
  { code: 'de', label: 'German (Deutsch)', speechLang: 'de-DE' },
  { code: 'pt', label: 'Portuguese (Português)', speechLang: 'pt-BR' },
  { code: 'it', label: 'Italian (Italiano)', speechLang: 'it-IT' },
  { code: 'ar', label: 'Arabic (العربية)', speechLang: 'ar-SA' },
  { code: 'zh-CN', label: 'Chinese (Simplified)', speechLang: 'zh-CN' },
  { code: 'hi', label: 'Hindi (हिन्दी)', speechLang: 'hi-IN' },
  { code: 'ja', label: 'Japanese (日本語)', speechLang: 'ja-JP' },
  { code: 'ko', label: 'Korean (한국어)', speechLang: 'ko-KR' },
  { code: 'ru', label: 'Russian (Русский)', speechLang: 'ru-RU' },
  { code: 'tr', label: 'Turkish (Türkçe)', speechLang: 'tr-TR' },
  { code: 'nl', label: 'Dutch (Nederlands)', speechLang: 'nl-NL' },
  { code: 'pl', label: 'Polish (Polski)', speechLang: 'pl-PL' },
  { code: 'sw', label: 'Swahili (Kiswahili)', speechLang: 'sw-KE' },
  { code: 'yo', label: 'Yoruba (Èdè Yorùbá)', speechLang: 'yo-NG' },
  { code: 'ig', label: 'Igbo (Asụsụ Igbo)', speechLang: 'ig-NG' },
  { code: 'ha', label: 'Hausa', speechLang: 'ha-NG' },
  { code: 'id', label: 'Indonesian (Bahasa Indonesia)', speechLang: 'id-ID' },
  { code: 'vi', label: 'Vietnamese (Tiếng Việt)', speechLang: 'vi-VN' },
  { code: 'th', label: 'Thai (ไทย)', speechLang: 'th-TH' },
  { code: 'uk', label: 'Ukrainian (Українська)', speechLang: 'uk-UA' },
  { code: 'bn', label: 'Bengali (বাংলা)', speechLang: 'bn-IN' },
];

export const getSpeechLangForTranslation = (code: string): string => {
  const found = TRANSLATION_LANGUAGES.find((item) => item.code === code);
  if (found) return found.speechLang;
  return code && code !== 'off' ? code : 'en-US';
};

const MAX_CLIENT_TRANSLATION_CACHE = 1500;
const clientTranslationCache = new Map<string, string>();
const inFlightTranslations = new Map<string, Promise<string | null>>();

const setCachedTranslation = (cacheKey: string, value: string) => {
  if (clientTranslationCache.size >= MAX_CLIENT_TRANSLATION_CACHE) {
    const oldestKey = clientTranslationCache.keys().next().value;
    if (oldestKey) {
      clientTranslationCache.delete(oldestKey);
    }
  }
  clientTranslationCache.set(cacheKey, value);
};

export async function translateLiveText(
  text: string,
  targetLang: string,
  sourceLang: string = 'auto',
  context?: string[],
  options?: { isFinal?: boolean }
): Promise<string | null> {
  const cleaned = (text || '').trim();
  if (!cleaned || !targetLang || targetLang === 'off') {
    return null;
  }

  const normalizedContext = Array.isArray(context)
    ? context
        .map((line) => (line || '').trim())
        .filter((line) => line.length > 0 && line !== cleaned)
        .slice(-3)
    : [];
  const cacheKey = `${sourceLang}::${targetLang}::${cleaned}`;
  const cached = clientTranslationCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const existingInFlight = inFlightTranslations.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const isFinal = options?.isFinal !== false;
  const requestPromise = (async () => {
    try {
      const response = await centralApiClient('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: cleaned.slice(0, 1500),
          targetLang,
          sourceLang,
          context: normalizedContext,
          isFinal,
        }),
      });
      if (!response.ok) return null;
      const data = (await response.json()) as {
        success?: boolean;
        translatedText?: string;
      };
      const translated = typeof data?.translatedText === 'string' ? data.translatedText.trim() : '';
      if (!translated) return null;
      if (isFinal) {
        setCachedTranslation(cacheKey, translated);
      }
      return translated;
    } catch {
      return null;
    } finally {
      inFlightTranslations.delete(cacheKey);
    }
  })();

  inFlightTranslations.set(cacheKey, requestPromise);
  return requestPromise;
}

export async function translateLiveTextBatch(
  texts: string[],
  targetLang: string,
  sourceLang: string = 'auto'
): Promise<Array<string | null>> {
  if (!Array.isArray(texts) || texts.length === 0 || !targetLang || targetLang === 'off') {
    return [];
  }

  const cleanedList = texts.map((t) => (t || '').trim());
  const results: Array<string | null> = new Array(cleanedList.length).fill(null);
  const missingIndices: number[] = [];
  const missingTexts: string[] = [];

  for (let i = 0; i < cleanedList.length; i++) {
    const cleaned = cleanedList[i];
    if (!cleaned) continue;
    const cacheKey = `${sourceLang}::${targetLang}::${cleaned}`;
    const cached = clientTranslationCache.get(cacheKey);
    if (cached) {
      results[i] = cached;
    } else {
      missingIndices.push(i);
      missingTexts.push(cleaned.slice(0, 1500));
    }
  }

  if (missingTexts.length === 0) {
    return results;
  }

  try {
    const response = await centralApiClient('/api/translate/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        texts: missingTexts,
        targetLang,
        sourceLang,
      }),
    });
    if (response.ok) {
      const data = (await response.json()) as {
        success?: boolean;
        translations?: string[];
      };
      if (Array.isArray(data?.translations)) {
        for (let j = 0; j < missingIndices.length; j++) {
          const resultIdx = missingIndices[j];
          const translated =
            typeof data.translations[j] === 'string' ? data.translations[j].trim() : '';
          if (translated) {
            results[resultIdx] = translated;
            const cacheKey = `${sourceLang}::${targetLang}::${cleanedList[resultIdx]}`;
            setCachedTranslation(cacheKey, translated);
          }
        }
        return results;
      }
    }
  } catch {
    /* fallback sequentially below */
  }

  for (let j = 0; j < missingIndices.length; j++) {
    const resultIdx = missingIndices[j];
    const translated = await translateLiveText(cleanedList[resultIdx], targetLang, sourceLang);
    if (translated) {
      results[resultIdx] = translated;
    }
  }
  return results;
}

let lastSpokenKey = '';
let lastSpokenAt = 0;
let speechSafetyTimer: number | null = null;
let pendingSpeakTimer: number | null = null;
let speechWatchdogTimer: number | null = null;
let activeSpeakingSessionId = 0;
let cachedVoices: SpeechSynthesisVoice[] = [];
let voicesListenerAttached = false;
let ttsAudioEl: HTMLAudioElement | null = null;
let lastAudioCallback: ((speaking: boolean) => void) | undefined;

const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

const getOrCreateTtsAudioElement = (): HTMLAudioElement | null => {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!ttsAudioEl) {
    ttsAudioEl = new Audio();
    ttsAudioEl.preload = 'auto';
    ttsAudioEl.setAttribute('playsinline', 'true');
  }
  return ttsAudioEl;
};

const refreshSpeechVoices = (): SpeechSynthesisVoice[] => {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const synth = window.speechSynthesis;
  const list = synth.getVoices();
  if (list.length > 0) {
    cachedVoices = list;
  }
  if (!voicesListenerAttached && typeof synth.addEventListener === 'function') {
    voicesListenerAttached = true;
    synth.addEventListener('voiceschanged', () => {
      const updated = synth.getVoices();
      if (updated.length > 0) {
        cachedVoices = updated;
      }
    });
  }
  return cachedVoices.length > 0 ? cachedVoices : list;
};

export function warmUpTranslatedSpeech() {
  if (typeof window === 'undefined') return;
  try {
    if ('speechSynthesis' in window) {
      const synth = window.speechSynthesis;
      refreshSpeechVoices();
      if (synth.paused) {
        synth.resume();
      }
      const probe = new SpeechSynthesisUtterance('');
      probe.volume = 0;
      synth.speak(probe);
    }
  } catch {
    /* ignore speech synthesis unlock error */
  }
  try {
    const audioEl = getOrCreateTtsAudioElement();
    if (audioEl && audioEl.paused && !audioEl.src) {
      audioEl.muted = true;
      audioEl.src = SILENT_WAV_DATA_URI;
      audioEl
        .play()
        .then(() => {
          audioEl.pause();
          audioEl.muted = false;
          audioEl.removeAttribute('src');
        })
        .catch(() => {
          audioEl.muted = false;
          audioEl.removeAttribute('src');
        });
    }
  } catch {
    /* ignore HTMLAudio unlock error */
  }
}

export function stopTranslatedSpeech(onSpeakingChange?: (speaking: boolean) => void) {
  if (typeof window === 'undefined') return;
  activeSpeakingSessionId += 1;
  if (pendingSpeakTimer !== null) {
    window.clearTimeout(pendingSpeakTimer);
    pendingSpeakTimer = null;
  }
  if (speechWatchdogTimer !== null) {
    window.clearTimeout(speechWatchdogTimer);
    speechWatchdogTimer = null;
  }
  if (speechSafetyTimer !== null) {
    window.clearTimeout(speechSafetyTimer);
    speechSafetyTimer = null;
  }
  try {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    /* ignore speech synthesis cleanup error */
  }
  try {
    if (ttsAudioEl) {
      ttsAudioEl.onended = null;
      ttsAudioEl.onerror = null;
      ttsAudioEl.pause();
      ttsAudioEl.currentTime = 0;
    }
  } catch {
    /* ignore audio cleanup error */
  }
  const cb = onSpeakingChange || lastAudioCallback;
  lastAudioCallback = undefined;
  cb?.(false);
}

const playBackendTtsFallback = (
  cleaned: string,
  targetLang: string,
  sessionId: number,
  onSpeakingChange?: (speaking: boolean) => void,
  voiceProfile?: SpeakerVoiceProfile | null
) => {
  const audioEl = getOrCreateTtsAudioElement();
  if (!audioEl) {
    onSpeakingChange?.(false);
    return;
  }

  const finishAudio = () => {
    if (sessionId !== activeSpeakingSessionId) return;
    if (speechSafetyTimer !== null) {
      window.clearTimeout(speechSafetyTimer);
      speechSafetyTimer = null;
    }
    onSpeakingChange?.(false);
  };

  try {
    audioEl.onended = null;
    audioEl.onerror = null;
    audioEl.pause();
    audioEl.muted = false;
    audioEl.volume = 1;
    audioEl.src = buildClonedTtsUrl(cleaned, targetLang, voiceProfile || null);
    audioEl.onplaying = () => {
      if (sessionId !== activeSpeakingSessionId) return;
      onSpeakingChange?.(true);
    };
    audioEl.onended = finishAudio;
    audioEl.onerror = finishAudio;

    if (speechSafetyTimer !== null) {
      window.clearTimeout(speechSafetyTimer);
    }
    speechSafetyTimer = window.setTimeout(finishAudio, Math.min(24000, Math.max(5000, cleaned.length * 105)));

    onSpeakingChange?.(true);
    const playPromise = audioEl.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        finishAudio();
      });
    }
  } catch {
    finishAudio();
  }
};

export function speakTranslatedText(
  text: string,
  targetLang: string,
  options?: {
    key?: string;
    speakerKey?: string;
    voiceProfile?: SpeakerVoiceProfile | null;
    onSpeakingChange?: (speaking: boolean) => void;
  }
) {
  if (typeof window === 'undefined') return;
  const cleaned = (text || '').trim();
  if (!cleaned || !targetLang || targetLang === 'off') return;

  const dedupeKey = options?.key || `${targetLang}::${cleaned.toLowerCase()}`;
  const now = Date.now();
  if (dedupeKey === lastSpokenKey && now - lastSpokenAt < 3000) {
    return;
  }
  lastSpokenKey = dedupeKey;
  lastSpokenAt = now;

  activeSpeakingSessionId += 1;
  const sessionId = activeSpeakingSessionId;
  lastAudioCallback = options?.onSpeakingChange;

  if (pendingSpeakTimer !== null) {
    window.clearTimeout(pendingSpeakTimer);
    pendingSpeakTimer = null;
  }
  if (speechWatchdogTimer !== null) {
    window.clearTimeout(speechWatchdogTimer);
    speechWatchdogTimer = null;
  }
  if (speechSafetyTimer !== null) {
    window.clearTimeout(speechSafetyTimer);
    speechSafetyTimer = null;
  }

  try {
    if (ttsAudioEl && !ttsAudioEl.paused) {
      ttsAudioEl.pause();
    }
  } catch {
    /* ignore */
  }

  const speechLang = getSpeechLangForTranslation(targetLang);
  const baseLang = speechLang.split('-')[0].toLowerCase();
  const hasSpeechSynthesis = 'speechSynthesis' in window;
  const voices = hasSpeechSynthesis ? refreshSpeechVoices() : [];
  const matchedVoice =
    voices.find((v) => v.lang.toLowerCase() === speechLang.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(`${baseLang}-`) || v.lang.toLowerCase() === baseLang) ||
    null;

  const activeVoiceProfile =
    options?.voiceProfile ?? (options?.speakerKey ? getSpeakerVoiceProfile(options.speakerKey) : null);

  // When a local zero-shot speaker voice profile has been extracted, synthesize with cloned pitch/formants
  if (activeVoiceProfile && activeVoiceProfile.sampleCount >= 2) {
    playBackendTtsFallback(cleaned, targetLang, sessionId, options?.onSpeakingChange, activeVoiceProfile);
    return;
  }

  // Use reliable /api/tts server audio immediately when browser has no native voice for the target language (e.g. Igbo, Yoruba, Hausa, mobile browsers)
  if (!hasSpeechSynthesis || !matchedVoice) {
    playBackendTtsFallback(cleaned, targetLang, sessionId, options?.onSpeakingChange, activeVoiceProfile);
    return;
  }

  try {
    const synth = window.speechSynthesis;
    const hadActiveOrPendingSpeech = synth.speaking || synth.pending;
    if (hadActiveOrPendingSpeech) {
      synth.cancel();
    }

    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = matchedVoice.lang || speechLang;
    utterance.voice = matchedVoice;
    utterance.rate = 1.03;
    utterance.pitch = 1.0;

    let started = false;
    let fellBackToServerTts = false;

    const finishSpeaking = () => {
      if (sessionId !== activeSpeakingSessionId || fellBackToServerTts) return;
      if (speechWatchdogTimer !== null) {
        window.clearTimeout(speechWatchdogTimer);
        speechWatchdogTimer = null;
      }
      if (speechSafetyTimer !== null) {
        window.clearTimeout(speechSafetyTimer);
        speechSafetyTimer = null;
      }
      options?.onSpeakingChange?.(false);
    };

    const triggerServerFallback = () => {
      if (sessionId !== activeSpeakingSessionId || fellBackToServerTts) return;
      fellBackToServerTts = true;
      if (speechWatchdogTimer !== null) {
        window.clearTimeout(speechWatchdogTimer);
        speechWatchdogTimer = null;
      }
      try {
        synth.cancel();
      } catch {
        /* ignore */
      }
      playBackendTtsFallback(cleaned, targetLang, sessionId, options?.onSpeakingChange, activeVoiceProfile);
    };

    utterance.onstart = () => {
      if (sessionId !== activeSpeakingSessionId) return;
      started = true;
      if (speechWatchdogTimer !== null) {
        window.clearTimeout(speechWatchdogTimer);
        speechWatchdogTimer = null;
      }
      options?.onSpeakingChange?.(true);
    };
    utterance.onend = finishSpeaking;
    utterance.onerror = () => {
      if (!started) {
        triggerServerFallback();
      } else {
        finishSpeaking();
      }
    };

    const startSpeaking = () => {
      if (sessionId !== activeSpeakingSessionId) return;
      pendingSpeakTimer = null;
      if (speechSafetyTimer !== null) {
        window.clearTimeout(speechSafetyTimer);
      }
      speechSafetyTimer = window.setTimeout(finishSpeaking, Math.min(20000, Math.max(4500, cleaned.length * 95)));
      speechWatchdogTimer = window.setTimeout(() => {
        if (!started && sessionId === activeSpeakingSessionId) {
          triggerServerFallback();
        }
      }, 900);

      if (synth.paused) {
        synth.resume();
      }
      options?.onSpeakingChange?.(true);
      synth.speak(utterance);
    };

    if (hadActiveOrPendingSpeech) {
      pendingSpeakTimer = window.setTimeout(startSpeaking, 25);
    } else {
      startSpeaking();
    }
  } catch {
    playBackendTtsFallback(cleaned, targetLang, sessionId, options?.onSpeakingChange, activeVoiceProfile);
  }
}
