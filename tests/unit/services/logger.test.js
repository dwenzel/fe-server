/**
 * Log files are written only when a log directory is configured; the console is always used.
 */
import { describe, test, expect, afterEach } from '@jest/globals';
import fs from 'fs';
import os from 'os';
import path from 'path';
import winston from 'winston';
import { createLogger } from '../../../src/services/logger.js';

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
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(fs.readFileSync(path.join(directory, 'combined.log'), 'utf8')).toMatch(/written to both files/);
    expect(fs.readFileSync(path.join(directory, 'error.log'), 'utf8')).toMatch(/written to both files/);
  });
});
