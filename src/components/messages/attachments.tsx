"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Paperclip } from "lucide-react";

import { Button } from "@/components/ui/button";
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

export function MessageFile({ id, file }: { id: string; file: MessageAttachment }) {
  const url = fileUrl(id, file.id);
  const [preview, setPreview] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div className="my-1 space-y-1 rounded border p-2 text-xs">
      {file.mimeType.startsWith("image/") && !failed && <>
        <Button type="button" size="sm" variant="outline" aria-expanded={preview} onClick={() => setPreview(!preview)}>{preview ? "Hide image" : "Preview image"}</Button>
        {/* The protected URL must be fetched directly with the user's session. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {preview && <img src={url} className="max-h-64 max-w-full rounded object-contain" alt={file.name} onError={() => setFailed(true)} />}
      </>}
      {file.mimeType.startsWith("audio/") && !failed && <audio controls preload="none" className="w-full max-w-64" aria-label={file.name} src={url} onError={() => setFailed(true)} />}
      {failed && <p role="status">Preview unavailable.</p>}
      <a className="block break-words underline" href={`${url}?download=1`}>Download {file.name}</a>
      <p className="text-muted-foreground">{fileSize(file.sizeBytes)}</p>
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
      return true;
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

export function AttachmentPicker({ files, disabled, upload, onRemove }: {
  files: MessageAttachment[]; disabled: boolean; upload: ReturnType<typeof useAttachmentUpload>;
  onRemove: (file: MessageAttachment) => void;
}) {
  const field = useId();
  return (
    <div className="mt-2 space-y-2">
      <label htmlFor={field} className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
        <Paperclip size={16} aria-hidden="true" /> Attach files
        <input id={field} type="file" className="sr-only" accept={MESSAGE_FILE_ACCEPT} multiple disabled={disabled || Boolean(upload.progress)}
          onChange={(event) => { void upload.upload(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
      </label>
      {files.length > 0 && <ul className="space-y-1" aria-label="Files ready to send">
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
        <p role="alert" className="text-sm text-destructive">{upload.error}</p>
        {upload.failed.length > 0 && <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => void upload.upload(upload.failed)}>Retry upload</Button>}
        <Button type="button" size="sm" variant="ghost" onClick={upload.dismiss}>Dismiss</Button>
      </div>}
    </div>
  );
}
