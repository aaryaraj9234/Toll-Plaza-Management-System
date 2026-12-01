const { getDb } = require('../db/database');
const { AppError } = require('../utils/errors');
const { broadcastEvent } = require('../utils/websocket');

function createAlert({
  alertType,
  severity = 'WARNING',
  registrationNumber = null,
  laneId = null,
  vehicleId = null,
  message,
  isSimulated = false,
}) {
  const db = getDb();
  const info = db
    .prepare(`
      INSERT INTO alerts (alert_type, severity, registration_number, lane_id, vehicle_id, message, is_simulated)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      alertType,
      severity,
      registrationNumber,
      laneId,
      vehicleId,
      message,
      isSimulated ? 1 : 0
    );

  const alert = db
    .prepare(`
      SELECT a.*, l.lane_number, l.lane_name
      FROM alerts a
      LEFT JOIN toll_lanes l ON a.lane_id = l.id
      WHERE a.id = ?
    `)
    .get(info.lastInsertRowid);

  broadcastEvent('ALERT_CREATED', alert);
  return alert;
}

function listAlerts({ alertType = '', isRead = '', includeSimulated = true, limit = 100 } = {}) {
  const db = getDb();
  let query = `
    SELECT a.*, l.lane_number, l.lane_name
    FROM alerts a
    LEFT JOIN toll_lanes l ON a.lane_id = l.id
    WHERE 1=1
  `;
  const params = [];

  if (alertType) {
    query += ' AND a.alert_type = ?';
    params.push(alertType);
  }
  if (isRead === '0' || isRead === 'false' || isRead === false) {
    query += ' AND a.is_read = 0';
  } else if (isRead === '1' || isRead === 'true' || isRead === true) {
    query += ' AND a.is_read = 1';
  }
  if (!includeSimulated) {
    query += ' AND a.is_simulated = 0';
  }

  query += ' ORDER BY a.created_at DESC, a.id DESC LIMIT ?';
  params.push(Math.min(Number(limit) || 100, 500));

  const items = db.prepare(query).all(...params);
  const unreadCount = db
    .prepare('SELECT COUNT(*) AS cnt FROM alerts WHERE is_read = 0 AND is_simulated = 0')
    .get().cnt;

  return { items, unreadCount };
}

function markAlertRead(id) {
  const db = getDb();
  const existing = db.prepare('SELECT id FROM alerts WHERE id = ?').get(id);
  if (!existing) throw new AppError(404, 'Alert not found', 'ALERT_NOT_FOUND');

  db.prepare('UPDATE alerts SET is_read = 1 WHERE id = ?').run(id);
  return db.prepare('SELECT * FROM alerts WHERE id = ?').get(id);
}

function markAllRead() {
  const db = getDb();
  const info = db.prepare('UPDATE alerts SET is_read = 1 WHERE is_read = 0').run();
  return { updated: info.changes };
}

module.exports = {
  createAlert,
  listAlerts,
  markAlertRead,
  markAllRead,
};
