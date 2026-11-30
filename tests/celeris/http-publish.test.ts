import { describe, expect, it } from "vitest";
import { createPublisher } from "../../src/http-publish";
import {
  allPermissionClaims,
  appId,
  clientId,
  connectedChannel,
  httpBaseUrl,
  nextMessage,
  signingSecret,
  uniqueChannelReference,
} from "./helpers/environment";

describe("celeris HTTP publish", () => {
  it("delivers an httpPublish message to a subscribed client", async () => {
    const reference = uniqueChannelReference("http");
    const receiver = await connectedChannel(
      reference,
      allPermissionClaims(reference),
    );

    try {
      receiver.segment("chat").subscribe();
      // A subscription has no readiness signal, so give the join time.
      await new Promise((resolve) => setTimeout(resolve, 1_500));

      const delivery = nextMessage(
        receiver.segment("chat"),
        () => true,
        "the HTTP publish",
      );
      const messageId = `${reference}_http`;
      const result = await createPublisher({
        appId: appId(),
        clientId: clientId(),
        signingSecret: signingSecret(),
        baseUrl: httpBaseUrl(),
      }).httpPublish({
        channel: reference,
        segment: "chat",
        payload: "hello over HTTP-서버",
        messageId,
        reference: "http-publisher",
      });
      const message = await delivery;

      expect(result.messageId).toBe(messageId);
      expect(message.messageId).toBe(messageId);
      expect(message.tokenReference).toBe("http-publisher");
      expect(new TextDecoder().decode(message.payload)).toBe(
        "hello over HTTP-서버",
      );
    } finally {
      await receiver.close();
    }
  });

  it("refuses an app id that is not the app of the API key", async () => {
    await expect(
      createPublisher({
        appId: "app_00000000000000000000000000000000",
        clientId: clientId(),
        signingSecret: signingSecret(),
        baseUrl: httpBaseUrl(),
      }).httpPublish({
        channel: uniqueChannelReference("http-app"),
        segment: "chat",
        payload: "refused",
      }),
    ).rejects.toMatchObject({
      code: "HttpPublish",
      status: 403,
      serverMessage: "API key is not for this app id",
    });
  });
});
