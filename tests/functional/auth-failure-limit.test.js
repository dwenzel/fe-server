/**
 * Limit on failed authentication: a server started as a child process with a small limit and
 * window blocks an address after the limit, answers 429 with Retry-After also for the valid key,
 * keeps public endpoints open, and accepts the valid key again after the window.
 * The shared functional test server runs without the limit (AUTH_FAILURE_LIMIT=0).
 */
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 18094;
const BASE = `http://127.0.0.1:${PORT}`;
const KEY = 'auth-limit-test-key';
const WINDOW = 2;

describe('Limit on failed authentication', () => {
  let child;
  let directory;
  let output = '';

  beforeAll(async () => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'fortlet-auth-limit-'));
    child = spawn(process.execPath, ['src/index.js'], {
      env: {
        PATH: process.env.PATH,
        NODE_ENV: 'test',
        API_KEY: KEY,
        HOST: '127.0.0.1',
        PORT: String(PORT),
        CONTENT_DATABASE: path.join(directory, 'content.sqlite'),
        COMPRESSION: 'off',
        AUTH_FAILURE_LIMIT: '3',
        AUTH_FAILURE_WINDOW: String(WINDOW)
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    for (let attempt = 0; attempt < 100; attempt++) {
      if (child.exitCode !== null) {
        throw new Error(`the server exited with ${child.exitCode}: ${output}`);
      }
      try {
        if ((await fetch(`${BASE}/api/v1/health`)).ok) {
          return;
        }
      } catch {
        // not listening yet
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(`the server did not start: ${output}`);
  });

  afterAll(async () => {
    if (child && child.exitCode === null) {
      const exited = new Promise(resolve => child.on('exit', resolve));
      child.kill('SIGTERM');
      await exited;
    }
    fs.rmSync(directory, { recursive: true, force: true });
  });

  const backend = key => fetch(`${BASE}/api/v1/backend/pages`, { headers: key ? { 'X-Api-Key': key } : {} });

  test('blocks after the limit, keeps public endpoints open, and lets the key in after the window', async () => {
    expect((await backend(KEY)).status).toBe(200);
    expect((await backend('wrong-1')).status).toBe(401);
    expect((await backend('wrong-2')).status).toBe(401);
    expect((await backend()).status).toBe(401);

    const blocked = await backend('wrong-4');
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(Number(blocked.headers.get('retry-after'))).toBeLessThanOrEqual(WINDOW);
    expect((await backend(KEY)).status).toBe(429);

    expect((await fetch(`${BASE}/api/v1/health`)).status).toBe(200);
    expect((await fetch(`${BASE}/`)).status).not.toBe(429);

    expect(output).toMatch(/127\.0\.0\.1 blocked for 2 s after 3 failed authentications/);
    expect(output).not.toMatch(/wrong-/);

    await new Promise(resolve => setTimeout(resolve, WINDOW * 1000 + 200));
    expect((await backend(KEY)).status).toBe(200);
  }, 15000);
});
