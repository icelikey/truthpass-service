# TruthPass 企业试点验收记录

验收时间 2026-12-25 UTC

验收目标是确认一个陌生企业能否完成资料接入、批次核验、发布和消费者查询，并把演示能力与真实企业能力分开记录。

## 当前可用结果

| 能力 | 结果 | 证据 |
|---|---|---|
| TypeScript 类型检查 | 通过 | `npm run typecheck` |
| Web 生产构建 | 通过 | `npm run build`，539 modules，web build verified |
| 自动化测试 | 通过 | 262 passed，0 failed |
| 消费者页面 | 可访问 | `/sites/fish-oil-demo/agent?batch=FO-2026-001&view=consumer` 返回 200 |
| 商家入口 | 可访问 | `/merchant` 和 `/?view=merchant` 返回 200 |
| Vercel 入口 | 可访问 | `https://truthpass-service.vercel.app` 返回 200 |
| 云主机入口 | 可访问 | `http://106.52.107.169` 返回 200 |
| Agent SSE | 通过 | `begin → reading_batch → retrieval_completed → verifier_checked → jev_routed → model_started → model_completed → meta → answer → done` |
| OpenCode | 通过 | 线上 `provider=opencode`，`model=deepseek-v4.1-flash`，HTTP 200，`validationStatus=accepted` |
| 当前演示批次 | 明确受限 | `FO-2026-001` 保持 `demo/synthetic`，Verifier 为 `review` |

## 消费者试用路径

1. 打开鱼油 Agent 页面。
2. 输入或确认批次 `FO-2026-001`。
3. 选择“这批货从哪里来”“检测结果怎么看”或直接输入问题。
4. 查看搜索过程和四段回答。
5. 展开依据，检查批次、证据、Verifier、JEV、模型和 Trace ID。
6. 看到缺口时，页面必须说明缺什么、由谁补、当前不能确认什么。
7. 购买入口保持待确认状态，不能把历史链记录当成当前购买。

当前消费者路径已经可以用于演示 Agent 查询能力，但演示批次不能作为真实商品认证。

## 企业试点路径

企业客户正式使用需要按以下顺序完成。

```text
创建租户
→ 配置企业成员身份
→ 注册检测机构公钥
→ 导入生产、检测、冷链和物流资料
→ 生成 EvidenceEnvelope
→ 验签、去重、批次对账
→ 运行 Verifier / JEV
→ 商家确认缺口和责任人
→ 发布 external 批次
→ 消费者 Agent 查询
→ 购买绑定
→ 购买后反馈
```

企业证据卡接口为：

```text
GET /api/tenants/{tenantId}/batches/{batchId}/evidence-card
```

当前本地未配置企业认证时，实际返回：

```json
{
  "error": "TENANT_AUTH_NOT_CONFIGURED",
  "status": 503
}
```

这表示企业发布门禁已经生效，系统没有把演示状态伪装成企业可用。要开放企业试点，必须先配置企业 Gateway token 或 Supabase 成员认证，并验证持久化读回。

## 真实购买和反馈门禁

生产模式必须满足：

- 用户有真实个人 Agent grant
- grant 包含 `feedback.prepare`
- grant 绑定目标产品和批次
- 支付回调已经验签
- purchaseId 与 batchId 匹配
- 当前购买拥有可验证 receipt
- 反馈只能提交一次

没有 receipt 时，系统只能返回待确认或失败状态。

## 当前阻塞项

1. 企业认证尚未配置，企业证据卡和改进报告不能作为无配置的公开接口使用。
2. 当前批次仍是 `demo/synthetic`，需要一个真实厂家和真实批次才能切换 `external`。
3. 云主机 Chain 677 RPC 仍不可达，当前只能显示历史回放边界。
4. 支付宝、PayPal 或商家现有支付回调尚未接入真实凭据。
5. 数据库和对象存储需要完成跨重启读回验收。
6. Alma-style memory 仍是 shadow mode，没有接入生产查询链路。

## 企业交付判定

当前可以售卖为：

```text
鱼油批次透明化 Agent 演示和试点准备包
```

当前不能对外承诺：

```text
真实商品认证
真实支付完成
真实区块链 receipt
完整生产过程已经核验
```

转为真实企业试点的最低门槛是：

```text
一家真实厂家
一家真实检测机构
一条真实物流记录
一个 external 批次
一个企业账号
一次真实查询
一次真实支付回调
一个 purchase receipt
一次购买后反馈
```
