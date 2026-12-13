import { createServer, type Server } from "node:http";
import { describe, expect, it } from "vitest";
import { createPublisher } from "../../src/http-publish";
import { verificationOutcome } from "../helpers/webhook";
import {
  appId,
  clientId,
  httpBaseUrl,
  signingSecret,
  uniqueChannelReference,
  webhookPort,
  webhookSecret,
} from "./helpers/environment";

type ReceivedDelivery = {
  readonly body: Uint8Array;
  readonly signatureHeader: string;
};

type DeliveredEvent = {
  readonly type: string;
  readonly data: {
    readonly event_id?: string;
    readonly channel?: string;
    readonly segment?: string;
    readonly token_reference?: string;
    readonly payload_base64?: string;
  };
};

const DELIVERY_TIMEOUT_MILLISECONDS = 15_000;

function deliveredEvents(delivery: ReceivedDelivery): DeliveredEvent[] {
  const parsedBody = JSON.parse(new TextDecoder().decode(delivery.body)) as {
    events: DeliveredEvent[];
  };

  return parsedBody.events;
} // end function deliveredEvents

// The stack runs in Docker and reaches the host by its bridge address, so the
// server listens on all addresses and not only on loopback.
async function startWebhookReceiver(
  deliveries: ReceivedDelivery[],
): Promise<Server> {
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      if (request.method === "POST") {
        deliveries.push({
          body: new Uint8Array(Buffer.concat(chunks)),
          signatureHeader:
            request.headers["celeris-signature"]?.toString() ?? "",
        });
      }

      response.writeHead(200, { "Content-Length": "0" }).end();
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(webhookPort(), "0.0.0.0", resolve);
  });

  return server;
} // end function startWebhookReceiver

async function stopWebhookReceiver(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
} // end function stopWebhookReceiver

async function messageDelivery(
  deliveries: ReceivedDelivery[],
  messageId: string,
): Promise<{ delivery: ReceivedDelivery; event: DeliveredEvent }> {
  const deadline = Date.now() + DELIVERY_TIMEOUT_MILLISECONDS;

  while (Date.now() < deadline) {
    for (const delivery of deliveries) {
      const event = deliveredEvents(delivery).find(
        (candidate) =>
          candidate.type === "message" && candidate.data.event_id === messageId,
      );

      if (event) {
        return { delivery, event };
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  const receivedTypes = deliveries.flatMap((delivery) =>
    deliveredEvents(delivery).map((event) => event.type),
  );

  throw new Error(
    `No message delivery arrived in ${DELIVERY_TIMEOUT_MILLISECONDS} ms. ` +
      `The server received ${deliveries.length} requests with the event ` +
      `types [${receivedTypes.join(", ")}].`,
  );
} // end function messageDelivery

describe("celeris webhook delivery", () => {
  it("verifies the delivery of an httpPublish message", async () => {
    const deliveries: ReceivedDelivery[] = [];
    const server = await startWebhookReceiver(deliveries);

    try {
      const reference = uniqueChannelReference("webhook");
      const messageId = `${reference}_webhook`;
      const payload = "héllo wörld ✓";

      const result = await createPublisher({
        appId: appId(),
        clientId: clientId(),
        signingSecret: signingSecret(),
        baseUrl: httpBaseUrl(),
      }).httpPublish({
        channel: reference,
        segment: "chat",
        payload,
        messageId,
        reference: "sdk-live-webhook",
      });

      expect(result.messageId).toBe(messageId);

      const { delivery, event } = await messageDelivery(deliveries, messageId);

      expect(
        verificationOutcome({
          signatureHeader: delivery.signatureHeader,
          body: delivery.body,
          secret: webhookSecret(),
        }),
      ).toBe("Verified");

      const changedBody = delivery.body.slice();
      changedBody[0] = (changedBody[0] ?? 0) ^ 1;

      expect(
        verificationOutcome({
          signatureHeader: delivery.signatureHeader,
          body: changedBody,
          secret: webhookSecret(),
        }),
      ).toBe("SignatureMismatch");

      expect(event.data).toMatchObject({
        channel: reference,
        segment: "chat",
        token_reference: "sdk-live-webhook",
      });

      expect(
        new Uint8Array(Buffer.from(event.data.payload_base64 ?? "", "base64")),
      ).toEqual(new TextEncoder().encode(payload));
    } finally {
      await stopWebhookReceiver(server);
    }
  });
});
