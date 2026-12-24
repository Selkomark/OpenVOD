# Films with surround sound

A film with 5.1 sound was converted without any error, but no browser played it.

- **Every video now gets stereo sound.** The converter kept the six channels. For the common layout with side speakers, AAC then describes the channels in a way that browsers refuse, and they refuse the whole video with it. The original keeps its sound.
- **The page says when a video could not be played**, instead of showing for ever that it is loading.
- A video that was converted before has to be converted again. Its original is all that is needed.
- The converter's test makes such a film and needs `ffmpeg`, which the transcoder's image has: `docker run --rm -v ./services/transcoder/src:/app/services/transcoder/src:ro <image of the transcoder> bun test`.
