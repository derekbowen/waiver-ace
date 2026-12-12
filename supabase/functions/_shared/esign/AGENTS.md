# Signature lifecycle

- Signature orchestration, PDF rendering, and policy live in this shared directory so sending and maintenance deploy independently with the same implementation.
- Persist signed PDFs under evidence-addressed immutable keys and authorize downloads only from the recorded winner, because retries must never replace signed evidence.
- Dispatch identities bind the request, notice kind, and normalized recipient; claim with a conditional database update and retry with the same provider idempotency key, because ambiguous queue responses must not duplicate delivery.
- The public signature-request routes (waiverflow-api/esign-api.ts) and the dashboard share _shared/esign (service, templates, api-rules, autofill); the API adds no signing logic of its own, so both always behave the same.
- E-signature templates are a PDF copy plus one JSON description per template under <org>/templates/ in the private esign-documents bucket, read and written only by server functions; no table is involved.
- Automatic field placement sends only text positions measured in the browser to the model and the server computes every box (autofill.ts planFields); it is charged after the fields are saved, with one run per draft per minute enforced by bump_rate_limit.
- Signing links are returned only to the owning organization (dashboard or its API key) and only while it is that recipient's turn; resends use their own dispatch identity (-rN) capped at 5 emails per person, 10 minutes apart.
- The ready-made signing page (starter.ts) is drawn in code and listed for every enabled organization under a fixed id; using it writes a fresh PDF into the new request's folder, so no account can change or delete what others see.
