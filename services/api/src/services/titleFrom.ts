/** The first title of a video: its file name without the extension */
export const titleFrom = (filename: string) => filename.replace(/\.[a-z0-9]{1,5}$/i, '') || filename;
