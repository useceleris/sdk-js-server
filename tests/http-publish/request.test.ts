import { createHash, createHmac } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { createPublisher } from "../../src/http-publish";
import {
  acceptedAnswer,
  publisherOptions,
  sentRequest,
  stubFetch,
} from "../helpers/http-publish";

const message = { channel: "room-42", segment: "chat", payload: "hello" };

afterEach(() => vi.unstubAllGlobals());

function expectedSignature(signedText: string): string {
  return createHmac("sha256", publisherOptions.signingSecret)
    .update(signedText)
    .digest("hex");
} // end function expectedSignature

test("posts to the server-messages route of the production endpoint by default", async () => {
  const fetchStub = stubFetch();
  await createPublisher(publisherOptions).httpPublish(message);

  const request = sentRequest(fetchStub);
  expect(request.method).toBe("POST");
  expect(request.url).toBe(
    "https://realtime.useceleris.com/channel/app_0123456789abcdef0123456789abcdef.room-42/segments/chat/server-messages",
  );
});

test.each([
  {
    baseUrl: "http://localhost:9001",
    expected:
      "http://localhost:9001/channel/app_0123456789abcdef0123456789abcdef.room-42/segments/chat/server-messages",
  },
  {
    baseUrl: "http://localhost:9001/",
    expected:
      "http://localhost:9001/channel/app_0123456789abcdef0123456789abcdef.room-42/segments/chat/server-messages",
  },
  {
    baseUrl: "https://realtime.example.com/celeris",
    expected:
      "https://realtime.example.com/celeris/channel/app_0123456789abcdef0123456789abcdef.room-42/segments/chat/server-messages",
  },
])("posts under the given base URL $baseUrl", async ({ baseUrl, expected }) => {
  const fetchStub = stubFetch();
  await createPublisher({ ...publisherOptions, baseUrl }).httpPublish(message);

  expect(sentRequest(fetchStub).url).toBe(expected);
});

test("encodes the segment as one path segment", async () => {
  const fetchStub = stubFetch();
  await createPublisher(publisherOptions).httpPublish({
    ...message,
    segment: "team/a b?#%",
  });

  const request = sentRequest(fetchStub);
  expect(request.url).toBe(
    "https://realtime.useceleris.com/channel/app_0123456789abcdef0123456789abcdef.room-42/segments/team%2Fa%20b%3F%23%25/server-messages",
  );

  expect(request.headers["X-Celeris-Signature"]).toBe(
    expectedSignature(
      `1700000000000\nroom-42\nteam/a b?#%\n\n\n${request.headers["X-Celeris-Body-Sha256"]}`,
    ),
  );
});

test("sends the credential headers, the message id and the reference", async () => {
  const fetchStub = stubFetch();
  await createPublisher(publisherOptions).httpPublish({
    ...message,
    messageId: "order-17",
    reference: "billing:service",
  });

  const request = sentRequest(fetchStub);
  const bodySha256 = createHash("sha256").update("hello").digest("hex");
  expect(request.headers).toEqual({
    "X-Celeris-Client-Id": publisherOptions.clientId,
    "X-Celeris-Timestamp": "1700000000000",
    "X-Celeris-Body-Sha256": bodySha256,
    "X-Celeris-Signature": expectedSignature(
      `1700000000000\nroom-42\nchat\norder-17\nbilling:service\n${bodySha256}`,
    ),
    "X-Celeris-Message-Id": "order-17",
    "X-Celeris-Reference": "billing:service",
  });
});

test("signs empty lines and sends no header for an absent message id and reference", async () => {
  const fetchStub = stubFetch();
  await createPublisher(publisherOptions).httpPublish(message);

  const request = sentRequest(fetchStub);
  const bodySha256 = createHash("sha256").update("hello").digest("hex");
  expect(request.headers).toEqual({
    "X-Celeris-Client-Id": publisherOptions.clientId,
    "X-Celeris-Timestamp": "1700000000000",
    "X-Celeris-Body-Sha256": bodySha256,
    "X-Celeris-Signature": expectedSignature(
      `1700000000000\nroom-42\nchat\n\n\n${bodySha256}`,
    ),
  });
});

test.each([
  { name: "the message id", field: "messageId" },
  { name: "the reference", field: "reference" },
])("changes the signature with $name", async ({ field }) => {
  const fetchStub = stubFetch();
  const publisher = createPublisher(publisherOptions);
  await publisher.httpPublish(message);
  await publisher.httpPublish({ ...message, [field]: "value-a" });
  await publisher.httpPublish({ ...message, [field]: "value-b" });

  const signatures = [0, 1, 2].map(
    (callIndex) =>
      sentRequest(fetchStub, callIndex).headers["X-Celeris-Signature"],
  );
  expect(new Set(signatures).size).toBe(3);
});

test.each([
  {
    name: "a string, as UTF-8",
    payload: "hello-서버",
    expectedBytes: new TextEncoder().encode("hello-서버"),
  },
  {
    name: "bytes, unchanged",
    payload: Uint8Array.from([0, 255, 195, 40]),
    expectedBytes: Uint8Array.from([0, 255, 195, 40]),
  },
])(
  "sends $name as the raw body that X-Celeris-Body-Sha256 hashes",
  async ({ payload, expectedBytes }) => {
    const fetchStub = stubFetch();
    await createPublisher(publisherOptions).httpPublish({
      ...message,
      payload,
    });

    const request = sentRequest(fetchStub);
    expect(request.body).toEqual(expectedBytes);
    expect(request.headers["X-Celeris-Body-Sha256"]).toBe(
      createHash("sha256").update(request.body).digest("hex"),
    );
  },
);

test("signs with a fresh timestamp from the clock for each call", async () => {
  const fetchStub = stubFetch();
  let timestamp = 1_700_000_000_000;
  const publisher = createPublisher({
    ...publisherOptions,
    clock: () => timestamp++,
  });
  await publisher.httpPublish(message);
  await publisher.httpPublish(message);

  const first = sentRequest(fetchStub, 0);
  const second = sentRequest(fetchStub, 1);
  expect(first.headers["X-Celeris-Timestamp"]).toBe("1700000000000");
  expect(second.headers["X-Celeris-Timestamp"]).toBe("1700000000001");
  expect(second.headers["X-Celeris-Signature"]).not.toBe(
    first.headers["X-Celeris-Signature"],
  );
});

test("returns the message id and the timestamp of the server's answer", async () => {
  stubFetch();

  await expect(
    createPublisher(publisherOptions).httpPublish(message),
  ).resolves.toEqual({
    messageId: acceptedAnswer.message_id,
    timestamp: acceptedAnswer.timestamp,
  });
});

test("sends the request with redirect manual", async () => {
  const fetchStub = stubFetch();
  await createPublisher(publisherOptions).httpPublish(message);

  expect(fetchStub.mock.calls[0]?.[1]?.redirect).toBe("manual");
});
