const { getDb } = require('../db/database');
const logger = require('../config/logger');

function recordAudit({ userId = null, username = 'SYSTEM', action, entityType, entityId = null, description, metadata = null }) {
  try {
    const db = getDb();
    db.prepare(`
      INSERT INTO audit_logs (user_id, username, action, entity_type, entity_id, description, metadata)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      userId,
      username,
      action,
      entityType,
      entityId != null ? String(entityId) : null,
      description,
      metadata ? JSON.stringify(metadata) : null
    );
  } catch (err) {
    logger.error('Failed to record audit log', { error: err.message, action, entityType });
  }
}

module.exports = { recordAudit };
