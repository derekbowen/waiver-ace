# webhook-dispatch

- Database code wakes the webhook delivery worker with a database-generated token checked by a yes/no routine, because migrations may not read stored platform keys.
- Its hourly check and once-a-minute retry are platform-managed HTTP schedules, never SQL-authored: the platform rejects SQL that combines cron and HTTP calls or reads cron tables.
