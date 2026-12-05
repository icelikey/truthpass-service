# TruthPass 国内云服务器多阶段构建镜像
# 支持通过 --build-arg NPM_REGISTRY=https://registry.npmmirror.com 加速国内构建
ARG NODE_IMAGE=node:22-bookworm-slim
FROM ${NODE_IMAGE} AS builder

ARG NPM_REGISTRY=https://registry.npmmirror.com
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm config set registry "${NPM_REGISTRY}" && npm ci

COPY tsconfig.json tsconfig.web.json vite.config.ts api-server.ts ./
COPY src ./src
COPY web ./web
COPY web-demo ./web-demo
COPY config ./config
COPY db ./db
COPY scripts ./scripts
COPY bin ./bin

RUN npm run build

FROM ${NODE_IMAGE} AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4173

COPY --from=builder /app/package.json /app/package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/api-server.ts ./api-server.ts
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/src ./src
COPY --from=builder /app/web/dist ./web/dist
COPY --from=builder /app/web-demo ./web-demo
COPY --from=builder /app/config ./config
COPY --from=builder /app/db ./db
COPY --from=builder /app/bin ./bin

EXPOSE 4173

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4173) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "--env-file-if-exists=.env", "--import=tsx", "api-server.ts"]
