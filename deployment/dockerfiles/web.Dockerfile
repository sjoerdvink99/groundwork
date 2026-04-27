FROM oven/bun:1-alpine AS builder

WORKDIR /app

COPY package.json bun.lock ./
COPY apps/web/package.json apps/web/

RUN bun install --frozen-lockfile

COPY apps/web/ apps/web/

WORKDIR /app/apps/web

RUN bun run build


FROM nginx:1.27-alpine AS runtime

COPY deployment/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=5 \
    CMD wget -q -O /dev/null http://127.0.0.1/index.html
