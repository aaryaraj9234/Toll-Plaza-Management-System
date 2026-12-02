const { getDb, withTransaction } = require('../db/database');
const { AppError } = require('../utils/errors');
const { VEHICLE_TYPES, JOURNEY_TYPES, assertEnum, toPaise, isValidCalendarDate } = require('../utils/validators');
const { getTodayIstDate } = require('../utils/dateTime');
const { recordAudit } = require('../utils/audit');

function getActiveRate(vehicleType, journeyType, onDateIst = getTodayIstDate()) {
  const db = getDb();
  return db
    .prepare(`
      SELECT * FROM toll_rates
      WHERE vehicle_type = ? AND journey_type = ? AND is_active = 1
        AND effective_date <= ?
      ORDER BY effective_date DESC, id DESC
      LIMIT 1
    `)
    .get(vehicleType, journeyType, onDateIst);
}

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
  query += ' ORDER BY r.is_active DESC, r.vehicle_type ASC, r.journey_type ASC, r.effective_date DESC, r.id DESC';
  const rows = db.prepare(query).all(...params);

  const todayIst = getTodayIstDate();
  const currentWinningIds = new Map();
  const activeCandidates = db
    .prepare(`
      SELECT id, vehicle_type, journey_type, effective_date
      FROM toll_rates
      WHERE is_active = 1 AND effective_date <= ?
      ORDER BY effective_date DESC, id DESC
    `)
    .all(todayIst);

  for (const c of activeCandidates) {
    const key = `${c.vehicle_type}::${c.journey_type}`;
    if (!currentWinningIds.has(key)) {
      currentWinningIds.set(key, c.id);
    }
  }

  return rows.map((r) => {
    const key = `${r.vehicle_type}::${r.journey_type}`;
    let lifecycleStatus = 'EXPIRED';
    if (r.is_active === 1) {
      if (r.effective_date > todayIst) {
        lifecycleStatus = 'SCHEDULED';
      } else if (currentWinningIds.get(key) === r.id) {
        lifecycleStatus = 'ACTIVE';
      } else {
        lifecycleStatus = 'EXPIRED';
      }
    }
    return { ...r, lifecycle_status: lifecycleStatus };
  });
}

function createRate(payload, actor) {
  const vehicleType = assertEnum(payload.vehicleType, VEHICLE_TYPES, 'vehicleType');
  const journeyType = assertEnum(payload.journeyType, JOURNEY_TYPES, 'journeyType');
  const amountPaise = toPaise(payload.amountInr);
  if (amountPaise <= 0) {
    throw new AppError(400, 'Toll rate amount must be greater than zero', 'INVALID_AMOUNT');
  }
  const effectiveDate = payload.effectiveDate || getTodayIstDate();
  const notes = payload.notes ? String(payload.notes).trim() : null;

  if (!isValidCalendarDate(effectiveDate)) {
    throw new AppError(400, 'Effective date must be a valid calendar date (YYYY-MM-DD)', 'INVALID_EFFECTIVE_DATE');
  }

  const db = getDb();
  const duplicateSameDate = db
    .prepare('SELECT * FROM toll_rates WHERE vehicle_type = ? AND journey_type = ? AND effective_date = ? AND is_active = 1')
    .get(vehicleType, journeyType, effectiveDate);

  if (duplicateSameDate && !payload.replaceExisting) {
    throw new AppError(
      409,
      `An active rate already exists for ${vehicleType} (${journeyType}) on ${effectiveDate}. Update it or choose replaceExisting.`,
      'DUPLICATE_RATE'
    );
  }

  const created = withTransaction((txDb) => {
    if (duplicateSameDate && payload.replaceExisting) {
      txDb
        .prepare("UPDATE toll_rates SET is_active = 0, updated_at = datetime('now') WHERE id = ?")
        .run(duplicateSameDate.id);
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
    description: `Set toll rate ${vehicleType}/${journeyType} = INR ${(amountPaise / 100).toFixed(2)} effective ${effectiveDate}`,
  });

  return created;
}

function updateRate(id, payload, actor) {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM toll_rates WHERE id = ?').get(id);
  if (!existing) throw new AppError(404, 'Toll rate not found', 'RATE_NOT_FOUND');

  const newAmountPaise = payload.amountInr !== undefined ? toPaise(payload.amountInr) : existing.amount_paise;
  if (newAmountPaise <= 0) {
    throw new AppError(400, 'Toll rate amount must be greater than zero', 'INVALID_AMOUNT');
  }
  const newEffectiveDate = payload.effectiveDate || existing.effective_date;
  if (!isValidCalendarDate(newEffectiveDate)) {
    throw new AppError(400, 'Effective date must be a valid calendar date (YYYY-MM-DD)', 'INVALID_EFFECTIVE_DATE');
  }
  const newNotes = payload.notes !== undefined ? (payload.notes ? String(payload.notes).trim() : null) : existing.notes;
  const isActive = payload.isActive !== undefined ? (payload.isActive ? 1 : 0) : existing.is_active;

  const usedInTx = db.prepare('SELECT COUNT(*) AS cnt FROM toll_transactions WHERE rate_id = ?').get(id).cnt;
  const todayIst = getTodayIstDate();

  const result = withTransaction((txDb) => {
    if (existing.is_active === 1 && isActive === 0) {
      const otherEffective = txDb
        .prepare(`
          SELECT id FROM toll_rates
          WHERE vehicle_type = ? AND journey_type = ? AND is_active = 1
            AND effective_date <= ? AND id != ?
          LIMIT 1
        `)
        .get(existing.vehicle_type, existing.journey_type, todayIst, id);
      if (!otherEffective) {
        throw new AppError(
          400,
          'Cannot deactivate the only active effective rate for this vehicle and journey type',
          'LAST_ACTIVE_RATE'
        );
      }
    }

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

    if (isActive === 1 && (existing.is_active === 0 || newEffectiveDate !== existing.effective_date)) {
      const otherActive = txDb
        .prepare('SELECT id FROM toll_rates WHERE vehicle_type = ? AND journey_type = ? AND effective_date = ? AND is_active = 1 AND id != ?')
        .get(existing.vehicle_type, existing.journey_type, newEffectiveDate, id);
      if (otherActive) {
        throw new AppError(409, 'Another active rate already exists for this vehicle, journey type, and effective date', 'DUPLICATE_RATE');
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
