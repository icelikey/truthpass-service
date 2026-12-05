import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateHuangjingListing,
  HUANGJING_CONSUMER_EVAL_SCHEMA,
} from "../src/standards/huangjing-consumer-eval.js";

test("29.9元/500g 宣称九蒸九晒触发价格折损悖论高风险", () => {
  const result = evaluateHuangjingListing({
    productTitle: "直播间特惠九蒸九晒黄精丸 500g",
    priceCny: 29.9,
    netWeightGrams: 500,
    claimsNineSteamNineDry: true,
    ingredientsText: "黑芝麻、麦芽糖浆、黄精粉",
    standardCode: "SB/T 10018 压片糖果",
    persona: "general",
  });

  assert.equal(result.schemaVersion, HUANGJING_CONSUMER_EVAL_SCHEMA);
  assert.equal(result.trustLevel, "L1_SNAPSHOT_SCREENING");
  assert.equal(result.riskLevel, "high");
  assert.equal(result.pricePer500g, 29.9);
  assert.ok(result.findings.some((f) => f.code === "COST_PARADOX_CRITICAL" && f.severity === "high"));
  assert.ok(result.findings.some((f) => f.code === "FOOD_CANDY_STANDARD"));
  assert.ok(result.findings.some((f) => f.code === "BULKING_INGREDIENTS_PRESENT"));
});

test("120元/500g 宣称九蒸九晒触发临界价格警告", () => {
  const result = evaluateHuangjingListing({
    productTitle: "九蒸九晒纯黄精片",
    priceCny: 120,
    netWeightGrams: 500,
    claimsNineSteamNineDry: true,
    ingredientsText: "黄精",
    standardCode: "Q/HJ0001S",
  });

  assert.equal(result.pricePer500g, 120);
  assert.equal(result.riskLevel, "medium");
  assert.ok(result.findings.some((f) => f.code === "COST_PARADOX_WARN" && f.severity === "medium"));
  assert.ok(result.findings.some((f) => f.code === "ENTERPRISE_STANDARD_ONLY"));
});

test("控糖与送长辈人群遇到添加糖触发高风险冲突", () => {
  for (const persona of ["sugar_control", "elderly_gift"] as const) {
    const result = evaluateHuangjingListing({
      productTitle: "礼盒装九蒸九晒黄精果脯",
      priceCny: 198,
      netWeightGrams: 500,
      claimsNineSteamNineDry: true,
      ingredientsText: "黄精、蜂蜜、冰糖",
      standardCode: "Q/DEMO01",
      persona,
    });
    assert.equal(result.riskLevel, "high");
    assert.ok(result.findings.some((f) => f.code === "ADDED_SUGAR_PERSONA_CONFLICT" && f.severity === "high"));
  }
});

test("外黑内白、泡水掉黑、麻喉和硫磺异味均触发高风险预警", () => {
  const result = evaluateHuangjingListing({
    productTitle: "网购黄精片",
    priceCny: 180,
    netWeightGrams: 500,
    claimsNineSteamNineDry: true,
    ingredientsText: "黄精",
    standardCode: "中国药典参考",
    cutSection: "outer_black_inner_white",
    waterColor: "ink_black_bleeding",
    tasteNotes: "入口明显麻喉，闻起来有点硫磺刺鼻味",
  });

  assert.equal(result.riskLevel, "high");
  assert.ok(result.findings.some((f) => f.code === "CUT_SECTION_OUTER_BLACK_INNER_WHITE" && f.severity === "high"));
  assert.ok(result.findings.some((f) => f.code === "WATER_COLOR_BLEEDING" && f.severity === "high"));
  assert.ok(result.findings.some((f) => f.code === "TASTE_THROAT_IRRITATION" && f.severity === "high"));
  assert.ok(result.findings.some((f) => f.code === "TASTE_SPOILAGE_OR_SULFUR" && f.severity === "high"));
});

test("违规医疗夸大宣传会被标记为 MARKETING_OVERCLAIM", () => {
  const result = evaluateHuangjingListing({
    productTitle: "古法黄精片 包治亚健康 降血糖神效",
    priceCny: 260,
    netWeightGrams: 500,
    claimsNineSteamNineDry: true,
    ingredientsText: "黄精",
    standardCode: "药典炮制规范",
  });

  assert.equal(result.riskLevel, "medium");
  assert.ok(result.findings.some((f) => f.code === "MARKETING_OVERCLAIM" && f.severity === "medium"));
});

test("干净样本在 L1 仍只返回 low_with_gaps、透明缺口、必问话术与非医疗免责声明", () => {
  const result = evaluateHuangjingListing({
    productTitle: "新化多花黄精九蒸九晒无糖切片",
    priceCny: 198,
    netWeightGrams: 250,
    claimsNineSteamNineDry: true,
    ingredientsText: "多花黄精",
    standardCode: "中国药典炮制规范参考",
    originText: "湖南新化",
    persona: "sugar_control",
    cutSection: "oily_soft_black",
    waterColor: "amber_clear",
    tasteNotes: "微甜无麻喉",
  });

  assert.equal(result.riskLevel, "low_with_gaps");
  assert.equal(result.trustLevel, "L1_SNAPSHOT_SCREENING");
  assert.equal(result.pricePer500g, 396);
  assert.ok(result.gaps.length >= 2);
  assert.ok(result.questionsForMerchant.length >= 3);
  assert.match(result.disclaimer, /不构成任何医疗诊断|无法替代/);
});
