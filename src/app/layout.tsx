
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Celebrare — your photos, their memories",
    template: "%s | Celebrare",
  },
  description:
    "Share event photography with beautiful galleries and receive payments directly to your UPI account.",
};

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <html data-scroll-behavior="smooth" lang="en">
      <body>
        {children}
        <Toaster position="top-center" richColors />
      </body>
    </html>
  );
}