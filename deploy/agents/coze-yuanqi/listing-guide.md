# 10 分钟上架操作手册：扣子（Coze）/ 豆包 / 腾讯元器 / 微信公众号

> **前置条件**：已按 [deploy-china-cloud.md](../../docs/deploy-china-cloud.md) 将 TruthPass 部署到国内云服务器，并配好已备案的 HTTPS 域名（例如 `https://hj.yourdomain.cn`）。

---

## 第一步：确认后端 OpenAPI 地址可访问（1 分钟）

在浏览器或终端打开：
```text
https://hj.yourdomain.cn/api/standards/huangjing/openapi.json
```
只要能看到完整的 JSON（且 `servers[0].url` 自动显示为 `https://hj.yourdomain.cn`），就说明后端已就绪，无需手动改域名。

---

## 第二步：上架到扣子（Coze.cn）+ 豆包 + 微信公众号（5 分钟）

1. 登录 **扣子国内版（coze.cn）** → 左侧进入「**资源库 → 插件 → 创建插件**」。
2. 插件创建方式选择 **「使用 OpenAPI（JSON / YAML）导入」**：
   - **方式 A（推荐）**：直接填 URL `https://hj.yourdomain.cn/api/standards/huangjing/openapi.json`；
   - **方式 B（离线文件）**：上传本目录的 `openapi.yaml`（把第 10 行的 `https://your-domain.example.com` 改成你的 HTTPS 域名）。
3. 勾选全部 5 个工具并点击「调试」验证 `getHuangjingShowcase` 返回 HTTP 200，然后点击「**发布插件**」。
4. 回到扣子「**开发 → 创建智能体**」：
   - 名称：`真验好黄精避坑助手`
   - 模型：选择国内已备案多模态模型（**豆包视觉理解 / 通义千问 VL / GLM-4V**），这样粉丝直接发商品截图也能自动识别文字再调 `evaluateHuangjingListing`；
   - 人设与回复逻辑：直接整段粘贴本目录 `system-prompt.md` 中的 System Prompt；
   - 技能 → 插件：添加刚刚发布的 5 个真验黄精工具；
   - 开场白与预置问题：粘贴 `system-prompt.md` 第 3 节内容。
5. 点击右上角「**发布**」，同时勾选：
   - **扣子商店**（搜索曝光）
   - **豆包**（C 端自然搜索流量）
   - **微信公众号（服务号 / 订阅号）**（授权后，粉丝直接在公众号对话窗口发黄精信息或截图即可自动收到 30 秒排雷报告！）

---

## 第三步：同步上架到腾讯元器（微信元宝生态）（4 分钟）

1. 登录 **腾讯元器（yuanqi.tencent.com）** →「**插件 → 新建插件 → OpenAPI 导入**」。
2. 同样导入 `https://hj.yourdomain.cn/api/standards/huangjing/openapi.json`（或本目录 `openapi.yaml`）。
3. 新建智能体，粘贴同一份 `system-prompt.md`，绑定上述插件。
4. 发布渠道勾选：**腾讯元器商店 + 微信公众号 / 腾讯元宝**，类目选「生活服务 / 实用工具」。

---

## 上架送审前 30 秒自检清单

- [ ] 域名已完成工信部 ICP 备案且启用 HTTPS（扣子与微信均不接受裸 IP 或 HTTP）
- [ ] Bot 名称、简介、开场白中**零医疗词汇**（无治病、降糖、补肾、疗效、抗癌等字样）
- [ ] 实测一条高风险输入（如 59.9 元 500g 加麦芽糖九蒸九晒），确认 Bot **真实调用了 `evaluateHuangjingListing`** 而不是自由发挥
- [ ] 实测询问示范批次，确认回复中明确标注「示范样例（demo/synthetic）」与「不替代实验室检测」
- [ ] 在微信公众号自定义菜单同时挂上两个 H5 直达入口：`https://hj.yourdomain.cn/huangjing`（买前拍图排雷）和 `https://hj.yourdomain.cn/huangjing/showcase`（示范批次档案与防摆拍暗号演示）
