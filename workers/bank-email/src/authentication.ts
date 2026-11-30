import type { Header } from "postal-mime";
import type {
  AuthenticationStatus,
  BankEmailAuthentication,
} from "../../../src/lib/bank-email/protocol";

const AUTHENTICATION_STATUSES = new Set<AuthenticationStatus>([
  "pass",
  "fail",
  "softfail",
  "neutral",
  "none",
  "temperror",
  "permerror",
]);

const UNAVAILABLE: BankEmailAuthentication = {
  authservId: null,
  spf: "unavailable",
  dkim: "unavailable",
  dmarc: "unavailable",
};

function getStatus(
  clauses: string[],
  method: "spf" | "dkim" | "dmarc",
): AuthenticationStatus {
  const statuses = clauses.flatMap((clause) => {
    const match = /^\s*(spf|dkim|dmarc)\s*=\s*([a-z]+)/i.exec(clause);
    if (match?.[1]?.toLowerCase() !== method) {
      return [];
    }

    const status = match[2]?.toLowerCase() as AuthenticationStatus | undefined;
    return status && AUTHENTICATION_STATUSES.has(status) ? [status] : [];
  });

  if (statuses.length !== 1) {
    return "unavailable";
  }

  return statuses[0] ?? "unavailable";
}

export function parseCloudflareAuthenticationResults(
  headers: readonly Header[],
): BankEmailAuthentication {
  const firstHeader = headers.find(
    (header) => header.key.toLowerCase() === "authentication-results",
  );

  if (!firstHeader) {
    return UNAVAILABLE;
  }

  const [authservSegment, ...clauses] = firstHeader.value.split(";");
  const authservId = authservSegment?.trim().split(/\s+/)[0]?.toLowerCase() ?? null;

  if (authservId !== "mx.cloudflare.net") {
    return { ...UNAVAILABLE, authservId };
  }

  return {
    authservId,
    spf: getStatus(clauses, "spf"),
    dkim: getStatus(clauses, "dkim"),
    dmarc: getStatus(clauses, "dmarc"),
  };
}
