"use client";

import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, ArrowUp, BookOpen, Check, Copy, Mic, Pencil, RotateCcw, Settings2, Square, WandSparkles, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";

import { useMotionEnabled } from "@/components/motion/use-motion-enabled";
import { ACCOUNT_PREFERENCES_EVENT, readAppearanceMarker } from "@/lib/account/appearance";
import { ACCOUNT_SESSION_STORAGE } from "@/lib/account/client";
import { getAssistantContext } from "@/lib/help/assistant-context";
import { DASHBOARD_HELP_PATH, HELP_QUESTION_LIMIT } from "@/lib/help/contract";
import { replyToText } from "@/lib/help/dialogue";
import type { DashboardRole } from "@/types/dashboard";
import { AssistantCharacter, type CharacterState } from "./assistant-character";
import { AssistantDialogue, FullResponse } from "./assistant-dialogue";
import { AssistantDoodles } from "./assistant-doodles";
import { useAssistantConversation } from "./use-assistant-conversation";
import { useAssistantViewport } from "./use-assistant-viewport";
import { useAssistantVoice } from "./use-assistant-voice";
import styles from "./assistant-scene.module.css";

type Speed = "slow" | "natural" | "fast" | "instant";
const SPEED_KEY = "pgsms-guide-reading-speed";

export function AssistantScene({ role, open, onOpenChange }: {
  role: DashboardRole;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const pathname = usePathname();
  const context = getAssistantContext(role, pathname);
  const { conversation, submit, cancel, reset, busy } = useAssistantConversation();
  const { viewport, visible, reducedMotion } = useAssistantViewport(open);
  const motionEnabled = useMotionEnabled();
  const motion = motionEnabled && !reducedMotion;
  const [draft, setDraft] = useState("");
  const [speed, setSpeed] = useState<Speed>("natural");
  const [talking, setTalking] = useState(false);
  const [entering, setEntering] = useState(false);
  const [reading, setReading] = useState(false);
  const [settings, setSettings] = useState(false);
  const [voiceConsent, setVoiceConsent] = useState(false);
  const [voiceAllowed, setVoiceAllowed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyNotice, setCopyNotice] = useState("");
  const textarea = useRef<HTMLTextAreaElement>(null);
  const readingHeading = useRef<HTMLHeadingElement>(null);
  const settingsHeading = useRef<HTMLHeadingElement>(null);
  const readTrigger = useRef<HTMLButtonElement>(null);
  const settingsTrigger = useRef<HTMLButtonElement>(null);
  const previousPath = useRef(pathname);
  const { supported: voiceSupported, phase: voicePhase, notice: voiceNotice, interim,
    start: startVoice, stop: stopVoice, abort: abortVoice } = useAssistantVoice((text) => {
    setDraft((previous) => `${previous}${previous ? " " : ""}${text}`.slice(0, HELP_QUESTION_LIMIT));
  });

  const close = useCallback(() => { onOpenChange(false); }, [onOpenChange]);
  const clearConversation = useCallback(() => {
    reset();
    abortVoice();
    setDraft("");
    setReading(false);
    setTalking(false);
    setCopyNotice("");
  }, [reset, abortVoice, setDraft, setReading]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SPEED_KEY);
      if (saved === "slow" || saved === "natural" || saved === "fast" || saved === "instant") setSpeed(saved);
    } catch { /* Reading preferences still work for this visit. */ }
  }, []);

  useEffect(() => {
    if (open) {
      setEntering(true);
      const timer = setTimeout(() => setEntering(false), motion ? 650 : 0);
      return () => clearTimeout(timer);
    }
    cancel();
    abortVoice();
    setSettings(false);
    setVoiceConsent(false);
  }, [open, motion, cancel, abortVoice]);

  useEffect(() => {
    if (!visible) abortVoice();
  }, [visible, abortVoice]);

  useEffect(() => {
    let marker = readAppearanceMarker(document.cookie);
    const clearSession = () => {
      marker = readAppearanceMarker(document.cookie);
      clearConversation();
      setVoiceAllowed(false);
      close();
    };
    const checkSession = () => {
      if (readAppearanceMarker(document.cookie) !== marker) clearSession();
    };
    const storage = (event: StorageEvent) => {
      if (event.key === ACCOUNT_SESSION_STORAGE || event.key === null) clearSession();
    };
    window.addEventListener("storage", storage);
    window.addEventListener("pageshow", checkSession);
    window.addEventListener(ACCOUNT_PREFERENCES_EVENT, checkSession);
    document.addEventListener("visibilitychange", checkSession);
    return () => {
      window.removeEventListener("storage", storage);
      window.removeEventListener("pageshow", checkSession);
      window.removeEventListener(ACCOUNT_PREFERENCES_EVENT, checkSession);
      document.removeEventListener("visibilitychange", checkSession);
    };
  }, [clearConversation, close]);

  useEffect(() => {
    if (previousPath.current !== pathname) {
      previousPath.current = pathname;
      close();
    }
  }, [pathname, close]);

  useEffect(() => {
    if (conversation.sessionExpired) {
      setDraft("");
      abortVoice();
    }
  }, [conversation.sessionExpired, abortVoice]);

  useEffect(() => {
    if (reading && open) readingHeading.current?.focus();
    if (settings && open) settingsHeading.current?.focus();
  }, [reading, settings, open]);

  useEffect(() => {
    if (!open || !textarea.current) return;
    const input = textarea.current;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 128)}px`;
  }, [draft, open]);

  async function send(event?: FormEvent, question = draft, retry = false) {
    event?.preventDefault();
    if (busy || question.trim().length < 2 || conversation.sessionExpired) return;
    abortVoice();
    setReading(false);
    setSettings(false);
    setCopied(false);
    setCopyNotice("");
    setDraft("");
    await submit(question, retry);
  }

  function changeSpeed(value: Speed) {
    setSpeed(value);
    try { localStorage.setItem(SPEED_KEY, value); } catch { /* No transcript is stored. */ }
  }

  function editQuestion() {
    setDraft(conversation.lastQuestion);
    setReading(false);
    requestAnimationFrame(() => textarea.current?.focus());
  }

  async function copy() {
    if (!conversation.reply) return;
    try {
      await navigator.clipboard.writeText(replyToText(conversation.reply));
      setCopied(true);
      setCopyNotice("Response copied.");
    } catch {
      setCopyNotice("Copy is unavailable. Open the full response to select and copy the text.");
    }
  }

  function leaveReading() {
    setReading(false);
    requestAnimationFrame(() => readTrigger.current?.focus());
  }

  function leaveSettings() {
    setSettings(false);
    requestAnimationFrame(() => settingsTrigger.current?.focus());
  }

  const greeting = conversation.phase === "thinking"
    ? "Let me find the right guidance for you…"
    : conversation.phase === "error" && !conversation.reply
      ? "I couldn’t finish that just now. We can try again, or explore the Help Center together."
      : context.greeting;
  let characterState: CharacterState = !open ? "farewell"
    : entering ? "entrance"
      : voicePhase !== "off" ? "listening"
        : conversation.phase === "thinking" ? "searching"
          : talking ? "talking"
            : conversation.phase === "error" ? "error"
              : conversation.reply?.kind === "related" ? (conversation.reply.reason === "unsupported" ? "confused" : "warning")
                : conversation.reply ? "waiting"
                  : draft ? "reading" : "greeting";
  if (reading) characterState = "waiting";

  const style = viewport ? {
    "--assistant-viewport-height": `${viewport.height}px`,
    "--assistant-viewport-top": `${viewport.top}px`,
  } as CSSProperties : undefined;

  return (
    <Dialog.Portal>
      <Dialog.Overlay className={styles.backdrop} data-motion={motion && visible ? "on" : "off"} />
      <Dialog.Content
        className={styles.viewport}
        style={style}
        data-assistant-scene=""
        data-motion={motion && visible ? "on" : "off"}
        data-character-state={characterState}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (reading) readingHeading.current?.focus();
          else textarea.current?.focus({ preventScroll: true });
        }}
        onEscapeKeyDown={(event) => {
          if (voicePhase !== "off") { event.preventDefault(); abortVoice(); }
          else if (voiceConsent) { event.preventDefault(); setVoiceConsent(false); }
          else if (settings) { event.preventDefault(); leaveSettings(); }
          else if (reading) { event.preventDefault(); leaveReading(); }
        }}
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <Dialog.Title className="sr-only">Workspace guide</Dialog.Title>
        <Dialog.Description className="sr-only">
          Ask about PGSMS workflows. Read the illustrated dialogue at your pace, or open the full response. Escape closes this guide.
        </Dialog.Description>
        <div className={styles.scene}>
          <AssistantDoodles className={styles.doodles} />
          <header className={styles.toolbar}>
            <span className={styles.context}><span className={styles.contextDot} />{context.label}</span>
            <div className={styles.tools}>
              <button type="button" className={styles.iconButton} aria-label="Start a new conversation" title="New conversation" onClick={() => { clearConversation(); textarea.current?.focus(); }}><RotateCcw size={18} /></button>
              <button ref={settingsTrigger} type="button" className={styles.iconButton} aria-label="Dialogue preferences" title="Dialogue preferences" aria-expanded={settings} onClick={() => { setReading(false); setSettings(!settings); }}><Settings2 size={19} /></button>
              <Dialog.Close className={styles.closeButton} aria-label="Close workspace guide" title="Close"><X size={21} /></Dialog.Close>
            </div>
          </header>

          {settings ? (
            <section className={styles.readingPanel} aria-label="Dialogue preferences">
              <div className={styles.panelHeader}>
                <h2 ref={settingsHeading} tabIndex={-1}>Make yourself comfortable</h2>
                <button type="button" className={styles.iconButton} aria-label="Back to dialogue" onClick={leaveSettings}><X size={20} /></button>
              </div>
              <div className={styles.preferences}>
                <p>Choose how quickly the words appear. You decide when to turn each page.</p>
                <label htmlFor="assistant-reading-speed">Reading speed</label>
                <select id="assistant-reading-speed" value={speed} onChange={(event) => changeSpeed(event.target.value as Speed)}>
                  <option value="slow">Unhurried</option><option value="natural">Natural</option><option value="fast">Quick</option><option value="instant">Instant — no text animation</option>
                </select>
                <p className={styles.smallText}>Your PGSMS animation setting and device reduced-motion preference also apply here.</p>
                <p className={styles.smallText}>Conversations stay in this page’s memory and clear when you leave or switch accounts. Only your reading speed is remembered.</p>
              </div>
            </section>
          ) : reading && conversation.reply ? (
            <section className={styles.readingPanel} aria-label="Complete response">
              <div className={styles.panelHeader}>
                <h2 ref={readingHeading} tabIndex={-1}>The full picture</h2>
                <button type="button" className={styles.textButton} onClick={leaveReading}><ArrowLeft size={16} />Back to dialogue</button>
              </div>
              <div className={styles.readingContent}><FullResponse reply={conversation.reply} onNavigate={close} /></div>
            </section>
          ) : null}
            <div className={styles.stage} hidden={settings || reading && Boolean(conversation.reply)}>
              <div className={styles.character}>
                <AssistantCharacter state={characterState} active={open && visible && motion} />
              </div>
              <div className={styles.dialogue}>
                <AssistantDialogue
                  reply={conversation.reply} greeting={greeting} busy={busy} motion={motion}
                  active={open && visible && !reading && !settings} speed={speed} onTalkingChange={setTalking}
                  onReadFull={() => setReading(true)} onNavigate={close}
                />
              </div>
            </div>

          <div className={styles.bottom}>
            {!conversation.lastQuestion && !settings && !reading && (
              <div className={styles.suggestions} aria-label="Suggested questions">
                {context.suggestions.map((suggestion) => (
                  <button key={suggestion.question} type="button" onClick={() => { setDraft(suggestion.question); textarea.current?.focus(); }}>
                    <WandSparkles size={14} aria-hidden="true" />{suggestion.label}
                  </button>
                ))}
              </div>
            )}
            {conversation.lastQuestion && (
              <div className={styles.responseTools}>
                <span className={styles.lastQuestion} title={conversation.lastQuestion}>{conversation.lastQuestion}</span>
                <button type="button" className={styles.iconButton} aria-label="Edit last question" title="Edit last question" disabled={busy} onClick={editQuestion}><Pencil size={16} /></button>
                <button type="button" className={styles.iconButton} aria-label="Retry last question" title="Try again" disabled={busy} onClick={() => void send(undefined, conversation.lastQuestion, true)}><RotateCcw size={16} /></button>
                {conversation.reply && <>
                  <button ref={readTrigger} type="button" className={styles.iconButton} aria-label="Read complete response" title="Read complete response" aria-expanded={reading} onClick={() => { setSettings(false); setReading(!reading); }}><BookOpen size={18} /></button>
                  <button type="button" className={styles.iconButton} aria-label="Copy response" title="Copy response" onClick={() => void copy()}>{copied ? <Check size={17} /> : <Copy size={17} />}</button>
                </>}
              </div>
            )}
            {conversation.notice && <p className={styles.notice} role="status">{conversation.notice}{conversation.sessionExpired && <> <Link href="/login" onNavigate={close}>Sign in</Link></>}</p>}
            <span className="sr-only" role="status">{copyNotice}</span>
            <form className={styles.composer} onSubmit={(event) => void send(event)} aria-label="Ask for guidance">
              <label htmlFor="help-question" className="sr-only">Your question</label>
              <textarea
                id="help-question" ref={textarea} rows={1} maxLength={HELP_QUESTION_LIMIT}
                value={draft} onChange={(event) => setDraft(event.target.value)}
                placeholder="How can I help you today?" disabled={conversation.sessionExpired}
                aria-describedby="assistant-privacy"
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void send();
                  }
                }}
              />
              <div className={styles.composerFooter}>
                <Link href={DASHBOARD_HELP_PATH} prefetch={false} onNavigate={close} className={styles.helpLink}><BookOpen size={16} />Help Center</Link>
                <span className={styles.inputHint}>{draft.length > 240 ? `${draft.length}/${HELP_QUESTION_LIMIT}` : "Shift + Enter for a new line"}</span>
                {voiceSupported && <button type="button" className={styles.iconButton} disabled={busy || conversation.sessionExpired}
                  aria-label={voicePhase === "off" ? "Use voice input" : "Stop voice input"} aria-pressed={voicePhase !== "off"}
                  onClick={() => { if (voicePhase !== "off") stopVoice(); else if (voiceAllowed) startVoice(); else setVoiceConsent(true); }}>
                  {voicePhase === "off" ? <Mic size={19} /> : <Square size={17} />}
                </button>}
                {busy ? <button type="button" className={styles.sendButton} aria-label="Stop response" onClick={cancel}><Square size={17} fill="currentColor" /></button>
                  : <button type="submit" className={styles.sendButton} aria-label="Send question" disabled={draft.trim().length < 2 || conversation.sessionExpired}><ArrowUp size={21} /></button>}
              </div>
              {voiceConsent && <div className={styles.voiceConsent}>
                <p>Your browser may send audio to its speech service. Use voice only for general PGSMS questions. Review the text before sending.</p>
                <div><button type="button" className={styles.textButton} onClick={() => { setVoiceAllowed(true); setVoiceConsent(false); startVoice(); }}>Start voice input</button>
                  <button type="button" className={styles.textButton} onClick={() => setVoiceConsent(false)}>Cancel</button></div>
              </div>}
              {(voicePhase !== "off" || voiceNotice) && <p className={styles.voiceStatus} role="status">
                {voicePhase === "starting" ? "Waiting for microphone permission…" : voicePhase === "listening" ? `Listening… ${interim}` : voiceNotice}
              </p>}
            </form>
            <p id="assistant-privacy" className={styles.privacy}>Guidance from PGSMS Help. Keep personal and research details out of your questions.</p>
          </div>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  );
}
