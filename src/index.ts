export { ConfigurationError } from "./configuration-error";

export { createSigner } from "./signer";

export type { Signer, SignerOptions, SignedCredentials } from "./signer";

export { createCredentialProvider } from "./credential-provider";

export type { CredentialProviderOptions } from "./credential-provider";

export { createPublisher } from "./http-publish";

export type {
  Publisher,
  PublisherOptions,
  HttpPublishRequest,
  HttpPublishResult,
} from "./http-publish";

export { HttpPublishError } from "./http-publish-error";

export { verifyWebhook } from "./verify-webhook";

export type { WebhookVerification } from "./verify-webhook";

export { WebhookVerificationError } from "./webhook-verification-error";

export type { WebhookVerificationReason } from "./webhook-verification-error";

export type { CredentialRequest } from "@useceleris/client";

export type {
  SigningClaims,
  ChannelScope,
  SegmentClaim,
  SegmentPermissions,
} from "./claims";
