import assert from "node:assert/strict";
import test from "node:test";
import { evaluateFishOilQuality } from "../src/enterprise/fish-oil-quality.js";

function record(evidenceId: string, occurredAt: string, kind: "inspection" | "cold_chain", payload: Record<string, unknown>) {
  return {
    evidenceId,
    batchId: "FO-2026-001",
    kind,
    status: "submitted" as const,
    occurredAt,
    payload,
  } as any;
}

test("fish-oil quality uses the latest inspection and maximum cold-chain gap", () => {
  const checks = evaluateFishOilQuality([
    record("EV-OLD", "2026-10-01T00:00:00Z", "inspection", { epaDhaPercent: 75, peroxideValue: 2, totox: 10, heavyMetals: { pb: 0.1, hg: 0.01, cd: 0.01, as: 0.1 } }),
    record("EV-NEW", "2026-10-02T00:00:00Z", "inspection", { epaDhaPercent: 68, peroxideValue: 2, totox: 10, heavyMetals: { pb: 0.1, hg: 0.01, cd: 0.01, as: 0.1 } }),
    record("EV-COLD-1", "2026-10-01T00:00:00Z", "cold_chain", { gapHours: 2 }),
    record("EV-COLD-2", "2026-10-02T00:00:00Z", "cold_chain", { gapHours: 8 }),
  ]);
  const epa = checks.find((check) => check.code === "epa_dha");
  const cold = checks.find((check) => check.code === "cold_chain");
  assert.equal(epa?.status, "failed");
  assert.deepEqual(epa?.evidenceIds, ["EV-OLD", "EV-NEW"]);
  assert.equal(cold?.status, "failed");
  assert.match(cold?.detail ?? "", /8/);
});
