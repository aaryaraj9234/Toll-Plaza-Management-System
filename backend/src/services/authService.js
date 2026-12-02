const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { getDb } = require('../db/database');
const { AppError } = require('../utils/errors');
const { validatePasswordStrength } = require('../utils/validators');
const { recordAudit } = require('../utils/audit');

let getNowMs = () => Date.now();

function setAuthClock(fn) {
  getNowMs = typeof fn === 'function' ? fn : () => Date.now();
}

function resetAuthClock() {
  getNowMs = () => Date.now();
}

function getDefaultPlazaCode() {
  try {
    const row = getDb()
      .prepare("SELECT setting_value FROM system_settings WHERE setting_key = 'PLAZA_CODE'")
      .get();
    return row?.setting_value || 'NH19-DK-01';
  } catch {
    return 'NH19-DK-01';
  }
}

function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    fullName: user.full_name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    plazaCode: user.plaza_code || getDefaultPlazaCode(),
    mustChangePassword: Boolean(user.must_change_password),
    status: user.status,
    lastLoginAt: user.last_login_at,
    createdAt: user.created_at,
  };
}

function login(username, password) {
  if (!username || !password) {
    throw new AppError(400, 'Username and password are required', 'MISSING_CREDENTIALS');
  }

  const db = getDb();
  const normalizedUsername = username.trim().toLowerCase();
  const user = db
    .prepare('SELECT * FROM users WHERE LOWER(username) = ? OR LOWER(email) = ?')
    .get(normalizedUsername, normalizedUsername);

  if (!user) {
    recordAudit({
      username: normalizedUsername,
      action: 'LOGIN_FAILED',
      entityType: 'AUTH',
      description: `Failed login attempt for unknown user ${normalizedUsername}`,
    });
    throw new AppError(401, 'Invalid username or password', 'INVALID_CREDENTIALS');
  }

  if (user.status === 'INACTIVE') {
    throw new AppError(403, 'Account is deactivated. Contact administrator.', 'ACCOUNT_INACTIVE');
  }

  if (user.locked_until) {
    const nowMs = getNowMs();
    const lockUntil = new Date(user.locked_until);
    if (lockUntil.getTime() > nowMs) {
      const remainingMin = Math.ceil((lockUntil.getTime() - nowMs) / 60000);
      throw new AppError(
        423,
        `Account is temporarily locked due to multiple failed attempts. Try again in ${remainingMin} minute(s).`,
        'ACCOUNT_LOCKED'
      );
    } else {
      db.prepare("UPDATE users SET status = 'ACTIVE', failed_attempts = 0, locked_until = NULL WHERE id = ?").run(
        user.id
      );
      user.status = 'ACTIVE';
      user.failed_attempts = 0;
      user.locked_until = null;
    }
  }

  const valid = bcrypt.compareSync(password, user.password_hash);
  if (!valid) {
    const nextAttempts = (user.failed_attempts || 0) + 1;
    if (nextAttempts >= config.maxFailedLoginAttempts) {
      const lockedUntil = new Date(getNowMs() + config.accountLockMinutes * 60 * 1000).toISOString();
      db.prepare("UPDATE users SET failed_attempts = ?, status = 'LOCKED', locked_until = ?, updated_at = datetime('now') WHERE id = ?")
        .run(nextAttempts, lockedUntil, user.id);

      recordAudit({
        userId: user.id,
        username: user.username,
        action: 'ACCOUNT_LOCKED',
        entityType: 'USER',
        entityId: user.id,
        description: `Account locked after ${nextAttempts} failed login attempts`,
      });
      throw new AppError(
        423,
        `Account locked after ${nextAttempts} failed attempts. Try again in ${config.accountLockMinutes} minutes.`,
        'ACCOUNT_LOCKED'
      );
    }

    db.prepare("UPDATE users SET failed_attempts = ?, updated_at = datetime('now') WHERE id = ?").run(
      nextAttempts,
      user.id
    );
    recordAudit({
      userId: user.id,
      username: user.username,
      action: 'LOGIN_FAILED',
      entityType: 'AUTH',
      description: `Failed login attempt (${nextAttempts}/${config.maxFailedLoginAttempts})`,
    });
    throw new AppError(401, 'Invalid username or password', 'INVALID_CREDENTIALS');
  }

  db.prepare(
    "UPDATE users SET failed_attempts = 0, locked_until = NULL, status = 'ACTIVE', last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?"
  ).run(user.id);

  const token = jwt.sign(
    { userId: user.id, username: user.username, role: user.role },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );

  recordAudit({
    userId: user.id,
    username: user.username,
    action: 'LOGIN_SUCCESS',
    entityType: 'AUTH',
    entityId: user.id,
    description: `User ${user.username} (${user.role}) logged in`,
  });

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  return { token, user: sanitizeUser(updated) };
}

function getProfile(userId) {
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) throw new AppError(404, 'User not found', 'USER_NOT_FOUND');
  return sanitizeUser(user);
}

function changePassword(userId, currentPassword, newPassword) {
  if (!currentPassword || !newPassword) {
    throw new AppError(400, 'Current password and new password are required', 'MISSING_PASSWORD');
  }
  validatePasswordStrength(newPassword);

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) throw new AppError(404, 'User not found', 'USER_NOT_FOUND');

  if (!bcrypt.compareSync(currentPassword, user.password_hash)) {
    throw new AppError(400, 'Current password is incorrect', 'INVALID_CURRENT_PASSWORD');
  }

  const hash = bcrypt.hashSync(newPassword, config.bcryptRounds);
  db.prepare("UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = datetime('now') WHERE id = ?").run(hash, userId);

  recordAudit({
    userId: user.id,
    username: user.username,
    action: 'PASSWORD_CHANGED',
    entityType: 'USER',
    entityId: user.id,
    description: `User ${user.username} changed password`,
  });

  return { message: 'Password updated successfully' };
}

module.exports = {
  sanitizeUser,
  login,
  getProfile,
  changePassword,
  setAuthClock,
  resetAuthClock,
};
