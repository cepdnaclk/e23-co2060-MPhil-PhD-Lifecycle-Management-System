import { z } from "zod";
import { ACCOUNT_MOTIONS, ACCOUNT_THEMES } from "./model";

export const preferredNameSchema = z.string().max(160).transform((value) =>
  value.normalize("NFC").trim().replace(/[^\S\r\n]+/gu, " "),
).pipe(z.string().max(80, "Use 80 characters or fewer.")
  .refine((value) => !/[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(value), "Use a single line without control characters."))
  .transform((value) => value || null);

export const profilePatchSchema = z.strictObject({ preferredName: preferredNameSchema.nullable() });

export const preferencePatchSchema = z.strictObject({
  theme: z.enum(ACCOUNT_THEMES).nullable().optional(),
  motion: z.enum(ACCOUNT_MOTIONS).nullable().optional(),
  landingPage: z.string().max(100).nullable().optional(),
  sidebarExpanded: z.boolean().nullable().optional(),
}).refine((value) => Object.keys(value).length > 0);

export const avatarCropSchema = z.strictObject({
  zoom: z.number().finite().min(1).max(3),
  x: z.number().finite().min(-1).max(1),
  y: z.number().finite().min(-1).max(1),
});

export const avatarFinalizeSchema = z.strictObject({ uploadId: z.uuidv4() });
