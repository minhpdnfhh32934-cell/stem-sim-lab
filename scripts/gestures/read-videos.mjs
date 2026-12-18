// What the app's own hand reader (tracker.worker.ts) sees in a folder of videos: one JSON file of joints for
// each, for hand_swings.py. For public sets only, never for the recordings in scripts/data/gesture_training/.
//
//   node scripts/gestures/read-videos.mjs <folder of .avi> <folder to write> [pages]
//
// Needs ffmpeg and the dev server (`npm run dev`; SIMLAB_URL for another address). Videos already read are
// skipped. Every second picture of 30 a second is read: about as often as a laptop reads its camera in the game.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';

const [from, to, pages = '4'] = process.argv.slice(2);
if (!from || !to)
  throw new Error('node read-videos.mjs <folder of .avi> <folder to write> [pages]');
const home = process.env.SIMLAB_URL ?? 'http://localhost:1420';
const EVERY = 2;
const FPS = 30;

/** In the page: reads `n` pictures in turn, as a camera would give them. */
async function readAll({ n, every, fps }) {
  const worker = new Worker('/src/input/hand/tracker.worker.ts?worker_file&type=module', {
    type: 'module',
  });
  const waiting = new Map();
  let failed = null;
  const answer = (id) =>
    new Promise((ok, no) => (failed ? no(failed) : waiting.set(id, { ok, no })));
  // A reader that fails, even before it can say so, ends the wait: nothing hangs with pictures left behind.
  const fail = (error) => {
    failed = error;
    for (const { no } of waiting.values()) no(error);
  };
  worker.onmessage = ({ data }) => {
    const asked = waiting.get(data.kind === 'ready' ? 'ready' : data.id);
    if (data.kind === 'error') fail(new Error(data.message));
    else asked?.ok(data);
  };
  worker.onerror = (event) => fail(new Error(event.message || 'the hand reader stopped'));
  const ready = answer('ready');
  worker.postMessage({ kind: 'init', base: '/', hands: 2, armEvery: 1000 });
  await ready;
  const frames = [];
  for (let id = 0; id < n; id++) {
    const bitmap = await createImageBitmap(await (await fetch(`/video-picture/${id}`)).blob());
    const read = answer(id);
    worker.postMessage({ kind: 'frame', id, bitmap, t: (id * every * 1000) / fps + 1 }, [bitmap]);
    const { hands } = await read;
    waiting.delete(id);
    frames.push(
      hands.map((h) => ({
        l: h.handedness,
        i: h.image.map((p) => [Number(p.x.toFixed(5)), Number(p.y.toFixed(5))]),
      })),
    );
  }
  worker.terminate();
  return frames;
}

fs.mkdirSync(to, { recursive: true });
const written = (video) => path.join(to, video.replace(/\.avi$/, '.json'));
const todo = fs.readdirSync(from).filter((f) => f.endsWith('.avi') && !fs.existsSync(written(f)));
// The worker turns each picture over in a small WebGL context: on a laptop with two cards, on the better one.
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--force_high_performance_gpu'],
});

// Stopped by hand (Ctrl+C), no picture stays behind either. On Windows ffmpeg may hold the last picture open
// for a moment: retry, and go on with the other folders whatever happens.
const folders = new Set();
const clear = (folder) =>
  fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
function clearAll() {
  for (const folder of folders) {
    try {
      clear(folder);
    } catch (error) {
      console.error(`Remove ${folder} by hand: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
process.once('SIGINT', () => {
  clearAll();
  process.exit(130);
});

async function work() {
  const pictures = fs.mkdtempSync(path.join(to, 'pictures-'));
  folders.add(pictures);
  // The pictures show faces: none stays behind, not even after an error.
  try {
    for (let video = todo.shift(); video; video = todo.shift()) {
      await promisify(execFile)('ffmpeg', [
        ...['-v', 'error', '-i', path.join(from, video), '-vf', `select=not(mod(n\\,${EVERY}))`],
        ...['-fps_mode', 'passthrough', '-q:v', '3', path.join(pictures, '%05d.jpg')],
      ]);
      const files = fs
        .readdirSync(pictures)
        .sort()
        .map((f) => path.join(pictures, f));
      // A page for each video: the browser keeps every picture a page was given.
      const page = await browser.newPage();
      // Nothing leaves this computer; a page without the app, so that nothing reloads it.
      await page.route(
        (url) => url.origin !== new URL(home).origin,
        (route) => route.abort(),
      );
      await page.route('**/video-picture/*', (route) =>
        route.fulfill({ path: files[Number(route.request().url().split('/').pop())] }),
      );
      await page.goto(`${home}/theme-boot.js`);
      const frames = await page.evaluate(readAll, { n: files.length, every: EVERY, fps: FPS });
      await page.close();
      for (const file of files) fs.rmSync(file);
      fs.writeFileSync(written(video), JSON.stringify({ every: EVERY, frames }));
      const seen = frames.filter((hands) => hands.length).length / frames.length;
      console.log(`${video}: ${files.length} pictures, a hand in ${Math.round(seen * 100)} %`);
    }
  } finally {
    // Retried by clearAll at the end, which says what is left: the first failure stays the one told.
    try {
      clear(pictures);
    } catch {
      // see clearAll
    }
  }
}

// When one page fails, the others take no new video and every page still reaches its own
// `finally` before the error is told: with Promise.all the process ended while another page's
// ffmpeg was still writing pictures, which then stayed.
// A page still waiting for its hand reader would wait for ever: the first failure closes the
// browser, which ends that wait, and each page's own `finally` removes its pictures.
let firstFailure = null;
const stopOnError = () =>
  work().catch(async (error) => {
    firstFailure ??= error;
    todo.length = 0;
    await browser.close().catch(() => undefined);
    throw error;
  });
try {
  await Promise.allSettled(Array.from({ length: Number(pages) }, stopOnError));
  if (firstFailure) throw firstFailure;
} finally {
  await browser.close().catch(() => undefined);
  clearAll();
}
