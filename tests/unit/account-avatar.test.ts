import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { AVATAR_MAX_BYTES, DEFAULT_CROP, squareCrop } from "@/lib/account/avatar-crop";
import { encodeAccountAvatar } from "@/lib/account/avatar-image";
import { profilePatchSchema } from "@/lib/account/schemas";

describe("private profile media", () => {
  it.each(["jpeg", "png", "webp"] as const)("decodes %s, crops, and removes embedded metadata", async (format) => {
    const original = await sharp({ create: { width: 120, height: 100, channels: 3, background: "#a15c2b" } })
      .toFormat(format).withMetadata({ orientation: 6 }).toBuffer();
    const images = await encodeAccountAvatar(original, { zoom: 2, x: 1, y: -1 });
    const small = await sharp(images.small).metadata();
    const large = await sharp(images.large).metadata();
    expect(small).toMatchObject({ format: "webp", width: 128, height: 128 });
    expect(large).toMatchObject({ format: "webp", width: 384, height: 384 });
    expect(large.exif).toBeUndefined();
    expect(large.orientation).toBeUndefined();
  });

  it("rejects non-raster data, excessive bytes, and images wider than the allowed edge", async () => {
    await expect(encodeAccountAvatar(Buffer.from("<svg/>"), DEFAULT_CROP)).rejects.toMatchObject({ status: 415 });
    await expect(encodeAccountAvatar(Buffer.alloc(AVATAR_MAX_BYTES + 1), DEFAULT_CROP)).rejects.toMatchObject({ status: 413 });
    const wide = await sharp({ create: { width: 4100, height: 10, channels: 3, background: "#222" } }).png().toBuffer();
    await expect(encodeAccountAvatar(wide, DEFAULT_CROP)).rejects.toMatchObject({ status: 422 });
    expect(squareCrop(100, 80, { zoom: 2, x: 1, y: -1 })).toEqual({ left: 60, top: 0, width: 40, height: 40 });
  });

  it("allows clearing a preferred name and rejects edits to managed fields", () => {
    expect(profilePatchSchema.parse({ preferredName: "    " })).toEqual({ preferredName: null });
    expect(profilePatchSchema.parse({ preferredName: "  Alex   Silva " })).toEqual({ preferredName: "Alex Silva" });
    expect(profilePatchSchema.safeParse({ preferredName: "Alex", role: "ADMINISTRATOR" }).success).toBe(false);
    expect(profilePatchSchema.safeParse({ preferredName: "a\nb" }).success).toBe(false);
  });
});
