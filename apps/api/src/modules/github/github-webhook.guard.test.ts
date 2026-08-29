import { describe, expect, it } from "vitest";
import type { ExecutionContext } from "@nestjs/common";
import { GithubWebhookGuard } from "./github-webhook.guard.js";
import { signPayload, verifySignature } from "./webhook-signature.js";
import type { ConfigService } from "../../config/config.service.js";

const SECRET = "It's a Secret to Everybody";
const PAYLOAD = JSON.stringify({ action: "opened", number: 7 });

function contextFor(request: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function guardWith(secret: string | undefined): GithubWebhookGuard {
  return new GithubWebhookGuard({ githubWebhookSecret: secret } as ConfigService);
}

function requestFor(body: string, signature?: string) {
  return {
    rawBody: Buffer.from(body),
    headers: signature ? { "x-hub-signature-256": signature } : {},
  };
}

describe("verifySignature", () => {
  it("matches GitHub's documented example", () => {
    // From GitHub's webhook docs, so this pins the algorithm itself and not
    // just our own implementation agreeing with itself.
    expect(signPayload(SECRET, "Hello, World!")).toBe(
      "sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17",
    );
  });

  it("accepts a correctly signed body", () => {
    expect(verifySignature(SECRET, PAYLOAD, signPayload(SECRET, PAYLOAD))).toBe(true);
  });

  it("rejects a tampered body", () => {
    const signature = signPayload(SECRET, PAYLOAD);
    const tampered = JSON.stringify({ action: "opened", number: 8 });

    expect(verifySignature(SECRET, tampered, signature)).toBe(false);
  });

  it("rejects a signature made with the wrong secret", () => {
    expect(verifySignature(SECRET, PAYLOAD, signPayload("wrong", PAYLOAD))).toBe(false);
  });

  it("rejects a missing or malformed signature without throwing", () => {
    expect(verifySignature(SECRET, PAYLOAD, undefined)).toBe(false);
    expect(verifySignature(SECRET, PAYLOAD, "")).toBe(false);
    expect(verifySignature(SECRET, PAYLOAD, "sha256=short")).toBe(false);
    expect(verifySignature(SECRET, PAYLOAD, "garbage")).toBe(false);
  });

  it("signs the exact bytes received, not a re-serialization", () => {
    // GitHub's JSON is not formatted the way JSON.stringify would format it.
    // Verifying the parsed-and-reserialized body — as this guard used to —
    // fails on any payload whose whitespace or key order differs.
    const asSent = '{"action": "opened", "number": 7}';
    const signature = signPayload(SECRET, asSent);

    expect(verifySignature(SECRET, asSent, signature)).toBe(true);
    expect(verifySignature(SECRET, JSON.stringify(JSON.parse(asSent)), signature)).toBe(
      false,
    );
  });
});

describe("GithubWebhookGuard", () => {
  it("admits a correctly signed request", () => {
    const request = requestFor(PAYLOAD, signPayload(SECRET, PAYLOAD));

    expect(guardWith(SECRET).canActivate(contextFor(request))).toBe(true);
  });

  it("turns away a tampered body", () => {
    const signature = signPayload(SECRET, PAYLOAD);
    const request = requestFor('{"action":"closed"}', signature);

    expect(guardWith(SECRET).canActivate(contextFor(request))).toBe(false);
  });

  it("turns away an unsigned request when a secret is configured", () => {
    expect(guardWith(SECRET).canActivate(contextFor(requestFor(PAYLOAD)))).toBe(false);
  });

  it("turns away a request whose raw body was not captured", () => {
    const request = { headers: { "x-hub-signature-256": signPayload(SECRET, PAYLOAD) } };

    expect(guardWith(SECRET).canActivate(contextFor(request))).toBe(false);
  });

  it("falls through when no secret is configured", () => {
    expect(guardWith(undefined).canActivate(contextFor(requestFor(PAYLOAD)))).toBe(true);
  });
});
