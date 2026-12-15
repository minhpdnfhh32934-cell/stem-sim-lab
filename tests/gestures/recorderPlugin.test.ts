// @vitest-environment node
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import {
  createServer,
  request,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createSaveHandler,
  dataRoot,
  saveLine,
  targetPath,
} from '../../scripts/gestures/recorderPlugin';
import type { GestureLine } from '../../src/input/hand/dev/schema';
import { MAX_BODY, MOTION_LABELS, POSE_LABELS } from '../../src/input/hand/gestureProtocol';

const header = {
  kind: 'session',
  format: 'simlab-gestures',
  version: 1,
  protocol: 1,
  participant: 'P1',
  session: 1,
  lighting: 'normal',
  mainHand: 'right',
  mediapipe: '1.2.3',
  poseLabels: [...POSE_LABELS],
  motionLabels: [...MOTION_LABELS],
  consent: true,
};
const take = (n: number, latencyMs = 20) => ({
  kind: 'take',
  n,
  task: 'pose',
  label: 'pinch',
  hand: 'main',
  durationMs: 8000,
  cueMs: null,
  hz: 0,
  aspect: 1.333,
  latencyMs,
  frames: [{ t: 0, h: null, a: null }],
});

let dir: string;
let server: Server;
const serve = async (root: string | null): Promise<void> => {
  server = createServer(createSaveHandler(root));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
};
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'simlab-gestures-'));
  await serve(dir);
});
afterEach(async () => {
  await new Promise((done) => server.close(done));
  rmSync(dir, { recursive: true, force: true });
});

const GOOD = {
  host: 'localhost:1420',
  origin: 'http://localhost:1420',
  'x-simlab-dev': 'gestures',
  'x-simlab-file': 'raw/P1/S1',
  'content-type': 'application/json',
};
/** node:http, not fetch: fetch does not let a test set `Origin`. */
function send(
  body: unknown,
  over: Record<string, string | undefined> = {},
  method = 'POST',
): Promise<{ status: number; body: Record<string, unknown> }> {
  const headers = Object.fromEntries(
    Object.entries<string | undefined>({ ...GOOD, ...over }).filter(
      (e): e is [string, string] => e[1] !== undefined,
    ),
  );
  return new Promise((done, fail) => {
    const req = request(
      { port: (server.address() as AddressInfo).port, host: '127.0.0.1', method, headers },
      (res) => {
        let text = '';
        res.on('data', (c: Buffer) => (text += c.toString()));
        res.on('end', () => {
          done({ status: res.statusCode ?? 0, body: JSON.parse(text) as Record<string, unknown> });
        });
      },
    );
    req.on('error', fail);
    req.end(typeof body === 'string' ? body : JSON.stringify(body));
  });
}
const file = () => join(dir, 'raw', 'P1', 'S1.jsonl');
const lines = () => readFileSync(file(), 'utf8').trimEnd().split('\n');

describe('who may save', () => {
  it.each([
    ['another site', { origin: 'https://evil.example' }, 403],
    ['a rebound host name', { origin: 'http://evil.example:1420', host: 'evil.example:1420' }, 403],
    ['another local port', { origin: 'http://localhost:3000' }, 403],
    ['the other loopback name', { origin: 'http://127.0.0.1:1420' }, 403],
    ['no origin', { origin: undefined }, 403],
    ['no custom header', { 'x-simlab-dev': undefined }, 403],
    ['a form content type', { 'content-type': 'text/plain' }, 415],
  ])('refuses %s', async (_name, over, status) => {
    expect((await send(header, over)).status).toBe(status);
    expect(existsSync(file())).toBe(false);
  });

  it.each(['GET', 'PUT', 'DELETE'])('has no %s', async (method) => {
    await send(header);
    expect((await send('', {}, method)).status).toBe(405);
    expect(lines()).toHaveLength(1);
  });

  it('refuses another machine on the network, whatever its headers say', () => {
    const answer = vi.fn();
    const req = { method: 'POST', headers: GOOD, resume: vi.fn(), on: vi.fn() };
    const res = { headersSent: false, writeHead: answer, end: vi.fn() };
    const from = (remoteAddress: string) => {
      createSaveHandler(dir)(
        { ...req, socket: { remoteAddress } } as unknown as IncomingMessage,
        res as unknown as ServerResponse,
      );
    };
    from('192.168.1.20');
    expect(answer).toHaveBeenCalledWith(403, expect.anything());
    expect(req.on).not.toHaveBeenCalled();
    from('::1');
    expect(answer).toHaveBeenCalledOnce();
  });

  it('refuses everything in a linked worktree', async () => {
    await new Promise((done) => server.close(done));
    await serve(null);
    expect(await send(header)).toEqual({ status: 403, body: { error: 'worktree' } });
  });
});

describe('what may be saved', () => {
  it('refuses text that is not JSON, an unknown key and a missing consent', async () => {
    expect((await send('{')).body.error).toBe('json');
    expect((await send({ ...header, name: 'x' })).body.error).toBe('line');
    expect((await send({ ...header, consent: false })).body.error).toBe('line');
    expect(existsSync(file())).toBe(false);
  });

  it('refuses a body over the limit', async () => {
    expect((await send('x'.repeat(MAX_BODY + 1))).status).toBe(413);
  });

  it.each([
    'raw/../S1',
    'raw/P1/S3',
    'raw/P10/S1',
    'raw/P1/S1/..',
    'raw/P1\\S1',
    'P1/S1',
    'derived/P1/S1',
    '',
  ])('refuses the file code "%s"', async (code) => {
    expect((await send(header, { 'x-simlab-file': code })).status).toBe(400);
    expect(existsSync(file())).toBe(false);
  });

  it('refuses a second trial, whose header matches its file', async () => {
    const second = await send({ ...header, session: 2 }, { 'x-simlab-file': 'pilot/P1/S2' });
    expect(second.status).toBe(400);
    expect(existsSync(join(dir, 'pilot'))).toBe(false);
  });

  it('refuses a header for another file than the one named', async () => {
    expect((await send(header, { 'x-simlab-file': 'raw/P2/S1' })).status).toBe(400);
    expect(existsSync(join(dir, 'raw', 'P2'))).toBe(false);
  });

  it('keeps a trial apart from the recordings that train', async () => {
    expect((await send(header, { 'x-simlab-file': 'pilot/P1/S1' })).status).toBe(201);
    expect(existsSync(join(dir, 'pilot', 'P1', 'S1.jsonl'))).toBe(true);
    expect(existsSync(file())).toBe(false);
  });

  it('targetPath refuses to leave the folder', () => {
    expect(() => targetPath(join(dir, 'raw'), '..', 1)).toThrow();
    expect(targetPath(join(dir, 'raw'), 'P1', 1)).toBe(file());
  });
});

describe('the order of lines', () => {
  it('writes header, takes and a discard, one JSON object per line', async () => {
    expect(await send(header)).toEqual({ status: 201, body: { nextN: 1, done: [] } });
    expect((await send(take(1))).status).toBe(201);
    expect((await send({ kind: 'discard', n: 1 })).status).toBe(201);
    expect((await send(take(2))).status).toBe(201);
    expect(lines().map((l) => (JSON.parse(l) as { kind: string }).kind)).toEqual([
      'session',
      'take',
      'discard',
      'take',
    ]);
  });

  it('goes on after a reload: above the highest number, with the items that still count', async () => {
    await send(header);
    await send(take(1));
    await send({ kind: 'discard', n: 1 });
    await send(take(4));
    expect(await send(header)).toEqual({
      status: 200,
      body: { nextN: 5, done: ['pose/pinch/main'] },
    });
    expect(lines()).toHaveLength(4);
  });

  it('refuses another header in a file that has one', async () => {
    await send(header);
    expect((await send({ ...header, lighting: 'dim' })).body.error).toBe('header');
    expect(lines()).toHaveLength(1);
  });

  it('refuses a take before the header', async () => {
    expect((await send(take(1))).body.error).toBe('noHeader');
    expect(existsSync(file())).toBe(false);
  });

  it('answers a repeated line without writing it twice, and refuses a reused number', async () => {
    await send(header);
    await send(take(1));
    expect(await send(take(1))).toEqual({ status: 200, body: { duplicate: true } });
    expect((await send(take(1, 21))).status).toBe(409);
    expect(lines()).toHaveLength(2);
  });

  it('refuses to discard a take that is not there', async () => {
    await send(header);
    expect((await send({ kind: 'discard', n: 1 })).status).toBe(409);
    expect(lines()).toHaveLength(1);
  });

  it('refuses an older number, take or discard: another window went on in the same file', async () => {
    await send(header);
    await send(take(1));
    await send(take(3));
    expect((await send(take(2))).body.error).toBe('number');
    expect((await send({ kind: 'discard', n: 1 })).body.error).toBe('number');
    expect((await send({ kind: 'discard', n: 3 })).status).toBe(201);
    expect(lines()).toHaveLength(4);
  });

  it('refuses to append to a damaged file and leaves it as it is', async () => {
    await send(header);
    const half = `${readFileSync(file(), 'utf8')}{"kind":"take","n":1`;
    writeFileSync(file(), half);
    expect((await send(take(1))).body.error).toBe('damaged');
    expect((await send(header)).body.error).toBe('damaged');
    expect(readFileSync(file(), 'utf8')).toBe(half);
  });
});

describe('a file that is not what it should be', () => {
  it.each([
    ['without a header', [take(1)]],
    ["with another person's header", [{ ...header, participant: 'P2' }]],
    ['with two headers', [header, header]],
  ])('refuses to append to one %s', async (_name, content) => {
    mkdirSync(join(dir, 'raw', 'P1'), { recursive: true });
    const text = content.map((l) => `${JSON.stringify(l)}\n`).join('');
    writeFileSync(file(), text);
    expect((await send(take(2))).body.error).toBe('damaged');
    expect(readFileSync(file(), 'utf8')).toBe(text);
  });

  it('refuses a file that has a second name', async () => {
    await send(header);
    const other = join(dir, 'other.jsonl');
    linkSync(file(), other);
    expect((await send(take(1))).body.error).toBe('link');
    expect(readFileSync(other, 'utf8')).toBe(`${JSON.stringify(header)}\n`);
  });

  it('refuses a data folder reached through a link further up', () => {
    const real = join(dir, 'real');
    mkdirSync(join(real, 'gesture_training', 'raw'), { recursive: true });
    symlinkSync(real, join(dir, 'data'), 'junction');
    const root = join(dir, 'data', 'gesture_training');
    expect(saveLine(root, 'raw/P1/S1', header as unknown as GestureLine).body.error).toBe('link');
    expect(existsSync(join(real, 'gesture_training', 'raw', 'P1'))).toBe(false);
    rmSync(join(dir, 'data'));
  });

  it('refuses a participant folder that leads somewhere else', async () => {
    const elsewhere = mkdtempSync(join(tmpdir(), 'simlab-elsewhere-'));
    try {
      mkdirSync(join(dir, 'raw'));
      symlinkSync(elsewhere, join(dir, 'raw', 'P1'), 'junction');
      expect((await send(header)).body.error).toBe('link');
      expect(existsSync(join(elsewhere, 'S1.jsonl'))).toBe(false);
    } finally {
      rmSync(join(dir, 'raw', 'P1'));
      rmSync(elsewhere, { recursive: true, force: true });
    }
  });
});

describe('dataRoot', () => {
  it('is the data folder of a main checkout, nothing in a linked one', () => {
    const main = join(dir, 'main');
    mkdirSync(join(main, '.git'), { recursive: true });
    expect(dataRoot(main, dir)).toBe(join(main, 'scripts', 'data', 'gesture_training'));
    const linked = join(dir, 'linked');
    mkdirSync(linked);
    writeFileSync(join(linked, '.git'), 'gitdir: elsewhere\n');
    expect(dataRoot(linked, dir)).toBeNull();
  });

  it("is nothing outside the account's own folder, where another account could read it", () => {
    const main = join(dir, 'main');
    mkdirSync(join(main, '.git'), { recursive: true });
    const home = join(dir, 'home');
    mkdirSync(home);
    mkdirSync(join(dir, 'mai'));
    expect(dataRoot(main, home)).toBeNull();
    expect(dataRoot(main, join(dir, 'mai'))).toBeNull();
    // A junction in the account's folder leads out of it; a folder named "..lab" does not.
    symlinkSync(main, join(home, 'clone'), 'junction');
    expect(dataRoot(join(home, 'clone'), home)).toBeNull();
    mkdirSync(join(home, '..lab', '.git'), { recursive: true });
    expect(dataRoot(join(home, '..lab'), home)).not.toBeNull();
  });
});
