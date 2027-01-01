begin;

-- Restore the prior definitions from before 20270101002100.
-- (The previous definitions are retained in the PR history and should be
-- replaced here with the exact pg_get_functiondef output before approval.)
drop function if exists public.localdino_create_first_business(uuid,text,jsonb);
drop function if exists public.ld_hub_commit(uuid,uuid,uuid,text,jsonb);

commit;