# TruthPass App 与 Agent 生态运行说明 v1.0

> 状态：实施基线
> 适用范围：消费者 App、商家后台、检测机构、物流设备、外部 Agent、CLI 和钱包
> 首个行业：鱼油
> 首个回归批次：`FO-2026-001`

## 1. 产品入口

TruthPass 对用户只有一个核心动作：

```text
扫码或输入批次 → 问 Agent → 看记录和缺口 → 决定是否购买 → 购买后持续接收更新
```

普通消费者不需要理解租户、Verifier、JEV、MCP 或区块链。页面只在需要时展开“我查到的依据”，技术字段留在抽屉中。

App 的首屏应提供三个入口：

1. `查这一批`，扫码或输入包装上的批次号。
2. `直接问 Agent`，选择推荐问题或自由提问。
3. `我的 Agent`，登录后管理已授权的商品和更新。

推荐问题固定为：

```text
这批货从哪里来？
检测结果怎么看？
运输和保存有没有缺口？
我还需要向商家确认什么？
```

## 2. 账号分层

### 2.1 消费者账号

消费者使用 Supabase Auth 的手机号、邮箱或第三方登录。公开批次查询可以免登录，以下动作需要登录：

- 保存已查批次；
- 绑定购买记录；
- 接收批次和售后更新；
- 授权个人 Agent；
- 提交购买后的反馈。

消费者账号只拥有自己的订单、购买凭证和授权范围。它不能读取商家私有 SOP、其他用户订单或检测机构原始报告。

### 2.2 个人 Agent 授权

个人 Agent 不是另一个拥有全部账户权限的用户。它是消费者明确授权的访问凭证。

当前服务支持的最小权限为：

| scope | 作用 |
| --- | --- |
| `purchases.read` | 读取本人的购买记录 |
| `updates.read` | 读取已授权批次的状态和变更 |
| `guidance.read` | 读取已购买商品的日常使用提醒 |
| `agent.query` | 代表用户查询已授权批次 |
| `feedback.prepare` | 准备购买后反馈，不代表自动提交 |

授权还可以限制 `batchIds` 和 `productIds`。授权接口只返回一次 `tpa_` token，服务端只保存 token 的 SHA-256 哈希。用户可以在“我的 Agent”中查看授权名称、范围、最后使用时间和撤销按钮。

个人 Agent 的申请流程：

```text
登录消费者账号
→ 点击“连接我的 Agent”
→ 选择 Agent 名称
→ 选择权限
→ 选择商品或批次范围
→ 确认授权期限
→ 只显示一次个人 Agent Token
→ 复制到 CLI、OpenCode、Codex 或自己的应用
```

页面必须提醒用户：Token 不是 Supabase 密码，不要放入聊天记录、前端代码或公共仓库。泄露后立即撤销并重新申请。

### 2.3 商家租户账号

商家先创建一个企业租户，再邀请成员。租户是数据隔离边界，推荐的成员角色如下：

| 角色 | 能力 |
| --- | --- |
| `owner` | 企业资料、成员、产品、支付和发布确认 |
| `quality_manager` | 导入证据、处理缺口、运行验证、请求检测机构确认 |
| `operator` | 上传生产和仓储资料，不能直接发布批次 |
| `customer_service` | 查看公开证据和消费者问题，不能读取原始检测文件 |
| `product_manager` | 查看聚合反馈，创建 ProductSpec 和 BrandProposal |
| `auditor` | 只读审计导出和证据状态 |

商家接口统一使用：

```text
Authorization: Bearer <gateway-token>
X-TruthPass-Tenant: <tenantId>
X-TruthPass-Request-Id: <requestId>
```

请求体中的 `tenantId` 不能覆盖路径和认证头中的租户。没有企业认证配置时，接口返回 `TENANT_AUTH_NOT_CONFIGURED`，不能把演示注册当作生产租户。

### 2.4 参与方 Agent 账号

生产方、检测机构、物流方和审核方各自拥有独立 Agent 身份。每个身份都需要：

- `agentId`
- `tenantId`
- `capabilities`
- 公钥或机构密钥引用
- 注册时间和撤销状态

注册入口为 `POST /api/agent/register`。生产环境需要 `TRUTHPASS_AGENT_REGISTRATION_TOKEN`。注册成功只代表身份登记，不代表资料已经可信，也不代表已经获得链上角色。

机构钱包绑定使用挑战消息和外部钱包签名完成。检测机构不能复用商家钱包，物流设备也不能使用消费者钱包。

### 2.5 平台运维账号

平台运维只负责服务、密钥、数据库迁移、监控和回滚。平台运维不能替商家签发检测结论，不能替消费者付款，也不能使用消费者私钥。

## 3. Agent 如何构筑

TruthPass 的 Agent 由五个固定部分组成：

```text
角色身份
→ 知识包
→ 允许读取的数据范围
→ 确定性动作
→ 人工确认边界
```

### 3.1 角色身份

角色决定 Agent 能处理什么问题：

- 消费者 Agent 解释公开批次和自己的购买状态。
- 商家 Agent 检查资料缺口、生成证据卡和改进任务。
- 检测 Agent 整理报告字段并请求机构确认。
- 物流 Agent 上传温度、湿度、交接和异常记录。
- 行业 Agent 解释鱼油指标、使用场景和合规边界。

### 3.2 知识包

知识包必须版本化并绑定作用域：

```text
fish-oil-public-knowledge
fish-oil-merchant-private
fish-oil-policy-snapshot
fish-oil-evaluation-set
```

公共知识可以被公开 Agent 检索。商家私有知识只能在租户授权范围内检索。知识包更新要生成新版本，旧版本保留 `supersedes` 关系，已发布批次继续使用发布时的政策快照。

### 3.3 Agent 的固定执行顺序

每次回答都按同一顺序运行：

```text
识别问题
→ 确认 tenantId/productId/batchId
→ 读取允许的证据摘要
→ 检查来源、时间、签名和撤销状态
→ 运行确定性 Verifier
→ 运行 JEV 路由
→ 调用模型组织语言
→ 校验数字、引用和购买状态
→ 返回结论、依据、不确定和下一步
```

模型只能解释已验证事实。模型不能补充缺失的检测值、型号、功效、设备状态或购买成功状态。

### 3.4 Agent 的申请和发布

商家或机构申请一个 Agent 时提交：

```json
{
  "agentId": "fish-oil-quality-agent",
  "tenantId": "tenant-fish-oil-demo",
  "name": "鱼油质量资料 Agent",
  "capabilities": ["evidence.import", "evidence.validate", "batch.publish"],
  "publicKey": "<机构公钥引用>"
}
```

平台完成以下检查后才允许进入生产：

1. 租户成员具备对应角色。
2. Agent capability 与角色匹配。
3. 公钥属于登记的机构身份。
4. 允许读取和写入的批次范围已确定。
5. 所有写操作支持 `requestId` 幂等。
6. 撤销和轮换路径已经验证。

注册完成后仍需经过“资料接入 → 验证 → 人工确认 → 发布”四个阶段。Agent 注册不等于批次发布。

## 4. App 的完整使用路径

### 4.1 消费者第一次使用

```text
打开 App
→ 扫描包装二维码
→ 自动进入商品和批次页面
→ Agent 显示查找历程
→ 用户选择推荐问题
→ 查看结论、依据、不确定和下一步
→ 可选登录保存批次
```

没有批次号时，Agent 只告诉用户需要补充的字段，不从其他批次猜测。

### 4.2 消费者购买后

```text
登录
→ 绑定商家订单或钱包购买凭证
→ 查看购买状态
→ 授权个人 Agent 读取更新
→ 收到批次变更、召回、保存提醒
→ 按授权提交一次反馈
```

支付成功、购买绑定和链上 receipt 是三个不同状态。没有支付回调或匹配 receipt 时，App 只能显示“购买待确认”。

### 4.3 商家第一次接入

```text
创建企业租户
→ 邀请成员
→ 创建产品和批次
→ 导入 CSV、Excel、PDF、照片或 API 数据
→ Agent 生成字段映射
→ 商家确认映射
→ 生成 EvidenceEnvelope
→ 运行验证
→ 处理缺口和冲突
→ 请求检测机构和物流方确认
→ 商家确认发布
→ 生成公开批次 Agent
```

商家不需要一开始改造整条产线。第一版可以从已有文件、手机拍照和物流导出开始。图片识别和模型抽取只生成候选字段，最终字段必须绑定来源并由商家或机构确认。

### 4.4 检测机构和物流方

检测机构上传报告、样品编号、检测方法和签名。物流方上传设备 ID、温湿度窗口、交接记录和异常说明。两者只能提交自己的证据，不能修改商家生产记录。

## 5. 数据如何让 Agent 持续运作

每条证据都绑定：

```text
tenantId
productId
batchId
evidenceId
issuerId
sourceKind
occurredAt
capturedAt
payloadHash
signature
dataMode
```

持续运行由事件触发：

```text
新文件上传
→ 证据待确认
→ 验证结果变化
→ 缺口任务变化
→ 批次发布或撤销
→ 购买状态变化
→ 用户反馈提交
→ Agent 通知和下一次查询
```

设备数据可以通过网关按时间窗口上报。高频明细留在链下，Agent 读取聚合结果和异常区间。摘要、责任事件、购买绑定和反馈授权在确认后才进入链上。

## 6. CLI、MCP 和用户自有 Agent

### 6.1 CLI

安装后配置：

```powershell
$env:TRUTHPASS_BASE_URL = "https://truthpass-service.vercel.app"
$env:TRUTHPASS_PERSONAL_AGENT_TOKEN = "<一次性授权后保存到本机密钥存储>"
```

公开查询：

```powershell
truthpass inspect --remote $env:TRUTHPASS_BASE_URL --batch FO-2026-001 --json
truthpass explain --remote $env:TRUTHPASS_BASE_URL --batch FO-2026-001
```

个人 Agent 查询：

```powershell
truthpass account --remote $env:TRUTHPASS_BASE_URL --token $env:TRUTHPASS_PERSONAL_AGENT_TOKEN --json
truthpass purchases --remote $env:TRUTHPASS_BASE_URL --token $env:TRUTHPASS_PERSONAL_AGENT_TOKEN --json
truthpass updates --remote $env:TRUTHPASS_BASE_URL --token $env:TRUTHPASS_PERSONAL_AGENT_TOKEN --batch FO-2026-001 --json
truthpass guidance --remote $env:TRUTHPASS_BASE_URL --token $env:TRUTHPASS_PERSONAL_AGENT_TOKEN --batch FO-2026-001 --json
```

### 6.2 MCP

企业或用户自己的 Agent 可以连接：

```text
https://truthpass-service.vercel.app/mcp
```

只读工具使用当前批次范围。涉及购买、反馈、签名或写链时，MCP 只返回 `pending_confirmation`，由用户钱包或商家支付完成最终动作。

### 6.3 命令自然运作

用户对自己的 AI 说：

```text
查一下我买的鱼油最近有没有批次更新。
解释 FO-2026-001 的检测和保存提醒。
如果需要购买或反馈，先告诉我将要做什么，等我确认。
```

用户 Agent 先调用 `account` 确认授权范围，再调用 `purchases`、`updates` 或 `guidance`。需要写入时先展示动作、批次、金额和权限，再等待确认。

## 7. 权限和状态展示

App 默认只显示人话状态：

```text
正在查资料
已核对检测
运输记录有缺口
还需要检测机构确认
购买待确认
```

“查看回答依据”中显示：

```text
Verifier 状态
JEV 模式
Provider 和模型
证据 ID
dataMode
Trace ID
Chain ID 和 receipt
```

关键状态必须分开：

| 状态 | 含义 |
| --- | --- |
| `demo/synthetic` | 演示或合成资料 |
| `external` | 外部参与方提交的资料 |
| `deterministic_fallback` | 未使用实时模型，使用确定性回答 |
| `model_assisted` | 模型参与组织语言，结论仍由规则产生 |
| `anchor_pending` | 已生成写链准备，尚未获得 receipt |
| `mainnet_receipt_verified` | 当前交易和业务事件已匹配回读 |

## 8. 上线前的最小可用闭环

要让实体客户真正用上，按以下顺序完成：

1. 配置 Supabase Auth、数据库和租户成员表。
2. 发布“我的 Agent”授权向导和撤销入口。
3. 将个人 grant 从内存回退提升为持久化必选门禁。
4. 配置商家 gateway token、registration token 和公钥注册。
5. 完成一家商家、一个检测机构、一个物流方的真实账号。
6. 导入一个真实鱼油批次并生成证据卡。
7. 发布批次并用消费者 App 查询。
8. 接入商家支付回调，绑定一次购买凭证。
9. 购买后提交一次反馈，生成商家改进报告。
10. 验证撤销、重复提交、错批次、无 receipt 和模型失败回退。

只有第 6 步完成后，批次才能从 `demo/synthetic` 切换为 `external`。只有第 8 步和链上回读完成后，页面才能显示当前购买已核验。

## 9. 运营判断

TruthPass 的自然运行不是让 Agent 自己“决定商品好坏”，而是让参与方持续提交有来源的过程数据，再由规则、角色和人工确认把数据变成可解释的服务。

```text
商家提交 → 机构确认 → Agent 解释 → 消费者决定 → 购买绑定 → 授权反馈 → 商家改进 → 新批次
```

这个闭环跑通后，鱼油只是第一个行业模板。农产品复用同一套账号、权限、证据和 Agent 编排，只替换行业知识包、过程字段和规则。中药材需要增加品种鉴定、炮制过程、机构复核和医疗表述边界。

## 10. App 安装与首次使用

当前消费者端以 PWA 交付，浏览器打开后可以安装到手机主屏。安装入口由浏览器提供，应用使用以下最短路径：

```text
打开 TruthPass
→ 安装到主屏（可选）
→ 扫码或输入批次
→ 直接提问
→ 展开“看我查到的依据”
→ 登录后连接自己的 Agent
```

页面里的“连接我的 Agent”向导会显示真实的账号状态和下一步。授权凭证只返回一次，用户可以把它交给 CLI 或支持 MCP 的工具。授权状态由 `GET /api/consumer/agent/onboarding` 返回，包含活动授权数量、批次范围、持久化状态和撤销数量。

PWA 离线能力只缓存应用外壳，不缓存个人购买、授权凭证、原始检测文件或未公开证据。网络恢复后，查询和授权状态重新从服务端读取。
