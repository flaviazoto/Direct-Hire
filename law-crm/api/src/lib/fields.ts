import type { Client, FeeAgreement } from "@prisma/client";
import { config } from "./config";
import { formatMoney } from "./codes";

export const BUILT_IN_FIELDS = [
  { key: "client.name", label: "Client name" },
  { key: "client.email", label: "Client email" },
  { key: "client.phone", label: "Client phone" },
  { key: "client.taxId", label: "Client tax ID / ID number" },
  { key: "client.address", label: "Client address" },
  { key: "office.name", label: "Office name" },
  { key: "office.email", label: "Office email" },
  { key: "today", label: "Today's date" },
  { key: "fee.title", label: "Fee agreement title" },
  { key: "fee.type", label: "Fee type" },
  { key: "fee.terms", label: "Fee terms in words" },
  { key: "fee.amount", label: "Fixed / retainer amount" },
  { key: "fee.hourly", label: "Hourly rate" },
  { key: "fee.percentage", label: "Contingency percentage" },
  { key: "fee.notes", label: "Fee notes" },
] as const;

const FEE_TYPE: Record<FeeAgreement["type"], string> = {
  FIXED: "Fixed fee",
  HOURLY: "Hourly",
  CONTINGENCY: "Contingency",
  RETAINER: "Retainer",
};

export function builtInValues(client: Client | null, fee: FeeAgreement | null): Record<string, string> {
  const v: Record<string, string> = {
    "office.name": config.officeName,
    "office.email": config.officeEmail,
    today: new Date().toLocaleDateString("en-US", { dateStyle: "long" }),
  };
  if (client) {
    Object.assign(v, {
      "client.name": client.name,
      "client.email": client.email ?? "",
      "client.phone": client.phone ?? "",
      "client.taxId": client.taxId ?? "",
      "client.address": client.address ?? "",
    });
  }
  if (fee) {
    const m = (c: number | null) => (c != null ? formatMoney(c, config.currency) : "");
    const terms = {
      FIXED: `a fixed fee of ${m(fee.amountCents)}`,
      RETAINER: `a retainer of ${m(fee.amountCents)}`,
      HOURLY: `${m(fee.hourlyCents)} per hour${fee.amountCents ? `, with an advance of ${m(fee.amountCents)}` : ""}`,
      CONTINGENCY: `${fee.percentage ?? 0}% of the amount recovered${fee.amountCents ? `, plus ${m(fee.amountCents)} upfront` : ""}`,
    }[fee.type];
    Object.assign(v, {
      "fee.terms": terms,
      "fee.title": fee.title,
      "fee.type": FEE_TYPE[fee.type],
      "fee.amount": fee.amountCents != null ? formatMoney(fee.amountCents, config.currency) : "",
      "fee.hourly": fee.hourlyCents != null ? formatMoney(fee.hourlyCents, config.currency) : "",
      "fee.percentage": fee.percentage != null ? `${fee.percentage}%` : "",
      "fee.notes": fee.notes ?? "",
    });
  }
  return v;
}

/** Fee fields that do not apply to the chosen fee type may stay blank. */
export const isOptionalWhenLinked = (key: string) => key.startsWith("fee.");
