import type { Metadata } from "next";
import { connection } from "next/server";
import { TransactionHistory } from "@/components/transaction-history";
import { getCurrentPhotographer } from "@/lib/auth/photographer";
import { getPhotographerTransactionHistory } from "@/services/transaction-history";
import { WorkspaceUnavailable } from "@/components/workspace-unavailable";

export const metadata: Metadata = {
  title: "Transaction history",
};

export const instant = false;

type TransactionHistoryPageProps = {
  searchParams: Promise<{ page?: string | string[] }>;
};

export default async function PhotographerTransactionHistoryPage({
  searchParams,
}: TransactionHistoryPageProps) {
  await connection();
  const photographer = await getCurrentPhotographer();

  if (!photographer) {
    return <WorkspaceUnavailable />;
  }

  const params = await searchParams;
  const pageValue = Array.isArray(params.page) ? params.page[0] : params.page;
  const pageNumber = pageValue && /^\d{1,6}$/.test(pageValue)
    ? Number(pageValue)
    : 1;
  const history = await getPhotographerTransactionHistory(
    photographer.id,
    photographer.name,
    pageNumber,
  );

  return (
    <TransactionHistory
      {...history}
      photographerName={photographer.name}
    />
  );
}
