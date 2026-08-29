import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * GitHub signs the raw request body with the webhook secret and sends the
 * result as `X-Hub-Signature-256: sha256=<hex>`.
 */
export function signPayload(secret: string, rawBody: Buffer | string): string {
  return `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
}

export function verifySignature(
  secret: string,
  rawBody: Buffer | string,
  signature: string | undefined,
): boolean {
  if (!signature) return false;

  const expected = Buffer.from(signPayload(secret, rawBody));
  const received = Buffer.from(signature);

  // timingSafeEqual throws on a length mismatch, and the lengths are not
  // secret: a wrong-length signature is rejected without comparing.
  if (expected.length !== received.length) return false;

  return timingSafeEqual(expected, received);
}
