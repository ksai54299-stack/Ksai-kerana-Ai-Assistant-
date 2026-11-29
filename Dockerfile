# Multi-stage production Dockerfile for KSAI Voice Kirana Shop AI Assistant
# Uses bun.lock for reproducible frozen-lockfile installs and Node 22 Alpine for production execution.

FROM oven/bun:1-alpine AS bun_bin

FROM node:22-alpine AS builder
WORKDIR /app

COPY --from=bun_bin /usr/local/bin/bun /usr/local/bin/bun
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

COPY --from=bun_bin /usr/local/bin/bun /usr/local/bin/bun
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production \
  && rm -rf /root/.bun /usr/local/bin/bun

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-server ./dist-server
COPY --from=builder /app/firebase-applet-config.json ./firebase-applet-config.json

RUN chown -R node:node /app
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD sh -c 'wget -qO- "http://127.0.0.1:${PORT:-3000}/api/health" || exit 1'

CMD ["node", "dist-server/server.mjs"]
