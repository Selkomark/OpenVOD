/** Without characters that file names can not have, and not twice the same */
export function fileName(title: string, taken: string[]) {
  const name = title.replace(/[/\\:*?"<>|\u0000-\u001f]/g, ' ').trim() || 'video';
  for (let i = 1; ; i++) {
    const file = `${name}${i > 1 ? ` ${i}` : ''}.mp4`;
    if (!taken.includes(file)) return file;
  }
}
