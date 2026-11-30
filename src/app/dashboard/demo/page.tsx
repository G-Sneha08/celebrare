import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { DemoSimulator } from "@/components/demo-simulator";
import { runDemoScenarioAction } from "@/app/dashboard/demo/actions";
import { getCurrentPhotographer } from "@/lib/auth/photographer";
import { getServerEnvironment } from "@/lib/server-env";
import { getDemoDashboardData } from "@/services/demo-dashboard";
import { WorkspaceUnavailable } from "@/components/workspace-unavailable";

export const metadata: Metadata = {
  title: "Development demo simulator",
};

export const instant = false;

export default async function DemoPage() {
  await connection();
  const environment = getServerEnvironment();

  if (
    process.env.NODE_ENV !== "development" ||
    environment.DEMO_MODE !== "true"
  ) {
    notFound();
  }

  const photographer = await getCurrentPhotographer();
  if (!photographer) {
    return <WorkspaceUnavailable />;
  }

  const demoData = await getDemoDashboardData(photographer.id);
  const simulatorConfigured = Boolean(
    environment.DEMO_SIMULATOR_SECRET &&
      environment.DEMO_SIMULATOR_SECRET.length >= 32 &&
      environment.BANK_EMAIL_DOMAIN &&
    environment.BANK_EMAIL_DOMAIN.endsWith(".invalid") &&
      environment.SUPABASE_URL &&
      environment.SUPABASE_SECRET_KEY,
  );

  return (
    <DemoSimulator
      action={runDemoScenarioAction}
      events={demoData.events}
      requests={demoData.requests}
      sourceTransactions={demoData.sourceTransactions}
      photographerName={photographer.name}
      simulatorConfigured={simulatorConfigured}
    />
  );
}
