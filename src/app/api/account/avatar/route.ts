import { NextResponse } from "next/server";
import { AVATAR_MAX_BYTES } from "@/lib/account/avatar-crop";
import { encodeAccountAvatar } from "@/lib/account/avatar-image";
import { finalizeAccountAvatar, readAccountAvatar, removeAccountAvatar, stageAccountAvatar } from "@/lib/account/avatar-storage";
import { accountRoute, readAccountJson, readBoundedBody } from "@/lib/account/http";
import { avatarCropSchema, avatarFinalizeSchema } from "@/lib/account/schemas";
import { AccountError, avatarStorageConfigured, getAccountIdentity } from "@/lib/account/service";

export const runtime = "nodejs";

export const GET = accountRoute(async (request, auth) => {
  const rawSize = request.nextUrl.searchParams.get("size");
  if (rawSize !== null && rawSize !== "128" && rawSize !== "384") {
    throw new AccountError("Invalid image size.", 400);
  }
  const image = await readAccountAvatar(auth, rawSize === "384" ? 384 : 128);
  return new Response(image, {
    headers: { "Content-Type": "image/webp", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" },
  });
});

export const POST = accountRoute(async (request, auth) => {
  if (!avatarStorageConfigured()) throw new AccountError("Profile photo storage is unavailable.", 503);
  if (request.headers.get("content-type") !== "application/octet-stream") {
    throw new AccountError("Unsupported upload format.", 415);
  }
  const header = request.headers.get("x-avatar-crop");
  let crop: unknown;
  try {
    if (!header || header.length > 128) throw new Error();
    crop = JSON.parse(header);
  } catch {
    throw new AccountError("Choose a valid crop.", 400);
  }
  const coordinates = avatarCropSchema.parse(crop);
  const images = await encodeAccountAvatar(await readBoundedBody(request, AVATAR_MAX_BYTES), coordinates);
  if (request.signal.aborted) throw new AccountError("Upload cancelled.", 400);
  return NextResponse.json(await stageAccountAvatar(auth, images), { status: 201 });
});

export const PUT = accountRoute(async (request, auth) => {
  const { uploadId } = avatarFinalizeSchema.parse(await readAccountJson(request));
  await finalizeAccountAvatar(auth, uploadId);
  return NextResponse.json(await getAccountIdentity(auth));
});

export const DELETE = accountRoute(async (_request, auth) => {
  await removeAccountAvatar(auth);
  return NextResponse.json(await getAccountIdentity(auth));
});
