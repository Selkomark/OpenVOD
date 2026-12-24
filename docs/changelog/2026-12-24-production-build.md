# Finished builds with Docker Compose

`docker compose up -d --build` now runs OpenVOD as a finished build. Before, it ran the development servers, which made the first visit slow and loaded pages again after a lost connection.

- **Client**: the image builds the page, and nginx serves it without root on the same port 5173. On a connection of 5 Mbit/s the first screen takes 1 second instead of 6.5.
- **Uploads and videos flow through** nginx without being collected in memory or on its disk, without a limit of size.
- **All code is in one file** (`vite.build.config.ts`). A page that is open during an update would otherwise no longer find parts such as the player. It costs about 20 KB more on the first visit.
- **What a browser may keep**: files named after their content for good, pages and the manifest only after asking again, and always `private`. A missing file is a 404 and never the page.
- **API and workers** run from their images, without watching the source. The images share their layers with the development ones, so they need little more disk.
- **Development** has its own `docker-compose.dev.yml`, started with `bun run docker:dev`. Dockerfiles have a `development` stage without any source, and a `production` stage.
- **Everything starts again with Docker** (`restart: unless-stopped`). Before, most of it stayed off after a restart of the computer. The API tries again until the database is there.
- Ports, data folders and `docker-compose.second-disk.yml` are the same as before.
- `.dockerignore` now leaves out the `node_modules` of each service, which are made for the computer and not for the container.

**After this update, changed files show only after `--build`**, unless the development setup runs.
