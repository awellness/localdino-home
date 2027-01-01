-- VERIFY AGAINST LIVE pg_get_functiondef BEFORE APPLYING
-- The repository has no migration defining localdino_create_first_business or
-- ld_hub_commit. Their live definitions must be copied from pg_get_functiondef
-- before this migration can be made executable. This guard prevents applying
-- an unverified reconstructed function body.
begin;
do $$
begin
  raise exception 'STOP: copy live pg_get_functiondef for localdino_create_first_business and ld_hub_commit before applying specialty migration';
end $$;
commit;
