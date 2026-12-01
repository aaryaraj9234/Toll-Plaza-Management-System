const { getDb } = require('../db/database');
const { AppError } = require('../utils/errors');
const { LANE_TYPES, LANE_STATUSES, assertEnum } = require('../utils/validators');
const { IST_TODAY_SQL, istDateExpr } = require('../utils/dateTime');
const { recordAudit } = require('../utils/audit');
const { createAlert } = require('./alertService');
const { broadcastEvent } = require('../utils/websocket');

function listLanes() {
  const db = getDb();
  return db
    .prepare(`
      SELECT
        l.*,
        u.username AS operator_username,
        u.full_name AS operator_name,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.is_simulated = 0 AND ${istDateExpr('t.created_at')} = ${IST_TODAY_SQL} THEN 1 ELSE 0 END), 0) AS today_vehicles,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.is_simulated = 0 AND ${istDateExpr('t.created_at')} = ${IST_TODAY_SQL} THEN t.final_amount_paise ELSE 0 END), 0) AS today_revenue_paise,
        MAX(t.created_at) AS last_transaction_at
      FROM toll_lanes l
      LEFT JOIN users u ON l.assigned_operator_id = u.id
      LEFT JOIN toll_transactions t ON t.lane_id = l.id
      GROUP BY l.id
      ORDER BY l.lane_number ASC
    `)
    .all();
}

function getLaneById(id) {
  const db = getDb();
  const lane = db
    .prepare(`
      SELECT l.*, u.username AS operator_username, u.full_name AS operator_name
      FROM toll_lanes l
      LEFT JOIN users u ON l.assigned_operator_id = u.id
      WHERE l.id = ?
    `)
    .get(id);
  if (!lane) throw new AppError(404, 'Toll lane not found', 'LANE_NOT_FOUND');
  return lane;
}

function createLane(payload, actor) {
  const laneNumber = String(payload.laneNumber || '').trim().toUpperCase();
  const laneName = String(payload.laneName || '').trim();
  const laneType = assertEnum(payload.laneType, LANE_TYPES, 'laneType');
  const direction = assertEnum(
    payload.direction || 'NORTHBOUND',
    ['NORTHBOUND', 'SOUTHBOUND', 'EASTBOUND', 'WESTBOUND'],
    'direction'
  );
  const status = assertEnum(payload.status || 'OPEN', LANE_STATUSES, 'status');

  if (!laneNumber || !laneName) {
    throw new AppError(400, 'Lane number and lane name are required', 'INVALID_LANE');
  }

  const db = getDb();
  const existing = db.prepare('SELECT id FROM toll_lanes WHERE lane_number = ?').get(laneNumber);
  if (existing) {
    throw new AppError(409, `Lane ${laneNumber} already exists`, 'DUPLICATE_LANE');
  }

  let operatorId = null;
  if (payload.assignedOperatorId) {
    const op = db.prepare('SELECT id FROM users WHERE id = ?').get(payload.assignedOperatorId);
    if (!op) throw new AppError(404, 'Assigned operator not found', 'USER_NOT_FOUND');
    operatorId = op.id;
  }

  const info = db
    .prepare(`
      INSERT INTO toll_lanes (lane_number, lane_name, lane_type, direction, status, assigned_operator_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    .run(laneNumber, laneName, laneType, direction, status, operatorId);

  const created = getLaneById(info.lastInsertRowid);
  recordAudit({
    userId: actor.id,
    username: actor.username,
    action: 'LANE_CREATED',
    entityType: 'TOLL_LANE',
    entityId: created.id,
    description: `Created lane ${created.lane_number} (${created.lane_type}, ${created.status})`,
  });
  broadcastEvent('LANE_UPDATED', created);
  return created;
}

function updateLane(id, payload, actor) {
  const db = getDb();
  const existing = getLaneById(id);

  const laneName = payload.laneName !== undefined ? String(payload.laneName).trim() : existing.lane_name;
  const laneType = payload.laneType !== undefined ? assertEnum(payload.laneType, LANE_TYPES, 'laneType') : existing.lane_type;
  const direction = payload.direction !== undefined
    ? assertEnum(payload.direction, ['NORTHBOUND', 'SOUTHBOUND', 'EASTBOUND', 'WESTBOUND'], 'direction')
    : existing.direction;
  const status = payload.status !== undefined ? assertEnum(payload.status, LANE_STATUSES, 'status') : existing.status;

  let operatorId = existing.assigned_operator_id;
  if (payload.assignedOperatorId !== undefined) {
    if (payload.assignedOperatorId === null || payload.assignedOperatorId === '') {
      operatorId = null;
    } else {
      const op = db.prepare('SELECT id FROM users WHERE id = ?').get(payload.assignedOperatorId);
      if (!op) throw new AppError(404, 'Assigned operator not found', 'USER_NOT_FOUND');
      operatorId = op.id;
    }
  }

  db.prepare(`
    UPDATE toll_lanes
    SET lane_name = ?, lane_type = ?, direction = ?, status = ?, assigned_operator_id = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(laneName, laneType, direction, status, operatorId, id);

  const updated = getLaneById(id);

  if (existing.status !== updated.status && (updated.status === 'CLOSED' || updated.status === 'MAINTENANCE')) {
    createAlert({
      alertType: 'LANE_STATUS',
      severity: 'INFO',
      laneId: updated.id,
      message: `${updated.lane_number} (${updated.lane_name}) status changed to ${updated.status} by ${actor.username}`,
    });
  }

  recordAudit({
    userId: actor.id,
    username: actor.username,
    action: 'LANE_UPDATED',
    entityType: 'TOLL_LANE',
    entityId: id,
    description: `Updated lane ${updated.lane_number} (status=${updated.status}, type=${updated.lane_type})`,
  });
  broadcastEvent('LANE_UPDATED', updated);
  return updated;
}

module.exports = {
  listLanes,
  getLaneById,
  createLane,
  updateLane,
};
