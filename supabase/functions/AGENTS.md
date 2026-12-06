# Calls between functions

- The service client's functions.invoke sends the current-format service key only in `apikey`, with no Authorization header. A function called by another function verifies the caller with `_shared/service-auth.ts`, reading Authorization or, when absent, `apikey`; callers of user-only functions pass an explicit Authorization header and the organization they already verified.
