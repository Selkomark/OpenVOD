# No open ports

OpenVOD has no sign-in, but `docker-compose.yml` published the page, the API, the database, the queue and Adminer on all network interfaces.

- **`docker-compose.yml` publishes no port.** The way in is a proxy or a tunnel in the same Compose network, at `client:5173`. The README shows how to add one in `docker-compose.override.yml`, which git ignores.
- **`docker-compose.local.yml` opens the page on `127.0.0.1:5173`**, for people who use OpenVOD on one computer: `bun run docker:local`.
- **Development** publishes the page, the database and Adminer, on `127.0.0.1` only. Adminer is no longer part of the finished build. Instead: `docker compose exec postgres psql -U postgres`.
- **`keep-awake.sh` asks inside the API's container** instead of at `localhost:3000`. `VOD_FOLDER` replaces `VOD_API`. Whoever installed it has to run `./keep-awake/keep-awake.sh install` again.
- `bun run test` checks that the finished build publishes nothing, and the other two setups only on `127.0.0.1`.

After the update, `docker compose up -d --build --remove-orphans` also removes the old Adminer container. What a browser kept for `localhost:5173`, such as unfinished uploads, stays with that address.
