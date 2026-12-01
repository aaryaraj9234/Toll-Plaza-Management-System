const { getDb, withTransaction } = require('../db/database');
const { AppError } = require('../utils/errors');
const { VEHICLE_TYPES, JOURNEY_TYPES, assertEnum, toPaise } = require('../utils/validators');
const { getTodayIstDate } = require('../utils/dateTime');
const { recordAudit } = require('../utils/audit');

function listRates({ vehicleType = '', journeyType = '', activeOnly = false } = {}) {
  const db = getDb();
  let query = `
    SELECT r.*, u.username AS created_by_username
    FROM toll_rates r
    LEFT JOIN users u ON r.created_by = u.id
    WHERE 1=1
  `;
  const params = [];
  if (vehicleType) {
    query += ' AND r.vehicle_type = ?';
    params.push(vehicleType);
  }
  if (journeyType) {
    query += ' AND r.journey_type = ?';
    params.push(journeyType);
  }
  if (activeOnly === true || activeOnly === 'true') {
    query += ' AND r.is_active = 1';
  }
  query += ' ORDER BY r.is_active DESC, r.vehicle_type ASC, r.journey_type ASC, r.id DESC';
  return db.prepare(query).all(...params);
}

function getActiveRate(vehicleType, journeyType) {
  const db = getDb();
  return db
    .prepare('SELECT * FROM toll_rates WHERE vehicle_type = ? AND journey_type = ? AND is_active = 1 LIMIT 1')
    .get(vehicleType, journeyType);
}

function createRate(payload, actor) {
  const vehicleType = assertEnum(payload.vehicleType, VEHICLE_TYPES, 'vehicleType');
  const journeyType = assertEnum(payload.journeyType, JOURNEY_TYPES, 'journeyType');
  const amountPaise = toPaise(payload.amountInr);
  const effectiveDate = payload.effectiveDate || getTodayIstDate();
  const notes = payload.notes ? String(payload.notes).trim() : null;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
    throw new AppError(400, 'Effective date must be in YYYY-MM-DD format', 'INVALID_EFFECTIVE_DATE');
  }

  const db = getDb();
  const duplicate = getActiveRate(vehicleType, journeyType);
  if (duplicate && !payload.replaceExisting) {
    throw new AppError(
      409,
      `An active rate already exists for ${vehicleType} (${journeyType}). Update it or choose replaceExisting.`,
      'DUPLICATE_RATE'
    );
  }

  const created = withTransaction((txDb) => {
    if (duplicate && payload.replaceExisting) {
      txDb
        .prepare("UPDATE toll_rates SET is_active = 0, updated_at = datetime('now') WHERE id = ?")
        .run(duplicate.id);
    }

    const info = txDb
      .prepare(`
        INSERT INTO toll_rates (vehicle_type, journey_type, amount_paise, effective_date, is_active, notes, created_by)
        VALUES (?, ?, ?, ?, 1, ?, ?)
      `)
      .run(vehicleType, journeyType, amountPaise, effectiveDate, notes, actor.id);

    return txDb.prepare('SELECT * FROM toll_rates WHERE id = ?').get(info.lastInsertRowid);
  });

  recordAudit({
    userId: actor.id,
    username: actor.username,
    action: 'RATE_CREATED',
    entityType: 'TOLL_RATE',
    entityId: created.id,
    description: `Set active toll rate ${vehicleType}/${journeyType} = INR ${(amountPaise / 100).toFixed(2)}`,
  });

  return created;
}

function updateRate(id, payload, actor) {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM toll_rates WHERE id = ?').get(id);
  if (!existing) throw new AppError(404, 'Toll rate not found', 'RATE_NOT_FOUND');

  const newAmountPaise = payload.amountInr !== undefined ? toPaise(payload.amountInr) : existing.amount_paise;
  const newEffectiveDate = payload.effectiveDate || existing.effective_date;
  const newNotes = payload.notes !== undefined ? (payload.notes ? String(payload.notes).trim() : null) : existing.notes;
  const isActive = payload.isActive !== undefined ? (payload.isActive ? 1 : 0) : existing.is_active;

  // Preserve historical rate amounts if referenced by transactions by creating a new revision
  const usedInTx = db.prepare('SELECT COUNT(*) AS cnt FROM toll_transactions WHERE rate_id = ?').get(id).cnt;

  const result = withTransaction((txDb) => {
    if (usedInTx > 0 && newAmountPaise !== existing.amount_paise) {
      txDb.prepare("UPDATE toll_rates SET is_active = 0, updated_at = datetime('now') WHERE id = ?").run(id);
      const info = txDb
        .prepare(`
          INSERT INTO toll_rates (vehicle_type, journey_type, amount_paise, effective_date, is_active, notes, created_by)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          existing.vehicle_type,
          existing.journey_type,
          newAmountPaise,
          newEffectiveDate,
          isActive,
          newNotes,
          actor.id
        );
      return txDb.prepare('SELECT * FROM toll_rates WHERE id = ?').get(info.lastInsertRowid);
    }

    if (isActive === 1 && existing.is_active === 0) {
      const otherActive = txDb
        .prepare('SELECT id FROM toll_rates WHERE vehicle_type = ? AND journey_type = ? AND is_active = 1 AND id != ?')
        .get(existing.vehicle_type, existing.journey_type, id);
      if (otherActive) {
        throw new AppError(409, 'Another active rate already exists for this vehicle and journey type', 'DUPLICATE_RATE');
      }
    }

    txDb
      .prepare(`
        UPDATE toll_rates
        SET amount_paise = ?, effective_date = ?, is_active = ?, notes = ?, updated_at = datetime('now')
        WHERE id = ?
      `)
      .run(newAmountPaise, newEffectiveDate, isActive, newNotes, id);

    return txDb.prepare('SELECT * FROM toll_rates WHERE id = ?').get(id);
  });

  recordAudit({
    userId: actor.id,
    username: actor.username,
    action: 'RATE_UPDATED',
    entityType: 'TOLL_RATE',
    entityId: result.id,
    description: `Updated rate ${result.vehicle_type}/${result.journey_type} = INR ${(result.amount_paise / 100).toFixed(2)} (active=${result.is_active})`,
  });

  return result;
}

module.exports = {
  listRates,
  getActiveRate,
  createRate,
  updateRate,
};
