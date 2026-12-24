# With Vite. The source is mounted by docker-compose.dev.yml and never copied here.
FROM oven/bun:1 AS development

WORKDIR /app

COPY package.json bun.lock* ./

RUN bun install

EXPOSE 5173

CMD ["bun", "run", "dev", "--host"]


FROM development AS build

COPY . .

RUN bun run build


# Only the finished files and a small web server, without root
FROM nginxinc/nginx-unprivileged:1.28-alpine AS production

COPY nginx.conf nginx.api.conf /etc/nginx/
COPY --from=build /app/dist /srv

EXPOSE 5173

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --start-interval=1s CMD wget -q -O /dev/null http://127.0.0.1:5173/ || exit 1
