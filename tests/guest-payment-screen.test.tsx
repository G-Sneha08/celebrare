// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/app/events/[slug]/actions", () => ({
  refreshGuestPaymentStatusAction: vi.fn(),
}));

import { GuestPaymentScreen } from "@/components/guest-payment-screen";
import type { GuestPaymentRequestView } from "@/types/database";

const request: GuestPaymentRequestView = {
  request_id: "a41b1bb3-baae-4e8d-a4b3-e7c3456aa1b3",
  event_slug: "maya-and-arjun-wedding",
  event_name: "Maya and Arjun",
  photographer_name: "Photographer",
  payee_upi_id: "photographer@bank",
  guest_email: "guest@example.com",
  amount_paise: 9000,
  payment_reference: "C0123456789ABCDEF0123456789ABCDEF",
  transaction_reference: "T0123456789ABCDEF0123456789ABCDEF",
  status: "PAID",
  created_at: "2026-11-30T12:00:00.000Z",
  expires_at: "2026-11-30T12:05:00.000Z",
  server_now: "2026-11-30T12:06:00.000Z",
};

afterEach(cleanup);

describe("guest payment success screen", () => {
  it("shows purchased photos and their authorized temporary download links", () => {
    render(
      <GuestPaymentScreen
        demoMode={false}
        items={[{ photoId: "photo-1", pricePaise: 9000 }]}
        purchasedPhotos={[{
          photoId: "photo-1",
          previewUrl: "https://storage.example/preview?token=short-lived",
          downloadUrl: "https://storage.example/original?token=short-lived",
        }]}
        qrCodeDataUrl={null}
        request={request}
        upiUri={null}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Payment successful" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("img", { name: "Purchased photograph 1" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Download original" }).getAttribute("href"),
    ).toBe("https://storage.example/original?token=short-lived");
  });

  it("does not render a download link for an unpaid request", () => {
    render(
      <GuestPaymentScreen
        demoMode={false}
        items={[{ photoId: "photo-1", pricePaise: 9000 }]}
        purchasedPhotos={[]}
        qrCodeDataUrl={null}
        request={{ ...request, status: "PENDING" }}
        upiUri="upi://pay?pa=photographer%40bank"
      />,
    );

    expect(
      screen.queryByRole("link", { name: "Download original" }),
    ).toBeNull();
  });

  it("does not offer real UPI payment methods in demo mode", () => {
    render(
      <GuestPaymentScreen
        demoMode
        items={[{ photoId: "photo-1", pricePaise: 9000 }]}
        purchasedPhotos={[]}
        qrCodeDataUrl={null}
        request={{ ...request, status: "PENDING" }}
        upiUri={null}
      />,
    );

    expect(screen.getByText(/DEMO ONLY - NO REAL MONEY/i)).toBeTruthy();
    expect(screen.getByText(/Do not send money/i)).toBeTruthy();
    expect(screen.queryByRole("link", { name: /UPI app/i })).toBeNull();
    expect(screen.queryByRole("img", { name: /QR code/i })).toBeNull();
  });
});
