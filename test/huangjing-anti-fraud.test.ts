import assert from "node:assert/strict";
import test from "node:test";
import { createApiServer } from "../api-server.js";
import {
  auditHuangjingAntiFraud,
  calculateMaxSealUnits,
  issueHuangjingChallenge,
} from "../src/standards/huangjing-anti-fraud.js";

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

test("防造假交叉核验能拦截雨天日晒、发码超限、多地复制码和众包感官熔断", () => {
  const challenge = issueHuangjingChallenge("HJ-2026-001", 4, Date.parse("2026-11-24T01:00:00.000Z"));
  assert.match(challenge.code, /^HJ-04-\d{3}$/);
  assert.equal(calculateMaxSealUnits(24.2, 250), 96);

  const flagged = auditHuangjingAntiFraud({
    batchId: "HJ-2026-001",
    challengeIssuedAt: challenge.issuedAt,
    challengeExpiresAt: challenge.expiresAt,
    submittedAt: "2026-11-24T01:40:00.000Z", // expired > 15 min
    challengeCodeExpected: challenge.code,
    challengeCodeObserved: challenge.code,
    dryingMode: "outdoor_sun",
    originWeather: "rainy",
    finalDryWeightKg: 24.2,
    unitNetWeightGrams: 250,
    issuedSealCount: 150, // exceeds 96 cap
    sealTotalScans: 12,
    sealDistinctCities: 5,
    crowdNegativeReports: 3,
  });

  assert.equal(flagged.overallStatus, "alert_triggered");
  assert.ok(flagged.checks.some((c) => c.code === "CHALLENGE_EXPIRED_OR_BACKDATED" && c.status === "flagged"));
  assert.ok(flagged.checks.some((c) => c.code === "WEATHER_CONFLICT_OUTDOOR_DRYING" && c.status === "flagged"));
  assert.ok(flagged.checks.some((c) => c.code === "SEAL_OVER_ISSUANCE" && c.status === "flagged"));
  assert.ok(flagged.checks.some((c) => c.code === "SEAL_CLONE_SUSPECTED" && c.status === "flagged"));
  assert.ok(flagged.checks.some((c) => c.code === "CROWD_CIRCUIT_BREAKER" && c.status === "flagged"));
});

test("防造假挑战码签发接口与交叉审计接口可正常调用", async () => {
  await withServer(async (baseUrl) => {
    const chgRes = await fetch(`${baseUrl}/api/standards/huangjing/challenge`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ batchId: "HJ-2026-001", cycle: 7 }),
    });
    const chg = (await chgRes.json()) as Record<string, any>;
    assert.equal(chgRes.status, 200);
    assert.match(chg.code, /^HJ-07-\d{3}$/);

    const auditRes = await fetch(`${baseUrl}/api/standards/huangjing/anti-fraud/audit`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        batchId: "HJ-2026-001",
        challengeIssuedAt: chg.issuedAt,
        challengeExpiresAt: chg.expiresAt,
        submittedAt: chg.issuedAt,
        challengeCodeExpected: chg.code,
        challengeCodeObserved: chg.code,
        dryingMode: "outdoor_sun",
        originWeather: "sunny",
        finalDryWeightKg: 24.2,
        unitNetWeightGrams: 250,
        issuedSealCount: 96,
        sealTotalScans: 1,
        sealDistinctCities: 1,
        crowdNegativeReports: 0,
      }),
    });
    const auditBody = (await auditRes.json()) as Record<string, any>;
    assert.equal(auditRes.status, 200);
    assert.equal(auditBody.overallStatus, "cross_checked");
    assert.equal(auditBody.maxSealUnits, 96);

    const askRes = await fetch(`${baseUrl}/api/standards/huangjing/showcase/ask`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question: "手机怎么防厂家摆拍造假和调包？" }),
    });
    const askBody = (await askRes.json()) as Record<string, any>;
    assert.equal(askRes.status, 200);
    assert.match(askBody.answer, /随机暗号|气象|96/);

    const openApiRes = await fetch(`${baseUrl}/api/standards/huangjing/openapi.json`);
    const openApi = (await openApiRes.json()) as Record<string, any>;
    assert.equal(openApiRes.status, 200);
    assert.equal(openApi.openapi, "3.0.3");
    assert.equal(openApi.servers?.[0]?.url, baseUrl);
    assert.ok(openApi.paths?.["/api/standards/huangjing/evaluate"]?.post?.operationId === "evaluateHuangjingListing");
    assert.ok(openApi.paths?.["/api/standards/huangjing/showcase"]?.get?.operationId === "getHuangjingShowcase");
    assert.ok(openApi.paths?.["/api/standards/huangjing/showcase/ask"]?.post?.operationId === "askHuangjingShowcaseGuide");
    assert.ok(openApi.paths?.["/api/standards/huangjing/challenge"]?.post?.operationId === "issueHuangjingChallenge");
    assert.ok(openApi.paths?.["/api/standards/huangjing/anti-fraud/audit"]?.post?.operationId === "auditHuangjingAntiFraud");
  });
});
