import test from "node:test";
import assert from "node:assert/strict";
import { ScopedMemoryShadowStore } from "../src/agent-memory/scoped-memory.js";

const base = {
  scopeType: "batch" as const,
  tenantId: "tenant-fish-oil-demo",
  productId: "fish-oil",
  batchId: "FO-2026-001",
  agentId: "consumer-agent-001",
  kind: "process_lesson" as const,
  content: "先解释冷链缺口，再提示用户联系商家补证。",
  sourceRefs: ["agent-run:run-001"],
  evidenceIds: ["ev-cold-chain-001"],
  policyVersion: "fish-oil-quality@v1",
  shareScope: "tenant" as const,
  retention: "workflow" as const,
};

test("scoped memory requires evidence for factual lessons", () => {
  const store = new ScopedMemoryShadowStore();
  assert.throws(() => store.add({ ...base, memoryId: "mem-missing", evidenceIds: [] }), /evidenceIds/);
});

test("memory retrieval is restricted to the exact agent batch context", () => {
  const store = new ScopedMemoryShadowStore();
  store.add({ ...base, memoryId: "mem-001" });
  assert.equal(store.search({ tenantId: base.tenantId, productId: base.productId, batchId: base.batchId, agentId: base.agentId }).length, 1);
  assert.equal(store.search({ tenantId: base.tenantId, productId: base.productId, batchId: "FO-2026-002", agentId: base.agentId }).length, 0);
  assert.equal(store.search({ tenantId: "other-tenant", productId: base.productId, batchId: base.batchId, agentId: base.agentId }).length, 0);
});

test("revoked memories disappear from explanation context", () => {
  const store = new ScopedMemoryShadowStore();
  store.add({ ...base, memoryId: "mem-002" });
  assert.equal(store.revoke("mem-002"), true);
  assert.deepEqual(store.buildExplanationContext(base).memoryRefs, []);
});

test("explanation context carries references but no verifier or transaction state", () => {
  const store = new ScopedMemoryShadowStore();
  store.add({ ...base, memoryId: "mem-003" });
  const context = store.buildExplanationContext(base);
  assert.equal(context.explanationOnly, true);
  assert.deepEqual(Object.keys(context.memoryRefs[0]).sort(), ["content", "evidenceIds", "kind", "memoryId", "policyVersion", "sourceRefs"]);
});

test("workflow checkpoint resumes only inside the original scope", () => {
  const store = new ScopedMemoryShadowStore();
  store.saveCheckpoint({ checkpointId: "cp-001", workflowId: "wf-001", tenantId: base.tenantId, productId: base.productId, batchId: base.batchId, agentId: base.agentId, sequence: 2, state: { stage: "retrieval_completed" } });
  const resumed = store.resumeCheckpoint("cp-001", base);
  assert.equal(resumed.sequence, 2);
  assert.equal(resumed.state.stage, "retrieval_completed");
  assert.throws(() => store.resumeCheckpoint("cp-001", { ...base, batchId: "FO-2026-002" }), /scope mismatch/);
});
