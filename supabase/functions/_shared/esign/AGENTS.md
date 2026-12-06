# Signature lifecycle

- Signature orchestration, PDF rendering, and policy live in this shared directory so sending and maintenance deploy independently with the same implementation.
- Persist signed PDFs under evidence-addressed immutable keys and authorize downloads only from the recorded winner, because retries must never replace signed evidence.
- Dispatch identities bind the request, notice kind, and normalized recipient; claim with a conditional database update and retry with the same provider idempotency key, because ambiguous queue responses must not duplicate delivery.