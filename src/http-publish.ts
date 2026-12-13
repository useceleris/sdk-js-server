import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { hex } from "@scure/base";
import { z } from "zod";
import { channelReferenceSchema, httpPublishSegmentSchema } from "./claims";
import { ConfigurationError } from "./configuration-error";
import { DEFAULT_BASE_URL, MAXIMUM_PUBLISH_HEADER_LENGTH } from "./constants";
import { HttpPublishError } from "./http-publish-error";
import { describeParseError } from "./parse-error";
import { signerOptionsSchema } from "./signer";
import { readClockTimestamp } from "./validation";

const appIdSchema = z
  .string()
  .min(1, "Must not be empty")
  .refine(
    (value) => !/[^a-zA-Z0-9_]/.test(value),
    "Must contain only ASCII letters, digits or underscores (_)",
  );

// The path is appended to baseUrl, so a query string or a fragment would end
// up in the middle of the request URL.
const baseUrlSchema = z
  .url({
    protocol: /^https?$/,
    error: "Must be an absolute http or https URL",
    abort: true,
  })
  .refine((baseUrl) => {
    const url = new URL(baseUrl);

    return url.username === "" && url.password === "" && !/[?#]/.test(baseUrl);
  }, "Must not contain a username, a password, a query string or a fragment");

const publisherOptionsSchema = signerOptionsSchema.extend({
  appId: appIdSchema,
  baseUrl: baseUrlSchema.default(DEFAULT_BASE_URL),
});

const publishHeaderValueSchema = z
  .string()
  .min(1, "Must not be empty")
  .max(
    MAXIMUM_PUBLISH_HEADER_LENGTH,
    `Must be at most ${MAXIMUM_PUBLISH_HEADER_LENGTH} characters`,
  )
  .regex(/^[!-~]+(?![\s\S])/, "Must contain only visible ASCII characters");

const httpPublishRequestSchema = z.strictObject({
  channel: channelReferenceSchema,
  segment: httpPublishSegmentSchema,
  payload: z
    .union(
      [
        z.string(),
        z.custom<Uint8Array>((value) => value instanceof Uint8Array),
      ],
      "Must be a string or a Uint8Array",
    )
    .refine((payload) => payload.length > 0, "Must not be empty"),
  messageId: publishHeaderValueSchema.optional(),
  reference: publishHeaderValueSchema.optional(),
});

export type PublisherOptions = z.input<typeof publisherOptionsSchema>;

export type HttpPublishRequest = z.input<typeof httpPublishRequestSchema>;

export type HttpPublishResult = {
  readonly messageId: string;
  readonly timestamp: string;
};

export type Publisher = {
  httpPublish(request: HttpPublishRequest): Promise<HttpPublishResult>;
};

export function createPublisher(options: PublisherOptions): Publisher {
  const parsedOptions = publisherOptionsSchema.safeParse(options);

  if (!parsedOptions.success) {
    throw new ConfigurationError(
      describeParseError("publisher options", parsedOptions.error),
    );
  }

  const { appId, baseUrl, clientId, signingSecret, clock } = parsedOptions.data;
  const baseUrlWithoutTrailingSlash = baseUrl.replace(/\/+$/, "");

  return {
    async httpPublish(request: HttpPublishRequest): Promise<HttpPublishResult> {
      const parsedRequest = httpPublishRequestSchema.safeParse(request);

      if (!parsedRequest.success) {
        throw new ConfigurationError(
          describeParseError("HTTP publish request", parsedRequest.error),
        );
      }

      if (typeof fetch !== "function") {
        throw new ConfigurationError(
          "HTTP publish requires fetch, which this runtime does not provide.",
        );
      }

      const { channel, segment, payload, messageId, reference } =
        parsedRequest.data;

      const timestamp = String(readClockTimestamp(clock));
      const encoder = new TextEncoder();

      // fetch takes only a view of an ArrayBuffer, and a caller's array can be
      // a view of a SharedArrayBuffer, so the bytes are copied into one.
      const body =
        typeof payload === "string"
          ? encoder.encode(payload)
          : new Uint8Array(payload);

      const bodySha256 = hex.encode(sha256(body));

      // No value can hold a line feed, so the signed text has one reading.
      const signedText = [
        timestamp,
        channel,
        segment,
        messageId ?? "",
        reference ?? "",
        bodySha256,
      ].join("\n");

      const signature = hex.encode(
        hmac(sha256, encoder.encode(signingSecret), encoder.encode(signedText)),
      );

      const headers: Record<string, string> = {
        "X-Celeris-Client-Id": clientId,
        "X-Celeris-Timestamp": timestamp,
        "X-Celeris-Body-Sha256": bodySha256,
        "X-Celeris-Signature": signature,
      };

      if (messageId !== undefined) {
        headers["X-Celeris-Message-Id"] = messageId;
      }

      if (reference !== undefined) {
        headers["X-Celeris-Reference"] = reference;
      }

      // The signed headers go only to the host of the base URL, so a 3xx answer is a refusal.
      const response = await fetch(
        `${baseUrlWithoutTrailingSlash}/channel/${appId}.${channel}/segments/${encodeURIComponent(segment)}/server-messages`,
        { method: "POST", headers, body, redirect: "manual" },
      );

      if (!response.ok) {
        throw await readRefusal(response);
      }

      const answer = (await response.json()) as {
        message_id: string;
        timestamp: string;
      };

      return { messageId: answer.message_id, timestamp: answer.timestamp };
    }, // end method httpPublish
  };
} // end function createPublisher

// The server answers a refusal with JSON that has a message, and a refused
// message rate also with retry_after_seconds and a Retry-After header.
async function readRefusal(response: Response): Promise<HttpPublishError> {
  let answer: unknown;

  try {
    answer = await response.json();
  } catch {
    answer = undefined;
  }

  const fields =
    typeof answer === "object" && answer !== null
      ? (answer as Record<string, unknown>)
      : {};

  const retryAfterHeader = response.headers.get("Retry-After");
  let retryAfterSeconds: number | undefined;

  if (Number.isSafeInteger(fields.retry_after_seconds)) {
    retryAfterSeconds = fields.retry_after_seconds as number;
  } else if (retryAfterHeader !== null && /^\d+$/.test(retryAfterHeader)) {
    retryAfterSeconds = Number(retryAfterHeader);
  }

  return new HttpPublishError({
    status: response.status,
    serverMessage:
      typeof fields.message === "string" ? fields.message : undefined,
    retryAfterSeconds,
  });
} // end function readRefusal
