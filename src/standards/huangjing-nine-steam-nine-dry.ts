/**
 * Deterministic process contract for Huangjing's nine-steam/nine-dry workflow.
 *
 * This module validates process evidence only. It does not infer efficacy,
 * safety, medicinal effect, or suitability for an individual.
 */

export const HUANGJING_PROCESS_SCHEMA = "truthpass.huangjing.process.v1" as const;

export type HuangjingProcessKind = "steaming" | "drying";
export type HuangjingProcessStatus = "submitted" | "revoked" | "disputed" | "replaced";
export type HuangjingEvidenceKind = "media" | "sensor";
export type HuangjingEvidenceStatus = "active" | "revoked" | "disputed" | "replaced";

export interface HuangjingEvidenceRef {
  evidenceId: string;
  batchId: string;
  kind: HuangjingEvidenceKind;
  status?: HuangjingEvidenceStatus;
}

export interface HuangjingProcessEvent {
  schemaVersion: typeof HUANGJING_PROCESS_SCHEMA;
  eventId: string;
  tenantId: string;
  productId: string;
  batchId: string;
  processKind: HuangjingProcessKind;
  cycle: number;
  startedAt: string;
  endedAt: string;
  inputWeightKg: number;
  outputWeightKg: number;
  operatorId: string;
  equipmentId?: string;
  siteId?: string;
  mediaRefs?: HuangjingEvidenceRef[];
  sensorRefs?: HuangjingEvidenceRef[];
  status: HuangjingProcessStatus;
}

export interface HuangjingProcessScope {
  tenantId: string;
  productId: string;
  batchId: string;
}

export interface HuangjingProcessValidation {
  status: "process_recorded" | "review_required" | "process_not_verified";
  errors: string[];
  warnings: string[];
  steamingCycles: number[];
  dryingCycles: number[];
  missingSteamingCycles: number[];
  missingDryingCycles: number[];
  acceptedEventIds: string[];
  evidenceIds: string[];
}

function isFinitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function parseTime(value: string): number | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function hasText(value: string | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function cycleSet(cycles: number[]): number[] {
  return [...new Set(cycles)].sort((a, b) => a - b);
}

function missingCycles(cycles: number[]): number[] {
  const present = new Set(cycles);
  return Array.from({ length: 9 }, (_, index) => index + 1).filter((cycle) => !present.has(cycle));
}

function allEvidenceRefs(event: HuangjingProcessEvent): HuangjingEvidenceRef[] {
  return [...(event.mediaRefs ?? []), ...(event.sensorRefs ?? [])];
}

function evidenceIsActive(ref: HuangjingEvidenceRef): boolean {
  return !ref.status || ref.status === "active";
}

/**
 * Validate a complete Huangjing process using only deterministic checks.
 *
 * A missing cycle, operator, or media/sensor reference produces review_required.
 * Scope conflicts, revoked evidence, overlapping timestamps, duplicate cycles,
 * and impossible weight increases produce process_not_verified.
 */
export function validateHuangjingProcess(
  events: readonly HuangjingProcessEvent[],
  scope: HuangjingProcessScope,
): HuangjingProcessValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const acceptedEventIds: string[] = [];
  const evidenceIds: string[] = [];
  const seenEventIds = new Set<string>();
  const seenEvidenceIds = new Set<string>();
  const byKind: Record<HuangjingProcessKind, HuangjingProcessEvent[]> = { steaming: [], drying: [] };

  for (const event of events) {
    const prefix = "event " + event.eventId;
    if (!hasText(event.eventId)) {
      errors.push("event id is required");
      continue;
    }
    if (seenEventIds.has(event.eventId)) {
      errors.push(prefix + " duplicated");
      continue;
    }
    seenEventIds.add(event.eventId);

    if (event.schemaVersion !== HUANGJING_PROCESS_SCHEMA) errors.push(prefix + " schemaVersion invalid");
    if (event.tenantId !== scope.tenantId || event.productId !== scope.productId || event.batchId !== scope.batchId) {
      errors.push(prefix + " batch scope mismatch");
    }
    if (event.status !== "submitted") {
      errors.push(prefix + " status " + event.status + " cannot be verified");
    }
    if (event.processKind !== "steaming" && event.processKind !== "drying") {
      errors.push(prefix + " processKind invalid");
      continue;
    }
    if (!Number.isInteger(event.cycle) || event.cycle < 1 || event.cycle > 9) {
      errors.push(prefix + " cycle must be an integer from 1 to 9");
    }

    const startedAt = parseTime(event.startedAt);
    const endedAt = parseTime(event.endedAt);
    if (startedAt === undefined || endedAt === undefined || endedAt <= startedAt) {
      errors.push(prefix + " time window invalid");
    }
    if (!isFinitePositive(event.inputWeightKg) || !isFinitePositive(event.outputWeightKg)) {
      errors.push(prefix + " weight must be finite and positive");
    } else if (event.outputWeightKg > event.inputWeightKg) {
      errors.push(prefix + " output weight cannot exceed input weight");
    }

    if (!hasText(event.operatorId)) warnings.push(prefix + " operatorId missing");
    if (!hasText(event.equipmentId) && !hasText(event.siteId)) {
      warnings.push(prefix + " equipmentId or siteId missing");
    }

    const refs = allEvidenceRefs(event);
    if (!refs.length) {
      warnings.push(prefix + " media or sensor evidence reference missing");
    }
    for (const ref of refs) {
      if (!hasText(ref.evidenceId)) {
        errors.push(prefix + " evidence reference id missing");
        continue;
      }
      if (ref.batchId !== event.batchId) errors.push(prefix + " evidence batch scope mismatch");
      if (!evidenceIsActive(ref)) errors.push(prefix + " evidence " + ref.evidenceId + " is " + ref.status);
      if (seenEvidenceIds.has(ref.evidenceId)) errors.push(prefix + " evidence " + ref.evidenceId + " reused");
      seenEvidenceIds.add(ref.evidenceId);
      evidenceIds.push(ref.evidenceId);
    }

    byKind[event.processKind].push(event);
    acceptedEventIds.push(event.eventId);
  }

  for (const kind of ["steaming", "drying"] as const) {
    const kindEvents = byKind[kind].slice().sort((a, b) => {
      const aTime = parseTime(a.startedAt) ?? Number.POSITIVE_INFINITY;
      const bTime = parseTime(b.startedAt) ?? Number.POSITIVE_INFINITY;
      return aTime - bTime;
    });
    const cycles = cycleSet(kindEvents.map((event) => event.cycle).filter((cycle) => Number.isInteger(cycle)));
    const cycleLabel = kind === "steaming" ? "steaming" : "drying";
    if (new Set(kindEvents.map((event) => event.cycle)).size !== kindEvents.length) {
      errors.push(cycleLabel + " cycle duplicated");
    }
    for (let index = 1; index < kindEvents.length; index += 1) {
      const previous = kindEvents[index - 1]!;
      const current = kindEvents[index]!;
      const previousEnd = parseTime(previous.endedAt);
      const currentStart = parseTime(current.startedAt);
      if (previousEnd !== undefined && currentStart !== undefined && currentStart < previousEnd) {
        errors.push(cycleLabel + " timestamps overlap");
      }
      if (isFinitePositive(previous.outputWeightKg) && isFinitePositive(current.inputWeightKg) && current.inputWeightKg > previous.outputWeightKg) {
        errors.push(cycleLabel + " input weight rebounds above previous output");
      }
    }
    if (kind === "steaming") {
      const missing = missingCycles(cycles);
      if (missing.length) warnings.push("steaming cycles missing: " + missing.join(","));
    } else {
      const missing = missingCycles(cycles);
      if (missing.length) warnings.push("drying cycles missing: " + missing.join(","));
    }
  }

  const steamingCycles = cycleSet(byKind.steaming.map((event) => event.cycle).filter((cycle) => Number.isInteger(cycle)));
  const dryingCycles = cycleSet(byKind.drying.map((event) => event.cycle).filter((cycle) => Number.isInteger(cycle)));
  const missingSteamingCycles = missingCycles(steamingCycles);
  const missingDryingCycles = missingCycles(dryingCycles);
  const hasReviewItems = warnings.length > 0 || missingSteamingCycles.length > 0 || missingDryingCycles.length > 0;
  const status = errors.length
    ? "process_not_verified"
    : hasReviewItems
      ? "review_required"
      : "process_recorded";

  return {
    status,
    errors,
    warnings,
    steamingCycles,
    dryingCycles,
    missingSteamingCycles,
    missingDryingCycles,
    acceptedEventIds,
    evidenceIds,
  };
}
