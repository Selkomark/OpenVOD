/** The extension becomes part of a path that workers pass to a shell, so only plain ones are kept */
export function fileExtension(filename: string): string {
  return /\.([a-z0-9]{1,5})$/i.exec(filename)?.[1] ?? 'mp4';
}
