import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";

import { readBoundedBody } from "@/lib/account/http";
import { prisma } from "@/lib/prisma/client";
import { getSupabaseClient } from "@/lib/storage";
import { assertOfficePackage, scanMessagingFile, UploadVerificationError } from "@/lib/uploads/verification";
import { activeMember, lockThread, membershipJoin, MessageError, notFound, requireThread } from "./access";
import { MESSAGE_ATTACHMENT_FILE_LIMIT } from "./contract";
import { checkCanSend, reserveRequest, visibleMessage } from "./service";

const STAGE_AGE_MS = 60 * 60_000;
const mimeByExtension: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  jpeg: "image/jpeg", jpg: "image/jpeg", png: "image/png", txt: "text/plain",
  webm: "audio/webm", ogg: "audio/ogg",
};
const officeParts: Record<string, string> = {
  docx: "word/document.xml", xlsx: "xl/workbook.xml", pptx: "ppt/presentation.xml",
};
const fileProjection = { id: true, name: true, mimeType: true, sizeBytes: true } as const;

function messagingBucketConfigured() {
  const bucket = process.env.SUPABASE_MESSAGING_STORAGE_BUCKET?.trim();
  return Boolean(bucket && ![process.env.SUPABASE_STORAGE_BUCKET, process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET,
    process.env.SUPABASE_PROFILE_STORAGE_BUCKET].some((name) => name?.trim() === bucket) &&
    (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL) && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function messagingFilesConfigured() {
  return messagingBucketConfigured() && Boolean(process.env.MALWARE_SCANNER_URL?.trim()) && process.env.FILE_SCAN_MODE !== "structural";
}

export function messagingVoiceConfigured() {
  return messagingFilesConfigured() && process.env.MESSAGING_VOICE_ENABLED === "true";
}

async function privateBucket() {
  if (!messagingBucketConfigured()) throw new MessageError("Message file storage is unavailable.", 503);
  const name = process.env.SUPABASE_MESSAGING_STORAGE_BUCKET!.trim();
  const storage = getSupabaseClient().storage;
  const status = await storage.getBucket(name);
  if (status.error || status.data?.public !== false) throw new MessageError("Message file storage is unavailable.", 503);
  return storage.from(name);
}

function fileMetadata(request: Request) {
  let name: string;
  try { name = decodeURIComponent(request.headers.get("x-pgsms-file-name") ?? "").trim(); }
  catch { throw new MessageError("Invalid attachment name.", 400); }
  const extension = name.split(".").at(-1)?.toLowerCase() ?? "";
  if (!name.includes(".") || name.length > 160 || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069\uD800-\uDFFF/\\]/u.test(name)) {
    throw new MessageError("Invalid attachment name.", 400);
  }
  const mimeType = Object.hasOwn(mimeByExtension, extension) ? mimeByExtension[extension] : undefined;
  const declared = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (!mimeType || (declared !== mimeType && declared !== "application/octet-stream")) {
    throw new MessageError("This attachment format is unavailable.", 400);
  }
  if (mimeType.startsWith("audio/") && !messagingVoiceConfigured()) throw new MessageError("Voice notes are unavailable.", 503);
  return { name, extension, mimeType };
}

async function readFileBody(request: Request) {
  const declared = Number(request.headers.get("content-length"));
  const bytes = await readBoundedBody(request, MESSAGE_ATTACHMENT_FILE_LIMIT);
  if (!bytes.length || (declared > 0 && declared !== bytes.length)) throw new MessageError("The file could not be read completely.", 400);
  return bytes;
}

async function checkFormat(buffer: Buffer, extension: string, mimeType: string) {
  let verified: boolean;
  try {
    if (Object.hasOwn(officeParts, extension)) {
      assertOfficePackage(buffer, officeParts[extension]);
      return;
    }
    if (mimeType.startsWith("image/")) {
      const metadata = await sharp(buffer, { limitInputPixels: 12_000_000 }).metadata();
      verified = metadata.format === (mimeType === "image/png" ? "png" : "jpeg") &&
        Boolean(metadata.width && metadata.height && metadata.width * metadata.height <= 12_000_000 && (metadata.pages ?? 1) === 1);
    } else if (extension === "txt") {
      verified = !new TextDecoder("utf-8", { fatal: true }).decode(buffer).includes("\0");
    } else if (extension === "pdf") {
      verified = buffer.subarray(0, 5).equals(Buffer.from("%PDF-")) && buffer.subarray(-1024).includes(Buffer.from("%%EOF"));
    } else if (extension === "webm") {
      verified = buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) &&
        buffer.subarray(0, 8192).includes(Buffer.from("webm")) && buffer.subarray(0, 8192).includes(Buffer.from("A_OPUS")) &&
        !buffer.subarray(0, 8192).includes(Buffer.from("V_"));
    } else {
      verified = buffer.subarray(0, 4).equals(Buffer.from("OggS")) && buffer.subarray(0, 8192).includes(Buffer.from("OpusHead"));
    }
  } catch {
    verified = false;
  }
  if (!verified) throw new MessageError("The uploaded bytes do not match the file format.", 400);
}

export async function stageMessageFile(request: Request, userId: string, id: string) {
  const access = await requireThread(prisma, userId, id);
  if (!messagingFilesConfigured()) throw new MessageError("Message file uploads are unavailable.", 503);
  await reserveRequest(prisma, userId, "upload");
  await checkCanSend(prisma, userId, access);
  const { name, extension, mimeType } = fileMetadata(request);
  const bucket = await privateBucket();
  const bytes = await readFileBody(request);
  await checkFormat(bytes, extension, mimeType);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  try {
    await scanMessagingFile(bytes, name, sha256);
  } catch (error) {
    if (error instanceof UploadVerificationError && error.message === "The uploaded file failed the malware safety check.") {
      throw new MessageError("The file failed the malware safety check.", 400);
    }
    throw new MessageError("The malware scanner could not verify this file. Try again.", 503);
  }
  if (request.signal.aborted) throw new MessageError("Upload canceled.", 409);
  const fileId = randomUUID();
  const objectKey = `threads/${id}/${fileId}`;
  const item = await prisma.$transaction(async (transaction) => {
    const current = await lockThread(transaction, userId, id);
    await checkCanSend(transaction, userId, current);
    const count = await transaction.messagingAttachment.count({
      where: { ownerUserId: userId, state: { in: ["STAGED", "VERIFIED"] }, createdAt: { gt: new Date(Date.now() - STAGE_AGE_MS) } },
    });
    if (count >= 20) throw new MessageError("Send or remove pending files before uploading more.", 429);
    return transaction.messagingAttachment.create({ data: {
      id: fileId, ownerUserId: userId, conversationId: id, objectKey, name, mimeType, sizeBytes: bytes.length, sha256, createdAt: new Date(),
    }, select: fileProjection });
  });
  try {
    const upload = await bucket.upload(objectKey, bytes, { contentType: mimeType, upsert: false, cacheControl: "0" });
    if (upload.error || request.signal.aborted) throw new MessageError("The upload could not be completed.", 503);
    await prisma.$transaction(async (transaction) => {
      await lockThread(transaction, userId, id);
      const promoted = await transaction.messagingAttachment.updateMany({ where: { id: fileId, state: "STAGED" }, data: { state: "VERIFIED" } });
      if (!promoted.count) throw new MessageError("The upload was canceled.", 409);
    });
  } catch (error) {
    await prisma.messagingAttachment.updateMany({ where: { id: fileId, state: "STAGED" }, data: { state: "RETIRED" } });
    await bucket.remove([objectKey]).catch(() => undefined);
    if (error instanceof MessageError) throw error;
    throw new MessageError("The upload could not be completed.", 503);
  }
  return item;
}

async function authorizedFile(userId: string, id: string, fileId: string) {
  const [file] = await prisma.$queryRaw<{ objectKey: string; name: string; mimeType: string; sizeBytes: number }[]>`
    SELECT a."objectKey", a."name", a."mimeType", a."sizeBytes"
    FROM "direct_conversations" c ${membershipJoin(userId)}
    JOIN "messaging_attachments" a ON a."conversationId" = c."id"
    LEFT JOIN "direct_messages" d ON d."conversationId" = c."id" AND d."sequence" = a."sequence"
    WHERE c."id" = ${id} AND a."id" = ${fileId} AND ${activeMember} AND a."state" = 'LINKED'
      AND ((d."sequence" IS NOT NULL AND d."withdrawnAt" IS NULL AND ${visibleMessage(userId)})
        OR (a."sequence" IS NULL AND g."imageId" = a."id"))
  `;
  if (!file) throw notFound();
  return file;
}

export async function readMessageFile(request: Request, userId: string, id: string, fileId: string) {
  const file = await authorizedFile(userId, id, fileId);
  const bucket = await privateBucket();
  const { data, error } = await bucket.download(file.objectKey);
  if (error || !data || data.size !== file.sizeBytes) throw new MessageError("The file is unavailable.", 503);
  await authorizedFile(userId, id, fileId);
  const headers = new Headers({
    "Content-Type": file.mimeType,
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  });
  const inline = /^(image|audio)\//.test(file.mimeType) && !new URL(request.url).searchParams.has("download");
  const dispositionName = encodeURIComponent(file.name).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16)}`);
  headers.set("Content-Disposition", `${inline ? "inline" : "attachment"}; filename*=UTF-8''${dispositionName}`);
  const isAudio = file.mimeType.startsWith("audio/");
  if (isAudio) headers.set("Accept-Ranges", "bytes");
  const range = request.headers.get("range");
  if (range && isAudio) {
    const match = /^bytes=(\d{0,12})-(\d{0,12})$/.exec(range);
    const start = match?.[1] ? Number(match[1]) : Math.max(0, data.size - Number(match?.[2]));
    const end = match?.[1] && match[2] ? Math.min(data.size - 1, Number(match[2])) : data.size - 1;
    if (!match || (!match[1] && !match[2]) || start > end) {
      headers.set("Content-Range", `bytes */${data.size}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set("Content-Range", `bytes ${start}-${end}/${data.size}`);
    headers.set("Content-Length", String(end - start + 1));
    return new Response(data.slice(start, end + 1, file.mimeType), { status: 206, headers });
  }
  headers.set("Content-Length", String(data.size));
  return new Response(data, { headers });
}

export async function retireMessageFile(userId: string, id: string, fileId: string) {
  await prisma.$transaction(async (transaction) => {
    await lockThread(transaction, userId, id);
    const item = await transaction.messagingAttachment.updateMany({
      where: { id: fileId, conversationId: id, ownerUserId: userId, state: "VERIFIED" },
      data: { state: "RETIRED" },
    });
    if (!item.count) throw notFound();
  });
}

export async function cleanupMessageFiles() {
  if (!messagingBucketConfigured()) return null;
  const bucket = await privateBucket();
  await prisma.$executeRaw`
    WITH expired AS (
      SELECT "id" FROM "messaging_attachments" WHERE "createdAt" < (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - interval '1 hour' AND "state" <> 'LINKED'
      ORDER BY "createdAt" LIMIT 100 FOR UPDATE SKIP LOCKED
    )
    DELETE FROM "messaging_attachments" a USING expired WHERE a."id" = expired."id"
  `;
  const rows = await prisma.messagingStorageDeletion.findMany({ orderBy: { queuedAt: "asc" }, take: 100, select: { objectKey: true } });
  if (!rows.length) return { removed: 0 };
  const objectKeys = rows.map(({ objectKey }) => objectKey);
  const { error } = await bucket.remove(objectKeys);
  if (error) return { retryRequired: true };
  const { count } = await prisma.messagingStorageDeletion.deleteMany({ where: { objectKey: { in: objectKeys } } });
  return { removed: count };
}
