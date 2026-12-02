const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const config = require('../config/env');
const { getDb, withTransaction } = require('../db/database');
const { AppError } = require('../utils/errors');
const {
  VEHICLE_TYPES,
  JOURNEY_TYPES,
  PAYMENT_MODES,
  validateRegNumber,
  assertEnum,
  toPaise,
} = require('../utils/validators');
const { istDateExpr } = require('../utils/dateTime');
const { recordAudit } = require('../utils/audit');
const { createAlert } = require('./alertService');
const { getActiveRate } = require('./rateService');
const { requestPayment } = require('./paymentGatewayService');
const { broadcastEvent } = require('../utils/websocket');

let getTollNowMs = () => Date.now();

function setTollClock(fn) {
  getTollNowMs = typeof fn === 'function' ? fn : () => Date.now();
}

function resetTollClock() {
  getTollNowMs = () => Date.now();
}

function currentUtcSqlTimestamp() {
  return new Date(getTollNowMs()).toISOString().replace('T', ' ').slice(0, 19);
}

function generateUid(prefix) {
  const stamp = new Date(getTollNowMs()).toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

function getSystemLowBalanceThresholdPaise(db) {
  const row = db
    .prepare("SELECT setting_value FROM system_settings WHERE setting_key = 'LOW_BALANCE_THRESHOLD_INR'")
    .get();
  const parsed = Number(row?.setting_value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : config.lowFastagThresholdPaise;
}

function getDuplicateWindowMinutes(db) {
  const row = db
    .prepare("SELECT setting_value FROM system_settings WHERE setting_key = 'DUPLICATE_WINDOW_MINUTES'")
    .get();
  const parsed = Number(row?.setting_value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : config.duplicateTollWindowMinutes;
}

function checkRecentDuplicate(db, registrationNumber, isSimulated, windowMinutes) {
  const nowSql = currentUtcSqlTimestamp();
  return db
    .prepare(`
      SELECT t.*, l.lane_number
      FROM toll_transactions t
      LEFT JOIN toll_lanes l ON t.lane_id = l.id
      WHERE t.registration_number = ?
        AND t.payment_status = 'SUCCESS'
        AND t.is_simulated = ?
        AND datetime(t.created_at) >= datetime(?, ?)
      ORDER BY t.created_at DESC, t.id DESC
      LIMIT 1
    `)
    .get(registrationNumber, isSimulated ? 1 : 0, nowSql, `-${windowMinutes} minutes`);
}

function calculateTollPreview({ laneId, registrationNumber, vehicleType, journeyType = 'SINGLE', paymentMode = 'FASTAG' }, actor = null) {
  const db = getDb();
  const normalizedReg = validateRegNumber(registrationNumber);
  assertEnum(journeyType, JOURNEY_TYPES, 'journeyType');
  assertEnum(paymentMode, PAYMENT_MODES, 'paymentMode');

  const lane = laneId ? db.prepare('SELECT * FROM toll_lanes WHERE id = ?').get(laneId) : null;
  if (laneId && !lane) throw new AppError(404, 'Selected toll lane not found', 'LANE_NOT_FOUND');

  const vehicle = db.prepare('SELECT * FROM vehicles WHERE registration_number = ?').get(normalizedReg) || null;
  const effectiveVehicleType = vehicle
    ? vehicle.vehicle_type
    : assertEnum(vehicleType, VEHICLE_TYPES, 'vehicleType');

  const rate = getActiveRate(effectiveVehicleType, journeyType);

  if (!rate) {
    throw new AppError(
      404,
      `No active toll rate configured for ${effectiveVehicleType} (${journeyType})`,
      'RATE_NOT_FOUND'
    );
  }

  const windowMinutes = getDuplicateWindowMinutes(db);
  const recentDuplicate = checkRecentDuplicate(db, normalizedReg, false, windowMinutes);

  const warnings = [];
  let canProceed = true;

  if (lane && lane.status !== 'OPEN') {
    canProceed = false;
    warnings.push({ code: 'LANE_NOT_OPEN', message: `Lane ${lane.lane_number} is currently ${lane.status}` });
  }
  if (lane && actor?.role === 'TOLL_OPERATOR' && lane.assigned_operator_id !== actor.id) {
    canProceed = false;
    warnings.push({
      code: 'LANE_NOT_ASSIGNED',
      message: `You are not assigned to ${lane.lane_number}`,
    });
  }
  if (vehicle && vehicle.status === 'BLOCKED') {
    canProceed = false;
    warnings.push({ code: 'VEHICLE_BLOCKED', message: `Vehicle ${normalizedReg} is BLOCKED` });
  }
  const isExempt = vehicle?.status === 'EXEMPT';
  const baseAmountPaise = rate.amount_paise;
  const discountPaise = isExempt ? rate.amount_paise : 0;
  const amountPaise = isExempt ? 0 : rate.amount_paise;

  if (vehicle && vehicle.status === 'INACTIVE') {
    canProceed = false;
    warnings.push({ code: 'VEHICLE_INACTIVE', message: `Vehicle ${normalizedReg} is INACTIVE` });
  }
  if (isExempt) {
    warnings.push({
      code: 'VEHICLE_EXEMPT',
      message: `Vehicle ${normalizedReg} is EXEMPT — zero toll payable`,
    });
  }
  if (recentDuplicate) {
    warnings.push({
      code: 'DUPLICATE_TOLL_WARNING',
      message: `Vehicle ${normalizedReg} was already charged ${windowMinutes}m ago (${recentDuplicate.receipt_number})`,
    });
  }
  if (!isExempt && paymentMode === 'FASTAG') {
    if (!vehicle) {
      canProceed = false;
      warnings.push({ code: 'FASTAG_NOT_ACTIVE', message: 'Unregistered vehicles cannot use FASTag; select CASH, UPI, or CARD' });
    } else if (!vehicle.fastag_id || vehicle.fastag_status !== 'ACTIVE') {
      canProceed = false;
      warnings.push({ code: 'FASTAG_NOT_ACTIVE', message: 'Vehicle does not have an active linked FASTag account' });
    } else if (vehicle.fastag_balance_paise < amountPaise) {
      canProceed = false;
      warnings.push({
        code: 'INSUFFICIENT_FASTAG_BALANCE',
        message: `Insufficient FASTag balance (INR ${(vehicle.fastag_balance_paise / 100).toFixed(2)} < INR ${(amountPaise / 100).toFixed(2)})`,
      });
    }
  }

  return {
    registrationNumber: normalizedReg,
    vehicle,
    isRegisteredVehicle: Boolean(vehicle),
    isExempt,
    effectiveVehicleType,
    journeyType,
    paymentMode,
    rate,
    baseAmountPaise,
    discountPaise,
    amountPaise,
    recentDuplicate,
    warnings,
    canProceed,
  };
}

function getTransactionDetails(id) {
  const db = getDb();
  const tx = db
    .prepare(`
      SELECT
        t.*,
        l.lane_number,
        l.lane_name,
        l.lane_type,
        u.username AS operator_username,
        u.full_name AS operator_name,
        u.plaza_code AS operator_plaza_code,
        v.owner_name,
        v.fastag_id,
        v.fastag_balance_paise,
        r.effective_date AS rate_effective_date,
        rf.reason AS refund_reason,
        rf.created_at AS refunded_at
      FROM toll_transactions t
      LEFT JOIN toll_lanes l ON t.lane_id = l.id
      LEFT JOIN users u ON t.operator_id = u.id
      LEFT JOIN vehicles v ON t.vehicle_id = v.id
      LEFT JOIN toll_rates r ON t.rate_id = r.id
      LEFT JOIN refunds rf ON rf.transaction_id = t.id
      WHERE t.id = ?
    `)
    .get(id);

  if (!tx) throw new AppError(404, 'Transaction not found', 'TRANSACTION_NOT_FOUND');

  const settingsRows = db.prepare('SELECT setting_key, setting_value FROM system_settings').all();
  const plazaInfo = {};
  for (const row of settingsRows) {
    plazaInfo[row.setting_key] = row.setting_value;
  }

  return {
    ...tx,
    is_registered_vehicle: Boolean(tx.vehicle_id),
    plaza_code: tx.operator_plaza_code || plazaInfo.PLAZA_CODE || 'NH19-DK-01',
    plazaInfo,
  };
}

function verifySupervisorApproval(db, supervisorUsername, supervisorPassword) {
  const uname = String(supervisorUsername || '').trim().toLowerCase();
  const pwd = String(supervisorPassword || '');
  if (!uname || !pwd) {
    throw new AppError(
      403,
      'Supervisor username and password are required to override a duplicate toll warning',
      'SUPERVISOR_AUTH_REQUIRED'
    );
  }
  const sup = db
    .prepare('SELECT * FROM users WHERE LOWER(username) = ? OR LOWER(email) = ?')
    .get(uname, uname);
  if (!sup || sup.status !== 'ACTIVE' || !['ADMIN', 'ACCOUNTANT'].includes(sup.role)) {
    throw new AppError(
      403,
      'Supervisor approval denied: an active ADMIN or ACCOUNTANT must approve duplicate overrides',
      'SUPERVISOR_AUTH_REQUIRED'
    );
  }
  if (!bcrypt.compareSync(pwd, sup.password_hash)) {
    throw new AppError(403, 'Invalid supervisor password for duplicate override', 'SUPERVISOR_AUTH_REQUIRED');
  }
  return sup;
}

function processToll(payload, actor) {
  const db = getDb();
  const isSimulated = Boolean(payload.isSimulated);
  const idempotencyKey = payload.idempotencyKey ? String(payload.idempotencyKey).trim() : null;

  if (idempotencyKey) {
    const existing = db
      .prepare('SELECT id FROM toll_transactions WHERE idempotency_key = ?')
      .get(idempotencyKey);
    if (existing) {
      return { transaction: getTransactionDetails(existing.id), idempotentReplay: true };
    }
  }

  const laneId = Number(payload.laneId);
  if (!laneId) throw new AppError(400, 'Toll lane selection is required', 'MISSING_LANE');

  const lane = db.prepare('SELECT * FROM toll_lanes WHERE id = ?').get(laneId);
  if (!lane) throw new AppError(404, 'Toll lane not found', 'LANE_NOT_FOUND');
  if (lane.status !== 'OPEN') {
    throw new AppError(
      400,
      `Cannot process toll on ${lane.lane_number}: lane is currently ${lane.status}`,
      'LANE_NOT_OPEN'
    );
  }
  if (!isSimulated && actor?.role === 'TOLL_OPERATOR' && lane.assigned_operator_id !== actor.id) {
    throw new AppError(
      403,
      `You are not assigned to ${lane.lane_number}. Select an assigned lane or ask an Administrator.`,
      'LANE_NOT_ASSIGNED'
    );
  }

  const registrationNumber = validateRegNumber(payload.registrationNumber);
  const journeyType = assertEnum(payload.journeyType || 'SINGLE', JOURNEY_TYPES, 'journeyType');
  const paymentMode = assertEnum(payload.paymentMode || 'CASH', PAYMENT_MODES, 'paymentMode');

  const vehicle = db.prepare('SELECT * FROM vehicles WHERE registration_number = ?').get(registrationNumber) || null;

  if (vehicle && vehicle.status === 'BLOCKED') {
    const alert = createAlert({
      alertType: 'BLOCKED_VEHICLE',
      severity: 'CRITICAL',
      registrationNumber,
      laneId: lane.id,
      vehicleId: vehicle.id,
      isSimulated,
      message: `BLOCKED vehicle ${registrationNumber} (${vehicle.owner_name}) attempted passage at ${lane.lane_number}`,
    });
    recordAudit({
      userId: actor?.id || null,
      username: actor?.username || 'SIMULATION',
      action: 'BLOCKED_VEHICLE_REJECTED',
      entityType: 'TOLL_TRANSACTION',
      entityId: registrationNumber,
      description: `Blocked vehicle ${registrationNumber} rejected at ${lane.lane_number}`,
    });
    throw new AppError(
      403,
      `Vehicle ${registrationNumber} is BLOCKED. Passage denied and security alert raised.`,
      'VEHICLE_BLOCKED',
      { alert }
    );
  }

  if (vehicle && vehicle.status === 'INACTIVE') {
    throw new AppError(403, `Vehicle ${registrationNumber} is INACTIVE and cannot be processed`, 'VEHICLE_INACTIVE');
  }

  const effectiveVehicleType = vehicle
    ? vehicle.vehicle_type
    : assertEnum(payload.vehicleType, VEHICLE_TYPES, 'vehicleType');

  const rate = getActiveRate(effectiveVehicleType, journeyType);

  if (!rate) {
    throw new AppError(
      404,
      `No active toll rate configured for ${effectiveVehicleType} (${journeyType})`,
      'RATE_NOT_FOUND'
    );
  }

  // SRS 3.2.6 / FR-7: Alert when same vehicle is charged more than once within 5 minutes
  const windowMinutes = getDuplicateWindowMinutes(db);
  const recentDuplicate = checkRecentDuplicate(db, registrationNumber, isSimulated, windowMinutes);
  let approvedSupervisor = null;
  if (recentDuplicate) {
    if (!payload.forceDuplicateOverride) {
      const alert = createAlert({
        alertType: 'DUPLICATE_TRANSACTION',
        severity: 'WARNING',
        registrationNumber,
        laneId: lane.id,
        vehicleId: vehicle?.id || null,
        isSimulated,
        message: `Duplicate charge prevented for ${registrationNumber} at ${lane.lane_number} (charged within ${windowMinutes} mins on ${recentDuplicate.receipt_number})`,
      });
      throw new AppError(
        409,
        `Duplicate charge alert: ${registrationNumber} was already charged within the last ${windowMinutes} minutes (Receipt ${recentDuplicate.receipt_number}).`,
        'DUPLICATE_TOLL_WARNING',
        { alert, previousTransaction: recentDuplicate }
      );
    }
    approvedSupervisor = verifySupervisorApproval(db, payload.supervisorUsername, payload.supervisorPassword);
  }

  const isExempt = vehicle?.status === 'EXEMPT';
  const baseAmountPaise = rate.amount_paise;
  const discountPaise = isExempt ? rate.amount_paise : 0;
  const finalAmountPaise = isExempt ? 0 : rate.amount_paise;

  if (!isExempt && paymentMode === 'FASTAG') {
    if (!vehicle) {
      throw new AppError(
        400,
        `Vehicle ${registrationNumber} is unregistered and cannot pay via FASTag. Use CASH, UPI, or CARD.`,
        'FASTAG_NOT_ACTIVE'
      );
    }
    if (!vehicle.fastag_id || vehicle.fastag_status !== 'ACTIVE') {
      throw new AppError(
        400,
        `Vehicle ${registrationNumber} does not have an active FASTag account. Use CASH, UPI, or CARD.`,
        'FASTAG_NOT_ACTIVE'
      );
    }
    if (vehicle.fastag_balance_paise < rate.amount_paise) {
      const alert = createAlert({
        alertType: 'INSUFFICIENT_BALANCE',
        severity: 'WARNING',
        registrationNumber,
        laneId: lane.id,
        vehicleId: vehicle.id,
        isSimulated,
        message: `Insufficient FASTag balance for ${registrationNumber} at ${lane.lane_number}: Balance INR ${(vehicle.fastag_balance_paise / 100).toFixed(2)}, Required INR ${(rate.amount_paise / 100).toFixed(2)}`,
      });
      throw new AppError(
        402,
        `Insufficient FASTag balance (Available: INR ${(vehicle.fastag_balance_paise / 100).toFixed(2)}, Required: INR ${(rate.amount_paise / 100).toFixed(2)}). Collect CASH/UPI/CARD or recharge FASTag.`,
        'INSUFFICIENT_FASTAG_BALANCE',
        { alert, availablePaise: vehicle.fastag_balance_paise, requiredPaise: rate.amount_paise }
      );
    }
  }

  const transactionUid = generateUid(isSimulated ? 'SIMTXN' : 'TXN');
  const receiptNumber = generateUid(isSimulated ? 'SIMRCP' : 'RCP');

  let paymentReference = isExempt ? 'EXEMPT-PASS' : null;
  if (!isExempt && (paymentMode === 'UPI' || paymentMode === 'CARD')) {
    const gatewayRes = requestPayment({
      mode: paymentMode,
      amountPaise: rate.amount_paise,
      reference: transactionUid,
      cardLast4: payload.cardLast4 ?? (isSimulated ? '4242' : undefined),
      cardNumber: payload.cardNumber,
      upiId: payload.upiId ?? (isSimulated ? 'simdriver@oksbi' : undefined),
      failureProbability: Number(payload.gatewayFailureProbability || 0),
    });

    if (gatewayRes.status !== 'APPROVED') {
      const alert = createAlert({
        alertType: 'PAYMENT_FAILED',
        severity: 'WARNING',
        registrationNumber,
        laneId: lane.id,
        vehicleId: vehicle?.id || null,
        isSimulated,
        message: `${paymentMode} payment ${gatewayRes.status} for ${registrationNumber} at ${lane.lane_number}: ${gatewayRes.reason}`,
      });
      throw new AppError(
        gatewayRes.status === 'TIMEOUT' ? 504 : 402,
        gatewayRes.reason || `${paymentMode} payment ${gatewayRes.status}`,
        gatewayRes.status === 'TIMEOUT' ? 'PAYMENT_TIMEOUT' : 'PAYMENT_DECLINED',
        { alert, gatewayStatus: gatewayRes.status }
      );
    }
    paymentReference = gatewayRes.paymentReference;
  }

  let cashCollectedPaise = null;
  let changeDuePaise = null;
  if (paymentMode === 'CASH') {
    const hasPaise = payload.cashCollectedPaise !== undefined && payload.cashCollectedPaise !== null && payload.cashCollectedPaise !== '';
    const hasInr = payload.cashCollectedInr !== undefined && payload.cashCollectedInr !== null && payload.cashCollectedInr !== '';
    if (!hasPaise && !hasInr) {
      if (isSimulated || isExempt) {
        cashCollectedPaise = finalAmountPaise;
      } else {
        throw new AppError(400, 'Cash collected amount is required for CASH payments', 'MISSING_CASH_COLLECTED');
      }
    } else if (hasPaise) {
      cashCollectedPaise = Math.round(Number(payload.cashCollectedPaise));
      if (!Number.isFinite(cashCollectedPaise) || cashCollectedPaise < 0) {
        throw new AppError(400, 'Cash collected must be a non-negative amount', 'INVALID_AMOUNT');
      }
    } else {
      cashCollectedPaise = toPaise(payload.cashCollectedInr);
    }

    if (cashCollectedPaise < finalAmountPaise) {
      throw new AppError(
        400,
        `Cash collected (INR ${(cashCollectedPaise / 100).toFixed(2)}) is less than toll amount (INR ${(finalAmountPaise / 100).toFixed(2)})`,
        'INSUFFICIENT_CASH_COLLECTED'
      );
    }
    changeDuePaise = cashCollectedPaise - finalAmountPaise;
  }

  let lowBalanceAlertPayload = null;

  const createdId = withTransaction((txDb) => {
    // Simulation and exempt vehicles must never mutate real vehicle FASTag wallet balances
    if (!isExempt && paymentMode === 'FASTAG' && !isSimulated) {
      const freshVehicle = txDb.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicle.id);
      if (!freshVehicle || freshVehicle.fastag_balance_paise < rate.amount_paise) {
        throw new AppError(402, 'Insufficient FASTag balance during atomic deduction', 'INSUFFICIENT_FASTAG_BALANCE');
      }

      const before = freshVehicle.fastag_balance_paise;
      const after = before - rate.amount_paise;
      const updateRes = txDb
        .prepare(
          "UPDATE vehicles SET fastag_balance_paise = ?, updated_at = datetime('now') WHERE id = ? AND fastag_balance_paise >= ?"
        )
        .run(after, vehicle.id, rate.amount_paise);

      if (updateRes.changes !== 1) {
        throw new AppError(402, 'Concurrent FASTag balance check failed', 'INSUFFICIENT_FASTAG_BALANCE');
      }

      txDb
        .prepare(`
          INSERT INTO fastag_ledger (
            vehicle_id, fastag_id, entry_type, amount_paise, balance_before_paise, balance_after_paise,
            reference_uid, description, created_by, is_simulated
          )
          VALUES (?, ?, 'DEDUCTION', ?, ?, ?, ?, ?, ?, 0)
        `)
        .run(
          vehicle.id,
          freshVehicle.fastag_id,
          rate.amount_paise,
          before,
          after,
          transactionUid,
          `Toll deduction at ${lane.lane_number} (${journeyType})`,
          actor?.id || null
        );

      const lowBalanceThresholdPaise =
        freshVehicle.low_balance_threshold_paise != null
          ? freshVehicle.low_balance_threshold_paise
          : getSystemLowBalanceThresholdPaise(txDb);

      if (after <= lowBalanceThresholdPaise) {
        lowBalanceAlertPayload = {
          alertType: 'LOW_BALANCE',
          severity: 'INFO',
          registrationNumber,
          laneId: lane.id,
          vehicleId: vehicle.id,
          isSimulated: false,
          message: `Low FASTag balance for ${registrationNumber} (${freshVehicle.fastag_id}): Remaining INR ${(after / 100).toFixed(2)}`,
        };
      }
    }

    const createdAtSql = currentUtcSqlTimestamp();
    const info = txDb
      .prepare(`
        INSERT INTO toll_transactions (
          transaction_uid, receipt_number, lane_id, vehicle_id, rate_id, operator_id,
          registration_number, vehicle_type, journey_type, base_amount_paise, discount_paise,
          final_amount_paise, cash_collected_paise, change_due_paise, payment_mode, payment_reference,
          payment_status, idempotency_key, is_simulated, notes, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUCCESS', ?, ?, ?, ?)
      `)
      .run(
        transactionUid,
        receiptNumber,
        lane.id,
        vehicle?.id || null,
        rate.id,
        actor?.id || null,
        registrationNumber,
        effectiveVehicleType,
        journeyType,
        baseAmountPaise,
        discountPaise,
        finalAmountPaise,
        cashCollectedPaise,
        changeDuePaise,
        paymentMode,
        paymentReference,
        idempotencyKey,
        isSimulated ? 1 : 0,
        payload.notes ? String(payload.notes).trim() : null,
        createdAtSql
      );

    return info.lastInsertRowid;
  });

  if (lowBalanceAlertPayload) {
    createAlert(lowBalanceAlertPayload);
  }

  const transaction = getTransactionDetails(createdId);

  if (!isSimulated) {
    if (approvedSupervisor) {
      recordAudit({
        userId: approvedSupervisor.id,
        username: approvedSupervisor.username,
        action: 'DUPLICATE_OVERRIDE',
        entityType: 'TOLL_TRANSACTION',
        entityId: transaction.id,
        description: `Supervisor ${approvedSupervisor.username} (${approvedSupervisor.role}) approved 5-min duplicate override for ${registrationNumber} collected by ${actor?.username || 'SYSTEM'}`,
        metadata: { receiptNumber, operator: actor?.username },
      });
    }
    recordAudit({
      userId: actor?.id || null,
      username: actor?.username || 'SYSTEM',
      action: 'TOLL_COLLECTED',
      entityType: 'TOLL_TRANSACTION',
      entityId: transaction.id,
      description: `Collected INR ${(transaction.final_amount_paise / 100).toFixed(2)} via ${paymentMode} for ${registrationNumber} at ${lane.lane_number}`,
      metadata: { transactionUid, receiptNumber, paymentReference },
    });
  }

  broadcastEvent('TRANSACTION_CREATED', transaction);
  return { transaction, idempotentReplay: false };
}

function listTransactions({
  search = '',
  laneId = '',
  vehicleType = '',
  paymentMode = '',
  paymentStatus = '',
  startDate = '',
  endDate = '',
  includeSimulated = false,
  page = 1,
  limit = 50,
} = {}) {
  const db = getDb();
  let where = 'WHERE 1=1';
  const params = [];

  if (!includeSimulated || includeSimulated === 'false') {
    where += ' AND t.is_simulated = 0';
  }
  if (search) {
    const q = `%${search.trim().toUpperCase()}%`;
    where += ' AND (UPPER(t.registration_number) LIKE ? OR UPPER(t.transaction_uid) LIKE ? OR UPPER(t.receipt_number) LIKE ?)';
    params.push(q, q, q);
  }
  if (laneId) {
    where += ' AND t.lane_id = ?';
    params.push(Number(laneId));
  }
  if (vehicleType) {
    where += ' AND t.vehicle_type = ?';
    params.push(vehicleType);
  }
  if (paymentMode) {
    where += ' AND t.payment_mode = ?';
    params.push(paymentMode);
  }
  if (paymentStatus) {
    where += ' AND t.payment_status = ?';
    params.push(paymentStatus);
  }
  if (startDate) {
    where += ` AND ${istDateExpr('t.created_at')} >= date(?)`;
    params.push(startDate);
  }
  if (endDate) {
    where += ` AND ${istDateExpr('t.created_at')} <= date(?)`;
    params.push(endDate);
  }

  const pageNum = Math.max(1, Number(page) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(limit) || 50));
  const offset = (pageNum - 1) * pageSize;

  const total = db.prepare(`SELECT COUNT(*) AS cnt FROM toll_transactions t ${where}`).get(...params).cnt;
  const items = db
    .prepare(`
      SELECT
        t.*,
        l.lane_number,
        l.lane_name,
        u.username AS operator_username,
        u.full_name AS operator_name
      FROM toll_transactions t
      LEFT JOIN toll_lanes l ON t.lane_id = l.id
      LEFT JOIN users u ON t.operator_id = u.id
      ${where}
      ORDER BY t.created_at DESC, t.id DESC
      LIMIT ? OFFSET ?
    `)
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

function refundTransaction(id, reason, actor) {
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    throw new AppError(400, 'Refund reason is required', 'MISSING_REFUND_REASON');
  }

  const updated = withTransaction((txDb) => {
    const tx = txDb.prepare('SELECT * FROM toll_transactions WHERE id = ?').get(id);
    if (!tx) throw new AppError(404, 'Transaction not found', 'TRANSACTION_NOT_FOUND');
    if (tx.payment_status === 'REFUNDED') {
      throw new AppError(409, 'Transaction has already been refunded', 'ALREADY_REFUNDED');
    }
    if (tx.payment_status !== 'SUCCESS') {
      throw new AppError(400, 'Only completed transactions can be refunded', 'INVALID_REFUND_STATUS');
    }

    txDb.prepare("UPDATE toll_transactions SET payment_status = 'REFUNDED' WHERE id = ?").run(id);
    txDb
      .prepare('INSERT INTO refunds (transaction_id, amount_paise, reason, processed_by) VALUES (?, ?, ?, ?)')
      .run(id, tx.final_amount_paise, cleanReason, actor.id);

    if (tx.payment_mode === 'FASTAG' && tx.vehicle_id) {
      const vehicle = txDb.prepare('SELECT * FROM vehicles WHERE id = ?').get(tx.vehicle_id);
      if (vehicle && vehicle.fastag_id) {
        const before = vehicle.fastag_balance_paise;
        const after = before + tx.final_amount_paise;
        txDb
          .prepare("UPDATE vehicles SET fastag_balance_paise = ?, updated_at = datetime('now') WHERE id = ?")
          .run(after, vehicle.id);

        txDb
          .prepare(`
            INSERT INTO fastag_ledger (
              vehicle_id, fastag_id, entry_type, amount_paise, balance_before_paise, balance_after_paise,
              reference_uid, description, created_by, is_simulated
            )
            VALUES (?, ?, 'REFUND', ?, ?, ?, ?, ?, ?, ?)
          `)
          .run(
            vehicle.id,
            vehicle.fastag_id,
            tx.final_amount_paise,
            before,
            after,
            `REF-${tx.transaction_uid}`,
            `Refund for ${tx.receipt_number}: ${cleanReason}`,
            actor.id,
            tx.is_simulated
          );
      }
    }

    return id;
  });

  const details = getTransactionDetails(updated);
  recordAudit({
    userId: actor.id,
    username: actor.username,
    action: 'TRANSACTION_REFUNDED',
    entityType: 'TOLL_TRANSACTION',
    entityId: id,
    description: `Refunded INR ${(details.final_amount_paise / 100).toFixed(2)} for ${details.receipt_number}: ${cleanReason}`,
  });

  broadcastEvent('TRANSACTION_REFUNDED', details);
  return details;
}

module.exports = {
  calculateTollPreview,
  processToll,
  getTransactionDetails,
  listTransactions,
  refundTransaction,
  setTollClock,
  resetTollClock,
};
