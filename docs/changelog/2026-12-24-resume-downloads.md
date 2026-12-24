# Downloads go on after a reload

A video on its way to Photos was lost when the page loaded again, for example after a look at another app.

## The reload

- Vite's development server, which also serves OpenVOD in Docker, reloads a page that has lost its connection to the server and finds it again. A phone can cut that connection while another app is open.
- **The page now only connects again.** It still loads again when the server was restarted, as its code may be another one. This is in `vite.dev.config.ts`, which adds to `vite.config.ts`, so own changes there keep working. `docker compose restart client` is enough to use it.
- It changes one line of Vite's own client. A version of Vite where that line looks different gives a warning and behaves as before.
- A phone can also close the page by itself when it needs the memory. Nothing prevents that, so downloads have to survive it.

## Videos for Photos

- **Every finished piece of 8 MB is kept in the browser**, in a database of its own. After a reload the download goes on by itself with the missing pieces. The page never holds the whole video in its memory.
- **It no longer belongs to the dialog.** Every page shows how far it is, and a tap opens the list. A video that is ready waits there, also after a reload, until the phone has taken it or it is removed.
- The pieces are removed after sharing, but not when the visitor closes the share sheet. Pieces that belong to nothing are removed when OpenVOD opens.
- **Pieces of different versions of a file are never joined.** If a video was changed meanwhile, it starts over and says so. If it was deleted, OpenVOD says that and removes the pieces.
- **A sign-in page is never taken for a piece.** The download pauses, keeps what it has, and goes on after signing in again.
- Before it starts, OpenVOD checks whether there is enough room. When the browser refuses to keep a piece, as private windows can, it goes on in memory and asks to keep the page open.
- Only one tab loads, as with uploads. Both use the same code for that, for the kept files and for the speed. It is in `src/keeping`.
- **Nothing is loaded in the background.** iOS stops a page while another app is open. The download goes on when the visitor returns.
- "Save to Files" and other devices use the downloads of the browser, which a reload does not stop.
