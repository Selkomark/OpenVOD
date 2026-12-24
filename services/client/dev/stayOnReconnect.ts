import type { Plugin } from 'vite';

const RELOAD = /await waitForSuccessfulPing\(protocol, hostAndPath\);\s*location\.reload\(\);/;

/**
 * Vite's page reloads itself when it has lost its connection to the server and finds the server again. A phone cuts that
 * connection whenever the visitor looks at another app, so every return would reload the page.
 * With this it only connects again, unless the server has really been restarted.
 */
export const stayOnReconnect = (): Plugin => ({
  name: 'stay-on-reconnect',
  apply: 'serve',
  transform(code, id) {
    if (!/\/vite\/dist\/client\/client\.mjs/.test(id)) return;
    const changed = changeClient(code);
    if (!changed) this.warn('This version of Vite is not known: pages reload after a lost connection.');
    return changed;
  },
});

export function changeClient(code: string) {
  if (!RELOAD.test(code)) return null;
  return code.replace(RELOAD, 'await connectAgain(protocol, hostAndPath);') + `
async function connectAgain(protocol, hostAndPath) {
  for (;;) {
    await waitForSuccessfulPing(protocol, hostAndPath);
    // The server has a new token each time it starts
    const answer = await fetch(import.meta.url, { cache: "no-store" }).then((res) => res.text()).catch(() => "");
    if (answer.includes(JSON.stringify(wsToken))) break;
    if (answer.includes("const wsToken = ")) return location.reload();
    // Something else answers, such as a sign-in page
    await wait(5000);
  }
  await wait(500);
  socket = setupWebSocket(protocol, hostAndPath);
}
`;
}
