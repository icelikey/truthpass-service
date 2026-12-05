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

const TINY_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2f0AAAAASUVORK5CYII=";

test("黄精 L1 测评接口返回确定性排雷结论、空输入返回 422、无视觉密钥安全回退", async () => {
  await withServer(async (baseUrl) => {
    const emptyRes = await fetch(`${baseUrl}/api/standards/huangjing/evaluate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    const emptyBody = (await emptyRes.json()) as Record<string, any>;
    assert.equal(emptyRes.status, 422);
    assert.equal(emptyBody.error, "HUANGJING_EVALUATE_INPUT_REQUIRED");

    const validRes = await fetch(`${baseUrl}/api/standards/huangjing/evaluate`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-truthpass-request-id": "hj-test-001" },
      body: JSON.stringify({
        productTitle: "直播间特惠九蒸九晒黑芝麻黄精丸",
        priceCny: 29.9,
        netWeightGrams: 500,
        claimsNineSteamNineDry: true,
        ingredientsText: "黑芝麻、麦芽糖浆、蜂蜜、黄精粉",
        standardCode: "SB/T 10018 压片糖果",
        persona: "elderly_gift",
      }),
    });
    const validBody = (await validRes.json()) as Record<string, any>;
    assert.equal(validRes.status, 200);
    assert.equal(validBody.traceId, "hj-test-001");
    assert.equal(validBody.dataMode, "l1_screening");
    assert.equal(validBody.writeBoundary, "read_only_screening");
    assert.equal(validBody.visionMode, "not_requested");
    assert.equal(validBody.evaluation.riskLevel, "high");
    assert.equal(validBody.evaluation.trustLevel, "L1_SNAPSHOT_SCREENING");

    const imgRes = await fetch(`${baseUrl}/api/standards/huangjing/evaluate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        productTitle: "新化九制无糖黄精片",
        priceCny: 220,
        netWeightGrams: 500,
        ingredientsText: "多花黄精",
        standardCode: "中国药典参考",
        imageDataUrl: TINY_PNG_DATA_URL,
      }),
    });
    const imgBody = (await imgRes.json()) as Record<string, any>;
    assert.equal(imgRes.status, 200);
    assert.ok(imgBody.visionMode === "fallback_manual" || imgBody.visionMode === "model_extracted");
    assert.equal(imgBody.evaluation.trustLevel, "L1_SNAPSHOT_SCREENING");
  });
});

test("黄精匿名盲测投票池支持读取与重复累加", async () => {
  await withServer(async (baseUrl) => {
    const listRes = await fetch(`${baseUrl}/api/standards/huangjing/blind-test-votes`);
    const listBody = (await listRes.json()) as Record<string, any>;
    assert.equal(listRes.status, 200);
    assert.ok(Array.isArray(listBody.items) && listBody.items.length >= 3);

    const uniqueTitle = `测试盲测黄精样本-${Date.now()}`;
    const firstVote = await fetch(`${baseUrl}/api/standards/huangjing/blind-test-vote`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ productTitle: uniqueTitle, priceCny: 168, note: "测多糖和二氧化硫" }),
    });
    const firstBody = (await firstVote.json()) as Record<string, any>;
    assert.equal(firstVote.status, 200);
    assert.equal(firstBody.item.votes, 1);

    const secondVote = await fetch(`${baseUrl}/api/standards/huangjing/blind-test-vote`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ productTitle: uniqueTitle }),
    });
    const secondBody = (await secondVote.json()) as Record<string, any>;
    assert.equal(secondVote.status, 200);
    assert.equal(secondBody.item.votes, 2);
  });
});

test("MCP tools/call 支持无 batchId 调用 truthpass.evaluate_huangjing", async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-request-id": "mcp-hj-001" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "hj-1",
        method: "tools/call",
        params: {
          name: "truthpass.evaluate_huangjing",
          arguments: {
            productTitle: "29元九蒸九晒黄精丸",
            priceCny: 29,
            netWeightGrams: 500,
            claimsNineSteamNineDry: true,
            ingredientsText: "麦芽糖、黑芝麻、黄精",
            persona: "sugar_control",
          },
        },
      }),
    });
    const body = (await res.json()) as Record<string, any>;
    assert.equal(res.status, 200);
    assert.equal(body.result._meta.traceId, "mcp-hj-001");
    assert.equal(body.result.structuredContent.evaluation.riskLevel, "high");
    assert.equal(body.result.structuredContent.writeBoundary, "read_only_screening");
  });
});
