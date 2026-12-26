# The source is mounted by docker-compose.dev.yml and never copied here
FROM oven/bun:1 AS development

WORKDIR /app

RUN apt-get update && apt-get install -y ffmpeg && rm -rf /var/lib/apt/lists/*

COPY package.json bun.lockb* ./
COPY services/transcoder/package.json ./services/transcoder/

RUN bun install

WORKDIR /app/services/transcoder

CMD ["bun", "run", "dev"]


FROM development AS production

COPY services/transcoder/ .
COPY services/worker-kit/ ../worker-kit/

CMD ["bun", "run", "start"]
