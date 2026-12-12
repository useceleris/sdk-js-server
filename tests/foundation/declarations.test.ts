import { expect, test } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { repositoryRoot, runCommand } from "../helpers/commands";
import { usePackageFixture } from "../helpers/package-fixture";

const getFixture = usePackageFixture();
const consumerModes = [
  { name: "esm", extension: "mts", module: "NodeNext", resolution: "NodeNext" },
  { name: "cjs", extension: "cts", module: "NodeNext", resolution: "NodeNext" },
  { name: "bundler", extension: "ts", module: "ESNext", resolution: "Bundler" },
];

test("latest TypeScript resolves installed ESM, CommonJS and bundler declarations", () => {
  const { consumerDirectory } = getFixture();
  const compilerDirectory = join(repositoryRoot, "node_modules/typescript");
  const compilerPackage = JSON.parse(
    readFileSync(join(compilerDirectory, "package.json"), "utf8"),
  );
  const compiler = join(compilerDirectory, compilerPackage.bin.tsc);

  for (const mode of consumerModes) {
    const filename = `consumer-${mode.name}.${mode.extension}`;
    const configuration = join(consumerDirectory, `tsconfig-${mode.name}.json`);
    writeFileSync(
      join(consumerDirectory, filename),
      `import { createSigner, createCredentialProvider, createPublisher, HttpPublishError, type Signer, type SigningClaims, type SignedCredentials, type CredentialRequest, type Publisher, type HttpPublishResult, verifyWebhook, WebhookVerificationError, type WebhookVerification, type WebhookVerificationReason } from "@useceleris/server";
import type { CredentialProvider } from "@useceleris/client";
const claims: SigningClaims = {
  channels: { kind: "all" },
  permissions: { kind: "restricted", segments: [] },
};
const signer: Signer = createSigner({
  clientId: "test",
  signingSecret: "test",
});
const credentials: SignedCredentials = signer.sign(claims);
const provider: CredentialProvider = createCredentialProvider({
  signer,
  claims: (request: CredentialRequest) => ({
    ...claims,
    replay:
      request.replayLookbackMs !== undefined
        ? { lookbackMs: request.replayLookbackMs }
        : false,
  }),
});
const publisher: Publisher = createPublisher({
  appId: "app_0123456789abcdef0123456789abcdef",
  clientId: "test",
  signingSecret: "test",
  baseUrl: "http://localhost:9001",
});
async function publish(): Promise<HttpPublishResult | number | undefined> {
  try {
    return await publisher.httpPublish({
      channel: "room-1",
      segment: "chat",
      payload: new Uint8Array([1, 2, 3]),
      messageId: "message-1",
    });
  } catch (error) {
    if (error instanceof HttpPublishError) return error.retryAfterSeconds;
    throw error;
  }
}
const verification: WebhookVerification = {
  signatureHeader: "t=1700000000,v1=00",
  body: new Uint8Array([123, 125]),
  secret: "whsec_test",
  toleranceSeconds: 60,
  clock: () => 1_700_000_000_000,
};
function verify(): WebhookVerificationReason | undefined {
  try {
    verifyWebhook(verification);
    return undefined;
  } catch (error) {
    if (error instanceof WebhookVerificationError) return error.reason;
    throw error;
  }
}
void credentials;
void provider;
void publish;
void verify;
`,
    );

    writeFileSync(
      configuration,
      JSON.stringify({
        compilerOptions: {
          target: "ES2022",
          module: mode.module,
          moduleResolution: mode.resolution,
          strict: true,
          noEmit: true,
          types: [],
          lib: ["ES2022", "DOM"],
        },
        files: [filename],
      }),
    );

    expect(
      () =>
        runCommand(
          process.execPath,
          [compiler, "-p", configuration],
          consumerDirectory,
        ),
      mode.name,
    ).not.toThrow();
  }
});
