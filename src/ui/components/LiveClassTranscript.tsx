/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Download,
  Copy,
  Check,
  Search,
  Subtitles,
  Mic,
  MicOff,
  Save,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useAppContext } from '../../store/AppContext';

export interface TranscriptEntry {
  id: string;
  speaker: string;
  role: string;
  text: string;
  timestamp: string;
  isFinal: boolean;
}

interface LiveClassTranscriptProps {
  courseId?: string;
  sessionTitle?: string;
  speakerName: string;
  speakerRole: string;
  initialLanguage?: string;
  externalEntries?: TranscriptEntry[];
  onClearTranscript?: () => void;
  onSubtitleChange?: (text: string) => void;
  onCaptionChange?: (payload: { text: string; isFinal: boolean; entry?: TranscriptEntry }) => void;
  externalControlled?: boolean;
  externalIsListening?: boolean;
  externalIsMuted?: boolean;
  externalInterimText?: string;
  externalSpeechError?: string | null;
  onToggleExternalListening?: () => void;
  onLanguageChange?: (language: string) => void;
  translateToLang?: string;
  translatedTexts?: Record<string, string>;
  onRetrySpeechCapture?: () => void;
  onPlayTranslatedText?: (text: string, key?: string) => void;
}

export const LiveClassTranscript: React.FC<LiveClassTranscriptProps> = ({
  courseId,
  sessionTitle,
  speakerName,
  speakerRole,
  initialLanguage = 'en-US',
  externalEntries = [],
  onClearTranscript,
  onSubtitleChange,
  onCaptionChange,
  externalControlled = false,
  externalIsListening = false,
  externalIsMuted = false,
  externalInterimText = '',
  externalSpeechError = null,
  onToggleExternalListening,
  onLanguageChange,
  translateToLang = 'off',
  translatedTexts = {},
  onRetrySpeechCapture,
  onPlayTranslatedText,
}) => {
  const { addMaterial } = useAppContext();

  const [speechSupported] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  });
  const [internalIsListening, setInternalIsListening] = useState<boolean>(false);
  const [transcriptEntries, setTranscriptEntries] = useState<TranscriptEntry[]>([]);
  const [internalInterimText, setInternalInterimText] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);
  const [searchFilter, setSearchFilter] = useState<string>('');
  const [language, setLanguage] = useState<string>(initialLanguage);
  const activeLanguage = externalControlled ? initialLanguage : language;

  const isListening = externalControlled ? externalIsListening : internalIsListening;
  const interimText = externalControlled ? externalInterimText : internalInterimText;

  const isListeningRef = useRef<boolean>(false);
  const recognitionRef = useRef<any>(null);
  const entriesEndRef = useRef<HTMLDivElement>(null);

  const allEntries = useMemo(() => {
    const merged: TranscriptEntry[] = [];
    const seenIds = new Set<string>();
    const pushUnique = (entry: TranscriptEntry) => {
      if (seenIds.has(entry.id)) return;
      seenIds.add(entry.id);
      merged.push(entry);
    };
    externalEntries.forEach(pushUnique);
    transcriptEntries.forEach(pushUnique);
    return merged;
  }, [externalEntries, transcriptEntries]);

  // Auto scroll to newest transcript line
  useEffect(() => {
    entriesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [allEntries.length, interimText]);

  // Clean up speech recognition on unmount
  useEffect(() => {
    return () => {
      isListeningRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          /* ignore */
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  const handleSpeechResult = useCallback(
    (event: any) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const transcriptPiece = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          const finalTrimmed = transcriptPiece.trim();
          if (finalTrimmed) {
            const newEntry: TranscriptEntry = {
              id: `tr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
              speaker: speakerName || 'Participant',
              role: speakerRole || 'Attendee',
              text: finalTrimmed,
              timestamp: new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              }),
              isFinal: true,
            };
            setTranscriptEntries((prev) => [...prev, newEntry]);
            onSubtitleChange?.(finalTrimmed);
            onCaptionChange?.({ text: finalTrimmed, isFinal: true, entry: newEntry });
          }
        } else {
          interim += transcriptPiece;
        }
      }
      setInternalInterimText(interim);
      if (interim.trim()) {
        onSubtitleChange?.(interim);
        onCaptionChange?.({ text: interim.trim(), isFinal: false });
      }
    },
    [speakerName, speakerRole, onSubtitleChange, onCaptionChange]
  );

  const startListening = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      return;
    }

    try {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          /* ignore */
        }
      }

      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = activeLanguage;

      recognition.onstart = () => {
        isListeningRef.current = true;
        setInternalIsListening(true);
      };

      recognition.onresult = handleSpeechResult;

      recognition.onerror = (event: any) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          isListeningRef.current = false;
          setInternalIsListening(false);
        }
      };

      recognition.onend = () => {
        if (isListeningRef.current && recognitionRef.current === recognition) {
          try {
            recognition.start();
          } catch {
            isListeningRef.current = false;
            setInternalIsListening(false);
          }
        } else {
          setInternalIsListening(false);
        }
      };

      isListeningRef.current = true;
      recognitionRef.current = recognition;
      recognition.start();
    } catch (e) {
      console.warn('Could not initialize SpeechRecognition:', e);
      isListeningRef.current = false;
      setInternalIsListening(false);
    }
  };

  const stopListening = () => {
    isListeningRef.current = false;
    setInternalIsListening(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setInternalInterimText('');
    onSubtitleChange?.('');
  };

  const formatEntryLineText = (entry: TranscriptEntry) => {
    const translated = translateToLang !== 'off' ? translatedTexts[entry.id] : undefined;
    if (translated && translated.toLowerCase() !== entry.text.toLowerCase()) {
      return `${translated}\n[Original]: ${entry.text}`;
    }
    return entry.text;
  };

  const handleCopyTranscript = () => {
    const textContent = allEntries
      .map((e) => `[${e.timestamp}] ${e.speaker} (${e.role}): ${formatEntryLineText(e)}`)
      .join('\n\n');
    navigator.clipboard.writeText(textContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadTxt = () => {
    const titleLine = sessionTitle ? `Session: ${sessionTitle}\n` : '';
    const langLine = translateToLang !== 'off' ? `Translation: ${translateToLang}\n` : '';
    const header = `=== LIVE SESSION TRANSCRIPT & MINUTES ===\n${titleLine}${langLine}Date: ${new Date().toLocaleDateString()}\nEntries: ${allEntries.length}\n========================================\n\n`;
    const body = allEntries
      .map((e) => `[${e.timestamp}] ${e.speaker} (${e.role.toUpperCase()}):\n${formatEntryLineText(e)}\n`)
      .join('\n');

    const safeTitle =
      (sessionTitle || 'live-transcript')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'live-transcript';
    const blob = new Blob([header + body], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeTitle}-transcript-${new Date().toISOString().split('T')[0]}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSaveToCourseMaterials = async () => {
    if (!courseId || allEntries.length === 0) return;

    const markdownContent =
      `# Live Lecture Notes & Transcript${sessionTitle ? ` - ${sessionTitle}` : ''}\n**Date:** ${new Date().toLocaleString()}\n**Recorded by:** ${speakerName}\n\n---\n\n` +
      allEntries
        .map((e) => `**[${e.timestamp}] ${e.speaker} (${e.role}):**\n> ${formatEntryLineText(e)}\n`)
        .join('\n');

    try {
      await addMaterial({
        id: `mat_tr_${Date.now()}`,
        courseId,
        title: `Live Transcript - ${new Date().toLocaleDateString()}`,
        type: 'notes',
        content: markdownContent,
        createdAt: new Date().toISOString(),
      });
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err) {
      console.warn('Failed to save material:', err);
    }
  };

  const filteredEntries = allEntries.filter((e) => {
    const q = searchFilter.toLowerCase();
    const translated = translateToLang !== 'off' ? (translatedTexts[e.id] || '').toLowerCase() : '';
    return (
      e.text.toLowerCase().includes(q) ||
      e.speaker.toLowerCase().includes(q) ||
      translated.includes(q)
    );
  });

  return (
    <div className="flex flex-col h-full space-y-3">
      {/* Top Controls Bar */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={() => {
              if (externalControlled && onToggleExternalListening) {
                onToggleExternalListening();
              } else if (isListening) {
                stopListening();
              } else {
                startListening();
              }
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center shadow-sm cursor-pointer ${
              isListening
                ? externalControlled && externalIsMuted
                  ? 'bg-emerald-700 hover:bg-emerald-600 text-white'
                  : 'bg-red-600 hover:bg-red-500 text-white animate-pulse'
                : 'bg-indigo-600 hover:bg-indigo-500 text-white'
            }`}
          >
            {isListening ? (
              externalControlled && externalIsMuted ? (
                <>
                  <Subtitles className="w-3.5 h-3.5 mr-1.5" /> Listening to Call
                </>
              ) : (
                <>
                  <Mic className="w-3.5 h-3.5 mr-1.5 animate-bounce" /> Transcribing Live
                </>
              )
            ) : (
              <>
                <MicOff className="w-3.5 h-3.5 mr-1.5" /> Start Transcription
              </>
            )}
          </button>

          <select
            value={activeLanguage}
            onChange={(e) => {
              setLanguage(e.target.value);
              onLanguageChange?.(e.target.value);
            }}
            className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-[11px] text-slate-300 outline-none cursor-pointer"
          >
            <option value="en-US">English (US)</option>
            <option value="en-GB">English (UK)</option>
            <option value="en-NG">English (NG)</option>
            <option value="es-ES">Spanish</option>
            <option value="fr-FR">French</option>
            <option value="de-DE">German</option>
            <option value="ar-SA">Arabic</option>
          </select>
        </div>

        <div className="flex items-center space-x-1">
          <button
            type="button"
            onClick={handleCopyTranscript}
            disabled={allEntries.length === 0}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white disabled:opacity-40 transition cursor-pointer"
            title="Copy all transcript"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleDownloadTxt}
            disabled={allEntries.length === 0}
            className="px-2 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/30 disabled:opacity-40 transition flex items-center space-x-1 text-[11px] font-bold cursor-pointer"
            title="Download transcript (.txt)"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Download</span>
          </button>

          {courseId && (
            <button
              type="button"
              onClick={handleSaveToCourseMaterials}
              disabled={allEntries.length === 0 || savedSuccess}
              className="p-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white disabled:opacity-40 transition border border-indigo-500/30 cursor-pointer"
              title="Save as study material in course"
            >
              {savedSuccess ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Save className="w-3.5 h-3.5" />}
            </button>
          )}

          {allEntries.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setTranscriptEntries([]);
                onClearTranscript?.();
              }}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-500/20 text-slate-400 hover:text-red-400 transition cursor-pointer"
              title="Clear transcript"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {!speechSupported && !externalControlled && (
        <div className="p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-300 text-xs">
          Live speech capture requires Chrome or Edge. You can still read incoming live captions and transcripts from other speakers here.
        </div>
      )}

      {externalSpeechError && (
        <div className="p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-300 text-xs flex items-center justify-between gap-2">
          <span>{externalSpeechError}</span>
          {onRetrySpeechCapture && (
            <button
              type="button"
              onClick={onRetrySpeechCapture}
              className="px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 font-bold shrink-0 cursor-pointer"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Search Input */}
      {allEntries.length > 0 && (
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder="Search transcript phrases..."
            className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-indigo-500"
          />
        </div>
      )}

      {/* Transcript Feed */}
      <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 min-h-0">
        {allEntries.length === 0 && !interimText ? (
          <div className="text-center py-8 space-y-2">
            <div className="w-10 h-10 rounded-full bg-indigo-600/10 text-indigo-400 flex items-center justify-center mx-auto">
              <Subtitles className="w-5 h-5" />
            </div>
            <p className="text-xs text-slate-400 font-medium">
              {isListening
                ? externalControlled && externalIsMuted
                  ? 'Listening to incoming call speeches — transcripts appear automatically as participants speak.'
                  : 'Listening for speech — your voice and incoming speaker minutes appear here automatically.'
                : 'Tap Start Transcription to begin.'}
            </p>
          </div>
        ) : (
          <>
            {filteredEntries.map((entry) => {
              const translated = translateToLang !== 'off' ? translatedTexts[entry.id] : undefined;
              const showOriginalSubtext =
                Boolean(translated) && translated!.trim().toLowerCase() !== entry.text.trim().toLowerCase();
              return (
                <div
                  key={entry.id}
                  className="bg-slate-800/80 p-2.5 rounded-xl border border-slate-700/60 shadow-sm space-y-1"
                >
                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <div className="flex items-center space-x-1.5">
                      <span className="font-bold text-indigo-300">{entry.speaker}</span>
                      <span className="px-1.5 py-0.2 rounded text-[8px] uppercase font-bold bg-slate-900 text-slate-400 border border-slate-700">
                        {entry.role}
                      </span>
                    </div>
                    <div className="flex items-center space-x-1.5">
                      <span>{entry.timestamp}</span>
                      {onPlayTranslatedText && (
                        <button
                          type="button"
                          onClick={() => onPlayTranslatedText(translated || entry.text, entry.id)}
                          className="p-1 rounded bg-slate-900/80 hover:bg-indigo-600/40 text-slate-400 hover:text-indigo-200 transition cursor-pointer"
                          title={translateToLang !== 'off' ? 'Speak translated line' : 'Speak line'}
                          aria-label="Speak transcript line"
                        >
                          <Volume2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-slate-100 leading-relaxed select-text">
                    {translated || entry.text}
                  </p>
                  {showOriginalSubtext && (
                    <p className="text-[11px] text-slate-400 italic leading-snug select-text">
                      Original: {entry.text}
                    </p>
                  )}
                </div>
              );
            })}

            {interimText && (
              <div className="bg-indigo-950/40 p-2.5 rounded-xl border border-indigo-500/40 animate-pulse space-y-1">
                <div className="flex items-center space-x-1.5 text-[10px] text-indigo-400">
                  <span className="font-bold">{speakerName}</span>
                  <span className="text-[9px] text-emerald-400">● speaking now...</span>
                </div>
                <p className="text-xs text-indigo-200 italic">{interimText}</p>
              </div>
            )}
            <div ref={entriesEndRef} />
          </>
        )}
      </div>

      {savedSuccess && (
        <div className="p-2 bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-xs rounded-xl flex items-center space-x-1.5">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>Transcript successfully published to Course Study Materials!</span>
        </div>
      )}
    </div>
  );
};
