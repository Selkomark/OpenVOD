const EDGE = 1024 * 1024;

/** Tells whether a file that is chosen again is the same one. Its date is no help: iPhones hand out new copies. */
export async function fingerprintOf(file: Blob): Promise<string | null> {
  if (!crypto.subtle) return null; // Not on plain http
  const edges = await new Blob([file.slice(0, EDGE), file.slice(-EDGE)]).arrayBuffer();
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', edges))].map(b => b.toString(16).padStart(2, '0')).join('');
}
