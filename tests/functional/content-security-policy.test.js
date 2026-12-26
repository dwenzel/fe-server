/**
 * Content Security Policy of pages, each with a server started as a child process with the example
 * set, whose manifest declares a policy and whose shell holds one inline script:
 * - the default mode report-only, the set's directives and the script's hash, on rendered pages,
 *   pages from the cache (also compressed) and error pages, and none on JSON;
 * - enforce with a report target;
 * - uploaded files: SVG always with its enforced policy, other files in the chosen mode;
 * - an invalid mode stops the start.
 */
import { describe, test, expect, afterEach } from '@jest/globals';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const KEY = 'content-security-policy-test-key';
const PORT = 18097;
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT_PAGE = { id: '22222222-2222-4222-8222-222222222222', isRoot: true, name: 'Home', data: { description: 'Welcome' } };
const SHELL_SCRIPT = 'document.documentElement.classList.add(\'js\');';
const SHELL_HASH = `'sha256-${crypto.createHash('sha256').update(SHELL_SCRIPT, 'utf8').digest('base64')}'`;

let child = null;
let directory = null;
let output = '';

function spawnServer(extra) {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'fortlet-csp-'));
  output = '';
  child = spawn(process.execPath, ['src/index.js'], {
    env: {
      PATH: process.env.PATH,
      NODE_ENV: 'test',
      API_KEY: KEY,
      HOST: '127.0.0.1',
      PORT: String(PORT),
      TEMPLATE_SET: 'examples/example-set',
      CONTENT_DATABASE: path.join(directory, 'content.sqlite'),
      COMPRESSION_THRESHOLD: '0',
      ...extra
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
}

async function start(extra = {}) {
  spawnServer(extra);
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) {
      throw new Error(`the server exited with ${child.exitCode}: ${output}`);
    }
    if (await fetch(`${BASE}/api/v1/health`).then(r => r.ok, () => false)) {
      const published = await fetch(`${BASE}/api/v1/backend/pages`, {
        method: 'POST',
        headers: { 'X-Api-Key': KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(ROOT_PAGE)
      });
      expect(published.status).toBe(201);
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

const page = (address, headers = {}) => fetch(`${BASE}${address}`, { headers: { Accept: 'text/html', ...headers } });

describe('Content Security Policy', () => {
  test('report-only by default: the set\'s directives and the hash of the shell\'s script, also from the cache and compressed', async () => {
    await start();
    const rendered = await page('/', { 'Accept-Encoding': 'identity' });
    const cached = await page('/', { 'Accept-Encoding': 'identity' });
    const compressed = await page('/', { 'Accept-Encoding': 'gzip' });

    expect(rendered.status).toBe(200);
    expect(await rendered.text()).toContain(`<script>${SHELL_SCRIPT}</script>`);
    const policy = rendered.headers.get('content-security-policy-report-only');
    expect(rendered.headers.get('content-security-policy')).toBeNull();
    expect(policy).toContain('default-src \'self\'');
    expect(policy).toContain('img-src \'self\' data: https:');
    expect(policy).toContain(`script-src 'self' ${SHELL_HASH}`);
    expect(policy).not.toContain('report-uri');

    expect(cached.headers.get('x-cache')).toBe('HIT');
    expect(compressed.headers.get('x-cache')).toBe('HIT');
    expect(compressed.headers.get('content-encoding')).toBe('gzip');
    expect(cached.headers.get('content-security-policy-report-only')).toBe(policy);
    expect(compressed.headers.get('content-security-policy-report-only')).toBe(policy);
  });

  test('error pages carry the policy; JSON answers do not', async () => {
    await start();
    const missing = await page('/unknown-address');
    expect(missing.status).toBe(404);
    expect(missing.headers.get('content-security-policy-report-only')).toContain(SHELL_HASH);

    const json = await fetch(`${BASE}/api/v1/pages/${ROOT_PAGE.id}`, { headers: { Accept: 'application/json' } });
    expect(json.status).toBe(200);
    expect(json.headers.get('content-security-policy-report-only')).toBeNull();
    expect(json.headers.get('content-security-policy')).toBeNull();
  });

  test('enforce sends Content-Security-Policy with the report target', async () => {
    await start({ CONTENT_SECURITY_POLICY: 'enforce', CSP_REPORT_URI: 'https://reports.example.org/csp' });
    const response = await page('/');
    expect(response.headers.get('content-security-policy-report-only')).toBeNull();
    expect(response.headers.get('content-security-policy')).toMatch(/script-src 'self' 'sha256-[^']+'.*; report-uri https:\/\/reports\.example\.org\/csp$/);
  });

  test('off sends no policy', async () => {
    await start({ CONTENT_SECURITY_POLICY: 'off' });
    const response = await page('/');
    expect(response.headers.get('content-security-policy-report-only')).toBeNull();
    expect(response.headers.get('content-security-policy')).toBeNull();
  });

  test('uploaded files: SVG with its enforced policy in every mode, other files with the file policy in the chosen mode', async () => {
    const upload = async (content, type) => {
      const digest = crypto.createHash('sha256').update(content).digest('hex');
      const response = await fetch(`${BASE}/api/v1/backend/files/${digest}`, {
        method: 'PUT', headers: { 'X-Api-Key': KEY, 'Content-Type': type }, body: content
      });
      expect([200, 201]).toContain(response.status);
      return digest;
    };
    const svgPolicy = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox";
    const filePolicy = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
    const svgContent = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
    const pngContent = Buffer.from('89504e470d0a1a0a', 'hex');

    for (const [mode, header] of [['report-only', 'content-security-policy-report-only'], ['enforce', 'content-security-policy'], ['off', null]]) {
      await start({ CONTENT_SECURITY_POLICY: mode });
      const svg = await fetch(`${BASE}/files/${await upload(svgContent, 'image/svg+xml')}/logo.svg`);
      const png = await fetch(`${BASE}/files/${await upload(pngContent, 'image/png')}/dot.png`);
      expect(svg.headers.get('content-security-policy')).toBe(svgPolicy);
      expect(svg.headers.get('content-security-policy-report-only')).toBeNull();
      if (header) {
        expect(png.headers.get(header)).toBe(filePolicy);
      } else {
        expect(png.headers.get('content-security-policy')).toBeNull();
        expect(png.headers.get('content-security-policy-report-only')).toBeNull();
      }
      const exited = new Promise(resolve => child.on('exit', resolve));
      child.kill('SIGKILL');
      await exited;
      child = null;
      fs.rmSync(directory, { recursive: true, force: true });
      directory = null;
    }
  }, 60000);

  test('an invalid mode stops the start and names the setting', async () => {
    spawnServer({ CONTENT_SECURITY_POLICY: 'strict' });
    const code = await new Promise(resolve => child.on('exit', resolve));
    expect(code).toBe(1);
    expect(output).toContain('CONTENT_SECURITY_POLICY');
  });
});
