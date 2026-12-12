import { ReactNode } from "react";

export interface KbArticle {
  id: string;
  title: string;
  description: string;
  category: string;
  icon: string; // lucide icon name
  content: string; // markdown-like content rendered as JSX in the article page
}

export interface KbCategory {
  id: string;
  label: string;
  icon: string;
  description: string;
  color: string; // tailwind bg class token
}

export const KB_CATEGORIES: KbCategory[] = [
  { id: "getting-started", label: "Getting Started", icon: "BookOpen", description: "Set up your account and send your first waiver", color: "bg-primary/10 text-primary" },
  { id: "templates", label: "Templates", icon: "LayoutTemplate", description: "Create, customize, and version your waiver templates", color: "bg-blue-500/10 text-blue-600" },
  { id: "sending", label: "Sending Waivers", icon: "Send", description: "Manual, bulk, group, and kiosk sending methods", color: "bg-green-500/10 text-green-600" },
  { id: "integrations", label: "Integrations", icon: "Globe", description: "Connect to marketplaces, Zapier, Make, and more", color: "bg-orange-500/10 text-orange-600" },
  { id: "billing", label: "Credits & Billing", icon: "CreditCard", description: "Credit packages, auto-recharge, and overdraft", color: "bg-violet-500/10 text-violet-600" },
  { id: "api", label: "API Reference", icon: "Code", description: "REST API endpoints, authentication, and examples", color: "bg-cyan-500/10 text-cyan-600" },
  { id: "webhooks", label: "Webhooks", icon: "Webhook", description: "Real-time event notifications with HMAC signatures", color: "bg-rose-500/10 text-rose-600" },
  { id: "team", label: "Team & Roles", icon: "Users", description: "Invite members, assign roles, manage access", color: "bg-amber-500/10 text-amber-600" },
  { id: "tools", label: "AI Tools", icon: "Sparkles", description: "Contract Scanner, Listing Analyzer, and Document Storage", color: "bg-pink-500/10 text-pink-600" },
  { id: "legal", label: "Legal & Compliance", icon: "Scale", description: "E-SIGN Act, UETA, audit trails, enforceability", color: "bg-emerald-500/10 text-emerald-600" },
];

export const KB_ARTICLES: KbArticle[] = [
  // ─── Getting Started ───
  {
    id: "quickstart",
    title: "Quickstart Guide",
    description: "Get up and running with Rental Waivers in under 5 minutes.",
    category: "getting-started",
    icon: "BookOpen",
    content: `
## Getting Started

Get up and running with Rental Waivers in under 5 minutes. Every new organization gets **100 free credits** so you can test the full flow before purchasing.

### Step 1 — Create your account
Sign up at rentalwaivers.com with your email. Verify your email to unlock all features.

### Step 2 — Create your organization
Go to Settings and create your organization. This is your workspace where templates, envelopes, and team members live. Give it a clear name (e.g., "Pool Paradise Rentals").

### Step 3 — Build your first waiver template
Pick a preset (pool, vacation rental, equipment, or event) or start from scratch. Templates support variables like \`{{customer_name}}\` and \`{{date}}\` that get filled in automatically.

### Step 4 — Send your first waiver
Enter a signer's email, fill in the template variables, and hit Send. The signer receives an email with a signing link. You'll see the status update in real time on your dashboard.

> **100 free credits:** Every new organization starts with 100 complimentary credits. Each credit covers one signer on one envelope. Credits also power AI tools like the Contract Scanner (10 credits) and Listing Analyzer (40 credits).
    `,
  },
  {
    id: "account-setup",
    title: "Account & Organization Setup",
    description: "Create your org, configure settings, and upload your logo.",
    category: "getting-started",
    icon: "UserCircle",
    content: `
## Account & Organization Setup

### Creating Your Organization
After signing up and verifying your email, navigate to **Settings** to create your organization. Your org is the container for everything: templates, envelopes, team members, billing, and API keys.

### Organization Settings
- **Name:** Displayed to signers in emails and on the signing page.
- **Logo:** Upload your logo to brand the signing experience.
- **Retention:** Set how many years signed waivers are stored (default: 7 years).

### Your Profile
Your profile stores your name and email. This is separate from the organization — one person can be a member of multiple organizations in the future.
    `,
  },

  // ─── Templates ───
  {
    id: "creating-templates",
    title: "Creating Templates",
    description: "Build waiver templates from presets or from scratch.",
    category: "templates",
    icon: "LayoutTemplate",
    content: `
## Creating Templates

Navigate to **Templates** in the sidebar and click "New Template." You can start from one of four preset categories or create a blank template.

### Preset Templates

| Preset | Covers |
|--------|--------|
| **Pool Waiver** | Pool safety rules, drowning risk, supervision requirements, liability release |
| **Vacation Rental** | Property damage liability, house rules, occupancy limits, guest conduct |
| **Equipment Rental** | Equipment condition, damage liability, proper usage, return terms |
| **Event Waiver** | Injury risk, photo/video release, conduct expectations, liability release |

### Custom Templates
Start from scratch and write your own legal language. Use the rich text editor to format headings, lists, and paragraphs.
    `,
  },
  {
    id: "template-variables",
    title: "Template Variables",
    description: "Use dynamic placeholders like {{customer_name}} in your templates.",
    category: "templates",
    icon: "FileText",
    content: `
## Template Variables

Use double-curly-brace placeholders in your template body. These are replaced with real values when you send a waiver.

### Built-in Variables

| Variable | Example Value |
|----------|---------------|
| \`{{customer_name}}\` | Jane Smith |
| \`{{date}}\` | March 15, 2026 |
| \`{{time}}\` | 2:00 PM |
| \`{{host_name}}\` | Pool Paradise LLC |
| \`{{address}}\` | 123 Pool Lane, Riverside, CA |
| \`{{state}}\` | California |
| \`{{rules}}\` | No diving. No glass. Children under 12 must be supervised. |

### Custom Variables
Add any custom variable using the \`{{variable_name}}\` syntax. Provide the value when sending via dashboard or API.

### Template Versioning
Every save creates a new version. Previously sent waivers always reference the version they were sent with — updating a template never changes signed documents.
    `,
  },

  // ─── Sending ───
  {
    id: "manual-send",
    title: "Sending a Waiver Manually",
    description: "Send a waiver to one person from the dashboard.",
    category: "sending",
    icon: "Send",
    content: `
## Manual Send

From the dashboard, click **"Send a Waiver"**, select a template, enter the signer's name and email, fill in any template variables, and hit Send.

The signer receives an email with a secure signing link. One standard credit is deducted per signer only when signing completes, plus any premium feature charges. Sending is free.

### What happens next
1. Signer opens the email and clicks the signing link
2. Status updates to **"viewed"** in real time on your dashboard
3. Signer reads the waiver, enters their name, draws their signature, and submits
4. Status updates to **"completed"** — you'll see the signature, timestamp, and IP address
    `,
  },
  {
    id: "bulk-send",
    title: "Bulk Send via CSV",
    description: "Send waivers to many people at once using a CSV file.",
    category: "sending",
    icon: "Users",
    content: `
## Bulk Send

Upload a CSV file with columns for signer email, signer name, and any template variables. Rental Waivers creates one envelope per row and sends all signing emails at once.

### CSV Format
Your CSV should have headers matching your template variables:

\`\`\`
signer_email,signer_name,customer_name,date
jane@example.com,Jane Smith,Jane Smith,March 15 2026
bob@example.com,Bob Jones,Bob Jones,March 16 2026
\`\`\`

Credits are deducted for each signer in the batch.
    `,
  },
  {
    id: "group-waivers",
    title: "Group Waivers",
    description: "One shareable link for an entire party to sign individually.",
    category: "sending",
    icon: "Users",
    content: `
## Group Waivers

Group waivers generate a single link that multiple people can use to sign the same waiver. Perfect for events, pool parties, or vacation rental check-ins.

### How it works
1. Create a new envelope and toggle **"Group Waiver"** on
2. Give it a label (e.g., "Smith Family Pool Party")
3. Share the link via text message, email, or QR code
4. Each person opens the link and signs with their own name and signature
5. Each submission creates a separate completed record
6. **1 credit consumed per person** who signs

> **Tip:** No email addresses needed upfront — money keeps flowing at checkout while guests sign at their own pace.
    `,
  },
  {
    id: "kiosk-mode",
    title: "QR Code Kiosk Mode",
    description: "Print a QR code for on-site walk-up signing at check-in desks.",
    category: "sending",
    icon: "QrCode",
    content: `
## QR Code Kiosk Mode

Generate a QR code for any template. Print it and place it at your check-in desk. Guests scan it with their phone and sign on the spot.

### Setup
1. Go to **Templates** and click **"Kiosk QR Code"**
2. Select a template from the dropdown
3. Download the QR code as a PNG
4. Print and display at your check-in area

### How guests use it
1. Guest scans the QR code with their phone camera
2. They see your organization name and template name
3. They tap **"Start Signing"** to read and sign the waiver
4. One credit is deducted per sign

> **Best for:** Walk-in guests, events with no pre-booked guest list, check-in desks without staff computers.
    `,
  },

  // ─── Integrations ───
  {
    id: "sharetribe-integration",
    title: "ShareTribe Integration",
    description: "Auto-send waivers when a ShareTribe booking is confirmed.",
    category: "integrations",
    icon: "Globe",
    content: `
## ShareTribe Flex Integration

ShareTribe Flex supports custom transaction process webhooks. Fire a waiver automatically when a booking transitions to "confirmed."

### Steps
1. In your Sharetribe backend, add a webhook handler for the \`transition/confirm-payment\` transition
2. Generate an API key in Rental Waivers under **Settings → API Keys**
3. Call \`POST /envelopes\` with the guest's email, name, booking ID, and template variables
4. Optionally set \`send_email: false\` and embed the \`signing_url\` in your confirmation page
5. Configure a webhook to receive \`envelope.completed\` and update the transaction status

\`\`\`javascript
// Sharetribe webhook handler (Node.js)
app.post('/webhooks/sharetribe', async (req, res) => {
  const { transaction } = req.body;
  if (transaction.attributes.lastTransition === 'transition/confirm-payment') {
    const response = await fetch(API_URL + '/envelopes', {
      method: 'POST',
      headers: {
        'x-api-key': process.env.RENTAL_WAIVERS_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        template_id: process.env.WAIVER_TEMPLATE_ID,
        signer_email: customer.attributes.email,
        signer_name: customer.attributes.profile.displayName,
        booking_id: transaction.id,
        send_email: true,
      }),
    });
  }
  res.status(200).send('ok');
});
\`\`\`
    `,
  },
  {
    id: "bubble-integration",
    title: "Bubble.io Integration",
    description: "Connect Rental Waivers to Bubble using the API Connector plugin.",
    category: "integrations",
    icon: "Globe",
    content: `
## Bubble.io Integration

Bubble's API Connector plugin lets you call the Rental Waivers API without writing code.

### Steps
1. Install the **API Connector** plugin from the Bubble marketplace
2. Add a new API called "Rental Waivers" — set authentication to "Private key in header" with header \`x-api-key\`
3. Create a call named "Send Waiver" — POST to your base URL + \`/envelopes\`
4. In your booking workflow, add the "Send Waiver" action after payment
5. Use Bubble's Backend Workflows for webhook callbacks (requires paid plan)
    `,
  },
  {
    id: "zapier-integration",
    title: "Zapier Integration",
    description: "Connect any booking app to Rental Waivers with a two-step Zap.",
    category: "integrations",
    icon: "Globe",
    content: `
## Zapier Integration

Connect any booking app to Rental Waivers with a two-step Zap. No code required.

### Steps
1. **Trigger:** Choose your booking platform (Calendly, Acuity, or generic Webhook)
2. **Action:** "Webhooks by Zapier" → "Custom Request" → POST
3. Set the URL to your API base URL + \`/envelopes\`
4. Add headers: \`x-api-key\` and \`Content-Type: application/json\`
5. Map trigger fields to the JSON body:

\`\`\`json
{
  "template_id": "your-template-uuid",
  "signer_email": "{{trigger_email}}",
  "signer_name": "{{trigger_name}}",
  "booking_id": "{{trigger_booking_id}}",
  "send_email": true
}
\`\`\`
    `,
  },
  {
    id: "make-integration",
    title: "Make (Integromat) Integration",
    description: "Visual automation scenarios to send waivers on booking events.",
    category: "integrations",
    icon: "Globe",
    content: `
## Make (Integromat) Integration

Make's visual scenario builder works similarly to Zapier.

### Steps
1. Create a new scenario with a **Webhooks → Custom webhook** trigger
2. Add an **HTTP → Make a request** module
3. Set method to POST, URL to your base URL + \`/envelopes\`
4. Add headers: \`x-api-key\` and \`Content-Type: application/json\`
5. Set Body type to "Raw" / JSON and map fields from the trigger
6. Turn on the scenario and test with a sample booking
    `,
  },
  {
    id: "generic-api-integration",
    title: "Generic REST API",
    description: "Any platform that can make HTTP requests can integrate.",
    category: "integrations",
    icon: "Code",
    content: `
## Generic REST API Integration

Any platform that can make HTTP requests or fire webhooks can integrate with Rental Waivers. The pattern is always the same:

1. Booking is created on your platform
2. Your backend calls \`POST /envelopes\` with the guest's info and your API key
3. Rental Waivers sends the signing email (or you embed the \`signing_url\` yourself)
4. Guest signs the waiver on any device
5. Your webhook endpoint receives \`envelope.completed\` and you update your system
    `,
  },

  // ─── Billing ───
  {
    id: "how-credits-work",
    title: "How Credits Work",
    description: "1 credit = 1 signer. No monthly fees, no subscriptions.",
    category: "billing",
    icon: "CreditCard",
    content: `
## How Credits Work

- **1 credit = 1 completed standard waiver.** Each completed group signer uses one standard credit.
- Credits are deducted only on **completion**. Branding, photo capture and safety videos add 1 credit each.
- Drafts and unsigned waivers use no standard credits. Canceling an unsigned waiver needs no credit refund. Previously billed waivers retain their historical transactions.
- For group waivers, 1 credit is consumed each time a person signs through the group link.
- **Credits never expire.**

### Credit Costs by Feature

| Feature | Credit Cost |
|---------|-------------|
| Completed standard waiver | 1 credit |
| Printed QR sign (one time) | 5 credits |
| Group waiver (per signer) | 1 credit |
| Contract Scanner | 10 credits |
| Listing Analyzer | 40 credits |
| Document upload | 2 credits |

### Credit Packages

| Package | Credits | Per Waiver | Savings |
|---------|---------|------------|---------|
| $5 | 50 | 10¢ | — |
| $10 | 100 | 10¢ | — |
| $20 | 200 | 10¢ | — |
| $50 | 550 | 9.09¢ | 9.09% |
| $100 | 1,250 | 8¢ | 20% |
| $250 | 3,500 | 7.14¢ | 28.57% |
| $500 | 8,000 | 6.25¢ | 37.5% |
    `,
  },
  {
    id: "auto-recharge",
    title: "Auto-Recharge",
    description: "Automatically purchase credits when your balance is low.",
    category: "billing",
    icon: "CreditCard",
    content: `
## Auto-Recharge

Enable auto-recharge in **Settings → Billing** to never run out of credits.

### How it works
1. Choose a credit package (e.g., $50 for 550 credits)
2. Set a minimum balance threshold (e.g., 10 credits)
3. Save your payment method
4. When your balance falls below the threshold, the package is purchased automatically
5. You'll receive an email confirmation each time

### Overdraft Buffer
To prevent disruptions, there's a **-10 credit overdraft buffer**. If your balance drops below zero (down to -10), waivers still send. At -10, sends are paused until you purchase more credits. The overdraft is deducted from your next purchase.
    `,
  },

  // ─── API ───
  {
    id: "api-authentication",
    title: "API Authentication",
    description: "Generate API keys and authenticate requests.",
    category: "api",
    icon: "Key",
    content: `
## API Authentication

All API requests require an API key passed in the \`x-api-key\` header.

### Generating an API Key
1. Go to **Settings → API Keys**
2. Click **"Create API Key"**
3. Give it a descriptive name (e.g., "Production Sharetribe")
4. Copy the key immediately — it won't be shown again

### Using the Key
\`\`\`bash
curl -H "x-api-key: wf_your_api_key" \\
  https://sibwbzhpyiwmhigskgtr.supabase.co/functions/v1/waiverflow-api/envelopes
\`\`\`

### Rate Limits
- Signature-request calls: **60 per minute** per API key; exceeding returns \`429 Too Many Requests\` with a \`Retry-After\` header
- For bulk waiver sending, use the bulk send feature instead of looping API calls
    `,
  },
  {
    id: "api-create-envelope",
    title: "POST /envelopes — Create Envelope",
    description: "Create and send a waiver via the REST API.",
    category: "api",
    icon: "Code",
    content: `
## POST /envelopes

Create a new envelope and optionally send the signing email.

### Request Body

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| \`template_id\` | uuid | Yes | Template to use |
| \`signer_email\` | string | Yes | Signer's email |
| \`signer_name\` | string | No | Signer's full name |
| \`booking_id\` | string | No | Your booking ID |
| \`listing_id\` | string | No | Your listing ID |
| \`host_id\` | string | No | Your host/owner ID |
| \`customer_id\` | string | No | Your customer ID |
| \`payload\` | object | No | Template variable values |
| \`send_email\` | boolean | No | Send signing email (default: true) |

### Example Request
\`\`\`bash
curl -X POST \\
  https://sibwbzhpyiwmhigskgtr.supabase.co/functions/v1/waiverflow-api/envelopes \\
  -H "x-api-key: wf_your_api_key" \\
  -H "Content-Type: application/json" \\
  -d '{
    "template_id": "your-template-uuid",
    "signer_email": "guest@example.com",
    "signer_name": "Jane Smith",
    "send_email": true,
    "payload": {
      "customer_name": "Jane Smith",
      "date": "March 15, 2026"
    }
  }'
\`\`\`

### Response
\`\`\`json
{
  "id": "envelope-uuid",
  "status": "sent",
  "signing_url": "https://rentalwaivers.com/sign/token-uuid",
  "signing_token": "token-uuid",
  "created_at": "2026-03-09T12:00:00Z",
  "email_sent": true
}
\`\`\`
    `,
  },
  {
    id: "api-other-endpoints",
    title: "GET & Cancel Endpoints",
    description: "List envelopes, get status, cancel, and list templates.",
    category: "api",
    icon: "Code",
    content: `
## Other API Endpoints

### GET /envelopes/:id
Retrieve the current status and details of a single envelope.

\`\`\`bash
curl https://sibwbzhpyiwmhigskgtr.supabase.co/functions/v1/waiverflow-api/envelopes/envelope-uuid \\
  -H "x-api-key: wf_your_api_key"
\`\`\`

Status values: \`draft\`, \`sent\`, \`viewed\`, \`signed\`, \`completed\`, \`expired\`, \`canceled\`

### GET /envelopes
Paginated list of all envelopes. Filter by status.

\`\`\`
GET /envelopes?page=1&page_size=20&status=completed
\`\`\`

### POST /envelopes/:id/cancel
Cancel a pending waiver. Credits are refunded for unsigned envelopes.

### GET /templates
Paginated list of your waiver templates. Use the template ID when creating envelopes.

\`\`\`
GET /templates?page=1&page_size=20
\`\`\`
    `,
  },

  {
    id: "api-signature-requests",
    title: "Signature Requests API (PDF E-Signatures)",
    description: "Upload a PDF, place fields, send for signature, track, download and cancel — with cURL, JavaScript and Python examples.",
    category: "api",
    icon: "Code",
    content: `
## Signature Requests API

Send any PDF for signature from your own software or AI agent — no dashboard needed. Upload the PDF, add up to 3 recipients, place fields, send, track, download the signed PDF, or cancel.

> Signature requests are being switched on account by account. If a call returns \`403\` with code \`disabled\`, ask us to switch it on for your account.

### Base URL and key
Every call uses your regular API key (it starts with \`wf_\`) in the \`x-api-key\` header. \`Authorization: Bearer wf_...\` works too. Create one under **Settings → API Keys**. A key only ever sees its own account's documents.

\`\`\`
https://sibwbzhpyiwmhigskgtr.supabase.co/functions/v1/waiverflow-api
\`\`\`

### What it costs
**5 credits per completed request** (up to 3 signers). The 5 credits are held when you send and are returned if the request is cancelled, declined or expires. Drafts, reminders, downloads and the completion certificate are free.

### The steps

| Step | Call | What it does |
|------|------|--------------|
| 1 | \`POST /signature-requests\` | Upload the PDF. Creates a draft and returns its \`id\` and page sizes |
| 2 | \`PUT /signature-requests/{id}\` | Set recipients, fields, message, signing order and expiry |
| 3 | \`POST /signature-requests/{id}/send\` | Email each recipient their private link. Holds 5 credits |
| 4 | \`GET /signature-requests/{id}\` | Status, each recipient's \`signing_url\`, email status |
| 5 | \`GET /signature-requests/{id}/document\` | Signed PDF with the completion certificate as its last page |
| 6 | \`GET /signature-requests/{id}/audit\` | Who viewed and signed, when, consent wording, IP and device |
| — | \`POST /signature-requests/{id}/cancel\` | Cancel a request nobody has finished. Returns the held credits |
| — | \`POST /signature-requests/{id}/remind\` | Email the invitation again to people who have not signed |
| — | \`DELETE /signature-requests/{id}\` | Delete a draft that was never sent |
| — | \`GET /signature-requests\` | List requests (\`?status=sent&limit=25&offset=0\`) |

### Uploading the PDF
Send the file one of three ways: a form field named \`file\` (multipart), the raw PDF as the body with \`Content-Type: application/pdf\`, or JSON with \`file_base64\`. PDF only, up to 25 MB and 200 pages; password-protected files are refused.

Add an \`Idempotency-Key\` header (any text up to 200 characters, for example your order number). Repeating the call with the same key returns the request it already created instead of making a second one.

### Placing fields
Each field has a \`page\` (first page is 1), a \`type\`, and a position. \`x\` and \`y\` are the field's top-left corner as a fraction of the page from 0 to 1, measured from the page's top-left corner. \`width\` and \`height\` are fractions too and are optional — leave them out for a standard size.

| Type | Filled with |
|------|-------------|
| \`signature\` | Drawn or typed signature. Every recipient needs at least one |
| \`initials\` | Initials |
| \`date\` | The date of signing, filled in automatically |
| \`name\` | The signer's full name |
| \`text\` | Anything the signer types (phone, address, licence number) |
| \`checkbox\` | A tick. Optional unless you send \`"required": true\` |

\`recipient\` is the person's position in your recipients list (1, 2 or 3), or their email. Example: a signature box 55% across and 80% down page 2 is \`{"recipient": 1, "page": 2, "type": "signature", "x": 0.55, "y": 0.80}\`.

### Status values
\`draft\`, \`sent\`, \`partially_signed\`, \`completed\`, \`declined\`, \`expired\`, \`voided\` (cancelled). Signing links stop working when a request is completed, cancelled, declined or expired; links expire after \`expires_in_days\` (1–90, default 14).

### If the email does not arrive
\`GET /signature-requests/{id}\` returns each waiting recipient's \`signing_url\`. Send that link to the person yourself by text or email, or call \`/remind\` to email it again (at most 5 emails per person, 10 minutes apart). Anyone holding a link can sign as that person, so give each link only to its own recipient.

### Saving a template
After sending, ask your user whether they want to keep the document as a template. If yes, send \`{"save_as_template": true, "template_name": "Kayak agreement"}\` with the send call, or call \`POST /signature-requests/{id}/template\` later. To reuse it, create a request with \`{"template_id": "...", "recipients": [...]}\` — the PDF and every field are already in place. \`GET /signature-templates\` lists templates; \`DELETE /signature-templates/{id}\` removes one.

### Limits and errors
60 calls per minute per key (\`429\` with a \`Retry-After\` header), 20 sends per hour and 100 per day, 50 requests awaiting signature, 25 drafts. Errors are JSON: \`{"error": "what went wrong", "code": "short_code", "details": ["which field"]}\`. Common codes: \`invalid\` (400), \`insufficient_credits\` (402), \`disabled\` (403), \`not_found\` (404), \`locked\` (409, already sent), \`not_completed\` (409, signed PDF not ready yet).

### cURL

\`\`\`bash
BASE="https://sibwbzhpyiwmhigskgtr.supabase.co/functions/v1/waiverflow-api"
KEY="wf_your_api_key"

# 1. Upload the PDF
curl -X POST "$BASE/signature-requests" \\
  -H "x-api-key: $KEY" \\
  -H "Idempotency-Key: booking-1042" \\
  -F "file=@rental-agreement.pdf" \\
  -F "title=Rental Agreement"
# -> {"id":"REQUEST_ID","status":"draft","page_count":2,"pages":[{"page":1,"width":612,"height":792,"rotation":0}, ...]}

# 2. Recipients and fields
curl -X PUT "$BASE/signature-requests/REQUEST_ID" \\
  -H "x-api-key: $KEY" -H "Content-Type: application/json" \\
  -d '{
    "message": "Please sign before pickup.",
    "expires_in_days": 7,
    "recipients": [{"name": "Jane Renter", "email": "jane@example.com"}],
    "fields": [
      {"recipient": 1, "page": 1, "type": "initials",  "x": 0.26, "y": 0.26},
      {"recipient": 1, "page": 1, "type": "checkbox",  "x": 0.12, "y": 0.24},
      {"recipient": 1, "page": 2, "type": "name",      "x": 0.25, "y": 0.17, "width": 0.34, "height": 0.03},
      {"recipient": 1, "page": 2, "type": "signature", "x": 0.28, "y": 0.21, "width": 0.33, "height": 0.045},
      {"recipient": 1, "page": 2, "type": "date",      "x": 0.70, "y": 0.22}
    ]
  }'

# 3. Send (holds 5 credits)
curl -X POST "$BASE/signature-requests/REQUEST_ID/send" \\
  -H "x-api-key: $KEY" -H "Content-Type: application/json" -d '{}'

# 4. Status and signing links
curl "$BASE/signature-requests/REQUEST_ID" -H "x-api-key: $KEY"

# 5. Signed PDF (after everyone has signed) and audit record
curl -L "$BASE/signature-requests/REQUEST_ID/document" \\
  -H "x-api-key: $KEY" -H "Accept: application/pdf" -o signed.pdf
curl "$BASE/signature-requests/REQUEST_ID/audit" -H "x-api-key: $KEY"

# Cancel an unsigned request (returns the held credits)
curl -X POST "$BASE/signature-requests/REQUEST_ID/cancel" \\
  -H "x-api-key: $KEY" -H "Content-Type: application/json" \\
  -d '{"reason": "Booking cancelled"}'
\`\`\`

### JavaScript (Node 18+)

\`\`\`javascript
import { readFile, writeFile } from "node:fs/promises";

const BASE = "https://sibwbzhpyiwmhigskgtr.supabase.co/functions/v1/waiverflow-api";
const KEY = process.env.RENTAL_WAIVERS_API_KEY;

async function api(path, options = {}) {
  const res = await fetch(BASE + path, { ...options, headers: { "x-api-key": KEY, ...options.headers } });
  const data = await res.json();
  if (!res.ok) throw new Error(data.code + ": " + data.error + " " + (data.details ?? []).join("; "));
  return data;
}
const json = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

// 1. Upload
const form = new FormData();
form.set("file", new Blob([await readFile("rental-agreement.pdf")], { type: "application/pdf" }), "rental-agreement.pdf");
form.set("title", "Rental Agreement");
const draft = await api("/signature-requests", { method: "POST", body: form, headers: { "Idempotency-Key": "booking-1042" } });

// 2. Recipients and fields
await api("/signature-requests/" + draft.id, json("PUT", {
  recipients: [{ name: "Jane Renter", email: "jane@example.com" }],
  fields: [
    { recipient: 1, page: draft.page_count, type: "signature", x: 0.28, y: 0.21, width: 0.33, height: 0.045 },
    { recipient: 1, page: draft.page_count, type: "date", x: 0.70, y: 0.22 },
  ],
}));

// 3. Send
const sent = await api("/signature-requests/" + draft.id + "/send", json("POST", {}));
console.log(sent.status, sent.recipients[0].signing_url, "credits left:", sent.credits_remaining);

// 4. Check until everyone has signed, then 5. download
let current = sent;
while (["sent", "partially_signed"].includes(current.status)) {
  await new Promise((resolve) => setTimeout(resolve, 30_000));
  current = await api("/signature-requests/" + draft.id);
}
if (current.status === "completed") {
  const doc = await api("/signature-requests/" + draft.id + "/document");
  await writeFile("signed.pdf", Buffer.from(await (await fetch(doc.download_url)).arrayBuffer()));
  const audit = await api("/signature-requests/" + draft.id + "/audit");
  console.log(audit.events.map((e) => e.event_type));
}

// Cancel instead: await api("/signature-requests/" + draft.id + "/cancel", json("POST", { reason: "Booking cancelled" }));
\`\`\`

### Python

\`\`\`python
import os, time, requests

BASE = "https://sibwbzhpyiwmhigskgtr.supabase.co/functions/v1/waiverflow-api"
HEADERS = {"x-api-key": os.environ["RENTAL_WAIVERS_API_KEY"]}

def api(method, path, **kwargs):
    headers = {**HEADERS, **kwargs.pop("headers", {})}
    res = requests.request(method, BASE + path, headers=headers, timeout=60, **kwargs)
    data = res.json()
    if not res.ok:
        raise RuntimeError(f"{data.get('code')}: {data.get('error')} {data.get('details', '')}")
    return data

# 1. Upload
with open("rental-agreement.pdf", "rb") as pdf:
    draft = api("POST", "/signature-requests", headers={"Idempotency-Key": "booking-1042"},
                files={"file": ("rental-agreement.pdf", pdf, "application/pdf")}, data={"title": "Rental Agreement"})

# 2. Recipients and fields
api("PUT", f"/signature-requests/{draft['id']}", json={
    "recipients": [{"name": "Jane Renter", "email": "jane@example.com"}],
    "fields": [
        {"recipient": 1, "page": draft["page_count"], "type": "signature", "x": 0.28, "y": 0.21, "width": 0.33, "height": 0.045},
        {"recipient": 1, "page": draft["page_count"], "type": "date", "x": 0.70, "y": 0.22},
    ],
})

# 3. Send
sent = api("POST", f"/signature-requests/{draft['id']}/send", json={})
print(sent["status"], sent["recipients"][0]["signing_url"], "credits left:", sent["credits_remaining"])

# 4. Check until everyone has signed, then 5. download
current = sent
while current["status"] in ("sent", "partially_signed"):
    time.sleep(30)
    current = api("GET", f"/signature-requests/{draft['id']}")
if current["status"] == "completed":
    doc = api("GET", f"/signature-requests/{draft['id']}/document")
    open("signed.pdf", "wb").write(requests.get(doc["download_url"], timeout=60).content)
    print([e["event_type"] for e in api("GET", f"/signature-requests/{draft['id']}/audit")["events"]])

# Cancel instead: api("POST", f"/signature-requests/{draft['id']}/cancel", json={"reason": "Booking cancelled"})
\`\`\`
    `,
  },

  // ─── Webhooks ───
  {
    id: "webhook-setup",
    title: "Webhook Setup",
    description: "Configure endpoints and subscribe to envelope events.",
    category: "webhooks",
    icon: "Webhook",
    content: `
## Webhook Setup

Configure webhook endpoints in **Settings → Webhooks**. When events occur, we POST a JSON payload to your URL.

### Events

| Event | Description |
|-------|-------------|
| \`envelope.sent\` | Waiver was sent to signer |
| \`envelope.viewed\` | Signer opened the signing link |
| \`envelope.completed\` | Waiver was signed |
| \`envelope.canceled\` | Waiver was canceled |

### Payload Format
\`\`\`json
{
  "event": "envelope.completed",
  "data": {
    "id": "envelope-uuid",
    "status": "completed",
    "signer_email": "guest@example.com",
    "signed_at": "2026-03-09T14:30:00Z"
  },
  "timestamp": "2026-03-09T14:30:00Z"
}
\`\`\`
    `,
  },
  {
    id: "webhook-verification",
    title: "Signature Verification",
    description: "Verify HMAC-SHA256 webhook signatures for security.",
    category: "webhooks",
    icon: "Key",
    content: `
## HMAC-SHA256 Signature Verification

Every webhook includes an \`X-Webhook-Signature\` header with an HMAC-SHA256 signature. Always verify before processing.

\`\`\`javascript
const crypto = require('crypto');

function verifyWebhook(rawBody, signature, secret) {
  const expected = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');
  return signature === \\\`sha256=\\\${expected}\\\`;
}

app.post('/webhooks/rental-waivers', express.raw({ type: 'application/json' }), (req, res) => {
  const sig = req.headers['x-webhook-signature'];
  if (!verifyWebhook(req.body, sig, process.env.WEBHOOK_SECRET)) {
    return res.status(401).send('Invalid signature');
  }
  const event = JSON.parse(req.body);
  // Process event...
  res.status(200).send('ok');
});
\`\`\`

> **Important:** Always verify using the raw request body (before JSON parsing). Re-stringifying can change whitespace and cause mismatches.
    `,
  },

  // ─── Team ───
  {
    id: "team-management",
    title: "Team Members & Roles",
    description: "Invite members and assign Admin or Host roles.",
    category: "team",
    icon: "Users",
    content: `
## Team Management

Invite team members to collaborate on your organization's waivers.

### Inviting Members
Go to **Settings → Team** and click "Invite Member." Enter their email and select a role. They'll receive an invitation email.

### Roles

| Role | Permissions |
|------|-------------|
| **Admin** | Full access: templates, waivers, billing, API keys, webhooks, team, settings |
| **Host** | Operational: send waivers, view own envelopes, use existing templates. No billing or settings access |

The organization creator is automatically an Admin. Change roles anytime from the Team settings page.
    `,
  },
  {
    id: "customer-portal",
    title: "Customer Portal",
    description: "Self-service waiver lookup for signers at /my-waivers.",
    category: "team",
    icon: "UserCircle",
    content: `
## Customer Portal

The Customer Portal at \`/my-waivers\` lets signers look up their own waivers without logging in.

### How It Works
1. Signer visits /my-waivers and enters their email address
2. Rental Waivers looks up all envelopes for that email
3. They see status, template name, and date for each waiver
4. They can view or download completed waivers as PDF

> **Privacy:** Only the exact email used when the waiver was sent will show results. No account or password required.
    `,
  },

  // ─── AI Tools ───
  {
    id: "contract-scanner",
    title: "Contract Scanner",
    description: "Upload a rental contract and get an instant AI risk analysis.",
    category: "tools",
    icon: "ScanSearch",
    content: `
## Contract Scanner

The Contract Scanner uses AI to analyze rental contracts and identify missing clauses, liability gaps, and legal red flags.

### How to use it
1. Go to **Contract Scanner** from the sidebar
2. Paste contract text directly **or** upload a PDF/DOCX file
3. Review the extracted text preview to confirm accuracy
4. Click **"Analyze Contract"** — costs **10 credits**

### What you get
- **Risk score** — Overall risk level (Low / Medium / High / Critical)
- **Missing fields** — Required clauses that are absent (e.g., liability limitation, indemnification)
- **Compliance issues** — Language that may not hold up in court
- **Recommendations** — Specific suggestions to strengthen your contract

### Supported formats
- Plain text (paste directly)
- PDF files
- DOCX files

### History
All scans are saved. View past results anytime from the Contract Scanner page without spending additional credits.
    `,
  },
  {
    id: "listing-analyzer",
    title: "Listing Analyzer",
    description: "Get an AI-powered audit of your rental listing with a health score.",
    category: "tools",
    icon: "BarChart3",
    content: `
## Listing Analyzer

Paste any rental listing URL and get a comprehensive AI audit with a 0–100 health score and prioritized recommendations.

### How to use it
1. Go to **Listing Analyzer** from the sidebar
2. Paste your listing URL (Airbnb, VRBO, Swimply, PoolRentalNearMe, or any platform)
3. Select the platform from the dropdown
4. Click **"Analyze My Listing"** — costs **40 credits**

### What you get
- **Overall health score** (0–100) with current vs. potential comparison
- **Category breakdown:** Title, Description, Photos, Pricing, SEO, Reviews, Amenities, Conversion
- **Color-coded priorities:** Red = Critical, Orange = High, Yellow = Medium, Green = Good
- **Top 3 priority actions** to improve your listing
- **Estimated revenue increase** if recommendations are followed
- **Downloadable PDF report** with executive summary

### History
Past analyses are saved and can be viewed anytime without spending credits again. Download PDF reports from any previous analysis.
    `,
  },
  {
    id: "document-storage",
    title: "Document Storage",
    description: "Store contracts, insurance docs, and rental agreements securely.",
    category: "tools",
    icon: "FolderOpen",
    content: `
## Document Storage

A secure vault for your rental documents — contracts, insurance certificates, property records, and more.

### How to use it
1. Go to **Documents** from the sidebar
2. Click **"Upload Document"** and select a file
3. Each upload costs **2 credits**
4. View, download, or delete documents anytime

### Storage details
- **100 MB free** storage per organization
- **Seven years by default** for new organizations; existing retention commitments remain unchanged
- Documents follow your organization’s configured retention commitment; no automatic legal-document deletion is enabled
- Supported file types: PDF, DOCX, images, and more

### Waiver PDFs
Signed waivers are automatically stored as tamper-proof PDFs with SHA-256 hashing. These are stored separately and don't count against your upload quota.

> **Tip:** Use Document Storage to keep insurance certificates alongside your waivers for complete legal protection.
    `,
  },
  {
    id: "credit-disputes",
    title: "Credit Disputes",
    description: "Request a credit refund if something went wrong.",
    category: "tools",
    icon: "AlertTriangle",
    content: `
## Credit Disputes

If credits were deducted incorrectly or a feature didn't work as expected, you can submit a credit dispute.

### How to submit
1. Go to **Settings → Credit Dispute** from the sidebar
2. Select a reason (e.g., "Feature didn't work", "Duplicate charge", "Technical error")
3. Enter the number of credits you're requesting back
4. Add any details to help us review your case
5. Submit — your dispute will be reviewed

### What happens next
- Disputes are reviewed and processed automatically or by an admin
- If approved, credits are added back to your wallet immediately
- You'll see the updated balance right away
- The dispute status updates to "approved" or "denied"

### Common reasons
- Waiver failed to send but credits were deducted
- Contract scan returned an error
- Listing analysis didn't complete
- Duplicate charge from a technical glitch
    `,
  },

  // ─── Legal ───
  {
    id: "legal-validity",
    title: "Are Electronic Signatures Legal?",
    description: "E-SIGN Act, UETA, and international recognition.",
    category: "legal",
    icon: "Scale",
    content: `
## Electronic Signature Legality

Yes. Electronic signatures are legally binding under:

- **E-SIGN Act (2000):** Federal law giving electronic signatures the same standing as handwritten signatures in interstate and foreign commerce.
- **UETA:** State-level law adopted by 47 states, plus D.C. Confirms electronic records satisfy legal requirements.
- **eIDAS (EU):** Recognized across all EU member states.
- **International:** Recognized in Canada (PIPEDA), Australia, and most other countries.

A waiver signed electronically through Rental Waivers carries the same legal weight as a paper signature.
    `,
  },
  {
    id: "enforceability",
    title: "What Makes a Waiver Enforceable",
    description: "Clear language, conspicuousness, voluntary agreement, and audit trails.",
    category: "legal",
    icon: "Scale",
    content: `
## Waiver Enforceability

Courts generally look for these elements:

- **Clear and unambiguous language:** The waiver must clearly describe risks and rights being waived.
- **Conspicuousness:** Must be presented prominently, not buried in fine print.
- **Voluntary agreement:** The signer must not be coerced. The clickwrap model supports this.
- **Consideration:** Something of value must be exchanged (e.g., access to the pool).
- **No gross negligence:** Waivers generally can't shield against gross negligence or willful misconduct.

### Audit Trail
Every signed waiver includes a complete audit trail:
- Signer's full name and email
- IP address at signing
- Exact date and time (UTC)
- Template version used (exact text preserved)
- When the signing link was first opened
- Browser/user agent
- Drawn or typed signature

> **Disclaimer:** Rental Waivers is a document signing platform, not a law firm. Consult a qualified attorney for advice specific to your situation.
    `,
  },
];
