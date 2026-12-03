"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type RecognitionResultEvent = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; [index: number]: { transcript: string } }>;
};
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

export function useAssistantVoice(onTranscript: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [phase, setPhase] = useState<"off" | "starting" | "listening">("off");
  const [notice, setNotice] = useState("");
  const [interim, setInterim] = useState("");
  const recognition = useRef<Recognition | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const abort = useCallback(() => {
    const current = recognition.current;
    recognition.current = null;
    if (timer.current) clearTimeout(timer.current);
    if (current) {
      current.onstart = null;
      current.onend = null;
      current.onerror = null;
      current.onresult = null;
      current.abort();
    }
    setPhase("off");
    setInterim("");
  }, []);

  useEffect(() => {
    const speechWindow = window as SpeechWindow;
    setSupported(process.env.NEXT_PUBLIC_PGSMS_HELP_VOICE_ENABLED === "true" && Boolean(speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition));
    return abort;
  }, [abort]);

  function start() {
    if (recognition.current) return;
    const speechWindow = window as SpeechWindow;
    const Constructor = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Constructor) return;
    const instance = new Constructor();
    recognition.current = instance;
    instance.lang = document.documentElement.lang || "en";
    instance.continuous = false;
    instance.interimResults = true;
    setNotice("");
    setInterim("");
    setPhase("starting");
    instance.onstart = () => { if (recognition.current === instance) setPhase("listening"); };
    instance.onresult = (event) => {
      if (recognition.current !== instance) return;
      const results = Array.from(event.results).slice(event.resultIndex);
      const final = results.filter((result) => result.isFinal).map((result) => result[0].transcript).join(" ").trim();
      setInterim(results.filter((result) => !result.isFinal).map((result) => result[0].transcript).join(" ").slice(0, 300));
      if (final) onTranscript(final);
    };
    instance.onerror = (event) => {
      if (recognition.current !== instance) return;
      const message = event.error === "not-allowed" || event.error === "service-not-allowed"
        ? "Microphone permission was declined. You can type your question instead."
        : event.error === "no-speech"
          ? "I didn’t catch any speech. Try again or type your question."
          : event.error === "audio-capture"
            ? "No microphone is available. You can type your question instead."
            : "Voice input is unavailable. Try again or type your question.";
      if (event.error !== "aborted") setNotice(message);
      abort();
    };
    instance.onend = () => {
      if (recognition.current !== instance) return;
      recognition.current = null;
      if (timer.current) clearTimeout(timer.current);
      setPhase("off");
      setInterim("");
    };
    try {
      instance.start();
      timer.current = setTimeout(() => {
        abort();
        setNotice("Voice input stopped after one minute. Review your question before sending.");
      }, 60_000);
    } catch {
      abort();
      setNotice("Voice input couldn’t start. Check microphone access or type your question.");
    }
  }

  function stop() {
    try { recognition.current?.stop(); } catch { abort(); }
  }

  return { supported, phase, notice, interim, start, stop, abort };
}
