import { handleDemoBankNotification } from "@/lib/bank-email/demo-endpoint";

export async function POST(request: Request) {
  return handleDemoBankNotification(request);
}
