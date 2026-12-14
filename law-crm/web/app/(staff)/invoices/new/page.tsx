"use client";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { InvoiceForm } from "@/components/InvoiceForm";
import { PageHeader } from "@/components/ui";

function NewInvoice() {
  const router = useRouter();
  const p = useSearchParams();
  return (
    <>
      <PageHeader back={{ href: "/invoices", label: "Invoices" }} title="New invoice" subtitle="Saved as a draft; you can review it before sending." />
      <InvoiceForm initial={{ clientId: p.get("clientId"), feeAgreementId: p.get("feeAgreementId") }} onSaved={(inv) => router.push(`/invoices/${inv.id}`)} />
    </>
  );
}

export default function Page() {
  return <Suspense><NewInvoice /></Suspense>;
}
