import type { Email } from "postal-mime";
import type { BankAdapter } from "./types";
import type { BankTransactionCandidate } from "../../../../src/lib/bank-email/protocol";

function getBodyValue(text: string, label: string): string | null {
  const line = text
    .split(/\r?\n/)
    .find((candidate) => candidate.startsWith(`${label}:`));
  return line?.slice(label.length + 1).trim() || null;
}

export function amountTextToPaise(value: string | null): number | null {
  if (!value) {
    return null;
  }

  const match = /^INR\s+(\d{1,9})(?:\.(\d{1,2}))?$/i.exec(value.trim());
  if (!match) {
    return null;
  }

  const rupees = BigInt(match[1]);
  const paise = BigInt((match[2] ?? "").padEnd(2, "0") || "0");
  const amount = rupees * BigInt(100) + paise;

  if (amount < BigInt(1) || amount > BigInt(2_147_483_647)) {
    return null;
  }

  return Number(amount);
}

function parseTrustedTestTimestamp(
  value: string | null,
): { timestamp: string | null; trustworthy: boolean } {
  if (!value || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) {
    return { timestamp: null, trustworthy: false };
  }

  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) {
    return { timestamp: null, trustworthy: false };
  }

  return { timestamp: parsed.toISOString(), trustworthy: true };
}

export const testDataOnlyAdapter: BankAdapter = {
  id: "TEST DATA ONLY",
  matches(email: Email) {
    return email.headers.some(
      (header) =>
        header.key === "x-celebrare-test-data-only" &&
        header.value.trim() === "true",
    );
  },
  parse(email: Email): BankTransactionCandidate | null {
    const transactionId = getBodyValue(email.text ?? "", "TEST Transaction ID");
    const amountPaise = amountTextToPaise(
      getBodyValue(email.text ?? "", "TEST Amount"),
    );
    const creditedUpiId = getBodyValue(
      email.text ?? "",
      "TEST Credited UPI ID",
    );
    const timestamp = parseTrustedTestTimestamp(
      getBodyValue(email.text ?? "", "TEST Transaction Timestamp"),
    );

    if (!transactionId || !amountPaise || !creditedUpiId || !timestamp.timestamp) {
      return null;
    }

    return {
      transactionId,
      amountPaise,
      creditedUpiId,
      payerUpiId: getBodyValue(email.text ?? "", "TEST Payer UPI ID"),
      paymentReference: getBodyValue(email.text ?? "", "TEST Payment Reference"),
      transactionAt: timestamp.timestamp,
      timestampTrustworthy: timestamp.trustworthy,
    };
  },
};
