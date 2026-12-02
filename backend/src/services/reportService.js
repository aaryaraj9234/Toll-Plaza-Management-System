const { getDb } = require('../db/database');
const { validateDateRange } = require('../utils/validators');
const { IST_TODAY_SQL, istDateExpr, formatIstTimestamp, getTodayIstDate } = require('../utils/dateTime');

function getDashboardStats(actor = null) {
  const db = getDb();
  const isOperator = actor?.role === 'TOLL_OPERATOR';
  const opFilter = isOperator ? 'AND operator_id = ?' : '';
  const opParams = isOperator ? [actor.id] : [];

  const summary = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN payment_status = 'SUCCESS' AND ${istDateExpr('created_at')} = ${IST_TODAY_SQL} THEN final_amount_paise ELSE 0 END), 0) AS today_revenue_paise,
        COALESCE(SUM(CASE WHEN payment_status = 'SUCCESS' AND ${istDateExpr('created_at')} = ${IST_TODAY_SQL} THEN 1 ELSE 0 END), 0) AS today_vehicles,
        COALESCE(SUM(CASE WHEN payment_status = 'SUCCESS' THEN final_amount_paise ELSE 0 END), 0) AS total_net_revenue_paise,
        COALESCE(SUM(CASE WHEN payment_status = 'SUCCESS' THEN 1 ELSE 0 END), 0) AS successful_transactions,
        COALESCE(SUM(CASE WHEN payment_status = 'REFUNDED' THEN 1 ELSE 0 END), 0) AS refunded_transactions,
        COALESCE(SUM(CASE WHEN payment_status = 'REFUNDED' THEN final_amount_paise ELSE 0 END), 0) AS total_refunded_paise,
        COALESCE(SUM(CASE WHEN payment_status = 'SUCCESS' AND payment_mode = 'FASTAG' THEN final_amount_paise ELSE 0 END), 0) AS fastag_revenue_paise,
        COALESCE(SUM(CASE WHEN payment_status = 'SUCCESS' AND payment_mode = 'CASH' THEN final_amount_paise ELSE 0 END), 0) AS cash_revenue_paise,
        COALESCE(SUM(CASE WHEN payment_status = 'SUCCESS' AND payment_mode = 'UPI' THEN final_amount_paise ELSE 0 END), 0) AS upi_revenue_paise,
        COALESCE(SUM(CASE WHEN payment_status = 'SUCCESS' AND payment_mode = 'CARD' THEN final_amount_paise ELSE 0 END), 0) AS card_revenue_paise
      FROM toll_transactions
      WHERE is_simulated = 0 ${opFilter}
    `)
    .get(...opParams);

  const laneCounts = isOperator
    ? db
        .prepare(`
          SELECT
            COUNT(*) AS total_lanes,
            COALESCE(SUM(CASE WHEN status = 'OPEN' THEN 1 ELSE 0 END), 0) AS open_lanes
          FROM toll_lanes
          WHERE assigned_operator_id = ?
        `)
        .get(actor.id)
    : db
        .prepare(`
          SELECT
            COUNT(*) AS total_lanes,
            COALESCE(SUM(CASE WHEN status = 'OPEN' THEN 1 ELSE 0 END), 0) AS open_lanes
          FROM toll_lanes
        `)
        .get();

  const vehicleCounts = db
    .prepare(`
      SELECT
        COUNT(*) AS total_vehicles,
        COALESCE(SUM(CASE WHEN status = 'BLOCKED' THEN 1 ELSE 0 END), 0) AS blocked_vehicles,
        COALESCE(SUM(CASE WHEN fastag_status = 'ACTIVE' AND fastag_balance_paise <= COALESCE(
          low_balance_threshold_paise,
          COALESCE((SELECT CAST(setting_value AS REAL) * 100 FROM system_settings WHERE setting_key = 'LOW_BALANCE_THRESHOLD_INR'), 15000)
        ) THEN 1 ELSE 0 END), 0) AS low_balance_vehicles
      FROM vehicles
    `)
    .get();

  const unreadAlerts = db
    .prepare('SELECT COUNT(*) AS cnt FROM alerts WHERE is_read = 0 AND is_simulated = 0')
    .get().cnt;

  const dailyRevenue = db
    .prepare(`
      SELECT
        ${istDateExpr('created_at')} AS day,
        COUNT(*) AS vehicles,
        COALESCE(SUM(final_amount_paise), 0) AS revenue_paise
      FROM toll_transactions
      WHERE is_simulated = 0 AND payment_status = 'SUCCESS'
        ${opFilter}
        AND ${istDateExpr('created_at')} >= date('now', '+5 hours', '+30 minutes', '-14 days')
      GROUP BY ${istDateExpr('created_at')}
      ORDER BY day ASC
    `)
    .all(...opParams);

  const byVehicleType = db
    .prepare(`
      SELECT
        vehicle_type,
        COUNT(*) AS vehicles,
        COALESCE(SUM(final_amount_paise), 0) AS revenue_paise
      FROM toll_transactions
      WHERE is_simulated = 0 AND payment_status = 'SUCCESS' ${opFilter}
      GROUP BY vehicle_type
      ORDER BY revenue_paise DESC
    `)
    .all(...opParams);

  const byPaymentMode = db
    .prepare(`
      SELECT
        payment_mode,
        COUNT(*) AS transactions,
        COALESCE(SUM(final_amount_paise), 0) AS revenue_paise
      FROM toll_transactions
      WHERE is_simulated = 0 AND payment_status = 'SUCCESS' ${opFilter}
      GROUP BY payment_mode
    `)
    .all(...opParams);

  const laneWhere = isOperator ? 'WHERE l.assigned_operator_id = ?' : '';
  const txJoinOp = isOperator ? 'AND t.operator_id = ?' : '';
  const byLaneParams = isOperator ? [actor.id, actor.id] : [];

  const byLane = db
    .prepare(`
      SELECT
        l.id,
        l.lane_number,
        l.lane_name,
        l.lane_type,
        l.status,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.is_simulated = 0 ${txJoinOp} THEN 1 ELSE 0 END), 0) AS vehicles,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.is_simulated = 0 ${txJoinOp} THEN t.final_amount_paise ELSE 0 END), 0) AS revenue_paise
      FROM toll_lanes l
      LEFT JOIN toll_transactions t ON t.lane_id = l.id
      ${laneWhere}
      GROUP BY l.id
      ORDER BY l.lane_number ASC
    `)
    .all(...byLaneParams);

  const recentTransactions = db
    .prepare(`
      SELECT t.*, l.lane_number
      FROM toll_transactions t
      LEFT JOIN toll_lanes l ON t.lane_id = l.id
      WHERE t.is_simulated = 0 ${isOperator ? 'AND t.operator_id = ?' : ''}
      ORDER BY t.created_at DESC, t.id DESC
      LIMIT 8
    `)
    .all(...opParams);

  const recentAlerts = db
    .prepare(`
      SELECT a.*, l.lane_number
      FROM alerts a
      LEFT JOIN toll_lanes l ON a.lane_id = l.id
      WHERE a.is_simulated = 0
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT 6
    `)
    .all();

  return {
    scope: isOperator ? 'OPERATOR_SHIFT' : 'PLAZA',
    summary: {
      ...summary,
      ...laneCounts,
      ...vehicleCounts,
      unread_alerts: unreadAlerts,
    },
    charts: {
      dailyRevenue,
      byVehicleType,
      byPaymentMode,
      byLane,
    },
    recentTransactions,
    recentAlerts,
  };
}

function getReports({ startDate = '', endDate = '', laneId = '', operatorId = '', paymentMode = '' } = {}, actor = null) {
  validateDateRange(startDate, endDate);
  const db = getDb();
  const isOperator = actor?.role === 'TOLL_OPERATOR';
  const effectiveOperatorId = isOperator ? actor.id : operatorId;

  let where = 'WHERE t.is_simulated = 0';
  const params = [];

  if (startDate) {
    where += ` AND ${istDateExpr('t.created_at')} >= date(?)`;
    params.push(startDate);
  }
  if (endDate) {
    where += ` AND ${istDateExpr('t.created_at')} <= date(?)`;
    params.push(endDate);
  }
  if (laneId) {
    where += ' AND t.lane_id = ?';
    params.push(Number(laneId));
  }
  if (effectiveOperatorId) {
    where += ' AND t.operator_id = ?';
    params.push(Number(effectiveOperatorId));
  }
  if (paymentMode) {
    where += ' AND t.payment_mode = ?';
    params.push(paymentMode);
  }

  const totals = db
    .prepare(`
      SELECT
        COUNT(*) AS total_records,
        COALESCE(SUM(CASE WHEN t.payment_status IN ('SUCCESS', 'REFUNDED') THEN t.final_amount_paise ELSE 0 END), 0) AS gross_collection_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'REFUNDED' THEN t.final_amount_paise ELSE 0 END), 0) AS refunded_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' THEN t.final_amount_paise ELSE 0 END), 0) AS net_collection_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' THEN 1 ELSE 0 END), 0) AS successful_count,
        COALESCE(SUM(CASE WHEN t.payment_status = 'REFUNDED' THEN 1 ELSE 0 END), 0) AS refunded_count,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.payment_mode = 'CASH' THEN t.final_amount_paise ELSE 0 END), 0) AS cash_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.payment_mode = 'FASTAG' THEN t.final_amount_paise ELSE 0 END), 0) AS fastag_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.payment_mode = 'UPI' THEN t.final_amount_paise ELSE 0 END), 0) AS upi_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.payment_mode = 'CARD' THEN t.final_amount_paise ELSE 0 END), 0) AS card_paise
      FROM toll_transactions t
      ${where}
    `)
    .get(...params);

  const dailyBreakdown = db
    .prepare(`
      SELECT
        ${istDateExpr('t.created_at')} AS period,
        COUNT(CASE WHEN t.payment_status = 'SUCCESS' THEN 1 END) AS vehicle_count,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' THEN t.final_amount_paise ELSE 0 END), 0) AS net_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'REFUNDED' THEN t.final_amount_paise ELSE 0 END), 0) AS refunded_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.payment_mode = 'CASH' THEN t.final_amount_paise ELSE 0 END), 0) AS cash_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.payment_mode = 'FASTAG' THEN t.final_amount_paise ELSE 0 END), 0) AS fastag_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.payment_mode = 'UPI' THEN t.final_amount_paise ELSE 0 END), 0) AS upi_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.payment_mode = 'CARD' THEN t.final_amount_paise ELSE 0 END), 0) AS card_paise
      FROM toll_transactions t
      ${where}
      GROUP BY ${istDateExpr('t.created_at')}
      ORDER BY period DESC
    `)
    .all(...params);

  const vehicleTypeReport = db
    .prepare(`
      SELECT
        t.vehicle_type,
        COUNT(CASE WHEN t.payment_status = 'SUCCESS' THEN 1 END) AS vehicle_count,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' THEN t.final_amount_paise ELSE 0 END), 0) AS net_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'REFUNDED' THEN t.final_amount_paise ELSE 0 END), 0) AS refunded_paise
      FROM toll_transactions t
      ${where}
      GROUP BY t.vehicle_type
      ORDER BY net_paise DESC
    `)
    .all(...params);

  const laneReport = db
    .prepare(`
      SELECT
        l.id AS lane_id,
        l.lane_number,
        l.lane_name,
        l.lane_type,
        COUNT(CASE WHEN t.payment_status = 'SUCCESS' THEN 1 END) AS vehicle_count,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' THEN t.final_amount_paise ELSE 0 END), 0) AS net_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.payment_mode = 'FASTAG' THEN t.final_amount_paise ELSE 0 END), 0) AS fastag_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.payment_mode = 'CASH' THEN t.final_amount_paise ELSE 0 END), 0) AS cash_paise
      FROM toll_lanes l
      LEFT JOIN toll_transactions t ON t.lane_id = l.id AND ${where.replace(/^WHERE\s+/i, '')}
      ${isOperator ? 'WHERE l.assigned_operator_id = ?' : ''}
      GROUP BY l.id
      ORDER BY l.lane_number ASC
    `)
    .all(...params, ...(isOperator ? [actor.id] : []));

  const operatorReport = isOperator
    ? []
    : db
        .prepare(`
          SELECT
            COALESCE(u.id, 0) AS operator_id,
            COALESCE(u.full_name, 'Unassigned / System') AS operator_name,
            COALESCE(u.username, 'system') AS operator_username,
            COUNT(CASE WHEN t.payment_status = 'SUCCESS' THEN 1 END) AS transactions_count,
            COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' THEN t.final_amount_paise ELSE 0 END), 0) AS net_paise
          FROM toll_transactions t
          LEFT JOIN users u ON t.operator_id = u.id
          ${where}
          GROUP BY u.id
          ORDER BY net_paise DESC
        `)
        .all(...params);

  return {
    scope: isOperator ? 'OPERATOR_SHIFT' : 'PLAZA',
    totals,
    dailyBreakdown,
    vehicleTypeReport,
    laneReport,
    operatorReport,
  };
}

function getOperatorShiftReport({ startDate = '', endDate = '', fromLastLogin = false } = {}, actor) {
  validateDateRange(startDate, endDate);
  const db = getDb();
  const userRow = db
    .prepare('SELECT id, username, full_name, role, plaza_code, last_login_at FROM users WHERE id = ?')
    .get(actor.id);

  let where = 'WHERE t.is_simulated = 0 AND t.operator_id = ?';
  const params = [actor.id];
  const todayIst = getTodayIstDate();

  let windowLabel = `Today (${todayIst} 00:00 IST to Now)`;
  if (fromLastLogin === true || fromLastLogin === 'true') {
    if (userRow?.last_login_at) {
      where += ' AND datetime(t.created_at) >= datetime(?)';
      params.push(userRow.last_login_at);
      windowLabel = `Since Last Login (${formatIstTimestamp(userRow.last_login_at)})`;
    } else {
      where += ` AND ${istDateExpr('t.created_at')} = date(?)`;
      params.push(todayIst);
    }
  } else if (startDate || endDate) {
    if (startDate) {
      where += ` AND ${istDateExpr('t.created_at')} >= date(?)`;
      params.push(startDate);
    }
    if (endDate) {
      where += ` AND ${istDateExpr('t.created_at')} <= date(?)`;
      params.push(endDate);
    }
    windowLabel = `${startDate || 'Start'} to ${endDate || 'Now'} (IST)`;
  } else {
    where += ` AND ${istDateExpr('t.created_at')} = date(?)`;
    params.push(todayIst);
  }

  const totals = db
    .prepare(`
      SELECT
        COUNT(CASE WHEN t.payment_status = 'SUCCESS' THEN 1 END) AS vehicle_count,
        COALESCE(SUM(CASE WHEN t.payment_status IN ('SUCCESS', 'REFUNDED') THEN t.final_amount_paise ELSE 0 END), 0) AS gross_collected_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'REFUNDED' THEN t.final_amount_paise ELSE 0 END), 0) AS refunded_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' THEN t.final_amount_paise ELSE 0 END), 0) AS total_collected_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.payment_mode = 'CASH' THEN t.final_amount_paise ELSE 0 END), 0) AS cash_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.payment_mode = 'FASTAG' THEN t.final_amount_paise ELSE 0 END), 0) AS fastag_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.payment_mode = 'UPI' THEN t.final_amount_paise ELSE 0 END), 0) AS upi_paise,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.payment_mode = 'CARD' THEN t.final_amount_paise ELSE 0 END), 0) AS card_paise
      FROM toll_transactions t
      ${where}
    `)
    .get(...params);

  const byPaymentMode = db
    .prepare(`
      SELECT
        t.payment_mode,
        COUNT(CASE WHEN t.payment_status = 'SUCCESS' THEN 1 END) AS count,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' THEN t.final_amount_paise ELSE 0 END), 0) AS amount_paise
      FROM toll_transactions t
      ${where}
      GROUP BY t.payment_mode
    `)
    .all(...params);

  const transactions = db
    .prepare(`
      SELECT t.*, l.lane_number
      FROM toll_transactions t
      LEFT JOIN toll_lanes l ON t.lane_id = l.id
      ${where}
      ORDER BY t.created_at DESC, t.id DESC
      LIMIT 100
    `)
    .all(...params);

  return {
    operator: {
      id: userRow.id,
      username: userRow.username,
      fullName: userRow.full_name,
      role: userRow.role,
    },
    shiftWindow: windowLabel,
    totals,
    byPaymentMode,
    transactions,
  };
}

function exportTransactionsCsv(filters = {}, actor = null) {
  validateDateRange(filters.startDate, filters.endDate);
  const db = getDb();
  const isOperator = actor?.role === 'TOLL_OPERATOR';
  const effectiveOperatorId = isOperator ? actor.id : filters.operatorId;

  let where = 'WHERE t.is_simulated = 0';
  const params = [];
  if (filters.startDate) {
    where += ` AND ${istDateExpr('t.created_at')} >= date(?)`;
    params.push(filters.startDate);
  }
  if (filters.endDate) {
    where += ` AND ${istDateExpr('t.created_at')} <= date(?)`;
    params.push(filters.endDate);
  }
  if (filters.laneId) {
    where += ' AND t.lane_id = ?';
    params.push(Number(filters.laneId));
  }
  if (effectiveOperatorId) {
    where += ' AND t.operator_id = ?';
    params.push(Number(effectiveOperatorId));
  }
  if (filters.paymentMode) {
    where += ' AND t.payment_mode = ?';
    params.push(filters.paymentMode);
  }

  const rows = db
    .prepare(`
      SELECT
        t.transaction_uid,
        t.receipt_number,
        t.created_at,
        l.lane_number,
        t.registration_number,
        t.vehicle_type,
        t.journey_type,
        t.final_amount_paise,
        t.payment_mode,
        t.payment_reference,
        t.payment_status,
        COALESCE(u.username, 'system') AS operator_username
      FROM toll_transactions t
      LEFT JOIN toll_lanes l ON t.lane_id = l.id
      LEFT JOIN users u ON t.operator_id = u.id
      ${where}
      ORDER BY t.created_at DESC
    `)
    .all(...params);

  const header = [
    'Transaction ID',
    'Receipt Number',
    'Timestamp (IST)',
    'Lane',
    'Registration Number',
    'Vehicle Type',
    'Journey Type',
    'Amount (INR)',
    'Payment Mode',
    'Payment Reference',
    'Status',
    'Operator',
  ].join(',');

  const escapeCsv = (val) => {
    const raw = String(val ?? '');
    // Prevent CSV/spreadsheet formula injection (=, +, -, @, tab, CR)
    const s = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const lines = rows.map((r) =>
    [
      r.transaction_uid,
      r.receipt_number,
      formatIstTimestamp(r.created_at),
      r.lane_number || '',
      r.registration_number,
      r.vehicle_type,
      r.journey_type,
      (r.final_amount_paise / 100).toFixed(2),
      r.payment_mode,
      r.payment_reference || '',
      r.payment_status,
      r.operator_username,
    ]
      .map(escapeCsv)
      .join(',')
  );

  return [header, ...lines].join('\n');
}

module.exports = {
  getDashboardStats,
  getReports,
  getOperatorShiftReport,
  exportTransactionsCsv,
};
