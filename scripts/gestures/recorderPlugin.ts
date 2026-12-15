import {
  appendFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { userInfo } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { Plugin } from 'vite';
import { validateLine, type GestureLine } from '../../src/input/hand/dev/schema';
import { MAX_BODY } from '../../src/input/hand/gestureProtocol';

/**
 * Dev server only: the gesture recording page (`?dev=gestures`) saves its lines here. It appends
 * joint coordinates to `<root>/<raw|pilot>/<P#>/S<n>.jsonl` and has no route that reads, lists or deletes.
 */
const ROUTE = '/__simlab/gestures';

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
/** A fixed list, never derived from `Host`: a rebound host name must not pass. */
const ORIGINS = new Set(['http://localhost:1420', 'http://127.0.0.1:1420']);
/** Which session file a line belongs to: two real sessions a person ("raw/P1/S2"), one trial. */
const FILE = /^(?!pilot\/P\d\/S2)(raw|pilot)\/(P[1-9])\/S([12])$/;

interface Answer {
  status: number;
  body: Record<string, unknown>;
}
const refuse = (status: number, error: string): Answer => ({ status, body: { error } });

/**
 * Where recordings go, or null when they must not be saved here: a linked worktree (`.git` is a
 * file there) is opened by other coding agents and deleted with its branch, so people's
 * coordinates are only ever written in a main checkout, in a git-ignored folder. It must also be in
 * the signed-in account's own profile, which Windows closes to the coding agents of another account
 * (docs/GESTURE_RECORDING_ACCOUNT.md).
 */
export function dataRoot(projectRoot: string, home = userInfo().homedir): string | null {
  // The real folders: a junction in the profile may lead out of it.
  const inside = relative(realpathSync.native(home), realpathSync.native(projectRoot));
  if (!inside || inside.split(sep)[0] === '..' || isAbsolute(inside)) return null;
  const git = join(projectRoot, '.git');
  if (!existsSync(git) || !statSync(git).isDirectory()) return null;
  return join(projectRoot, 'scripts', 'data', 'gesture_training');
}

export function targetPath(root: string, participant: string, session: number): string {
  const base = resolve(root);
  const file = resolve(base, participant, `S${String(session)}.jsonl`);
  if (!/^P[1-9]$/.test(participant) || !file.startsWith(base + sep)) {
    throw new Error('path outside the recordings folder');
  }
  return file;
}

/**
 * Would a write to the file land somewhere else: is it, or a folder above it up to `scripts/` of
 * the checkout, a symbolic link or a Windows junction, or has the file a second name?
 */
function leadsElsewhere(file: string): boolean {
  let path = file;
  for (let level = 0; level < 6; level++, path = dirname(path)) {
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (stat?.isSymbolicLink() || (stat?.isFile() && stat.nlink > 1)) return true;
  }
  return false;
}

/**
 * The file's lines, or null when it is damaged: a half-written last line, not JSON, or not exactly
 * one header, first, for this very file.
 */
function readLines(file: string, participant: string, session: number): GestureLine[] | null {
  const text = readFileSync(file, 'utf8');
  if (!text.endsWith('\n')) return null;
  try {
    const lines = text
      .slice(0, -1)
      .split('\n')
      .map((l) => JSON.parse(l) as GestureLine);
    const ok = lines.every((l, i) =>
      validateLine(l) && l.kind === 'session'
        ? i === 0 && l.participant === participant && l.session === session
        : i > 0 && validateLine(l),
    );
    return ok ? lines : null;
  } catch {
    return null;
  }
}

/** "pose/pinch/main" for every take that still counts, so a reloaded page asks for the rest. */
function doneItems(lines: GestureLine[]): string[] {
  const discarded = new Set(lines.filter((l) => l.kind === 'discard').map((l) => l.n));
  return lines
    .filter((l) => l.kind === 'take')
    .filter((l) => !discarded.has(l.n))
    .map((l) => `${l.task}/${l.label}/${l.hand}`);
}

/** Applies the sequence rules and appends at most one line. Synchronous, so no two requests mix. */
export function saveLine(root: string, code: string, line: GestureLine): Answer {
  const m = FILE.exec(code);
  if (!m?.[1] || !m[2] || !m[3]) return refuse(400, 'file');
  const participant = m[2];
  const session = Number(m[3]);
  const file = targetPath(join(root, m[1]), participant, session);
  const text = JSON.stringify(line);
  if (leadsElsewhere(file)) return refuse(409, 'link');
  const lines = existsSync(file) ? readLines(file, participant, session) : [];
  if (lines === null) return refuse(409, 'damaged');
  const same = (l: GestureLine | undefined): boolean => JSON.stringify(l) === text;
  const takes = lines.filter((l) => l.kind === 'take');
  const lastN = Math.max(0, ...takes.map((t) => t.n));

  if (line.kind === 'session') {
    if (line.participant !== participant || line.session !== session) return refuse(400, 'file');
    if (lines.length > 0) {
      if (!same(lines[0])) return refuse(409, 'header');
      return { status: 200, body: { nextN: lastN + 1, done: doneItems(lines) } };
    }
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, `${text}\n`);
    return { status: 201, body: { nextN: 1, done: [] } };
  }

  if (lines.length === 0) return refuse(409, 'noHeader');
  // A retry after a lost answer: the line is already there.
  if (lines.some(same)) return { status: 200, body: { duplicate: true } };
  if (line.kind === 'take' && line.n <= lastN) return refuse(409, 'number');
  // Only the last take can be recorded again: an older one means that another window went on.
  if (line.kind === 'discard' && line.n !== lastN) return refuse(409, 'number');
  appendFileSync(file, `${text}\n`);
  return { status: 201, body: {} };
}

/** What can be refused before the body is read. */
function refuseRequest(req: IncomingMessage): Answer | null {
  if (req.method !== 'POST') return refuse(405, 'method');
  if (!LOOPBACK.has(req.socket.remoteAddress ?? '')) return refuse(403, 'address');
  // The page's own origin: `localhost` and `127.0.0.1` may be two different programs.
  const { origin = '', host = '' } = req.headers;
  if (!ORIGINS.has(origin) || origin !== `http://${host}`) return refuse(403, 'origin');
  if (req.headers['x-simlab-dev'] !== 'gestures') return refuse(403, 'header');
  if (!/^application\/json\s*(;|$)/i.test(req.headers['content-type'] ?? '')) {
    return refuse(415, 'type');
  }
  return null;
}

export function createSaveHandler(root: string | null) {
  return (req: IncomingMessage, res: ServerResponse): void => {
    const answer = ({ status, body }: Answer): void => {
      if (res.headersSent) return;
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    const refused = refuseRequest(req) ?? (root === null ? refuse(403, 'worktree') : null);
    if (refused || root === null) {
      req.resume();
      answer(refused ?? refuse(403, 'worktree'));
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_BODY) {
        chunks.push(chunk);
        return;
      }
      chunks.length = 0;
      answer(refuse(413, 'size'));
    });
    req.on('end', () => {
      if (size > MAX_BODY) return;
      let json: unknown;
      try {
        json = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        answer(refuse(400, 'json'));
        return;
      }
      if (!validateLine(json)) {
        answer(refuse(400, 'line'));
        return;
      }
      try {
        answer(saveLine(root, String(req.headers['x-simlab-file'] ?? ''), json));
      } catch {
        answer(refuse(500, 'write'));
      }
    });
  };
}

export function gestureRecorderPlugin(): Plugin {
  return {
    name: 'simlab-gesture-save',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(ROUTE, createSaveHandler(dataRoot(server.config.root)));
    },
  };
}
