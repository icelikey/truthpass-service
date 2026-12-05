/**
 * Deterministic L1 consumer screening rules for Huangjing (Polygonatum) products.
 *
 * This module performs price-to-shrinkage sanity checks, ingredient/standard
 * classification, physical anomaly screening, and persona suitability guidance.
 * It NEVER substitutes for laboratory testing and NEVER makes medical/efficacy claims.
 */

export const HUANGJING_CONSUMER_EVAL_SCHEMA = "truthpass.huangjing.consumer-eval.v1" as const;

export type HuangjingPersona = "general" | "elderly_gift" | "sugar_control" | "daily_tea";
export type HuangjingCutSection =
  | "unknown"
  | "oily_soft_black"
  | "outer_black_inner_white"
  | "dry_brittle"
  | "surface_powder";
export type HuangjingWaterColor = "unknown" | "amber_clear" | "ink_black_bleeding" | "cloudy_sediment";

export interface HuangjingListingInput {
  productTitle?: string;
  priceCny?: number;
  netWeightGrams?: number;
  claimsNineSteamNineDry?: boolean;
  ingredientsText?: string;
  standardCode?: string;
  originText?: string;
  marketingText?: string;
  persona?: HuangjingPersona;
  cutSection?: HuangjingCutSection;
  waterColor?: HuangjingWaterColor;
  tasteNotes?: string;
  hasLabReport?: boolean;
  imageAttached?: boolean;
}

export interface HuangjingFinding {
  code: string;
  severity: "high" | "medium" | "info";
  title: string;
  detail: string;
}

export interface HuangjingConsumerEvalResult {
  schemaVersion: typeof HUANGJING_CONSUMER_EVAL_SCHEMA;
  trustLevel: "L1_SNAPSHOT_SCREENING";
  riskLevel: "high" | "medium" | "low_with_gaps";
  pricePer500g: number | null;
  summary: string;
  personaAdvice: string;
  findings: HuangjingFinding[];
  gaps: string[];
  questionsForMerchant: string[];
  disclaimer: string;
}

const SUGAR_ADDITIVE_PATTERN =
  /(麦芽糖|白砂糖|冰糖|黑糖|红糖|蜂蜜|葡萄糖|果葡糖浆|饴糖|焦糖色|山梨糖醇|食用香精|防腐剂)/g;
const BULKING_PATTERN = /(黑芝麻|黑豆|黑米|麦芽糊精)/g;
const CANDY_STANDARD_PATTERN = /(压片糖果|糕点|糖果|SB\/T\s*10018|GB\s*17399|GB\/T\s*20977)/i;
const ENTERPRISE_STANDARD_PATTERN = /\bQ\/[A-Za-z0-9._-]+/i;
const MARKETING_OVERCLAIM_PATTERN =
  /(包治|根治|降三高|降血糖|抗癌|壮阳神效|替代药物|药效翻倍)/g;
const THROAT_IRRITATION_PATTERN = /(麻喉|刺喉|锁喉)/;
const SPOILAGE_SULFUR_PATTERN = /(酸腐|霉味|刺鼻|硫磺|发霉)/;
const NEGATED_TASTE_PATTERN =
  /(?:无明显|没有|未见|未闻到|不算|并不|无|不|没)(?:任何)?(?:明显)?(?:麻喉|刺喉|锁喉|酸腐|霉味|刺鼻|硫磺|发霉)/g;

function cleanText(value: string | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

function uniqueMatches(text: string, pattern: RegExp): string[] {
  const matches = text.match(pattern);
  return matches ? [...new Set(matches)] : [];
}

function computePricePer500g(priceCny?: number, netWeightGrams?: number): number | null {
  if (
    typeof priceCny !== "number"
    || typeof netWeightGrams !== "number"
    || !Number.isFinite(priceCny)
    || !Number.isFinite(netWeightGrams)
    || priceCny <= 0
    || netWeightGrams <= 0
  ) {
    return null;
  }
  return Number(((priceCny / netWeightGrams) * 500).toFixed(2));
}

function buildPersonaAdvice(
  persona: HuangjingPersona,
  hasSugarRisk: boolean,
  riskLevel: HuangjingConsumerEvalResult["riskLevel"],
): string {
  if (persona === "sugar_control") {
    if (hasSugarRisk) {
      return "控糖人群风险较高：检测到疑似外源糖/蜂蜜/糖浆成分，建议直接排除或改选纯黄精无添加品类，并向商家确认全配料明细。";
    }
    return "控糖人群提示：当前图文未见明确添加糖标注，但九蒸九晒过程自带麦芽糖感或隐性调甜仍需确认；建议下单前要求商家书面确认“0添加糖/蜂蜜/糖浆”。";
  }
  if (persona === "elderly_gift") {
    if (riskLevel === "high") {
      return "给父母/长辈购买提示：当前存在高风险信号，不建议直接作为长辈礼品下单。长辈对糖分、炮制不透（麻喉）及二氧化硫残留更敏感，建议优先选择配料干净且可提供近期检测单的批次。";
    }
    return "给父母/长辈购买提示：重点核对两点——是否额外加糖（不少长辈需控糖）以及是否有近期二氧化硫/重金属检测批次报告；首次少量试吃无麻喉后再复购。";
  }
  if (persona === "daily_tea") {
    return "日常泡水/煮饮提示：泡水场景优先选纯黄精切片（非加糖芝麻丸），更耐泡且不易摄入多余糖分；泡水若迅速染成墨黑需警惕人工调色或焦糖色。";
  }
  if (riskLevel === "high") {
    return "通用选购提示：当前存在高风险疑点，建议先向客服核实或暂缓下单，避免为低成本工艺替代品支付溢价。";
  }
  return "通用选购提示：L1 初筛仅能排查价格悖论、配料表与明显表观异常，真伪与农残/重金属仍需依赖批次检测报告或实验室盲测。";
}

function buildSummary(
  riskLevel: HuangjingConsumerEvalResult["riskLevel"],
  findings: HuangjingFinding[],
  pricePer500g: number | null,
): string {
  const highCount = findings.filter((f) => f.severity === "high").length;
  const mediumCount = findings.filter((f) => f.severity === "medium").length;
  const priceTag = pricePer500g !== null ? `折合约 ¥${pricePer500g}/500g，` : "";

  if (riskLevel === "high") {
    return `高风险 · 谨慎下单：${priceTag}共触发 ${highCount} 项高风险与 ${mediumCount} 项中风险信号，存在明显的成本悖论、配料冲突或工艺/感官异常疑点。`;
  }
  if (riskLevel === "medium") {
    return `中风险 · 建议核实：${priceTag}触发 ${mediumCount} 项中风险提示（如配料/标准缺失或辅料占比较高），建议向客服索取批次依据后再决定。`;
  }
  return `L1 初筛无明显硬伤 · 仍有检测缺口：${priceTag}当前提供的图文与参数未触发红线规则，但 L1 无法替代实验室化验，仍存在物理与批次一致性缺口。`;
}

export function evaluateHuangjingListing(input: HuangjingListingInput): HuangjingConsumerEvalResult {
  const productTitle = cleanText(input.productTitle);
  const ingredientsText = cleanText(input.ingredientsText);
  const standardCode = cleanText(input.standardCode);
  const originText = cleanText(input.originText);
  const marketingText = cleanText(input.marketingText);
  const tasteNotes = cleanText(input.tasteNotes);
  const persona: HuangjingPersona = input.persona ?? "general";
  const cutSection: HuangjingCutSection = input.cutSection ?? "unknown";
  const waterColor: HuangjingWaterColor = input.waterColor ?? "unknown";

  const findings: HuangjingFinding[] = [];
  const gaps: string[] = [];
  const questions: string[] = [];

  const pricePer500g = computePricePer500g(input.priceCny, input.netWeightGrams);
  const combinedTitleMarketing = `${productTitle} ${marketingText}`.trim();
  const claimsNineCycle =
    input.claimsNineSteamNineDry !== false || /九蒸九[晒制]/.test(combinedTitleMarketing);

  // 1. Price-to-shrinkage cost paradox
  if (claimsNineCycle) {
    if (pricePer500g !== null) {
      if (pricePer500g < 100) {
        findings.push({
          code: "COST_PARADOX_CRITICAL",
          severity: "high",
          title: "价格低于“九蒸九晒”物理成本红线",
          detail: `折合单价 ¥${pricePer500g}/500g。真实九蒸九晒鲜品折干率通常约 8–10 斤出 1 斤干品，叠加人工与周期损耗，低于 ¥100/500g 极易为少蒸快烘、掺糖增重或普通干片冒充。`,
        });
        questions.push("这款黄精折合每斤不到 100 元，请问鲜品折干比例是多少、具体蒸晒了几天，能否提供连续过程记录？");
      } else if (pricePer500g < 160) {
        findings.push({
          code: "COST_PARADOX_WARN",
          severity: "medium",
          title: "价格处于“九蒸九晒”成本临界区间",
          detail: `折合单价 ¥${pricePer500g}/500g，处于合理成本下沿，需重点核实是否存在拼配辅料（如黑芝麻/蜂蜜）拉低黄精纯度，或缩短蒸晒轮次。`,
        });
        questions.push("请确认产品中纯黄精实际占比是多少，以及是否经过完整九轮蒸制与自然晾晒？");
      } else {
        findings.push({
          code: "COST_RANGE_PLAUSIBLE",
          severity: "info",
          title: "折合单价符合传统炮制成本区间",
          detail: `折合单价 ¥${pricePer500g}/500g，未低于传统九蒸九晒基础折损成本；但高价本身不代表一定真材实料，仍需核对配料与检测依据。`,
        });
      }
    } else {
      gaps.push("未提供完整售价与净含量，无法核算每 500g 折损成本区间。");
    }
  }

  // 2. Ingredients & sugar/additives
  const ingredientScanSource = ingredientsText || productTitle;
  const sugarMatches = uniqueMatches(ingredientScanSource, SUGAR_ADDITIVE_PATTERN);
  const bulkingMatches = uniqueMatches(ingredientScanSource, BULKING_PATTERN);
  let hasSugarRisk = false;

  if (sugarMatches.length > 0) {
    hasSugarRisk = true;
    if (persona === "sugar_control" || persona === "elderly_gift") {
      findings.push({
        code: "ADDED_SUGAR_PERSONA_CONFLICT",
        severity: "high",
        title: "含外源糖/调色/添加剂，与当前人群冲突",
        detail: `识别到成分：${sugarMatches.join("、")}。针对控糖或送长辈场景风险较高，且外源糖会显著增加克重、掩盖黄精原本成色与口感。`,
      });
    } else {
      findings.push({
        code: "ADDED_SUGAR_OR_SYRUP",
        severity: "medium",
        title: "检测到外源糖、蜂蜜或调色/食品添加剂",
        detail: `识别到成分：${sugarMatches.join("、")}。加糖/饴糖/焦糖色常用于增甜增重或伪造油润黑亮外观，购买时请折算纯黄精实际单价。`,
      });
    }
    questions.push(`配料中涉及“${sugarMatches.join("、")}”，请问纯黄精实际含量占比是多少？是否有无糖纯黄精版本？`);
  }

  if (bulkingMatches.length > 0) {
    findings.push({
      code: "BULKING_INGREDIENTS_PRESENT",
      severity: "medium",
      title: "含有谷物/豆类填充料（非纯黄精）",
      detail: `识别到辅料：${bulkingMatches.join("、")}。黑芝麻、黑豆等常作为黄精丸主要基料，若未标明黄精具体添加比例，可能出现“整瓶主要是芝麻糖”的情况。`,
    });
    if (!sugarMatches.length) {
      questions.push(`产品含有 ${bulkingMatches.join("、")}，请问黄精在整瓶配料中的具体百分比是多少？`);
    }
  }

  if (!ingredientsText) {
    findings.push({
      code: "MISSING_INGREDIENTS",
      severity: "medium",
      title: "未提供完整配料表",
      detail: "缺少包装背面的真实配料表文字，无法排查是否隐性添加了麦芽糖浆、蜂蜜、黑芝麻或食品添加剂。",
    });
    gaps.push("缺少商品包装实拍配料表。");
    questions.push("请发一张商品外包装背面“配料表与营养成分表”的清晰实拍图，不要只发宣传文案。");
  } else if (sugarMatches.length === 0 && bulkingMatches.length === 0) {
    findings.push({
      code: "CLEAN_INGREDIENTS_CLAIMED",
      severity: "info",
      title: "配料表未见常见添加糖与填充辅料",
      detail: `当前登记配料为“${ingredientsText}”，未包含常见外源糖或谷物填充料；但仍需确认实际发货品是否与标注一致。`,
    });
  }

  // 3. Execution standard & category
  const standardScanSource = `${standardCode} ${productTitle}`.trim();
  if (CANDY_STANDARD_PATTERN.test(standardScanSource)) {
    findings.push({
      code: "FOOD_CANDY_STANDARD",
      severity: "medium",
      title: "执行标准属于普通食品/糖果/糕点类",
      detail: `识别到“${standardCode || "糖果/糕点类目"}”。按糖果或糕点标准生产允许大量使用糖浆、麦芽糊精和辅料，与传统中药饮片/药典炮制标准在原料纯度和质控要求上不同。`,
    });
    questions.push("该商品按糖果/普通食品标准生产，请问是否能提供主料黄精的品种（如鸡头黄精/滇黄精/多花黄精）及含量占比证明？");
  } else if (ENTERPRISE_STANDARD_PATTERN.test(standardCode)) {
    findings.push({
      code: "ENTERPRISE_STANDARD_ONLY",
      severity: "info",
      title: "采用企业标准（Q/ 开头）",
      detail: `执行标准为 ${standardCode}。企业标准合法合规，但具体黄精投料比与工艺要求由企业自定，公开详情页往往看不到具体门槛。`,
    });
  } else if (!standardCode) {
    findings.push({
      code: "MISSING_STANDARD_CODE",
      severity: "medium",
      title: "未填写/未识别产品执行标准号",
      detail: "无法确认该产品按中药饮片规范、代用茶还是糖果糕点企业标准生产，合规与纯度边界不清晰。",
    });
    gaps.push("缺少产品包装上的执行标准号与生产许可证编号（SC）。");
  } else {
    findings.push({
      code: "STANDARD_CODE_PROVIDED",
      severity: "info",
      title: "已提供执行标准信息",
      detail: `已登记标准：${standardCode}。建议核对包装实物标号与该批次检验报告标准是否一致。`,
    });
  }

  // 4. Physical / visual / taste anomalies
  if (cutSection === "outer_black_inner_white") {
    findings.push({
      code: "CUT_SECTION_OUTER_BLACK_INNER_WHITE",
      severity: "high",
      title: "切面“外黑内白”：疑似表面染色或未蒸透",
      detail: "真九蒸九晒黄精经反复蒸晒后通常内外呈均匀深褐至乌黑、质地油润；外黑内白常见于表面染焦糖色/黑豆汁或仅短时轻蒸。",
    });
    questions.push("实物掰开呈外黑内白，疑似未蒸透或表面上色，请问能否解释工艺并支持退换或提供该批次炮制记录？");
  } else if (cutSection === "dry_brittle") {
    findings.push({
      code: "CUT_SECTION_DRY_BRITTLE",
      severity: "medium",
      title: "切面偏干硬发脆，与传统软糯油润特征不符",
      detail: "可能为高温快速烘干、蒸制轮次不足或老根木质化较重，建议留意食用后是否出现麻喉感。",
    });
  } else if (cutSection === "surface_powder") {
    findings.push({
      code: "CUT_SECTION_SURFACE_POWDER",
      severity: "medium",
      title: "表面可见明显浮粉/糖霜或异常结晶",
      detail: "需区分是裹黑芝麻粉/抗结剂，还是高糖熬制后返砂析糖；若伴随刺鼻气味需警惕变质或硫熏返潮。",
    });
  } else if (cutSection === "oily_soft_black") {
    findings.push({
      code: "CUT_SECTION_CONSISTENT_APPEARANCE",
      severity: "info",
      title: "切面外观符合常见黑润特征（非充分证明）",
      detail: "油润黑亮是九蒸九晒的常见外观，但加麦芽糖或焦糖色同样能做出类似卖相，视觉不能单独排除掺糖或染色。",
    });
  }

  if (waterColor === "ink_black_bleeding") {
    findings.push({
      code: "WATER_COLOR_BLEEDING",
      severity: "high",
      title: "泡水迅速浓黑/掉色：高疑染色或糖色溶出",
      detail: "正常蒸制黄精温水冲泡多呈浅琥珀至深茶汤色且逐渐析出；入水即刻浓黑如墨汁通常提示表面添加色素或大量焦糖色。",
    });
  } else if (waterColor === "cloudy_sediment") {
    findings.push({
      code: "WATER_COLOR_CLOUDY",
      severity: "medium",
      title: "泡水明显浑浊或有大量悬浮物",
      detail: "可能为表面裹粉、加工清洗不彻底或掺入其他淀粉类辅料。",
    });
  } else if (waterColor === "amber_clear") {
    findings.push({
      code: "WATER_COLOR_NORMAL",
      severity: "info",
      title: "泡水汤色呈清亮琥珀/茶色",
      detail: "汤色表现符合常规特征，未出现瞬间染黑掉色现象。",
    });
  }

  const effectiveTasteNotes = tasteNotes.replace(NEGATED_TASTE_PATTERN, "");

  if (THROAT_IRRITATION_PATTERN.test(effectiveTasteNotes)) {
    findings.push({
      code: "TASTE_THROAT_IRRITATION",
      severity: "high",
      title: "口感出现“麻喉/刺喉”：疑未蒸透，请立即停食",
      detail: "生黄精及蒸制不充分的黄精含有刺激性成分，入口后明显麻喉、锁喉说明炮制火候或轮次严重不足，不建议继续食用。",
    });
  }

  if (SPOILAGE_SULFUR_PATTERN.test(effectiveTasteNotes)) {
    findings.push({
      code: "TASTE_SPOILAGE_OR_SULFUR",
      severity: "high",
      title: "存在酸腐、霉味或刺鼻硫磺味：请立即停食",
      detail: "九蒸九晒制品含糖分和水分较高，若存储不当极易酸败霉变，部分劣质货会用硫磺熏蒸防霉；出现异味应立即停止食用并留证售后。",
    });
  }

  // 5. Marketing overclaim detection
  const overclaims = uniqueMatches(combinedTitleMarketing, MARKETING_OVERCLAIM_PATTERN);
  if (overclaims.length > 0) {
    findings.push({
      code: "MARKETING_OVERCLAIM",
      severity: "medium",
      title: "宣传文案含夸大或违规医疗暗示词汇",
      detail: `检测到违规或过度承诺用语：${overclaims.join("、")}。黄精属药食同源/食材品类，凡宣称“包治、降三高、替代药物”的营销通常风险较高。`,
    });
  }

  // 6. Risk aggregation (NEVER claim verified_authentic at L1)
  const hasHigh = findings.some((f) => f.severity === "high");
  const hasMedium = findings.some((f) => f.severity === "medium");
  const riskLevel: HuangjingConsumerEvalResult["riskLevel"] = hasHigh
    ? "high"
    : hasMedium
      ? "medium"
      : "low_with_gaps";

  // 7. Always populate physical/batch gaps & merchant questions
  if (!originText) {
    gaps.push("未明确标注原料产地（如九华山/新化/泰山/滇黄精等）及具体品种。");
  }
  if (!input.hasLabReport) {
    gaps.push("未提供对应批次的 CMA/第三方检测报告（二氧化硫残留、铅镉砷汞重金属、农残、黄精多糖与浸出物实测值）。");
    questions.push("能否提供当前售卖批次对应的第三方检验报告（重点看二氧化硫残留、重金属和多糖含量），报告批次号能否对上？");
  }
  gaps.push("L1 图文初筛无法防止“展示用样品、发货换普通批次”的货不对板问题，发货批次一致性尚无过程指纹或签封核验。");

  if (questions.length < 3) {
    questions.push("这款黄精的原料具体产地和品种是什么？是否保证与本次展示图属于同一批次出货？");
  }
  if (questions.length < 3) {
    questions.push("如收到后掰开发现外黑内白或泡水掉黑、入口麻喉，是否支持拆封退货？");
  }

  const dedupedQuestions = [...new Set(questions)].slice(0, 4);
  const personaAdvice = buildPersonaAdvice(persona, hasSugarRisk, riskLevel);
  const summary = buildSummary(riskLevel, findings, pricePer500g);

  return {
    schemaVersion: HUANGJING_CONSUMER_EVAL_SCHEMA,
    trustLevel: "L1_SNAPSHOT_SCREENING",
    riskLevel,
    pricePer500g,
    summary,
    personaAdvice,
    findings,
    gaps,
    questionsForMerchant: dedupedQuestions,
    disclaimer:
      "本结果仅为 L1 图文与确定性规则初筛（不代表商品已通过真实认证），无法替代 CMA 实验室化验，亦不构成任何医疗诊断、疗效承诺或个体用药建议。",
  };
}
