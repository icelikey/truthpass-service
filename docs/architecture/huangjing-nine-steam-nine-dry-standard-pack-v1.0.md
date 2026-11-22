# 黄精「九蒸九晒」过程证据标准包 v1.0

> 目标是证明“每一轮过程有记录、记录来自谁、记录是否连续、缺口由谁确认”，不把记录直接推导成疗效、药效或个体适用性。

## 1. 适用范围与结果边界

适用于黄精鲜品或切片从入料到成品的九轮蒸制和九轮晾晒。标准包只判断过程资料的完整性与可核验程度，输出以下结果：

| 结果 | 含义 |
| --- | --- |
| process_recorded | 已登记 9 个蒸制事件和 9 个晾晒事件，顺序、批次和来源可核验 |
| review_required | 事件数量或关键字段不完整，需要责任人补证或复核 |
| process_not_verified | 存在错批次、重复重放、签名失效或无法解释的关键冲突 |

process_recorded 只能表述为“当前资料登记并通过过程核验”，不能表述为药效、疗效、质量安全结论或对个人的使用建议。

## 2. 批次和过程标识

每个过程事件通过 EvidenceEnvelope 绑定到同一批次：

    tenantId
    productId
    batchId
    eventId
    eventType = production_step
    subjectRefs = [{ type: "batch", id: batchId }]
    issuer = { type: "factory" | "device", id }
    collector.gatewayId
    observedAt
    receivedAt
    sequence
    nonce
    payloadHash
    schemaHash
    attestationLevel
    keyId
    signature
    status

业务载荷至少包含：

    processKind: "steaming" | "drying"
    cycle: 1..9
    startedAt
    endedAt
    inputWeightKg
    outputWeightKg
    equipmentId / siteId
    operatorId
    temperatureC? / humidityPct?
    mediaRefs[]
    sensorWindowRef?
    exceptionCode?
    exceptionNote?
    sourceEvidenceIds[]

payloadHash、schemaHash、签名和原始媒体哈希进入证据账本。原始视频、照片、传感器明细和人员信息留在链下受限存储。

## 3. 单轮蒸制字段与采集方式

| 字段 | 必填 | 推荐来源 | 核验用途 |
| --- | --- | --- | --- |
| processKind=steaming | 是 | 工厂系统或手机确认 | 区分蒸制事件 |
| cycle | 是 | 工厂系统 | 校验 1 到 9 连续序号 |
| startedAt / endedAt | 是 | 网关时钟、设备日志 | 校验时长和轮次顺序 |
| inputWeightKg / outputWeightKg | 是 | 电子秤（设备签名） | 校验入出料关系和异常损耗 |
| temperatureC 采样摘要 | 建议 | 蒸箱温度探头 | 记录蒸制窗口，不替代实验室指标 |
| humidityPct 采样摘要 | 建议 | 蒸箱或环境探头 | 识别明显异常窗口 |
| equipmentId | 是 | 设备注册表 | 绑定设备身份和校准状态 |
| operatorId | 是 | 商家账号/扫码 | 形成责任链 |
| mediaRefs | 至少一项 | 现场照片或短视频 | 证明现场发生过，媒体只作辅助证据 |
| sensorWindowRef | 有设备时必填 | 网关上传窗口 | 反查原始连续数据 |
| exceptionCode / exceptionNote | 有异常时必填 | 操作者或网关 | 说明停机、补蒸、换料等情况 |

蒸制过程不可仅凭视频判断温度或时长。视频只能证明“拍摄时看到的场景”，温度和时长必须来自已登记设备日志或人工复核记录。

## 4. 单轮晾晒字段与采集方式

| 字段 | 必填 | 推荐来源 | 核验用途 |
| --- | --- | --- | --- |
| processKind=drying | 是 | 工厂系统或手机确认 | 区分晾晒事件 |
| cycle | 是 | 工厂系统 | 校验 1 到 9 连续序号 |
| startedAt / endedAt | 是 | 网关时钟、场地签到 | 校验晾晒时长和顺序 |
| inputWeightKg / outputWeightKg | 是 | 电子秤 | 观察每轮重量变化 |
| temperatureC / humidityPct 窗口摘要 | 建议 | 环境温湿度设备 | 标记雨淋、高湿、过热等异常 |
| siteId | 是 | 场地注册表或二维码 | 绑定晾晒场地 |
| operatorId | 是 | 商家账号/扫码 | 形成责任链 |
| mediaRefs | 至少一项 | 定点相机或手机照片 | 证明场地和物料状态 |
| weatherWindowRef | 可选 | 场地网关或气象 API | 辅助解释环境变化，不作为唯一事实 |
| exceptionCode / exceptionNote | 有异常时必填 | 操作者 | 说明转移、返潮、覆盖等情况 |

照片或视频必须带 capturedAt、deviceId、mediaHash。没有可信时间和设备绑定的媒体只能标记为 untrusted_media，不能单独闭合该轮事件。

## 5. 硬件与软件采集最小配置

第一版不要求改造整条产线，采用以下组合：

    手机扫码/拍照
    → 绑定 batchId、cycle、现场位置
    电子秤
    → 上报 inputWeightKg/outputWeightKg
    蒸箱温度探头、环境温湿度探头
    → 网关按分钟采样并生成 sensorWindowRef
    设备网关
    → 统一时钟、序列号、离线缓存、设备签名
    服务端
    → 生成 EvidenceEnvelope、验签、幂等和重放检查

设备上线前登记：

    deviceId
    deviceType
    tenantId
    publicKey
    calibrationRef
    validFrom / validTo
    status

设备离线时允许本地缓存，恢复网络后按 sequence 补传。补传记录必须保留原始 observedAt，不能用接收时间替代发生时间。

## 6. 确定性核验规则

按以下顺序运行，任何一项失败都会降低结果等级：

1. 范围绑定：所有 subjectRefs 的 batchId 必须等于当前批次，tenantId/productId 不得漂移。
2. 签名与身份：issuer/keyId/signature 必须在有效期内，设备校准状态不能是 revoked。
3. 幂等与重放：eventId、nonce 和媒体哈希不能重复；旧 sequence 或错误 previousEventHash 拒绝写入。
4. 轮次完整：蒸制集合必须等于 {1..9}，晾晒集合必须等于 {1..9}，不能用一条记录声明九轮。
5. 时间顺序：每种过程的 startedAt 不得早于上一轮结束时间，endedAt > startedAt。
6. 重量逻辑：重量必须为正数，出料与入料差异超过行业配置阈值时进入 review_required，不由 Agent 猜测原因。
7. 过程来源：每轮至少有一个责任方确认和一个现场/设备来源。只有照片、没有责任方或时间绑定时保持 review_required。
8. 异常闭合：存在 exceptionCode 时必须有处置记录和人工复核事件，未闭合则不能 process_recorded。
9. 撤销传播：任意关键事件被撤销、替代或争议，整批过程状态降级，直到补证完成。

## 7. Agent 的可说与不可说

可说：

    当前批次登记了第 1 至第 9 轮蒸制和晾晒事件。
    第 4 轮晾晒缺少设备温湿度窗口，当前状态需要复核。
    第 7 轮记录由设备 D-021 签名，原始窗口可追溯。

不可说：

    九蒸九晒证明药效更好。
    视频证明这批黄精一定真实。
    记录完整就代表适合你的疾病或用量。

回答必须引用当前批次 evidenceIds，并返回 dataMode、verifierStatus、jevMode 和 traceId。缺失字段只能输出缺口和下一步责任人。

## 8. 发布前证据卡

发布前生成一张过程证据卡：

    {
      "batchId": "HZ-2026-001",
      "process": "nine-steam-nine-dry",
      "steamingCycles": 9,
      "dryingCycles": 9,
      "missingEvidenceIds": [],
      "reviewItems": [],
      "verifierStatus": "process_recorded",
      "dataMode": "external",
      "evidenceIds": ["ev-steam-001", "ev-dry-001"],
      "traceId": "trace-..."
    }

steamingCycles 或 dryingCycles 不等于 9，或者存在未闭合异常时，发布状态必须是 review_required。只有商家责任人确认后才能对外发布，区块链只记录证据根、签名和责任事件摘要。

## 9. 与鱼油模板的复用关系

黄精替换的是行业过程和规则：

    九轮蒸制/晾晒
    → 鱼油浓缩/脱臭/灌装/包装/仓储

以下内核保持不变：

    tenantId/productId/batchId 范围
    EvidenceEnvelope
    KnowledgePack / PolicySnapshot
    签名、幂等、重放和撤销
    Deterministic Verifier
    JEV 缺口路由
    Agent 四段解释
    购买和反馈绑定
    链上摘要与责任审计

该模板作为第二行业验证样板，先用于结构化采集和专家规则评估，不得在没有真实厂家、设备和责任人时把 demo/synthetic 改成 external。

## 10. 可运行核验入口

当前内核提供只读接口：

    POST /api/standards/huangjing/process/validate

请求携带 `scope` 和过程 `events`，返回 `process_recorded`、`review_required` 或 `process_not_verified`。接口只做批次范围、轮次、时间、重量、证据引用和撤销状态的确定性核验，不写链，也不推导疗效、药效或个体适用性。生产接入时，提交方仍需通过企业网关和机构身份完成认证，再把通过核验的过程事件进入正式证据导入流程。
