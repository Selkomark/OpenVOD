import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import { Killed, runInTurn, threads } from './turn';

// Needs flock, which every Linux image has. In a worker's image it always runs.
const here = Bun.which('flock') ? test : test.skip;

let folder = '';
beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'turn-'));
  process.env.TURN_FILE = path.join(folder, 'turn', 'lock');
});
afterAll(async () => {
  delete process.env.TURN_FILE;
  await rm(folder, { recursive: true, force: true });
});

here('runs one program at a time, also after one was killed', async () => {
  const log = path.join(folder, 'log');
  const job = (name: string) => runInTurn('sh', ['-c', `echo start-${name} >> ${log}; sleep 0.3; echo end-${name} >> ${log}`]);
  await expect(runInTurn('sh', ['-c', 'kill -9 $$'])).rejects.toBeInstanceOf(Killed);
  await Promise.all([job('a'), job('b'), job('c')]);
  const lines = (await readFile(log, 'utf8')).trim().split('\n');
  expect(lines).toHaveLength(6);
  for (let i = 0; i < 6; i += 2) expect(lines[i + 1]).toBe(lines[i].replace('start', 'end'));
});

here('passes on what the program says, and that it failed', async () => {
  let said = '';
  let problem = '';
  await runInTurn('sh', ['-c', 'echo hello; echo oh >&2'], { onOutput: t => { said += t; }, onProblem: t => { problem += t; } });
  expect([said, problem]).toEqual(['hello\n', 'oh\n']);
  await expect(runInTurn('sh', ['-c', 'exit 3'])).rejects.toThrow('sh exited with code 3');
});

here('gives the program a low priority and lets the system stop it first', async () => {
  let said = '';
  await runInTurn('sh', ['-c', 'nice; cat /proc/self/oom_score_adj'], { onOutput: t => { said += t; } });
  expect(said.trim().split('\n')).toEqual(['10', '1000']);
});

test('uses as many threads as it may use processors, and at least one', () => {
  const before = process.env.CONVERT_CPUS;
  const given = (cpus?: string) => { if (cpus === undefined) delete process.env.CONVERT_CPUS; else process.env.CONVERT_CPUS = cpus; return threads(); };
  expect([given(), given('4'), given('1.5'), given('0.5'), given('nonsense')]).toEqual(['2', '4', '2', '1', '2']);
  if (before === undefined) delete process.env.CONVERT_CPUS; else process.env.CONVERT_CPUS = before;
});
