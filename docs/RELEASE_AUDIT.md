# TruthPass Release Audit

Audit date: 2026-12-25 UTC
Repository: `E:\\黑客松`
Branch: `codex/frontend-grok-v1.5.0`
HEAD at audit start: `d38c866 fix: include podcast room api in deployment`

## Validation summary

| Check | Result | Evidence |
|---|---|---|
| TypeScript typecheck | PASS | `npm run typecheck` completed with exit code 0 |
| Web production build | PASS | `npm run build` completed, Vite built 539 modules, web build verification passed |
| Automated tests | PASS | 260 tests passed, 0 failed, 0 skipped |
| Local API health | PASS | `GET /api/health` returned 200 |
| Local Agent status | PASS | `GET /api/agent/status` returned 200 |
| Local chain status | PASS | `GET /api/chain/status` returned 200, chainId 677 |
| Local batch overview | PASS | `GET /api/public/batches/FO-2026-001/overview` returned 200 |
| Local Agent SSE | PASS | `POST /api/agent/query/stream` returned 200 and completed the expected event sequence |

## SSE verification

Observed sequence for `FO-2026-001`:

```text
begin
reading_batch active/completed
retrieval_completed
verifier_checked active/completed
jev_routed active/completed
model_started
model_completed fallback
meta
answer
done
```

The response preserved:

```text
tenantId: tenant-fish-oil-demo
productId: fish-oil
batchId: FO-2026-001
traceId: present
dataMode: demo/synthetic
evidenceIds: current-batch scoped
```

The deterministic fallback correctly reported that the batch needs review because production coverage is incomplete. The response did not claim a real certification or a successful purchase.

## Contract and safety coverage

The automated suite covered cross-batch rejection, cross-role rejection, unknown evidence references, model score/verdict rejection, deterministic consumer evidence selection, synthetic-data boundaries, replay versus current receipt, payment and feedback receipt checks, JEV fallback, OpenCode 402 fallback, OpenCode 200 contract validation, rate limits, and chain write boundaries.

## Release risks that remain

1. The checked-out workspace contains many untracked release artifacts and archives. They are not included in the tracked commit, but they make release provenance harder to audit.
2. The local API started without `.env` and reported `deterministic_fallback`; this is expected for a credential-free local run. Production model participation must be verified separately from the deployed environment.
3. The current batch remains `demo/synthetic`. The current session has no real purchase receipt.
4. Chain status can expose historical replay data while the live RPC is unavailable. The UI must keep replay history separate from current transaction status.
5. The build emitted a large JavaScript chunk warning. This does not block release, but code splitting should be scheduled before mobile and broader consumer rollout.
6. The test suite logs an expected SMTP connection refusal when feedback email delivery is not configured. The feedback path still passes its deterministic checks, but email delivery needs a configured provider for production.

## Recommended release gate

A production release can proceed for the demo surface after the tracked deployment commit is verified and the deployed API smoke checks pass. A real-customer release requires all of the following before changing the public data mode from `demo/synthetic` to `external`:

- a real tenant and user identity
- real signed production and inspection evidence
- a real logistics or cold-chain record
- persistent database and object storage read-back
- payment callback verification bound to the batch
- a verified purchase receipt
- purchase-bound feedback
- rollback and monitoring checks


## Second audit after hardening and shadow-memory changes

The post-change test suite passed 262 tests with zero failures. New coverage includes the JEV payload heavy-metals path, prevention of provider upgrades over missing evidence, latest inspection and maximum cold-chain aggregation, production feedback authorization, external purchase quote scoping, provider-unconfigured payment failure, scoped memory evidence requirements, memory revocation, and workflow checkpoint scope checks.

The Alma-style adapter remains a process-local shadow store and is not wired into the production query path. This is appropriate for the current experiment. Its current search behavior requires an exact tenant, product, batch, and agent match for every memory record. Records declared as `tenant` or `product` scope therefore do not yet provide cross-batch or cross-agent sharing. Keep the adapter in shadow mode until the scope semantics and persistence behavior are explicitly defined and tested.

The frontend timeout path now produces a visible error card and retry action. When a newer request aborts an older request, the older message is marked as superseded instead of remaining in a running state.

Production feedback authorization now fails closed when `TRUTHPASS_FEEDBACK_MODE=production` or the production mode flag is enabled. Demo mode intentionally retains the legacy fixture path. The regression suite covers missing authorization. A valid grant and denied-scope end-to-end case should still be added before enabling production feedback for external customers.

## Online smoke checks

At the second audit pass, the current Vercel and cloud-host public endpoints were reachable.

- Vercel health, Agent status, and batch overview returned HTTP 200.
- Vercel Agent SSE returned HTTP 200 with `provider=opencode`, `model=deepseek-v4.1-flash`, `modelAssisted=true`, `providerResponseStatus=200`, and `validationStatus=accepted`.
- The cloud-host health and Agent status endpoints returned HTTP 200 with the same OpenCode model metadata.
- The cloud-host Chain status endpoint returned HTTP 200 but reported `status=unavailable` and `rpcLive=false`.
- Both online surfaces continue to report `dataMode=demo/synthetic` and no current purchase receipt.

## Final local smoke after the hardening pass

The rebuilt API on `localhost:4173` returned JSON `200` for health, Agent status, chain status, and the fish-oil batch overview. The stream endpoint returned `200 text/event-stream` and preserved the expected sequence with `traceId=final-smoke-001`, `tenantId=tenant-fish-oil-demo`, `productId=fish-oil`, `batchId=FO-2026-001`, and `dataMode=demo/synthetic`.

The newer frontend request marks an aborted older request as superseded. The production feedback regression covers the missing-token `401` path. A valid-grant `200` path and an explicitly denied-scope `403` path remain useful additions before a real external feedback rollout.

## Final deployment verification

- Vercel Production deployment `dpl_2mRzpHkBLGLFb4DFvWPX4GYAEaHN` is `READY` for commit `fcf4f535d2555acb4983c1520ad4c9518dcc5e98`.
- `https://truthpass-service.vercel.app` returned HTTP 200 for health, Agent status, chain status, and batch overview.
- Vercel SSE returned `provider=opencode`, `model=deepseek-v4.1-flash`, `modelAssisted=true`, `providerResponseStatus=200`, `validationStatus=accepted`, and `runtimeStatus=completed`.
- The cloud host is running `/home/ubuntu/truthpass/20261225124835` with `truthpass.service` active.
- The cloud-host SSE also returned OpenCode HTTP 200 with `modelAssisted=true` and `validationStatus=accepted`.
- The cloud-host Chain 677 endpoint remains `rpcLive=false`. It continues to expose replay/history boundaries without claiming a current receipt.

## Enterprise pilot commerce pass

The enterprise pilot commerce changes are included in commit `d6e0b64e8a2e4c6a24a637b187214e2121cc0304` and were rechecked with 262 passing tests. External batch purchase quotes now preserve the published tenant, product, and `dataMode=external` context. Alipay and PayPal creation fail closed with `provider_unconfigured` when merchant credentials are absent.

The latest Vercel Production deployment is `dpl_D2Eo5q3XnradUsp5N9bwnd1i4Jpz`. The cloud host is running `/home/ubuntu/truthpass/20261225150027`. Both surfaces returned OpenCode HTTP 200 with `modelAssisted=true` and `validationStatus=accepted` after the update.
