import { expect, test } from 'vitest';
import client from 'vite/dist/client/client.mjs?raw';
import { changeClient } from './stayOnReconnect';

test('the installed version of Vite connects again instead of reloading', () => {
  const changed = changeClient(client)!;
  expect(changed).toContain('await connectAgain(protocol, hostAndPath);');
  // What the new code relies on
  for (const part of ['let socket;', 'const wsToken = ', 'function wait(ms)', 'async function waitForSuccessfulPing(', 'function setupWebSocket(protocol, hostAndPath, onCloseWithoutOpen)']) {
    expect(client).toContain(part);
  }
});

test('leaves a version that it does not know as it is', () => {
  expect(changeClient('location.reload();')).toBeNull();
});
