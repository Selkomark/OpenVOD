# The source is mounted by docker-compose.dev.yml and never copied here
FROM oven/bun:1 AS development

WORKDIR /app

# Copy root and service package files
COPY package.json bun.lockb* ./
COPY services/api/package.json ./services/api/

RUN bun install

WORKDIR /app/services/api
EXPOSE 3000

CMD ["bun", "run", "dev"]


FROM development AS production

COPY services/api/ .

CMD ["bun", "run", "start"]
