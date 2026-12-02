const { getDb, withTransaction } = require('../db/database');
const { AppError } = require('../utils/errors');
const {
  VEHICLE_TYPES,
  VEHICLE_STATUSES,
  validateRegNumber,
  normalizeRegNumber,
  validatePhoneNumber,
  assertEnum,
  toPaise,
} = require('../utils/validators');
const { recordAudit } = require('../utils/audit');

function listVehicles({ search = '', vehicleType = '', status = '', fastagStatus = '', page = 1, limit = 50 } = {}) {
  const db = getDb();
  let where = 'WHERE 1=1';
  const params = [];

  if (search) {
    const q = `%${search.trim().toUpperCase()}%`;
    where += ' AND (UPPER(registration_number) LIKE ? OR UPPER(COALESCE(fastag_id, \'\')) LIKE ? OR UPPER(owner_name) LIKE ?)';
    params.push(q, q, q);
  }
  if (vehicleType) {
    where += ' AND vehicle_type = ?';
    params.push(vehicleType);
  }
  if (status) {
    where += ' AND status = ?';
    params.push(status);
  }
  if (fastagStatus) {
    where += ' AND fastag_status = ?';
    params.push(fastagStatus);
  }

  const pageNum = Math.max(1, Number(page) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(limit) || 50));
  const offset = (pageNum - 1) * pageSize;

  const total = db.prepare(`SELECT COUNT(*) AS cnt FROM vehicles ${where}`).get(...params).cnt;
  const items = db
    .prepare(`SELECT * FROM vehicles ${where} ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?`)
    .all(...params, pageSize, offset);

  return {
    items,
    pagination: {
      page: pageNum,
      limit: pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

function getVehicleById(id) {
  const db = getDb();
  const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id);
  if (!vehicle) throw new AppError(404, 'Vehicle not found', 'VEHICLE_NOT_FOUND');

  const ledger = db
    .prepare('SELECT * FROM fastag_ledger WHERE vehicle_id = ? ORDER BY created_at DESC, id DESC LIMIT 50')
    .all(id);

  const transactions = db
    .prepare(`
      SELECT t.*, l.lane_number, l.lane_name
      FROM toll_transactions t
      LEFT JOIN toll_lanes l ON t.lane_id = l.id
      WHERE t.vehicle_id = ? AND t.is_simulated = 0
      ORDER BY t.created_at DESC, t.id DESC
      LIMIT 50
    `)
    .all(id);

  const stats = db
    .prepare(`
      SELECT
        COUNT(*) AS total_trips,
        COALESCE(SUM(CASE WHEN payment_status = 'SUCCESS' THEN final_amount_paise ELSE 0 END), 0) AS total_spent_paise
      FROM toll_transactions
      WHERE vehicle_id = ? AND is_simulated = 0
    `)
    .get(id);

  return { vehicle, ledger, transactions, stats };
}

function lookupVehicleByReg(regNumber) {
  const normalized = normalizeRegNumber(regNumber);
  if (!normalized) {
    throw new AppError(400, 'Vehicle registration number is required', 'MISSING_REG_NUMBER');
  }
  const db = getDb();
  return db.prepare('SELECT * FROM vehicles WHERE registration_number = ?').get(normalized) || null;
}

function lookupVehicleByFastag(fastagId) {
  const normalized = String(fastagId || '').trim().toUpperCase();
  if (!normalized) {
    throw new AppError(400, 'FASTag ID is required', 'MISSING_FASTAG_ID');
  }
  const db = getDb();
  const vehicle = db.prepare('SELECT * FROM vehicles WHERE UPPER(fastag_id) = ?').get(normalized);
  if (!vehicle) throw new AppError(404, 'No vehicle linked to this FASTag ID', 'FASTAG_NOT_FOUND');
  return vehicle;
}

function createVehicle(payload, actor) {
  const registrationNumber = validateRegNumber(payload.registrationNumber);
  const vehicleType = assertEnum(payload.vehicleType, VEHICLE_TYPES, 'vehicleType');
  const ownerName = String(payload.ownerName || '').trim();
  if (!ownerName) throw new AppError(400, 'Owner name is required', 'INVALID_OWNER_NAME');

  const ownerPhone = payload.ownerPhone ? String(payload.ownerPhone).trim() : null;
  const vehicleModel = payload.vehicleModel ? String(payload.vehicleModel).trim() : null;
  const stateCode = payload.stateCode
    ? String(payload.stateCode).trim().toUpperCase().slice(0, 4)
    : registrationNumber.slice(0, 2);
  const fastagId = payload.fastagId ? String(payload.fastagId).trim().toUpperCase() : null;
  const initialBalancePaise = payload.fastagBalanceInr !== undefined && payload.fastagBalanceInr !== ''
    ? toPaise(payload.fastagBalanceInr)
    : 0;
  if (initialBalancePaise > 0 && actor?.role !== 'ADMIN') {
    throw new AppError(403, 'Only Administrators can set an initial FASTag balance', 'FORBIDDEN');
  }
  const status = assertEnum(payload.status || 'ACTIVE', VEHICLE_STATUSES, 'status');
  const fastagStatus = fastagId
    ? assertEnum(payload.fastagStatus || 'ACTIVE', ['ACTIVE', 'BLOCKED', 'INACTIVE'], 'fastagStatus')
    : 'UNLINKED';

  const db = getDb();
  const dupReg = db.prepare('SELECT id FROM vehicles WHERE registration_number = ?').get(registrationNumber);
  if (dupReg) {
    throw new AppError(409, `Vehicle ${registrationNumber} is already registered`, 'DUPLICATE_VEHICLE');
  }
  if (fastagId) {
    const dupTag = db.prepare('SELECT id FROM vehicles WHERE UPPER(fastag_id) = ?').get(fastagId);
    if (dupTag) {
      throw new AppError(409, `FASTag ID ${fastagId} is already linked to another vehicle`, 'DUPLICATE_FASTAG');
    }
  }

  const created = withTransaction((txDb) => {
    const info = txDb
      .prepare(`
        INSERT INTO vehicles (
          registration_number, vehicle_type, owner_name, owner_phone, vehicle_model, state_code,
          fastag_id, fastag_balance_paise, fastag_status, status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        registrationNumber,
        vehicleType,
        ownerName,
        ownerPhone,
        vehicleModel,
        stateCode,
        fastagId,
        initialBalancePaise,
        fastagStatus,
        status
      );

    if (fastagId && initialBalancePaise > 0) {
      txDb
        .prepare(`
          INSERT INTO fastag_ledger (
            vehicle_id, fastag_id, entry_type, amount_paise, balance_before_paise, balance_after_paise,
            reference_uid, description, created_by
          )
          VALUES (?, ?, 'RECHARGE', ?, 0, ?, ?, 'Initial FASTag balance on registration', ?)
        `)
        .run(
          info.lastInsertRowid,
          fastagId,
          initialBalancePaise,
          initialBalancePaise,
          `INIT-${registrationNumber}`,
          actor.id
        );
    }

    return txDb.prepare('SELECT * FROM vehicles WHERE id = ?').get(info.lastInsertRowid);
  });

  recordAudit({
    userId: actor.id,
    username: actor.username,
    action: 'VEHICLE_CREATED',
    entityType: 'VEHICLE',
    entityId: created.id,
    description: `Registered vehicle ${created.registration_number} (${created.vehicle_type})`,
  });

  return created;
}

function updateVehicle(id, payload, actor) {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id);
  if (!existing) throw new AppError(404, 'Vehicle not found', 'VEHICLE_NOT_FOUND');

  const registrationNumber = payload.registrationNumber !== undefined
    ? validateRegNumber(payload.registrationNumber)
    : existing.registration_number;
  const vehicleType = payload.vehicleType !== undefined
    ? assertEnum(payload.vehicleType, VEHICLE_TYPES, 'vehicleType')
    : existing.vehicle_type;
  const ownerName = payload.ownerName !== undefined
    ? String(payload.ownerName).trim()
    : existing.owner_name;
  if (!ownerName) throw new AppError(400, 'Owner name cannot be empty', 'INVALID_OWNER_NAME');

  const ownerPhone = payload.ownerPhone !== undefined ? (payload.ownerPhone ? String(payload.ownerPhone).trim() : null) : existing.owner_phone;
  const vehicleModel = payload.vehicleModel !== undefined ? (payload.vehicleModel ? String(payload.vehicleModel).trim() : null) : existing.vehicle_model;
  const status = payload.status !== undefined ? assertEnum(payload.status, VEHICLE_STATUSES, 'status') : existing.status;

  let fastagId = existing.fastag_id;
  if (payload.fastagId !== undefined) {
    fastagId = payload.fastagId ? String(payload.fastagId).trim().toUpperCase() : null;
  }

  let fastagStatus = existing.fastag_status;
  if (!fastagId) {
    fastagStatus = 'UNLINKED';
  } else if (payload.fastagStatus !== undefined) {
    fastagStatus = assertEnum(payload.fastagStatus, ['ACTIVE', 'BLOCKED', 'INACTIVE'], 'fastagStatus');
  } else if (existing.fastag_status === 'UNLINKED') {
    fastagStatus = 'ACTIVE';
  }

  if (registrationNumber !== existing.registration_number) {
    const dupReg = db.prepare('SELECT id FROM vehicles WHERE registration_number = ? AND id != ?').get(registrationNumber, id);
    if (dupReg) throw new AppError(409, `Vehicle ${registrationNumber} already exists`, 'DUPLICATE_VEHICLE');
  }
  if (fastagId && fastagId !== existing.fastag_id) {
    const dupTag = db.prepare('SELECT id FROM vehicles WHERE UPPER(fastag_id) = ? AND id != ?').get(fastagId, id);
    if (dupTag) throw new AppError(409, `FASTag ID ${fastagId} is already linked to another vehicle`, 'DUPLICATE_FASTAG');
  }

  db.prepare(`
    UPDATE vehicles
    SET registration_number = ?, vehicle_type = ?, owner_name = ?, owner_phone = ?,
        vehicle_model = ?, fastag_id = ?, fastag_status = ?, status = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(registrationNumber, vehicleType, ownerName, ownerPhone, vehicleModel, fastagId, fastagStatus, status, id);

  const updated = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id);
  recordAudit({
    userId: actor.id,
    username: actor.username,
    action: 'VEHICLE_UPDATED',
    entityType: 'VEHICLE',
    entityId: id,
    description: `Updated vehicle ${updated.registration_number} (status=${updated.status}, fastagStatus=${updated.fastag_status})`,
  });

  return updated;
}

function deleteVehicle(id, actor) {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id);
  if (!existing) throw new AppError(404, 'Vehicle not found', 'VEHICLE_NOT_FOUND');

  const txCount = db.prepare('SELECT COUNT(*) AS cnt FROM toll_transactions WHERE vehicle_id = ?').get(id).cnt;
  if (txCount > 0) {
    db.prepare("UPDATE vehicles SET status = 'INACTIVE', updated_at = datetime('now') WHERE id = ?").run(id);
    recordAudit({
      userId: actor.id,
      username: actor.username,
      action: 'VEHICLE_DEACTIVATED',
      entityType: 'VEHICLE',
      entityId: id,
      description: `Deactivated vehicle ${existing.registration_number} (preserved ${txCount} historical transactions)`,
    });
    return { mode: 'DEACTIVATED', message: 'Vehicle has transaction history and was deactivated to preserve audit records.' };
  }

  db.prepare('DELETE FROM vehicles WHERE id = ?').run(id);
  recordAudit({
    userId: actor.id,
    username: actor.username,
    action: 'VEHICLE_DELETED',
    entityType: 'VEHICLE',
    entityId: id,
    description: `Deleted vehicle ${existing.registration_number}`,
  });
  return { mode: 'DELETED', message: 'Vehicle deleted permanently.' };
}

function rechargeFastag(id, amountInr, description, actor) {
  const amountPaise = toPaise(amountInr);
  if (amountPaise <= 0) {
    throw new AppError(400, 'Recharge amount must be greater than zero', 'INVALID_RECHARGE_AMOUNT');
  }

  const updated = withTransaction((txDb) => {
    const vehicle = txDb.prepare('SELECT * FROM vehicles WHERE id = ?').get(id);
    if (!vehicle) throw new AppError(404, 'Vehicle not found', 'VEHICLE_NOT_FOUND');
    if (!vehicle.fastag_id || vehicle.fastag_status === 'UNLINKED') {
      throw new AppError(400, 'Link a FASTag ID before recharging wallet', 'FASTAG_NOT_LINKED');
    }

    const before = vehicle.fastag_balance_paise;
    const after = before + amountPaise;

    txDb
      .prepare("UPDATE vehicles SET fastag_balance_paise = ?, updated_at = datetime('now') WHERE id = ?")
      .run(after, id);

    const refUid = `RCH-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    txDb
      .prepare(`
        INSERT INTO fastag_ledger (
          vehicle_id, fastag_id, entry_type, amount_paise, balance_before_paise, balance_after_paise,
          reference_uid, description, created_by
        )
        VALUES (?, ?, 'RECHARGE', ?, ?, ?, ?, ?, ?)
      `)
      .run(
        id,
        vehicle.fastag_id,
        amountPaise,
        before,
        after,
        refUid,
        description || 'Demo FASTag wallet recharge',
        actor.id
      );

    return {
      vehicle: txDb.prepare('SELECT * FROM vehicles WHERE id = ?').get(id),
      referenceUid: refUid,
      rechargedPaise: amountPaise,
    };
  });

  recordAudit({
    userId: actor.id,
    username: actor.username,
    action: 'FASTAG_RECHARGED',
    entityType: 'VEHICLE',
    entityId: id,
    description: `Recharged FASTag ${updated.vehicle.fastag_id} (${updated.vehicle.registration_number}) by INR ${(amountPaise / 100).toFixed(2)}`,
  });

  return updated;
}

function registerVehiclePublic(payload) {
  const registrationNumber = validateRegNumber(payload.registrationNumber);
  const vehicleType = assertEnum(payload.vehicleType, VEHICLE_TYPES, 'vehicleType');
  const ownerName = String(payload.ownerName || '').trim();
  if (!ownerName) throw new AppError(400, 'Owner name is required', 'INVALID_OWNER_NAME');
  const ownerPhone = validatePhoneNumber(payload.ownerPhone);
  const vehicleModel = payload.vehicleModel ? String(payload.vehicleModel).trim() : null;
  const stateCode = payload.stateCode
    ? String(payload.stateCode).trim().toUpperCase().slice(0, 4)
    : registrationNumber.slice(0, 2);
  const fastagId = payload.fastagId ? String(payload.fastagId).trim().toUpperCase() : null;

  const db = getDb();
  const dupReg = db.prepare('SELECT id FROM vehicles WHERE registration_number = ?').get(registrationNumber);
  if (dupReg) {
    throw new AppError(409, `Vehicle ${registrationNumber} is already registered`, 'DUPLICATE_VEHICLE');
  }
  if (fastagId) {
    const dupTag = db.prepare('SELECT id FROM vehicles WHERE UPPER(fastag_id) = ?').get(fastagId);
    if (dupTag) {
      throw new AppError(409, `FASTag ID ${fastagId} is already linked to another vehicle`, 'DUPLICATE_FASTAG');
    }
  }

  const info = db
    .prepare(`
      INSERT INTO vehicles (
        registration_number, vehicle_type, owner_name, owner_phone, vehicle_model, state_code,
        fastag_id, fastag_balance_paise, fastag_status, status
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 'INACTIVE')
    `)
    .run(
      registrationNumber,
      vehicleType,
      ownerName,
      ownerPhone,
      vehicleModel,
      stateCode,
      fastagId,
      fastagId ? 'INACTIVE' : 'UNLINKED'
    );

  const created = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(info.lastInsertRowid);
  const confirmationNumber = `DRV-REG-${String(created.id).padStart(5, '0')}`;

  recordAudit({
    username: 'DRIVER_PUBLIC',
    action: 'DRIVER_SELF_REGISTERED',
    entityType: 'VEHICLE',
    entityId: created.id,
    description: `Driver self-registered ${created.registration_number} (${confirmationNumber}, pending approval)`,
  });

  return { vehicle: created, confirmationNumber };
}

function approvePendingVehicle(id, actor) {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id);
  if (!existing) throw new AppError(404, 'Vehicle not found', 'VEHICLE_NOT_FOUND');
  if (existing.status !== 'INACTIVE') {
    throw new AppError(
      409,
      `Vehicle ${existing.registration_number} is already ${existing.status} and not pending approval`,
      'ALREADY_PROCESSED'
    );
  }

  const nextFastagStatus = existing.fastag_id ? 'ACTIVE' : 'UNLINKED';
  db.prepare(`
    UPDATE vehicles
    SET status = 'ACTIVE', fastag_status = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(nextFastagStatus, id);

  const updated = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id);
  recordAudit({
    userId: actor.id,
    username: actor.username,
    action: 'VEHICLE_APPROVED',
    entityType: 'VEHICLE',
    entityId: id,
    description: `Approved pending registration for ${updated.registration_number}`,
  });
  return updated;
}

function rejectPendingVehicle(id, actor) {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id);
  if (!existing) throw new AppError(404, 'Vehicle not found', 'VEHICLE_NOT_FOUND');
  const txCount = db.prepare('SELECT COUNT(*) AS cnt FROM toll_transactions WHERE vehicle_id = ?').get(id).cnt;
  if (txCount > 0) {
    throw new AppError(400, 'Cannot reject vehicle with existing transactions', 'VEHICLE_HAS_TRANSACTIONS');
  }
  db.prepare('DELETE FROM vehicles WHERE id = ?').run(id);
  recordAudit({
    userId: actor.id,
    username: actor.username,
    action: 'VEHICLE_REJECTED',
    entityType: 'VEHICLE',
    entityId: id,
    description: `Rejected and removed pending registration ${existing.registration_number}`,
  });
  return { message: `Pending registration ${existing.registration_number} rejected and removed.` };
}

module.exports = {
  listVehicles,
  getVehicleById,
  lookupVehicleByReg,
  lookupVehicleByFastag,
  createVehicle,
  updateVehicle,
  deleteVehicle,
  rechargeFastag,
  registerVehiclePublic,
  approvePendingVehicle,
  rejectPendingVehicle,
};
