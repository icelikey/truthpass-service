import type { IncomingMessage, ServerResponse } from "node:http";

type PodcastStatus = "pending" | "confirmed" | "in_progress" | "recorded" | "transcribing" | "ready_for_consent" | "published" | "cancelled";

type PodcastTopic = {
  id: string;
  title: string;
  desc: string;
  tags: string[];
};

type PodcastCandidate = {
  name: string;
  role: string;
  intro: string;
  score: number;
  tags: string[];
};

type PodcastLocation = {
  id: string;
  name: string;
  address: string;
  privacy: string;
  seats: number;
};

type PodcastSlot = {
  id: string;
  label: string;
  day: string;
  available: boolean;
};

type PodcastBooking = {
  id: string;
  communityId: string;
  topicId: string;
  candidate: PodcastCandidate;
  location: PodcastLocation;
  slot: PodcastSlot;
  status: "confirmed" | "cancelled";
  createdAt: string;
  confirmedAt: string;
};

type PodcastSession = {
  id: string;
  bookingId: string;
  topicId: string;
  status: PodcastStatus;
  recording?: { filePath?: string; uploadedAt: string; dataMode: "demo/synthetic" | "external" };
  createdAt: string;
  updatedAt: string;
};

const topics: PodcastTopic[] = [
  { id: "ai-self", title: "AI 会让我们更像自己吗？", desc: "关于工作、选择与人的独一性。", tags: ["AI时代", "职业选择", "人的价值"] },
  { id: "city-link", title: "一个人在城市里，如何建立真实连接？", desc: "关于迁徙、孤独和新的社交方式。", tags: ["城市生活", "深度关系", "线下社交"] },
  { id: "open-create", title: "创作的下一站，是把自己交给别人吗？", desc: "关于表达、开源和共同创造。", tags: ["创作者", "开源", "表达"] },
];

const candidates: Record<string, PodcastCandidate> = {
  "ai-self": { name: "林遥", role: "独立产品设计师", intro: "我在做一件事：让 AI 帮人把时间还给真正重要的关系。", score: 86, tags: ["AI产品", "独立工作", "长期主义"] },
  "city-link": { name: "周予", role: "城市研究与播客主理人", intro: "我记录城市里那些没有被算法推荐的人。", score: 91, tags: ["城市观察", "迁徙", "关系"] },
  "open-create": { name: "许知行", role: "开源社区发起人", intro: "我相信创作的价值也在于让更多人加入进来。", score: 88, tags: ["开源", "内容实验", "社区"] },
};

const locations: Record<string, PodcastLocation[]> = {
  "ai-self": [
    { id: "yubai-07", name: "余白咖啡 · 07号桌", address: "南山区科苑南路 18 号", privacy: "公共空间", seats: 2 },
    { id: "yubai-03", name: "余白咖啡 · 靠窗桌", address: "南山区科苑南路 18 号", privacy: "公共空间", seats: 2 },
  ],
  "city-link": [
    { id: "yijian-01", name: "一间房 · 01号桌", address: "福田区深南大道 6011 号", privacy: "公共空间", seats: 2 },
    { id: "yijian-02", name: "一间房 · 安静角落", address: "福田区深南大道 6011 号", privacy: "公共空间", seats: 2 },
  ],
  "open-create": [
    { id: "hill-02", name: "山丘书店 · 02号桌", address: "南山区华侨城创意园 9 号", privacy: "公共空间", seats: 2 },
    { id: "hill-quiet", name: "山丘书店 · 小会客区", address: "南山区华侨城创意园 9 号", privacy: "半开放空间", seats: 2 },
  ],
};

const slots: Record<string, PodcastSlot[]> = {
  "ai-self": [
    { id: "sat-1400", label: "周六 14:00–16:30", day: "11月28日", available: true },
    { id: "sun-1030", label: "周日 10:30–13:00", day: "11月29日", available: true },
    { id: "wed-1900", label: "下周三 19:00–21:30", day: "12月2日", available: false },
  ],
  "city-link": [
    { id: "sun-1030", label: "周日 10:30–13:00", day: "11月29日", available: true },
    { id: "mon-1900", label: "下周一 19:00–21:30", day: "11月30日", available: true },
    { id: "sat-1400", label: "下周六 14:00–16:30", day: "12月5日", available: false },
  ],
  "open-create": [
    { id: "wed-1900", label: "下周三 19:00–21:30", day: "12月2日", available: true },
    { id: "thu-1900", label: "下周四 19:00–21:30", day: "12月3日", available: true },
    { id: "sun-1030", label: "下周日 10:30–13:00", day: "12月6日", available: false },
  ],
};

const bookings = new Map<string, PodcastBooking>();
const sessions = new Map<string, PodcastSession>();

function json(res: ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,PATCH,OPTIONS",
    "access-control-allow-headers": "content-type,x-truthpass-session",
  });
  res.end(JSON.stringify(data));
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    size += buffer.length;
    if (size > 256 * 1024) throw new Error("PODCAST_BODY_TOO_LARGE");
    chunks.push(buffer);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("PODCAST_BODY_OBJECT_REQUIRED");
  return parsed as Record<string, unknown>;
}

function id(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim().slice(0, 240) : fallback;
}

export async function handlePodcastRoomApi(url: URL, req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const path = url.pathname;
  if (!path.startsWith("/v1/") && !path.startsWith("/api/podcast/")) return false;
  if (req.method === "OPTIONS") {
    json(res, 204, null);
    return true;
  }

  const normalized = path.startsWith("/api/podcast/") ? path.slice("/api/podcast".length) : path;
  if (normalized === "/v1/topics" && req.method === "GET") {
    json(res, 200, { schemaVersion: "podcast.topics.v1", dataMode: "demo/synthetic", topics });
    return true;
  }

  const match = normalized.match(/^\/v1\/matches\/([^/]+)$/);
  if (match && req.method === "GET") {
    const topicId = decodeURIComponent(match[1]);
    const topic = topics.find((item) => item.id === topicId);
    if (!topic || !candidates[topicId]) {
      json(res, 404, { error: "PODCAST_TOPIC_NOT_FOUND" });
      return true;
    }
    json(res, 200, { schemaVersion: "podcast.match.v1", dataMode: "demo/synthetic", topic, candidate: candidates[topicId], locations: locations[topicId], slots: slots[topicId] });
    return true;
  }

  if (normalized === "/v1/bookings" && req.method === "POST") {
    try {
      const input = await body(req);
      const topicId = asString(input.topicId);
      const communityId = asString(input.communityId, "podcast-room-demo");
      const candidate = candidates[topicId];
      const locationId = input.location && typeof input.location === "object" ? asString((input.location as Record<string, unknown>).id) : "";
      const slotId = input.slot && typeof input.slot === "object" ? asString((input.slot as Record<string, unknown>).id) : "";
      const location = (locations[topicId] ?? []).find((item) => item.id === locationId);
      const slot = (slots[topicId] ?? []).find((item) => item.id === slotId);
      if (!candidate || !location || !slot || !slot.available) {
        json(res, 422, { error: "PODCAST_BOOKING_SELECTION_INVALID", fields: ["topicId", "location.id", "slot.id"] });
        return true;
      }
      const now = new Date().toISOString();
      const booking: PodcastBooking = { id: id("booking"), communityId, topicId, candidate, location, slot, status: "confirmed", createdAt: now, confirmedAt: now };
      bookings.set(booking.id, booking);
      json(res, 201, { schemaVersion: "podcast.booking.v1", dataMode: "demo/synthetic", booking });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : "PODCAST_BOOKING_INVALID" });
    }
    return true;
  }

  if (normalized === "/v1/sessions" && req.method === "POST") {
    try {
      const input = await body(req);
      const bookingId = asString(input.bookingId);
      const booking = bookings.get(bookingId);
      const topicId = asString(input.topicId, booking?.topicId ?? "");
      if (!booking || !topics.some((item) => item.id === topicId)) {
        json(res, 422, { error: "PODCAST_BOOKING_REQUIRED" });
        return true;
      }
      const now = new Date().toISOString();
      const session: PodcastSession = { id: id("session"), bookingId, topicId, status: "confirmed", createdAt: now, updatedAt: now };
      sessions.set(session.id, session);
      json(res, 201, { schemaVersion: "podcast.session.v1", dataMode: "demo/synthetic", session, booking });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : "PODCAST_SESSION_INVALID" });
    }
    return true;
  }

  const sessionMatch = normalized.match(/^\/v1\/sessions\/([^/]+)$/);
  if (sessionMatch && req.method === "GET") {
    const session = sessions.get(decodeURIComponent(sessionMatch[1]));
    if (!session) {
      json(res, 404, { error: "PODCAST_SESSION_NOT_FOUND" });
      return true;
    }
    json(res, 200, { schemaVersion: "podcast.session.v1", dataMode: "demo/synthetic", session, booking: bookings.get(session.bookingId) ?? null });
    return true;
  }

  const statusMatch = normalized.match(/^\/v1\/sessions\/([^/]+)\/status$/);
  if (statusMatch && req.method === "PATCH") {
    try {
      const session = sessions.get(decodeURIComponent(statusMatch[1]));
      const input = await body(req);
      const next = asString(input.status) as PodcastStatus;
      const allowed: PodcastStatus[] = ["confirmed", "in_progress", "recorded", "transcribing", "ready_for_consent", "published", "cancelled"];
      if (!session || !allowed.includes(next)) {
        json(res, 422, { error: "PODCAST_SESSION_STATUS_INVALID" });
        return true;
      }
      session.status = next;
      session.updatedAt = new Date().toISOString();
      json(res, 200, { schemaVersion: "podcast.session.v1", dataMode: "demo/synthetic", session });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : "PODCAST_SESSION_STATUS_INVALID" });
    }
    return true;
  }

  if (normalized === "/v1/sessions/recording" && req.method === "POST") {
    json(res, 202, { schemaVersion: "podcast.recording.v1", status: "accepted", dataMode: "demo/synthetic", note: "录音上传适配器已接收请求，真实对象存储由生产环境配置。" });
    return true;
  }

  if (normalized === "/v1/transcriptions" && req.method === "POST") {
    try {
      const input = await body(req);
      const sessionId = asString(input.sessionId);
      const session = sessions.get(sessionId);
      if (!session) {
        json(res, 404, { error: "PODCAST_SESSION_NOT_FOUND" });
        return true;
      }
      const now = new Date().toISOString();
      session.status = "transcribing";
      session.updatedAt = now;
      const transcript = {
        status: "deterministic_fallback",
        engine: "demo-transcript",
        text: "这里是本地演示转写：两位参与者围绕主题分享了各自的经历，并约定把分歧讲清楚。",
        segments: [{ speaker: "A", start: 0, end: 12, text: "这里是本地演示转写。" }],
      };
      session.status = "recorded";
      session.updatedAt = new Date().toISOString();
      json(res, 200, { schemaVersion: "podcast.transcription.v1", dataMode: "demo/synthetic", session, ...transcript });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : "PODCAST_TRANSCRIPTION_INVALID" });
    }
    return true;
  }

  if (normalized === "/v1/sessions/summary" && req.method === "POST") {
    try {
      const input = await body(req);
      const sessionId = asString(input.sessionId);
      const session = sessions.get(sessionId);
      if (!session) {
        json(res, 404, { error: "PODCAST_SESSION_NOT_FOUND" });
        return true;
      }
      const topic = asString(input.topic, topics.find((item) => item.id === session.topicId)?.title ?? "播客厅对谈");
      const notes = asString(input.notes);
      const now = new Date().toISOString();
      session.status = "ready_for_consent";
      session.updatedAt = now;
      const recap = {
        status: "deterministic_fallback",
        title: topic,
        summary: `围绕“${topic}”，两位参与者从真实经历出发，讨论了选择、关系，以及在变化时代保留个人判断的方法。`,
        chapters: ["从一个具体瞬间开始", "把观点放回生活", "留下一个仍在思考的问题"],
        quotes: [notes || "真正的连接不是拥有相同答案，而是愿意把答案讲清楚。"],
        safety: { requires_review: false, private_by_default: true },
      };
      json(res, 200, { schemaVersion: "podcast.recap.v1", dataMode: "demo/synthetic", session, ...recap });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : "PODCAST_SUMMARY_INVALID" });
    }
    return true;
  }

  if (normalized === "/v1/sessions/publish" && req.method === "POST") {
    try {
      const input = await body(req);
      const sessionId = asString(input.sessionId);
      const session = sessions.get(sessionId);
      const consent = input.consent && typeof input.consent === "object" ? input.consent as Record<string, unknown> : {};
      if (!session) {
        json(res, 404, { error: "PODCAST_SESSION_NOT_FOUND" });
        return true;
      }
      if (consent.self !== true || consent.partner !== true) {
        json(res, 422, { error: "PODCAST_BILATERAL_CONSENT_REQUIRED" });
        return true;
      }
      session.status = "published";
      session.updatedAt = new Date().toISOString();
      json(res, 200, { schemaVersion: "podcast.publish.v1", dataMode: "demo/synthetic", session, publicPage: { id: `public-${session.id}`, audio: "private", recap: "shared_after_consent" } });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : "PODCAST_PUBLISH_INVALID" });
    }
    return true;
  }

  const bookingStatusMatch = normalized.match(/^\/v1\/bookings\/([^/]+)\/status$/);
  if (bookingStatusMatch && req.method === "PATCH") {
    try {
      const booking = bookings.get(decodeURIComponent(bookingStatusMatch[1]));
      const input = await body(req);
      const next = asString(input.status);
      if (!booking || !["confirmed", "cancelled"].includes(next)) {
        json(res, 422, { error: "PODCAST_BOOKING_STATUS_INVALID" });
        return true;
      }
      booking.status = next as PodcastBooking["status"];
      json(res, 200, { schemaVersion: "podcast.booking.v1", dataMode: "demo/synthetic", booking });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : "PODCAST_BOOKING_STATUS_INVALID" });
    }
    return true;
  }

  json(res, 404, { error: "PODCAST_ROUTE_NOT_FOUND" });
  return true;
}
