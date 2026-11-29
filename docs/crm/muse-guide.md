# RentalWaivers Muse connection guide

Status: functions deployed and reachable; public Muse access remains paused. Activate only after scoped-key, concurrency and load checks are approved.

The CRM owner creates an expiring API key under CRM → Integrations and assigns only the required scopes. Copy the key once; it is stored hashed and cannot be recovered. Rotate by creating a replacement and revoking the old key. Do not put keys in browser code, public documents or conversation messages.

Use the deployed `crm-api` function address as the origin. Append `/api/v1/crm` and the paths below. No website reverse-proxy route is assumed. The OpenAPI server variable is an unset example until deployment is verified.

Send `Authorization: Bearer` with the issued key. JSON writes require a unique `Idempotency-Key` of 8–128 characters. Repeat the same key only with the exact same request; different bodies return 409. A still-processing request also returns 409; completed failed requests retain their failure instead of appearing successful.

| Path | Methods | Scope |
|---|---|---|
| `/prospects` | GET, POST | `prospects:read`, `prospects:write` respectively |
| `/prospects/bulk` | POST | `prospects:write` |
| `/prospects/{id}` | GET, PATCH | `prospects:read`, `prospects:write` respectively |
| `/prospects/{id}/activities` | POST | `activities:write` |
| `/prospects/{id}/research` | POST | `activities:write` |
| `/prospects/{id}/outreach-drafts` | POST | `activities:write` |
| `/tasks` | GET | `tasks:read` |
| `/tasks/{id}` | PATCH | `tasks:write` |
| `/metrics` | GET | `metrics:read` |
| `/health` | GET | Valid active key |

Search with normalized `domain` and zero-based `page` before submitting. Pages contain at most 25 records. Creation requires a business name, a valid website and at least one research-evidence entry. An email is optional. Supply dated research evidence and source URLs; uncertain claims must stay unverified. A new identity is not permission to send marketing. Domain/email deduplication returns existing prospect identities; customer-associated identities cannot be updated through Muse.

Bulk request shape: `{"prospects":[...]}`; maximum 100 entries and 256 KB request body. Per-key default: 120 requests/minute. Exceeded limits return 429 and `Retry-After` in seconds. Honor that delay, back off on provider errors, and do not rotate keys to bypass limits.

Muse can research prospects, add evidence/notes/outreach drafts, and complete its assigned tasks. It cannot access signed documents or customer profiles, claim a prospect registered/paid, change credits, delete records or send emails. A draft remains a draft until an administrator reviews consent and explicitly approves separate delivery.

Never give Muse an Emailit Full Access key, the RentalWaivers connector credential or the webhook secret. An existing Emailit key named `muse` is not restricted by this CRM; revoke/rotate it in Emailit if it was shared with an external agent. That provider-side action has not been performed here. Authorized outreach must be reviewed through CRM; there is deliberately no direct Emailit sending permission in the Muse API.

CRM administrators can register only `RentalWaivers:`-named provider resources and must separately document their isolation review. Full shared-workspace campaign, audience, contact and automation lists are not returned to external agents. API monitoring records request counts and rejected responses by key; it never records credentials.

OpenAPI: `/crm-openapi.json`. No real API key is embedded in this documentation.