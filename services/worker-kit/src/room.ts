import fs from 'fs/promises';

const GB = 1024 ** 3;
/** Stays free for the database and for uploads */
const SPARE = 2 * GB;

export class NoRoom extends Error {}

export const checkRoom = (needed: number, free: number) => {
  if (free < needed + SPARE) {
    throw new NoRoom(`There is not enough room on the server's disk: ${((needed + SPARE) / GB).toFixed(1)} GB is needed, ${(free / GB).toFixed(1)} GB is free.`);
  }
};

/** Fails when the disk of this folder has no room for that many bytes, instead of filling it */
export async function needRoom(folder: string, bytes: number) {
  checkRoom(bytes, freeIn(await fs.statfs(folder)));
}

/** Free space is counted in units of `frsize`. A folder of a Mac in Docker has a `bsize` that is 256 times as large. */
export const freeIn = ({ bavail, bsize, frsize }: { bavail: number; bsize: number; frsize?: number }) => bavail * (frsize || bsize);
