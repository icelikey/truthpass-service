/**
 * Deterministic multi-source anti-fraud cross-check engine for Huangjing batches.
 *
 * A smartphone alone cannot measure trace chemicals, so TruthPass raises forgery
 * cost above honest production by cross-checking:
 *  1. Live time-bounded challenge codes (anti-replay / anti-backdating)
 *  2. External origin weather records vs outdoor sun-drying logs
 *  3. Physical mass-balance cap on unique package seal codes
 *  4. Unique seal scan anomalies (multi-city clone detection)
 *  5. Crowd sensory feedback circuit breaker
 */

import { createHash, randomBytes } from "node:crypto";

export const HUANGJING_ANTI_FRAUD_SCHEMA = "truthpass.huangjing.anti-fraud.v1" as const;

export type WeatherCondition = "sunny" | "partly_cloudy" | "overcast" | "rainy" | "heavy_rain";

export interface HuangjingLiveChallenge {
  schemaVersion: "truthpass.huangjing.challenge.v1";
  challengeId: string;
  batchId: string;
  cycle: number;
  code: string;
  issuedAt: string;
  expiresAt: string;
  ttlMinutes: number;
  instruction: string;
}

export interface HuangjingAntiFraudInput {
  batchId: string;
  /** Challenge verification */
  challengeIssuedAt?: string;
  challengeExpiresAt?: string;
  submittedAt?: string;
  challengeCodeExpected?: string;
  challengeCodeObserved?: string;
  /** Weather cross-check */
  dryingMode?: "outdoor_sun" | "indoor_controlled";
  originWeather?: WeatherCondition;
  /** Mass-balance seal limit */
  finalDryWeightKg?: number;
  unitNetWeightGrams?: number;
  issuedSealCount?: number;
  /** Single seal scan anomaly */
  sealTotalScans?: number;
  sealDistinctCities?: number;
  /** Crowd sensory reports */
  crowdNegativeReports?: number;
}

export interface AntiFraudCheckItem {
  code: string;
  dimension: "challenge" | "weather" | "mass_balance" | "seal_scan" | "crowd_sensory";
  status: "passed" | "warning" | "flagged";
  title: string;
  detail: string;
}

export interface HuangjingAntiFraudAuditResult {
  schemaVersion: typeof HUANGJING_ANTI_FRAUD_SCHEMA;
  batchId: string;
  overallStatus: "cross_checked" | "review_required" | "alert_triggered";
  maxSealUnits: number | null;
  checks: AntiFraudCheckItem[];
  summary: string;
}

const DEFAULT_TTL_MINUTES = 15;

export function issueHuangjingChallenge(
  batchId: string,
  cycle: number,
  nowMs: number = Date.now(),
): HuangjingLiveChallenge {
  const cleanBatch = batchId.trim().toUpperCase();
  const safeCycle = Number.isInteger(cycle) && cycle >= 1 && cycle <= 9 ? cycle : 1;
  const digits = String((randomBytes(2).readUInt16BE(0) % 900) + 100);
  const code = `HJ-${String(safeCycle).padStart(2, "0")}-${digits}`;
  const issuedAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + DEFAULT_TTL_MINUTES * 60_000).toISOString();
  const challengeId = `chg-${createHash("sha256").update(`${cleanBatch}:${safeCycle}:${code}:${nowMs}`).digest("hex").slice(0, 12)}`;

  return {
    schemaVersion: "truthpass.huangjing.challenge.v1",
    challengeId,
    batchId: cleanBatch,
    cycle: safeCycle,
    code,
    issuedAt,
    expiresAt,
    ttlMinutes: DEFAULT_TTL_MINUTES,
    instruction: `请将随机暗号「${code}」手写在纸上，放在蒸笼或竹匾与电子秤读数旁现场实拍，并在 ${DEFAULT_TTL_MINUTES} 分钟内提交，不接受历史相册补传。`,
  };
}

export function calculateMaxSealUnits(finalDryWeightKg?: number, unitNetWeightGrams?: number): number | null {
  if (
    typeof finalDryWeightKg !== "number"
    || typeof unitNetWeightGrams !== "number"
    || !Number.isFinite(finalDryWeightKg)
    || !Number.isFinite(unitNetWeightGrams)
    || finalDryWeightKg <= 0
    || unitNetWeightGrams <= 0
  ) {
    return null;
  }
  return Math.floor((finalDryWeightKg * 1000) / unitNetWeightGrams);
}

export function auditHuangjingAntiFraud(input: HuangjingAntiFraudInput): HuangjingAntiFraudAuditResult {
  const checks: AntiFraudCheckItem[] = [];
  const batchId = input.batchId.trim().toUpperCase();

  // 1. Live random challenge check (anti-replay / anti-backdating)
  if (input.challengeCodeExpected || input.challengeCodeObserved || input.submittedAt) {
    const expected = input.challengeCodeExpected?.trim().toUpperCase();
    const observed = input.challengeCodeObserved?.trim().toUpperCase();
    const issuedMs = input.challengeIssuedAt ? Date.parse(input.challengeIssuedAt) : NaN;
    const expiresMs = input.challengeExpiresAt ? Date.parse(input.challengeExpiresAt) : NaN;
    const submittedMs = input.submittedAt ? Date.parse(input.submittedAt) : NaN;

    if (!expected || !observed || expected !== observed) {
      checks.push({
        code: "CHALLENGE_CODE_MISMATCH",
        dimension: "challenge",
        status: "flagged",
        title: "实时随机暗号未匹配",
        detail: "提交记录中的现场暗号与服务端签发暗号不一致，疑似使用旧图重放或提前摆拍。",
      });
    } else if (
      Number.isFinite(issuedMs)
      && Number.isFinite(expiresMs)
      && Number.isFinite(submittedMs)
      && (submittedMs < issuedMs || submittedMs > expiresMs)
    ) {
      checks.push({
        code: "CHALLENGE_EXPIRED_OR_BACKDATED",
        dimension: "challenge",
        status: "flagged",
        title: "打卡时间超出 15 分钟实时窗口",
        detail: "服务器接收时间晚于挑战过期时间或早于签发时间，拒绝事后补传。",
      });
    } else {
      checks.push({
        code: "CHALLENGE_LIVE_PASSED",
        dimension: "challenge",
        status: "passed",
        title: "活体随机暗号实时核验通过",
        detail: `现场暗号 ${observed} 与服务端实时窗口匹配，已排除相册历史旧图重放。`,
      });
    }
  }

  // 2. External weather cross-check for outdoor sun-drying
  if (input.dryingMode && input.originWeather) {
    if (input.dryingMode === "outdoor_sun" && (input.originWeather === "rainy" || input.originWeather === "heavy_rain")) {
      checks.push({
        code: "WEATHER_CONFLICT_OUTDOOR_DRYING",
        dimension: "weather",
        status: "flagged",
        title: "产区气象记录与户外日晒冲突",
        detail: `外部气象记录显示当日产区为降雨天气（${input.originWeather}），与申报的户外自然日晒不符，已触发人工复核。`,
      });
    } else if (input.dryingMode === "outdoor_sun" && input.originWeather === "overcast") {
      checks.push({
        code: "WEATHER_OVERCAST_NOTICE",
        dimension: "weather",
        status: "warning",
        title: "当日产区阴天，需复核日晒时长",
        detail: "产区气象为阴天，请核实是否转为阴干或延长晾晒窗口。",
      });
    } else {
      checks.push({
        code: "WEATHER_CONSISTENT",
        dimension: "weather",
        status: "passed",
        title: "产区气象与晾晒方式吻合",
        detail: "外部产区天气记录与申报晾晒方式一致，未发现气象逻辑冲突。",
      });
    }
  }

  // 3. Mass-balance seal issuance check
  const maxSealUnits = calculateMaxSealUnits(input.finalDryWeightKg, input.unitNetWeightGrams);
  if (maxSealUnits !== null && typeof input.issuedSealCount === "number" && Number.isFinite(input.issuedSealCount)) {
    if (input.issuedSealCount > maxSealUnits) {
      checks.push({
        code: "SEAL_OVER_ISSUANCE",
        dimension: "mass_balance",
        status: "flagged",
        title: "发码数量超出物理成品上限",
        detail: `按成品 ${input.finalDryWeightKg} kg、每盒 ${input.unitNetWeightGrams} g 计算，最多仅可签发 ${maxSealUnits} 个唯一封签码；当前申请/签发 ${input.issuedSealCount} 个，疑似混批掺假。`,
      });
    } else {
      checks.push({
        code: "MASS_BALANCE_PASSED",
        dimension: "mass_balance",
        status: "passed",
        title: "产量与唯一封签码守恒通过",
        detail: `成品 ${input.finalDryWeightKg} kg 对应上限 ${maxSealUnits} 盒（${input.unitNetWeightGrams}g/盒），当前签发 ${input.issuedSealCount} 个唯一码，未超发。`,
      });
    }
  }

  // 4. Single unique seal clone detection
  if (typeof input.sealTotalScans === "number" || typeof input.sealDistinctCities === "number") {
    const totalScans = input.sealTotalScans ?? 0;
    const distinctCities = input.sealDistinctCities ?? 0;
    if (distinctCities >= 3 || totalScans >= 8) {
      checks.push({
        code: "SEAL_CLONE_SUSPECTED",
        dimension: "seal_scan",
        status: "flagged",
        title: "单一封签码跨多地高频异常扫码",
        detail: `该唯一码累计被扫 ${totalScans} 次、跨越 ${distinctCities} 个城市，高度疑似复制码调包，已冻结展示并提示消费者核实。`,
      });
    } else {
      checks.push({
        code: "SEAL_SCAN_NORMAL",
        dimension: "seal_scan",
        status: "passed",
        title: "唯一封签扫码轨迹正常",
        detail: `累计扫码 ${totalScans} 次（${distinctCities} 个城市），未触发复制码异常阈值。`,
      });
    }
  }

  // 5. Crowd sensory feedback circuit breaker
  if (typeof input.crowdNegativeReports === "number" && Number.isFinite(input.crowdNegativeReports)) {
    if (input.crowdNegativeReports >= 3) {
      checks.push({
        code: "CROWD_CIRCUIT_BREAKER",
        dimension: "crowd_sensory",
        status: "flagged",
        title: "买家众包感官异常触发熔断",
        detail: `已有 ${input.crowdNegativeReports} 位独立扫码买家反馈麻喉、外黑内白或掉色异常，批次自动降级为复核中并触发匿名复检。`,
      });
    } else if (input.crowdNegativeReports >= 1) {
      checks.push({
        code: "CROWD_SENSORY_WATCH",
        dimension: "crowd_sensory",
        status: "warning",
        title: "存在零星买家异常反馈，持续观察",
        detail: `当前收到 ${input.crowdNegativeReports} 条感官反馈，达到 3 条独立异常将自动熔断。`,
      });
    } else {
      checks.push({
        code: "CROWD_SENSORY_CLEAR",
        dimension: "crowd_sensory",
        status: "passed",
        title: "众包感官哨兵无异常反馈",
        detail: "当前尚未收到独立买家关于麻喉、外黑内白或掉色的异常熔断报告。",
      });
    }
  }

  const hasFlagged = checks.some((c) => c.status === "flagged");
  const hasWarning = checks.some((c) => c.status === "warning");
  const overallStatus: HuangjingAntiFraudAuditResult["overallStatus"] = hasFlagged
    ? "alert_triggered"
    : hasWarning || checks.length === 0
      ? "review_required"
      : "cross_checked";

  const summary = hasFlagged
    ? "检测到防造假交叉核验告警，已阻止自动放行并进入人工复核/匿名抽检。"
    : hasWarning
      ? "交叉核验存在待观察项，请补齐核实后放行。"
      : "随机暗号、产区天气、产量封签守恒与众包哨兵交叉核验均通过（仍不替代实验室化验）。";

  return {
    schemaVersion: HUANGJING_ANTI_FRAUD_SCHEMA,
    batchId,
    overallStatus,
    maxSealUnits,
    checks,
    summary,
  };
}
