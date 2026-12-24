# Take along

Third of four steps of the new vod.

## Several uploads

- **One queue per browser, one file at a time.** The list and copies of the next files, at most 4 GB, are kept in the browser, so that uploads go on after a refresh. A file without a copy has to be chosen again and then goes on where it stopped. Files behind it do not wait for that.
- **Only one tab uploads.** Another one says so, and takes over when the first is closed.
- **What the API has for certain is remembered too**, so that a refresh shows the progress at once instead of 0%. Pieces take about three seconds, whatever the connection, which is the most that a refresh sends again.
- A row says when the browser has no copy yet, because a refresh would then need the file again. Making the copy takes a second or two for 1.5 GB, and is refused in private windows of Safari.
- **Parts of different files are never joined.** An iPhone converts videos from Photos, and possibly not the same way each time. If the chosen file is not the same one, vod says so and asks before it starts over.
- Speed and time left come from the last 15 seconds. They are not shown while there is no connection.
- An upload that the API threw away after a day starts again by itself. The API did not change.

## Saving to the iPhone

- A download on an iPhone goes to Files. **Only the share sheet puts a video in Photos**, and Safari opens it only right after a tap. So vod loads the video first and then asks for a second tap.
- The video is loaded in pieces of 8 MB. A lost connection costs one piece, and the phone does not need the whole video in its memory.
- Other devices download the file directly.

## Keeping the server awake

- vod runs in containers, which can not keep the server awake. `keep-awake/keep-awake.sh` does that on macOS, with `caffeinate -s`, while the switch in the settings is on and the computer is on power. There is no helper for Linux, where sleep can be turned off in the system.
- **It is not installed by itself.** `./keep-awake/keep-awake.sh install` starts it at every login, `uninstall` removes it, and `status` tells what it does.
- It reports to the API every 20 seconds, so that the settings page can tell whether it is running.
- **Closing the lid still puts a laptop with macOS to sleep**, unless a display, a keyboard and a mouse are connected as well.

Migration `0008_settings` adds a table for settings.
