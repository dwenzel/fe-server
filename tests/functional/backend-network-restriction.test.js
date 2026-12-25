/**
 * Network restriction of the backend API, each with a server started as a child process:
 * - BACKEND_PORT: the backend API answers only on its own port, pages only on the public one,
 *   health on both, and SIGTERM stops both listeners within 10 s;
 * - BACKEND_ALLOWED_ADDRESSES: backend requests from other addresses answer 403, public
 *   endpoints stay open.
 */
import { describe, test, expect, afterEach } from '@jest/globals';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const KEY = 'network-restriction-test-key';
const PUBLIC_PORT = 18095;
const BACKEND_PORT = 18096;
const ROOT_PAGE = { id: '11111111-1111-4111-8111-111111111111', isRoot: true, name: 'Home', data: { description: 'Welcome' } };

let child = null;
let directory = null;
let output = '';

async function start(extra) {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'fortlet-backend-access-'));
  output = '';
  child = spawn(process.execPath, ['src/index.js'], {
    env: {
      PATH: process.env.PATH,
      NODE_ENV: 'test',
      API_KEY: KEY,
      HOST: '127.0.0.1',
      PORT: String(PUBLIC_PORT),
      TEMPLATE_SET: 'examples/example-set',
      CONTENT_DATABASE: path.join(directory, 'content.sqlite'),
      COMPRESSION: 'off',
      ...extra
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  const ports = [PUBLIC_PORT, ...(extra.BACKEND_PORT ? [BACKEND_PORT] : [])];
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) {
      throw new Error(`the server exited with ${child.exitCode}: ${output}`);
    }
    const up = await Promise.all(ports.map(port => fetch(`http://127.0.0.1:${port}/api/v1/health`).then(r => r.ok, () => false)));
    if (up.every(Boolean)) {
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`the server did not start: ${output}`);
}

afterEach(async () => {
  if (child && child.exitCode === null) {
    const exited = new Promise(resolve => child.on('exit', resolve));
    child.kill('SIGKILL');
    await exited;
  }
  child = null;
  if (directory) {
    fs.rmSync(directory, { recursive: true, force: true });
    directory = null;
  }
});

const publish = port => fetch(`http://127.0.0.1:${port}/api/v1/backend/pages`, {
  method: 'POST',
  headers: { 'X-Api-Key': KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify(ROOT_PAGE)
});

describe('Backend API on a port of its own', () => {
  test('writes go through the backend port, pages are delivered on the public port, and both stop on SIGTERM', async () => {
    await start({ BACKEND_PORT: String(BACKEND_PORT), BACKEND_HOST: '127.0.0.1' });

    expect((await publish(PUBLIC_PORT)).status).toBe(404);
    expect((await publish(BACKEND_PORT)).status).toBe(201);

    expect((await fetch(`http://127.0.0.1:${PUBLIC_PORT}/`)).status).toBe(200);
    expect((await fetch(`http://127.0.0.1:${BACKEND_PORT}/`)).status).toBe(404);
    expect((await fetch(`http://127.0.0.1:${PUBLIC_PORT}/api/v1/backend/pages`, { headers: { 'X-Api-Key': KEY } })).status).toBe(404);
    expect((await fetch(`http://127.0.0.1:${PUBLIC_PORT}/api/v1/health`)).status).toBe(200);
    expect((await fetch(`http://127.0.0.1:${BACKEND_PORT}/api/v1/health`)).status).toBe(200);

    const exited = new Promise(resolve => child.on('exit', code => resolve(code)));
    const signalled = Date.now();
    child.kill('SIGTERM');
    expect(await exited).toBe(0);
    expect(Date.now() - signalled).toBeLessThan(10000);
  }, 20000);
});

describe('Backend address allowlist', () => {
  test('backend requests from other addresses answer 403, public endpoints answer as usual', async () => {
    await start({ BACKEND_ALLOWED_ADDRESSES: '10.0.0.0/8' });

    expect((await publish(PUBLIC_PORT)).status).toBe(403);
    expect((await fetch(`http://127.0.0.1:${PUBLIC_PORT}/api/v1/backend/pages`, { headers: { 'X-Api-Key': KEY } })).status).toBe(403);
    expect((await fetch(`http://127.0.0.1:${PUBLIC_PORT}/api/v1/health`)).status).toBe(200);
    expect((await fetch(`http://127.0.0.1:${PUBLIC_PORT}/api/v1/version`)).status).toBe(200);
    expect([403, 429]).not.toContain((await fetch(`http://127.0.0.1:${PUBLIC_PORT}/`)).status);
  }, 20000);

  test('an allowed address passes', async () => {
    await start({ BACKEND_ALLOWED_ADDRESSES: '127.0.0.1,::1' });
    expect((await publish(PUBLIC_PORT)).status).toBe(201);
  }, 20000);
});
