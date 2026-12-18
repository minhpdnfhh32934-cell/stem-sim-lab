// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { expect, it } from 'vitest';
import config from '../../vite.config';

// The recordings lie inside the project folder, and a dev server hands out any file there: the
// app's own `fs.deny` is tried on a made-up project (never on the real folder).
it('the dev server does not hand out recordings or the Android signing files', async () => {
  // On the drive of the checkout: Vite's /@fs/ reads only the drive it was started on.
  const root = mkdtempSync(resolve('node_modules', '.simlab-project-'));
  const raw = join(root, 'scripts', 'data', 'gesture_training', 'raw', 'P1');
  mkdirSync(raw, { recursive: true });
  writeFileSync(join(raw, 'S1.jsonl'), 'coordinates\n');
  writeFileSync(join(root, 'scripts', 'plain.txt'), 'ordinary\n');
  // .gitignore keeps these out of git; the release-signing checkout holds them.
  const android = join(root, 'src-tauri', 'gen', 'android');
  mkdirSync(android, { recursive: true });
  const signing = ['keystore.properties', 'release.jks', 'release.keystore'];
  for (const name of signing) writeFileSync(join(android, name), 'coordinates\n');
  const deny = config.server?.fs?.deny ?? [];
  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    server: { port: 0, host: '127.0.0.1', fs: { deny } },
  });
  try {
    await server.listen();
    const { port } = server.httpServer?.address() as AddressInfo;
    const get = (path: string) => fetch(`http://127.0.0.1:${String(port)}${path}`);
    expect(await (await get('/scripts/plain.txt')).text()).toContain('ordinary');
    const abs = root.replaceAll('\\', '/').replace(/^\//, '');
    expect((await get(`/@fs/${abs}/scripts/plain.txt`)).status).toBe(200);
    const files = [
      'scripts/data/gesture_training/raw/P1/S1.jsonl',
      ...signing.map((name) => `src-tauri/gen/android/${name}`),
    ];
    for (const file of files)
      for (const path of [
        `/${file}`,
        `/${file}?raw`,
        `/${file}?import&raw`,
        `/@fs/${abs}/${file}`,
      ]) {
        const res = await get(path);
        expect(res.status, path).toBe(403);
        expect(await res.text()).not.toContain('coordinates');
      }
    // Vite's own list is replaced, not extended, by ours: its entries must still be there.
    expect(deny).toEqual(expect.arrayContaining(['.env', '.env.*', '**/.git/**']));
  } finally {
    await server.close();
    rmSync(root, { recursive: true, force: true });
  }
});
