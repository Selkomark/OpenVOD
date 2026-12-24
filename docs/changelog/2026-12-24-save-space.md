# Save space

Last of four steps of the new vod.

## Space

- The settings show what the originals, the copies for watching and downloading, and the pictures use, in total and per video, and how much of it is in the trash.
- Originals can be deleted there, one or several, after a question. The API only does it for videos that are packaged and have a copy to download.

## Highest quality

- **The copies of new uploads are never larger than the chosen quality.** The transcoder asks the API for it when it starts with a video, and tries again later if it gets no answer. Videos that are already there do not change.
- A video smaller than the chosen quality keeps its own size, as nothing is ever made larger.

## Second disk

- **Off by default.** `docker-compose.second-disk.yml` adds the folder, set in `.env`. It is a file of its own, so that nothing changes for those who do not use it.
- Copies start after "Use this folder" in the settings. That puts a marker in the folder. **Without the marker nothing is written**, because the path of a disk that is not connected can lead to a folder on the server's own disk.
- An original is copied once its video is ready, and every hour vod looks for missing copies. Each copy is read again and compared before it gets its name. Later checks only compare the size, so damage that leaves the size alone is not noticed.
- **vod never deletes a copy**, also not when the video or its original is deleted. 500 MB stay free on the disk.
- Copies have the name of the file and the id of the video, so that they can be found without vod.
- Docker does not start the API while the disk is not connected. A disk that is pulled out later only stops the copying.

Migration `0009_second_disk` adds when an original was copied, and under which name.
