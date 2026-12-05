import { useEffect, useState, type FormEvent } from "react";

interface HuangjingCycleSummary {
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

interface AntiFraudCheckItem {
  code: string;
  dimension: string;
  status: "passed" | "warning" | "flagged";
  title: string;
  detail: string;
}

interface HuangjingShowcasePayload {
  dataMode: "demo/synthetic";
  product: {
    batchId: string;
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
  validation: {
    status: "process_recorded" | "review_required" | "process_not_verified";
    steamingCycles: number[];
    dryingCycles: number[];
    acceptedEventIds: string[];
    evidenceIds: string[];
  };
  antiFraudAudit?: {
    overallStatus: "cross_checked" | "review_required" | "alert_triggered";
    maxSealUnits: number | null;
    checks: AntiFraudCheckItem[];
    summary: string;
  };
  summaryMetrics: {
    steamingCycles: number;
    dryingCycles: number;
    initialFreshWeightKg: number;
    finalDryWeightKg: number;
    yieldRatioText: string;
    totalDays: number;
    maxSealUnits?: number;
  };
  cycles: HuangjingCycleSummary[];
  verifiedFacts: string[];
  openGaps: string[];
  suggestedQuestions: string[];
  disclaimer: string;
}

interface AskReply {
  traceId: string;
  answerMode: "model_assisted" | "deterministic_guide";
  question: string;
  answer: string;
  citations: string[];
}

export function HuangjingShowcasePage() {
  const [data, setData] = useState<HuangjingShowcasePayload | null>(null);
  const [activeCycle, setActiveCycle] = useState<number>(9);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [messages, setMessages] = useState<AskReply[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [liveChallenge, setLiveChallenge] = useState<{ code: string; instruction: string; expiresAt: string } | null>(null);
  const [issuingChallenge, setIssuingChallenge] = useState(false);

  const handleIssueChallenge = async () => {
    setIssuingChallenge(true);
    try {
      const res = await fetch("/api/standards/huangjing/challenge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchId: data?.product.batchId ?? "HJ-2026-001", cycle: activeCycle }),
      });
      if (res.ok) {
        const chg = (await res.json()) as { code: string; instruction: string; expiresAt: string };
        setLiveChallenge(chg);
      }
    } catch {
      setErrorMsg("随机暗号签发失败，请稍后重试");
    } finally {
      setIssuingChallenge(false);
    }
  };

  useEffect(() => {
    void fetch("/api/standards/huangjing/showcase")
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: HuangjingShowcasePayload | null) => {
        if (payload) setData(payload);
      })
      .catch(() => setErrorMsg("档案数据加载失败，请确认服务已启动"));
  }, []);

  const askGuide = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || asking) return;
    setAsking(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/standards/huangjing/showcase/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: clean }),
      });
      const reply = (await res.json()) as AskReply & { error?: string; note?: string };
      if (!res.ok) {
        setErrorMsg(reply.note || reply.error || "提问失败，请稍后重试");
        return;
      }
      setMessages((prev) => [reply, ...prev]);
      setQuestion("");
    } catch {
      setErrorMsg("网络连接失败，请稍后再试");
    } finally {
      setAsking(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void askGuide(question);
  };

  const selectedCycle = data?.cycles.find((c) => c.cycle === activeCycle) ?? data?.cycles[data.cycles.length - 1];

  return (
    <div className="hjs-page">
      <header className="hjs-header">
        <div className="hjs-header-inner">
          <a href="/huangjing/showcase" className="hjs-brand">
            <img src="/assets/brand-mark.svg" alt="" width={24} height={24} />
            <span>真验好黄精 · 源头档案样板</span>
          </a>
          <nav className="hjs-nav">
            <a href="/huangjing" className="hjs-nav-link">买前避坑查验</a>
            <a href="/" className="hjs-nav-link subtle">返回主站</a>
          </nav>
        </div>
      </header>

      <main className="hjs-main">
        <section className="hjs-hero">
          <div className="hjs-hero-copy">
            <span className="hjs-demo-tag">演示样板 · DEMO / SYNTHETIC</span>
            <h1>{data?.product.name ?? "山野九制多花黄精切片（示范样板）"}</h1>
            <p className="hjs-hero-sub">
              这是源头好厂接入真验后，消费者扫码看到的真实档案形态：九轮蒸晒步步留痕、透明标出待检缺口，并配备 24 小时实证导购助手。
            </p>

            {data && (
              <div className="hjs-stats">
                <div>
                  <span>过程核验</span>
                  <strong className="ok">9 轮蒸晒闭合</strong>
                </div>
                <div>
                  <span>折干实录</span>
                  <strong>{data.summaryMetrics.initialFreshWeightKg}kg → {data.summaryMetrics.finalDryWeightKg}kg</strong>
                </div>
                <div>
                  <span>炮制周期</span>
                  <strong>{data.summaryMetrics.totalDays} 天</strong>
                </div>
                <div>
                  <span>配料登记</span>
                  <strong>纯黄精 0 添加糖</strong>
                </div>
              </div>
            )}
          </div>

          <figure className="hjs-hero-photo">
            <img src="/assets/huangjing-macro.jpg" alt="九蒸九晒黄精微距切片" />
            <figcaption>批次号 {data?.product.batchId ?? "HJ-2026-001"} · {data?.product.origin ?? "示范产区"}</figcaption>
          </figure>
        </section>

        {data && (
          <section className="hjs-section">
            <div className="hjs-section-head">
              <h2>九蒸九晒过程留痕</h2>
              <p>点击任意一轮，查看当轮入出料失重、时长、责任人与存档编号（由确定性核验器实时校验）</p>
            </div>

            <div className="hjs-spectrum" role="tablist" aria-label="九蒸九晒九轮过程">
              {data.cycles.map((c) => (
                <button
                  key={c.cycle}
                  type="button"
                  role="tab"
                  aria-selected={c.cycle === activeCycle}
                  className={`hjs-swatch${c.cycle === activeCycle ? " active" : ""}`}
                  style={{ borderTopColor: c.colorHex }}
                  onClick={() => setActiveCycle(c.cycle)}
                >
                  <span className="hjs-swatch-dot" style={{ background: c.colorHex }} />
                  <strong>第 {c.cycle} 轮</strong>
                  <small>{c.stageLabel}</small>
                  <em>{c.outputWeightKg} kg</em>
                </button>
              ))}
            </div>

            {selectedCycle && (
              <div className="hjs-cycle-detail">
                <div>
                  <span className="hjs-detail-label">第 {selectedCycle.cycle} 轮 · {selectedCycle.stageLabel}</span>
                  <p className="hjs-detail-note">{selectedCycle.note}</p>
                </div>
                <div className="hjs-detail-meta">
                  <div><span>本轮失重</span><strong>{selectedCycle.inputWeightKg} kg → {selectedCycle.outputWeightKg} kg</strong></div>
                  <div><span>蒸制 / 日晒</span><strong>{selectedCycle.steamDurationHours}h / {selectedCycle.dryDurationHours}h</strong></div>
                  <div><span>现场随机暗号</span><code>{selectedCycle.liveChallengeCode}</code></div>
                  <div><span>产区气象核对</span><strong>{selectedCycle.weatherLabel}</strong></div>
                  <div><span>责任人</span><strong>{selectedCycle.operatorId}</strong></div>
                  <div><span>事件编号</span><code>{selectedCycle.dryingEventId}</code></div>
                </div>
              </div>
            )}
          </section>
        )}

        {data?.antiFraudAudit && (
          <section className="hjs-section hjs-audit-section">
            <div className="hjs-audit-head">
              <div className="hjs-section-head">
                <h2>Agent 防摆拍与防调包交叉审计</h2>
                <p>手机拍图本身测不出化学成分，但四重交叉核验能把造假成本抬高到比老实做真货还贵</p>
              </div>
              <button
                type="button"
                className="hjs-challenge-btn"
                disabled={issuingChallenge}
                onClick={() => void handleIssueChallenge()}
              >
                {issuingChallenge ? "正在签发..." : `模拟签发第 ${activeCycle} 轮现场暗号`}
              </button>
            </div>

            {liveChallenge && (
              <div className="hjs-live-challenge">
                <strong>实时随机暗号：{liveChallenge.code}</strong>
                <span>{liveChallenge.instruction}</span>
              </div>
            )}

            <div className="hjs-audit-grid">
              {data.antiFraudAudit.checks.map((item) => (
                <div key={item.code} className={`hjs-audit-card ${item.status}`}>
                  <div className="hjs-audit-top">
                    <strong>{item.title}</strong>
                    <em>{item.status === "passed" ? "已核验" : item.status === "warning" ? "待观察" : "告警"}</em>
                  </div>
                  <p>{item.detail}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="hjs-section hjs-agent-section">
          <div className="hjs-agent-col">
            <div className="hjs-section-head">
              <h2>问问这批黄精的专属导购 Agent</h2>
              <p>只按已登记的过程记录与合规红线回答，绝不编造化验数据、绝不宣称治病疗效</p>
            </div>

            <div className="hjs-prompts">
              {(data?.suggestedQuestions ?? []).map((q) => (
                <button
                  key={q}
                  type="button"
                  className="hjs-prompt-btn"
                  disabled={asking}
                  onClick={() => void askGuide(q)}
                >
                  {q}
                </button>
              ))}
            </div>

            <form className="hjs-ask-form" onSubmit={handleSubmit}>
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="输入你想问的问题，例如：适合控糖父母吗 / 有没有测二氧化硫？"
              />
              <button type="submit" disabled={asking || !question.trim()}>
                {asking ? "正在核对记录..." : "直接问"}
              </button>
            </form>

            {errorMsg && <div className="hjs-error" role="alert">{errorMsg}</div>}

            <div className="hjs-replies" aria-live="polite">
              {messages.map((m) => (
                <article key={m.traceId} className="hjs-reply">
                  <div className="hjs-reply-q">问：{m.question}</div>
                  <div className="hjs-reply-a">{m.answer}</div>
                  <div className="hjs-reply-cites">
                    <span>核对依据：</span>
                    {m.citations.map((c) => (
                      <em key={c}>{c}</em>
                    ))}
                    <code>{m.traceId}</code>
                  </div>
                </article>
              ))}
            </div>
          </div>

          {data && (
            <aside className="hjs-boundary-col">
              <div className="hjs-panel">
                <h3>当前已核验事实</h3>
                <ul>
                  {data.verifiedFacts.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="hjs-panel warn">
                <h3>坦诚展示的待补缺口</h3>
                <ul>
                  {data.openGaps.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
              <p className="hjs-disclaimer">{data.disclaimer}</p>
            </aside>
          )}
        </section>
      </main>
    </div>
  );
}
