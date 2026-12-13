import { vi, type Mock } from "vitest";

export const publisherOptions = {
  appId: "app_0123456789abcdef0123456789abcdef",
  clientId: "synthetic-client",
  signingSecret: "synthetic-secret",
  clock: () => 1_700_000_000_000,
};

export const acceptedAnswer = {
  message_id: "message-1",
  timestamp: "2026-11-14T12:00:00.123456789+00:00",
};

export type FetchStub = Mock<typeof fetch>;

export type SentRequest = {
  readonly url: string;
  readonly method: string | undefined;
  readonly headers: Record<string, string>;
  readonly body: Uint8Array;
};

// Each call gets a new Response, because a body can be read only once.
export function stubFetch(
  respond: () => Response = () =>
    Response.json(acceptedAnswer, { status: 202 }),
): FetchStub {
  const fetchStub: FetchStub = vi.fn(() => Promise.resolve(respond()));
  vi.stubGlobal("fetch", fetchStub);

  return fetchStub;
} // end function stubFetch

export function sentRequest(fetchStub: FetchStub, callIndex = 0): SentRequest {
  const call = fetchStub.mock.calls[callIndex];

  if (call === undefined) {
    throw new Error(`fetch was not called ${callIndex + 1} times`);
  }

  const [url, init] = call;

  return {
    url: url as string,
    method: init?.method,
    headers: init?.headers as Record<string, string>,
    body: init?.body as Uint8Array,
  };
} // end function sentRequest
