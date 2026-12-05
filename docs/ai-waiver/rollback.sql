-- Switches the AI waiver builder off. The builder checks for these routines and hides itself without them.
-- The generation history and ledger rows are kept on purpose: they are what stops a second free
-- generation or a second charge if the builder is switched back on. Re-apply with migration.sql.
DROP FUNCTION IF EXISTS public.begin_ai_waiver_generation(uuid, uuid, uuid, integer);
DROP FUNCTION IF EXISTS public.finish_ai_waiver_generation(uuid, boolean, jsonb);
