import { z } from "zod";
import {
  MAXIMUM_CHANNEL_REFERENCE_LENGTH,
  MAXIMUM_CLIENT_ID_BYTES,
} from "./constants";

function utf8ByteLength(value: string): number {
  let bytes = 0;

  for (const character of value) {
    const code = character.codePointAt(0)!;
    bytes += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
  }

  return bytes;
} // end function utf8ByteLength

// TextEncoder would silently turn an unpaired surrogate into U+FFFD, so the
// signed bytes would no longer match what the caller passed. Unicode mode
// matches only lone surrogates; valid pairs pass.
const wellFormedStringSchema = z
  .string()
  .min(1, "Must not be empty")
  .refine(
    (value) => !/[\uD800-\uDFFF]/u.test(value),
    "Must not contain unpaired UTF-16 surrogates",
  );

const identifierSchema = wellFormedStringSchema.regex(
  /^[^\r\n]+(?![\s\S])/u,
  "Must not contain CR or LF",
);

const colonFreeIdentifierSchema = wellFormedStringSchema.regex(
  /^[^:\r\n]+(?![\s\S])/u,
  "Must not contain a colon, CR or LF",
);

export const clientIdSchema = colonFreeIdentifierSchema.refine(
  (value) => utf8ByteLength(value) <= MAXIMUM_CLIENT_ID_BYTES,
  `Must be at most ${MAXIMUM_CLIENT_ID_BYTES} UTF-8 bytes`,
);

export const segmentIdSchema = identifierSchema;

function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) return true;
  }

  return false;
} // end function hasControlCharacter

// HTTP publish rejects any Unicode control character (U+0000-U+001F, U+007F-U+009F).
export const httpPublishSegmentSchema = segmentIdSchema.refine(
  (value) => !hasControlCharacter(value),
  "Must not contain control characters",
);

export const signingSecretSchema = wellFormedStringSchema;

export const timestampSchema = z.int().min(1).max(253402300799999);

const lookbackSchema = z.int().min(0).max(4294967295);

export const channelReferenceSchema = z
  .string()
  .min(1, "Must not be empty")
  .max(
    MAXIMUM_CHANNEL_REFERENCE_LENGTH,
    `Must be at most ${MAXIMUM_CHANNEL_REFERENCE_LENGTH} characters`,
  )
  .regex(
    /^[a-zA-Z0-9_-]+(?![\s\S])/,
    "Must contain only ASCII letters, digits, hyphens (-) or underscores (_)",
  );

const restrictedChannelReferencesSchema = z
  .array(channelReferenceSchema)
  .min(1, "Must list at least one channel reference")
  .refine(
    (references) => new Set(references).size === references.length,
    "Must not repeat a channel reference",
  )
  .readonly();

const channelScopeSchema = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("all") }),
    z.object({
      kind: z.literal("restricted"),
      references: restrictedChannelReferencesSchema,
    }),
  ])
  .readonly();

const permissionFields = { read: z.boolean(), write: z.boolean() };
const segmentClaimSchema = z
  .object({ segmentId: segmentIdSchema, ...permissionFields })
  .readonly();
const segmentPermissionsSchema = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("all"), ...permissionFields }),
    z.object({
      kind: z.literal("restricted"),
      segments: z
        .array(segmentClaimSchema)
        .refine(
          (segments) =>
            new Set(segments.map((segment) => segment.segmentId)).size ===
            segments.length,
          "Must not repeat a segment ID",
        )
        .readonly(),
    }),
  ])
  .readonly();

const replaySchema = z.union(
  [z.boolean(), z.object({ lookbackMs: lookbackSchema }).readonly()],
  "Must be a boolean or an object with an integer lookbackMs",
);

export const signingClaimsSchema = z
  .object({
    channels: channelScopeSchema,
    permissions: segmentPermissionsSchema,
    reference: colonFreeIdentifierSchema.optional(),
    replay: replaySchema.default(false),
    allowEcho: z.boolean().default(false),
  })
  .readonly();

export type ChannelScope = z.infer<typeof channelScopeSchema>;

export type SegmentClaim = z.infer<typeof segmentClaimSchema>;

export type SegmentPermissions = z.infer<typeof segmentPermissionsSchema>;

export type SigningClaims = z.input<typeof signingClaimsSchema>;

export type TokenPermission = {
  readonly read: boolean;
  readonly write: boolean;
};

export type TokenPayload = {
  readonly timestamp: number;
  readonly reference?: string;
  readonly channel_references: readonly string[] | null;
  readonly token_permission:
    | TokenPermission
    | readonly (TokenPermission & { readonly segment_id: string })[];
  readonly replay: boolean | number;
  readonly allow_echo: boolean;
};
