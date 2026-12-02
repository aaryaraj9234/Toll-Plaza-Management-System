const { getDb, withTransaction } = require('../db/database');
const { processToll } = require('./tollService');
const { AppError } = require('../utils/errors');
const { VEHICLE_TYPES } = require('../utils/validators');
const { broadcastEvent } = require('../utils/websocket');

const state = {
  status: 'STOPPED', // RUNNING | PAUSED | STOPPED
  intervalMs: 2500,
  successProbability: 0.9,
  timer: null,
  events: [],
};

const STATE_CODES = ['WB', 'MH', 'DL', 'KA', 'TN', 'UP', 'GJ'];

function randomRegNumber() {
  const st = STATE_CODES[Math.floor(Math.random() * STATE_CODES.length)];
  const rto = String(Math.floor(1 + Math.random() * 45)).padStart(2, '0');
  const letters = String.fromCharCode(65 + Math.floor(Math.random() * 26)) +
    String.fromCharCode(65 + Math.floor(Math.random() * 26));
  const num = String(Math.floor(1000 + Math.random() * 8999));
  return `${st}${rto}${letters}${num}`;
}

function getSimulationStats() {
  const db = getDb();
  const counts = db
    .prepare(`
      SELECT
        COUNT(*) AS total_processed,
        COALESCE(SUM(CASE WHEN payment_status = 'SUCCESS' THEN 1 ELSE 0 END), 0) AS completed_count,
        COALESCE(SUM(CASE WHEN payment_status = 'SUCCESS' THEN final_amount_paise ELSE 0 END), 0) AS total_revenue_paise
      FROM toll_transactions
      WHERE is_simulated = 1
    `)
    .get();

  const simAlerts = db
    .prepare('SELECT COUNT(*) AS cnt FROM alerts WHERE is_simulated = 1')
    .get().cnt;

  const recentSimulated = db
    .prepare(`
      SELECT t.*, l.lane_number
      FROM toll_transactions t
      LEFT JOIN toll_lanes l ON t.lane_id = l.id
      WHERE t.is_simulated = 1
      ORDER BY t.created_at DESC, t.id DESC
      LIMIT 15
    `)
    .all();

  return {
    status: state.status,
    intervalMs: state.intervalMs,
    successProbability: state.successProbability,
    stats: {
      ...counts,
      alert_count: simAlerts,
    },
    recentSimulated,
    recentEvents: state.events.slice(0, 20),
  };
}

function pushEvent(evt) {
  state.events.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    ...evt,
  });
  if (state.events.length > 50) {
    state.events.length = 50;
  }
}

function triggerSingleArrival(actor, customPayload = {}) {
  const db = getDb();
  const openLanes = db.prepare("SELECT * FROM toll_lanes WHERE status = 'OPEN'").all();
  if (openLanes.length === 0) {
    const evt = { outcome: 'NO_OPEN_LANES', message: 'No OPEN lanes available for vehicle arrival' };
    pushEvent(evt);
    broadcastEvent('SIMULATION_EVENT', evt);
    return evt;
  }

  const lane = customPayload.laneId
    ? openLanes.find((l) => l.id === Number(customPayload.laneId)) || openLanes[0]
    : openLanes[Math.floor(Math.random() * openLanes.length)];

  const vehicles = db.prepare('SELECT * FROM vehicles').all();
  const useRegistered = !customPayload.registrationNumber && vehicles.length > 0 && Math.random() < 0.55;
  const chosenVehicle = useRegistered ? vehicles[Math.floor(Math.random() * vehicles.length)] : null;

  const regNumber = customPayload.registrationNumber || chosenVehicle?.registration_number || randomRegNumber();
  const vType = customPayload.vehicleType || chosenVehicle?.vehicle_type || VEHICLE_TYPES[Math.floor(Math.random() * 5)];
  const jType = customPayload.journeyType || (Math.random() < 0.75 ? 'SINGLE' : 'RETURN');
  const mode = customPayload.paymentMode ||
    (lane.lane_type === 'FASTAG' && chosenVehicle?.fastag_status === 'ACTIVE'
      ? 'FASTAG'
      : chosenVehicle?.fastag_status === 'ACTIVE' && Math.random() < 0.65
        ? 'FASTAG'
        : Math.random() < 0.45
          ? 'CASH'
          : Math.random() < 0.65
            ? 'UPI'
            : 'CARD');

  // Optional simulated payment failure based on configured successProbability
  if (!customPayload.forceSuccess && Math.random() > state.successProbability) {
    const evt = {
      outcome: 'SIMULATED_GATE_HOLD',
      registrationNumber: regNumber,
      laneNumber: lane.lane_number,
      paymentMode: mode,
      message: `Payment gateway timeout simulated for ${regNumber} at ${lane.lane_number} (Barrier kept closed)`,
    };
    pushEvent(evt);
    broadcastEvent('SIMULATION_EVENT', evt);
    return evt;
  }

  try {
    const res = processToll(
      {
        laneId: lane.id,
        registrationNumber: regNumber,
        vehicleType: vType,
        journeyType: jType,
        paymentMode: mode,
        isSimulated: true,
        forceDuplicateOverride: false,
      },
      actor
    );
    const evt = {
      outcome: 'BARRIER_OPENED',
      registrationNumber: res.transaction.registration_number,
      vehicleType: res.transaction.vehicle_type,
      laneNumber: res.transaction.lane_number,
      paymentMode: res.transaction.payment_mode,
      amountPaise: res.transaction.final_amount_paise,
      receiptNumber: res.transaction.receipt_number,
      message: `${res.transaction.registration_number} (${res.transaction.vehicle_type}) paid INR ${(res.transaction.final_amount_paise / 100).toFixed(2)} via ${res.transaction.payment_mode} at ${res.transaction.lane_number} — Barrier Opened`,
    };
    pushEvent(evt);
    broadcastEvent('SIMULATION_EVENT', evt);
    return evt;
  } catch (err) {
    const evt = {
      outcome: err.code || 'REJECTED',
      registrationNumber: regNumber,
      laneNumber: lane.lane_number,
      paymentMode: mode,
      message: `${regNumber} at ${lane.lane_number}: ${err.message}`,
    };
    pushEvent(evt);
    broadcastEvent('SIMULATION_EVENT', evt);
    return evt;
  }
}

function startSimulation({ intervalMs = 2500, successProbability = 0.9 } = {}, actor) {
  stopSimulationTimerOnly();
  state.intervalMs = Math.max(800, Math.min(15000, Number(intervalMs) || 2500));
  state.successProbability = Math.max(0.1, Math.min(1, Number(successProbability) || 0.9));
  state.status = 'RUNNING';

  state.timer = setInterval(() => {
    if (state.status === 'RUNNING') {
      triggerSingleArrival(actor);
    }
  }, state.intervalMs);

  broadcastEvent('SIMULATION_STATUS', { status: state.status });
  return getSimulationStats();
}

function pauseSimulation() {
  if (state.status !== 'RUNNING') {
    throw new AppError(409, `Cannot pause simulation while state is ${state.status}`, 'INVALID_SIMULATION_STATE');
  }
  state.status = 'PAUSED';
  broadcastEvent('SIMULATION_STATUS', { status: state.status });
  return getSimulationStats();
}

function resumeSimulation(actor) {
  if (state.status !== 'PAUSED') {
    throw new AppError(409, `Cannot resume simulation while state is ${state.status}`, 'INVALID_SIMULATION_STATE');
  }
  return startSimulation(
    { intervalMs: state.intervalMs, successProbability: state.successProbability },
    actor
  );
}

function stopSimulationTimerOnly() {
  if (state.timer) {
    clearInterval(state.timer);
    state.timer = null;
  }
}

function stopSimulation() {
  stopSimulationTimerOnly();
  state.status = 'STOPPED';
  broadcastEvent('SIMULATION_STATUS', { status: state.status });
  return getSimulationStats();
}

function resetSimulationData() {
  stopSimulation();
  state.events = [];

  withTransaction((txDb) => {
    // Only remove designated simulation records (is_simulated = 1); never touch operational records!
    txDb.prepare('DELETE FROM toll_transactions WHERE is_simulated = 1').run();
    txDb.prepare('DELETE FROM fastag_ledger WHERE is_simulated = 1').run();
    txDb.prepare('DELETE FROM alerts WHERE is_simulated = 1').run();
  });

  broadcastEvent('SIMULATION_RESET', { status: 'STOPPED' });
  return getSimulationStats();
}

module.exports = {
  getSimulationStats,
  triggerSingleArrival,
  startSimulation,
  pauseSimulation,
  resumeSimulation,
  stopSimulation,
  resetSimulationData,
};
