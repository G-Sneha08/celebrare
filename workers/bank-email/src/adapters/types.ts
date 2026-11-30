import type { Email } from "postal-mime";
import type { BankTransactionCandidate } from "../../../../src/lib/bank-email/protocol";

export type BankAdapter = {
  id: string;
  matches(email: Email): boolean;
  parse(email: Email): BankTransactionCandidate | null;
};
