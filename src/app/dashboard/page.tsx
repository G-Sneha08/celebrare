import type { Metadata } from "next";
import { connection } from "next/server";
import { Dashboard } from "@/components/dashboard";
import { WorkspaceUnavailable } from "@/components/workspace-unavailable";
import { getCurrentPhotographer } from "@/lib/auth/photographer";
import { getServerEnvironment } from "@/lib/server-env";
import { getDashboardData } from "@/services/dashboard";
import { getPhotographerEvents } from "@/services/events";

export const metadata: Metadata = {
  title: "Dashboard",
};

export const instant = false;

export default async function DashboardPage() {
  await connection();
  const photographer = await getCurrentPhotographer();

  if (!photographer) {
    return <WorkspaceUnavailable />;
  }

  const environment = getServerEnvironment();
  const [dashboardData, events] = await Promise.all([
    getDashboardData(photographer.id),
    getPhotographerEvents(photographer.id),
  ]);

  return (
    <Dashboard
      dashboardData={dashboardData}
      email={photographer.email}
      events={events.slice(0, 3)}
      demoModeAvailable={
        process.env.NODE_ENV === "development" &&
        environment.DEMO_MODE === "true"
      }
      name={photographer.name}
      upiId={photographer.upiId}
    />
  );
}
