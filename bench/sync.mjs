// Page requests to a running server, on their own and while a source keeps publishing pages.
//
//   ddev exec -s node node bench/sync.mjs [pages]      default: 5000
//
// Starts its own server with the example set on port 8090 and a database in data/bench/, publishes
// a site of the given size in batches, then measures the time to render a page deep in the site:
//   idle     50 requests one after the other, no writes
//   sync     50 requests while another client republishes one page after the other
// It reports the median and the 95th percentile in ms and how many pages were written meanwhile,
// stops its server and removes the database.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const PORT = 8090;
const URL = `http://localhost:${PORT}`;
const KEY = 'bench-key';
const DATABASE = 'data/bench/sync.sqlite';
const count = Number(process.argv[2] || 5000);
const filler = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(20);

const removeDatabase = () => ['', '-wal', '-shm'].forEach(suffix => fs.rmSync(DATABASE + suffix, { force: true }));
fs.mkdirSync('data/bench', { recursive: true });
removeDatabase();
const server = spawn(process.execPath, ['src/index.js'], {
  env: { ...process.env, PORT: String(PORT), API_KEY: KEY, TEMPLATE_SET: 'examples/example-set', CONTENT_DATABASE: DATABASE, LOG_LEVEL: 'error' },
  stdio: 'ignore'
});
const stop = () => { server.kill('SIGKILL'); removeDatabase(); };
process.on('exit', stop);

const backend = (route, body) => fetch(`${URL}/api/v1/backend${route}`, {
  method: 'POST', headers: { 'X-Api-Key': KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
}).then(response => response.json());

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(`${URL}/api/v1/version`)).ok) {
        return;
      }
    } catch {
      // not up yet
    }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error('server did not start');
}

/** The same shape as bench/menus.mjs: 8 top pages, then 10 children per page, 5 levels deep. */
function site() {
  const root = { id: randomUUID(), isRoot: true, slug: '', name: 'Home' };
  const pages = [root];
  const queue = [{ page: root, level: 0 }];
  while (pages.length < count && queue.length) {
    const { page, level } = queue.shift();
    const width = level === 0 ? 8 : 10;
    for (let i = 0; i < width && pages.length < count; i++) {
      const n = pages.length;
      const child = {
        id: randomUUID(), parent: page.id, slug: `p${n}`, name: `Page ${n}`,
        navigation: { title: `Page ${n}`, position: i, hidden: i === 9, section: level === 0 && i < 2 },
        metadata: { title: `Page ${n}`, description: filler.slice(0, 160) },
        data: { description: filler }
      };
      pages.push(child);
      if (level < 4) {
        queue.push({ page: child, level: level + 1 });
      }
    }
  }
  return pages;
}

const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))];

async function requests(path, n) {
  const times = [];
  for (let i = 0; i < n; i++) {
    const start = process.hrtime.bigint();
    const response = await fetch(`${URL}${path}`, { headers: { Accept: 'text/html' } });
    await response.text();
    if (response.status !== 200) {
      throw new Error(`${path}: ${response.status}`);
    }
    times.push(Number(process.hrtime.bigint() - start) / 1e6);
  }
  return times;
}

await waitForServer();
const pages = site();
for (let i = 0; i < pages.length; i += 500) {
  await backend('/batch', { entries: pages.slice(i, i + 500).map(page => ({ action: 'publish', page })) });
}
// The path of a page on the fourth level
const byId = new Map(pages.map(page => [page.id, page]));
const deep = pages.find(page => {
  let depth = 0;
  for (let p = page; p.parent; p = byId.get(p.parent)) {
    depth++;
  }
  return depth === 4;
}) || pages[pages.length - 1];
const pathOf = page => (page.isRoot ? '' : `${pathOf(byId.get(page.parent))}/${page.slug}`);
const path = pathOf(deep);

await requests(path, 3);
const idle = await requests(path, 50);

let writing = true;
let written = 0;
const writer = (async () => {
  while (writing) {
    const page = pages[1 + (written % (pages.length - 1))];
    await backend('/batch', { entries: [{ action: 'publish', page: { ...page, name: `${page.name} ${written}` } }] });
    written++;
  }
})();
const sync = await requests(path, 50);
writing = false;
await writer;

const line = (label, times) => `${label.padEnd(6)} median ${percentile(times, 0.5).toFixed(1).padStart(7)} ms   p95 ${percentile(times, 0.95).toFixed(1).padStart(7)} ms`;
console.log(`${pages.length} pages, page ${path}`);
console.log(line('idle', idle));
console.log(`${line('sync', sync)}   (${written} pages written meanwhile)`);
stop();
process.exit(0);
