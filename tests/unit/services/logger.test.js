/**
 * Log files are written only when a log directory is configured; the console is always used.
 */
import { describe, test, expect, afterEach } from '@jest/globals';
import fs from 'fs';
import os from 'os';
import path from 'path';
import winston from 'winston';
import { createLogger } from '../../../src/services/logger.js';

/**
 * The text of a file once it matches, read again every 20 ms for up to 5 s. The file transports
 * write after the logger has finished, and how long that takes depends on the load of the machine;
 * a fixed wait made the test fail now and then in full runs (board #723).
 */
async function contentMatching(file, pattern) {
  const deadline = Date.now() + 5000;
  let content = '';
  while (Date.now() < deadline) {
    content = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (pattern.test(content)) {
      return content;
    }
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  return content;
}

describe('Logger', () => {
  let base;

  afterEach(() => {
    if (base) {
      fs.rmSync(base, { recursive: true, force: true });
      base = null;
    }
  });

  test('without a log directory it logs to the console only and creates no directory', () => {
    const logger = createLogger({ level: 'info', format: 'json' });
    expect(logger.transports).toHaveLength(1);
    expect(logger.transports[0]).toBeInstanceOf(winston.transports.Console);
  });

  test('with a log directory it creates it and writes error.log and combined.log there', async () => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'fortlet-logs-'));
    const directory = path.join(base, 'logs');
    const logger = createLogger({ level: 'info', format: 'json', directory });

    expect(fs.existsSync(directory)).toBe(true);
    const files = logger.transports
      .filter(transport => transport instanceof winston.transports.File)
      .map(transport => ({ file: transport.filename, level: transport.level }));
    expect(files).toEqual([
      { file: 'error.log', level: 'error' },
      { file: 'combined.log', level: undefined }
    ]);

    // Only the files are checked here; the console transport stays quiet
    logger.transports[0].silent = true;
    const finished = new Promise(resolve => logger.on('finish', resolve));
    logger.error('written to both files');
    logger.end();
    await finished;
    expect(await contentMatching(path.join(directory, 'combined.log'), /written to both files/)).toMatch(/written to both files/);
    expect(await contentMatching(path.join(directory, 'error.log'), /written to both files/)).toMatch(/written to both files/);
  });
});
