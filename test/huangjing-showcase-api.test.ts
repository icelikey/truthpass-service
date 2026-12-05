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
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
}

test("黄精源头示范档案接口实时核验9轮蒸晒并标注演示边界", async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/standards/huangjing/showcase`);
    const body = (await res.json()) as Record<string, any>;
    assert.equal(res.status, 200);
    assert.equal(body.dataMode, "demo/synthetic");
    assert.equal(body.product.batchId, "HJ-2026-001");
    assert.equal(body.validation.status, "process_recorded");
    assert.equal(body.cycles.length, 9);
    assert.ok(Array.isArray(body.openGaps) && body.openGaps.length >= 2);
  });
});

test("黄精专属实证导购 Agent 遵守非医疗合规红线并返回依据", async () => {
  await withServer(async (baseUrl) => {
    const emptyRes = await fetch(`${baseUrl}/api/standards/huangjing/showcase/ask`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question: "" }),
    });
    assert.equal(emptyRes.status, 422);

    const askSugar = await fetch(`${baseUrl}/api/standards/huangjing/showcase/ask`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-truthpass-request-id": "hj-guide-001" },
      body: JSON.stringify({ question: "适合控糖父母吗？" }),
    });
    const sugarBody = (await askSugar.json()) as Record<string, any>;
    assert.equal(askSugar.status, 200);
    assert.equal(sugarBody.traceId, "hj-guide-001");
    assert.equal(sugarBody.dataMode, "demo/synthetic");
    assert.match(sugarBody.answer, /多花黄精|外源糖|样板/);
    assert.ok(Array.isArray(sugarBody.citations) && sugarBody.citations.length >= 1);

    const askMedical = await fetch(`${baseUrl}/api/standards/huangjing/showcase/ask`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question: "吃了能治病降压吗？" }),
    });
    const medBody = (await askMedical.json()) as Record<string, any>;
    assert.equal(askMedical.status, 200);
    assert.match(medBody.answer, /绝不宣称治病|医疗|医生/);
  });
});
