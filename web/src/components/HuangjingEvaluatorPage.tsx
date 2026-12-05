import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";

type HuangjingPersona = "general" | "elderly_gift" | "sugar_control" | "daily_tea";
type HuangjingCutSection =
  | "unknown"
  | "oily_soft_black"
  | "outer_black_inner_white"
  | "dry_brittle"
  | "surface_powder";
type HuangjingWaterColor = "unknown" | "amber_clear" | "ink_black_bleeding" | "cloudy_sediment";

interface HuangjingFinding {
  code: string;
  severity: "high" | "medium" | "info";
  title: string;
  detail: string;
}

interface HuangjingConsumerEvalResult {
  schemaVersion: string;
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

interface EvaluateApiResponse {
  schemaVersion: string;
  traceId: string;
  visionMode: "model_extracted" | "fallback_manual" | "not_requested";
  visionNote: string;
  extracted: Record<string, unknown>;
  evaluation: HuangjingConsumerEvalResult;
  dataMode: string;
  writeBoundary: string;
}

interface BlindTestVoteItem {
  key: string;
  productTitle: string;
  brandOrShop: string;
  priceCny: number | null;
  votes: number;
  dataMode: "demo/synthetic" | "user_submitted";
  updatedAt: string;
  notes: string[];
}

interface FormState {
  productTitle: string;
  priceCny: string;
  netWeightGrams: string;
  claimsNineSteamNineDry: boolean;
  persona: HuangjingPersona;
  ingredientsText: string;
  standardCode: string;
  originText: string;
  cutSection: HuangjingCutSection;
  waterColor: HuangjingWaterColor;
  tasteNotes: string;
}

const EMPTY_FORM: FormState = {
  productTitle: "",
  priceCny: "",
  netWeightGrams: "",
  claimsNineSteamNineDry: true,
  persona: "elderly_gift",
  ingredientsText: "",
  standardCode: "",
  originText: "",
  cutSection: "unknown",
  waterColor: "unknown",
  tasteNotes: "",
};

const PRESETS: Array<{ id: string; label: string; tag: string; form: FormState }> = [
  {
    id: "low-price-pill",
    label: "29.9元/500g 直播间“九蒸九晒”黄精丸",
    tag: "高危示例",
    form: {
      productTitle: "直播间特惠九蒸九晒黑芝麻黄精丸 500g",
      priceCny: "29.9",
      netWeightGrams: "500",
      claimsNineSteamNineDry: true,
      persona: "elderly_gift",
      ingredientsText: "黑芝麻、麦芽糖浆、蜂蜜、黑豆、黄精粉、食用香精",
      standardCode: "SB/T 10018 压片糖果",
      originText: "",
      cutSection: "unknown",
      waterColor: "unknown",
      tasteNotes: "",
    },
  },
  {
    id: "clean-slice",
    label: "198元/250g 无糖手工片（配料仅黄精）",
    tag: "初筛温和",
    form: {
      productTitle: "新化多花黄精九蒸九晒无糖切片 250g",
      priceCny: "198",
      netWeightGrams: "250",
      claimsNineSteamNineDry: true,
      persona: "sugar_control",
      ingredientsText: "多花黄精",
      standardCode: "中国药典炮制规范参考",
      originText: "湖南新化",
      cutSection: "oily_soft_black",
      waterColor: "amber_clear",
      tasteNotes: "微甜回甘，无明显麻喉",
    },
  },
  {
    id: "physical-fail",
    label: "实物翻车：外黑内白 + 泡水浓黑 + 略麻喉",
    tag: "停食预警",
    form: {
      productTitle: "某网店九蒸九晒即食黄精片 250g",
      priceCny: "68",
      netWeightGrams: "250",
      claimsNineSteamNineDry: true,
      persona: "daily_tea",
      ingredientsText: "黄精、冰糖、焦糖色",
      standardCode: "",
      originText: "",
      cutSection: "outer_black_inner_white",
      waterColor: "ink_black_bleeding",
      tasteNotes: "嚼完喉咙发麻、略刺喉",
    },
  },
];

async function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("解析图片失败"));
      img.onload = () => {
        const maxDim = 1280;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("浏览器不支持画布压缩"));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = String(reader.result ?? "");
    };
    reader.readAsDataURL(file);
  });
}

function riskMeta(riskLevel: HuangjingConsumerEvalResult["riskLevel"]): {
  badge: string;
  className: string;
} {
  if (riskLevel === "high") return { badge: "高风险 · 谨慎下单", className: "hj-badge-high" };
  if (riskLevel === "medium") return { badge: "中风险 · 建议核实", className: "hj-badge-medium" };
  return { badge: "L1 初筛无明显硬伤 · 仍有检测缺口", className: "hj-badge-low" };
}

export function HuangjingEvaluatorPage() {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageName, setImageName] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<EvaluateApiResponse | null>(null);
  const [votes, setVotes] = useState<BlindTestVoteItem[]>([]);
  const [voting, setVoting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? null : prev)), 3000);
  };

  useEffect(() => {
    void fetch("/api/standards/huangjing/blind-test-votes")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { items?: BlindTestVoteItem[] } | null) => {
        if (data?.items) setVotes(data.items);
      })
      .catch(() => undefined);
  }, []);

  const handleImageChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file);
      setImageDataUrl(compressed);
      setImageName(file.name);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "图片压缩失败，请更换 jpg/png 图片");
    }
  };

  const runEvaluate = async (targetForm: FormState, targetImage: string | null) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const payload: Record<string, unknown> = {
        productTitle: targetForm.productTitle.trim() || undefined,
        priceCny: targetForm.priceCny.trim() ? Number(targetForm.priceCny) : undefined,
        netWeightGrams: targetForm.netWeightGrams.trim() ? Number(targetForm.netWeightGrams) : undefined,
        claimsNineSteamNineDry: targetForm.claimsNineSteamNineDry,
        persona: targetForm.persona,
        ingredientsText: targetForm.ingredientsText.trim() || undefined,
        standardCode: targetForm.standardCode.trim() || undefined,
        originText: targetForm.originText.trim() || undefined,
        cutSection: targetForm.cutSection,
        waterColor: targetForm.waterColor,
        tasteNotes: targetForm.tasteNotes.trim() || undefined,
        imageDataUrl: targetImage ?? undefined,
      };
      const res = await fetch("/api/standards/huangjing/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as EvaluateApiResponse & { error?: string; note?: string };
      if (!res.ok) {
        setErrorMsg(data.note || data.error || "测评请求失败，请检查输入");
        return;
      }
      setResult(data);
    } catch {
      setErrorMsg("网络连接失败，请确认服务已启动");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void runEvaluate(form, imageDataUrl);
  };

  const applyPreset = (presetForm: FormState) => {
    setForm(presetForm);
    setImageDataUrl(null);
    setImageName("");
    void runEvaluate(presetForm, null);
  };

  const copyText = async (text: string, okMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showNotice(okMsg);
    } catch {
      showNotice("浏览器限制剪贴板，请手动选中复制");
    }
  };

  const handleCopyQuestions = () => {
    if (!result) return;
    const text = [
      "下单前向客服确认这几个问题：",
      ...result.evaluation.questionsForMerchant.map((q, idx) => `${idx + 1}. ${q}`),
    ].join("\n");
    void copyText(text, "已复制客服追问话术");
  };

  const handleCopyCard = () => {
    if (!result) return;
    const ev = result.evaluation;
    const meta = riskMeta(ev.riskLevel);
    const lines = [
      `【黄精避坑诊断卡 · TruthPass L1 初筛】`,
      form.productTitle ? `商品：${form.productTitle}` : "",
      `结论：${meta.badge}${ev.pricePer500g !== null ? `（折合 ¥${ev.pricePer500g}/500g）` : ""}`,
      `摘要：${ev.summary}`,
      `主要发现：`,
      ...ev.findings.map((f) => `- [${f.severity === "high" ? "高危" : f.severity === "medium" ? "注意" : "参考"}] ${f.title}`),
      `人群建议：${ev.personaAdvice}`,
      `下单前必问客服：`,
      ...ev.questionsForMerchant.map((q, i) => `${i + 1}. ${q}`),
      `边界说明：${ev.disclaimer}`,
    ].filter(Boolean);
    void copyText(lines.join("\n"), "已复制诊断卡文本，可直接发群/小红书");
  };

  const handleVote = async (titleOverride?: string, priceOverride?: number | null) => {
    const productTitle = (titleOverride ?? form.productTitle).trim() || "未命名黄精商品";
    const priceCny =
      priceOverride !== undefined
        ? priceOverride
        : form.priceCny.trim() && Number.isFinite(Number(form.priceCny))
          ? Number(form.priceCny)
          : undefined;
    setVoting(true);
    try {
      const res = await fetch("/api/standards/huangjing/blind-test-vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productTitle,
          priceCny,
          note: result?.evaluation.riskLevel === "high" ? "L1 初筛高风险，希望实验室复核" : "申请加入匿名盲测",
        }),
      });
      const data = (await res.json()) as { items?: BlindTestVoteItem[]; item?: BlindTestVoteItem };
      if (res.ok && data.items) {
        setVotes(data.items);
        showNotice(`已投票支持盲测「${data.item?.productTitle ?? productTitle}」（当前 ${data.item?.votes ?? 1} 票）`);
      }
    } catch {
      showNotice("投票提交失败，请稍后重试");
    } finally {
      setVoting(false);
    }
  };

  return (
    <div className="hj-page">
      <header className="hj-header">
        <div className="hj-header-inner">
          <a href="/huangjing" className="hj-brand">
            <span className="hj-brand-dot" aria-hidden="true" />
            <strong>TruthPass · 黄精避坑测评</strong>
          </a>
          <div className="hj-header-links">
            <span className="hj-pill-neutral">L1 规则初筛 · 不卖排名</span>
            <a href="/huangjing/showcase" className="hj-back-link">源头档案样板</a>
            <a href="/" className="hj-back-link">返回主站</a>
          </div>
        </div>
      </header>

      <main className="hj-main">
        <section className="hj-hero">
          <p className="hj-kicker">反流量选品 · 30 秒确定性排雷</p>
          <h1>买黄精前先过一遍规则，别为“假九蒸九晒”交智商税</h1>
          <p className="hj-lead">
            上传商品截图、配料表或实物切面，结合<strong>折损成本红线、配料加糖识别、执行标准分级与实物异常特征</strong>，立即生成避坑诊断卡与客服追问话术。
          </p>

          <div className="hj-presets" aria-label="一键体验示例">
            <span className="hj-presets-label">一键试试：</span>
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="hj-preset-btn"
                onClick={() => applyPreset(preset.form)}
              >
                <em>{preset.tag}</em>
                <span>{preset.label}</span>
              </button>
            ))}
          </div>
        </section>

        <div className="hj-grid">
          <form className="hj-card hj-form" onSubmit={handleSubmit}>
            <div className="hj-card-head">
              <h2>1. 填入商品信息或上传截图</h2>
              <small>无需登录 · 不连钱包 · 数据仅用于本次初筛</small>
            </div>

            <div className="hj-upload-box">
              <label className="hj-upload-label" htmlFor="hj-image-input">
                <strong>上传商品截图 / 配料表 / 实物掰开切面图（可选）</strong>
                <span>支持 JPG / PNG / WebP，浏览器自动压缩至 1280px 以内</span>
              </label>
              <input
                id="hj-image-input"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleImageChange}
                className="hj-file-input"
              />
              {imageDataUrl && (
                <div className="hj-image-preview">
                  <img src={imageDataUrl} alt="已上传的黄精商品图" />
                  <div>
                    <span>{imageName || "已加载图片"}</span>
                    <button
                      type="button"
                      className="hj-link-btn"
                      onClick={() => {
                        setImageDataUrl(null);
                        setImageName("");
                      }}
                    >
                      移除图片
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="hj-field">
              <label htmlFor="hj-title">商品名称 / 链接标题</label>
              <input
                id="hj-title"
                type="text"
                placeholder="例如：某品牌九蒸九晒黑芝麻黄精丸 500g"
                value={form.productTitle}
                onChange={(e) => setForm({ ...form, productTitle: e.target.value })}
              />
            </div>

            <div className="hj-row-2">
              <div className="hj-field">
                <label htmlFor="hj-price">售价（元）</label>
                <input
                  id="hj-price"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="例如：198"
                  value={form.priceCny}
                  onChange={(e) => setForm({ ...form, priceCny: e.target.value })}
                />
              </div>
              <div className="hj-field">
                <label htmlFor="hj-weight">净含量（克）</label>
                <input
                  id="hj-weight"
                  type="number"
                  min="1"
                  step="1"
                  placeholder="例如：250 或 500"
                  value={form.netWeightGrams}
                  onChange={(e) => setForm({ ...form, netWeightGrams: e.target.value })}
                />
              </div>
            </div>

            <div className="hj-row-2">
              <div className="hj-field">
                <label htmlFor="hj-persona">购买人群 / 使用场景</label>
                <select
                  id="hj-persona"
                  value={form.persona}
                  onChange={(e) => setForm({ ...form, persona: e.target.value as HuangjingPersona })}
                >
                  <option value="elderly_gift">给父母 / 长辈送礼</option>
                  <option value="sugar_control">控糖 / 忌额外加糖人群</option>
                  <option value="daily_tea">日常泡水 / 煮茶自用</option>
                  <option value="general">通用自用</option>
                </select>
              </div>
              <div className="hj-field hj-checkbox-field">
                <label className="hj-checkbox">
                  <input
                    type="checkbox"
                    checked={form.claimsNineSteamNineDry}
                    onChange={(e) => setForm({ ...form, claimsNineSteamNineDry: e.target.checked })}
                  />
                  <span>商品宣称“九蒸九晒 / 九制”</span>
                </label>
              </div>
            </div>

            <div className="hj-field">
              <label htmlFor="hj-ingredients">配料表文字（强烈建议填写包装背面原字）</label>
              <textarea
                id="hj-ingredients"
                rows={2}
                placeholder="例如：多花黄精；或：黑芝麻、麦芽糖浆、蜂蜜、黄精"
                value={form.ingredientsText}
                onChange={(e) => setForm({ ...form, ingredientsText: e.target.value })}
              />
            </div>

            <div className="hj-row-2">
              <div className="hj-field">
                <label htmlFor="hj-standard">执行标准号（包装背面）</label>
                <input
                  id="hj-standard"
                  type="text"
                  placeholder="例如：SB/T 10018、Q/XXXX、药典规范"
                  value={form.standardCode}
                  onChange={(e) => setForm({ ...form, standardCode: e.target.value })}
                />
              </div>
              <div className="hj-field">
                <label htmlFor="hj-origin">标注原料产地（选填）</label>
                <input
                  id="hj-origin"
                  type="text"
                  placeholder="例如：湖南新化 / 九华山 / 云南"
                  value={form.originText}
                  onChange={(e) => setForm({ ...form, originText: e.target.value })}
                />
              </div>
            </div>

            <fieldset className="hj-fieldset">
              <legend>已收货实物自检（选填）</legend>
              <div className="hj-row-2">
                <div className="hj-field">
                  <label htmlFor="hj-cut">掰开切面观察</label>
                  <select
                    id="hj-cut"
                    value={form.cutSection}
                    onChange={(e) => setForm({ ...form, cutSection: e.target.value as HuangjingCutSection })}
                  >
                    <option value="unknown">暂未查看 / 未买</option>
                    <option value="oily_soft_black">内外黑润柔韧有油性</option>
                    <option value="outer_black_inner_white">外黑内白 / 夹生</option>
                    <option value="dry_brittle">干硬发脆 / 易碎</option>
                    <option value="surface_powder">表面浮粉 / 糖霜结晶</option>
                  </select>
                </div>
                <div className="hj-field">
                  <label htmlFor="hj-water">温水冲泡观察</label>
                  <select
                    id="hj-water"
                    value={form.waterColor}
                    onChange={(e) => setForm({ ...form, waterColor: e.target.value as HuangjingWaterColor })}
                  >
                    <option value="unknown">暂未冲泡</option>
                    <option value="amber_clear">浅琥珀 / 棕红清亮</option>
                    <option value="ink_black_bleeding">入水迅速浓黑 / 掉色</option>
                    <option value="cloudy_sediment">明显浑浊 / 悬浮渣多</option>
                  </select>
                </div>
              </div>
              <div className="hj-field">
                <label htmlFor="hj-taste">口感 / 气味备注</label>
                <input
                  id="hj-taste"
                  type="text"
                  placeholder="例如：略麻喉、刺鼻酸味、甜得发腻、微甜回甘"
                  value={form.tasteNotes}
                  onChange={(e) => setForm({ ...form, tasteNotes: e.target.value })}
                />
              </div>
            </fieldset>

            {errorMsg && <div className="hj-error" role="alert">{errorMsg}</div>}

            <div className="hj-form-actions">
              <button type="submit" className="hj-primary-btn" disabled={loading}>
                {loading ? "正在按规则排查..." : "生成黄精避坑诊断卡"}
              </button>
              <button
                type="button"
                className="hj-secondary-btn"
                onClick={() => {
                  setForm(EMPTY_FORM);
                  setImageDataUrl(null);
                  setImageName("");
                  setResult(null);
                  setErrorMsg(null);
                }}
              >
                重置
              </button>
            </div>
          </form>

          <section className="hj-result-col" aria-live="polite">
            {!result ? (
              <div className="hj-card hj-empty-card">
                <h2>2. 避坑诊断卡会在这里生成</h2>
                <p>我们不收商家推广费，也不会替商品“拍胸脯保真”。你将拿到：</p>
                <ul>
                  <li><strong>成本折损红线核验</strong>：一眼识别低于物理成本的“伪九蒸九晒”</li>
                  <li><strong>配料与人群冲突排查</strong>：揪出隐性麦芽糖、黑芝麻填充与糖果企标</li>
                  <li><strong>下单前问客服的 3 个必杀问题</strong>：一键复制直接发给商家</li>
                  <li><strong>诚实的 L1 物理缺口清单</strong>：明说图文测不出二氧化硫、重金属与多糖</li>
                </ul>
                <p className="hj-empty-hint">点击上方任意一个「一键试试」示例，即可马上预览诊断卡效果。</p>
              </div>
            ) : (
              <article className="hj-card hj-diagnosis-card">
                <div className="hj-diagnosis-top">
                  <span className={`hj-risk-badge ${riskMeta(result.evaluation.riskLevel).className}`}>
                    {riskMeta(result.evaluation.riskLevel).badge}
                  </span>
                  <span className="hj-trust-pill">L1 图文与规则初筛</span>
                </div>

                <div className="hj-metric-strip">
                  <div>
                    <span>折合每斤单价</span>
                    <strong>
                      {result.evaluation.pricePer500g !== null ? `¥${result.evaluation.pricePer500g} / 500g` : "未核算"}
                    </strong>
                  </div>
                  <div>
                    <span>触发信号</span>
                    <strong>{result.evaluation.findings.length} 项</strong>
                  </div>
                  <div>
                    <span>追踪编号</span>
                    <code>{result.traceId}</code>
                  </div>
                </div>

                <p className="hj-summary">{result.evaluation.summary}</p>

                {result.visionMode !== "not_requested" && (
                  <div className="hj-vision-note">
                    <strong>图片解析状态（{result.visionMode === "model_extracted" ? "视觉模型已抽取" : "规则回退"}）：</strong>
                    <span>{result.visionNote}</span>
                  </div>
                )}

                <div className="hj-section">
                  <h3>规则排雷明细</h3>
                  <ul className="hj-findings">
                    {result.evaluation.findings.map((finding) => (
                      <li key={finding.code} className={`hj-finding hj-finding-${finding.severity}`}>
                        <div className="hj-finding-head">
                          <em>{finding.severity === "high" ? "高危" : finding.severity === "medium" ? "注意" : "参考"}</em>
                          <strong>{finding.title}</strong>
                        </div>
                        <p>{finding.detail}</p>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="hj-section hj-persona-box">
                  <h3>针对当前人群的建议</h3>
                  <p>{result.evaluation.personaAdvice}</p>
                </div>

                <div className="hj-section hj-questions-box">
                  <div className="hj-section-head">
                    <h3>下单前问客服的必杀问题</h3>
                    <button type="button" className="hj-small-btn" onClick={handleCopyQuestions}>
                      一键复制话术
                    </button>
                  </div>
                  <ol>
                    {result.evaluation.questionsForMerchant.map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ol>
                </div>

                <div className="hj-section hj-gaps-box">
                  <h3>L1 无法验证的物理缺口（透明边界）</h3>
                  <ul>
                    {result.evaluation.gaps.map((gap) => (
                      <li key={gap}>{gap}</li>
                    ))}
                  </ul>
                </div>

                <div className="hj-card-actions">
                  <button type="button" className="hj-primary-btn" onClick={handleCopyCard}>
                    复制诊断卡文本（发群 / 小红书）
                  </button>
                  <button
                    type="button"
                    className="hj-outline-btn"
                    disabled={voting}
                    onClick={() => void handleVote()}
                  >
                    {voting ? "提交中..." : "投票送检（加入匿名盲测池）"}
                  </button>
                </div>

                <p className="hj-disclaimer">{result.evaluation.disclaimer}</p>
              </article>
            )}

            <section className="hj-card hj-votes-card">
              <div className="hj-card-head">
                <h2>下一批匿名盲测投票池</h2>
                <small>票数高的热门款，优先由平台匿名自购送 CMA 实验室测多糖与二氧化硫</small>
              </div>
              <ul className="hj-vote-list">
                {votes.slice(0, 8).map((item) => (
                  <li key={item.key} className="hj-vote-item">
                    <div>
                      <strong>{item.productTitle}</strong>
                      <small>
                        {item.brandOrShop}
                        {item.priceCny !== null ? ` · ¥${item.priceCny}` : ""}
                        {item.dataMode === "demo/synthetic" ? " · 演示初始样本" : " · 用户提名"}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="hj-vote-btn"
                      disabled={voting}
                      onClick={() => void handleVote(item.productTitle, item.priceCny)}
                    >
                      +1 顶上去（{item.votes}）
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </section>
        </div>
      </main>

      {notice && (
        <div className="hj-toast" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
