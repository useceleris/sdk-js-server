import { afterEach, expect, test, vi } from "vitest";
import {
  createPublisher,
  type HttpPublishRequest,
  type PublisherOptions,
} from "../../src/http-publish";
import { publisherOptions, stubFetch } from "../helpers/http-publish";

const message = { channel: "room-42", segment: "chat", payload: "hello" };

afterEach(() => vi.unstubAllGlobals());

test.each([
  {
    name: "an empty clientId",
    options: { clientId: "" },
    expected: "Invalid publisher options. clientId: Must not be empty.",
  },
  {
    name: "a clientId with a colon",
    options: { clientId: "client:one" },
    expected:
      "Invalid publisher options. clientId: Must not contain a colon, CR or LF.",
  },
  {
    name: "a clientId longer than 128 UTF-8 bytes",
    options: { clientId: "c".repeat(129) },
    expected:
      "Invalid publisher options. clientId: Must be at most 128 UTF-8 bytes.",
  },
  {
    name: "an empty signingSecret",
    options: { signingSecret: "" },
    expected: "Invalid publisher options. signingSecret: Must not be empty.",
  },
  {
    name: "a clock that is not a function",
    options: { clock: 1 },
    expected: "Invalid publisher options. clock: Must be a function.",
  },
  {
    name: "a WebSocket base URL",
    options: { baseUrl: "wss://realtime.example.com" },
    expected:
      "Invalid publisher options. baseUrl: Must be an absolute http or https URL.",
  },
  {
    name: "a relative base URL",
    options: { baseUrl: "/celeris" },
    expected:
      "Invalid publisher options. baseUrl: Must be an absolute http or https URL.",
  },
  {
    name: "a base URL with credentials",
    options: { baseUrl: "https://user:password-value@realtime.example.com" },
    expected:
      "Invalid publisher options. baseUrl: Must not contain a username, a password, a query string or a fragment.",
  },
  {
    name: "a base URL with a query string",
    options: { baseUrl: "https://realtime.example.com/?region=eu" },
    expected:
      "Invalid publisher options. baseUrl: Must not contain a username, a password, a query string or a fragment.",
  },
  {
    name: "a base URL with a fragment",
    options: { baseUrl: "https://realtime.example.com/#top" },
    expected:
      "Invalid publisher options. baseUrl: Must not contain a username, a password, a query string or a fragment.",
  },
  {
    name: "an unknown option",
    options: { fetch: () => undefined },
    expected: "Invalid publisher options. Contains an unsupported key.",
  },
])("refuses $name at construction", ({ options, expected }) => {
  const construct = () =>
    createPublisher({
      ...publisherOptions,
      ...options,
    } as unknown as PublisherOptions);

  expect(construct).toThrow(expected);
  expect(construct).toThrow(expect.objectContaining({ code: "Configuration" }));
});

test.each([
  {
    name: "a channel with a space",
    request: { channel: "room 42" },
    expected:
      "Invalid HTTP publish request. channel: Must contain only ASCII letters, digits, hyphens (-) or underscores (_).",
  },
  {
    name: "a channel of 129 characters",
    request: { channel: "c".repeat(129) },
    expected:
      "Invalid HTTP publish request. channel: Must be at most 128 characters.",
  },
  {
    name: "an empty segment",
    request: { segment: "" },
    expected: "Invalid HTTP publish request. segment: Must not be empty.",
  },
  {
    name: "a segment with LF",
    request: { segment: "chat\nroom" },
    expected:
      "Invalid HTTP publish request. segment: Must not contain CR or LF.",
  },
  {
    name: "a segment with a control character",
    request: { segment: "chat\troom" },
    expected:
      "Invalid HTTP publish request. segment: Must not contain control characters.",
  },
  {
    name: "an empty string payload",
    request: { payload: "" },
    expected: "Invalid HTTP publish request. payload: Must not be empty.",
  },
  {
    name: "an empty byte payload",
    request: { payload: new Uint8Array() },
    expected: "Invalid HTTP publish request. payload: Must not be empty.",
  },
  {
    name: "a numeric payload",
    request: { payload: 42 },
    expected:
      "Invalid HTTP publish request. payload: Must be a string or a Uint8Array.",
  },
  {
    name: "an empty message id",
    request: { messageId: "" },
    expected: "Invalid HTTP publish request. messageId: Must not be empty.",
  },
  {
    name: "a message id with a space",
    request: { messageId: "order 17" },
    expected:
      "Invalid HTTP publish request. messageId: Must contain only visible ASCII characters.",
  },
  {
    name: "a message id with a non-ASCII character",
    request: { messageId: "заказ" },
    expected:
      "Invalid HTTP publish request. messageId: Must contain only visible ASCII characters.",
  },
  {
    name: "a message id of 129 characters",
    request: { messageId: "m".repeat(129) },
    expected:
      "Invalid HTTP publish request. messageId: Must be at most 128 characters.",
  },
  {
    name: "an empty reference",
    request: { reference: "" },
    expected: "Invalid HTTP publish request. reference: Must not be empty.",
  },
  {
    name: "a reference with a space",
    request: { reference: "billing service" },
    expected:
      "Invalid HTTP publish request. reference: Must contain only visible ASCII characters.",
  },
  {
    name: "a reference with a non-ASCII character",
    request: { reference: "сервис" },
    expected:
      "Invalid HTTP publish request. reference: Must contain only visible ASCII characters.",
  },
  {
    name: "a reference of 129 characters",
    request: { reference: "r".repeat(129) },
    expected:
      "Invalid HTTP publish request. reference: Must be at most 128 characters.",
  },
  {
    name: "an unknown key",
    request: { replay: true },
    expected: "Invalid HTTP publish request. Contains an unsupported key.",
  },
])("refuses $name before any request", async ({ request, expected }) => {
  const fetchStub = stubFetch();
  const publish = createPublisher(publisherOptions).httpPublish({
    ...message,
    ...request,
  } as unknown as HttpPublishRequest);

  await expect(publish).rejects.toThrow(expected);
  await expect(publish).rejects.toMatchObject({ code: "Configuration" });
  expect(fetchStub).not.toHaveBeenCalled();
});

test.each(["messageId", "reference"])(
  "accepts a %s of 128 visible ASCII characters",
  async (field) => {
    const fetchStub = stubFetch();
    await createPublisher(publisherOptions).httpPublish({
      ...message,
      [field]: `!${"m".repeat(126)}~`,
    });

    expect(fetchStub).toHaveBeenCalledOnce();
  },
);

test.each([
  { appId: "", rule: "Must not be empty" },
  {
    appId: undefined,
    rule: "Invalid input: expected string, received undefined",
  },
  ...["app.1", "app-1", "app/1", "app 1", "appé1"].map((appId) => ({
    appId,
    rule: "Must contain only ASCII letters, digits or underscores (_)",
  })),
])("refuses the appId $appId without repeating it", ({ appId, rule }) => {
  expect(() =>
    createPublisher({ ...publisherOptions, appId } as PublisherOptions),
  ).toThrow(
    expect.objectContaining({
      code: "Configuration",
      message: `Invalid publisher options. appId: ${rule}.`,
    }),
  );
});

test("accepts a channel of 128 characters", async () => {
  const fetchStub = stubFetch();
  await createPublisher(publisherOptions).httpPublish({
    ...message,
    channel: "c".repeat(128),
  });

  expect(fetchStub).toHaveBeenCalledOnce();
});

test("refuses to publish in a runtime without fetch", async () => {
  vi.stubGlobal("fetch", undefined);

  await expect(
    createPublisher(publisherOptions).httpPublish(message),
  ).rejects.toThrow(
    expect.objectContaining({
      code: "Configuration",
      message:
        "HTTP publish requires fetch, which this runtime does not provide.",
    }),
  );
});

test("construction does not touch fetch", () => {
  vi.stubGlobal("fetch", undefined);

  expect(() => createPublisher(publisherOptions)).not.toThrow();
});
