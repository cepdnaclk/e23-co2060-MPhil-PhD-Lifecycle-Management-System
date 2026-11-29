import sharp from "sharp";
import { AVATAR_MAX_BYTES, AVATAR_MAX_EDGE, AVATAR_MAX_PIXELS, squareCrop, type AvatarCrop } from "./avatar-crop";
import { AccountError } from "./service";

export async function encodeAccountAvatar(input: Buffer, crop: AvatarCrop) {
  if (input.length > AVATAR_MAX_BYTES) throw new AccountError("Choose an image up to 4 MB.", 413);
  const looksLikeImage = input.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ||
    input.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
    (input.toString("ascii", 0, 4) === "RIFF" && input.toString("ascii", 8, 12) === "WEBP");
  if (!looksLikeImage) throw new AccountError("Choose a JPEG, PNG or WebP image.", 415);
  try {
    const image = sharp(input, { limitInputPixels: AVATAR_MAX_PIXELS, failOn: "warning" });
    const metadata = await image.metadata();
    if (!metadata.width || !metadata.height || metadata.width > AVATAR_MAX_EDGE || metadata.height > AVATAR_MAX_EDGE ||
        (metadata.pages ?? 1) !== 1 || !["jpeg", "png", "webp"].includes(metadata.format ?? "")) {
      throw new AccountError("Choose a still image within the supported dimensions.", 422);
    }
    const oriented = await image.autoOrient().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
    const { width, height, channels } = oriented.info;
    const large = await sharp(oriented.data, { raw: { width, height, channels } })
      .extract(squareCrop(width, height, crop)).resize(384, 384).webp({ quality: 84 }).toBuffer();
    const small = await sharp(large).resize(128, 128).webp({ quality: 80 }).toBuffer();
    return { large, small };
  } catch (error) {
    if (error instanceof AccountError) throw error;
    throw new AccountError("The image could not be decoded or exceeds the supported dimensions.", 422);
  }
}
