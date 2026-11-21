import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";
import { evidenceSigningPayload } from "../src/security/evidence-signatures.js";
import { EnterprisePilotStore, type EnterpriseEvidenceEnvelope } from "../src/enterprise/pilot-store.js";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const publicKeyPem = publicKey.export({ type: "spki", format: "pem" }).toString();

function makeEvidence(kind: EnterpriseEvidenceEnvelope["kind"], evidenceId: string): EnterpriseEvidenceEnvelope {
  const base: EnterpriseEvidenceEnvelope = {
    schemaVersion: "evidence.v1",
    tenantId: "tenant-revoke",
    brandId: "brand-revoke",
    productId: "fish-oil",
    batchId: "FO-REVOKE-001",
    ...(kind === "inspection" ? { sampleId: "SAMPLE-REVOKE-001" } : {}),
    evidenceId,
    kind,
    issuerId: "issuer-revoke",
    sourceKind: kind === "inspection" ? "third_party" : kind === "cold_chain" ? "platform_device" : "manufacturer",
    occurredAt: "2026-11-01T08:00:00.000Z",
    payload: kind === "production"
      ? {
          schemaVersion: "production.event.v1",
          stage: "encapsulation",
          sequence: 1,
          startedAt: "2026-11-01T08:00:00.000Z",
          endedAt: "2026-11-01T08:30:00.000Z",
          inputs: [],
          outputs: [{ lotId: "LOT-1", quantity: 100, unit: "kg" }],
          observations: [],
          deviations: [],
          sourceEvidenceIds: [],
        }
      : kind === "shipment"
        ? { batchId: "FO-REVOKE-001", quantity: 100 }
        : kind === "inspection"
          ? { batchId: "FO-REVOKE-001", epaDhaPercent: 78, peroxideValue: 2.1, totox: 11, heavyMetals: { pb: 0.02, hg: 0.01, cd: 0.03, as: 0.1 } }
          : { batchId: "FO-REVOKE-001", coldChainGapHours: 2 },
    dataMode: "external",
  };
  const nonce = Buffer.from(evidenceId, "utf8").toString("hex").padEnd(32, "0").slice(0, 32);
  const claims = { keyId: "issuer-revoke-key", nonce, expiresAt: "2027-12-31T23:59:59.000Z" };
  const signature = sign(null, Buffer.from(evidenceSigningPayload(base, claims)), privateKey).toString("base64");
  return { ...base, attestation: { algorithm: "Ed25519", ...claims, signature } };
}

test("evidence revocation propagates to the published batch publication", async () => {
  const beforeBackend = process.env.DATA_BACKEND;
  const beforeDatabase = process.env.DATABASE_URL;
  process.env.DATA_BACKEND = "memory";
  delete process.env.DATABASE_URL;
  try {
    const store = new EnterprisePilotStore({
      resolveTrustedKey: (_issuerId, keyId) => keyId === "issuer-revoke-key" ? publicKeyPem : undefined,
    });
    for (const [index, kind] of (["production", "inspection", "cold_chain", "shipment"] as const).entries()) {
      await store.importEvidence(makeEvidence(kind, `EV-REVOKE-${index}`), `import-${index}`);
    }
    const published = await store.publishBatch("tenant-revoke", "FO-REVOKE-001", "publish-1");
    assert.equal(published.publication.status, "published");

    assert.equal(await store.revoke("tenant-revoke", "EV-REVOKE-1", "revoke-1"), true);
    const revoked = await store.getPublication("tenant-revoke", "FO-REVOKE-001");
    assert.equal(revoked?.status, "revoked");
    assert.deepEqual(revoked?.revokedEvidenceIds, ["EV-REVOKE-1"]);
    assert.equal(revoked?.verification.status, "rejected");
  } finally {
    if (beforeBackend === undefined) delete process.env.DATA_BACKEND; else process.env.DATA_BACKEND = beforeBackend;
    if (beforeDatabase === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = beforeDatabase;
  }
});
