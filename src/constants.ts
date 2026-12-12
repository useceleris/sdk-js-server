export const DEFAULT_BASE_URL = "https://realtime.useceleris.com";

// The server accepts an X-Celeris-Message-Id and an X-Celeris-Reference of 1
// to 128 visible ASCII characters.
export const MAXIMUM_PUBLISH_HEADER_LENGTH = 128;

export const MAXIMUM_CHANNEL_REFERENCE_LENGTH = 128;

// Matches MAX_CLIENT_ID_LENGTH in celeris-realtime.
export const MAXIMUM_CLIENT_ID_BYTES = 128;

// A delivery is refused when its t is more than this many seconds from now.
export const DEFAULT_WEBHOOK_TOLERANCE_SECONDS = 300;
