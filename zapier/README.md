# Rental Waivers for Zapier

A ready-to-upload Zapier integration (Zapier Platform CLI, version 1.2.0).

| Type | Name | How it works |
|---|---|---|
| Trigger (instant) | Waiver Completed | Rental Waivers calls Zapier the moment a guest finishes signing |
| Trigger (polling) | New Waiver Sent | Zapier checks every few minutes; drafts never trigger |
| Action | Send Waiver | Template dropdown, signer email, signer name, booking reference |
| Search | Find Waiver | Look up a waiver's status by ID |

Authentication: a regular API key (starts with `wf_`, from Settings → API Keys), sent as the `X-API-KEY` header.

## Upload

```
cd zapier
npm install
npm install -g zapier-platform-cli
zapier login
zapier link        # pick the existing "Rental Waivers" integration (app 252565)
zapier push        # uploads version 1.2.0 next to the 1.0.0 made in the visual builder
```

If `zapier link` or `zapier push` refuses because 1.0.0 was made in the visual builder, run
`zapier register "Rental Waivers (CLI)"` instead of `zapier link`, then `zapier push`.

## Check it against the live API (sends no email, creates no waiver)

```
RW_API_KEY=wf_your_key npm run smoke
zapier validate
```

## Equivalent visual-builder settings

Base address: `https://sibwbzhpyiwmhigskgtr.supabase.co/functions/v1/waiverflow-api`

- **Authentication** — API Key; field `api_key` (password). Test: `GET {base}/me`. Header `X-API-KEY: {{bundle.authData.api_key}}`. Connection label `{{bundle.inputData.organization}}`.
- **Waiver Completed** (REST Hook)
  - Subscribe: `POST {base}/hooks`, JSON body `{"target_url": "{{bundle.targetUrl}}", "event": "envelope.completed"}`
  - Unsubscribe: `DELETE {base}/hooks/{{bundle.subscribeData.id}}`
  - Perform List (sample data): `GET {base}/completions?format=array&limit=5`
  - Repeat protection (code mode, already in this project): before running, `POST {base}/hooks/{{bundle.subscribeData.id}}/receipts` with `{"event_id": "..."}`; when the answer's `status` is `repeat`, return no items
- **New Waiver Sent** (Polling): `GET {base}/envelopes?sent=true&format=array&page_size=100`
- **Templates dropdown** (hidden polling trigger, key `template`): `GET {base}/templates?active=true&format=array&page_size=100`
- **Send Waiver** (Create): `POST {base}/envelopes`, JSON body `template_id` (dropdown `template.id.name`), `signer_email`, `signer_name`, `booking_id`
- **Find Waiver** (Search): `GET {base}/envelopes/{{bundle.inputData.waiver_id}}`
