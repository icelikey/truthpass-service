import { getPolicySnapshot } from "../rules/policy.js";
import type { EvidenceKind } from "../data/model.js";
import type { EnterpriseEvidenceRecord } from "./pilot-store.js";

export type FishOilQualityCheck = {
  code: "epa_dha" | "peroxide" | "totox" | "cold_chain" | "heavy_metals";
  status: "passed" | "failed" | "missing";
  evidenceIds: string[];
  detail: string;
};

const HEAVY_METAL_LIMITS = { pb: 0.5, hg: 0.1, cd: 0.1, as: 1.0 } as const;

function numberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function payloadValue(record: EnterpriseEvidenceRecord | undefined, keys: string[]): number | undefined {
  if (!record) return undefined;
  const payload = record.payload;
  for (const key of keys) {
    const direct = numberValue(payload[key]);
    if (direct !== undefined) return direct;
    const quality = payload.quality;
    if (quality && typeof quality === "object" && !Array.isArray(quality)) {
      const nested = numberValue((quality as Record<string, unknown>)[key]);
      if (nested !== undefined) return nested;
    }
  }
  return undefined;
}

function recordsOfKind(records: EnterpriseEvidenceRecord[], kind: EvidenceKind): EnterpriseEvidenceRecord[] {
  return records.filter((record) => record.status === "submitted" && record.kind === kind);
}

function occurredAtMillis(record: EnterpriseEvidenceRecord): number {
  const parsed = Date.parse(record.occurredAt);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Inspection values use the latest submitted report. This keeps a correction
 * or replacement report authoritative while retaining every contributing
 * evidence id in the response. Cold-chain gaps use the maximum observed gap,
 * because one unlogged interval is enough to require review.
 */
function latestRecord(records: EnterpriseEvidenceRecord[]): EnterpriseEvidenceRecord | undefined {
  return [...records].sort((a, b) => occurredAtMillis(b) - occurredAtMillis(a) || b.evidenceId.localeCompare(a.evidenceId))[0];
}

function maxNumericValue(records: EnterpriseEvidenceRecord[], keys: string[]): number | undefined {
  const values = records.map((record) => payloadValue(record, keys)).filter((value): value is number => value !== undefined);
  return values.length ? Math.max(...values) : undefined;
}

/**
 * Evaluate the fish-oil quality policy using only explicitly registered
 * inspection and cold-chain values. Missing values remain missing and never
 * become a model-generated pass.
 */
export function evaluateFishOilQuality(records: EnterpriseEvidenceRecord[]): FishOilQualityCheck[] {
  const policy = getPolicySnapshot("fish-oil-quality", "v1");
  const inspections = recordsOfKind(records, "inspection");
  const coldChains = recordsOfKind(records, "cold_chain");
  const inspection = latestRecord(inspections);
  const checks: FishOilQualityCheck[] = [];
  const metric = (
    code: FishOilQualityCheck["code"],
    value: number | undefined,
    evidenceIds: string[],
    pass: (value: number) => boolean,
    detail: (value: number) => string,
  ) => checks.push({
    code,
    status: value === undefined ? "missing" : pass(value) ? "passed" : "failed",
    evidenceIds,
    detail: value === undefined ? "尚未登记当前鱼油规则所需的实测值。" : detail(value),
  });

  metric("epa_dha", payloadValue(inspection, ["epaDhaPercent", "epaDha"]), inspections.map((record) => record.evidenceId),
    (value) => value >= policy.thresholds.minEpaDhaPercent,
    (value) => `EPA+DHA ${value}%（规则下限 ${policy.thresholds.minEpaDhaPercent}%）。`);
  metric("peroxide", payloadValue(inspection, ["peroxideValue", "peroxide"]), inspections.map((record) => record.evidenceId),
    (value) => value <= policy.thresholds.maxPeroxideValue,
    (value) => `过氧化值 ${value}（规则上限 ${policy.thresholds.maxPeroxideValue}）。`);
  metric("totox", payloadValue(inspection, ["totox"]), inspections.map((record) => record.evidenceId),
    (value) => value <= policy.thresholds.maxTotox,
    (value) => `TOTOX ${value}（规则上限 ${policy.thresholds.maxTotox}）。`);
  metric("cold_chain", maxNumericValue(coldChains, ["coldChainGapHours", "maxGapHours", "gapHours"]), coldChains.map((record) => record.evidenceId),
    (value) => value <= policy.thresholds.maxLogisticsGapHours,
    (value) => `冷链异常 ${value} 小时（规则上限 ${policy.thresholds.maxLogisticsGapHours} 小时）。`);

  const metals = inspection?.payload.heavyMetals;
  const metalIds = inspections.map((record) => record.evidenceId);
  if (!metals || typeof metals !== "object" || Array.isArray(metals)) {
    checks.push({ code: "heavy_metals", status: "missing", evidenceIds: metalIds, detail: "尚未登记 Pb、Hg、Cd、As 的完整实测值。" });
  } else {
    const values = metals as Record<string, unknown>;
    const missing = Object.keys(HEAVY_METAL_LIMITS).filter((key) => numberValue(values[key]) === undefined);
    const failed = Object.entries(HEAVY_METAL_LIMITS).filter(([key, limit]) => {
      const value = numberValue(values[key]);
      return value !== undefined && value > limit;
    }).map(([key]) => key);
    checks.push({
      code: "heavy_metals",
      status: missing.length ? "missing" : failed.length ? "failed" : "passed",
      evidenceIds: metalIds,
      detail: missing.length ? `重金属缺少 ${missing.join("、")} 实测值。` : failed.length ? `重金属 ${failed.join("、")} 超出当前限值。` : "Pb、Hg、Cd、As 均在当前登记限值内。",
    });
  }
  return checks;
}

