# The source is mounted by docker-compose.dev.yml and never copied here
FROM oven/bun:1 AS development

# Install FFmpeg
RUN apt-get update && apt-get install -y ffmpeg && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy root lockfiles for caching
COPY package.json bun.lockb* ./
COPY services/thumbnailer/package.json ./services/thumbnailer/

RUN bun install

WORKDIR /app/services/thumbnailer

CMD ["bun", "run", "dev"]


FROM development AS production

COPY services/thumbnailer/ .
COPY services/worker-kit/ ../worker-kit/

CMD ["bun", "run", "start"]
