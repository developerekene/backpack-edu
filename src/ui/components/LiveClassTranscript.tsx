/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Download,
  Copy,
  Check,
  Search,
  FileText,
  Mic,
  MicOff,
  Save,
  Trash2,
  Volume2,
  ListChecks,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { useAppContext } from '../../store/AppContext';
import { TRANSLATION_LANGUAGES } from '../../lib/liveTranslation';
import { centralApiClient } from '../../lib/centralApiClient';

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

const SPOKEN_LANGUAGE_LABELS: Record<string, string> = {
  auto: 'Auto-Detect (All Languages)',
  'en-US': 'English (US)',
  'en-GB': 'English (UK)',
  'en-NG': 'English (NG)',
  'es-ES': 'Spanish',
  'fr-FR': 'French',
  'de-DE': 'German',
  'pt-BR': 'Portuguese',
  'it-IT': 'Italian',
  'ru-RU': 'Russian',
  'zh-CN': 'Chinese',
  'ja-JP': 'Japanese',
  'ko-KR': 'Korean',
  'hi-IN': 'Hindi',
  'ar-SA': 'Arabic',
  'ig-NG': 'Igbo',
  'yo-NG': 'Yoruba',
  'ha-NG': 'Hausa',
  'sw-KE': 'Swahili',
};

/**
 * Formats finalized spoken text into clean, publication-ready Official Meeting Minutes prose
 * (normalized spacing, capitalized lead letter, and terminal punctuation).
 */
const formatMinuteProse = (raw: string, ensurePunctuation = true): string => {
  const cleaned = (raw || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  const capitalized = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  if (!ensurePunctuation) return capitalized;
  if (/[.!?。！？…]$/.test(capitalized)) return capitalized;
  return `${capitalized}.`;
};

const formatRoleTitle = (role: string): string => {
  const trimmed = (role || '').trim();
  if (!trimmed) return 'Participant';
  return trimmed
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
};

interface StructuredNotesModel {
  overview: string;
  keyPoints: Array<{ speaker: string; timestamp: string; summary: string }>;
  decisions: string[];
  actionItems: string[];
  openQuestions: string[];
  speakerHighlights: Array<{ speaker: string; role: string; count: number; highlight: string }>;
}

const DECISION_REGEX =
  /\b(agreed|decided|decision|approved|confirmed|finalized|resolved|we will go with|let'?s go with|settled on|concluded)\b/i;
const ACTION_REGEX =
  /\b(action item|follow up|follow-up|need to|needs to|will send|will share|will prepare|will update|assigned to|deadline|due by|by tomorrow|by next|next week|submit|complete|schedule|todo|to-do|make sure to|remember to|please review)\b/i;

function buildStructuredMeetingNotes(
  entries: TranscriptEntry[],
  translateToLang: string,
  translatedTexts: Record<string, string>,
  sessionTitle?: string
): StructuredNotesModel {
  // 1) Merge consecutive short utterances by the same speaker into coherent thought blocks
  const mergedBlocks: Array<{ speaker: string; role: string; timestamp: string; sentences: string[] }> = [];
  for (const entry of entries) {
    const raw = (translateToLang !== 'off' && translatedTexts[entry.id]) || entry.text;
    const prose = formatMinuteProse(raw, true);
    if (!prose) continue;
    const prev = mergedBlocks[mergedBlocks.length - 1];
    if (
      prev &&
      prev.speaker.toLowerCase() === (entry.speaker || 'Participant').toLowerCase() &&
      prev.sentences.join(' ').length < 360
    ) {
      prev.sentences.push(prose);
    } else {
      mergedBlocks.push({
        speaker: entry.speaker || 'Participant',
        role: formatRoleTitle(entry.role),
        timestamp: entry.timestamp,
        sentences: [prose],
      });
    }
  }

  const decisions: string[] = [];
  const actionItems: string[] = [];
  const openQuestions: string[] = [];
  const speakerStats = new Map<string, { speaker: string; role: string; count: number; bestLine: string }>();

  for (const block of mergedBlocks) {
    const existing = speakerStats.get(block.speaker.toLowerCase());
    const combinedBlock = block.sentences.join(' ');
    if (!existing) {
      speakerStats.set(block.speaker.toLowerCase(), {
        speaker: block.speaker,
        role: block.role,
        count: 1,
        bestLine: combinedBlock,
      });
    } else {
      existing.count += 1;
      if (combinedBlock.length > existing.bestLine.length && existing.bestLine.length < 180) {
        existing.bestLine = combinedBlock;
      }
    }

    for (const sentence of block.sentences) {
      if (DECISION_REGEX.test(sentence) && decisions.length < 8) {
        decisions.push(`${block.speaker}: ${sentence}`);
      }
      if (ACTION_REGEX.test(sentence) && actionItems.length < 10) {
        actionItems.push(`${block.speaker}: ${sentence}`);
      }
      if (/\?\s*$/.test(sentence) && openQuestions.length < 8) {
        openQuestions.push(`${block.speaker}: ${sentence}`);
      }
    }
  }

  const keyPoints = mergedBlocks.map((block) => ({
    speaker: block.speaker,
    timestamp: block.timestamp,
    summary: block.sentences.join(' '),
  }));

  const speakerHighlights = Array.from(speakerStats.values()).map((s) => ({
    speaker: s.speaker,
    role: s.role,
    count: s.count,
    highlight: s.bestLine.length > 210 ? `${s.bestLine.slice(0, 207).trim()}...` : s.bestLine,
  }));

  const overview =
    entries.length === 0
      ? 'No spoken proceedings have been recorded yet.'
      : `Structured summary of "${sessionTitle || 'Live Session'}" covering ${entries.length} recorded ${
          entries.length === 1 ? 'remark' : 'remarks'
        } organized into ${mergedBlocks.length} coherent discussion ${
          mergedBlocks.length === 1 ? 'point' : 'points'
        } across ${speakerHighlights.length} ${speakerHighlights.length === 1 ? 'speaker' : 'speakers'}.`;

  return {
    overview,
    keyPoints,
    decisions,
    actionItems,
    openQuestions,
    speakerHighlights,
  };
}

export const LiveClassTranscript: React.FC<LiveClassTranscriptProps> = ({
  courseId,
  sessionTitle,
  speakerName,
  speakerRole,
  initialLanguage = 'auto',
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
    return Boolean(
      (window as any).SpeechRecognition ||
        (window as any).webkitSpeechRecognition ||
        typeof MediaRecorder !== 'undefined'
    );
  });
  const [internalIsListening, setInternalIsListening] = useState<boolean>(false);
  const [transcriptEntries, setTranscriptEntries] = useState<TranscriptEntry[]>([]);
  const [internalInterimText, setInternalInterimText] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);
  const [searchFilter, setSearchFilter] = useState<string>('');
  const [viewMode, setViewMode] = useState<'proceedings' | 'notes'>('proceedings');
  const [aiStructuredNotes, setAiStructuredNotes] = useState<string | null>(null);
  const [isRefiningNotes, setIsRefiningNotes] = useState<boolean>(false);
  const [aiRefineError, setAiRefineError] = useState<string | null>(null);
  const [language, setLanguage] = useState<string>(initialLanguage);
  const [sessionOpenedTime] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );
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

  const recordedSpeakers = useMemo(() => {
    const seen = new Map<string, string>();
    allEntries.forEach((entry) => {
      const name = (entry.speaker || 'Participant').trim();
      if (name && !seen.has(name.toLowerCase())) {
        seen.set(name.toLowerCase(), `${name} (${formatRoleTitle(entry.role)})`);
      }
    });
    return Array.from(seen.values());
  }, [allEntries]);

  const structuredNotes = useMemo(
    () => buildStructuredMeetingNotes(allEntries, translateToLang, translatedTexts, sessionTitle),
    [allEntries, translateToLang, translatedTexts, sessionTitle]
  );

  const formattedSessionDate = useMemo(
    () =>
      new Date().toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
    []
  );

  const commencedTimestamp = useMemo(() => {
    if (allEntries.length > 0 && allEntries[0].timestamp) {
      return allEntries[0].timestamp;
    }
    return sessionOpenedTime;
  }, [allEntries, sessionOpenedTime]);

  const translationLabel = useMemo(() => {
    if (!translateToLang || translateToLang === 'off') return null;
    const found = TRANSLATION_LANGUAGES.find((item) => item.code === translateToLang);
    return found ? found.label : translateToLang;
  }, [translateToLang]);

  // Auto scroll to newest minute item in Proceedings view
  useEffect(() => {
    if (viewMode === 'proceedings') {
      entriesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [allEntries.length, interimText, viewMode]);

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
      recognition.lang =
        activeLanguage === 'auto'
          ? (typeof navigator !== 'undefined' && navigator.language) || 'en-US'
          : activeLanguage;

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
    const formalOriginal = formatMinuteProse(entry.text, true);
    if (translated && translated.trim().toLowerCase() !== entry.text.trim().toLowerCase()) {
      return `${formatMinuteProse(translated, true)}\n    Original remark: ${formalOriginal}`;
    }
    return formalOriginal;
  };

  const buildStructuredNotesPlainText = () => {
    const title = sessionTitle || 'Live Session Notes';
    if (aiStructuredNotes) {
      return `STRUCTURED MEETING NOTES — ${title}\nDate: ${formattedSessionDate} | Commenced: ${commencedTimestamp}\n========================================================================\n\n${aiStructuredNotes}`;
    }
    const lines: string[] = [
      'STRUCTURED MEETING NOTES',
      '========================================================================',
      `Session Title : ${title}`,
      `Date          : ${formattedSessionDate}`,
      `Commenced     : ${commencedTimestamp}`,
      `Speakers      : ${recordedSpeakers.join('; ') || speakerName}`,
      '',
      'EXECUTIVE OVERVIEW',
      structuredNotes.overview,
      '',
      'KEY DISCUSSION POINTS',
      ...structuredNotes.keyPoints.map((pt, i) => `${i + 1}. [${pt.timestamp}] ${pt.speaker}: ${pt.summary}`),
    ];
    if (structuredNotes.decisions.length > 0) {
      lines.push('', 'DECISIONS & AGREEMENTS', ...structuredNotes.decisions.map((d) => `- ${d}`));
    }
    if (structuredNotes.actionItems.length > 0) {
      lines.push('', 'ACTION ITEMS & NEXT STEPS', ...structuredNotes.actionItems.map((a) => `- [ ] ${a}`));
    }
    if (structuredNotes.openQuestions.length > 0) {
      lines.push('', 'OPEN QUESTIONS', ...structuredNotes.openQuestions.map((q) => `- ${q}`));
    }
    return lines.join('\n');
  };

  const buildOfficialMinutesText = () => {
    if (viewMode === 'notes') {
      return buildStructuredNotesPlainText();
    }
    const title = sessionTitle || 'Live Session Proceedings';
    const speakersList =
      recordedSpeakers.length > 0 ? recordedSpeakers.join('; ') : `${speakerName} (${formatRoleTitle(speakerRole)})`;
    const langDisplay = SPOKEN_LANGUAGE_LABELS[activeLanguage] || activeLanguage;
    const exportedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const headerLines = [
      'OFFICIAL MEETING MINUTES',
      '========================================================================',
      `Session Title : ${title}`,
      `Date          : ${formattedSessionDate}`,
      `Commenced     : ${commencedTimestamp}`,
      `Prepared At   : ${exportedAt}`,
      `Recorded By   : ${speakerName} (${formatRoleTitle(speakerRole)})`,
      `Language      : ${langDisplay}${translationLabel ? ` | Translated to: ${translationLabel}` : ''}`,
      '------------------------------------------------------------------------',
      '',
      '1. SPEAKERS RECORDED',
      `   ${speakersList}`,
      '',
      '2. RECORD OF PROCEEDINGS',
      '',
    ];

    const bodyLines = allEntries.map(
      (entry, index) =>
        `2.${index + 1} [${entry.timestamp}] ${entry.speaker} (${formatRoleTitle(entry.role)})\n    ${formatEntryLineText(entry)}`
    );

    const footerLines = [
      '',
      '------------------------------------------------------------------------',
      `3. END OF MINUTES (${allEntries.length} recorded ${allEntries.length === 1 ? 'item' : 'items'})`,
    ];

    return [...headerLines, ...bodyLines, ...footerLines].join('\n');
  };

  const handleRefineNotesWithAi = async () => {
    if (allEntries.length === 0 || isRefiningNotes) return;
    setIsRefiningNotes(true);
    setAiRefineError(null);
    try {
      const transcriptText = allEntries
        .slice(-160)
        .map((e) => `[${e.timestamp}] ${e.speaker} (${formatRoleTitle(e.role)}): ${(translateToLang !== 'off' && translatedTexts[e.id]) || e.text}`)
        .join('\n');

      const prompt = [
        `Convert the following raw meeting transcript into clean, well-structured, concise meeting notes.`,
        `Remove filler words, repetitions, and fragmented walls of text.`,
        translationLabel ? `Write the structured notes in ${translationLabel}.` : `Keep the primary language of the session.`,
        `Use clear plain-text headings: EXECUTIVE SUMMARY, KEY TOPICS & TAKEAWAYS, DECISIONS MADE, ACTION ITEMS, and OPEN QUESTIONS.`,
        '',
        `Session: ${sessionTitle || 'Live Session'}`,
        `Transcript:`,
        transcriptText.slice(0, 14000),
      ].join('\n');

      // Strictly routed to https://keysafe-ntia.onrender.com via centralApiClient without fallback
      const response = await centralApiClient('/api/gemini/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          contents: prompt,
          model: 'gemini-4-hydrogen',
        }),
      });
      if (!response.ok) {
        const errPayload = await response.json().catch(() => ({}));
        throw new Error(
          String(
            (errPayload as { error?: string; message?: string }).error ||
              (errPayload as { message?: string }).message ||
              `AI service returned HTTP ${response.status}`
          )
        );
      }
      const data = (await response.json()) as {
        text?: string;
        response?: string;
        output?: string;
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const generated =
        (typeof data.text === 'string' && data.text.trim()) ||
        (typeof data.response === 'string' && data.response.trim()) ||
        (typeof data.output === 'string' && data.output.trim()) ||
        data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim() ||
        '';
      if (!generated) {
        throw new Error('No structured notes were returned by the AI service.');
      }
      setAiStructuredNotes(generated);
    } catch (err) {
      setAiRefineError(err instanceof Error ? err.message : 'Unable to refine notes right now.');
    } finally {
      setIsRefiningNotes(false);
    }
  };

  const handleCopyTranscript = () => {
    navigator.clipboard.writeText(buildOfficialMinutesText());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadTxt = () => {
    const fullDocument = buildOfficialMinutesText();
    const safeTitle =
      (sessionTitle || 'meeting-minutes')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'meeting-minutes';
    const blob = new Blob([fullDocument], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeTitle}-${viewMode === 'notes' ? 'structured-notes' : 'official-minutes'}-${new Date().toISOString().split('T')[0]}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSaveToCourseMaterials = async () => {
    if (!courseId || allEntries.length === 0) return;

    const speakersMarkdown =
      recordedSpeakers.length > 0 ? recordedSpeakers.join(', ') : `${speakerName} (${formatRoleTitle(speakerRole)})`;
    const langDisplay = SPOKEN_LANGUAGE_LABELS[activeLanguage] || activeLanguage;

    const markdownContent =
      viewMode === 'notes'
        ? `# Structured Meeting Notes${sessionTitle ? ` — ${sessionTitle}` : ''}\n\n` +
          `| Field | Details |\n| --- | --- |\n` +
          `| **Date** | ${formattedSessionDate} |\n` +
          `| **Commenced** | ${commencedTimestamp} |\n` +
          `| **Speakers** | ${speakersMarkdown} |\n\n---\n\n` +
          buildStructuredNotesPlainText()
        : `# Official Meeting Minutes${sessionTitle ? ` — ${sessionTitle}` : ''}\n\n` +
          `| Field | Details |\n| --- | --- |\n` +
          `| **Date** | ${formattedSessionDate} |\n` +
          `| **Commenced** | ${commencedTimestamp} |\n` +
          `| **Recorded By** | ${speakerName} (${formatRoleTitle(speakerRole)}) |\n` +
          `| **Language** | ${langDisplay}${translationLabel ? ` (Translated: ${translationLabel})` : ''} |\n` +
          `| **Speakers Recorded** | ${speakersMarkdown} |\n\n` +
          `---\n\n` +
          `## Record of Proceedings\n\n` +
          allEntries
            .map(
              (entry, idx) =>
                `**${idx + 1}. ${entry.speaker}** (${formatRoleTitle(entry.role)}) — *${entry.timestamp}*\n\n${formatEntryLineText(entry)}\n`
            )
            .join('\n');

    try {
      await addMaterial({
        id: `mat_tr_${Date.now()}`,
        courseId,
        title: `${viewMode === 'notes' ? 'Structured Meeting Notes' : 'Official Meeting Minutes'} — ${sessionTitle || new Date().toLocaleDateString()}`,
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

  const filteredEntries = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    if (!q) {
      return allEntries.map((entry, idx) => ({ entry, indexNumber: idx + 1 }));
    }
    const tokens = q.split(/\s+/).filter(Boolean);
    return allEntries
      .map((entry, idx) => ({ entry, indexNumber: idx + 1 }))
      .filter(({ entry }) => {
        const translated = translateToLang !== 'off' ? (translatedTexts[entry.id] || '').toLowerCase() : '';
        const haystack = `${entry.text} ${entry.speaker} ${entry.role} ${translated}`.toLowerCase();
        return tokens.every((tok) => haystack.includes(tok));
      });
  }, [allEntries, searchFilter, translateToLang, translatedTexts]);

  return (
    <div className="flex flex-col h-full space-y-3">
      {/* Top Action Toolbar */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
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
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              isListening
                ? externalControlled && externalIsMuted
                  ? 'bg-emerald-700 hover:bg-emerald-600 text-white'
                  : 'bg-red-600 hover:bg-red-500 text-white'
                : 'bg-indigo-600 hover:bg-indigo-500 text-white'
            }`}
          >
            {isListening ? (
              externalControlled && externalIsMuted ? (
                <>
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span>Recording Minutes</span>
                </>
              ) : (
                <>
                  <Mic className="w-3.5 h-3.5 shrink-0" />
                  <span>Recording Live</span>
                </>
              )
            ) : (
              <>
                <MicOff className="w-3.5 h-3.5 shrink-0" />
                <span>Start Minutes</span>
              </>
            )}
          </button>

          <select
            value={activeLanguage}
            onChange={(e) => {
              setLanguage(e.target.value);
              onLanguageChange?.(e.target.value);
            }}
            aria-label="Spoken language"
            className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] text-slate-200 outline-none focus:border-indigo-500 cursor-pointer max-w-[155px]"
          >
            <option value="auto">Auto-Detect (All Languages)</option>
            <option value="en-US">English (US)</option>
            <option value="en-GB">English (UK)</option>
            <option value="en-NG">English (NG)</option>
            <option value="es-ES">Spanish</option>
            <option value="fr-FR">French</option>
            <option value="de-DE">German</option>
            <option value="pt-BR">Portuguese</option>
            <option value="it-IT">Italian</option>
            <option value="ru-RU">Russian</option>
            <option value="zh-CN">Chinese</option>
            <option value="ja-JP">Japanese</option>
            <option value="ko-KR">Korean</option>
            <option value="hi-IN">Hindi</option>
            <option value="ar-SA">Arabic</option>
            <option value="ig-NG">Igbo</option>
            <option value="yo-NG">Yoruba</option>
            <option value="ha-NG">Hausa</option>
            <option value="sw-KE">Swahili</option>
          </select>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleCopyTranscript}
            disabled={allEntries.length === 0}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white disabled:opacity-40 transition cursor-pointer"
            title={viewMode === 'notes' ? 'Copy structured notes' : 'Copy official minutes'}
            aria-label={viewMode === 'notes' ? 'Copy structured notes' : 'Copy official minutes'}
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleDownloadTxt}
            disabled={allEntries.length === 0}
            className="px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/30 disabled:opacity-40 transition flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            title={viewMode === 'notes' ? 'Download structured notes (.txt)' : 'Download official minutes (.txt)'}
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Export</span>
          </button>

          {courseId && (
            <button
              type="button"
              onClick={handleSaveToCourseMaterials}
              disabled={allEntries.length === 0 || savedSuccess}
              className="p-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white disabled:opacity-40 transition border border-indigo-500/30 cursor-pointer"
              title="Save to course study materials"
              aria-label="Save to course study materials"
            >
              {savedSuccess ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Save className="w-3.5 h-3.5" />}
            </button>
          )}

          {allEntries.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setTranscriptEntries([]);
                setAiStructuredNotes(null);
                onClearTranscript?.();
              }}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-500/20 text-slate-400 hover:text-red-400 transition cursor-pointer"
              title="Clear minutes"
              aria-label="Clear minutes"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* View Mode Switcher: Raw Proceedings vs Clean Structured Notes */}
      <div className="flex items-center justify-between gap-2 bg-slate-900/70 border border-slate-800 rounded-lg p-1">
        <button
          type="button"
          onClick={() => setViewMode('proceedings')}
          className={`flex-1 py-1 px-2 rounded-md text-[11px] font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer ${
            viewMode === 'proceedings'
              ? 'bg-indigo-600 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <FileText className="w-3 h-3" />
          <span>Proceedings</span>
        </button>
        <button
          type="button"
          onClick={() => setViewMode('notes')}
          className={`flex-1 py-1 px-2 rounded-md text-[11px] font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer ${
            viewMode === 'notes'
              ? 'bg-indigo-600 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <ListChecks className="w-3 h-3" />
          <span>Structured Notes</span>
        </button>
      </div>

      {!speechSupported && !externalControlled && (
        <div className="p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-300 text-xs">
          Microphone speech capture is unavailable in this browser environment. Incoming speaker minutes still appear here automatically.
        </div>
      )}

      {externalSpeechError && (
        <div className="p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-300 text-xs flex items-center justify-between gap-2">
          <span>{externalSpeechError}</span>
          {onRetrySpeechCapture && (
            <button
              type="button"
              onClick={onRetrySpeechCapture}
              className="px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 font-semibold shrink-0 cursor-pointer"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Search Minutes Filter */}
      {allEntries.length > 0 && viewMode === 'proceedings' && (
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder="Search minutes by speaker or topic..."
            className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-indigo-500"
          />
        </div>
      )}

      {/* Official Meeting Minutes / Structured Notes Container */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
        <div className="bg-slate-950/80 border border-slate-800 rounded-xl overflow-hidden">
          {/* Official Document Masthead */}
          <div className="px-3.5 py-3 border-b border-slate-800 bg-slate-900/70">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h5 className="text-xs font-bold text-white tracking-tight">
                  {viewMode === 'notes' ? 'Structured Meeting Notes' : 'Official Meeting Minutes'}
                </h5>
                <p className="text-[11px] text-slate-300 mt-0.5 truncate">
                  {sessionTitle || 'Live Session Proceedings'}
                </p>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                {allEntries.length} {allEntries.length === 1 ? 'item' : 'items'}
              </span>
            </div>

            <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 mt-2.5 pt-2.5 border-t border-slate-800/80 text-[11px]">
              <div>
                <dt className="text-slate-500 font-medium">Date</dt>
                <dd className="text-slate-200 font-medium mt-0.5">{formattedSessionDate}</dd>
              </div>
              <div>
                <dt className="text-slate-500 font-medium">Commenced</dt>
                <dd className="text-slate-200 font-mono tabular-nums mt-0.5">{commencedTimestamp}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500 font-medium">Speakers Recorded</dt>
                <dd className="text-slate-300 mt-0.5 leading-snug">
                  {recordedSpeakers.length > 0
                    ? recordedSpeakers.slice(0, 4).join(' · ') +
                      (recordedSpeakers.length > 4 ? ` · +${recordedSpeakers.length - 4} more` : '')
                    : 'Awaiting speakers'}
                </dd>
              </div>
              {translationLabel && (
                <div className="col-span-2">
                  <dt className="text-slate-500 font-medium">Translation</dt>
                  <dd className="text-indigo-300 mt-0.5">{translationLabel}</dd>
                </div>
              )}
            </dl>
          </div>

          {viewMode === 'notes' ? (
            <div className="p-3.5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-300">
                  Organized Summary &amp; Action Plan
                </span>
                <button
                  type="button"
                  onClick={() => void handleRefineNotesWithAi()}
                  disabled={allEntries.length === 0 || isRefiningNotes}
                  className="px-2.5 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/30 disabled:opacity-40 transition flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer"
                >
                  {isRefiningNotes ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Sparkles className="w-3 h-3" />
                  )}
                  <span>{isRefiningNotes ? 'Structuring...' : aiStructuredNotes ? 'Re-Structure Notes' : 'Polish Notes'}</span>
                </button>
              </div>

              {aiRefineError && (
                <div className="p-2 bg-amber-500/10 border border-amber-500/25 rounded-lg text-[11px] text-amber-300">
                  {aiRefineError}
                </div>
              )}

              {allEntries.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">
                  Structured notes will automatically organize as speakers talk.
                </p>
              ) : aiStructuredNotes ? (
                <div className="space-y-2">
                  <div className="text-[12px] text-slate-200 leading-relaxed whitespace-pre-wrap select-text bg-slate-900/60 border border-slate-800 rounded-lg p-3">
                    {aiStructuredNotes}
                  </div>
                  <button
                    type="button"
                    onClick={() => setAiStructuredNotes(null)}
                    className="text-[11px] text-slate-400 hover:text-slate-200 underline cursor-pointer"
                  >
                    Switch back to live outline
                  </button>
                </div>
              ) : (
                <div className="space-y-3.5 text-[12px] text-slate-200">
                  <section className="space-y-1">
                    <h6 className="text-[10.5px] font-bold uppercase tracking-wider text-indigo-400">
                      Executive Overview
                    </h6>
                    <p className="text-slate-300 leading-relaxed">{structuredNotes.overview}</p>
                  </section>

                  {structuredNotes.decisions.length > 0 && (
                    <section className="space-y-1.5">
                      <h6 className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-400">
                        Decisions &amp; Agreements
                      </h6>
                      <ul className="space-y-1.5 list-disc pl-4 text-slate-200">
                        {structuredNotes.decisions.map((item, idx) => (
                          <li key={idx} className="leading-snug select-text">
                            {item}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {structuredNotes.actionItems.length > 0 && (
                    <section className="space-y-1.5">
                      <h6 className="text-[10.5px] font-bold uppercase tracking-wider text-amber-400">
                        Action Items &amp; Next Steps
                      </h6>
                      <ul className="space-y-1.5 list-disc pl-4 text-slate-200">
                        {structuredNotes.actionItems.map((item, idx) => (
                          <li key={idx} className="leading-snug select-text">
                            {item}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {structuredNotes.openQuestions.length > 0 && (
                    <section className="space-y-1.5">
                      <h6 className="text-[10.5px] font-bold uppercase tracking-wider text-sky-400">
                        Open Questions
                      </h6>
                      <ul className="space-y-1.5 list-disc pl-4 text-slate-200">
                        {structuredNotes.openQuestions.map((item, idx) => (
                          <li key={idx} className="leading-snug select-text">
                            {item}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  <section className="space-y-1.5">
                    <h6 className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                      Key Discussion Points
                    </h6>
                    <ul className="space-y-2">
                      {structuredNotes.keyPoints.map((pt, idx) => (
                        <li
                          key={idx}
                          className="bg-slate-900/60 border border-slate-800/80 rounded-lg p-2.5 space-y-1 select-text"
                        >
                          <div className="flex items-center justify-between gap-2 text-[10.5px]">
                            <span className="font-semibold text-white">{pt.speaker}</span>
                            <span className="font-mono text-slate-500">{pt.timestamp}</span>
                          </div>
                          <p className="text-slate-300 leading-relaxed">{pt.summary}</p>
                        </li>
                      ))}
                    </ul>
                  </section>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Section 1 Heading */}
              <div className="px-3.5 py-2 border-b border-slate-800/80 bg-slate-900/40 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-300">
                  1. Record of Proceedings
                </span>
                <span className="text-[11px] text-slate-500">
                  {SPOKEN_LANGUAGE_LABELS[activeLanguage] || activeLanguage}
                </span>
              </div>

              {/* Numbered Proceedings Body */}
              {allEntries.length === 0 && !interimText ? (
                <div className="px-4 py-8 text-center space-y-2">
                  <div className="w-9 h-9 rounded-lg bg-slate-900 border border-slate-800 text-indigo-400 flex items-center justify-center mx-auto">
                    <FileText className="w-4 h-4" />
                  </div>
                  <p className="text-xs text-slate-300 font-medium">
                    {isListening ? 'Minutes are active' : 'Minutes paused'}
                  </p>
                  <p className="text-[11px] text-slate-500 max-w-[240px] mx-auto leading-relaxed">
                    {isListening
                      ? 'Spoken remarks from participants will be logged sequentially here as numbered proceedings.'
                      : 'Select Start Minutes above to record session proceedings.'}
                  </p>
                </div>
              ) : (
                <ol className="divide-y divide-slate-800/70">
                  {filteredEntries.map(({ entry, indexNumber }) => {
                    const translated = translateToLang !== 'off' ? translatedTexts[entry.id] : undefined;
                    const primaryProse = formatMinuteProse(translated || entry.text, true);
                    const showOriginalSubtext =
                      Boolean(translated) &&
                      translated!.trim().toLowerCase() !== entry.text.trim().toLowerCase();
                    const minuteCode = `1.${String(indexNumber).padStart(2, '0')}`;

                    return (
                      <li key={entry.id} className="px-3.5 py-3 space-y-1.5 hover:bg-slate-900/40 transition-colors">
                        <div className="flex items-baseline justify-between gap-2">
                          <div className="flex items-baseline gap-1.5 min-w-0 flex-wrap">
                            <span className="font-mono tabular-nums text-[11px] font-semibold text-indigo-400 shrink-0">
                              {minuteCode}
                            </span>
                            <span className="text-xs font-semibold text-white truncate">
                              {entry.speaker}
                            </span>
                            <span className="text-[11px] text-slate-500" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[11px] text-slate-400 truncate">
                              {formatRoleTitle(entry.role)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <time className="font-mono tabular-nums text-[10px] text-slate-500">
                              {entry.timestamp}
                            </time>
                            {onPlayTranslatedText && (
                              <button
                                type="button"
                                onClick={() => onPlayTranslatedText(primaryProse, entry.id)}
                                className="p-1 rounded-md text-slate-400 hover:text-indigo-300 hover:bg-slate-800 transition cursor-pointer"
                                title={translateToLang !== 'off' ? 'Read translated minute aloud' : 'Read minute aloud'}
                                aria-label="Read minute aloud"
                              >
                                <Volume2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>

                        <p className="text-[12.5px] text-slate-200 leading-relaxed pl-7 select-text">
                          {primaryProse}
                        </p>

                        {showOriginalSubtext && (
                          <p className="text-[11px] text-slate-400 leading-snug pl-7 select-text">
                            <span className="text-slate-500 font-medium">Original remark: </span>
                            {formatMinuteProse(entry.text, true)}
                          </p>
                        )}
                      </li>
                    );
                  })}

                  {interimText && (
                    <li className="px-3.5 py-3 space-y-1.5 bg-indigo-950/25">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-1.5 min-w-0">
                          <span className="font-mono tabular-nums text-[11px] font-semibold text-indigo-400 shrink-0">
                            1.{String(allEntries.length + 1).padStart(2, '0')}
                          </span>
                          <span className="text-xs font-semibold text-indigo-200 truncate">
                            {speakerName}
                          </span>
                          <span className="text-[11px] text-slate-500" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[11px] text-emerald-400 font-medium">
                            Recording
                          </span>
                        </div>
                      </div>
                      <p className="text-[12.5px] text-indigo-100/90 italic leading-relaxed pl-7">
                        {formatMinuteProse(interimText, false)}
                      </p>
                    </li>
                  )}
                </ol>
              )}
              <div ref={entriesEndRef} />
            </>
          )}
        </div>
      </div>

      {savedSuccess && (
        <div className="p-2.5 bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs rounded-xl flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{viewMode === 'notes' ? 'Structured meeting notes' : 'Official meeting minutes'} saved to Course Study Materials.</span>
        </div>
      )}
    </div>
  );
};
