import { createHmac, timingSafeEqual } from "node:crypto";

function safeCompare(first: string, second: string): boolean {
  const firstBuffer = Buffer.from(first);
  const secondBuffer = Buffer.from(second);

  return (
    firstBuffer.length === secondBuffer.length &&
    timingSafeEqual(firstBuffer, secondBuffer)
  );
}

export function verifyMetaSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  appSecret: string
): boolean {
  if (!signatureHeader) return false;

  const match = signatureHeader.match(/^sha256=([a-f0-9]{64})$/i);
  if (!match?.[1]) return false;

  const expected = createHmac("sha256", appSecret)
    .update(rawBody)
    .digest("hex");

  return safeCompare(match[1].toLowerCase(), expected.toLowerCase());
}
