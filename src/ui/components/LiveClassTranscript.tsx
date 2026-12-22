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

interface StructuredNoteTopic {
  heading: string;
  bullets: string[];
}

interface StructuredKeyTerm {
  term: string;
  definition: string;
}

interface StructuredNotesModel {
  executiveSummary: string;
  topKeywords: string[];
  topics: StructuredNoteTopic[];
  keyTerms: StructuredKeyTerm[];
  decisions: string[];
  actionItems: string[];
  openQuestions: string[];
}

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'else', 'when', 'where', 'while', 'for',
  'with', 'without', 'about', 'against', 'between', 'into', 'through', 'during', 'before', 'after',
  'above', 'below', 'from', 'down', 'out', 'off', 'over', 'under', 'again', 'further', 'once',
  'here', 'there', 'all', 'any', 'both', 'each', 'few', 'more', 'most', 'other', 'some', 'such',
  'only', 'own', 'same', 'than', 'too', 'very', 'can', 'will', 'just', 'should', 'now', 'also',
  'that', 'this', 'these', 'those', 'they', 'them', 'their', 'what', 'which', 'who', 'whom',
  'been', 'being', 'have', 'has', 'had', 'does', 'did', 'doing', 'would', 'could', 'might',
  'must', 'shall', 'were', 'was', 'are', 'not', 'you', 'your', 'our', 'we', 'us', 'me', 'my',
  'he', 'him', 'his', 'she', 'her', 'its', 'it', 'let', 'get', 'got', 'make', 'made', 'take',
  'going', 'want', 'need', 'know', 'think', 'see', 'look', 'come', 'give', 'use', 'used', 'using',
  'like', 'okay', 'alright', 'yeah', 'yes', 'right', 'well', 'really', 'actually', 'basically',
  'just', 'thing', 'things', 'something', 'anything', 'everything', 'everyone', 'everybody',
  'people', 'today', 'guys', 'please', 'thank', 'thanks', 'hello', 'good', 'morning', 'afternoon',
  'evening', 'welcome', 'session', 'class', 'talk', 'talking', 'said', 'saying', 'point', 'one',
  'two', 'three', 'first', 'second', 'third', 'next', 'last', 'still', 'even', 'much', 'many',
  'way', 'back', 'because', 'since', 'though', 'although', 'however', 'therefore', 'so', 'very',
]);

const DECISION_REGEX =
  /\b(agreed|decided|decision|approved|confirmed|finalized|resolved|we will go with|let'?s go with|settled on|concluded|adopted|we are going to use)\b/i;

const ACTION_REGEX =
  /\b(action item|follow up|follow-up|need to|needs to|have to|must|will send|will share|will prepare|will update|assigned to|deadline|due by|due on|by tomorrow|by friday|by monday|by next|next week|submit|complete|turn in|schedule|todo|to-do|make sure to|remember to|please review|homework|assignment)\b/i;

const TOPIC_SHIFT_REGEX =
  /^(now\s+let'?s|moving on|next\s+(up|topic|part|section|we)|let'?s\s+(move|look|talk|discuss|cover|switch)|firstly|secondly|thirdly|finally|another\s+(important\s+)?(point|topic|area|aspect)|regarding|turning to|in\s+(summary|conclusion)|to\s+summarize)\b/i;

const PHATIC_NOISE_REGEX =
  /^(hello|hi|hey|good morning|good afternoon|good evening|can you hear me|am i audible|are you there|is my screen visible|can you see my screen|testing|test|okay|ok|alright|right|yeah|yes|no|sure|thank you|thanks|you'?re welcome|are we together|do you understand|does that make sense|got it|cool|great|awesome)[.!?,\s]*$/i;

const DEFINITION_PATTERNS: RegExp[] = [
  /^([A-Za-z][A-Za-z0-9\s\-/()]{1,42}?)\s+(?:is defined as|refers to|means|stands for|is the process (?:of|by which)|is a (?:type|form|method|system|principle|law|concept) of)\s+(.{12,})$/i,
  /^(?:the\s+)?(?:definition|meaning|concept)\s+of\s+([A-Za-z][A-Za-z0-9\s\-/]{1,40}?)\s+(?:is|refers to)\s+(.{12,})$/i,
];

function cleanSpokenForNotes(raw: string): string {
  let s = (raw || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';

  // Remove repeated verbal fillers & leading conversation crutches
  s = s
    .replace(/\b(um+|uh+|uhh+|erm+|er+|ah+|hmm+)\b[,\s]*/gi, ' ')
    .replace(/\b(you know|i mean|sort of|kind of)\b[,\s]*/gi, ' ')
    .replace(/^(?:(?:okay|ok|alright|so|well|yeah|yes|right|now|basically|actually|listen)[,\s]+)+/i, '')
    .replace(/\b(\w+)\s+\1\b/gi, '$1')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  if (!s || PHATIC_NOISE_REGEX.test(s)) return '';
  return formatMinuteProse(s, true);
}

function splitIntoCleanSentences(raw: string): string[] {
  const normalized = (raw || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  const rawParts = normalized.split(/(?<=[.!?。！？])\s+/);
  const out: string[] = [];
  for (const part of rawParts) {
    const cleaned = cleanSpokenForNotes(part);
    if (!cleaned) continue;
    const words = cleaned.split(/\s+/).filter(Boolean);
    if (words.length < 4 && !cleaned.endsWith('?')) continue;
    out.push(cleaned);
  }
  return out;
}

function extractTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w) && !/^\d+$/.test(w));
}

function tokenSimilarity(aTokens: Set<string>, bTokens: Set<string>): number {
  if (aTokens.size === 0 || bTokens.size === 0) return 0;
  let overlap = 0;
  for (const t of aTokens) {
    if (bTokens.has(t)) overlap += 1;
  }
  return overlap / Math.max(1, Math.min(aTokens.size, bTokens.size));
}

function toTitleCasePhrase(phrase: string): string {
  return phrase
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function deriveTopicHeading(sentences: string[], index: number, fallbackTitle?: string): string {
  const freq = new Map<string, number>();
  const bigramFreq = new Map<string, number>();

  for (const sentence of sentences) {
    const tokens = extractTokens(sentence);
    for (let i = 0; i < tokens.length; i++) {
      freq.set(tokens[i], (freq.get(tokens[i]) || 0) + 1);
      if (i + 1 < tokens.length) {
        const bg = `${tokens[i]} ${tokens[i + 1]}`;
        bigramFreq.set(bg, (bigramFreq.get(bg) || 0) + 1);
      }
    }
  }

  const topBigram = Array.from(bigramFreq.entries()).sort((a, b) => b[1] - a[1])[0];
  const topWords = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([w]) => w);

  if (topBigram && topBigram[1] >= 2) {
    const extra = topWords.find((w) => !topBigram[0].includes(w));
    return extra
      ? `${toTitleCasePhrase(topBigram[0])} & ${toTitleCasePhrase(extra)}`
      : toTitleCasePhrase(topBigram[0]);
  }
  if (topWords.length >= 2) {
    return `${toTitleCasePhrase(topWords[0])} & ${toTitleCasePhrase(topWords[1])}`;
  }
  if (topWords.length === 1) {
    return toTitleCasePhrase(topWords[0]);
  }
  return index === 0 && fallbackTitle ? fallbackTitle : `Topic ${index + 1}`;
}

function buildStructuredMeetingNotes(
  entries: TranscriptEntry[],
  translateToLang: string,
  translatedTexts: Record<string, string>,
  sessionTitle?: string,
): StructuredNotesModel {
  interface NoteSentence {
    text: string;
    rawOriginal: string;
    speaker: string;
    isInstructorOrHost: boolean;
    tokens: Set<string>;
    isTopicShift: boolean;
  }

  const sentences: NoteSentence[] = [];
  for (const entry of entries) {
    const sourceText = (translateToLang !== 'off' && translatedTexts[entry.id]) || entry.text;
    const roleLower = (entry.role || '').toLowerCase();
    const isInstructorOrHost =
      roleLower.includes('instructor') ||
      roleLower.includes('host') ||
      roleLower.includes('teacher') ||
      roleLower.includes('lecturer') ||
      roleLower.includes('speaker') ||
      roleLower.includes('admin');

    for (const part of splitIntoCleanSentences(sourceText)) {
      const tokens = new Set(extractTokens(part));
      // Deduplicate repeated explanations
      const duplicateIdx = sentences.findIndex(
        (existing) => tokenSimilarity(existing.tokens, tokens) >= 0.75,
      );
      if (duplicateIdx >= 0) {
        if (part.length > sentences[duplicateIdx].text.length) {
          sentences[duplicateIdx] = {
            text: part,
            rawOriginal: sourceText,
            speaker: entry.speaker || 'Participant',
            isInstructorOrHost,
            tokens,
            isTopicShift: sentences[duplicateIdx].isTopicShift,
          };
        }
        continue;
      }

      sentences.push({
        text: part,
        rawOriginal: sourceText,
        speaker: entry.speaker || 'Participant',
        isInstructorOrHost,
        tokens,
        isTopicShift: TOPIC_SHIFT_REGEX.test(sourceText.trim()),
      });
    }
  }

  if (sentences.length === 0) {
    return {
      executiveSummary: 'Structured study and meeting notes will organize automatically once substantive discussion begins.',
      topKeywords: [],
      topics: [],
      keyTerms: [],
      decisions: [],
      actionItems: [],
      openQuestions: [],
    };
  }

  // Global keyword frequency for scoring high-signal sentences and keywords
  const globalWordFreq = new Map<string, number>();
  for (const s of sentences) {
    for (const t of s.tokens) {
      globalWordFreq.set(t, (globalWordFreq.get(t) || 0) + 1);
    }
  }

  const topKeywords = Array.from(globalWordFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([w]) => toTitleCasePhrase(w));

  // Extract Key Terms / Definitions, Decisions, Action Items, and Open Questions
  const keyTerms: StructuredKeyTerm[] = [];
  const seenTerms = new Set<string>();
  const decisions: string[] = [];
  const actionItems: string[] = [];
  const openQuestions: string[] = [];

  for (const s of sentences) {
    for (const pattern of DEFINITION_PATTERNS) {
      const match = s.text.match(pattern);
      if (match && match[1] && match[2]) {
        const term = toTitleCasePhrase(match[1].replace(/^(a|an|the)\s+/i, '').trim());
        const key = term.toLowerCase();
        if (term.length >= 2 && !seenTerms.has(key) && keyTerms.length < 8) {
          seenTerms.add(key);
          keyTerms.push({
            term,
            definition: formatMinuteProse(match[2].trim(), true),
          });
        }
        break;
      }
    }

    if (DECISION_REGEX.test(s.text) && decisions.length < 6) {
      decisions.push(s.text);
    }
    if (ACTION_REGEX.test(s.text) && actionItems.length < 8) {
      actionItems.push(s.text);
    }
    if (/\?\s*$/.test(s.text) && !PHATIC_NOISE_REGEX.test(s.text) && openQuestions.length < 6) {
      openQuestions.push(s.text);
    }
  }

  // Segment sentences into cohesive Topic Sections (by topic-shift cues or lexical shift)
  const rawSections: NoteSentence[][] = [];
  for (const s of sentences) {
    const current = rawSections[rawSections.length - 1];
    if (!current) {
      rawSections.push([s]);
      continue;
    }
    const currentTokens = new Set<string>();
    for (const item of current) {
      item.tokens.forEach((t) => currentTokens.add(t));
    }
    const sim = tokenSimilarity(currentTokens, s.tokens);
    const shouldStartNewTopic =
      (s.isTopicShift && current.length >= 2) ||
      (current.length >= 4 && sim < 0.12) ||
      current.length >= 6;

    if (shouldStartNewTopic) {
      rawSections.push([s]);
    } else {
      current.push(s);
    }
  }

  const topics: StructuredNoteTopic[] = rawSections.map((sec, idx) => {
    // Rank sentences inside this topic to keep the crispest takeaways (max 5 per topic)
    const scored = sec.map((item, pos) => {
      let score = item.isInstructorOrHost ? 2.5 : 1;
      item.tokens.forEach((t) => {
        score += Math.min(3, globalWordFreq.get(t) || 0) * 0.4;
      });
      if (pos === 0) score += 1.2;
      if (item.text.length >= 45 && item.text.length <= 240) score += 1.5;
      return { item, pos, score };
    });
    const kept = scored
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .sort((a, b) => a.pos - b.pos)
      .map((x) => x.item.text);

    return {
      heading: deriveTopicHeading(kept, idx, sessionTitle),
      bullets: kept,
    };
  });

  // Synthesize a genuine 2-3 sentence Executive Summary from the highest-signal sentences
  const summaryCandidates = sentences
    .map((s, idx) => {
      let score = s.isInstructorOrHost ? 3 : 1;
      s.tokens.forEach((t) => {
        score += Math.min(4, globalWordFreq.get(t) || 0) * 0.5;
      });
      if (idx === 0 || idx === sentences.length - 1) score += 1.5;
      if (s.text.endsWith('?')) score -= 2;
      if (s.text.length >= 40 && s.text.length <= 220) score += 2;
      return { text: s.text, idx, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(3, sentences.length))
    .sort((a, b) => a.idx - b.idx)
    .map((x) => x.text);

  const executiveSummary = summaryCandidates.join(' ');

  return {
    executiveSummary,
    topKeywords,
    topics,
    keyTerms,
    decisions,
    actionItems,
    openQuestions,
  };
}

function parseAiStructuredNotes(rawText: string, fallback: StructuredNotesModel): StructuredNotesModel | null {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return null;

  // 1. Try parsing structured JSON (including fenced ```json blocks)
  const jsonMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonCandidate = (jsonMatch ? jsonMatch[1] : trimmed).trim();
  if (jsonCandidate.startsWith('{') && jsonCandidate.endsWith('}')) {
    try {
      const parsed = JSON.parse(jsonCandidate) as Partial<StructuredNotesModel>;
      if (parsed && typeof parsed === 'object') {
        const topics = Array.isArray(parsed.topics)
          ? parsed.topics
              .filter((t) => t && typeof t.heading === 'string' && Array.isArray(t.bullets))
              .map((t) => ({
                heading: t.heading.trim(),
                bullets: t.bullets.map((b) => String(b).trim()).filter(Boolean),
              }))
              .filter((t) => t.heading && t.bullets.length > 0)
          : [];
        const keyTerms = Array.isArray(parsed.keyTerms)
          ? parsed.keyTerms
              .filter((k) => k && typeof k.term === 'string' && typeof k.definition === 'string')
              .map((k) => ({ term: k.term.trim(), definition: k.definition.trim() }))
              .filter((k) => k.term && k.definition)
          : [];
        return {
          executiveSummary:
            typeof parsed.executiveSummary === 'string' && parsed.executiveSummary.trim()
              ? parsed.executiveSummary.trim()
              : fallback.executiveSummary,
          topKeywords: Array.isArray(parsed.topKeywords)
            ? parsed.topKeywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 8)
            : fallback.topKeywords,
          topics: topics.length > 0 ? topics : fallback.topics,
          keyTerms,
          decisions: Array.isArray(parsed.decisions)
            ? parsed.decisions.map((d) => String(d).trim()).filter(Boolean)
            : [],
          actionItems: Array.isArray(parsed.actionItems)
            ? parsed.actionItems.map((a) => String(a).trim()).filter(Boolean)
            : [],
          openQuestions: Array.isArray(parsed.openQuestions)
            ? parsed.openQuestions.map((q) => String(q).trim()).filter(Boolean)
            : [],
        };
      }
    } catch {
      /* fall through to markdown section parser */
    }
  }

  // 2. Fallback: parse markdown/plain-text headings into StructuredNotesModel so raw **asterisks** never dump on screen
  const cleanLine = (line: string) =>
    line
      .replace(/^#+\s*/, '')
      .replace(/^\s*[-*•]\s*(\[\s?[xX]?\s?\]\s*)?/, '')
      .replace(/^\s*\d+[.)]\s*/, '')
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/__(.*?)__/g, '$1')
      .trim();

  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const summaryLines: string[] = [];
  const topics: StructuredNoteTopic[] = [];
  const keyTerms: StructuredKeyTerm[] = [];
  const decisions: string[] = [];
  const actionItems: string[] = [];
  const openQuestions: string[] = [];

  let section: 'summary' | 'topics' | 'terms' | 'decisions' | 'actions' | 'questions' = 'summary';
  let currentTopic: StructuredNoteTopic | null = null;

  for (const rawLine of lines) {
    const cleaned = cleanLine(rawLine);
    if (!cleaned) continue;
    const upper = cleaned.toUpperCase();
    const isHeading = /^#{1,4}\s/.test(rawLine) || /^[A-Z][A-Z\s&/-]{3,42}:?$/.test(cleaned);

    if (isHeading) {
      if (upper.includes('SUMMARY') || upper.includes('OVERVIEW')) {
        section = 'summary';
        continue;
      }
      if (upper.includes('TERM') || upper.includes('CONCEPT') || upper.includes('DEFINITION')) {
        section = 'terms';
        continue;
      }
      if (upper.includes('DECISION') || upper.includes('AGREEMENT')) {
        section = 'decisions';
        continue;
      }
      if (upper.includes('ACTION') || upper.includes('NEXT STEP') || upper.includes('HOMEWORK')) {
        section = 'actions';
        continue;
      }
      if (upper.includes('QUESTION')) {
        section = 'questions';
        continue;
      }
      if (upper.includes('TOPIC') || upper.includes('TAKEAWAY') || upper.includes('NOTE')) {
        section = 'topics';
        currentTopic = null;
        continue;
      }
      // Sub-topic heading
      section = 'topics';
      currentTopic = { heading: cleaned.replace(/:$/, ''), bullets: [] };
      topics.push(currentTopic);
      continue;
    }

    if (section === 'summary') {
      summaryLines.push(cleaned);
    } else if (section === 'terms') {
      const colonIdx = cleaned.indexOf(':');
      if (colonIdx > 1 && colonIdx < 50) {
        keyTerms.push({
          term: cleaned.slice(0, colonIdx).trim(),
          definition: cleaned.slice(colonIdx + 1).trim(),
        });
      }
    } else if (section === 'decisions') {
      decisions.push(cleaned);
    } else if (section === 'actions') {
      actionItems.push(cleaned);
    } else if (section === 'questions') {
      openQuestions.push(cleaned);
    } else {
      if (!currentTopic) {
        currentTopic = { heading: 'Key Notes', bullets: [] };
        topics.push(currentTopic);
      }
      currentTopic.bullets.push(cleaned);
    }
  }

  return {
    executiveSummary: summaryLines.join(' ') || fallback.executiveSummary,
    topKeywords: fallback.topKeywords,
    topics: topics.filter((t) => t.bullets.length > 0).length > 0
      ? topics.filter((t) => t.bullets.length > 0)
      : fallback.topics,
    keyTerms: keyTerms.length > 0 ? keyTerms : fallback.keyTerms,
    decisions,
    actionItems,
    openQuestions,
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
  const [aiStructuredNotes, setAiStructuredNotes] = useState<StructuredNotesModel | null>(null);
  const [isRefiningNotes, setIsRefiningNotes] = useState<boolean>(false);
  const [aiRefineError, setAiRefineError] = useState<string | null>(null);
  const [checkedActions, setCheckedActions] = useState<Record<number, boolean>>({});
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

  const liveStructuredNotes = useMemo(
    () => buildStructuredMeetingNotes(allEntries, translateToLang, translatedTexts, sessionTitle),
    [allEntries, translateToLang, translatedTexts, sessionTitle]
  );
  const activeStructuredNotes = aiStructuredNotes || liveStructuredNotes;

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
    const notes = activeStructuredNotes;
    const lines: string[] = [
      'STRUCTURED STUDY & MEETING NOTES',
      '========================================================================',
      `Session Title : ${title}`,
      `Date          : ${formattedSessionDate}`,
      `Commenced     : ${commencedTimestamp}`,
      `Speakers      : ${recordedSpeakers.join('; ') || speakerName}`,
      ...(notes.topKeywords.length > 0 ? [`Topics        : ${notes.topKeywords.join(', ')}`] : []),
      '',
      'EXECUTIVE SUMMARY',
      notes.executiveSummary,
    ];

    if (notes.topics.length > 0) {
      lines.push('', 'ORGANISED TOPIC NOTES');
      notes.topics.forEach((topic, idx) => {
        lines.push('', `${idx + 1}. ${topic.heading}`);
        topic.bullets.forEach((bullet) => {
          lines.push(`   • ${bullet}`);
        });
      });
    }

    if (notes.keyTerms.length > 0) {
      lines.push('', 'KEY CONCEPTS & DEFINITIONS');
      notes.keyTerms.forEach((kt) => {
        lines.push(`- ${kt.term}: ${kt.definition}`);
      });
    }

    if (notes.decisions.length > 0) {
      lines.push('', 'DECISIONS & AGREEMENTS', ...notes.decisions.map((d) => `- ${d}`));
    }
    if (notes.actionItems.length > 0) {
      lines.push('', 'ACTION ITEMS & NEXT STEPS', ...notes.actionItems.map((a) => `- [ ] ${a}`));
    }
    if (notes.openQuestions.length > 0) {
      lines.push('', 'OPEN QUESTIONS', ...notes.openQuestions.map((q) => `- ${q}`));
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
        .map(
          (e) =>
            `[${e.timestamp}] ${e.speaker} (${formatRoleTitle(e.role)}): ${
              (translateToLang !== 'off' && translatedTexts[e.id]) || e.text
            }`,
        )
        .join('\n');

      const prompt = [
        `Turn this raw live classroom/meeting transcript into clean, genuinely structured study & meeting notes — NOT a copy of the transcript.`,
        `Strip all filler words, greetings, mic checks, and repetitions. Synthesize ideas into clear topic sections with concise bullet takeaways.`,
        translationLabel
          ? `Write all note content in ${translationLabel}.`
          : `Use the primary language of the session.`,
        `Respond ONLY with valid JSON matching this exact schema:`,
        `{"executiveSummary":"2-3 sentence overview of what was taught or decided","topKeywords":["Topic1","Topic2"],"topics":[{"heading":"Clear Topic Heading","bullets":["Concise takeaway 1","Concise takeaway 2"]}],"keyTerms":[{"term":"Term","definition":"Clear definition"}],"decisions":["Decision 1"],"actionItems":["Action item 1"],"openQuestions":["Question 1"]}`,
        '',
        `Session: ${sessionTitle || 'Live Session'}`,
        `Transcript:`,
        transcriptText.slice(0, 14000),
      ].join('\n');

      const response = await centralApiClient('/api/gemini/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          contents: prompt,
          model: 'gemini-2.5-flash',
        }),
      });
      if (!response.ok) {
        const errPayload = await response.json().catch(() => ({}));
        throw new Error(
          String(
            (errPayload as { error?: string; message?: string }).error ||
              (errPayload as { message?: string }).message ||
              `AI service returned HTTP ${response.status}`,
          ),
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
      const parsed = parseAiStructuredNotes(generated, liveStructuredNotes);
      if (!parsed) {
        throw new Error('Could not parse structured notes from the AI response.');
      }
      setAiStructuredNotes(parsed);
    } catch (err) {
      setAiRefineError(
        err instanceof Error
          ? `${err.message} Showing instant structured notes below.`
          : 'AI enhancement unavailable right now. Showing instant structured notes below.',
      );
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
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-300">
                    {aiStructuredNotes ? 'AI-Refined Study & Meeting Notes' : 'Auto-Organised Study & Meeting Notes'}
                  </span>
                  {aiStructuredNotes && (
                    <button
                      type="button"
                      onClick={() => setAiStructuredNotes(null)}
                      className="text-[10.5px] text-slate-400 hover:text-slate-200 underline cursor-pointer"
                    >
                      Use live outline
                    </button>
                  )}
                </div>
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
                  <span>
                    {isRefiningNotes
                      ? 'Structuring...'
                      : aiStructuredNotes
                        ? 'Refresh AI Notes'
                        : 'Enhance Notes'}
                  </span>
                </button>
              </div>

              {aiRefineError && (
                <div className="p-2 bg-amber-500/10 border border-amber-500/25 rounded-lg text-[11px] text-amber-300">
                  {aiRefineError}
                </div>
              )}

              {allEntries.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">
                  Structured notes will automatically distill key topics, concepts, decisions, and action items as speakers talk.
                </p>
              ) : (
                <div className="space-y-4 text-[12px] text-slate-200">
                  {/* 1. Executive Summary + Key Topics */}
                  <section className="rounded-xl bg-slate-900/75 border border-slate-800 p-3 space-y-2">
                    <h6 className="text-[10.5px] font-bold uppercase tracking-wider text-indigo-400">
                      Executive Summary
                    </h6>
                    <p className="text-slate-200 leading-relaxed select-text">
                      {activeStructuredNotes.executiveSummary}
                    </p>
                    {activeStructuredNotes.topKeywords.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {activeStructuredNotes.topKeywords.map((kw) => (
                          <span
                            key={kw}
                            className="px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-500/30 text-indigo-200 text-[10px] font-semibold"
                          >
                            {kw}
                          </span>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* 2. Topic-by-Topic Organised Notes */}
                  {activeStructuredNotes.topics.length > 0 && (
                    <section className="space-y-2.5">
                      <h6 className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                        Structured Notes by Topic
                      </h6>
                      <div className="space-y-2.5">
                        {activeStructuredNotes.topics.map((topic, idx) => (
                          <div
                            key={`${topic.heading}-${idx}`}
                            className="rounded-xl bg-slate-900/60 border border-slate-800/90 p-3 space-y-2 select-text"
                          >
                            <div className="flex items-center gap-2">
                              <span className="w-5 h-5 rounded-md bg-indigo-600/25 border border-indigo-500/40 text-indigo-300 text-[10px] font-bold flex items-center justify-center shrink-0">
                                {idx + 1}
                              </span>
                              <h6 className="text-xs font-bold text-white leading-snug">
                                {topic.heading}
                              </h6>
                            </div>
                            <ul className="space-y-1.5 pl-4 list-disc text-slate-200/95">
                              {topic.bullets.map((bullet, bIdx) => (
                                <li key={bIdx} className="leading-relaxed">
                                  {bullet}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* 3. Key Concepts & Definitions */}
                  {activeStructuredNotes.keyTerms.length > 0 && (
                    <section className="space-y-2">
                      <h6 className="text-[10.5px] font-bold uppercase tracking-wider text-cyan-400">
                        Key Concepts &amp; Definitions
                      </h6>
                      <dl className="space-y-1.5">
                        {activeStructuredNotes.keyTerms.map((item, idx) => (
                          <div
                            key={`${item.term}-${idx}`}
                            className="rounded-lg bg-cyan-950/25 border border-cyan-500/20 px-3 py-2 select-text"
                          >
                            <dt className="text-xs font-bold text-cyan-200">{item.term}</dt>
                            <dd className="text-slate-300 leading-snug mt-0.5">{item.definition}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  )}

                  {/* 4. Decisions & Agreements */}
                  {activeStructuredNotes.decisions.length > 0 && (
                    <section className="rounded-xl bg-emerald-950/20 border border-emerald-500/25 p-3 space-y-1.5">
                      <h6 className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-400">
                        Decisions &amp; Agreements
                      </h6>
                      <ul className="space-y-1.5 list-disc pl-4 text-slate-200">
                        {activeStructuredNotes.decisions.map((item, idx) => (
                          <li key={idx} className="leading-snug select-text">
                            {item}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {/* 5. Action Items Checklist */}
                  {activeStructuredNotes.actionItems.length > 0 && (
                    <section className="rounded-xl bg-amber-950/20 border border-amber-500/25 p-3 space-y-2">
                      <h6 className="text-[10.5px] font-bold uppercase tracking-wider text-amber-400">
                        Action Items &amp; Next Steps
                      </h6>
                      <ul className="space-y-1.5 text-slate-200">
                        {activeStructuredNotes.actionItems.map((item, idx) => {
                          const done = Boolean(checkedActions[idx]);
                          return (
                            <li key={idx} className="flex items-start gap-2 select-text">
                              <input
                                type="checkbox"
                                checked={done}
                                onChange={() =>
                                  setCheckedActions((prev) => ({ ...prev, [idx]: !prev[idx] }))
                                }
                                className="mt-1 rounded border-amber-500/50 bg-slate-950 text-amber-500 focus:ring-0 cursor-pointer"
                              />
                              <span className={`leading-snug ${done ? 'line-through text-slate-500' : ''}`}>
                                {item}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  )}

                  {/* 6. Open Questions */}
                  {activeStructuredNotes.openQuestions.length > 0 && (
                    <section className="rounded-xl bg-sky-950/20 border border-sky-500/25 p-3 space-y-1.5">
                      <h6 className="text-[10.5px] font-bold uppercase tracking-wider text-sky-400">
                        Open Questions
                      </h6>
                      <ul className="space-y-1.5 list-disc pl-4 text-slate-200">
                        {activeStructuredNotes.openQuestions.map((item, idx) => (
                          <li key={idx} className="leading-snug select-text">
                            {item}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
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
