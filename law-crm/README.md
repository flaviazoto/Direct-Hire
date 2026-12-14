# Law Office CRM

A CRM for law offices: clients, document templates, built-in electronic signatures, QR-code verification, fee agreements and invoices.

```
law-crm/
├── api/   Express + Prisma + PostgreSQL   → http://localhost:4100
└── web/   Next.js + Tailwind              → http://localhost:3100
```

It is a separate app from Direct Hire and shares no code or database with it.

## What it does

**Clients:** people and companies, with contact details, ID / tax number, notes, and all their documents, fee agreements and invoices on one page.

**Templates:** write a document once with fields in double braces. Built-in fields are filled automatically:
`{{client.name}}`, `{{client.taxId}}`, `{{client.address}}`, `{{client.email}}`, `{{client.phone}}`, `{{office.name}}`, `{{office.email}}`, `{{today}}`, and from a fee agreement `{{fee.terms}}`, `{{fee.amount}}`, `{{fee.hourly}}`, `{{fee.percentage}}`, `{{fee.type}}`, `{{fee.notes}}`.
Any other field (e.g. `{{matter}}`) is asked for when the document is created. Four starter templates are included: fee agreement, power of attorney, engagement letter and NDA.

**Electronic signatures (built in, no outside service):**
1. Create a document from a template, or upload any PDF.
2. Add signers (the client and yourself can be added with one click). Choose "everyone at once" or "one after another".
3. Each signer gets a personal link by email. They read the PDF, draw or type their signature, and agree to sign electronically. They can also decline, with a reason.
4. When everyone has signed, the CRM builds the final PDF: the original pages, a **signature page**, and a **certificate of completion** with the full audit trail (who, when, IP address, device, SHA-256 fingerprints). Everyone gets the signed copy by email.
5. Reminders go out automatically every few days. Requests expire after 30 days. You can resend, copy a link (to send it over WhatsApp, for example) or cancel at any time.

You can also **issue a document without signers**. The office certifies it straight away, e.g. a legal opinion or a declaration.

**QR code and online verification:** every signed or issued document, and every invoice, has a **QR code and a verification code on every page** (e.g. `K7QM3-XPA9T-WE4RZ`). Scanning it opens the public page `/verify/<code>`. That page shows that the document was issued by the office, its status (valid / cancelled / declined / void), the signers and the dates. Anyone can also upload their PDF there: the CRM compares its SHA-256 fingerprint with the one on record, which proves the file was not altered by even one byte. `/verify` also accepts a typed code.

**Fee agreements:** fixed, hourly, contingency (%) or retainer. Create the agreement document from it in one click. It becomes **active automatically when signed**, and you can bill against it.

**Invoices:** numbered invoices with lines, due dates and PDF with QR verification. They can be emailed to the client. Record payments, including partial ones. Overdue invoices are flagged on the dashboard.

**Team:** admins add lawyers and staff. Logins use a password and an httpOnly session cookie.

## Run it locally

Needs Node 20+ and PostgreSQL 14+.

```bash
cd law-crm
npm install

# Database (adjust user/password to yours)
createdb lawcrm

cp api/.env.example api/.env      # then edit: DATABASE_URL, JWT_SECRET (openssl rand -hex 32), OFFICE_NAME…
cp web/.env.example web/.env

npm run db:migrate                # creates the tables
npm run db:seed                   # adds the starter templates
npm run create-user --workspace=api -- --email you@office.com --name "Your Name" --role ADMIN
                                  # asks for a password (min 10 characters)
npm run dev                       # API on :4100, web on :3100
```

Open http://localhost:3100 and sign in.

**Email:** while `SMTP_HOST` is empty, emails are not sent. They are printed in the API terminal instead, signing links included, so you can test the whole flow. For real use, fill in the `SMTP_*` settings with any provider (Gmail/Google Workspace, Microsoft 365, Amazon SES, Resend, SendGrid…).

## Tests

```bash
createdb lawcrm_test
cd law-crm/api && npm test        # TEST_DATABASE_URL defaults to postgresql://lawcrm:lawcrm_local@localhost:5432/lawcrm_test
```

The tests cover login, templates, sequential signing, tampered links, the signed PDF, verification by code and by file, issuing without signers, declining, invoices and payments.

## Going live

- Run both apps behind HTTPS on **one domain**. The web app forwards `/api/*` to the API (`API_URL`), so cookies stay first-party.
- Set `APP_URL` to the public web address. It goes into signing links and QR codes, so **set it before issuing real documents**: printed QR codes cannot change later.
- `STORAGE_DIR` holds every original and signed PDF. Put it on a persistent disk and **back it up** together with the database.
- Start the API with `npm run build && npm run db:migrate:prod && npm start` in `api/`. Reminders and expiry run inside the API process every hour.

## Legal note

The built-in signature is an **electronic signature with an audit trail**: email-based identification, explicit consent, IP address and device, timestamps and SHA-256 integrity. Many countries accept it for most contracts (for example under ESIGN/UETA in the US, as a simple electronic signature under eIDAS in the EU, and under Lei 14.063/2020 in Brazil). Some acts require a **qualified certificate** instead: some court filings, real-estate deeds, or ICP-Brasil in Brazil. Check what your jurisdiction requires for each type of document.
