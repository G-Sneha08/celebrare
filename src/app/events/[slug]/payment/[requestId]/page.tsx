import type { Metadata } from "next";
import QRCode from "qrcode";
import { notFound } from "next/navigation";
import { z } from "zod";
import { GuestPaymentScreen } from "@/components/guest-payment-screen";
import { getGuestSessionId } from "@/lib/payments/guest-session";
import { createUpiPaymentUri } from "@/lib/payments/upi";
import { getServerEnvironment } from "@/lib/server-env";
import {
  getGuestPaymentRequest,
  getGuestPurchasedPhotos,
} from "@/services/guest-payment";

export const metadata: Metadata = {
  title: "Payment request",
};

export const instant = false;

type GuestPaymentPageProps = {
  params: Promise<{ slug: string; requestId: string }>;
};

const requestIdSchema = z.string().uuid();

export default async function GuestPaymentPage({
  params,
}: GuestPaymentPageProps) {
  const { slug, requestId } = await params;
  const environment = getServerEnvironment();
  const demoMode =
    process.env.NODE_ENV === "development" &&
    environment.DEMO_MODE === "true";
  const requestIdValidation = requestIdSchema.safeParse(requestId);
  const guestSessionId = await getGuestSessionId();

  if (!requestIdValidation.success || !guestSessionId) {
    notFound();
  }

  const payment = await getGuestPaymentRequest(
    requestIdValidation.data,
    guestSessionId,
  );

  if (!payment || payment.request.event_slug !== slug) {
    notFound();
  }

  const purchasedPhotos =
    payment.request.status === "PAID"
      ? await getGuestPurchasedPhotos(
          requestIdValidation.data,
          guestSessionId,
        )
      : [];

  if (payment.request.status === "PAID" && purchasedPhotos.length === 0) {
    throw new Error("Verified payment has no authorized purchase items.");
  }

  let upiUri: string | null = null;
  let qrCodeDataUrl: string | null = null;

  if (payment.request.status === "PENDING" && !demoMode) {
    upiUri = createUpiPaymentUri({
      upiId: payment.request.payee_upi_id,
      payeeName: payment.request.photographer_name,
      amountPaise: payment.request.amount_paise,
      paymentReference: payment.request.payment_reference,
      transactionReference: payment.request.transaction_reference,
    });
    qrCodeDataUrl = await QRCode.toDataURL(upiUri, {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 260,
    });
  }

  return (
    <GuestPaymentScreen
      items={payment.items}
      qrCodeDataUrl={qrCodeDataUrl}
      request={payment.request}
      purchasedPhotos={purchasedPhotos}
      demoMode={demoMode}
      upiUri={upiUri}
    />
  );
}
