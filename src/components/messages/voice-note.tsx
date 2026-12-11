"use client";

import { useEffect, useRef, useState } from "react";
import { Mic } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { MESSAGE_ATTACHMENT_FILE_LIMIT, MESSAGE_VOICE_DURATION_SECONDS } from "@/lib/messages/contract";

type VoiceNoteProps = { disabled: boolean; attach: (file: File) => void };

export function VoiceNote({ disabled, attach }: VoiceNoteProps) {
  const [open, setOpen] = useState(false);
  const pendingAttachment = useRef<File | null>(null);
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-10 shrink-0 rounded-full" disabled={disabled}
      aria-label="Voice note" title="Voice note"><Mic aria-hidden /></Button></DialogTrigger>
    <DialogContent onCloseAutoFocus={(event) => {
      const file = pendingAttachment.current;
      if (!file) return;
      pendingAttachment.current = null;
      event.preventDefault();
      attach(file);
    }}>
      <DialogHeader><DialogTitle>Voice note</DialogTitle><DialogDescription>Record and preview a voice note before attaching it.</DialogDescription></DialogHeader>
      <VoiceRecorder disabled={disabled} attach={(file) => {
        pendingAttachment.current = file;
        setOpen(false);
      }} />
    </DialogContent>
  </Dialog>;
}

function VoiceRecorder({ disabled, attach }: VoiceNoteProps) {
  const [supported, setSupported] = useState(false);
  const [recording, setRecording] = useState(false);
  const [starting, setStarting] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null);
  const [error, setError] = useState("");
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const mounted = useRef(false);
  const discard = useRef(false);
  const codec = useRef<string | undefined>(undefined);

  function release() {
    clearInterval(timer.current);
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    recorder.current = null;
  }
  useEffect(() => {
    mounted.current = true;
    if (window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === "function" && typeof MediaRecorder !== "undefined") {
      codec.current = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus"].find((type) => MediaRecorder.isTypeSupported(type));
      setSupported(Boolean(codec.current));
    }
    return () => {
      mounted.current = false;
      discard.current = true;
      if (recorder.current?.state === "recording") recorder.current.stop();
      release();
    };
  }, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  async function start() {
    if (!codec.current || starting || recorder.current || disabled) return;
    setError("");
    setStarting(true);
    discard.current = false;
    try {
      const input = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) { input.getTracks().forEach((track) => track.stop()); return; }
      stream.current = input;
      const active = new MediaRecorder(input, { mimeType: codec.current, audioBitsPerSecond: 48_000 });
      recorder.current = active;
      const chunks: Blob[] = [];
      let size = 0;
      active.ondataavailable = ({ data }) => {
        if (recorder.current !== active || discard.current) return;
        size += data.size;
        if (size > MESSAGE_ATTACHMENT_FILE_LIMIT) {
          discard.current = true;
          if (active.state === "recording") active.stop();
          if (mounted.current) setError("The recording reached the file size limit.");
        } else if (data.size) chunks.push(data);
      };
      active.onstop = () => {
        if (recorder.current !== active) return;
        const interrupted = !input.active;
        release();
        if (!mounted.current) return;
        setRecording(false);
        if (discard.current) return;
        if (interrupted || !size) {
          setError(interrupted ? "Microphone recording was interrupted. Try again." : "No audio was recorded. Try again.");
          return;
        }
        const type = active.mimeType.split(";")[0];
        const file = new File(chunks, `Voice note.${type === "audio/ogg" ? "ogg" : "webm"}`, { type });
        setPreview({ file, url: URL.createObjectURL(file) });
      };
      active.onerror = () => {
        if (recorder.current !== active) return;
        discard.current = true;
        if (active.state === "recording") active.stop();
        release();
        if (mounted.current) { setRecording(false); setError("Microphone recording stopped. Try again."); }
      };
      active.start(250);
      const started = Date.now();
      setSeconds(0);
      setRecording(true);
      timer.current = setInterval(() => {
        const elapsed = Math.min(MESSAGE_VOICE_DURATION_SECONDS, Math.floor((Date.now() - started) / 1000));
        setSeconds(elapsed);
        if (elapsed >= MESSAGE_VOICE_DURATION_SECONDS && active.state === "recording") active.stop();
      }, 250);
    } catch {
      release();
      if (mounted.current) setError("Microphone access is unavailable. Check your browser permissions and try again.");
    } finally {
      if (mounted.current) setStarting(false);
    }
  }
  function stop(cancel = false) {
    discard.current = cancel;
    if (recorder.current?.state === "recording") recorder.current.stop();
  }

  return (
    <div className="mt-2 space-y-2">
      {!recording && !preview && <Button type="button" size="sm" variant="outline" disabled={!supported || disabled || starting} onClick={() => void start()}>
        <Mic aria-hidden="true" /> {starting ? "Opening microphone…" : "Record voice note"}
      </Button>}
      {!supported && <p className="text-xs text-muted-foreground">Voice recording requires a browser with Opus recording support.</p>}
      {recording && <div className="flex flex-wrap items-center gap-2 text-sm">
        <span role="status">Recording</span><span aria-label="Elapsed time">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>
        <Button type="button" size="sm" variant="outline" onClick={() => stop()}>Stop recording</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => stop(true)}>Cancel recording</Button>
      </div>}
      {preview && <div className="space-y-2">
        <audio aria-label="Voice note preview" className="max-w-full" controls src={preview.url} onError={() => {
          setPreview(null);
          setError("This recording could not be played. Try recording again.");
        }} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => attach(preview.file)}>Attach voice note</Button>
          <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => setPreview(null)}>Discard recording</Button>
        </div>
      </div>}
      {error && <p role="alert" className="text-sm text-destructive-foreground">{error}</p>}
    </div>
  );
}
