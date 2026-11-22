import assert from "node:assert/strict";
import test from "node:test";
import {
  HUANGJING_PROCESS_SCHEMA,
  validateHuangjingProcess,
  type HuangjingProcessEvent,
} from "../src/standards/huangjing-nine-steam-nine-dry.js";

const scope = {
  tenantId: "tenant-huangjing",
  productId: "huangjing-slice",
  batchId: "HZ-2026-001",
} as const;

function event(kind: "steaming" | "drying", cycle: number, weight: number, startHour: number): HuangjingProcessEvent {
  const start = new Date(Date.UTC(2026, 10, 1, startHour, 0, 0));
  const end = new Date(start.getTime() + 30 * 60 * 1000);
  return {
    schemaVersion: HUANGJING_PROCESS_SCHEMA,
    eventId: kind + "-" + cycle,
    ...scope,
    processKind: kind,
    cycle,
    startedAt: start.toISOString(),
    endedAt: end.toISOString(),
    inputWeightKg: weight,
    outputWeightKg: weight - 1,
    operatorId: "operator-1",
    equipmentId: kind === "steaming" ? "steamer-1" : undefined,
    siteId: kind === "drying" ? "yard-1" : undefined,
    mediaRefs: [{ evidenceId: kind + "-media-" + cycle, batchId: scope.batchId, kind: "media" }],
    sensorRefs: [{ evidenceId: kind + "-sensor-" + cycle, batchId: scope.batchId, kind: "sensor" }],
    status: "submitted",
  };
}

function completeProcess(): HuangjingProcessEvent[] {
  const events: HuangjingProcessEvent[] = [];
  for (let cycle = 1; cycle <= 9; cycle += 1) {
    events.push(event("steaming", cycle, 100 - cycle, cycle * 2));
    events.push(event("drying", cycle, 91 - cycle, cycle * 2 + 1));
  }
  return events;
}

test("九蒸九晒完整过程通过确定性核验", () => {
  const result = validateHuangjingProcess(completeProcess(), scope);
  assert.equal(result.status, "process_recorded");
  assert.deepEqual(result.steamingCycles, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(result.dryingCycles, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(result.errors.length, 0);
  assert.equal(result.evidenceIds.length, 36);
});

test("缺轮次或缺少媒体/传感器引用只能进入复核", () => {
  const events = completeProcess().filter((item) => item.eventId !== "drying-9");
  const missingRefs = events.find((item) => item.eventId === "steaming-3")!;
  delete missingRefs.mediaRefs;
  delete missingRefs.sensorRefs;

  const result = validateHuangjingProcess(events, scope);
  assert.equal(result.status, "review_required");
  assert.deepEqual(result.missingDryingCycles, [9]);
  assert.ok(result.warnings.some((warning) => warning.includes("media or sensor")));
});

test("错批次、撤销证据和重量回升会拒绝过程", () => {
  const events = completeProcess();
  const wrongScope = events.find((item) => item.eventId === "steaming-2")!;
  wrongScope.batchId = "HZ-OTHER";
  const revoked = events.find((item) => item.eventId === "drying-3")!.mediaRefs![0]!;
  revoked.status = "revoked";
  const rebound = events.find((item) => item.eventId === "steaming-4")!;
  rebound.inputWeightKg = 99;

  const result = validateHuangjingProcess(events, scope);
  assert.equal(result.status, "process_not_verified");
  assert.ok(result.errors.some((error) => error.includes("batch scope mismatch")));
  assert.ok(result.errors.some((error) => error.includes("is revoked")));
  assert.ok(result.errors.some((error) => error.includes("input weight rebounds")));
});

test("同一轮次重复或时间重叠会拒绝过程", () => {
  const events = completeProcess();
  const duplicate = { ...events.find((item) => item.eventId === "steaming-9")!, eventId: "steaming-9-copy" };
  events.push(duplicate);
  const overlap = events.find((item) => item.eventId === "drying-8")!;
  overlap.startedAt = events.find((item) => item.eventId === "drying-7")!.startedAt;

  const result = validateHuangjingProcess(events, scope);
  assert.equal(result.status, "process_not_verified");
  assert.ok(result.errors.some((error) => error.includes("steaming cycle duplicated")));
  assert.ok(result.errors.some((error) => error.includes("drying timestamps overlap")));
});
