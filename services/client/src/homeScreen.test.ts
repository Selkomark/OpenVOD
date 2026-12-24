import { describe, expect, test } from 'vitest';
import page from '../index.html?raw';
import manifestText from '../public/manifest.webmanifest?raw';

const manifest = JSON.parse(manifestText);

/** The address in the link with this rel, and the other attributes of the link */
const link = (rel: string) => page.match(new RegExp(`<link rel="${rel}"[^>]*>`))![0];
const meta = (name: string) => page.match(new RegExp(`<meta name="${name}" content="([^"]*)"`))?.[1];

/** What the header of a PNG says. Fails for anything that is not one inside the address itself. */
function readPng(address: string) {
  const start = 'data:image/png;base64,';
  expect(address.startsWith(start)).toBe(true);
  const bytes = Uint8Array.from(atob(address.slice(start.length)), c => c.charCodeAt(0));
  expect([...bytes.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const header = new DataView(bytes.buffer);
  return { width: header.getUint32(16), height: header.getUint32(20), colourType: bytes[25], size: bytes.length };
}

const RGB = 2; // Without transparency, which iOS would fill with black

describe('on the home screen', () => {
  test('the name is OpenVOD, whatever the title of the page is', () => {
    expect(meta('apple-mobile-web-app-title')).toBe('OpenVOD');
    expect(meta('application-name')).toBe('OpenVOD');
    expect(page).toContain('<title>OpenVOD</title>');
    expect(manifest).toMatchObject({ name: 'OpenVOD', short_name: 'OpenVOD' });
  });

  test('the icon is in the page itself, as browsers load icons without the cookie of a sign-in', () => {
    const icon = readPng(link('apple-touch-icon').match(/href="([^"]*)"/)![1]);
    expect(icon).toMatchObject({ width: 180, height: 180, colourType: RGB });
    expect(icon.size).toBeLessThan(8_000);
  });

  test('the manifest is loaded with the cookie, and has its icons in itself', () => {
    expect(link('manifest')).toContain('href="/manifest.webmanifest"');
    expect(link('manifest')).toContain('crossorigin="use-credentials"');
    expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(['192x192', '512x512']);
    for (const { src, sizes, type } of manifest.icons) {
      const icon = readPng(src);
      expect(type).toBe('image/png');
      expect(`${icon.width}x${icon.height}`).toBe(sizes);
      expect(icon.colourType).toBe(RGB);
    }
  });

  test('it opens as an app of its own, at the start page', () => {
    expect(manifest).toMatchObject({ id: '/', start_url: '/', scope: '/', display: 'standalone', background_color: '#1c141f', theme_color: '#1c141f' });
    expect(meta('theme-color')).toBe('#1c141f');
  });
});
