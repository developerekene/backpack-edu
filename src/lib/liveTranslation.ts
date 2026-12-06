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
  sourceLang: string = 'auto'
): Promise<string | null> {
  const cleaned = (text || '').trim();
  if (!cleaned || !targetLang || targetLang === 'off') {
    return null;
  }

  const cacheKey = `${sourceLang}::${targetLang}::${cleaned}`;
  const cached = clientTranslationCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const existingInFlight = inFlightTranslations.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const requestPromise = (async () => {
    try {
      const response = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: cleaned.slice(0, 1500),
          targetLang,
          sourceLang,
        }),
      });
      if (!response.ok) return null;
      const data = (await response.json()) as {
        success?: boolean;
        translatedText?: string;
      };
      const translated = typeof data?.translatedText === 'string' ? data.translatedText.trim() : '';
      if (!translated) return null;
      setCachedTranslation(cacheKey, translated);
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

let lastSpokenKey = '';
let lastSpokenAt = 0;
let speechSafetyTimer: number | null = null;
let pendingSpeakTimer: number | null = null;
let cachedVoices: SpeechSynthesisVoice[] = [];
let voicesListenerAttached = false;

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
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    refreshSpeechVoices();
    if (synth.paused) {
      synth.resume();
    }
    const probe = new SpeechSynthesisUtterance('');
    probe.volume = 0;
    synth.speak(probe);
  } catch {
    /* ignore speech synthesis unlock error */
  }
}

export function stopTranslatedSpeech(onSpeakingChange?: (speaking: boolean) => void) {
  if (typeof window === 'undefined') return;
  if (pendingSpeakTimer !== null) {
    window.clearTimeout(pendingSpeakTimer);
    pendingSpeakTimer = null;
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
  onSpeakingChange?.(false);
}

export function speakTranslatedText(
  text: string,
  targetLang: string,
  options?: {
    key?: string;
    onSpeakingChange?: (speaking: boolean) => void;
  }
) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const cleaned = (text || '').trim();
  if (!cleaned || !targetLang || targetLang === 'off') return;

  const dedupeKey = options?.key || `${targetLang}::${cleaned.toLowerCase()}`;
  const now = Date.now();
  if (dedupeKey === lastSpokenKey && now - lastSpokenAt < 3000) {
    return;
  }
  lastSpokenKey = dedupeKey;
  lastSpokenAt = now;

  try {
    const synth = window.speechSynthesis;
    if (pendingSpeakTimer !== null) {
      window.clearTimeout(pendingSpeakTimer);
      pendingSpeakTimer = null;
    }

    const hadActiveOrPendingSpeech = synth.speaking || synth.pending;
    if (hadActiveOrPendingSpeech) {
      synth.cancel();
    }

    const speechLang = getSpeechLangForTranslation(targetLang);
    const baseLang = speechLang.split('-')[0].toLowerCase();
    const voices = refreshSpeechVoices();
    const matchedVoice =
      voices.find((v) => v.lang.toLowerCase() === speechLang.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(`${baseLang}-`) || v.lang.toLowerCase() === baseLang) ||
      null;

    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = matchedVoice?.lang || speechLang;
    if (matchedVoice) {
      utterance.voice = matchedVoice;
    }
    utterance.rate = 1.04;
    utterance.pitch = 1.0;

    const finishSpeaking = () => {
      if (speechSafetyTimer !== null) {
        window.clearTimeout(speechSafetyTimer);
        speechSafetyTimer = null;
      }
      options?.onSpeakingChange?.(false);
    };

    utterance.onstart = () => {
      options?.onSpeakingChange?.(true);
    };
    utterance.onend = finishSpeaking;
    utterance.onerror = finishSpeaking;

    const startSpeaking = () => {
      pendingSpeakTimer = null;
      if (speechSafetyTimer !== null) {
        window.clearTimeout(speechSafetyTimer);
      }
      speechSafetyTimer = window.setTimeout(finishSpeaking, Math.min(20000, Math.max(4500, cleaned.length * 95)));
      if (synth.paused) {
        synth.resume();
      }
      options?.onSpeakingChange?.(true);
      synth.speak(utterance);
    };

    // Chrome drops utterances synchronously queued right after synth.cancel(); delay 25ms when canceling.
    if (hadActiveOrPendingSpeech) {
      pendingSpeakTimer = window.setTimeout(startSpeaking, 25);
    } else {
      startSpeaking();
    }
  } catch {
    options?.onSpeakingChange?.(false);
  }
}
