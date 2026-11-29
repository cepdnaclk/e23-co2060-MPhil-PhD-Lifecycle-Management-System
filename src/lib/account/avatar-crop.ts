export const AVATAR_MAX_BYTES = 4 * 1024 * 1024;
export const AVATAR_MAX_EDGE = 4096;
export const AVATAR_MAX_PIXELS = 12_000_000;
export const AVATAR_SIZES = [128, 384] as const;
export type AvatarSize = (typeof AVATAR_SIZES)[number];
export type AvatarCrop = { zoom: number; x: number; y: number };
export const DEFAULT_CROP: AvatarCrop = { zoom: 1, x: 0, y: 0 };

export function squareCrop(width: number, height: number, crop: AvatarCrop) {
  const size = Math.max(1, Math.floor(Math.min(width, height) / crop.zoom));
  return {
    left: Math.round((width - size) * (crop.x + 1) / 2),
    top: Math.round((height - size) * (crop.y + 1) / 2),
    width: size,
    height: size,
  };
}
