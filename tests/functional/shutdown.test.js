/**
 * Stopping: a server started as a child process answers a request in flight after SIGTERM and
 * then exits with status 0 well within the 10 s a container runtime waits (board #689).
 * The slow request goes through an endpoint whose source answers after a delay.
 */
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 18093;
const BASE = `http://127.0.0.1:${PORT}`;
const SOURCE_DELAY_MS = 1500;

describe('Stopping the server', () => {
  let source;
  let directory;

  beforeAll(async () => {
    source = http.createServer((req, res) => {
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ slow: true }));
      }, SOURCE_DELAY_MS);
    });
    await new Promise(resolve => source.listen(0, '127.0.0.1', resolve));
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'fortlet-shutdown-'));
  });

  afterAll(async () => {
    await new Promise(resolve => source.close(resolve));
    fs.rmSync(directory, { recursive: true, force: true });
  });

  const waitForHealth = async (child) => {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (child.exitCode !== null) {
        throw new Error(`the server exited with ${child.exitCode}`);
      }
      try {
        const response = await fetch(`${BASE}/api/v1/health`);
        if (response.ok) {
          return;
        }
      } catch {
        // not listening yet
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('the server did not start');
  };

  test('SIGTERM lets the request in flight finish, then the server exits 0', async () => {
    const child = spawn(process.execPath, ['src/index.js'], {
      env: {
        PATH: process.env.PATH,
        NODE_ENV: 'test',
        API_KEY: 'shutdown-test-key',
        HOST: '127.0.0.1',
        PORT: String(PORT),
        CONTENT_DATABASE: path.join(directory, 'content.sqlite'),
        ENDPOINTS: `slow=http://127.0.0.1:${source.address().port}/data`,
        COMPRESSION: 'off'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    const exited = new Promise(resolve => child.on('exit', code => resolve(code)));

    try {
      await waitForHealth(child);
      const answer = fetch(`${BASE}/endpoints/slow`).then(async response => ({ status: response.status, body: await response.json() }));
      await new Promise(resolve => setTimeout(resolve, 300));
      const signalled = Date.now();
      child.kill('SIGTERM');

      expect(await answer).toEqual({ status: 200, body: { slow: true } });
      const code = await Promise.race([exited, new Promise(resolve => setTimeout(() => resolve('timeout'), 10000))]);
      expect(code).toBe(0);
      expect(Date.now() - signalled).toBeLessThan(10000);
      expect(output).toMatch(/SIGTERM received/);
    } finally {
      if (child.exitCode === null) {
        child.kill('SIGKILL');
      }
    }
  }, 30000);
});
