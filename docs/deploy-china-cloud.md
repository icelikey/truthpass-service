# TruthPass 国内云服务器上线指南（阿里云 / 腾讯云 / 华为云）

> 适用目标：15 分钟内把黄精避坑测评（`/huangjing`）、MCP 接口（`/mcp`）和主站部署到国内 Linux 云服务器，支持手机微信内置浏览器直接打开演示。

---

## 1. 服务器最低配置建议

- **机型**：2 核 2G 或 2 核 4G（Ubuntu 22.04 / 24.04 或 Debian 12）
- **带宽**：3 Mbps 以上（或按量计费峰值 5–10 Mbps，图片上传与加载更流畅）
- **域名**：建议已完成 ICP 备案的域名（手机微信内分享链接不拦截、可配 HTTPS 证书）
- **安全组放行端口**：`22`（SSH）、`80`（HTTP）、`443`（HTTPS）；**不要**对外直接暴露 `4173`

---

## 2. 方式一：Docker 一键部署（推荐）

### 第一步：上传代码到服务器

```bash
git clone <你的仓库地址> /opt/truthpass
cd /opt/truthpass
```

### 第二步：配置环境变量

```bash
cp .env.cn.example .env
vim .env
```

重点填写：
- `TRUTHPASS_PUBLIC_URL=https://你的域名`
- `AGENT_API_KEY=`（推荐填入**阿里云百炼 `qwen-vl-plus`** 或 **智谱 `glm-4v-flash`**，国内直连无需代理；不填也能正常跑 L1 确定性规则排雷）

### 第三步：构建并启动

```bash
docker compose up -d --build
```

验证本机健康检查：

```bash
curl http://127.0.0.1:4173/api/health
```

---

## 3. 方式二：宿主机 Node.js + systemd 部署（不用 Docker）

```bash
# 需要 Node.js 22+
cd /opt/truthpass
npm config set registry https://registry.npmmirror.com
npm ci
npm run build
cp .env.cn.example .env
# 编辑 .env 后测试运行
node --env-file-if-exists=.env --import=tsx api-server.ts
```

建议用 `pm2` 或 `systemd` 守护进程：

```bash
npm install -g pm2
pm2 start "node --env-file-if-exists=.env --import=tsx api-server.ts" --name truthpass
pm2 save && pm2 startup
```

---

## 4. 配置 Nginx + HTTPS

1. 将 [deploy/nginx.truthpass.conf](../deploy/nginx.truthpass.conf) 复制到 `/etc/nginx/conf.d/truthpass.conf`；
2. 替换 `your-domain.com` 和 SSL 证书路径（可在阿里云/腾讯云免费申请单域名 DV 证书）；
3. 检查并重载：

```bash
nginx -t && nginx -s reload
```

> **注意**：Nginx 配置里已包含 `client_max_body_size 8m;`（用于黄精截图上传）与 `proxy_buffering off;`（用于 Agent SSE 流式接口），切勿删掉。

---

## 5. 上线后 5 分钟验收清单（给朋友谈单前必测）

1. **手机微信内打开** `https://你的域名/huangjing`，点击三个「一键试试」预设，确认诊断卡秒出；
2. **手机拍照上传**一张配料表图，确认自动压缩上传正常（配了视觉 Key 显示 `视觉模型已抽取`，未配显示 `规则回退`）；
3. **点击「一键复制话术」与「投票送检」**，刷新页面确认投票数实时累加；
4. **测试 MCP 接口**：

```bash
curl -X POST https://你的域名/mcp \
  -H "content-type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"truthpass.evaluate_huangjing","arguments":{"productTitle":"29元九蒸九晒黄精丸","priceCny":29,"netWeightGrams":500,"ingredientsText":"麦芽糖、黑芝麻、黄精","persona":"elderly_gift"}}}'
```

确认返回 `riskLevel: "high"` 与 `writeBoundary: "read_only_screening"`。
