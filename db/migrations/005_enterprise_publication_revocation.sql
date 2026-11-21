-- Propagate evidence revocation to the public batch publication.
-- Existing deployments created by migration 004 only allowed `published`.
do $$
begin
  alter table if exists truthpass_enterprise_batch_publications
    drop constraint if exists truthpass_enterprise_batch_publications_status_check;
  alter table if exists truthpass_enterprise_batch_publications
    add constraint truthpass_enterprise_batch_publications_status_check
    check (status in ('published', 'revoked'));
end $$;
