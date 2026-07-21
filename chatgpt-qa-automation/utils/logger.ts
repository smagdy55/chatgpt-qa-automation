/**
 * logger.ts
 * -----------------------------------------------------------------------
 * Centralised logging utility used across the whole framework.
 *
 * Design goals:
 *  - Single shared logger instance (no re-creating transports per file).
 *  - Human-readable console output (good for local runs / debugging).
 *  - Persistent file output (good for CI artifacts / evidence in reports).
 *  - One log file per execution run, timestamped, so historical runs
 *    are never overwritten.
 * -----------------------------------------------------------------------
 */
import * as winston from 'winston';
import * as path from 'path';
import * as fs from 'fs';

const LOG_DIR = path.join(__dirname, '..', 'logs');
if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

// One log file per run, e.g. logs/run-2026-07-20T10-15-30.log
const runTimestamp = new Date().toISOString().replace(/[:.]/g, '-');
const logFilePath = path.join(LOG_DIR, `run-${runTimestamp}.log`);

const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.printf(({ timestamp, level, message }) => {
    return `[${timestamp}] [${level.toUpperCase()}] ${message}`;
  })
);

export const logger = winston.createLogger({
  level: 'debug',
  format: logFormat,
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(winston.format.colorize(), logFormat),
    }),
    new winston.transports.File({ filename: logFilePath }),
  ],
});

// Exposed so the HTML report ("Environment details" section) can reference
// exactly which log file corresponds to this run.
export const currentLogFilePath = logFilePath;
