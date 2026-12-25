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

test("purchase quote and status keep payment, chain, and receipt states separate", async () => {
  await withServer(async (baseUrl) => {
    const quoteResponse = await fetch(`${baseUrl}/api/public/batches/FO-2026-001/purchase-quote`);
    const quote = await quoteResponse.json() as Record<string, any>;
    assert.equal(quoteResponse.status, 200);
    assert.equal(quote.status, "quote_ready");
    assert.equal(quote.paymentStatus, "payment_pending");
    assert.equal(quote.chainStatus, "not_started");
    assert.equal(quote.dataMode, "demo/synthetic");

    const statusResponse = await fetch(`${baseUrl}/api/public/batches/FO-2026-001/purchase-status`);
    const status = await statusResponse.json() as Record<string, any>;
    assert.equal(statusResponse.status, 200);
    assert.equal(status.purchaseConfirmed, false);
    assert.deepEqual(status.chain, []);
    assert.equal(status.dataMode, "demo/synthetic");
  });
});

test("payment adapters fail closed when merchant credentials are absent", async () => {
  const keys = [
    "ALIPAY_APP_ID", "ALIPAY_PRIVATE_KEY", "ALIPAY_PUBLIC_KEY", "PAYPAL_CLIENT_ID", "PAYPAL_CLIENT_SECRET",
  ] as const;
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  try {
    await withServer(async (baseUrl) => {
      const alipay = await fetch(`${baseUrl}/api/payments/alipay/create`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ batchId: "FO-2026-001" }),
      });
      const alipayBody = await alipay.json() as Record<string, any>;
      assert.equal(alipay.status, 503);
      assert.equal(alipayBody.status, "provider_unconfigured");

      const paypal = await fetch(`${baseUrl}/api/payments/paypal/create-order`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ batchId: "FO-2026-001" }),
      });
      const paypalBody = await paypal.json() as Record<string, any>;
      assert.equal(paypal.status, 503);
      assert.equal(paypalBody.status, "provider_unconfigured");
    });
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});
