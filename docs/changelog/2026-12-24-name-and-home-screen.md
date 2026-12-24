# The name OpenVOD, and the home screen

- **The app is called OpenVOD everywhere**, also in messages, page titles and what the helper prints. Technical names stay as they are, because changing them would lose something: the lock for uploads, the marker on the second disk, the helper's name and folder on macOS, and the names of the queue.
- On a home screen it has the name OpenVOD, whatever page it was added from, and its own icon. It opens as an app, without the bar of the browser.
- **The icons are inside `index.html` and the manifest**, not files of their own. Browsers load icons without cookies, so behind a sign-in page they would get that page and show a wrong icon. For the same reason the link to the manifest asks for cookies.
- `services/client/icon/icon.svg` is the source. After a change, run `bun run icon` in `services/client`, which writes both files.
- Without the bar of the browser, the pages keep clear of the clock, the notch and the bar at the bottom, on phones and tablets.
