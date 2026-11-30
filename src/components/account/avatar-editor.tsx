"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WorkflowFeedback } from "@/components/ui/workflow-feedback";
import { AVATAR_MAX_BYTES, AVATAR_MAX_EDGE, AVATAR_MAX_PIXELS, DEFAULT_CROP, squareCrop, type AvatarCrop } from "@/lib/account/avatar-crop";
import { accountFetch } from "@/lib/account/client";
import { accountDisplayName, type AccountIdentity } from "@/lib/account/model";
import { getCsrfRequestHeaders } from "@/lib/security/client-request";
import { AccountAvatar } from "./account-avatar";

function uploadAvatar(request: XMLHttpRequest, file: File, crop: AvatarCrop, progress: (value: number) => void) {
  return new Promise<string>((resolve, reject) => {
    request.open("POST", "/api/account/avatar");
    request.responseType = "json";
    request.timeout = 60_000;
    request.setRequestHeader("Content-Type", "application/octet-stream");
    request.setRequestHeader("X-Avatar-Crop", JSON.stringify(crop));
    for (const [key, value] of Object.entries(getCsrfRequestHeaders())) request.setRequestHeader(key, value);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) progress(Math.round(event.loaded / event.total * 100));
    };
    request.onload = () => {
      if (request.status === 201 && typeof request.response?.uploadId === "string") {
        resolve(request.response.uploadId);
      } else {
        reject(new Error(request.response?.error ?? "Unable to upload the image. Try again."));
      }
    };
    request.onerror = request.ontimeout = () => reject(new Error("The upload stopped. Check your connection and retry."));
    request.onabort = () => reject(new DOMException("Upload cancelled", "AbortError"));
    request.send(file);
  });
}

export function AvatarEditor({ identity, onSaved }: { identity: AccountIdentity; onSaved: (value: AccountIdentity) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [crop, setCrop] = useState<AvatarCrop>(DEFAULT_CROP);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const upload = useRef<XMLHttpRequest | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const selection = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => () => { upload.current?.abort(); }, []);

  function closeEditor() {
    upload.current?.abort();
    setFile(null);
    setPreview("");
    setDimensions(null);
    setProgress(null);
    setError("");
    trigger.current?.focus();
  }

  function selectFile(value: File | undefined) {
    setError("");
    setSuccess("");
    if (!value) return;
    if (value.size > AVATAR_MAX_BYTES || value.size === 0) {
      setError("Choose a JPEG, PNG or WebP image up to 4 MB.");
      return;
    }
    setCrop(DEFAULT_CROP);
    setFile(value);
  }

  async function savePhoto() {
    if (!file || !dimensions || upload.current || saving) return;
    setProgress(0);
    setError("");
    const request = new XMLHttpRequest();
    upload.current = request;
    try {
      const uploadId = await uploadAvatar(request, file, crop, setProgress);
      setSaving(true);
      const updated = await accountFetch<AccountIdentity>("/api/account/avatar", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ uploadId }),
      });
      upload.current = null;
      closeEditor();
      onSaved(updated);
      setSuccess("Profile picture saved.");
    } catch (uploadError) {
      if (!(uploadError instanceof DOMException && uploadError.name === "AbortError")) {
        setError(uploadError instanceof Error ? uploadError.message : "Unable to save the picture.");
      }
    } finally {
      upload.current = null;
      setProgress(null);
      setSaving(false);
    }
  }

  async function removePhoto() {
    if (saving) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      onSaved(await accountFetch<AccountIdentity>("/api/account/avatar", { method: "DELETE" }));
      setConfirmRemove(false);
      setSuccess("Profile picture removed.");
      trigger.current?.focus();
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Unable to remove the picture.");
    } finally {
      setSaving(false);
    }
  }

  const rectangle = dimensions && squareCrop(dimensions.width, dimensions.height, crop);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-4">
        <AccountAvatar name={accountDisplayName(identity)} url={identity.avatarUrl} large className="h-16 w-16 text-lg" />
        <div className="min-w-0 space-y-2">
          <h3 className="text-sm font-semibold">Profile picture</h3>
          <p className="text-sm text-muted-foreground">JPEG, PNG or WebP, up to 4 MB.</p>
          <div className="flex flex-wrap gap-2">
            <Button ref={trigger} type="button" variant="outline" onClick={() => selection.current?.click()}>
              {identity.avatarUrl ? "Replace picture" : "Choose picture"}
            </Button>
            <Input ref={selection} type="file" aria-label="Profile picture file" tabIndex={-1}
              accept="image/jpeg,image/png,image/webp" className="hidden"
              onChange={(event) => { selectFile(event.target.files?.[0]); event.target.value = ""; }} />
            {identity.avatarUrl && <Button variant="ghost" onClick={() => { setError(""); setConfirmRemove(true); }}>Remove picture</Button>}
          </div>
        </div>
      </div>
      {!file && !confirmRemove && <WorkflowFeedback error={error} success={success} />}
      <Dialog open={!!file} onOpenChange={(open) => { if (!open && !saving) closeEditor(); }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Crop profile picture</DialogTitle>
            <DialogDescription>Use the sliders to zoom and reposition your picture.</DialogDescription>
          </DialogHeader>
          <div className="mx-auto w-full max-w-40">
            <div className="relative aspect-square overflow-hidden rounded-full border bg-muted">
              {preview && (
                <Image key={preview} src={preview} alt="Profile picture crop preview" width={160} height={160} unoptimized
                  className="absolute max-w-none"
                  style={dimensions && rectangle ? {
                    width: `${dimensions.width / rectangle.width * 100}%`,
                    height: `${dimensions.height / rectangle.height * 100}%`,
                    left: `${-rectangle.left / rectangle.width * 100}%`,
                    top: `${-rectangle.top / rectangle.height * 100}%`,
                  } : { width: "100%", height: "100%", objectFit: "cover" }}
                  onLoad={(event) => {
                    const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
                    if (width > AVATAR_MAX_EDGE || height > AVATAR_MAX_EDGE || width * height > AVATAR_MAX_PIXELS) {
                      setError("Choose a picture within 4096 pixels per side and 12 megapixels.");
                      return;
                    }
                    setDimensions({ width, height });
                  }}
                  onError={() => setError("This file cannot be previewed as a picture.")} />
              )}
            </div>
          </div>
          <fieldset disabled={progress !== null || !dimensions} className="space-y-2">
            {([
              ["zoom", "Zoom", 1, 3, 0.05],
              ["x", "Horizontal position", -1, 1, 0.05],
              ["y", "Vertical position", -1, 1, 0.05],
            ] as const).map(([key, label, min, max, step]) => (
              <div key={key} className="space-y-1">
                <Label htmlFor={`avatar-crop-${key}`}>{label}</Label>
                <input id={`avatar-crop-${key}`} type="range" className="block min-h-6 w-full accent-primary"
                  min={min} max={max} step={step} value={crop[key]}
                  onChange={(event) => setCrop((previous) => ({ ...previous, [key]: event.target.valueAsNumber }))} />
              </div>
            ))}
          </fieldset>
          {progress !== null && (
            <div className="space-y-1" role="status">
              <p className="text-sm">{saving ? "Saving picture…" : progress === 100 ? "Processing picture…" : `Uploading picture… ${progress}%`}</p>
              <progress aria-label="Picture upload progress" value={progress} max={100} className="w-full accent-primary" />
            </div>
          )}
          <WorkflowFeedback error={error} />
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={closeEditor}>{progress !== null ? "Cancel upload" : "Cancel"}</Button>
            <Button disabled={!dimensions || progress !== null || saving} onClick={() => void savePhoto()}>Save picture</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={confirmRemove} onOpenChange={(open) => { if (!saving) setConfirmRemove(open); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove your profile picture?</DialogTitle>
            <DialogDescription>Your initials will appear in its place.</DialogDescription>
          </DialogHeader>
          <WorkflowFeedback error={error} />
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => setConfirmRemove(false)}>Cancel</Button>
            <Button variant="destructive" disabled={saving} onClick={() => void removePhoto()}>{saving ? "Removing…" : "Remove picture"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
