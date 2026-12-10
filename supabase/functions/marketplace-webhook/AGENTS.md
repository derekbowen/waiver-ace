# Scheduling connections

- Keep TidyCal/Calendly booking parsing and lifecycle decisions in scheduling.ts and provider calls in scheduling-api.ts; the server adapter must reuse flow.ts for waiver creation and delivery, so booking retries preserve the existing atomic credit and duplicate guards.
- Store scheduler tokens/signing keys sealed in service-only integration_secrets; never return them to the browser, because tenant administrators may receive status but not stored credentials.
- Keep unverified scheduling integrations behind the platform-owner testing gate and outside the public catalog; fixture tests are not live-provider release evidence.
- Calendly customer consent must use the App User Connector; do not enable the direct-token fallback, because each organization connects its own scheduler account.
