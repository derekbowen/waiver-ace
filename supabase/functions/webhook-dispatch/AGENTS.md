# webhook-dispatch

- Database code wakes the webhook delivery worker with a database-generated token checked by a yes/no routine, because migrations may not read stored platform keys.
