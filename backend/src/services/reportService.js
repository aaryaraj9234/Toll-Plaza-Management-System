const { getDb } = require('../db/database');
const { validateDateRange } = require('../utils/validators');
const { IST_TODAY_SQL, istDateExpr, formatIstTimestamp } = require('../utils/dateTime');

function getDashboardStats() {
  const db = getDb();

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
        COALESCE(SUM(CASE WHEN payment_status = 'SUCCESS' AND payment_mode = 'UPI' THEN final_amount_paise ELSE 0 END), 0) AS upi_revenue_paise
      FROM toll_transactions
      WHERE is_simulated = 0
    `)
    .get();

  const laneCounts = db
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
        COALESCE(SUM(CASE WHEN fastag_status = 'ACTIVE' AND fastag_balance_paise <= low_balance_threshold_paise THEN 1 ELSE 0 END), 0) AS low_balance_vehicles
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
        AND ${istDateExpr('created_at')} >= date('now', '+5 hours', '+30 minutes', '-14 days')
      GROUP BY ${istDateExpr('created_at')}
      ORDER BY day ASC
    `)
    .all();

  const byVehicleType = db
    .prepare(`
      SELECT
        vehicle_type,
        COUNT(*) AS vehicles,
        COALESCE(SUM(final_amount_paise), 0) AS revenue_paise
      FROM toll_transactions
      WHERE is_simulated = 0 AND payment_status = 'SUCCESS'
      GROUP BY vehicle_type
      ORDER BY revenue_paise DESC
    `)
    .all();

  const byPaymentMode = db
    .prepare(`
      SELECT
        payment_mode,
        COUNT(*) AS transactions,
        COALESCE(SUM(final_amount_paise), 0) AS revenue_paise
      FROM toll_transactions
      WHERE is_simulated = 0 AND payment_status = 'SUCCESS'
      GROUP BY payment_mode
    `)
    .all();

  const byLane = db
    .prepare(`
      SELECT
        l.id,
        l.lane_number,
        l.lane_name,
        l.lane_type,
        l.status,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.is_simulated = 0 THEN 1 ELSE 0 END), 0) AS vehicles,
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.is_simulated = 0 THEN t.final_amount_paise ELSE 0 END), 0) AS revenue_paise
      FROM toll_lanes l
      LEFT JOIN toll_transactions t ON t.lane_id = l.id
      GROUP BY l.id
      ORDER BY l.lane_number ASC
    `)
    .all();

  const recentTransactions = db
    .prepare(`
      SELECT t.*, l.lane_number
      FROM toll_transactions t
      LEFT JOIN toll_lanes l ON t.lane_id = l.id
      WHERE t.is_simulated = 0
      ORDER BY t.created_at DESC, t.id DESC
      LIMIT 8
    `)
    .all();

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

function getReports({ startDate = '', endDate = '', laneId = '', operatorId = '', paymentMode = '' } = {}) {
  validateDateRange(startDate, endDate);
  const db = getDb();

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
  if (operatorId) {
    where += ' AND t.operator_id = ?';
    params.push(Number(operatorId));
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
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.payment_mode = 'UPI' THEN t.final_amount_paise ELSE 0 END), 0) AS upi_paise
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
        COALESCE(SUM(CASE WHEN t.payment_status = 'SUCCESS' AND t.payment_mode = 'UPI' THEN t.final_amount_paise ELSE 0 END), 0) AS upi_paise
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
      GROUP BY l.id
      ORDER BY l.lane_number ASC
    `)
    .all(...params);

  const operatorReport = db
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
    totals,
    dailyBreakdown,
    vehicleTypeReport,
    laneReport,
    operatorReport,
  };
}

function exportTransactionsCsv(filters = {}) {
  validateDateRange(filters.startDate, filters.endDate);
  const db = getDb();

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
    'Status',
    'Operator',
  ].join(',');

  const escapeCsv = (val) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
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
  exportTransactionsCsv,
};
