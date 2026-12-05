import type {
  ChatEvent,
  EvidenceStep,
  Journey,
  MetricDetail,
  ProductBatch,
  JevDetection,
  RecommendItem,
  OrderCard,
  ChainStatusData,
  WalletActionKind,
  WalletPrepareResponse,
  VerifiedChainTx,
  SessionChainTx,
  ChainContractMeta,
  LifecycleStage,
  LifecycleView,
  PublicBatchOverview,
} from "./types";
import { merchantRequestHeaders } from "./merchant/merchantApi";
import { supabase } from "./lib/supabase";

export const BATCH_ID = "FO-2026-001";

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function authHeaders(): Promise<Record<string, string>> {
  if (!supabase) return {};
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { authorization: `Bearer ${token}` } : {};
}

async function authorizedJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = { ...await authHeaders(), ...(init.headers as Record<string, string> | undefined) };
  const res = await fetch(url, { ...init, headers });
  const body = await res.text();
  let parsed: unknown;
  try { parsed = body ? JSON.parse(body) : {}; } catch { parsed = {}; }
  if (!res.ok) {
    const code = parsed && typeof parsed === "object" && "error" in parsed ? String((parsed as { error?: unknown }).error) : `HTTP ${res.status}`;
    throw new Error(code);
  }
  return parsed as T;
}

export interface ConsumerAgentGrantView {
  grantId: string;
  agentId: string;
  label: string;
  scopes: string[];
  batchIds: string[];
  productIds: string[];
  createdAt: string;
  lastUsedAt?: string | null;
  revokedAt?: string | null;
  dataClass: string;
}

export interface ConsumerAgentGrantIssue {
  grant: ConsumerAgentGrantView;
  token: string;
  tokenShownOnce: boolean;
  warning: string;
}

export interface ConsumerAgentOnboarding {
  schemaVersion: string;
  authMode: string;
  persistence: string;
  durableGrantPersistence: boolean;
  activeGrantCount: number;
  revokedGrantCount: number;
  steps: Array<{
    id: string;
    label: string;
    status: "ready" | "next" | "pending" | string;
    detail: string;
  }>;
  scopeCatalog: Array<{ scope: string; label: string }>;
  recommendedAction: string;
  dataBoundary: string;
}

export const fetchConsumerAgentGrants = () => authorizedJson<{ grants: ConsumerAgentGrantView[] }>("/api/consumer/agent/grants");
export const fetchConsumerAgentOnboarding = () => authorizedJson<ConsumerAgentOnboarding>("/api/consumer/agent/onboarding");
export const createConsumerAgentGrant = (input: { label?: string; agentId?: string; scopes: string[]; batchIds?: string[]; productIds?: string[] }) =>
  authorizedJson<ConsumerAgentGrantIssue>("/api/consumer/agent/grants", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) });
export const revokeConsumerAgentGrant = (grantId: string) =>
  authorizedJson<{ grant: ConsumerAgentGrantView }>(`/api/consumer/agent/grants/${encodeURIComponent(grantId)}`, { method: "DELETE" });
export const fetchConsumerAgentProfile = (token: string) =>
  authorizedJson<Record<string, unknown>>("/api/consumer/agent/profile", { headers: { authorization: `Bearer ${token}` } });
export const fetchConsumerAgentGuidance = (batchId?: string) =>
  authorizedJson<{ guidance: Array<Record<string, unknown>> }>(`/api/consumer/agent/guidance${batchId ? `?batch=${encodeURIComponent(batchId)}` : ""}`);

export const fetchProduct = (batchId: string) => getJson<ProductBatch>(`/api/products/${batchId}`);
export const fetchEvidenceLink = (batchId: string) => getJson<EvidenceStep[]>(`/api/products/${batchId}/evidence-link`);
export const fetchJourney = (batchId: string) => getJson<Journey>(`/api/products/${batchId}/journey`);
export const fetchLifecycle = (batchId: string) => getJson<LifecycleView>(`/api/products/${batchId}/lifecycle`);
export const fetchBatchOverview = (batchId: string) =>
  getJson<PublicBatchOverview>(`/api/public/batches/${encodeURIComponent(batchId)}/overview`);
export const fetchPurchaseQuote = (batchId: string) =>
  getJson<NonNullable<PublicBatchOverview["purchaseQuote"]>>(`/api/public/batches/${encodeURIComponent(batchId)}/purchase-quote`);
export interface PaymentProviderStatusView {
  provider: "alipay" | "paypal";
  configured: boolean;
  mode: "sandbox" | "live" | "production" | "unconfigured";
  capabilities?: string[];
  missing?: string[];
}
export interface PaymentStatusView {
  schemaVersion?: string;
  providers: PaymentProviderStatusView[];
  paymentAndChainAreSeparate?: boolean;
  note?: string;
}
export const fetchPaymentStatus = () => getJson<PaymentStatusView>("/api/payments/status");
export async function simulateLifecycleStage(batchId: string, stage: LifecycleStage): Promise<LifecycleView> {
  const res = await fetch("/api/simulator/lifecycle", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ batchId, stage }),
  });
  if (!res.ok) throw new Error(await res.text() || `HTTP ${res.status}`);
  return (await res.json()) as LifecycleView;
}
export const fetchMetricDetail = (batchId: string, key: string) =>
  getJson<MetricDetail>(`/api/products/${batchId}/metrics/${key}`);
export const fetchJevDetection = (batchId?: string) =>
  getJson<JevDetection>(batchId ? `/api/jev/detection?batchId=${encodeURIComponent(batchId)}` : "/api/jev/detection");

export const fetchChainStatus = () => getJson<ChainStatusData>("/api/chain/status");
export const fetchAgentStatus = () => getJson<{
  status: string;
  agentMode: string;
  runtimeAgentMode?: string;
  configuredAgentMode?: string;
  providerConfigured?: boolean;
  provider?: string | null;
  model?: string | null;
  configuredProvider?: string | null;
  configuredModel?: string | null;
  lastSuccessfulProvider?: string | null;
  lastSuccessfulModel?: string | null;
  lastModelRuntimeStatus?: string | null;
  dataMode?: string;
}>("/api/agent/status");
export async function requestAgentReport(batchId: string, question = "请汇总当前批次生产、检测和公开证据，并给出下一步上链动作。", tenantId = "demo-tenant") {
  const headers = await merchantRequestHeaders(tenantId, true);
  const res = await fetch("/api/agent/v1/collaborate", {
    method: "POST",
    headers,
    body: JSON.stringify({ batchId, question, tenantId }),
  });
  if (!res.ok) throw new Error(await res.text() || `HTTP ${res.status}`);
  return (await res.json()) as {
    agentMode: string;
    dataMode: string;
    contextRevision?: number;
    syncedAt?: string;
    verification?: { status?: string; evidenceRoot?: string };
    writePlan?: { status: string; action: string; eventName: string; requiredRole: string; evidenceRoot?: string; reportHash?: string; nextAction: string };
    selectedFacts?: string[];
    agentAudit?: { runId?: string; records?: Array<{ role: string; inputEvidenceIds: string[]; citedEvidenceIds?: string[]; selectedFactIds?: string[]; outputStatus: string; writeBoundary: string }>; finalDecisionSource?: string };
    traceId?: string;
  };
}

export async function prepareWalletTx(params: {
  action: WalletActionKind;
  batchId: string;
  wallet?: string;
  purchaseId?: string;
  challengeId?: string;
  points?: number;
  reason?: string;
}): Promise<WalletPrepareResponse> {
  const res = await fetch("/api/wallet/prepare", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as WalletPrepareResponse;
}

export async function confirmChainTx(params: {
  action: string;
  event: string;
  batchId: string;
  wallet: string;
  providerName?: string;
  contractAddress: string;
  txHash: string;
  blockNumber?: number;
  calldata?: string;
  signature?: string;
  mode?: "wallet_broadcast";
  ids?: Record<string, string | number>;
}): Promise<{ ok: boolean; transaction: SessionChainTx }> {
  const res = await fetch("/api/chain/tx-confirm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { ok: boolean; transaction: SessionChainTx };
}

export const fetchRecommend = (batchId?: string) =>
  batchId
    ? getJson<{ item: RecommendItem }>(`/api/recommendation?batchId=${encodeURIComponent(batchId)}`).then((result) => result.item ? [result.item] : [])
    : getJson<RecommendItem[]>("/api/recommend");

export async function createOrder(batchId: string, quantity = 1): Promise<OrderCard> {
  const res = await fetch("/api/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ batchId, quantity }),
  });
  if (!res.ok) throw new Error(await res.text() || `HTTP ${res.status}`);
  return (await res.json()) as OrderCard;
}

export interface CliInspectData {
  schemaVersion: "truthpass.cli.inspect.v1";
  command: "inspect";
  batchId: string;
  stages: Array<{ name: string; status: "completed" | "pending"; detail: string }>;
  verification: {
    status: string;
    dataClass: string;
    policy: { id: string; version: string };
    evidenceRoot: string;
    evidence: Array<{ evidenceId: string; kind: string; sourceKind: string; status: string; dataMode: string }>;
    assessment?: { score: number; checks: Record<string, boolean>; reasons: string[] };
    anchor: {
      status: string;
      submitted: boolean;
      network?: string;
      chainId?: number;
      contractAddress?: string;
      txHash?: string;
      verificationTxHash?: string;
      explorerUrl?: string;
    };
    reasons: string[];
  };
  chain?: {
    chainId: number;
    chainName: string;
    explorerUrl: string;
    contracts: {
      evidenceAnchor: ChainContractMeta;
      consumerGateway: ChainContractMeta;
      auditEscrow: ChainContractMeta;
    };
    verifiedTransactions: VerifiedChainTx[];
  };
}

export const fetchCliInspect = (batchId: string) => getJson<CliInspectData>(`/api/cli/inspect?batchId=${encodeURIComponent(batchId)}`);

export type IotSimulationMode = "normal" | "cold_chain_gap" | "device_offline";
export async function postIotSimulation(batchId: string, mode: IotSimulationMode): Promise<{
  ok: boolean;
  evidenceId: string;
  payloadHash: string;
  message: string;
  pipeline?: string[];
  verification?: { status?: string; dataMode?: string; evidenceRoot?: string; reasons?: string[] };
}> {
  const res = await fetch("/api/simulator/iot", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ batchId, mode }),
  });
  if (!res.ok) throw new Error(await res.text() || `HTTP ${res.status}`);
  return (await res.json()) as { ok: boolean; evidenceId: string; payloadHash: string; message: string; pipeline?: string[]; verification?: { status?: string; dataMode?: string; evidenceRoot?: string; reasons?: string[] } };
}

export async function postChat(
  question: string,
  batchId: string | null,
  onEvent: (event: ChatEvent) => void,
  signal?: AbortSignal,
  locale: "zh" | "en" = "zh",
): Promise<void> {
  // Use the canonical batch-scoped query stream shared with CLI and MCP.
  const res = await fetch("/api/agent/query/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ batchId, locale, question }),
    signal,
  });
  if (!res.ok || !res.body) throw new Error("stream unavailable");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n\n");
    buffer = parts.pop() ?? "";
    for (const part of parts) {
      const line = part.trim();
      if (!line.startsWith("data:")) continue;
      const payload = JSON.parse(line.slice(5).trim()) as Partial<ChatEvent>;
      // Accept both the canonical `{ kind: "stage", stage }` envelope and
      // direct stage payloads from compatible Agent gateways.
      if (!payload.kind && payload.stage) payload.kind = "stage";
      onEvent(payload as ChatEvent);
    }
  }
}

export interface ObserverServiceView {
  id: string;
  history: number;
  live: "degraded" | "offline" | "online";
  verdict: "rejected" | "not-called" | "passed";
}

export interface ObserverData {
  task: string;
  policy: string;
  jev: string;
  evidenceRoot: string;
  chainStatus: string;
  chainId?: number;
  contractAddress?: string;
  consumerGatewayAddress?: string;
  auditEscrowAddress?: string;
  explorerUrl?: string;
  verifiedTransactions?: VerifiedChainTx[];
  sessionTransactions?: SessionChainTx[];
  services: ObserverServiceView[];
}

export const fetchObserver = (batchId: string) => getJson<ObserverData>(`/api/observer?batchId=${batchId}`);

export async function postFeedback(
  batchId: string,
  rating: number,
  categories: string[],
  consent: boolean,
  purchaseConfirmed: boolean,
  comment?: string,
  purchaseId?: string,
  txHash?: string,
): Promise<{
  ok: boolean;
  persisted: boolean;
  feedbackId?: string;
  purchaseId?: string;
  contributionPoints: number;
  evidenceHash: string;
}> {
  const res = await fetch("/api/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ batchId, rating, categories, consent, purchaseConfirmed, comment, purchaseId, txHash }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as {
    ok: boolean;
    persisted: boolean;
    feedbackId?: string;
    purchaseId?: string;
    contributionPoints: number;
    evidenceHash: string;
  };
}

export interface VerificationRule {
  name: string;
  desc: string;
  passed: boolean;
}

export interface VerificationEvidence {
  evidenceId: string;
  kind: string;
  issuerId: string;
  sourceKind: string;
  payloadHash: string;
  status: string;
  occurredAt: string;
}

export interface VerificationData {
  batchId: string;
  productName: string;
  policy: { id: string; version: string; dataMode: string };
  status: string;
  score: number;
  evidenceHash: string;
  serviceExecution: { status: string; score: number; evidenceHash: string };
  rules: VerificationRule[];
  evidence: VerificationEvidence[];
}

export const fetchVerification = (batchId: string) => getJson<VerificationData>(`/api/verification?batchId=${batchId}`);
