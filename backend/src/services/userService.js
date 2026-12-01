const bcrypt = require('bcryptjs');
const config = require('../config/env');
const { getDb } = require('../db/database');
const { AppError } = require('../utils/errors');
const { USER_ROLES, assertEnum, validateEmail, validatePasswordStrength } = require('../utils/validators');
const { recordAudit } = require('../utils/audit');
const { sanitizeUser } = require('./authService');

function listUsers({ search = '', role = '', status = '' } = {}) {
  const db = getDb();
  let query = 'SELECT * FROM users WHERE 1=1';
  const params = [];
  if (search) {
    query += ' AND (LOWER(username) LIKE ? OR LOWER(full_name) LIKE ? OR LOWER(email) LIKE ?)';
    const q = `%${search.trim().toLowerCase()}%`;
    params.push(q, q, q);
  }
  if (role) {
    query += ' AND role = ?';
    params.push(role);
  }
  if (status) {
    query += ' AND status = ?';
    params.push(status);
  }
  query += ' ORDER BY id ASC';
  return db.prepare(query).all(...params).map(sanitizeUser);
}

function createUser(payload, actor) {
  const username = (payload.username || '').trim().toLowerCase();
  const fullName = (payload.fullName || '').trim();
  const email = validateEmail(payload.email || '');
  const phone = payload.phone ? String(payload.phone).trim() : null;
  const role = assertEnum(payload.role, USER_ROLES, 'role');
  const plazaCode = payload.plazaCode ? String(payload.plazaCode).trim().toUpperCase() : null;

  if (!username || username.length < 3 || !/^[a-z0-9_.-]+$/.test(username)) {
    throw new AppError(400, 'Username must be at least 3 characters (letters, numbers, _, ., -)', 'INVALID_USERNAME');
  }
  if (!fullName) {
    throw new AppError(400, 'Full name is required', 'INVALID_FULL_NAME');
  }
  validatePasswordStrength(payload.password || '');

  const db = getDb();
  const existing = db
    .prepare('SELECT id FROM users WHERE LOWER(username) = ? OR LOWER(email) = ?')
    .get(username, email);
  if (existing) {
    throw new AppError(409, 'Username or email already exists', 'DUPLICATE_USER');
  }

  const hash = bcrypt.hashSync(payload.password, config.bcryptRounds);
  const info = db
    .prepare(`
      INSERT INTO users (username, full_name, email, phone, password_hash, role, plaza_code, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE')
    `)
    .run(username, fullName, email, phone, hash, role, plazaCode);

  const created = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  recordAudit({
    userId: actor.id,
    username: actor.username,
    action: 'USER_CREATED',
    entityType: 'USER',
    entityId: created.id,
    description: `Created user ${created.username} with role ${created.role}`,
  });

  return sanitizeUser(created);
}

function updateUser(id, payload, actor) {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!existing) throw new AppError(404, 'User not found', 'USER_NOT_FOUND');

  const fullName = payload.fullName !== undefined ? String(payload.fullName).trim() : existing.full_name;
  const email = payload.email !== undefined ? validateEmail(payload.email) : existing.email;
  const phone = payload.phone !== undefined ? (payload.phone ? String(payload.phone).trim() : null) : existing.phone;
  const role = payload.role !== undefined ? assertEnum(payload.role, USER_ROLES, 'role') : existing.role;
  const plazaCode = payload.plazaCode !== undefined
    ? (payload.plazaCode ? String(payload.plazaCode).trim().toUpperCase() : null)
    : existing.plaza_code;
  const status = payload.status !== undefined
    ? assertEnum(payload.status, ['ACTIVE', 'INACTIVE'], 'status')
    : existing.status;

  if (!fullName) throw new AppError(400, 'Full name cannot be empty', 'INVALID_FULL_NAME');
  if (existing.id === actor.id && status === 'INACTIVE') {
    throw new AppError(400, 'You cannot deactivate your own active account', 'SELF_DEACTIVATE_FORBIDDEN');
  }

  let passwordHash = existing.password_hash;
  if (payload.password) {
    validatePasswordStrength(payload.password);
    passwordHash = bcrypt.hashSync(payload.password, config.bcryptRounds);
  }

  db.prepare(`
    UPDATE users
    SET full_name = ?, email = ?, phone = ?, role = ?, plaza_code = ?, status = ?,
        failed_attempts = CASE WHEN ? = 'ACTIVE' THEN 0 ELSE failed_attempts END,
        locked_until = CASE WHEN ? = 'ACTIVE' THEN NULL ELSE locked_until END,
        password_hash = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(fullName, email, phone, role, plazaCode, status, status, status, passwordHash, id);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  recordAudit({
    userId: actor.id,
    username: actor.username,
    action: 'USER_UPDATED',
    entityType: 'USER',
    entityId: id,
    description: `Updated user ${updated.username} (role=${updated.role}, status=${updated.status})`,
  });

  return sanitizeUser(updated);
}

module.exports = { listUsers, createUser, updateUser };
