-- Persistent single-use attestation nonce guard.
-- The unique key is scoped by the server-generated replay key and survives
-- process restarts and multi-instance deployments.

create table if not exists truthpass_evidence_replay_guard (
  replay_key text primary key,
  reserved_at timestamptz not null default now()
);

