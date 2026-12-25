import { sha256Canonical } from "../evidence.js";

/**
 * Alma-style scoped memory shadow adapter for TruthPass.
 *
 * This module is intentionally independent from the request pipeline. Memory is
 * a derived explanation aid only. EvidenceEnvelope, Verifier, JEV, payment and
 * receipt state remain owned by TruthPass and are never written here.
 */

export type MemoryScopeType = "tenant" | "product" | "batch" | "user" | "workflow";
export type MemoryKind = "strategy" | "anti_pattern" | "user_preference" | "process_lesson" | "unresolved";
export type MemoryStatus = "active" | "revoked";

export interface ScopedMemoryRecord {
  memoryId: string;
  scopeType: MemoryScopeType;
  tenantId: string;
  productId: string;
  batchId: string;
  agentId: string;
  userId?: string;
  kind: MemoryKind;
  content: string;
  sourceRefs: string[];
  evidenceIds: string[];
  policyVersion: string;
  shareScope: "private" | "tenant" | "public";
  retention: "session" | "workflow" | "persistent";
  approvedBy?: string;
  status: MemoryStatus;
  createdAt: string;
  revokedAt?: string;
}

export interface MemoryQuery {
  tenantId: string;
  productId: string;
  batchId: string;
  agentId: string;
  userId?: string;
  query?: string;
  kinds?: MemoryKind[];
  limit?: number;
}

export interface ExplanationMemoryContext {
  explanationOnly: true;
  memoryRefs: Array<{
    memoryId: string;
    kind: MemoryKind;
    content: string;
    sourceRefs: string[];
    evidenceIds: string[];
    policyVersion: string;
  }>;
}

export interface WorkflowCheckpoint {
  checkpointId: string;
  workflowId: string;
  tenantId: string;
  productId: string;
  batchId: string;
  agentId: string;
  sequence: number;
  state: Record<string, unknown>;
  stateHash: string;
  createdAt: string;
  status: "active" | "revoked";
}

function requiredText(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) throw new Error(`${field} is required`);
  return value.trim();
}

function cleanList(value: unknown, field: string): string[] {
  if (!Array.isArray(value)) throw new Error(`${field} must be an array`);
  const result = value.map((item) => requiredText(item, field));
  return [...new Set(result)];
}

function hashState(state: Record<string, unknown>): string {
  return sha256Canonical(state);
}

function contextMatches(record: ScopedMemoryRecord, query: MemoryQuery): boolean {
  return record.status === "active"
    && record.tenantId === query.tenantId
    && record.productId === query.productId
    && record.batchId === query.batchId
    && record.agentId === query.agentId
    && (!record.userId || !query.userId || record.userId === query.userId);
}

function tokenMatch(record: ScopedMemoryRecord, query: string | undefined): boolean {
  if (!query?.trim()) return true;
  const haystack = `${record.kind} ${record.content} ${record.sourceRefs.join(" ")}`.toLocaleLowerCase();
  return query.toLocaleLowerCase().split(/\s+/).filter(Boolean).every((token) => haystack.includes(token));
}

/**
 * A process-local shadow store. Replace this class with a database adapter only
 * after the same scope and revocation invariants are covered by integration tests.
 */
export class ScopedMemoryShadowStore {
  private readonly memories = new Map<string, ScopedMemoryRecord>();
  private readonly checkpoints = new Map<string, WorkflowCheckpoint>();

  add(input: Omit<ScopedMemoryRecord, "status" | "createdAt" | "revokedAt"> & Partial<Pick<ScopedMemoryRecord, "createdAt">>): ScopedMemoryRecord {
    const memoryId = requiredText(input.memoryId, "memoryId");
    if (this.memories.has(memoryId)) throw new Error("duplicate memoryId");
    const kind = input.kind;
    const sourceRefs = cleanList(input.sourceRefs, "sourceRefs");
    const evidenceIds = cleanList(input.evidenceIds, "evidenceIds");
    if (kind !== "user_preference" && evidenceIds.length === 0) {
      throw new Error("factual memory requires evidenceIds");
    }
    if (input.shareScope === "public" && !input.approvedBy) throw new Error("public memory requires approvedBy");
    const record: ScopedMemoryRecord = {
      memoryId,
      scopeType: input.scopeType,
      tenantId: requiredText(input.tenantId, "tenantId"),
      productId: requiredText(input.productId, "productId"),
      batchId: requiredText(input.batchId, "batchId"),
      agentId: requiredText(input.agentId, "agentId"),
      userId: input.userId ? requiredText(input.userId, "userId") : undefined,
      kind,
      content: requiredText(input.content, "content"),
      sourceRefs,
      evidenceIds,
      policyVersion: requiredText(input.policyVersion, "policyVersion"),
      shareScope: input.shareScope,
      retention: input.retention,
      approvedBy: input.approvedBy ? requiredText(input.approvedBy, "approvedBy") : undefined,
      status: "active",
      createdAt: input.createdAt ?? new Date().toISOString(),
    };
    this.memories.set(memoryId, record);
    return { ...record, sourceRefs: [...record.sourceRefs], evidenceIds: [...record.evidenceIds] };
  }

  search(query: MemoryQuery): ScopedMemoryRecord[] {
    const limit = Math.max(1, Math.min(query.limit ?? 8, 50));
    return [...this.memories.values()]
      .filter((record) => contextMatches(record, query))
      .filter((record) => !query.kinds || query.kinds.includes(record.kind))
      .filter((record) => tokenMatch(record, query.query))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.memoryId.localeCompare(b.memoryId))
      .slice(0, limit)
      .map((record) => ({ ...record, sourceRefs: [...record.sourceRefs], evidenceIds: [...record.evidenceIds] }));
  }

  buildExplanationContext(query: MemoryQuery): ExplanationMemoryContext {
    return {
      explanationOnly: true,
      memoryRefs: this.search(query).map((record) => ({
        memoryId: record.memoryId,
        kind: record.kind,
        content: record.content,
        sourceRefs: [...record.sourceRefs],
        evidenceIds: [...record.evidenceIds],
        policyVersion: record.policyVersion,
      })),
    };
  }

  revoke(memoryId: string, revokedAt = new Date().toISOString()): boolean {
    const record = this.memories.get(memoryId);
    if (!record || record.status === "revoked") return false;
    record.status = "revoked";
    record.revokedAt = revokedAt;
    return true;
  }

  saveCheckpoint(input: Omit<WorkflowCheckpoint, "stateHash" | "createdAt" | "status"> & Partial<Pick<WorkflowCheckpoint, "createdAt">>): WorkflowCheckpoint {
    const checkpointId = requiredText(input.checkpointId, "checkpointId");
    const workflowId = requiredText(input.workflowId, "workflowId");
    const state = { ...input.state };
    const checkpoint: WorkflowCheckpoint = {
      checkpointId,
      workflowId,
      tenantId: requiredText(input.tenantId, "tenantId"),
      productId: requiredText(input.productId, "productId"),
      batchId: requiredText(input.batchId, "batchId"),
      agentId: requiredText(input.agentId, "agentId"),
      sequence: Number.isInteger(input.sequence) && input.sequence >= 0 ? input.sequence : 0,
      state,
      stateHash: hashState(state),
      createdAt: input.createdAt ?? new Date().toISOString(),
      status: "active",
    };
    this.checkpoints.set(checkpointId, checkpoint);
    return { ...checkpoint, state: { ...checkpoint.state } };
  }

  resumeCheckpoint(checkpointId: string, context: Pick<WorkflowCheckpoint, "tenantId" | "productId" | "batchId" | "agentId">): WorkflowCheckpoint {
    const checkpoint = this.checkpoints.get(checkpointId);
    if (!checkpoint || checkpoint.status !== "active") throw new Error("checkpoint unavailable");
    if (checkpoint.tenantId !== context.tenantId || checkpoint.productId !== context.productId || checkpoint.batchId !== context.batchId || checkpoint.agentId !== context.agentId) {
      throw new Error("checkpoint scope mismatch");
    }
    if (checkpoint.stateHash !== hashState(checkpoint.state)) throw new Error("checkpoint integrity mismatch");
    return { ...checkpoint, state: { ...checkpoint.state } };
  }

  revokeCheckpoint(checkpointId: string): boolean {
    const checkpoint = this.checkpoints.get(checkpointId);
    if (!checkpoint || checkpoint.status === "revoked") return false;
    checkpoint.status = "revoked";
    return true;
  }
}
