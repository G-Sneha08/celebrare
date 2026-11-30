import type { Metadata } from "next";
import { connection } from "next/server";
import { PhotographerSettings } from "@/components/photographer-settings";
import {
  requestPhotographerEmailChangeAction,
  updatePhotographerProfileAction,
} from "@/app/dashboard/settings/actions";
import { getCurrentPhotographer } from "@/lib/auth/photographer";
import { getServerEnvironment } from "@/lib/server-env";
import { WorkspaceUnavailable } from "@/components/workspace-unavailable";

export const metadata: Metadata = {
  title: "Photographer settings",
};

export const instant = false;

export default async function PhotographerSettingsPage() {
  await connection();
  const photographer = await getCurrentPhotographer();

  if (!photographer) {
    return <WorkspaceUnavailable />;
  }

  const environment = getServerEnvironment();
  const bankEmailDomainConfigured = Boolean(environment.BANK_EMAIL_DOMAIN);

  return (
    <PhotographerSettings
      bankEmailDomainConfigured={bankEmailDomainConfigured}
      bankSenderAllowlist={photographer.bankSenderAllowlist}
      email={photographer.email}
      incomingEmailAddress={
        environment.BANK_EMAIL_DOMAIN
          ? `${photographer.incomingEmailAlias}@${environment.BANK_EMAIL_DOMAIN}`
          : null
      }
      incomingEmailAlias={photographer.incomingEmailAlias}
      requestEmailChangeAction={requestPhotographerEmailChangeAction}
      name={photographer.name}
      updateProfileAction={updatePhotographerProfileAction}
      upiId={photographer.upiId}
      workerAuthenticationConfigured={Boolean(environment.WORKER_HMAC_SECRET)}
    />
  );
}
