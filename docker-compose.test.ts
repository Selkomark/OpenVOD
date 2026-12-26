import { expect, test } from 'bun:test';

interface Service { ports?: string[]; network_mode?: string; mem_limit?: string; memswap_limit?: string; volumes?: string[] }
const servicesOf = async (file: string) =>
  Object.entries((Bun.YAML.parse(await Bun.file(`${import.meta.dir}/${file}`).text()) as { services: Record<string, Service> }).services);

const FINISHED = ['docker-compose.yml', 'docker-compose.second-disk.yml'];
const ON_THIS_COMPUTER = ['docker-compose.local.yml', 'docker-compose.dev.yml'];

// OpenVOD has no sign-in, and Docker opens ports past the firewall of the computer
test('the finished build opens no port', async () => {
  for (const file of FINISHED) {
    const services = await servicesOf(file);
    expect(services.length).toBeGreaterThan(0);
    expect(services.filter(([, s]) => s.ports || s.network_mode).map(([name]) => `${file}: ${name}`)).toEqual([]);
  }
});

test('the other setups open ports only to the computer itself', async () => {
  for (const file of ON_THIS_COMPUTER) {
    const services = await servicesOf(file);
    const ports = services.flatMap(([, s]) => s.ports ?? []);
    expect(ports.length).toBeGreaterThan(0);
    expect(ports.filter(port => !String(port).startsWith('127.0.0.1:'))).toEqual([]);
    expect(services.filter(([, s]) => s.network_mode)).toEqual([]);
  }
});

test('every service has a memory limit and no swap beyond it, and the converters share one turn', async () => {
  const services = await servicesOf('docker-compose.yml');
  expect(services.filter(([, s]) => !s.mem_limit || s.mem_limit !== s.memswap_limit).map(([name]) => name)).toEqual([]);
  const sharing = services.filter(([, s]) => s.volumes?.includes('turn:/app/turn')).map(([name]) => name);
  expect(sharing.sort()).toEqual(['packager', 'thumbnailer', 'transcoder']);
});
