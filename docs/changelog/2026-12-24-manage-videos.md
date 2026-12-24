# Manage videos

First of four steps of the new vod: manage, watch, take along, save space.

## Decisions

- **A title of its own.** Each video has a title, description, filming date and cover. The title starts as the file name. Changing it never touches files.
- **Trash first.** Deleting moves a video to the trash at once, with Undo. "Delete forever" asks first. The API empties what has been there for 30 days, with all files.
- **Deleted for good stays deleted.** A purged video leaves its id behind, so that a service that was still working on it can not bring its files back. The API looks for such files each hour and removes them.
- **One converted file per video.** After packaging only the largest file up to 1080p stays, for downloads. Everything else can be made again from the original.
- **An original can only be deleted when the video plays** and has its package and its download copy.
- **Requests from other websites can not change anything.** vod has no sign-in, so the API refuses changes that a browser sends from another site.

## Updating

Migration `0006_manage_videos` runs when the API starts, and only adds columns and a table. Then, once:

```bash
docker compose exec analyzer bun src/backfillDates.ts   # filming dates from the files
docker compose exec api bun run remove-converted        # lists converted files that nobody needs
docker compose exec api bun run remove-converted --remove
```
