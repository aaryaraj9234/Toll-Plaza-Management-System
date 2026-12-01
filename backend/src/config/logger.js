const fs = require('fs');
const path = require('path');
const config = require('./env');

const MAX_LOG_BYTES = 2 * 1024 * 1024; // 2 MB simple size-based rotation

let fileLoggingEnabled = false;
let logFile = null;

function initLogTarget() {
  const dir = config.logDir;
  if (!dir) return;
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    logFile = path.join(dir, 'app.log');
    fileLoggingEnabled = true;
  } catch (err) {
    fileLoggingEnabled = false;
    logFile = null;
    console.warn(`[WARN] File logging disabled (cannot create log directory ${dir}): ${err.message}`);
  }
}

initLogTarget();

function rotateIfNeeded() {
  if (!fileLoggingEnabled || !logFile) return;
  try {
    if (fs.existsSync(logFile)) {
      const stat = fs.statSync(logFile);
      if (stat.size >= MAX_LOG_BYTES) {
        const rotated = `${logFile}.1`;
        if (fs.existsSync(rotated)) {
          fs.unlinkSync(rotated);
        }
        fs.renameSync(logFile, rotated);
      }
    }
  } catch {
    // Do not crash on rotation failure
  }
}

function writeLog(level, message, meta = null) {
  if (config.nodeEnv === 'test' && level === 'info') {
    return;
  }
  const timestamp = new Date().toISOString();
  const metaStr = meta ? ` | ${JSON.stringify(meta)}` : '';
  const line = `[${timestamp}] [${level.toUpperCase()}] ${message}${metaStr}`;
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
  if (!fileLoggingEnabled || !logFile) return;
  try {
    rotateIfNeeded();
    fs.appendFileSync(logFile, line + '\n', 'utf8');
  } catch {
    // Fall back gracefully to console-only logging if write fails
    fileLoggingEnabled = false;
  }
}

module.exports = {
  info: (msg, meta) => writeLog('info', msg, meta),
  warn: (msg, meta) => writeLog('warn', msg, meta),
  error: (msg, meta) => writeLog('error', msg, meta),
  get logFile() {
    return logFile;
  },
  get fileLoggingEnabled() {
    return fileLoggingEnabled;
  },
};
