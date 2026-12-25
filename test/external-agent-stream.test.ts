import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";
import { evidenceSigningPayload } from "../src/security/evidence-signatures.js";
import type { EnterpriseEvidenceEnvelope } from "../src/enterprise/pilot-store.js";

// Configure the server before importing api-server.ts. Its trusted issuer
// registry is intentionally built once at module load time.
process.env.DATA_BACKEND = "memory";
process.env.TRUTHPASS_AGENT_GATEWAY_TOKEN = "external-stream-test-token";
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
process.env.TRUTHPASS_TRUSTED_ISSUER_KEYS = JSON.stringify([{
  issuerId: "issuer-stream-test",
  keyId: "issuer-stream-test-key",
  publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
}]);
const { createApiServer } = await import("../api-server.js");

type SseEvent = Record<string, any>;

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

function signedEvidence(
  kind: EnterpriseEvidenceEnvelope["kind"],
  evidenceId: string,
  overrides: { tenantId?: string; brandId?: string; productId?: string; batchId?: string } = {},
): EnterpriseEvidenceEnvelope {
  const batchId = overrides.batchId ?? "FO-REAL-STREAM-001";
  const base: EnterpriseEvidenceEnvelope = {
    schemaVersion: "evidence.v1",
    tenantId: overrides.tenantId ?? "tenant-fish-oil-demo",
    brandId: overrides.brandId ?? "brand-stream-test",
    productId: overrides.productId ?? "fish-oil",
    batchId,
    ...(kind === "inspection" ? { sampleId: "SAMPLE-STREAM-001" } : {}),
    evidenceId,
    kind,
    issuerId: "issuer-stream-test",
    sourceKind: kind === "inspection" ? "third_party" : kind === "cold_chain" ? "platform_device" : "manufacturer",
    occurredAt: "2026-11-01T08:00:00.000Z",
    payload: kind === "production"
      ? { schemaVersion: "production.event.v1", stage: "encapsulation", sequence: 1, startedAt: "2026-11-01T08:00:00.000Z", endedAt: "2026-11-01T08:30:00.000Z", inputs: [], outputs: [{ lotId: "OUTPUT-STREAM-001", quantity: 100, unit: "kg" }], observations: [], deviations: [], sourceEvidenceIds: [] }
      : kind === "inspection"
        ? { batchId, source: "external", epaDhaPercent: 78, peroxideValue: 2.1, totox: 11, heavyMetals: { pb: 0.02, hg: 0.01, cd: 0.03, as: 0.1 } }
        : kind === "cold_chain"
          ? { batchId, source: "external", coldChainGapHours: 0 }
          : { batchId, source: "external", quantity: 100 },
    dataMode: "external",
  };
  const claims = {
    keyId: "issuer-stream-test-key",
    nonce: createHash("sha256").update(evidenceId).digest("hex").slice(0, 32),
    expiresAt: "2027-12-31T23:59:59.000Z",
  };
  const signature = sign(null, Buffer.from(evidenceSigningPayload(base, claims)), privateKey).toString("base64");
  return { ...base, attestation: { algorithm: "Ed25519", ...claims, signature } };
}

async function importEvidence(baseUrl: string, evidence: EnterpriseEvidenceEnvelope, requestId: string, tenantId = "tenant-fish-oil-demo"): Promise<void> {
  const response = await fetch(`${baseUrl}/api/tenants/${tenantId}/evidence/import`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer external-stream-test-token",
      "x-truthpass-tenant": tenantId,
      "x-truthpass-request-id": requestId,
    },
    body: JSON.stringify(evidence),
  });
  assert.ok(response.status === 201 || response.status === 200, await response.text());
}

function parseSse(text: string): SseEvent[] {
  return text.split(/\n\n/)
    .filter((chunk) => chunk.startsWith("data: "))
    .map((chunk) => JSON.parse(chunk.slice("data: ".length)) as SseEvent);
}

test("published external batch keeps external context throughout query stream", async () => {
  await withServer(async (baseUrl) => {
    for (const [index, kind] of (["production", "inspection", "cold_chain", "shipment"] as const).entries()) {
      await importEvidence(baseUrl, signedEvidence(kind, `EV-STREAM-${index}`), `stream-import-${index}`);
    }

    const publish = await fetch(`${baseUrl}/api/tenants/tenant-fish-oil-demo/batches/FO-REAL-STREAM-001/publish`, {
      method: "POST",
      headers: {
        authorization: "Bearer external-stream-test-token",
        "x-truthpass-tenant": "tenant-fish-oil-demo",
        "x-truthpass-request-id": "stream-publish-001",
      },
    });
    assert.ok(publish.status === 200 || publish.status === 201, await publish.text());

    const quote = await fetch(`${baseUrl}/api/public/batches/FO-REAL-STREAM-001/purchase-quote`);
    const quoteBody = await quote.json() as Record<string, any>;
    assert.equal(quote.status, 200);
    assert.equal(quoteBody.dataMode, "external");
    assert.equal(quoteBody.tenantId, "tenant-fish-oil-demo");
    assert.equal(quoteBody.productId, "fish-oil");
    assert.equal(quoteBody.status, "quote_ready");
    assert.equal(quoteBody.chainStatus, "not_started");

    const response = await fetch(`${baseUrl}/api/agent/query/stream`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-truthpass-request-id": "stream-query-001" },
      body: JSON.stringify({ batchId: "FO-REAL-STREAM-001", question: "请解释这批鱼油的检测和运输资料。" }),
    });
    assert.equal(response.status, 200);
    const events = parseSse(await response.text());
    assert.ok(events.length > 0);

    for (const event of events.filter((item) => item.kind !== "error")) {
      assert.equal(event.dataMode, "external", `${event.kind ?? "event"} lost external dataMode`);
      assert.equal(event.batchId, "FO-REAL-STREAM-001");
      assert.equal(event.traceId, "stream-query-001");
    }

    const meta = events.find((item) => item.kind === "meta");
    assert.ok(meta);
    assert.equal(meta.dataMode, "external");
    assert.equal(meta.pipelineDetail?.jev?.decision, "route_to_rule");
    assert.ok(Array.isArray(meta.evidenceIds) && meta.evidenceIds.length === 4);
    assert.ok(meta.evidenceIds.every((id: unknown) => typeof id === "string" && id.startsWith("EV-STREAM-")));

    const jevStage = events.find((item) => item.kind === "stage" && item.stage === "jev_routed" && item.status === "completed");
    assert.ok(jevStage);
    assert.equal(jevStage.detail, meta.pipelineDetail.jev.decision);

    const answer = events.find((item) => item.kind === "answer");
    assert.ok(answer);
    assert.equal(answer.dataMode, "external");
    assert.doesNotMatch(String(answer.text), /demo\/synthetic/);
  });
});


test("custom tenant publication is resolved by public Agent surfaces", async () => {
  await withServer(async (baseUrl) => {
    const tenantId = "tenant-custom-agent";
    const batchId = "CUSTOM-REAL-STREAM-001";
    const productId = "custom-product";
    const brandId = "brand-custom-agent";
    const kinds = ["production", "inspection", "cold_chain", "shipment"] as const;
    for (const [index, kind] of kinds.entries()) {
      await importEvidence(baseUrl, signedEvidence(kind, `EV-CUSTOM-${index}`, { tenantId, brandId, productId, batchId }), `custom-import-${index}`, tenantId);
    }
    const publish = await fetch(`${baseUrl}/api/tenants/${tenantId}/batches/${batchId}/publish`, {
      method: "POST",
      headers: {
        authorization: "Bearer external-stream-test-token",
        "x-truthpass-tenant": tenantId,
        "x-truthpass-request-id": "custom-publish-001",
      },
    });
    assert.ok(publish.status === 200 || publish.status === 201, await publish.text());
    const response = await fetch(`${baseUrl}/api/agent/query/stream`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-truthpass-request-id": "custom-query-001" },
      body: JSON.stringify({ batchId, question: "请解释这批商品的证据。" }),
    });
    assert.equal(response.status, 200);
    const events = parseSse(await response.text());
    const meta = events.find((item) => item.kind === "meta");
    assert.ok(meta);
    assert.equal(meta.tenantId, tenantId);
    assert.equal(meta.productId, productId);
    assert.equal(meta.dataMode, "external");
    assert.equal(meta.batchId, batchId);
    assert.ok(Array.isArray(meta.evidenceIds) && meta.evidenceIds.length === 4);
    const overview = await fetch(`${baseUrl}/api/public/batches/${batchId}/overview`);
    assert.equal(overview.status, 200);
    const overviewBody = await overview.json() as Record<string, any>;
    assert.equal(overviewBody.tenant?.tenantId, tenantId);
    assert.equal(overviewBody.product?.productId, productId);
    const search = await fetch(`${baseUrl}/api/agent/search?batchId=${batchId}&q=inspection`);
    assert.equal(search.status, 200);
    const searchBody = await search.json() as Record<string, any>;
    assert.equal(searchBody.dataMode, "external");
    assert.ok(searchBody.hits?.every((hit: Record<string, any>) => hit.tenantId === tenantId && hit.productId === productId));
  });
});
