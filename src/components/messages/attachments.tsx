"use client";

import { useEffect, useRef, useState } from "react";
import { Download, FileText, Paperclip } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { getCsrfRequestHeaders } from "@/lib/security/client-request";
import { messageFetch, MessageRequestError } from "@/lib/messages/client";
import { MESSAGE_ATTACHMENT_COUNT, MESSAGE_ATTACHMENT_FILE_LIMIT, MESSAGE_ATTACHMENT_TOTAL_LIMIT, MESSAGE_FILE_ACCEPT, MESSAGE_VIEWER_HEADER, type MessageAttachment } from "@/lib/messages/contract";

export function uploadMessageFile(id: string, viewerId: string, file: File, signal: AbortSignal, onProgress: (percent: number) => void) {
  return new Promise<MessageAttachment>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    if (signal.aborted) { reject(signal.reason); return; }
    xhr.open("POST", `/api/messages/${id}/attachments`);
    xhr.timeout = 55_000;
    xhr.responseType = "json";
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.setRequestHeader("X-Pgsms-File-Name", encodeURIComponent(file.name));
    xhr.setRequestHeader(MESSAGE_VIEWER_HEADER, viewerId);
    for (const [name, value] of Object.entries(getCsrfRequestHeaders())) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(Math.round(event.loaded / event.total * 100)); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300 && xhr.response?.id) resolve(xhr.response);
      else reject(new MessageRequestError(xhr.response?.error ?? "Could not upload the file.", xhr.status));
    };
    xhr.onerror = xhr.ontimeout = () => reject(new Error("The file upload did not complete."));
    xhr.onabort = () => reject(new DOMException("Upload canceled.", "AbortError"));
    xhr.onloadend = () => signal.removeEventListener("abort", abort);
    signal.addEventListener("abort", abort, { once: true });
    xhr.send(file);
  });
}

export const fileUrl = (id: string, fileId: string) => `/api/messages/${id}/attachments/${fileId}`;
export const fileSize = (bytes: number) => bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;

function MessageImage({ url, name, onError }: { url: string; name: string; onError: () => void }) {
  const [previewFailed, setPreviewFailed] = useState(false);
  return (
    <Dialog onOpenChange={(open) => { if (open) setPreviewFailed(false); }}>
      <DialogTrigger asChild>
        <button type="button" className="block overflow-hidden rounded-lg bg-background/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" aria-label={`Open ${name}`}>
          {/* Fetch the session-protected image directly from the application. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} loading="lazy" decoding="async" className="aspect-[4/3] w-80 max-w-full object-contain" alt="" onError={onError} />
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl">
        <DialogHeader><DialogTitle>{name}</DialogTitle><DialogDescription>Image attachment</DialogDescription></DialogHeader>
        {previewFailed ? <p role="status" className="text-sm text-muted-foreground">Preview unavailable.</p> : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} className="mx-auto max-h-[65dvh] max-w-full rounded-lg object-contain" alt={name} onError={() => setPreviewFailed(true)} />
        )}
        <Button asChild variant="outline" className="justify-self-start">
          <a href={`${url}?download=1`} aria-label={`Download ${name}`}><Download aria-hidden /> Download image</a>
        </Button>
      </DialogContent>
    </Dialog>
  );
}

export function MessageFile({ id, file }: { id: string; file: MessageAttachment }) {
  const url = fileUrl(id, file.id);
  const [failed, setFailed] = useState(false);
  const image = file.mimeType.startsWith("image/");
  const audio = file.mimeType.startsWith("audio/");
  return (
    <div className="my-1 min-w-0 space-y-1.5 text-xs">
      {image && !failed && <MessageImage url={url} name={file.name} onError={() => setFailed(true)} />}
      {audio && !failed && <audio controls preload="none" className="w-64 max-w-full" aria-label={file.name} src={url} onError={() => setFailed(true)} />}
      {failed && <p role="status">Preview unavailable.</p>}
      <a className="flex min-w-0 items-center gap-2 rounded-lg bg-background/20 px-2 py-1.5 hover:underline" href={`${url}?download=1`} aria-label={`Download ${file.name}`}>
        <FileText size={16} className="shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{file.name}<small className="block opacity-75">{fileSize(file.sizeBytes)}</small></span>
        <Download size={15} className="shrink-0" aria-hidden />
      </a>
    </div>
  );
}

export function useAttachmentUpload({ id, viewerId, files, disabled, handleError, append }: {
  id: string; viewerId: string; files: MessageAttachment[]; disabled: boolean;
  handleError: (error: unknown, fallback: string) => string;
  append: (file: MessageAttachment) => void;
}) {
  const controller = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<{ name: string; percent: number } | null>(null);
  const [failed, setFailed] = useState<File[]>([]);
  const [error, setError] = useState("");
  useEffect(() => () => controller.current?.abort(), []);
  async function upload(incoming: File[]) {
    if (!incoming.length || controller.current || disabled) return;
    setError("");
    setFailed([]);
    if (files.length + incoming.length > MESSAGE_ATTACHMENT_COUNT ||
      incoming.some((item) => item.size === 0 || item.size > MESSAGE_ATTACHMENT_FILE_LIMIT) ||
      [...files.map(({ sizeBytes }) => sizeBytes), ...incoming.map(({ size }) => size)].reduce((sum, bytes) => sum + bytes, 0) > MESSAGE_ATTACHMENT_TOTAL_LIMIT) {
      setError("Choose up to 5 files, no more than 4 MiB each or 12 MiB total.");
      return;
    }
    const batch = new AbortController();
    controller.current = batch;
    try {
      for (const [index, file] of incoming.entries()) {
        setProgress({ name: file.name, percent: 0 });
        try {
          const uploaded = await uploadMessageFile(id, viewerId, file, batch.signal, (percent) => setProgress({ name: file.name, percent }));
          if (batch.signal.aborted) return;
          append(uploaded);
        } catch (caught) {
          if (!batch.signal.aborted) {
            setError(handleError(caught, "Could not upload the file."));
            setFailed(incoming.slice(index));
          }
          return;
        }
      }
    } finally {
      controller.current = null;
      setProgress(null);
    }
  }
  async function remove(file: MessageAttachment, onRemove: () => void) {
    try {
      await messageFetch(`/${id}/attachments/${file.id}`, viewerId, { method: "DELETE" });
      onRemove();
    } catch (caught) {
      setError(handleError(caught, "Could not remove the attachment."));
    }
  }
  return { upload, remove, progress, failed, error, cancel: () => controller.current?.abort(), dismiss: () => { setError(""); setFailed([]); } };
}

export function AttachmentButton({ disabled, upload }: { disabled: boolean; upload: ReturnType<typeof useAttachmentUpload> }) {
  const input = useRef<HTMLInputElement>(null);
  return <>
    <Button type="button" size="icon" variant="ghost" title="Attach files" aria-label="Attach files" className="size-10 shrink-0 rounded-full"
      disabled={disabled || Boolean(upload.progress)} onClick={() => input.current?.click()}><Paperclip aria-hidden /></Button>
    <input ref={input} hidden aria-label="Upload files" type="file" accept={MESSAGE_FILE_ACCEPT} multiple disabled={disabled || Boolean(upload.progress)}
      onChange={(event) => { void upload.upload(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
  </>;
}

export function AttachmentQueue({ files, disabled, upload, onRemove }: {
  files: MessageAttachment[]; disabled: boolean; upload: ReturnType<typeof useAttachmentUpload>;
  onRemove: (file: MessageAttachment) => void;
}) {
  if (!files.length && !upload.error && !upload.progress) return null;
  return (
    <div className="mb-2 max-h-32 space-y-2 overflow-y-auto">
      {files.length > 0 && <ul className="flex flex-wrap gap-1" aria-label="Files ready to send">
        {files.map((file) => <li key={file.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
          <span>{file.name} · {fileSize(file.sizeBytes)}</span>
          <Button type="button" size="sm" variant="ghost" disabled={disabled || Boolean(upload.progress)}
            onClick={() => void upload.remove(file, () => onRemove(file))}>Remove file<span className="sr-only"> {file.name}</span></Button>
        </li>)}
      </ul>}
      {upload.progress && <div className="flex flex-wrap items-center gap-2 text-sm">
        <span role="status">{upload.progress.percent === 100 ? "Verifying" : "Uploading"} {upload.progress.name}</span>
        <progress className="w-24" aria-label="File upload progress" max={100} value={upload.progress.percent} />
        <Button type="button" size="sm" variant="ghost" onClick={upload.cancel}>Cancel upload</Button>
      </div>}
      {upload.error && <div className="flex flex-wrap items-center gap-1">
        <p role="alert" className="text-sm text-destructive-foreground">{upload.error}</p>
        {upload.failed.length > 0 && <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => void upload.upload(upload.failed)}>Retry upload</Button>}
        <Button type="button" size="sm" variant="ghost" onClick={upload.dismiss}>Dismiss</Button>
      </div>}
    </div>
  );
}
