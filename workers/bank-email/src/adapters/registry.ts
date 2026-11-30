import type { BankAdapter } from "./types";

// Add adapters only after their bank format and sender identity are verified.
export const bankAdapters: readonly BankAdapter[] = [];

export function parseWithBankAdapters(email: Parameters<BankAdapter["parse"]>[0]) {
  const matches = bankAdapters.filter((adapter) => adapter.matches(email));

  if (matches.length !== 1) {
    return null;
  }

  const [adapter] = matches;
  const transaction = adapter.parse(email);

  return transaction ? { parserId: adapter.id, transaction } : null;
}
