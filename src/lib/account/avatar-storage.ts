import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma/client";
import { getSupabaseClient } from "@/lib/storage";
import type { AuthenticatedUserContext } from "@/types/auth";
import { AVATAR_SIZES, type AvatarSize } from "./avatar-crop";
import { AccountError, avatarStorageConfigured } from "./service";

const STAGE_LIFETIME_MS = 60 * 60 * 1000;
type AvatarKey = { id: string; userId: string };

function avatarObject({ id, userId }: AvatarKey, size: AvatarSize) {
  return `${userId}/${id}/${size}.webp`;
}

async function privateAvatarBucket() {
  if (!avatarStorageConfigured()) throw new AccountError("Profile photo storage is unavailable.", 503);
  const storage = getSupabaseClient().storage;
  const name = process.env.SUPABASE_PROFILE_STORAGE_BUCKET!.trim();
  const result = await storage.getBucket(name);
  if (result.error || result.data?.public !== false) {
    throw new AccountError("Profile photo storage is unavailable.", 503);
  }
  return storage.from(name);
}

async function removeRetired(bucket: Awaited<ReturnType<typeof privateAvatarBucket>>, items: AvatarKey[]) {
  let removed = 0;
  for (const item of items) {
    try {
      const result = await bucket.remove(AVATAR_SIZES.map((size) => avatarObject(item, size)));
      if (!result.error) {
        removed += (await prisma.accountAvatar.deleteMany({ where: { ...item, state: "RETIRED" } })).count;
      }
    } catch {
      // Keep the durable retirement record for the next maintenance run.
    }
  }
  return removed;
}

export async function stageAccountAvatar(auth: AuthenticatedUserContext, images: { small: Buffer; large: Buffer }) {
  const bucket = await privateAvatarBucket();
  const item = await prisma.accountAvatar.create({
    data: { id: randomUUID(), userId: auth.userId, byteSize: images.small.length + images.large.length },
    select: { id: true, userId: true },
  });
  const options = { contentType: "image/webp", cacheControl: "0", upsert: false };
  const results = await Promise.allSettled([
    bucket.upload(avatarObject(item, 128), images.small, options),
    bucket.upload(avatarObject(item, 384), images.large, options),
  ]);
  if (results.some((result) => result.status === "rejected" || result.value.error)) {
    await prisma.accountAvatar.updateMany({ where: { ...item, state: "STAGED" }, data: { state: "RETIRED" } });
    await removeRetired(bucket, [item]);
    throw new AccountError("Your image could not be stored. Try again.", 502);
  }
  return { uploadId: item.id };
}

async function changeActiveAvatar(auth: AuthenticatedUserContext, uploadId?: string) {
  return prisma.$transaction(async (tx) => {
    const owner = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM users WHERE id = ${auth.userId} AND "isActive" = TRUE AND role::text = ${auth.role} FOR UPDATE
    `;
    if (!owner.length) throw new AccountError("This account is unavailable.", 401);
    const userId = auth.userId;
    const active = await tx.accountAvatar.findMany({
      where: { userId, state: "ACTIVE" }, select: { id: true, userId: true },
    });
    if (uploadId && active.some(({ id }) => id === uploadId)) return [];
    await tx.accountAvatar.updateMany({ where: { userId, state: "ACTIVE" }, data: { state: "RETIRED" } });
    if (uploadId) {
      const promoted = await tx.accountAvatar.updateMany({
        where: { id: uploadId, userId, state: "STAGED", createdAt: { gt: new Date(Date.now() - STAGE_LIFETIME_MS) } },
        data: { state: "ACTIVE" },
      });
      if (!promoted.count) throw new AccountError("This upload is unavailable. Choose the image again.", 404);
    }
    return active;
  });
}

export async function finalizeAccountAvatar(auth: AuthenticatedUserContext, uploadId: string) {
  const bucket = await privateAvatarBucket();
  await removeRetired(bucket, await changeActiveAvatar(auth, uploadId));
}

export async function removeAccountAvatar(auth: AuthenticatedUserContext) {
  const retired = await changeActiveAvatar(auth);
  if (!retired.length) return;
  try {
    await removeRetired(await privateAvatarBucket(), retired);
  } catch {
    // Removal from the account takes effect immediately. Maintenance retries storage cleanup.
  }
}

export async function readAccountAvatar(auth: AuthenticatedUserContext, size: AvatarSize) {
  const item = await prisma.accountAvatar.findFirst({
    where: { userId: auth.userId, state: "ACTIVE" }, select: { id: true, userId: true },
  });
  if (!item) throw new AccountError("No profile picture is set.", 404);
  const bucket = await privateAvatarBucket();
  const result = await bucket.download(avatarObject(item, size));
  if (result.error || !result.data) throw new AccountError("Profile picture is unavailable.", 404);
  return result.data;
}

export async function cleanupAccountAvatars() {
  if (!avatarStorageConfigured()) return null;
  const expired = await prisma.accountAvatar.findMany({
    where: { state: "STAGED", createdAt: { lte: new Date(Date.now() - STAGE_LIFETIME_MS) } },
    take: 100, select: { id: true },
  });
  if (expired.length) {
    await prisma.accountAvatar.updateMany({
      where: { id: { in: expired.map(({ id }) => id) }, state: "STAGED" }, data: { state: "RETIRED" },
    });
  }
  const retired = await prisma.accountAvatar.findMany({
    where: { state: "RETIRED" }, take: 100, orderBy: { createdAt: "asc" }, select: { id: true, userId: true },
  });
  const removed = retired.length ? await removeRetired(await privateAvatarBucket(), retired) : 0;
  return { removed, pending: retired.length - removed };
}
