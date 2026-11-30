export function getPaymentRemainingMs(
  expiresAt: string,
  serverNow: string,
): number {
  const expiryTime = Date.parse(expiresAt);
  const serverTime = Date.parse(serverNow);

  if (!Number.isFinite(expiryTime) || !Number.isFinite(serverTime)) {
    throw new Error("The payment request contains an invalid server timestamp.");
  }

  return Math.max(0, expiryTime - serverTime);
}
