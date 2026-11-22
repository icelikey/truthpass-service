import assert from "node:assert/strict";
import test from "node:test";
import { createApiServer } from "../api-server.js";

async function withServer(run: (baseUrl: string) => Promise<void>): Promise<void> {
  const server = createApiServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test("黄精过程核验接口只返回确定性过程状态", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/standards/huangjing/process/validate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        scope: { tenantId: "tenant-huangjing", productId: "huangjing-slice", batchId: "HZ-2026-001" },
        events: [{
          schemaVersion: "truthpass.huangjing.process.v1",
          eventId: "steaming-1",
          tenantId: "tenant-huangjing",
          productId: "huangjing-slice",
          batchId: "HZ-2026-001",
          processKind: "steaming",
          cycle: 1,
          startedAt: "2026-11-01T00:00:00Z",
          endedAt: "2026-11-01T01:00:00Z",
          inputWeightKg: 100,
          outputWeightKg: 90,
          operatorId: "operator-1",
          equipmentId: "steamer-1",
          mediaRefs: [{ evidenceId: "ev-media-1", batchId: "HZ-2026-001", kind: "media" }],
          status: "submitted",
        }],
      }),
    });
    const body = await response.json() as Record<string, any>;
    assert.equal(response.status, 200);
    assert.equal(body.validation.status, "review_required");
    assert.deepEqual(body.validation.missingDryingCycles, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    assert.equal(body.writeBoundary, "read_only_validation");
    assert.equal(body.dataMode, "demo/synthetic");
  });
});
