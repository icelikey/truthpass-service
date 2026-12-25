# TruthPass 企业试用运行手册

这份手册用于把一个企业的真实商品批次接入 TruthPass，并让消费者 Agent 公开查询。首期试点使用一家公司、一个产品、一个检测机构、一个物流来源和一个批次。

## 1. 试用前准备

企业需要准备：

- 企业租户 ID
- 商品 ID 和批次 ID
- 生产过程记录
- 检测报告和样品编号
- 冷链或物流记录
- 出货记录
- 每类证据的签发方 ID
- 检测机构或设备的 Ed25519 公钥

所有外部证据都必须是 `dataMode=external`，并使用 `evidence.v1`。原始报告保留在企业自己的对象存储，TruthPass 只保存必要字段、哈希和引用。

## 2. 企业接口的共同请求头

```text
Authorization: Bearer <TRUTHPASS_AGENT_GATEWAY_TOKEN>
X-TruthPass-Tenant: <tenantId>
X-TruthPass-Request-Id: <unique-request-id>
Content-Type: application/json
```

路径中的租户和请求头中的租户必须完全一致。请求体里的租户字段不会覆盖认证范围。

## 3. 接入顺序

```text
注册机构公钥
→ 导入 production / inspection / cold_chain / shipment
→ 验证批次
→ 读取证据卡
→ 发布批次
→ 消费者 Agent 查询
→ 购买和反馈另行授权
```

导入接口：

```text
POST /api/tenants/{tenantId}/evidence/import
```

验证接口：

```text
POST /api/tenants/{tenantId}/evidence/validate
```

证据卡：

```text
GET /api/tenants/{tenantId}/batches/{batchId}/evidence-card
```

发布接口：

```text
POST /api/tenants/{tenantId}/batches/{batchId}/publish
```

## 4. 发布门禁

批次只有同时满足以下条件才能公开发布：

- 四类证据全部存在
- 所有证据都是 `external`
- 证据没有演示标记
- 每条证据有签发方和 attestation
- attestation 能通过可信公钥验证
- 批次、样品、时间和数量对账通过
- Verifier 返回 `accepted_with_scope`
- 没有撤销证据

发布失败时应保留在 `review` 或 `rejected`，不能由模型改写成通过。

## 5. 消费者公开入口

企业发布成功后，消费者可以使用：

```text
GET /api/public/batches/{batchId}/overview
POST /api/agent/query/stream
GET /api/agent/search?batchId={batchId}&q={query}
```

公开响应必须带有：

```text
tenantId
productId
batchId
traceId
dataMode=external
evidenceIds
verifierStatus
jevMode
```

用户看到的是商品、记录、缺口和下一步。机构内部原始报告、私人订单和密钥不会出现在公开响应中。

## 6. 企业试点验收

试点完成的最低证据是：

```text
一个真实租户
一个 external 批次
四类签名证据
一次批次发布
一次消费者查询
一次撤销或补证演练
一份审计导出
```

购买、支付回调、链上 receipt 和购买后反馈属于第二阶段。没有真实 receipt 时，页面必须继续显示 `anchor_pending` 或购买准备状态。

## 7. 常见失败处理

| 失败 | 处理 |
|---|---|
| 租户未授权 | 检查 gateway token 和 `X-TruthPass-Tenant` |
| 证据重复 | 同一内容返回幂等，内容变化返回冲突 |
| 签名未核验 | 保持 `review`，要求机构补公钥或重新签名 |
| 批次对账冲突 | 修复样品、时间或数量关系后重新验证 |
| 证据被撤销 | 发布状态变为 `revoked`，消费者不能继续当作有效证据 |
| Agent 不可用 | 返回最近一次已登记证据，不编造新的事实 |

## 8. 当前产品边界

当前代码和部署已经支持企业试点回放，线上演示批次仍是 `demo/synthetic`。切换为真实企业批次前，必须完成真实资料、持久化读回、支付回调和购买凭证绑定。
