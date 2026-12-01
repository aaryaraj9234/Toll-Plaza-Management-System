const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const config = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  logLevel: process.env.LOG_LEVEL || 'info',
  logDir: process.env.LOG_DIR || path.resolve(__dirname, '../../logs'),
  jwtSecret: process.env.JWT_SECRET || 'tpms-dev-jwt-secret-change-in-production-2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS || 10),
  maxFailedLoginAttempts: Number(process.env.MAX_FAILED_LOGIN_ATTEMPTS || 5),
  accountLockMinutes: Number(process.env.ACCOUNT_LOCK_MINUTES || 15),
  dbPath: process.env.DB_PATH || path.resolve(__dirname, '../../data/toll_plaza.db'),
  seedDemoData: (process.env.SEED_DEMO_DATA || 'true').toLowerCase() !== 'false',
  bootstrapAdminUsername: process.env.BOOTSTRAP_ADMIN_USERNAME || 'admin',
  bootstrapAdminEmail: process.env.BOOTSTRAP_ADMIN_EMAIL || 'admin@tollplaza.local',
  bootstrapAdminPassword: process.env.BOOTSTRAP_ADMIN_PASSWORD || 'Admin@12345',
  duplicateTollWindowMinutes: Number(process.env.DUPLICATE_TOLL_WINDOW_MINUTES || 5),
  lowFastagThresholdPaise: Number(process.env.LOW_FASTAG_BALANCE_THRESHOLD || 150) * 100,
};

module.exports = config;
