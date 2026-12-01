const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';

function resolveJwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16) {
    return process.env.JWT_SECRET.trim();
  }
  if (nodeEnv === 'test') {
    return crypto.randomBytes(48).toString('hex');
  }
  const secretFile =
    process.env.JWT_SECRET_FILE ||
    path.resolve(__dirname, '../../data', nodeEnv === 'production' ? '.jwt_secret' : '.jwt_secret_dev');
  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const dir = path.dirname(secretFile);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const generated = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(secretFile, generated, { encoding: 'utf8', mode: 0o600 });
    return generated;
  } catch {
    // Ephemeral process secret if storage is read-only
    return crypto.randomBytes(48).toString('hex');
  }
}

const seedDemoData =
  process.env.SEED_DEMO_DATA !== undefined
    ? process.env.SEED_DEMO_DATA.toLowerCase() === 'true'
    : nodeEnv !== 'production';

const config = {
  port: Number(process.env.PORT || 5000),
  nodeEnv,
  logLevel: process.env.LOG_LEVEL || 'info',
  logDir: process.env.LOG_DIR || path.resolve(__dirname, '../../logs'),
  jwtSecret: resolveJwtSecret(),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS || 10),
  maxFailedLoginAttempts: Number(process.env.MAX_FAILED_LOGIN_ATTEMPTS || 5),
  accountLockMinutes: Number(process.env.ACCOUNT_LOCK_MINUTES || 15),
  dbPath: process.env.DB_PATH || path.resolve(__dirname, '../../data/toll_plaza.db'),
  seedDemoData,
  bootstrapAdminUsername: process.env.BOOTSTRAP_ADMIN_USERNAME || 'admin',
  bootstrapAdminEmail: process.env.BOOTSTRAP_ADMIN_EMAIL || 'admin@tollplaza.local',
  bootstrapAdminPassword: process.env.BOOTSTRAP_ADMIN_PASSWORD || 'Admin@12345',
  duplicateTollWindowMinutes: Number(process.env.DUPLICATE_TOLL_WINDOW_MINUTES || 5),
  lowFastagThresholdPaise: Number(process.env.LOW_FASTAG_BALANCE_THRESHOLD || 150) * 100,
};

module.exports = config;
