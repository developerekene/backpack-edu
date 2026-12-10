/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useState, useEffect, useRef } from "react";
import { Mic, Loader2 } from "lucide-react";
import { transcribeLiveRoomAudio } from "../../lib/webrtcSignaling";

interface SpeechToTextButtonProps {
  onTranscript: (transcript: string) => void;
  title?: string;
  className?: string;
  iconClassName?: string;
}

const getSpeechRecognition = () => {
  if (typeof window === "undefined") return null;
  const SpeechRecognition =
    (window as any).SpeechRecognition ||
    (window as any).webkitSpeechRecognition;
  return SpeechRecognition ? new SpeechRecognition() : null;
};

const pickCrossBrowserAudioMime = (): string => {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/mp4",
  ];
  for (const mime of candidates) {
    try {
      if (typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      /* ignore */
    }
  }
  return "";
};

export const SpeechToTextButton: React.FC<SpeechToTextButtonProps> = ({
  onTranscript,
  title = "Speak to text (Speech Recognition)",
  className = "",
  iconClassName = "w-3.5 h-3.5",
}) => {
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const releaseRecorderStream = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          /* ignore */
        }
      });
      mediaStreamRef.current = null;
    }
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors if already stopped
      }
      recognitionRef.current = null;
      setIsListening(false);
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        releaseRecorderStream();
        setIsListening(false);
      }
    }
  };

  const startRecorderTranscription = async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function" ||
      typeof MediaRecorder === "undefined"
    ) {
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      chunksRef.current = [];
      const mimeType = pickCrossBrowserAudioMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        setIsListening(false);
        releaseRecorderStream();
        const audioBlob = new Blob(chunksRef.current, {
          type: mimeType || recorder.mimeType || "audio/webm",
        });
        chunksRef.current = [];
        mediaRecorderRef.current = null;
        if (audioBlob.size < 400) return;

        setIsTranscribing(true);
        try {
          const result = await transcribeLiveRoomAudio("voice-input", {
            blob: audioBlob,
            senderId: "voice-input",
            speaker: "Speaker",
            role: "user",
            language: typeof navigator !== "undefined" ? navigator.language || "en-US" : "en-US",
            persist: false,
            broadcast: false,
          });
          if (result?.text && result.text.trim()) {
            onTranscript(result.text.trim());
          }
        } catch (err) {
          console.warn("Cross-browser speech transcription failed:", err);
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setIsListening(true);
    } catch (err) {
      console.warn("Microphone access failed for speech-to-text:", err);
      releaseRecorderStream();
      setIsListening(false);
    }
  };

  const toggleListening = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (isTranscribing) return;

    if (isListening) {
      stopListening();
      return;
    }

    const recognition = getSpeechRecognition();
    if (!recognition) {
      // Cross-browser path for Firefox, Safari, and mobile browsers without Web Speech API
      void startRecorderTranscription();
      return;
    }

    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = typeof navigator !== "undefined" ? navigator.language || "en-US" : "en-US";

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event: any) => {
      const transcript =
        event.results && event.results[0] && event.results[0][0]
          ? event.results[0][0].transcript
          : "";
      if (transcript && transcript.trim()) {
        onTranscript(transcript.trim());
      }
    };

    recognition.onerror = (event: any) => {
      console.warn("Speech recognition notice:", event.error);
      setIsListening(false);
      recognitionRef.current = null;
      if (event?.error === "service-not-allowed" || event?.error === "network") {
        void startRecorderTranscription();
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;

    try {
      recognition.start();
    } catch (err) {
      console.warn("Speech recognition start failed, switching to cross-browser audio capture:", err);
      recognitionRef.current = null;
      void startRecorderTranscription();
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      releaseRecorderStream();
    };
  }, []);

  return (
    <button
      type="button"
      onClick={toggleListening}
      disabled={isTranscribing}
      className={`inline-flex items-center gap-1 rounded-lg transition-all cursor-pointer ${
        isListening
          ? "bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/30 px-2 py-0.5 animate-pulse"
          : isTranscribing
            ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 px-2 py-0.5"
            : "text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 p-1"
      } ${className}`}
      title={
        isTranscribing
          ? "Transcribing speech..."
          : isListening
            ? "Listening... Click to finish speaking"
            : title
      }
      aria-label={
        isTranscribing
          ? "Transcribing speech"
          : isListening
            ? "Listening... Click to finish"
            : title
      }
    >
      {isTranscribing ? (
        <>
          <Loader2 className={`${iconClassName} animate-spin`} />
          <span className="text-[10px] font-bold tracking-tight">Transcribing...</span>
        </>
      ) : isListening ? (
        <>
          <Mic className={`${iconClassName} text-red-600 dark:text-red-400 animate-bounce`} />
          <span className="text-[10px] font-bold tracking-tight text-red-600 dark:text-red-400">
            Listening...
          </span>
        </>
      ) : (
        <Mic className={iconClassName} />
      )}
    </button>
  );
};

