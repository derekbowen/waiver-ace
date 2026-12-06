# Calls between functions

- The service client's functions.invoke sends the current-format service key only in `apikey`, with no Authorization header. A function called by another function verifies the caller with `_shared/service-auth.ts`, reading Authorization or, when absent, `apikey`; callers of user-only functions pass an explicit Authorization header and the organization they already verified.

- The standard API and Agent Access send signing invitations only by calling send-signing-email with an explicit service Authorization header and the organization they verified; neither talks to an email provider itself, and the API accepts only templates and waivers owned by the key's organization.
- Server code awaits every database write, including usage timestamps: an un-awaited query builder never runs.
