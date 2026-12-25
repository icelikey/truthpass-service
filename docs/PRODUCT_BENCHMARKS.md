# TruthPass 产品对标与落地原则

这份对标只借鉴公开产品的交互方法，不复制品牌、文案或页面结构。目标是让一个第一次打开 TruthPass 的人，在一分钟内完成一次批次查询。

## 对标对象

| 对标对象 | 借鉴点 | TruthPass 的落地 |
| --- | --- | --- |
| GS1 Digital Link | 用二维码把商品身份连接到数字信息 | 二维码进入批次 Agent，批次号成为查询的唯一上下文 |
| Open Food Facts | 把复杂商品字段公开给普通消费者 | 以“结论、依据、不确定、下一步”解释字段，不要求用户懂检测术语 |
| Patagonia Footprint | 公开供应链过程，而不是只展示品牌口号 | 生产、检测、冷链、出货和反馈按同一批次串起来 |
| Apple 产品页 | 首屏先告诉用户能做什么，细节逐层展开 | 首屏先“查一批货”，Provider、Trace、链状态放进回答依据 |
| Provenance / IBM Food Trust | 让责任主体和供应链事件可追溯 | 企业、检测机构、物流方分别确认自己的证据，链只保存摘要和责任事件 |

## 交互结论

1. **第一屏只有一个主要动作**。扫码或输入批次，然后直接提问。
2. **搜索过程必须可见**。页面显示读取资料、核对检测、查找缺口、整理说明、返回结论。
3. **结果分层**。普通用户先看结论和下一步，技术字段默认收起。
4. **责任边界清楚**。Agent 可以发起核验和解释结果，不能替检测机构签名，也不能把演示数据变成认证。
5. **复杂能力放在二级入口**。MCP、CLI、机构审核和链状态属于开发者或企业工作台。

## 独立 Agent 接入契约

公开只读入口：

```text
GET  /api/agent/manifest
GET  /api/agent/search?batchId=FO-2026-001&q=冷链
POST /api/agent/query
POST /api/agent/query/stream
POST /api/agent/v1/collaborate
```

MCP：

```text
https://truthpass-service.vercel.app/mcp
```

CLI：

```bash
npx truthpass inspect --remote https://truthpass-service.vercel.app --batch FO-2026-001
npx truthpass explain --remote https://truthpass-service.vercel.app --batch FO-2026-001
```

个人 Agent 使用 `/api/consumer/agent/grants` 创建一次性授权，并按 `purchases.read`、`updates.read`、`guidance.read`、`agent.query` 进行最小范围授权。个人 Agent 不获得付款、签名或写链权限。

## 商品确认边界

TruthPass 采用三段式责任链：

```text
Agent 发起查询
→ Verifier 按冻结规则计算结果
→ 生产方、检测机构或物流方对自己的证据签名确认
```

Agent 可以把 Verifier 结果和证据缺口讲清楚。最终商品放行仍由有责任的主体完成。页面状态必须区分 `demo/synthetic`、`replay_verified`、`anchor_pending` 和 `mainnet_receipt_verified`。

## 验收路径

1. 普通用户打开 `/guide`，进入鱼油案例并提问“检测结果怎么看？”。
2. 页面显示完整搜索历程，并能展开回答依据。
3. `GET /api/agent/status` 返回运行状态，`POST /api/agent/query/stream` 返回 `traceId`、`evidenceIds` 和 `validationStatus`。
4. 开发者从 `/developers` 复制 MCP 或 CLI 配置，读取同一个 `FO-2026-001`。
5. 企业从 `/merchant` 导入资料，调用企业证据验证接口，机构确认后再发布批次。

