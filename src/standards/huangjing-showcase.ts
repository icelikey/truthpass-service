/**
 * Huangjing source-factory showcase dataset (demo/synthetic) and running guide Agent.
 *
 * All process conclusions are computed live by validateHuangjingProcess().
 * The guide Agent explains verified process records and honest testing gaps without
 * fabricating lab results or making medical/efficacy claims.
 */

import { createHash } from "node:crypto";
import { providerEndpoint, resolveAgentProvider } from "../agents/provider-config.js";
import {
  HUANGJING_PROCESS_SCHEMA,
  validateHuangjingProcess,
  type HuangjingProcessEvent,
  type HuangjingProcessScope,
  type HuangjingProcessValidation,
} from "./huangjing-nine-steam-nine-dry.js";
import {
  auditHuangjingAntiFraud,
  type HuangjingAntiFraudAuditResult,
} from "./huangjing-anti-fraud.js";

export const HUANGJING_SHOWCASE_SCHEMA = "truthpass.huangjing.showcase.v1" as const;

export interface HuangjingCycleSummary {
  cycle: number;
  stageLabel: string;
  colorHex: string;
  steamDurationHours: number;
  dryDurationHours: number;
  inputWeightKg: number;
  outputWeightKg: number;
  operatorId: string;
  equipmentId: string;
  siteId: string;
  steamingEventId: string;
  dryingEventId: string;
  liveChallengeCode: string;
  weatherLabel: string;
  note: string;
}

export interface HuangjingShowcasePayload {
  schemaVersion: typeof HUANGJING_SHOWCASE_SCHEMA;
  dataMode: "demo/synthetic";
  product: {
    batchId: string;
    productId: string;
    tenantId: string;
    name: string;
    origin: string;
    variety: string;
    ingredients: string;
    standardCode: string;
    referencePriceCny: number;
    netWeightGrams: number;
    producerLabel: string;
    statusBanner: string;
  };
  validation: HuangjingProcessValidation;
  antiFraudAudit: HuangjingAntiFraudAuditResult;
  summaryMetrics: {
    steamingCycles: number;
    dryingCycles: number;
    initialFreshWeightKg: number;
    finalDryWeightKg: number;
    yieldRatioText: string;
    totalDays: number;
    maxSealUnits: number;
  };
  cycles: HuangjingCycleSummary[];
  verifiedFacts: string[];
  openGaps: string[];
  suggestedQuestions: string[];
  disclaimer: string;
}

export interface HuangjingShowcaseAskResult {
  schemaVersion: "truthpass.huangjing.showcase.ask.v1";
  traceId: string;
  batchId: string;
  dataMode: "demo/synthetic";
  answerMode: "model_assisted" | "deterministic_guide";
  provider: string;
  model: string;
  question: string;
  answer: string;
  citations: string[];
  gaps: string[];
  disclaimer: string;
}

const SHOWCASE_SCOPE: HuangjingProcessScope = {
  tenantId: "tenant-huangjing-demo",
  productId: "huangjing-nine-cycle-slice",
  batchId: "HJ-2026-001",
};

const CYCLE_META: Array<{
  cycle: number;
  stageLabel: string;
  colorHex: string;
  steamIn: number;
  steamOut: number;
  dryOut: number;
  note: string;
}> = [
  { cycle: 1, stageLabel: "初蒸去生", colorHex: "#d8b461", steamIn: 100.0, steamOut: 91.5, dryOut: 72.0, note: "鲜多花黄精清洗上笼，首轮蒸透去生涩" },
  { cycle: 2, stageLabel: "金黄收水", colorHex: "#c99a4b", steamIn: 72.0, steamOut: 69.0, dryOut: 58.5, note: "竹匾自然日晒，表皮转深金黄" },
  { cycle: 3, stageLabel: "琥珀初成", colorHex: "#b57d39", steamIn: 58.5, steamOut: 56.2, dryOut: 49.0, note: "切面渐显琥珀泽，质地开始变软" },
  { cycle: 4, stageLabel: "棕褐转甜", colorHex: "#9b5f29", steamIn: 49.0, steamOut: 47.4, dryOut: 42.2, note: "糖分自然转化，无任何外源糖添加" },
  { cycle: 5, stageLabel: "软糯成型", colorHex: "#7f4820", steamIn: 42.2, steamOut: 41.0, dryOut: 36.8, note: "质地柔韧不发脆，继续日晒收潮" },
  { cycle: 6, stageLabel: "深褐凝香", colorHex: "#663719", steamIn: 36.8, steamOut: 35.9, dryOut: 32.5, note: "散发自然焦糖本草香，复核称重一致" },
  { cycle: 7, stageLabel: "油润透心", colorHex: "#4e2814", steamIn: 32.5, steamOut: 31.8, dryOut: 29.1, note: "抽检掰开内外色泽均匀，无白心" },
  { cycle: 8, stageLabel: "乌亮定型", colorHex: "#381c10", steamIn: 29.1, steamOut: 28.5, dryOut: 26.4, note: "低湿缓晒定型，记录温湿度窗口" },
  { cycle: 9, stageLabel: "九制成档", colorHex: "#22130d", steamIn: 26.4, steamOut: 25.9, dryOut: 24.2, note: "第九轮复蒸晒毕，入库封签生成批次档案" },
];

function buildShowcaseEvents(): { events: HuangjingProcessEvent[]; cycles: HuangjingCycleSummary[] } {
  const events: HuangjingProcessEvent[] = [];
  const cycles: HuangjingCycleSummary[] = [];
  const baseMs = Date.parse("2026-10-10T01:00:00.000Z");

  for (const item of CYCLE_META) {
    const dayOffset = (item.cycle - 1) * 2;
    const steamStart = new Date(baseMs + dayOffset * 86_400_000);
    const steamEnd = new Date(steamStart.getTime() + 6 * 3_600_000);
    const dryStart = new Date(steamEnd.getTime() + 2 * 3_600_000);
    const dryEnd = new Date(dryStart.getTime() + 20 * 3_600_000);

    const steamId = `hj-2026-001-steam-${String(item.cycle).padStart(2, "0")}`;
    const dryId = `hj-2026-001-dry-${String(item.cycle).padStart(2, "0")}`;
    const operatorId = item.cycle <= 5 ? "master-chen-01" : "master-li-02";
    const equipmentId = "wood-steamer-02";
    const siteId = "sun-courtyard-south-01";

    events.push({
      schemaVersion: HUANGJING_PROCESS_SCHEMA,
      eventId: steamId,
      tenantId: SHOWCASE_SCOPE.tenantId,
      productId: SHOWCASE_SCOPE.productId,
      batchId: SHOWCASE_SCOPE.batchId,
      processKind: "steaming",
      cycle: item.cycle,
      startedAt: steamStart.toISOString(),
      endedAt: steamEnd.toISOString(),
      inputWeightKg: item.steamIn,
      outputWeightKg: item.steamOut,
      operatorId,
      equipmentId,
      mediaRefs: [{ evidenceId: `ev-photo-steam-${item.cycle}`, batchId: SHOWCASE_SCOPE.batchId, kind: "media" }],
      sensorRefs: [{ evidenceId: `ev-temp-steam-${item.cycle}`, batchId: SHOWCASE_SCOPE.batchId, kind: "sensor" }],
      status: "submitted",
    });

    events.push({
      schemaVersion: HUANGJING_PROCESS_SCHEMA,
      eventId: dryId,
      tenantId: SHOWCASE_SCOPE.tenantId,
      productId: SHOWCASE_SCOPE.productId,
      batchId: SHOWCASE_SCOPE.batchId,
      processKind: "drying",
      cycle: item.cycle,
      startedAt: dryStart.toISOString(),
      endedAt: dryEnd.toISOString(),
      inputWeightKg: item.steamOut,
      outputWeightKg: item.dryOut,
      operatorId,
      siteId,
      mediaRefs: [{ evidenceId: `ev-photo-dry-${item.cycle}`, batchId: SHOWCASE_SCOPE.batchId, kind: "media" }],
      sensorRefs: [{ evidenceId: `ev-hum-dry-${item.cycle}`, batchId: SHOWCASE_SCOPE.batchId, kind: "sensor" }],
      status: "submitted",
    });

    cycles.push({
      cycle: item.cycle,
      stageLabel: item.stageLabel,
      colorHex: item.colorHex,
      steamDurationHours: 6,
      dryDurationHours: 20,
      inputWeightKg: item.steamIn,
      outputWeightKg: item.dryOut,
      operatorId,
      equipmentId,
      siteId,
      steamingEventId: steamId,
      dryingEventId: dryId,
      liveChallengeCode: `HJ-0${item.cycle}-${310 + item.cycle * 53}`,
      weatherLabel: item.cycle === 5 ? "多云转晴 · 湿度 52%" : "晴 · 户外日照匹配",
      note: item.note,
    });
  }

  return { events, cycles };
}

export function buildHuangjingShowcase(): HuangjingShowcasePayload {
  const { events, cycles } = buildShowcaseEvents();
  const validation = validateHuangjingProcess(events, SHOWCASE_SCOPE);
  const antiFraudAudit = auditHuangjingAntiFraud({
    batchId: SHOWCASE_SCOPE.batchId,
    challengeIssuedAt: "2026-10-26T01:00:00.000Z",
    challengeExpiresAt: "2026-10-26T01:15:00.000Z",
    submittedAt: "2026-10-26T01:08:00.000Z",
    challengeCodeExpected: "HJ-09-787",
    challengeCodeObserved: "HJ-09-787",
    dryingMode: "outdoor_sun",
    originWeather: "sunny",
    finalDryWeightKg: 24.2,
    unitNetWeightGrams: 250,
    issuedSealCount: 96,
    sealTotalScans: 1,
    sealDistinctCities: 1,
    crowdNegativeReports: 0,
  });

  return {
    schemaVersion: HUANGJING_SHOWCASE_SCHEMA,
    dataMode: "demo/synthetic",
    product: {
      batchId: SHOWCASE_SCOPE.batchId,
      productId: SHOWCASE_SCOPE.productId,
      tenantId: SHOWCASE_SCOPE.tenantId,
      name: "山野九制多花黄精切片（示范样板）",
      origin: "湖南新化示范产区（演示样本）",
      variety: "多花黄精",
      ingredients: "多花黄精（0 添加糖、0 蜂蜜、0 焦糖色）",
      standardCode: "炮制过程示范标准包 v1",
      referencePriceCny: 198,
      netWeightGrams: 250,
      producerLabel: "源头示范作坊（演示档案）",
      statusBanner: "演示样板 · 展示源头好货接入真验后的真实档案形态",
    },
    validation,
    antiFraudAudit,
    summaryMetrics: {
      steamingCycles: validation.steamingCycles.length,
      dryingCycles: validation.dryingCycles.length,
      initialFreshWeightKg: 100,
      finalDryWeightKg: 24.2,
      yieldRatioText: "约 4.1 斤鲜品出 1 斤成品",
      totalDays: 18,
      maxSealUnits: antiFraudAudit.maxSealUnits ?? 96,
    },
    cycles,
    verifiedFacts: [
      `确定性过程核验结论：${validation.status}（9 轮蒸制 + 9 轮晾晒时序连续、无重叠、无异常增重）`,
      "防摆拍与防掺假审计通过：9 轮均绑定 15 分钟随机暗号、产区气象吻合，成品 24.2kg 限发 96 盒唯一封签码",
      "配料登记为纯多花黄精，未登记外源麦芽糖、蜂蜜或焦糖色",
    ],
    openGaps: [
      "当前批次为平台演示样板（demo/synthetic），尚未绑定真实厂家签章与第三方机构实测化验单",
      "正式试点接入时，需补齐该批次对应二氧化硫残留、重金属与农残检测报告原件哈希",
      "尚需配合到货抽检或光学指纹比对，确保大货与展示批次一致",
    ],
    suggestedQuestions: [
      "手机怎么防厂家一天摆拍 9 张图造假或发货调包？",
      "这批黄精九蒸九晒是真的吗，怎么核验的？",
      "家里长辈需要控糖，这款适合买来送父母吗？",
      "这批货有没有测二氧化硫和重金属，现在还缺什么？",
    ],
    disclaimer:
      "本页为 TruthPass 源头好黄精接入示范样板（demo/synthetic），用于展示过程核验与专属导购体验；不构成真实商品认证，也不作任何医疗或疗效宣称。",
  };
}

function deterministicGuideReply(
  question: string,
  showcase: HuangjingShowcasePayload,
): { answer: string; citations: string[] } {
  const q = question.trim();

  if (/(摆拍|造假|调包|作弊|暗号|天气|怎么防|怎么信|防伪)/.test(q)) {
    return {
      answer:
        `手机确实不能靠一张照片测出化学成分，所以我们用 4 层互相咬合的防造假交叉核验，把造假成本抬高到比老实做真货还贵：\n1. 随机暗号实时打卡：每轮蒸晒临时签发 15 分钟随机码（如第 9 轮 ${showcase.cycles[8]?.liveChallengeCode}），手写放电子秤旁实拍，拒绝相册旧图；\n2. 外部气象交叉核对：申报户外日晒时自动比对产区当天真实天气，下雨天上传日晒直接标红；\n3. 产量—封签码守恒：本批成品 ${showcase.summaryMetrics.finalDryWeightKg} kg，硬性限发 ${showcase.summaryMetrics.maxSealUnits} 个 250g 唯一码，防 10 斤样货套卖 1000 斤大货；同一码跨多地高频扫码直接报警；\n4. 众包感官熔断 + 匿名送检：连续 3 位买家反馈麻喉或外黑内白立刻降级复核并触发神秘买家抽检。`,
      citations: [
        `防造假审计状态：${showcase.antiFraudAudit.overallStatus}`,
        `批次唯一封签上限：${showcase.summaryMetrics.maxSealUnits} 盒（24.2kg / 250g）`,
        "第 9 轮实时挑战码：HJ-09-787",
      ],
    };
  }

  if (/(糖|父母|长辈|老人|糖尿|控糖)/.test(q)) {
    return {
      answer:
        `按当前示范档案（${showcase.product.batchId}）登记信息，这款配料仅标注「${showcase.product.ingredients}」，没有添加麦芽糖、蜂蜜或黑芝麻填充，比市面上 29 元加糖黄精丸更贴合送长辈与控糖场景。\n\n但必须坦诚提醒两点：① 黄精本身经过反复蒸晒会产生天然微甜感；② 当前页面是演示样板，正式买给控糖长辈前，仍需查看真实上市批次的配料实拍图与第三方无硫/重金属检验单，且不可当作降糖或医疗用途。`,
      citations: ["配料登记：纯多花黄精（0添加外源糖）", "第 4 轮记录：hj-2026-001-steam-04（自然转甜无外加糖）"],
    };
  }

  if (/(九蒸|九晒|真的|怎么证明|过程|轮|造假|失重)/.test(q)) {
    return {
      answer:
        `我们不是只听商家说一句“九蒸九晒”，而是把 9 轮蒸制和 9 轮晾晒拆成 18 条独立记录交给规则引擎逐条核对：\n• 轮次完整：第 1 至第 9 轮蒸、晒齐全，没有漏轮或重放；\n• 时间连续：历时 ${showcase.summaryMetrics.totalDays} 天，每一轮结束时间都在下一轮开始之前；\n• 重量合理：从入料 ${showcase.summaryMetrics.initialFreshWeightKg} kg 鲜品逐步缩水到 ${showcase.summaryMetrics.finalDryWeightKg} kg（${showcase.summaryMetrics.yieldRatioText}），无异常增重。\n\n目前核验状态为 ${showcase.validation.status}（演示样板）；真实厂家接入后，每轮还会绑定责任人签名与抽检复核。`,
      citations: [
        `过程核验状态：${showcase.validation.status}（18/18 事件闭合）`,
        "首轮记录：hj-2026-001-steam-01（100kg → 91.5kg）",
        "末轮记录：hj-2026-001-dry-09（最终成品 24.2kg）",
      ],
    };
  }

  if (/(硫|重金属|农残|报告|化验|检测|缺口|安全)/.test(q)) {
    return {
      answer:
        `非常关键的问题！目前这个示范批次（${showcase.product.batchId}）只闭合了“9 轮蒸晒过程记录”，**还没有接入第三方检测机构的实测化验单**。\n\n我们坚持把缺口直接摊出来：过程拍照和温湿度记录**测不出二氧化硫残留、铅镉砷汞重金属和农残**。在真实试点落地时，商家必须补齐对应批次的权威检测报告，后续还会由平台按投票匿名买样送检做二次托底。`,
      citations: [
        "透明缺口：待补齐真实批次二氧化硫/重金属/农残检测单",
        `当前数据模式：${showcase.dataMode}`,
      ],
    };
  }

  if (/(治病|疗效|补肾|壮阳|降压|抗癌|药效|功效)/.test(q)) {
    return {
      answer:
        "先说明合规边界：黄精属于药食同源食材，真验只核验品种来源、九蒸九晒工艺过程、配料干净度与安全检测缺口，**绝不宣称治病、补肾壮阳、降三高或替代药物**。如果您有具体疾病或正在服药，请咨询专业医生。",
      citations: ["合规红线：只讲真实工艺与理化事实，不作任何医疗/疗效承诺"],
    };
  }

  if (/(泡水|怎么吃|麻喉|掉色|切面|口感|保存)/.test(q)) {
    return {
      answer:
        "日常食用或泡水可以盯住三个最实用的手感信号：\n1. 掰开看切面：真九蒸九晒多为内外均匀深褐至乌润，如果“外黑内白”要警惕染色或未蒸透；\n2. 温水冲泡：正常会慢慢析出琥珀至深茶色，如果入水瞬间掉墨黑且表面发白需警惕焦糖染色；\n3. 入口感受：如出现明显**麻喉、刺喉**或酸腐刺鼻异味，说明炮制不透或已受潮变质，建议立即停食并留证退货。",
      citations: ["第 7 轮记录：hj-2026-001-dry-07（抽检内外均匀无白心）", "日常感官自检边界参考"],
    };
  }

  return {
    answer:
      `这是 TruthPass 源头好黄精的示范档案（批次 ${showcase.product.batchId}，当前为演示样板）：\n• 过程核验：已闭合 9 轮蒸制与 9 轮晾晒（${showcase.summaryMetrics.initialFreshWeightKg}kg 鲜品 → ${showcase.summaryMetrics.finalDryWeightKg}kg 成品，${showcase.summaryMetrics.yieldRatioText}）；\n• 配料边界：登记为纯多花黄精，0 添加外源糖；\n• 当前缺口：尚未绑定真实厂家签章与第三方无硫/重金属化验单。\n\n你可以继续问我“适合控糖父母吗”“九蒸九晒怎么证明”或“有没有测二氧化硫”。`,
    citations: [
      `过程核验：${showcase.validation.status}`,
      `批次范围：${showcase.product.batchId}`,
    ],
  };
}

export async function answerHuangjingShowcaseQuestion(
  question: string,
  env: NodeJS.ProcessEnv = process.env,
  suppliedTraceId?: string,
): Promise<HuangjingShowcaseAskResult> {
  const showcase = buildHuangjingShowcase();
  const cleanQuestion = question.trim().slice(0, 500);
  const traceId =
    suppliedTraceId && /^[A-Za-z0-9._:-]{3,128}$/.test(suppliedTraceId)
      ? suppliedTraceId
      : `hj-guide-${createHash("sha256").update(`${Date.now()}:${Math.random()}`).digest("hex").slice(0, 14)}`;

  const fallback = deterministicGuideReply(cleanQuestion, showcase);
  const resolved = resolveAgentProvider(env);

  if (!resolved.configured || !resolved.apiKey || !resolved.baseUrl) {
    return {
      schemaVersion: "truthpass.huangjing.showcase.ask.v1",
      traceId,
      batchId: showcase.product.batchId,
      dataMode: "demo/synthetic",
      answerMode: "deterministic_guide",
      provider: "deterministic",
      model: "deterministic-guide",
      question: cleanQuestion,
      answer: fallback.answer,
      citations: fallback.citations,
      gaps: showcase.openGaps,
      disclaimer: showcase.disclaimer,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const endpoint = providerEndpoint(resolved.baseUrl);
    const systemPrompt = `你是真验 TruthPass 的黄精专属实证导购助手，面向普通消费者与非技术领导，说话简洁、温暖、大白话，绝不讲技术黑话。
严格遵守三条铁律：
1. 只能依据下面提供的已核验事实作答，绝不编造任何检测数值、商家承诺或真实认证；
2. 绝不宣称治病、疗效、补肾壮阳、降三高或替代药物；
3. 必须坦诚说明本页为演示样板（demo/synthetic）以及尚未接入真实化验单的缺口。

已核验事实：
- 商品：${showcase.product.name}（批次 ${showcase.product.batchId}）
- 配料：${showcase.product.ingredients}
- 过程核验：${showcase.validation.status}，9 轮蒸制 + 9 轮晾晒连续闭合，100kg 鲜品出 24.2kg 成品（约 4.1:1），历时 18 天
- 透明缺口：${showcase.openGaps.join("；")}`;

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${resolved.apiKey}`,
      },
      body: JSON.stringify({
        model: resolved.model,
        temperature: 0.2,
        max_tokens: 420,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: cleanQuestion },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text || /(包治|根治|降血糖|抗癌|替代药物|已获国家认证)/.test(text)) {
      throw new Error("unsafe_or_empty_model_output");
    }

    return {
      schemaVersion: "truthpass.huangjing.showcase.ask.v1",
      traceId,
      batchId: showcase.product.batchId,
      dataMode: "demo/synthetic",
      answerMode: "model_assisted",
      provider: resolved.provider,
      model: resolved.model,
      question: cleanQuestion,
      answer: text,
      citations: fallback.citations,
      gaps: showcase.openGaps,
      disclaimer: showcase.disclaimer,
    };
  } catch {
    return {
      schemaVersion: "truthpass.huangjing.showcase.ask.v1",
      traceId,
      batchId: showcase.product.batchId,
      dataMode: "demo/synthetic",
      answerMode: "deterministic_guide",
      provider: resolved.provider,
      model: resolved.model,
      question: cleanQuestion,
      answer: fallback.answer,
      citations: fallback.citations,
      gaps: showcase.openGaps,
      disclaimer: showcase.disclaimer,
    };
  } finally {
    clearTimeout(timer);
  }
}
