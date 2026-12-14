import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Law Office CRM", description: "Clients, documents, e-signatures and invoices" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
