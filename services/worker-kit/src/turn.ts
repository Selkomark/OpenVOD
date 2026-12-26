import { spawn } from 'child_process';
import fs from 'fs/promises';
import path from 'path';

/** On a volume that all workers share, so that only one of them converts at a time */
const turnFile = () => process.env.TURN_FILE || '/app/turn/lock';

/** ffmpeg otherwise starts as many threads as the computer has cores, also when it may only use two, and each takes memory */
export const threads = () => String(Math.max(1, Math.ceil(Number(process.env.CONVERT_CPUS) || 2)));

/** The system stopped the program, which it does when the container reaches its memory limit */
export class Killed extends Error {}

export interface Listeners {
  onOutput?: (text: string) => void;
  /** Without it, messages go to the container's log */
  onProblem?: (text: string) => void;
}

/**
 * Runs a heavy program once no other worker runs one. The system gives the turn back when the program ends, however
 * that happens. It has a low priority, and is the first to go when memory runs out, so that the worker can tell.
 */
export async function runInTurn(program: string, args: string[], { onOutput, onProblem }: Listeners = {}): Promise<void> {
  const file = turnFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  return new Promise((resolve, reject) => {
    const child = spawn(
      'flock',
      ['--no-fork', file, 'choom', '-n', '1000', '--', 'nice', '-n', '10', program, ...args],
      // A pipe that nobody reads fills up, and the program then stops for ever
      { stdio: ['ignore', onOutput ? 'pipe' : 'ignore', onProblem ? 'pipe' : 'inherit'] },
    );
    child.stdout?.on('data', data => onOutput!(data.toString()));
    child.stderr?.on('data', data => onProblem!(data.toString()));
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (code === 0) resolve();
      else if (signal === 'SIGKILL') reject(new Killed(`${program} was stopped by the system`));
      else reject(new Error(`${program} exited with ${signal ?? `code ${code}`}`));
    });
  });
}
