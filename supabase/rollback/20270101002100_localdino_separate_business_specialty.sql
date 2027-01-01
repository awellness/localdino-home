-- VERIFY AGAINST LIVE pg_get_functiondef BEFORE APPLYING
-- No rollback is executable until the verified prior function definitions are
-- inserted here. This placeholder intentionally prevents an unsafe rollback.
begin;
do $$
begin
  raise exception 'STOP: insert exact prior pg_get_functiondef bodies before rollback';
end $$;
commit;
