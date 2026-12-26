# Selkomark Video on Demand (VOD) Pipeline - OpenVOD

This project implements a scalable, event-driven microservices architecture for ingesting, analyzing, transcoding, packaging, and serving DRM-protected video content.

![Home](./docs/app_home.jpg)
![Watching a video](./docs/app_watch.jpg)
![All videos in one table](./docs/app_videos.jpg)
![Settings](./docs/app_settings.jpg)

## Architecture Overview

```mermaid
graph TD
    A[User Uploads Video] -->|POST| B(API Service)
    B -->|video_uploaded| C(Analyzer Service)
    C -->|video_analyzed| D(Transcoder Orchestrator)
    
    subgraph Fan-out
      D -->|transcode_task| E[1080p Thread]
      D -->|transcode_task| F[720p Thread]
      D -->|transcode_task| G[480p Thread]
    end
    
    E & F & G -->|package_task| H(Packager Service)
    H -->|thumbnail_task| I(Thumbnailer Service)
    I -->|Database Update| J{Publish to DashPlayer}
    
    classDef service fill:#062b3d,stroke:#00a8ff,stroke-width:2px,color:white
    class B,C,D,H,I service
```

The system is designed around a PubSub event-driven data pipeline. Each stage of the video's lifecycle is handled by a standalone microservice that consumes events, performs its specific processing, updates the central database state via the API, and emits the next event to continue the pipeline.

### The Pipeline Abstraction

1. **Upload & Ingest (`api` & `client`)**
   - **Action**: The user uploads a raw `.mp4` or `.mov` file via the React (`client`) frontend to the `api` service.
   - **Process**: The file is streamed straight to the storage bucket. A record is created in the PostgreSQL database with a status of `UPLOADED`.
   - **Event emitted**: `video_uploaded`

2. **Metadata Analysis (`analyzer`)**
   - **Action**: The `analyzer` service consumes `video_uploaded`.
   - **Process**: Using `ffprobe`, the service natively probes the file for width, height, duration, codec, and audio channels. This decoupling prevents the `api` node process from blocking on heavy I/O operations and guarantees accurate resolution targeting for downstream processes. The video status becomes `ANALYZING`.
   - **Event emitted**: `video_analyzed`

3. **Transcoding (`transcoder`)**
   - **Action**: The `transcoder` service acts as an orchestrator, consuming `video_analyzed`.
   - **Process**: It calculates an adaptive bitrate (ABR) ladder. If a video is 4K (2160p), it fans out parallel jobs to generate all lower renditions using `ffmpeg`. 
   - **Supported Resolutions**: 
     - `2160p` (4K, Ultra HD)
     - `1440p` (2K, QHD)
     - `1080p` (Full HD)
     - `720p` (HD)
     - `480p` (SD)
     - `360p` (Low)
   - **Highest quality**: The settings page can limit the largest size for new uploads.
   - **Caveat (Rendition Target Thresholds)**: The orchestrator will *never* upscale. If a 1080p source is uploaded, it skips 4K and 1440p generation. Be mindful that very odd source ratios (e.g., 800x600) will forcefully clamp the ladder to nearest standard sizes to avoid macroblocking artifacting.
   - **Event emitted**: `package_task` (once all individual MP4 renditions are complete)

4. **DASH Packaging & DRM (`packager`)**
   - **Action**: The `packager` consumes `package_task`.
   - **Process**: It intakes all generated standard `mp4` renditions and converts them into fragmented MP4s (`fMP4`) conforming to the DASH manifest standard (`stream.mpd`). Each size becomes short files of about 6 seconds, in a new folder for each packaging, so that a CDN can keep them. It introduces encryption during this fragmenting phase. The status becomes `PACKAGING`. 
   - **Event emitted**: `thumbnail_task`

5. **Thumbnail Generation (`thumbnailer`)**
   - **Action**: The `thumbnailer` consumes `thumbnail_task`.
   - **Process**: Extracts 20 uniform frame captures from the first 30% of the video to construct a rich, hover-scrubbable timeline asset. The status becomes `THUMBNAILING`.
   - **Event emitted**: None. The service marks the database as `READY_TO_PUBLISH` / `PUBLISHED`.

---

## Technical Caveats & Details

### Digital Rights Management (DRM)
This pipeline deploys W3C ClearKey Encryption via Google's `shaka-packager`. 
- **Encryption Process**: Instead of standard HLS streaming, we use CENC (Common Encryption). Every single video gets its own *cryptographically unique* Key ID and Key generated dynamically. 
- **Caveat (Security vs. Complexity)**: ClearKey is an AES-128 symmetrical encryption method. While it successfully prevents trivial user-end downloading (e.g., sniffing `.mp4` URLs via developer tools), it is *not* a hardware-level DRM like Google Widevine or Apple FairPlay. Because the decryption keys are delivered in plaintext to the browser's EME (Encrypted Media Extensions) memory over an authenticated HTTPS `/api/videos/:id/drm-keys` route, highly advanced users can still dump the CENC keys. For a true enterprise solution, the API key server must be integrated with a licensing authority (like Axinom or EZDRM).

### Storage & Filesystem Limitations
- **Volume Mounts**: The pipeline relies on a shared `data/storage` Docker volume representing an NFS standard. In a production cloud scenario, the `file://` scheme must be migrated to a direct `gs://` (GCS) or `s3://` (AWS) streaming logic. 
- **Worker Concurrency**: The `transcoder` and `analyzer` utilize child process invocations. Running this stack locally will heavily consume CPU cores.

### Video Player Integration (Vidstack + dash.js)
- **Playback Architecture**: We utilize `Vidstack` mapped to a custom `dash.js` provider in the frontend.
- **Why DASH?**: Unlike standard `.mp4` `<video>` elements, DASH streams allow dynamic resolution shifting (Adaptive Bitrate) and encrypted memory playback.
- **Caveat (Initialization Timing)**: The dash.js player must be forcefully hooked into the ClearKey protection schema *before* it begins fetching the manifest. The `drm-keys` API endpoint is critical; if the keys are fetched synchronously *after* the DASH engine tries to parse the video fragments, playback will instantly crash.
- **Apple Devices**: Standard Safari on iOS historically blocks native DASH playback in favor of HLS. Since we are strictly using DASH CENC for ClearKey, playback support on mobile iOS requires `managedMediaSource` (MMS) polyfills or falling back to a non-encrypted `.mp4`. Be aware of this restriction if targeting 100% iOS mobile coverage.

---

## Running it on your own server

OpenVOD runs in Docker, on Linux as well as on macOS. This builds and starts it on [http://localhost:5173](http://localhost:5173), for browsers on the same computer only:

```bash
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d --build
```

### Reaching it from other devices

**OpenVOD has no sign-in**: everyone who can open it can also delete videos. So `docker compose up -d --build`, without the second file, opens no port at all. The way in is then a proxy or a tunnel that asks for a sign-in, in the same Compose network. Put it in a file called `docker-compose.override.yml`, which Compose adds by itself and git ignores:

```yaml
services:
  tunnel:
    image: your/tunnel
    # The page and the API are both at this address, inside the network
    command: ["http://client:5173"]
    restart: unless-stopped
```

- **Use HTTPS**: browsers only allow encrypted playback, and copies of unfinished uploads, on `localhost` or over HTTPS.
- On Linux, programs on the server itself can still reach the containers at their own addresses. Other devices in the local network can not.
- **To look into the database**: `docker compose exec postgres psql -U postgres`. Adminer is part of the development setup.

### Keeping it running

To update, get the new version with `git pull` and run the command that you started it with again. Always with `--build`: the containers run finished images and do not see changed files. Uploads and downloads that are running go on after the update. Wait until no video is being converted.

- **Processor**: the packager's image contains a program for x86-64. An ARM machine has to emulate it, as Docker Desktop does.
- **Limits**: one video is converted at a time, one size after another, and others wait. That takes at most 2 processors and 2 GB of memory, and gives way to other programs. For other limits, put these lines in `.env`. When a video needs more memory, its page says so. The rest of OpenVOD may take up to 1.7 GB, and usually takes much less.

  ```bash
  CONVERT_CPUS=2
  CONVERT_MEMORY=2g
  ```

- **Room on the disk**: a size is only converted while twice the size of the original and 2 GB more are free. Otherwise the page of the video says how much is missing.
- **After a restart of the computer** everything starts again with Docker, unless it was stopped with `docker compose stop` or `down`. Docker Desktop has to be set to start when you sign in.
- **Computers that go to sleep**: on macOS, `./keep-awake/keep-awake.sh install` installs a small helper that keeps the computer awake on power while the switch on the settings page is on. `uninstall` removes it. On Linux, turn off sleep in the system.
- **On the home screen**: on an iPhone, open OpenVOD in Safari, tap Share and choose "Add to Home Screen". The icon is drawn from `services/client/icon/icon.svg` with `bun run icon`.
- **Copies on a second disk**: off by default. Make a folder on the disk, put these lines in `.env`, run `docker compose up -d --build` and choose "Use this folder" on the settings page. The API then only starts while the disk is connected.

```bash
COMPOSE_FILE=docker-compose.yml:docker-compose.second-disk.yml
SECOND_DISK=/mnt/backup/vod
```

With `COMPOSE_FILE`, Compose adds no other file by itself. Put `docker-compose.local.yml` or `docker-compose.override.yml` in that line as well if you use one of them.

---

## Local Development Context

### Accessing the App
The development setup mounts the source, so that every change shows at once. It uses the same data as the finished build, so only one of them can run. The page is on [http://localhost:5173](http://localhost:5173), Adminer on port 8080 and the database on port 5432, all of them only on this computer. A tunnel from `docker-compose.override.yml` is not part of it.

```bash
# Install root/workspace dependencies
nvm use
bun install

# Start for development, with docker-compose.dev.yml
bun run docker:dev

# Back to the finished build, without any port, or open on this computer
bun run docker:up
bun run docker:local

# Rebuild and start fresh (Reset Database & Storage), as the finished build
bun run docker:reset

# Tear down
bun run docker:down
```
