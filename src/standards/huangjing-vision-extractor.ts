import { providerEndpoint, resolveAgentProvider } from "../agents/provider-config.js";
import type {
  HuangjingCutSection,
  HuangjingListingInput,
  HuangjingWaterColor,
} from "./huangjing-consumer-eval.js";

export interface HuangjingVisionExtractionResult {
  visionMode: "model_extracted" | "fallback_manual" | "not_requested";
  provider: string;
  model: string;
  extracted: Partial<HuangjingListingInput>;
  note: string;
}

const IMAGE_DATA_URL_PATTERN = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\r\n]+$/i;
const MAX_IMAGE_DATA_URL_LENGTH = 5_500_000;
const VISION_TIMEOUT_MS = 15_000;

const VALID_CUT_SECTIONS = new Set<HuangjingCutSection>([
  "unknown",
  "oily_soft_black",
  "outer_black_inner_white",
  "dry_brittle",
  "surface_powder",
]);

const VALID_WATER_COLORS = new Set<HuangjingWaterColor>([
  "unknown",
  "amber_clear",
  "ink_black_bleeding",
  "cloudy_sediment",
]);

function clampString(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLength);
}

function positiveFiniteNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value > 0 && value < 1_000_000) {
    return Number(value.toFixed(2));
  }
  if (typeof value === "string") {
    const parsed = Number(value.replace(/[^\d.]/g, ""));
    if (Number.isFinite(parsed) && parsed > 0 && parsed < 1_000_000) {
      return Number(parsed.toFixed(2));
    }
  }
  return undefined;
}

function extractJsonObject(rawText: string): Record<string, unknown> | null {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace <= firstBrace) return null;
  const slice = candidate.slice(firstBrace, lastBrace + 1);
  const parsed = JSON.parse(slice) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  return parsed as Record<string, unknown>;
}

function sanitizeExtracted(raw: Record<string, unknown>): Partial<HuangjingListingInput> {
  const extracted: Partial<HuangjingListingInput> = {};

  const productTitle = clampString(raw.productTitle, 160);
  if (productTitle) extracted.productTitle = productTitle;

  const priceCny = positiveFiniteNumber(raw.priceCny);
  if (priceCny !== undefined) extracted.priceCny = priceCny;

  const netWeightGrams = positiveFiniteNumber(raw.netWeightGrams);
  if (netWeightGrams !== undefined) extracted.netWeightGrams = netWeightGrams;

  if (typeof raw.claimsNineSteamNineDry === "boolean") {
    extracted.claimsNineSteamNineDry = raw.claimsNineSteamNineDry;
  }

  const ingredientsText = clampString(raw.ingredientsText, 300);
  if (ingredientsText) extracted.ingredientsText = ingredientsText;

  const standardCode = clampString(raw.standardCode, 100);
  if (standardCode) extracted.standardCode = standardCode;

  const originText = clampString(raw.originText, 100);
  if (originText) extracted.originText = originText;

  if (typeof raw.cutSection === "string" && VALID_CUT_SECTIONS.has(raw.cutSection as HuangjingCutSection)) {
    extracted.cutSection = raw.cutSection as HuangjingCutSection;
  }

  if (typeof raw.waterColor === "string" && VALID_WATER_COLORS.has(raw.waterColor as HuangjingWaterColor)) {
    extracted.waterColor = raw.waterColor as HuangjingWaterColor;
  }

  return extracted;
}

const EXTRACTION_SYSTEM_PROMPT = `你是黄精商品图片特征提取器。只从用户提供的商品截图、配料表图或实物图中客观抽取可见事实，不做疗效判断，不做真伪最终裁决。
只输出一个合法 JSON 对象（不要任何多余文字），包含以下可选字段（看不清或图片中没有的字段直接省略或填 null）：
{
  "productTitle": string,
  "priceCny": number,
  "netWeightGrams": number,
  "claimsNineSteamNineDry": boolean,
  "ingredientsText": string,
  "standardCode": string,
  "originText": string,
  "cutSection": "unknown" | "oily_soft_black" | "outer_black_inner_white" | "dry_brittle" | "surface_powder",
  "waterColor": "unknown" | "amber_clear" | "ink_black_bleeding" | "cloudy_sediment"
}`;

export async function extractHuangjingFromImage(
  imageDataUrl: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): Promise<HuangjingVisionExtractionResult> {
  if (typeof imageDataUrl !== "string" || !imageDataUrl.trim()) {
    return {
      visionMode: "not_requested",
      provider: "none",
      model: "none",
      extracted: {},
      note: "未上传图片，仅根据表单参数执行确定性规则初筛。",
    };
  }

  const normalizedUrl = imageDataUrl.trim();
  if (normalizedUrl.length > MAX_IMAGE_DATA_URL_LENGTH) {
    return {
      visionMode: "fallback_manual",
      provider: "deterministic",
      model: "manual-fallback",
      extracted: {},
      note: "图片体积超出限制（需不超过约 4MB），已降级为手动填写参数初筛。",
    };
  }

  if (!IMAGE_DATA_URL_PATTERN.test(normalizedUrl)) {
    return {
      visionMode: "fallback_manual",
      provider: "deterministic",
      model: "manual-fallback",
      extracted: {},
      note: "图片格式无效（仅支持 png/jpeg/webp base64 Data URL），已降级为手动填写参数初筛。",
    };
  }

  const resolved = resolveAgentProvider(env);
  if (!resolved.configured || !resolved.apiKey || !resolved.baseUrl) {
    return {
      visionMode: "fallback_manual",
      provider: "deterministic",
      model: "deterministic-fallback",
      extracted: {},
      note: "服务端尚未配置视觉模型密钥，已安全回退为人工填写参数 + 确定性规则初筛。",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), VISION_TIMEOUT_MS);

  try {
    const endpoint = providerEndpoint(resolved.baseUrl);
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${resolved.apiKey}`,
      },
      body: JSON.stringify({
        model: resolved.model,
        temperature: 0,
        max_tokens: 600,
        messages: [
          { role: "system", content: EXTRACTION_SYSTEM_PROMPT },
          {
            role: "user",
            content: [
              { type: "text", text: "请提取图中的黄精商品信息、配料、执行标准与外观特征，并严格只返回 JSON。" },
              { type: "image_url", image_url: { url: normalizedUrl } },
            ],
          },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        visionMode: "fallback_manual",
        provider: resolved.provider,
        model: resolved.model,
        extracted: {},
        note: `视觉模型返回 HTTP ${response.status}，已安全回退为手动参数初筛。`,
      };
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
    };
    const rawContent = payload.choices?.[0]?.message?.content;
    const textContent = typeof rawContent === "string"
      ? rawContent
      : Array.isArray(rawContent)
        ? rawContent.map((part) => (typeof part?.text === "string" ? part.text : "")).join("\n")
        : "";

    const parsedJson = extractJsonObject(textContent);
    if (!parsedJson) {
      return {
        visionMode: "fallback_manual",
        provider: resolved.provider,
        model: resolved.model,
        extracted: {},
        note: "视觉模型输出未符合严格 JSON 结构，已失败关闭并回退为手动参数初筛。",
      };
    }

    const extracted = sanitizeExtracted(parsedJson);
    return {
      visionMode: "model_extracted",
      provider: resolved.provider,
      model: resolved.model,
      extracted,
      note: "已由视觉模型抽取图内参数，最终风险评级仍由确定性规则引擎计算。",
    };
  } catch (error) {
    const reason = error instanceof Error && error.name === "AbortError" ? "请求超时" : "调用异常";
    return {
      visionMode: "fallback_manual",
      provider: resolved.provider,
      model: resolved.model,
      extracted: {},
      note: `视觉模型${reason}，已失败关闭并回退为手动参数 + 确定性规则初筛。`,
    };
  } finally {
    clearTimeout(timer);
  }
}
