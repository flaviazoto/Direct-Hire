// Adds starter templates (only those not there yet). Safe to run more than once.
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const TEMPLATES = [
  {
    name: "Fee agreement",
    description: "Engagement and fee terms; links to a fee agreement record.",
    body: `# Legal Services and Fee Agreement

This agreement is made on {{today}} between {{office.name}} ("the Firm") and {{client.name}}, ID {{client.taxId}}, residing at {{client.address}} ("the Client").

## 1. Scope of services
The Firm will represent the Client in: {{scope}}.

## 2. Fees
Fee type: {{fee.type}}.
Amount: {{fee.amount}}  Hourly rate: {{fee.hourly}}  Contingency: {{fee.percentage}}
{{fee.notes}}

## 3. Expenses
Court fees, filing costs and other out-of-pocket expenses are paid by the Client and are not included in the fees above.

## 4. Invoices and payment
The Firm will send invoices to {{client.email}}. Invoices are due within 15 days of issue.

## 5. Termination
Either party may end this agreement in writing. Fees earned up to that date remain due.

## 6. Electronic signature
The parties agree to sign this agreement electronically, and that an electronic signature has the same effect as a handwritten one.`,
  },
  {
    name: "Power of attorney",
    description: "Grants the office authority to act for the client.",
    body: `# Power of Attorney

I, {{client.name}}, ID {{client.taxId}}, residing at {{client.address}}, appoint the attorneys of {{office.name}} as my attorneys-in-fact.

## Powers granted
To represent me in {{matter}}, including filing and answering claims, attending hearings, negotiating, settling, receiving notices and signing all documents needed for this purpose.

## Duration
This power of attorney is valid until {{valid_until}} or until revoked by me in writing.

Signed on {{today}}.`,
  },
  {
    name: "Engagement letter",
    description: "Short confirmation of a new engagement.",
    body: `# Engagement Letter

{{today}}

Dear {{client.name}},

Thank you for choosing {{office.name}}. This letter confirms that we will act for you in {{matter}}.

The responsible attorney is {{attorney}}. Please contact us at {{office.email}} with any questions.

Please sign below to confirm that you agree to this engagement.`,
  },
  {
    name: "Confidentiality agreement (NDA)",
    description: "Mutual non-disclosure agreement.",
    body: `# Mutual Confidentiality Agreement

Date: {{today}}

Parties: {{office.name}} and {{client.name}} ({{client.taxId}}).

## 1. Confidential information
Any non-public information disclosed by either party in connection with {{purpose}}.

## 2. Obligations
Each party will keep the other's confidential information secret, use it only for the purpose above and disclose it only to people who need to know it.

## 3. Term
These obligations last for {{years}} years from the date above.`,
  },
];

async function main() {
  const prisma = new PrismaClient();
  for (const t of TEMPLATES) {
    if (!(await prisma.template.findFirst({ where: { name: t.name } }))) {
      await prisma.template.create({ data: t });
      console.log(`Added template: ${t.name}`);
    }
  }
  await prisma.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
