/**
 * OpenAPI 3.0.3 specification builder for the TruthPass Huangjing Agent plugin.
 *
 * Compatible with Coze.cn (扣子), Tencent Yuanqi (腾讯元器), Dify, and standard
 * OpenAPI tool importers. Keeps all screening rules, showcase facts, and anti-fraud
 * audits inside the TruthPass backend while external bot platforms act as thin shells.
 */

export const HUANGJING_OPENAPI_VERSION = "1.0.0" as const;

export function buildHuangjingAgentOpenApiSpec(serverOrigin: string = "https://your-domain.example.com") {
  const cleanOrigin = serverOrigin.replace(/\/+$/, "");

  return {
    openapi: "3.0.3",
    info: {
      title: "真验好黄精核验与源头导购插件（TruthPass Huangjing Agent）",
      version: HUANGJING_OPENAPI_VERSION,
      description:
        "面向普通消费者、源头黄精工厂与产区协会的公开核验插件：提供买前 30 秒黄精避坑初筛、九蒸九晒示范批次档案导购、现场随机暗号签发与防摆拍/防调包交叉审计。所有结论基于确定性规则与客观档案，不构成医疗诊断或疗效承诺，排名永不出售。",
    },
    servers: [
      {
        url: cleanOrigin,
        description: "TruthPass 真验黄精后端服务（部署后替换为你的已备案 HTTPS 域名）",
      },
    ],
    paths: {
      "/api/standards/huangjing/evaluate": {
        post: {
          operationId: "evaluateHuangjingListing",
          summary: "买前 30 秒黄精避坑初筛（L1）",
          description:
            "根据商品标题、价格、净重、是否宣称九蒸九晒、配料表、执行标准、切面/泡水/口感观察或商品截图，按确定性规则排查低价伪工艺、隐性加糖、糖果标准冒充、夸大疗效宣传，并给出针对控糖/送长辈/日常泡水人群的建议及追问客服话术。",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    productTitle: {
                      type: "string",
                      description: "商品名称或标题，例如：九华山古法九蒸九晒多花黄精片",
                    },
                    priceCny: {
                      type: "number",
                      description: "售价（人民币元），例如：59.9",
                    },
                    netWeightGrams: {
                      type: "number",
                      description: "净含量（克），例如：500",
                    },
                    claimsNineSteamNineDry: {
                      type: "boolean",
                      description: "商品是否宣称九蒸九晒工艺",
                    },
                    ingredientsText: {
                      type: "string",
                      description: "配料表原文，例如：黄精、黑芝麻、麦芽糖、蜂蜜",
                    },
                    standardCode: {
                      type: "string",
                      description: "产品执行标准号或品类，例如：SB/T 10018 或 Q/XXX 0001S",
                    },
                    originText: {
                      type: "string",
                      description: "宣称产地，例如：安徽池州九华山、湖南新化",
                    },
                    marketingText: {
                      type: "string",
                      description: "商品详情页或主播宣传语原文",
                    },
                    persona: {
                      type: "string",
                      enum: ["general", "elderly_gift", "sugar_control", "daily_tea"],
                      description: "食用人群：general（通用）、elderly_gift（买给父母长辈）、sugar_control（控糖人群）、daily_tea（日常泡水）",
                    },
                    cutSection: {
                      type: "string",
                      enum: ["unknown", "oily_soft_black", "outer_black_inner_white", "dry_brittle", "surface_powder"],
                      description: "掰开切面观察：oily_soft_black（黑润软糯）、outer_black_inner_white（外黑内白）、dry_brittle（干硬发脆）、surface_powder（表面挂粉）",
                    },
                    waterColor: {
                      type: "string",
                      enum: ["unknown", "amber_clear", "ink_black_bleeding", "cloudy_sediment"],
                      description: "泡水汤色观察：amber_clear（琥珀清亮）、ink_black_bleeding（迅速变墨黑疑似调色）、cloudy_sediment（浑浊沉淀）",
                    },
                    tasteNotes: {
                      type: "string",
                      description: "口感气味描述，例如：微甜无麻喉、明显麻喉刺嗓、酸腐刺鼻",
                    },
                    hasLabReport: {
                      type: "boolean",
                      description: "商家是否已出示近期同批次第三方检测报告",
                    },
                    imageDataUrl: {
                      type: "string",
                      description: "可选：商品或配料表截图的 Base64 Data URL（data:image/jpeg;base64,...）",
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "返回结构化 L1 排雷结论、风险点、待补证据缺口、给客服的追问清单与非医疗声明",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      schemaVersion: { type: "string" },
                      traceId: { type: "string" },
                      visionMode: { type: "string" },
                      evaluation: {
                        type: "object",
                        properties: {
                          trustLevel: { type: "string" },
                          riskLevel: { type: "string", enum: ["high", "medium", "low_with_gaps"] },
                          pricePer500g: { type: "number", nullable: true },
                          summary: { type: "string" },
                          personaAdvice: { type: "string" },
                          findings: {
                            type: "array",
                            items: {
                              type: "object",
                              properties: {
                                code: { type: "string" },
                                severity: { type: "string" },
                                title: { type: "string" },
                                detail: { type: "string" },
                              },
                            },
                          },
                          gaps: { type: "array", items: { type: "string" } },
                          questionsForMerchant: { type: "array", items: { type: "string" } },
                          disclaimer: { type: "string" },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/api/standards/huangjing/showcase": {
        get: {
          operationId: "getHuangjingShowcase",
          summary: "查看源头黄精示范批次完整档案",
          description:
            "获取示范批次 HJ-2026-001 的九蒸九晒 9 轮实时校验数据、鲜干失重比、防摆拍交叉审计状态、已验证事实清单与仍待补齐的公开缺口（标明 demo/synthetic 示范样例边界）。",
          responses: {
            "200": {
              description: "示范批次档案与实时校验结果",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      schemaVersion: { type: "string" },
                      dataMode: { type: "string" },
                      product: { type: "object" },
                      summaryMetrics: { type: "object" },
                      antiFraudAudit: { type: "object" },
                      verifiedFacts: { type: "array", items: { type: "string" } },
                      openGaps: { type: "array", items: { type: "string" } },
                      disclaimer: { type: "string" },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/api/standards/huangjing/showcase/ask": {
        post: {
          operationId: "askHuangjingShowcaseGuide",
          summary: "向源头示范批次专属导购提问",
          description:
            "针对示范批次的甜味来源、加糖与否、九蒸九晒证据、防摆拍防调包机制、检测缺口、长辈或控糖食用建议进行基于真实档案的答疑，不编造未实测数据。",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["question"],
                  properties: {
                    question: {
                      type: "string",
                      description: "用户的问题，例如：这批黄精加糖了吗？怎么防止商家摆拍和调包？",
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "带引用来源、诚实缺口与非医疗边界声明的导购答复",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      traceId: { type: "string" },
                      batchId: { type: "string" },
                      dataMode: { type: "string" },
                      answerMode: { type: "string" },
                      answer: { type: "string" },
                      citations: { type: "array", items: { type: "string" } },
                      gaps: { type: "array", items: { type: "string" } },
                      disclaimer: { type: "string" },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/api/standards/huangjing/challenge": {
        post: {
          operationId: "issueHuangjingChallenge",
          summary: "签发厂家现场随机暗号（防摆拍/防旧图）",
          description:
            "为指定批次和轮次（1-9 轮）签发 15 分钟内有效的随机现场暗号，供源头厂家手写贴在蒸笼或竹匾旁实拍回传，防止使用往年历史图或相册旧视频重放。",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    batchId: {
                      type: "string",
                      description: "批次编号，例如：HJ-2026-001",
                    },
                    cycle: {
                      type: "integer",
                      minimum: 1,
                      maximum: 9,
                      description: "蒸晒轮次（1 到 9）",
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "返回随机暗号、有效期与现场拍摄指令",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      challengeId: { type: "string" },
                      batchId: { type: "string" },
                      cycle: { type: "integer" },
                      code: { type: "string" },
                      issuedAt: { type: "string" },
                      expiresAt: { type: "string" },
                      ttlMinutes: { type: "integer" },
                      instruction: { type: "string" },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/api/standards/huangjing/anti-fraud/audit": {
        post: {
          operationId: "auditHuangjingAntiFraud",
          summary: "执行防摆拍与防调包四重交叉审计",
          description:
            "对批次提交的随机暗号窗口、室外翻晒与产区天气一致性、成品折干重量对应的最大防伪码发码上限、单码跨城异常复扫与买家异常体感反馈执行交叉核验，输出 cross_checked / review_required / alert_triggered。",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["batchId"],
                  properties: {
                    batchId: { type: "string", description: "批次编号，例如：HJ-2026-001" },
                    challengeIssuedAt: { type: "string", description: "暗号签发 ISO 时间" },
                    challengeExpiresAt: { type: "string", description: "暗号过期 ISO 时间" },
                    submittedAt: { type: "string", description: "厂家实际提交 ISO 时间" },
                    challengeCodeExpected: { type: "string", description: "服务端签发的暗号，例如 HJ-05-418" },
                    challengeCodeObserved: { type: "string", description: "现场实拍识别到的暗号" },
                    dryingMode: {
                      type: "string",
                      enum: ["outdoor_sun", "indoor_controlled"],
                      description: "干燥方式：outdoor_sun（室外日晒）、indoor_controlled（室内控温烘房）",
                    },
                    originWeather: {
                      type: "string",
                      enum: ["sunny", "partly_cloudy", "overcast", "rainy", "heavy_rain"],
                      description: "第三方气象记录的当天产区天气",
                    },
                    finalDryWeightKg: { type: "number", description: "本批次最终折干总重（公斤）" },
                    unitNetWeightGrams: { type: "number", description: "单盒/单瓶净重（克）" },
                    issuedSealCount: { type: "integer", description: "申请或已签发的唯一防伪封签枚数" },
                    sealTotalScans: { type: "integer", description: "单枚防伪码累计扫码次数" },
                    sealDistinctCities: { type: "integer", description: "单枚防伪码被扫描的独立城市数" },
                    crowdNegativeReports: { type: "integer", description: "同批次买家麻喉/发黏/异味异常反馈人数" },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "返回多维度交叉审计结果与异常告警明细",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      schemaVersion: { type: "string" },
                      batchId: { type: "string" },
                      overallStatus: {
                        type: "string",
                        enum: ["cross_checked", "review_required", "alert_triggered"],
                      },
                      maxSealUnits: { type: "integer", nullable: true },
                      checks: { type: "array", items: { type: "object" } },
                      summary: { type: "string" },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  };
}
