/** The converted files that a complete package needs and that are not there */
export const missingSizes = (targets: number[], files: string[]) => targets.filter(size => !files.includes(`${size}p.mp4`));
