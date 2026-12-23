/**
 * Logger service to provide consistent logging throughout the application.
 * Logs go to the console (standard output). Log files are written only when LOG_DIRECTORY
 * names a directory: error.log with errors, combined.log with all messages.
 */
import winston from 'winston';
import fs from 'fs';
import path from 'path';
import config from '../config.js';

/**
 * @param {Object} options
 * @param {string} options.level - lowest level to log
 * @param {string} options.format - json or simple, for the files
 * @param {string|null} [options.directory] - where to write log files; none without it
 * @returns {winston.Logger}
 */
export function createLogger({ level, format, directory = null }) {
  const transports = [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
    })
  ];

  if (directory) {
    const logsDir = path.resolve(directory);
    fs.mkdirSync(logsDir, { recursive: true });
    transports.push(
      new winston.transports.File({ filename: path.join(logsDir, 'error.log'), level: 'error' }),
      new winston.transports.File({ filename: path.join(logsDir, 'combined.log') })
    );
  }

  return winston.createLogger({
    level,
    format: winston.format.combine(
      winston.format.timestamp(),
      format === 'json' ? winston.format.json() : winston.format.simple()
    ),
    defaultMeta: { service: 'pages-items-api' },
    transports
  });
}

const logger = createLogger({
  level: config.logging.level,
  format: config.logging.format,
  directory: config.logging.directory
});

export default logger;
