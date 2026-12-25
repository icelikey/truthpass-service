# Alma-style memory shadow mode

TruthPass currently uses `src/agent-memory/scoped-memory.ts` as a process-local experiment. It is not connected to the production query pipeline and it is not a source of product facts.

## Current boundary

Every memory record must carry the exact:

```text
tenantId
productId
batchId
agentId
evidenceIds
policyVersion
```

The shadow store only returns records when all four execution scopes match the query. This deliberately makes the current `tenant`, `product`, and `user` scope names conservative. They describe the intended future model, but they do not grant cross-batch or cross-agent sharing yet.

Memory can influence explanation context and question ordering. It cannot create or change:

```text
Verifier status
JEV status
quality numbers
purchase status
payment status
receipt status
```

Facts require at least one `evidenceId`. Public memory requires `approvedBy`. Revoked records are excluded immediately. Workflow checkpoints require an exact scope match and a SHA-256 state hash.

## Promotion gate

Before this adapter is connected to production, add database persistence, explicit `shareScope` rules, user consent, deletion and retention handling, and tests for cross-batch and cross-agent sharing. A memory hit must resolve back to a TruthPass evidence reference before it can influence a customer-facing explanation.
