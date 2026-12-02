import { isValidIndianReg, normalizeRegInput } from '../utils/formatters.js';

const STORAGE_KEY = 'tpms_ghpages_demo_v1';
const EVENT_NAME = 'tpms-static-ws';
const CHANNEL_NAME = 'tpms-static-events';

const memoryStorage = new Map();
const eventBus = new EventTarget();
const broadcastChannel =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;
if (broadcastChannel && typeof broadcastChannel.unref === 'function') {
  broadcastChannel.unref();
}

function readStorage(key) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // fallback to memory map
  }
  return memoryStorage.get(key) ?? null;
}

function writeStorage(key, val) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, val);
      return;
    }
  } catch {
    // fallback to memory map
  }
  memoryStorage.set(key, val);
}

function nowIso() {
  return new Date().toISOString();
}

function getIstDateString(isoInput = null) {
  const dt = isoInput ? new Date(isoInput) : new Date();
  const ist = new Date(dt.getTime() + 5.5 * 3600 * 1000);
  return ist.toISOString().slice(0, 10);
}

function isValidCalendarDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function validateStrongPassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return false;
  return /[A-Z]/.test(pw) && /[a-z]/.test(pw) && /\d/.test(pw) && /[^A-Za-z0-9]/.test(pw);
}

function validatePhoneNumber(phone) {
  if (!phone) return true;
  const cleaned = String(phone).replace(/[\s\-()]/g, '');
  return /^\+?\d{10,15}$/.test(cleaned);
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

function createError(status, code, message, details = null) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  err.details = details;
  return err;
}

function createSeedState() {
  const today = getIstDateString();
  const now = Date.now();
  const minsAgo = (m) => new Date(now - m * 60000).toISOString();

  const users = [
    {
      id: 1,
      username: 'admin',
      fullName: 'Aarya Raj (System Admin)',
      email: 'admin@tollplaza.local',
      phone: '+91-9830011223',
      plazaCode: 'NH19-DK-01',
      password: 'Admin@12345',
      role: 'ADMIN',
      status: 'ACTIVE',
      mustChangePassword: false,
      failedAttempts: 0,
      lockedUntil: null,
      lastLoginAt: minsAgo(15),
    },
    {
      id: 2,
      username: 'operator1',
      fullName: 'Aarya Raj',
      email: 'operator1@tollplaza.local',
      phone: '+91-9830044556',
      plazaCode: 'NH19-DK-01',
      password: 'Operator@123',
      role: 'TOLL_OPERATOR',
      status: 'ACTIVE',
      mustChangePassword: false,
      failedAttempts: 0,
      lockedUntil: null,
      lastLoginAt: minsAgo(220),
    },
    {
      id: 3,
      username: 'operator2',
      fullName: 'Priya Sharma (Lane Operator)',
      email: 'operator2@tollplaza.local',
      phone: '+91-9830077889',
      plazaCode: 'NH19-DK-01',
      password: 'Operator@123',
      role: 'TOLL_OPERATOR',
      status: 'ACTIVE',
      mustChangePassword: false,
      failedAttempts: 0,
      lockedUntil: null,
      lastLoginAt: minsAgo(600),
    },
    {
      id: 4,
      username: 'accountant1',
      fullName: 'Suresh Verma (Accountant)',
      email: 'accountant@tollplaza.local',
      phone: '+91-9830099001',
      plazaCode: 'NH19-DK-01',
      password: 'Account@123',
      role: 'ACCOUNTANT',
      status: 'ACTIVE',
      mustChangePassword: false,
      failedAttempts: 0,
      lockedUntil: null,
      lastLoginAt: minsAgo(90),
    },
  ];

  const settings = {
    PLAZA_NAME: 'Dankuni Express Toll Plaza (NH-19)',
    PLAZA_CODE: 'NH19-DK-01',
    PLAZA_LOCATION: 'Dankuni, Hooghly, West Bengal - 712311',
    CURRENCY: 'INR',
    DUPLICATE_WINDOW_MINUTES: '5',
    LOW_BALANCE_THRESHOLD_INR: '150',
  };

  const lanes = [
    { id: 1, lane_number: 'L1', lane_name: 'Lane 1 - FASTag Express', lane_type: 'FASTAG', direction: 'NORTHBOUND', status: 'OPEN', assigned_operator_id: 2 },
    { id: 2, lane_number: 'L2', lane_name: 'Lane 2 - Hybrid Collection', lane_type: 'HYBRID', direction: 'NORTHBOUND', status: 'OPEN', assigned_operator_id: 2 },
    { id: 3, lane_number: 'L3', lane_name: 'Lane 3 - Cash & UPI', lane_type: 'CASH', direction: 'NORTHBOUND', status: 'OPEN', assigned_operator_id: 3 },
    { id: 4, lane_number: 'L4', lane_name: 'Lane 4 - FASTag Express', lane_type: 'FASTAG', direction: 'SOUTHBOUND', status: 'OPEN', assigned_operator_id: 3 },
    { id: 5, lane_number: 'L5', lane_name: 'Lane 5 - Heavy Commercial', lane_type: 'HYBRID', direction: 'SOUTHBOUND', status: 'OPEN', assigned_operator_id: 2 },
    { id: 6, lane_number: 'L6', lane_name: 'Lane 6 - VIP / Emergency', lane_type: 'VIP', direction: 'SOUTHBOUND', status: 'MAINTENANCE', assigned_operator_id: null },
  ];

  const rateDefs = [
    ['CAR_JEEP_VAN', 'SINGLE', 9500, 'Standard NHAI single journey car tariff'],
    ['CAR_JEEP_VAN', 'RETURN', 14500, 'Same-day return journey tariff'],
    ['CAR_JEEP_VAN', 'MONTHLY_PASS', 315000, 'Monthly local commuter pass'],
    ['LCV', 'SINGLE', 15500, 'Light commercial vehicle single journey'],
    ['LCV', 'RETURN', 23500, 'LCV return journey'],
    ['BUS', 'SINGLE', 32500, 'Passenger bus single journey'],
    ['BUS', 'RETURN', 49000, 'Passenger bus return journey'],
    ['TRUCK', 'SINGLE', 32500, '2-Axle commercial truck single journey'],
    ['TRUCK', 'RETURN', 49000, '2-Axle truck return journey'],
    ['THREE_AXLE', 'SINGLE', 35500, '3-Axle commercial vehicle single journey'],
    ['THREE_AXLE', 'RETURN', 53500, '3-Axle commercial vehicle return journey'],
    ['MULTI_AXLE', 'SINGLE', 51000, '4-6 Axle multi-axle trailer single journey'],
    ['MULTI_AXLE', 'RETURN', 76500, 'Multi-axle return journey'],
    ['HEAVY_MACHINERY', 'SINGLE', 62000, 'Oversized / Heavy construction equipment'],
    ['HEAVY_MACHINERY', 'RETURN', 93000, 'Heavy construction equipment return'],
  ];

  const rates = rateDefs.map(([vehicle_type, journey_type, amount_paise, notes], i) => ({
    id: i + 1,
    vehicle_type,
    journey_type,
    amount_paise,
    effective_date: today,
    is_active: 1,
    notes,
    created_by: 1,
    created_at: minsAgo(400),
  }));

  const vehicles = [
    { id: 1, registration_number: 'WB02AB1234', vehicle_type: 'CAR_JEEP_VAN', owner_name: 'Arjun Chatterjee', owner_phone: '+91-9831100112', vehicle_model: 'Hyundai Creta', fastag_id: 'FTAG-WB-900101', fastag_balance_paise: 125000, fastag_status: 'ACTIVE', status: 'ACTIVE', created_at: minsAgo(500) },
    { id: 2, registration_number: 'WB06CD4567', vehicle_type: 'BUS', owner_name: 'Bengal State Transport', owner_phone: '+91-9831100223', vehicle_model: 'Volvo 9400', fastag_id: 'FTAG-WB-900102', fastag_balance_paise: 450000, fastag_status: 'ACTIVE', status: 'ACTIVE', created_at: minsAgo(500) },
    { id: 3, registration_number: 'MH12DE7890', vehicle_type: 'TRUCK', owner_name: 'Shree Logistics Pvt Ltd', owner_phone: '+91-9822001144', vehicle_model: 'Tata Prima 4028', fastag_id: 'FTAG-MH-900103', fastag_balance_paise: 320000, fastag_status: 'ACTIVE', status: 'ACTIVE', created_at: minsAgo(500) },
    { id: 4, registration_number: 'DL01EF2345', vehicle_type: 'CAR_JEEP_VAN', owner_name: 'Neha Kapoor', owner_phone: '+91-9811002233', vehicle_model: 'Maruti Brezza', fastag_id: 'FTAG-DL-900104', fastag_balance_paise: 5000, fastag_status: 'ACTIVE', status: 'ACTIVE', created_at: minsAgo(500) },
    { id: 5, registration_number: 'KA03GH6789', vehicle_type: 'LCV', owner_name: 'FreshKart Fleet', owner_phone: '+91-9845003344', vehicle_model: 'Ashok Leyland Dost', fastag_id: 'FTAG-KA-900105', fastag_balance_paise: 85000, fastag_status: 'ACTIVE', status: 'ACTIVE', created_at: minsAgo(500) },
    { id: 6, registration_number: 'WB10JK9999', vehicle_type: 'TRUCK', owner_name: 'Unverified Freight', owner_phone: '+91-9831109999', vehicle_model: 'Eicher Pro 6028', fastag_id: 'FTAG-WB-900106', fastag_balance_paise: 200000, fastag_status: 'BLOCKED', status: 'BLOCKED', created_at: minsAgo(500) },
    { id: 7, registration_number: 'TN09LM3456', vehicle_type: 'MULTI_AXLE', owner_name: 'Southern Heavy Haulers', owner_phone: '+91-9840005566', vehicle_model: 'BharatBenz 5528TT', fastag_id: 'FTAG-TN-900107', fastag_balance_paise: 650000, fastag_status: 'ACTIVE', status: 'ACTIVE', created_at: minsAgo(500) },
    { id: 8, registration_number: 'UP32NP7788', vehicle_type: 'THREE_AXLE', owner_name: 'Ganga Cargo Carriers', owner_phone: '+91-9839006677', vehicle_model: 'Tata Signa 2823', fastag_id: 'FTAG-UP-900108', fastag_balance_paise: 190000, fastag_status: 'ACTIVE', status: 'ACTIVE', created_at: minsAgo(500) },
    { id: 9, registration_number: 'WB14PQ4321', vehicle_type: 'CAR_JEEP_VAN', owner_name: 'Sourav Sen', owner_phone: '+91-9830055443', vehicle_model: 'Tata Nexon EV', fastag_id: null, fastag_balance_paise: 0, fastag_status: 'UNLINKED', status: 'ACTIVE', created_at: minsAgo(500) },
    { id: 10, registration_number: 'WB01EX0001', vehicle_type: 'CAR_JEEP_VAN', owner_name: 'NHAI Emergency Escort', owner_phone: '+91-9830000001', vehicle_model: 'Mahindra Scorpio', fastag_id: 'FTAG-EXEMPT-01', fastag_balance_paise: 0, fastag_status: 'ACTIVE', status: 'EXEMPT', created_at: minsAgo(500) },
  ];

  const sampleSpecs = [
    { vIdx: 0, lIdx: 0, jType: 'SINGLE', mode: 'FASTAG', mins: 180 },
    { vIdx: 1, lIdx: 1, jType: 'RETURN', mode: 'FASTAG', mins: 150 },
    { vIdx: 2, lIdx: 4, jType: 'SINGLE', mode: 'FASTAG', mins: 120 },
    { vIdx: 4, lIdx: 2, jType: 'SINGLE', mode: 'CASH', mins: 95 },
    { vIdx: 6, lIdx: 3, jType: 'SINGLE', mode: 'FASTAG', mins: 65 },
    { vIdx: 7, lIdx: 1, jType: 'RETURN', mode: 'UPI', mins: 40 },
    { vIdx: 8, lIdx: 2, jType: 'SINGLE', mode: 'CASH', mins: 20 },
  ];

  const transactions = sampleSpecs.map((spec, idx) => {
    const v = vehicles[spec.vIdx];
    const l = lanes[spec.lIdx];
    const r = rates.find((rt) => rt.vehicle_type === v.vehicle_type && rt.journey_type === spec.jType);
    return {
      id: idx + 1,
      transaction_uid: `TXN-SEED-00${idx + 1}`,
      receipt_number: `RCP-SEED-00${idx + 1}`,
      lane_id: l.id,
      lane_number: l.lane_number,
      lane_name: l.lane_name,
      vehicle_id: v.id,
      rate_id: r.id,
      operator_id: 2,
      operator_name: 'Aarya Raj',
      operator_username: 'operator1',
      registration_number: v.registration_number,
      is_registered_vehicle: true,
      vehicle_type: v.vehicle_type,
      journey_type: spec.jType,
      base_amount_paise: r.amount_paise,
      discount_paise: 0,
      final_amount_paise: r.amount_paise,
      cash_collected_paise: spec.mode === 'CASH' ? r.amount_paise : null,
      change_due_paise: spec.mode === 'CASH' ? 0 : null,
      payment_mode: spec.mode,
      payment_status: 'SUCCESS',
      payment_reference: spec.mode === 'FASTAG' ? v.fastag_id : spec.mode === 'UPI' ? 'UPI-SEED-8821' : 'CASH-COUNTER',
      plaza_code: 'NH19-DK-01',
      is_simulated: 0,
      idempotency_key: null,
      refund_reason: null,
      notes: '',
      created_at: minsAgo(spec.mins),
    };
  });

  const ledger = [
    { id: 1, vehicle_id: 1, entry_type: 'RECHARGE', amount_paise: 125000, balance_after_paise: 125000, description: 'Initial seeded FASTag wallet balance', created_at: minsAgo(500) },
    { id: 2, vehicle_id: 4, entry_type: 'RECHARGE', amount_paise: 5000, balance_after_paise: 5000, description: 'Initial seeded low balance', created_at: minsAgo(500) },
  ];

  const auditLogs = [
    { id: 1, user_id: 1, username: 'admin', action: 'SETTINGS_UPDATED', entity_type: 'SYSTEM', entity_id: null, description: 'Initialized Dankuni Express Toll Plaza demo environment', created_at: minsAgo(500) },
  ];

  return {
    users,
    settings,
    lanes,
    rates,
    vehicles,
    transactions,
    ledger,
    alerts: [],
    auditLogs,
    simulation: {
      status: 'STOPPED',
      intervalMs: 2500,
      successProbability: 0.9,
      recentEvents: [],
    },
    nextIds: {
      user: 5,
      lane: 7,
      rate: rates.length + 1,
      vehicle: 11,
      transaction: transactions.length + 1,
      ledger: 3,
      alert: 1,
      audit: 2,
    },
  };
}

function loadState() {
  const raw = readStorage(STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.lanes)) {
        return parsed;
      }
    } catch {
      // ignore corrupted storage
    }
  }
  const fresh = createSeedState();
  saveState(fresh);
  return fresh;
}

function saveState(state) {
  writeStorage(STORAGE_KEY, JSON.stringify(state));
}

function emitWsEvent(type, payload) {
  const detail = { type, payload };
  eventBus.dispatchEvent(new CustomEvent(EVENT_NAME, { detail }));
  if (broadcastChannel) {
    try {
      broadcastChannel.postMessage(detail);
    } catch {
      // ignore closed channel
    }
  }
}

export function subscribeLocalEvents(callback) {
  const localHandler = (e) => callback(e.detail);
  eventBus.addEventListener(EVENT_NAME, localHandler);
  const channelHandler = (e) => callback(e.data);
  if (broadcastChannel) {
    broadcastChannel.addEventListener('message', channelHandler);
  }
  return () => {
    eventBus.removeEventListener(EVENT_NAME, localHandler);
    if (broadcastChannel) {
      broadcastChannel.removeEventListener('message', channelHandler);
    }
  };
}

export const subscribeStaticDemoEvents = subscribeLocalEvents;

let simTimerId = null;

function stopSimTimer() {
  if (simTimerId !== null) {
    clearInterval(simTimerId);
    simTimerId = null;
  }
}

function sanitizeUser(u) {
  return {
    id: u.id,
    username: u.username,
    fullName: u.fullName,
    email: u.email,
    phone: u.phone,
    plazaCode: u.plazaCode || 'NH19-DK-01',
    role: u.role,
    status: u.status,
    mustChangePassword: Boolean(u.mustChangePassword),
    lastLoginAt: u.lastLoginAt,
  };
}

function addAudit(state, user, action, entityType, entityId, description) {
  state.auditLogs.unshift({
    id: state.nextIds.audit++,
    user_id: user?.id || null,
    username: user?.username || 'SYSTEM',
    action,
    entity_type: entityType,
    entity_id: entityId || null,
    description,
    created_at: nowIso(),
  });
}

function createAlert(state, { alertType, severity, message, laneId = null, vehicleId = null, isSimulated = 0 }) {
  const alert = {
    id: state.nextIds.alert++,
    alert_type: alertType,
    severity,
    message,
    lane_id: laneId,
    vehicle_id: vehicleId,
    is_read: 0,
    is_simulated: isSimulated ? 1 : 0,
    created_at: nowIso(),
  };
  state.alerts.unshift(alert);
  emitWsEvent('ALERT_CREATED', alert);
  return alert;
}

function decodeToken(headers) {
  const auth = headers?.Authorization || headers?.authorization || '';
  if (!auth.startsWith('Bearer ')) return null;
  const tok = auth.slice(7).trim();
  if (!tok.startsWith('static-demo-')) return null;
  const uid = Number(tok.replace('static-demo-', ''));
  return Number.isFinite(uid) ? uid : null;
}

function requireAuth(state, headers, roles = null) {
  const uid = decodeToken(headers);
  if (!uid) throw createError(401, 'UNAUTHORIZED', 'Authentication required');
  const user = state.users.find((u) => u.id === uid);
  if (!user || user.status !== 'ACTIVE') {
    throw createError(401, 'UNAUTHORIZED', 'Session expired or user inactive');
  }
  if (user.mustChangePassword) {
    throw createError(403, 'PASSWORD_CHANGE_REQUIRED', 'Initial password must be changed before continuing');
  }
  if (roles && !roles.includes(user.role)) {
    throw createError(403, 'FORBIDDEN', 'You are not authorized to perform this action');
  }
  return user;
}

function computeRateStatus(rate, today) {
  if (!rate.is_active) return 'INACTIVE';
  if (rate.effective_date > today) return 'SCHEDULED';
  return 'ACTIVE';
}

function getEffectiveRate(state, vehicleType, journeyType) {
  const today = getIstDateString();
  const candidates = state.rates
    .filter((r) => r.vehicle_type === vehicleType && r.journey_type === journeyType && r.is_active === 1 && r.effective_date <= today)
    .sort((a, b) => (b.effective_date === a.effective_date ? b.id - a.id : b.effective_date.localeCompare(a.effective_date)));
  return candidates[0] || null;
}

function enrichLane(state, lane) {
  const op = state.users.find((u) => u.id === lane.assigned_operator_id);
  return {
    ...lane,
    assigned_operator_name: op ? op.fullName : null,
    assigned_operator_username: op ? op.username : null,
  };
}

function enrichTx(state, tx) {
  return {
    ...tx,
    plazaInfo: {
      PLAZA_NAME: state.settings.PLAZA_NAME,
      PLAZA_CODE: state.settings.PLAZA_CODE,
      PLAZA_LOCATION: state.settings.PLAZA_LOCATION,
    },
  };
}

function buildSimulationPayload(state) {
  const simTx = state.transactions.filter((t) => t.is_simulated === 1);
  const simAlerts = state.alerts.filter((a) => a.is_simulated === 1);
  return {
    status: state.simulation.status,
    intervalMs: state.simulation.intervalMs,
    successProbability: state.simulation.successProbability,
    stats: {
      completed_count: simTx.length,
      total_processed: state.simulation.recentEvents.length,
      total_revenue_paise: simTx.reduce((s, t) => s + (t.final_amount_paise || 0), 0),
      alert_count: simAlerts.length,
    },
    recentEvents: state.simulation.recentEvents.slice(0, 20),
    recentSimulated: simTx.slice(0, 20),
  };
}

function runSingleSimStep(operatorUser = null) {
  const state = loadState();
  const openLanes = state.lanes.filter((l) => l.status === 'OPEN');
  const lane = openLanes[Math.floor(Math.random() * openLanes.length)] || state.lanes[0];
  const simPlates = ['WB04SIM101', 'MH14SIM202', 'KA05SIM303', 'DL08SIM404', 'TN01SIM505'];
  const simTypes = ['CAR_JEEP_VAN', 'LCV', 'BUS', 'TRUCK'];
  const reg = simPlates[Math.floor(Math.random() * simPlates.length)];
  const vType = simTypes[Math.floor(Math.random() * simTypes.length)];
  const rate = getEffectiveRate(state, vType, 'SINGLE') || state.rates[0];
  const succeed = Math.random() <= state.simulation.successProbability;

  let ev;
  if (succeed) {
    const uid = `TXN-SIM-${Date.now().toString().slice(-6)}-${state.nextIds.transaction}`;
    const tx = {
      id: state.nextIds.transaction++,
      transaction_uid: uid,
      receipt_number: `RCP-SIM-${state.nextIds.transaction}`,
      lane_id: lane.id,
      lane_number: lane.lane_number,
      lane_name: lane.lane_name,
      vehicle_id: null,
      rate_id: rate.id,
      operator_id: operatorUser?.id || 2,
      operator_name: operatorUser?.fullName || 'Simulation Engine',
      operator_username: operatorUser?.username || 'simulator',
      registration_number: reg,
      is_registered_vehicle: false,
      vehicle_type: vType,
      journey_type: 'SINGLE',
      base_amount_paise: rate.amount_paise,
      discount_paise: 0,
      final_amount_paise: rate.amount_paise,
      cash_collected_paise: null,
      change_due_paise: null,
      payment_mode: 'FASTAG',
      payment_status: 'SUCCESS',
      payment_reference: 'SIM-FASTAG-PASS',
      plaza_code: state.settings.PLAZA_CODE,
      is_simulated: 1,
      created_at: nowIso(),
    };
    state.transactions.unshift(tx);
    ev = {
      id: `${Date.now()}-${Math.random()}`,
      outcome: 'BARRIER_OPENED',
      timestamp: nowIso(),
      message: `${reg} (${vType}) cleared ${lane.lane_number} via FASTAG (₹${(rate.amount_paise / 100).toFixed(2)}) [SIMULATED]`,
    };
    emitWsEvent('TRANSACTION_CREATED', tx);
  } else {
    createAlert(state, {
      alertType: 'INSUFFICIENT_BALANCE',
      severity: 'WARNING',
      message: `Simulated FASTag decline on ${lane.lane_number} for ${reg}`,
      laneId: lane.id,
      isSimulated: 1,
    });
    ev = {
      id: `${Date.now()}-${Math.random()}`,
      outcome: 'PAYMENT_HOLD',
      timestamp: nowIso(),
      message: `${reg} held at ${lane.lane_number} due to simulated low balance`,
    };
  }

  state.simulation.recentEvents.unshift(ev);
  state.simulation.recentEvents = state.simulation.recentEvents.slice(0, 30);
  saveState(state);
  emitWsEvent('SIMULATION_EVENT', ev);
  return buildSimulationPayload(state);
}

function processTollTransaction(state, body, operator) {
  const laneId = Number(body.laneId);
  const lane = state.lanes.find((l) => l.id === laneId);
  if (!lane) throw createError(404, 'LANE_NOT_FOUND', 'Toll lane not found');
  if (lane.status !== 'OPEN') {
    throw createError(400, 'LANE_NOT_OPEN', `Lane ${lane.lane_number} is currently ${lane.status}`);
  }
  if (operator.role === 'TOLL_OPERATOR' && lane.assigned_operator_id && lane.assigned_operator_id !== operator.id) {
    throw createError(403, 'LANE_NOT_ASSIGNED', `You are not assigned to lane ${lane.lane_number}`);
  }

  if (body.idempotencyKey) {
    const existing = state.transactions.find((t) => t.idempotency_key === body.idempotencyKey);
    if (existing) return { transaction: enrichTx(state, existing), idempotentReplay: true };
  }

  const reg = normalizeRegInput(body.registrationNumber);
  if (!isValidIndianReg(reg)) {
    throw createError(400, 'INVALID_REG_NUMBER', 'Invalid Indian vehicle registration number format');
  }

  const vehicle = state.vehicles.find((v) => v.registration_number === reg) || null;
  if (vehicle?.status === 'BLOCKED') {
    createAlert(state, {
      alertType: 'BLOCKED_VEHICLE',
      severity: 'CRITICAL',
      message: `Blocked vehicle ${reg} attempted passage at ${lane.lane_number}`,
      laneId: lane.id,
      vehicleId: vehicle.id,
    });
    addAudit(state, operator, 'BLOCKED_VEHICLE_REJECTED', 'VEHICLE', vehicle.id, `Rejected blocked vehicle ${reg}`);
    saveState(state);
    throw createError(403, 'VEHICLE_BLOCKED', `Vehicle ${reg} is BLOCKED — do not open barrier`);
  }

  if (vehicle?.status === 'INACTIVE') {
    throw createError(403, 'VEHICLE_INACTIVE', `Vehicle ${reg} registration is pending Administrator approval`);
  }

  const vehicleType = vehicle ? vehicle.vehicle_type : body.vehicleType;
  if (!vehicleType) {
    throw createError(400, 'VEHICLE_TYPE_REQUIRED', 'Vehicle category is required for unregistered vehicles');
  }

  const journeyType = body.journeyType || 'SINGLE';
  const paymentMode = body.paymentMode || (vehicle?.fastag_status === 'ACTIVE' ? 'FASTAG' : 'CASH');
  if (!vehicle && paymentMode === 'FASTAG') {
    throw createError(400, 'UNREGISTERED_FASTAG', 'Unregistered vehicles cannot pay via FASTag. Use CASH, UPI, or CARD.');
  }

  const rate = getEffectiveRate(state, vehicleType, journeyType);
  if (!rate) {
    throw createError(404, 'RATE_NOT_FOUND', `No active tariff configured for ${vehicleType} (${journeyType})`);
  }

  const isExempt = vehicle?.status === 'EXEMPT';
  const finalAmount = isExempt ? 0 : rate.amount_paise;
  const discountPaise = isExempt ? rate.amount_paise : 0;

  // Duplicate 5-min check
  const dupMins = Math.max(1, Number(state.settings.DUPLICATE_WINDOW_MINUTES || 5));
  const cutoff = Date.now() - dupMins * 60000;
  const recentDup = state.transactions.find(
    (t) =>
      t.is_simulated === 0 &&
      t.payment_status === 'SUCCESS' &&
      t.registration_number === reg &&
      new Date(t.created_at).getTime() >= cutoff
  );

  if (recentDup) {
    if (body.forceDuplicateOverride) {
      const sup = state.users.find(
        (u) =>
          u.username === body.supervisorUsername &&
          u.password === body.supervisorPassword &&
          u.status === 'ACTIVE' &&
          (u.role === 'ADMIN' || u.role === 'ACCOUNTANT')
      );
      if (!sup) {
        throw createError(403, 'INVALID_SUPERVISOR', 'Valid Admin or Accountant credentials required to override duplicate warning');
      }
      addAudit(state, sup, 'DUPLICATE_OVERRIDE', 'TRANSACTION', recentDup.id, `Supervisor ${sup.username} approved duplicate passage for ${reg}`);
    } else {
      createAlert(state, {
        alertType: 'DUPLICATE_TRANSACTION',
        severity: 'WARNING',
        message: `Duplicate charge alert: ${reg} passed within ${dupMins} minutes (Receipt ${recentDup.receipt_number})`,
        laneId: lane.id,
        vehicleId: vehicle?.id || null,
      });
      saveState(state);
      throw createError(
        409,
        'DUPLICATE_TOLL_WARNING',
        `Duplicate toll detected for ${reg} within ${dupMins} minutes (${recentDup.receipt_number}). Enter Admin/Accountant supervisor credentials to override.`
      );
    }
  }

  let cashCollectedPaise = null;
  let changeDuePaise = null;
  let paymentReference = isExempt ? 'EXEMPT-PASS' : 'SETTLED';

  if (!isExempt) {
    if (paymentMode === 'FASTAG') {
      if (!vehicle || vehicle.fastag_status !== 'ACTIVE' || !vehicle.fastag_id) {
        throw createError(400, 'FASTAG_NOT_ACTIVE', 'Vehicle does not have an active FASTag linked');
      }
      if (vehicle.fastag_balance_paise < finalAmount) {
        createAlert(state, {
          alertType: 'INSUFFICIENT_BALANCE',
          severity: 'WARNING',
          message: `Insufficient FASTag balance for ${reg}: ₹${(vehicle.fastag_balance_paise / 100).toFixed(2)} < ₹${(finalAmount / 100).toFixed(2)}`,
          laneId: lane.id,
          vehicleId: vehicle.id,
        });
        saveState(state);
        throw createError(402, 'INSUFFICIENT_BALANCE', 'Insufficient FASTag wallet balance');
      }
      vehicle.fastag_balance_paise -= finalAmount;
      state.ledger.unshift({
        id: state.nextIds.ledger++,
        vehicle_id: vehicle.id,
        entry_type: 'DEDUCTION',
        amount_paise: finalAmount,
        balance_after_paise: vehicle.fastag_balance_paise,
        description: `Toll deducted at ${lane.lane_number} (${journeyType})`,
        created_at: nowIso(),
      });
      paymentReference = vehicle.fastag_id;

      const lowThreshPaise = Number(state.settings.LOW_BALANCE_THRESHOLD_INR || 150) * 100;
      if (vehicle.fastag_balance_paise < lowThreshPaise) {
        createAlert(state, {
          alertType: 'LOW_BALANCE',
          severity: 'WARNING',
          message: `Low FASTag balance alert for ${reg}: remaining ₹${(vehicle.fastag_balance_paise / 100).toFixed(2)}`,
          laneId: lane.id,
          vehicleId: vehicle.id,
        });
      }
    } else if (paymentMode === 'CASH') {
      const cashPaise =
        body.cashCollectedPaise !== undefined
          ? Number(body.cashCollectedPaise)
          : Math.round(Number(body.cashCollectedInr) * 100);
      if (!Number.isFinite(cashPaise) || cashPaise < finalAmount) {
        throw createError(400, 'INSUFFICIENT_CASH', 'Cash collected is less than required toll amount');
      }
      cashCollectedPaise = cashPaise;
      changeDuePaise = cashPaise - finalAmount;
      paymentReference = `CASH-${lane.lane_number}`;
    } else if (paymentMode === 'UPI') {
      const vpa = String(body.upiId || '').trim();
      if (!/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(vpa)) {
        throw createError(400, 'INVALID_UPI_ID', 'Enter a valid UPI ID (e.g. driver@okicici)');
      }
      if (/decline/i.test(vpa)) {
        createAlert(state, { alertType: 'PAYMENT_FAILED', severity: 'WARNING', message: `UPI payment declined for ${reg}`, laneId: lane.id });
        saveState(state);
        throw createError(402, 'PAYMENT_DECLINED', 'Simulated UPI gateway declined the request');
      }
      paymentReference = `UPI-${vpa}`;
    } else if (paymentMode === 'CARD') {
      const digits = String(body.cardLast4 || '').replace(/\D/g, '');
      if (digits.length < 4) {
        throw createError(400, 'INVALID_CARD', 'Enter card last 4 digits');
      }
      const last4 = digits.slice(-4);
      if (last4 === '0000') {
        createAlert(state, { alertType: 'PAYMENT_FAILED', severity: 'WARNING', message: `Card payment declined for ${reg}`, laneId: lane.id });
        saveState(state);
        throw createError(402, 'PAYMENT_DECLINED', 'Simulated card network declined authorization');
      }
      paymentReference = `CARD-****${last4}`;
    }
  }

  const txId = state.nextIds.transaction++;
  const tx = {
    id: txId,
    transaction_uid: `TXN-${Date.now().toString().slice(-6)}-${txId}`,
    receipt_number: `RCP-${String(txId).padStart(5, '0')}`,
    lane_id: lane.id,
    lane_number: lane.lane_number,
    lane_name: lane.lane_name,
    vehicle_id: vehicle ? vehicle.id : null,
    rate_id: rate.id,
    operator_id: operator.id,
    operator_name: operator.fullName,
    operator_username: operator.username,
    registration_number: reg,
    is_registered_vehicle: Boolean(vehicle),
    vehicle_type: vehicleType,
    journey_type: journeyType,
    base_amount_paise: rate.amount_paise,
    discount_paise: discountPaise,
    final_amount_paise: finalAmount,
    cash_collected_paise: cashCollectedPaise,
    change_due_paise: changeDuePaise,
    payment_mode: isExempt ? 'EXEMPT' : paymentMode,
    payment_status: 'SUCCESS',
    payment_reference: paymentReference,
    plaza_code: state.settings.PLAZA_CODE,
    is_simulated: 0,
    idempotency_key: body.idempotencyKey || null,
    refund_reason: null,
    notes: body.notes || '',
    created_at: nowIso(),
  };

  state.transactions.unshift(tx);
  addAudit(state, operator, 'TOLL_COLLECTED', 'TRANSACTION', tx.id, `Collected ₹${(finalAmount / 100).toFixed(2)} for ${reg} (${tx.receipt_number})`);
  saveState(state);
  emitWsEvent('TRANSACTION_CREATED', tx);

  return { transaction: enrichTx(state, tx), idempotentReplay: false };
}

function buildReportsData(state, query, user) {
  const startDate = query.startDate || '';
  const endDate = query.endDate || '';
  if ((startDate && !isValidCalendarDate(startDate)) || (endDate && !isValidCalendarDate(endDate))) {
    throw createError(400, 'INVALID_DATE_RANGE', 'Provide valid YYYY-MM-DD calendar dates');
  }
  if (startDate && endDate && startDate > endDate) {
    throw createError(400, 'INVALID_DATE_RANGE', 'Start date must be on or before end date');
  }

  let txs = state.transactions.filter((t) => t.is_simulated === 0);
  if (user.role === 'TOLL_OPERATOR') {
    txs = txs.filter((t) => t.operator_id === user.id);
  }
  if (startDate) txs = txs.filter((t) => getIstDateString(t.created_at) >= startDate);
  if (endDate) txs = txs.filter((t) => getIstDateString(t.created_at) <= endDate);
  if (query.laneId) txs = txs.filter((t) => String(t.lane_id) === String(query.laneId));
  if (query.paymentMode) txs = txs.filter((t) => t.payment_mode === query.paymentMode);

  const settled = txs.filter((t) => t.payment_status === 'SUCCESS');
  const refunded = txs.filter((t) => t.payment_status === 'REFUNDED');
  const sumByMode = (mode) => settled.filter((t) => t.payment_mode === mode).reduce((s, t) => s + t.final_amount_paise, 0);

  const byVehicleMap = new Map();
  const byLaneMap = new Map();
  const byOpMap = new Map();

  for (const t of settled) {
    const vEntry = byVehicleMap.get(t.vehicle_type) || { vehicle_type: t.vehicle_type, vehicle_count: 0, net_paise: 0 };
    vEntry.vehicle_count += 1;
    vEntry.net_paise += t.final_amount_paise;
    byVehicleMap.set(t.vehicle_type, vEntry);

    const lEntry = byLaneMap.get(t.lane_id) || {
      lane_id: t.lane_id,
      lane_number: t.lane_number,
      lane_name: t.lane_name,
      vehicle_count: 0,
      fastag_paise: 0,
      net_paise: 0,
    };
    lEntry.vehicle_count += 1;
    if (t.payment_mode === 'FASTAG') lEntry.fastag_paise += t.final_amount_paise;
    lEntry.net_paise += t.final_amount_paise;
    byLaneMap.set(t.lane_id, lEntry);

    const opKey = t.operator_id || 0;
    const oEntry = byOpMap.get(opKey) || {
      operator_id: opKey,
      operator_name: t.operator_name || 'System',
      operator_username: t.operator_username || 'system',
      transactions_count: 0,
      net_paise: 0,
    };
    oEntry.transactions_count += 1;
    oEntry.net_paise += t.final_amount_paise;
    byOpMap.set(opKey, oEntry);
  }

  return {
    txs,
    settled,
    totals: {
      total_records: txs.length,
      successful_count: settled.length,
      refunded_count: refunded.length,
      gross_collection_paise: txs.reduce((s, t) => s + t.final_amount_paise, 0),
      refunded_paise: refunded.reduce((s, t) => s + t.final_amount_paise, 0),
      net_collection_paise: settled.reduce((s, t) => s + t.final_amount_paise, 0),
      fastag_paise: sumByMode('FASTAG'),
      cash_paise: sumByMode('CASH'),
      upi_paise: sumByMode('UPI'),
      card_paise: sumByMode('CARD'),
    },
    vehicleTypeReport: Array.from(byVehicleMap.values()),
    laneReport: Array.from(byLaneMap.values()),
    operatorReport: Array.from(byOpMap.values()),
  };
}

export function resetLocalDemoData() {
  stopSimTimer();
  const fresh = createSeedState();
  saveState(fresh);
  emitWsEvent('SIMULATION_RESET', {});
  return fresh;
}

export const resetStaticDemoState = resetLocalDemoData;

export async function handleLocalBackendRequest(config) {
  const urlObj = new URL(config.url, 'http://static-demo.local');
  const rawPath = urlObj.pathname.replace(/^\/api/, '');
  const path = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const method = (config.method || 'GET').toUpperCase();
  const query = Object.fromEntries(urlObj.searchParams.entries());
  if (config.params) {
    Object.entries(config.params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') query[k] = String(v);
    });
  }
  const body =
    typeof config.data === 'string'
      ? JSON.parse(config.data || '{}')
      : config.data || {};
  const headers = config.headers || {};

  const state = loadState();
  const ok = (data, status = 200) => ({
    data: { success: true, data },
    status,
    statusText: status === 201 ? 'Created' : 'OK',
    headers: {},
    config,
  });

  // Auth routes
  if (method === 'POST' && path === '/auth/login') {
    const user = state.users.find((u) => u.username === String(body.username || '').trim());
    if (!user) throw createError(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
    if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
      throw createError(423, 'ACCOUNT_LOCKED', 'Account temporarily locked after repeated failures');
    }
    if (user.status !== 'ACTIVE') {
      throw createError(403, 'ACCOUNT_INACTIVE', 'User account is inactive');
    }
    if (user.password !== body.password) {
      user.failedAttempts = (user.failedAttempts || 0) + 1;
      if (user.failedAttempts >= 5) {
        user.lockedUntil = new Date(Date.now() + 15 * 60000).toISOString();
        addAudit(state, user, 'ACCOUNT_LOCKED', 'USER', user.id, `Account locked for 15 minutes`);
        saveState(state);
        throw createError(423, 'ACCOUNT_LOCKED', 'Account locked after 5 failed attempts');
      }
      addAudit(state, user, 'LOGIN_FAILED', 'USER', user.id, `Invalid password attempt (${user.failedAttempts}/5)`);
      saveState(state);
      throw createError(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
    }
    user.failedAttempts = 0;
    user.lockedUntil = null;
    user.lastLoginAt = nowIso();
    addAudit(state, user, 'LOGIN_SUCCESS', 'USER', user.id, `${user.username} logged in (GitHub Pages Demo)`);
    saveState(state);
    return ok({ token: `static-demo-${user.id}`, user: sanitizeUser(user) });
  }

  if (method === 'GET' && path === '/auth/me') {
    const user = requireAuth(state, headers);
    return ok(sanitizeUser(user));
  }

  if (method === 'POST' && path === '/auth/logout') {
    return ok({ message: 'Logged out' });
  }

  if (method === 'POST' && path === '/auth/change-password') {
    const uid = decodeToken(headers);
    const user = state.users.find((u) => u.id === uid);
    if (!user) throw createError(401, 'UNAUTHORIZED', 'Authentication required');
    if (user.password !== body.currentPassword) {
      throw createError(400, 'INVALID_PASSWORD', 'Current password is incorrect');
    }
    if (!validateStrongPassword(body.newPassword)) {
      throw createError(400, 'WEAK_PASSWORD', 'Password must be 8+ chars with upper, lower, digit, and special character');
    }
    user.password = body.newPassword;
    user.mustChangePassword = false;
    addAudit(state, user, 'PASSWORD_CHANGED', 'USER', user.id, `Password updated for ${user.username}`);
    saveState(state);
    return ok({ message: 'Password updated', user: sanitizeUser(user) });
  }

  // Public self-registration
  if (method === 'POST' && path === '/public/register-vehicle') {
    const reg = normalizeRegInput(body.registrationNumber);
    if (!isValidIndianReg(reg)) {
      throw createError(400, 'INVALID_REG_NUMBER', 'Invalid Indian registration number (e.g. WB02AB1234 or 22BH1234AA)');
    }
    if (!String(body.ownerName || '').trim()) {
      throw createError(400, 'OWNER_REQUIRED', 'Owner name is required');
    }
    if (!validatePhoneNumber(body.ownerPhone)) {
      throw createError(400, 'INVALID_PHONE', 'Enter a valid 10–15 digit phone number');
    }
    if (state.vehicles.some((v) => v.registration_number === reg)) {
      throw createError(409, 'DUPLICATE_VEHICLE', `Vehicle ${reg} is already registered`);
    }
    const fastagId = body.fastagId ? String(body.fastagId).trim().toUpperCase() : null;
    if (fastagId && state.vehicles.some((v) => v.fastag_id === fastagId)) {
      throw createError(409, 'DUPLICATE_FASTAG', `FASTag ${fastagId} is already registered`);
    }
    const newVeh = {
      id: state.nextIds.vehicle++,
      registration_number: reg,
      vehicle_type: body.vehicleType || 'CAR_JEEP_VAN',
      owner_name: String(body.ownerName).trim(),
      owner_phone: body.ownerPhone ? String(body.ownerPhone).trim() : '',
      vehicle_model: body.vehicleModel ? String(body.vehicleModel).trim() : '',
      fastag_id: fastagId,
      fastag_balance_paise: 0,
      fastag_status: fastagId ? 'INACTIVE' : 'UNLINKED',
      status: 'INACTIVE',
      created_at: nowIso(),
    };
    state.vehicles.unshift(newVeh);
    const confirmationNumber = `DRV-REG-${String(newVeh.id).padStart(5, '0')}`;
    addAudit(state, null, 'DRIVER_SELF_REGISTERED', 'VEHICLE', newVeh.id, `Public driver submitted ${reg} (${confirmationNumber})`);
    saveState(state);
    return ok({ vehicle: newVeh, confirmationNumber }, 201);
  }

  // Users
  if (method === 'GET' && path === '/users') {
    requireAuth(state, headers, ['ADMIN']);
    let items = state.users.map(sanitizeUser);
    if (query.role) items = items.filter((u) => u.role === query.role);
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.max(1, Number(query.limit || 20));
    const start = (page - 1) * limit;
    return ok({
      items: items.slice(start, start + limit),
      pagination: { page, totalPages: Math.max(1, Math.ceil(items.length / limit)), total: items.length },
    });
  }

  if (method === 'POST' && path === '/users') {
    const admin = requireAuth(state, headers, ['ADMIN']);
    const username = String(body.username || '').trim();
    if (!username || !body.fullName || !body.email) {
      throw createError(400, 'VALIDATION_ERROR', 'Username, fullName, and email are required');
    }
    if (state.users.some((u) => u.username === username)) {
      throw createError(409, 'DUPLICATE_USER', `Username ${username} already exists`);
    }
    if (!validateStrongPassword(body.password)) {
      throw createError(400, 'WEAK_PASSWORD', 'Password must be 8+ chars with upper, lower, digit, and special char');
    }
    const created = {
      id: state.nextIds.user++,
      username,
      fullName: String(body.fullName).trim(),
      email: String(body.email).trim(),
      phone: String(body.phone || '').trim(),
      plazaCode: body.plazaCode || state.settings.PLAZA_CODE,
      password: body.password,
      role: body.role || 'TOLL_OPERATOR',
      status: body.status || 'ACTIVE',
      mustChangePassword: false,
      failedAttempts: 0,
      lockedUntil: null,
      lastLoginAt: null,
    };
    state.users.push(created);
    addAudit(state, admin, 'USER_CREATED', 'USER', created.id, `Created user ${created.username} (${created.role})`);
    saveState(state);
    return ok(sanitizeUser(created), 201);
  }

  const userUpdateMatch = path.match(/^\/users\/(\d+)$/);
  if (method === 'PUT' && userUpdateMatch) {
    const admin = requireAuth(state, headers, ['ADMIN']);
    const targetId = Number(userUpdateMatch[1]);
    const target = state.users.find((u) => u.id === targetId);
    if (!target) throw createError(404, 'USER_NOT_FOUND', 'User not found');
    if (target.id === admin.id && body.status && body.status !== 'ACTIVE') {
      throw createError(400, 'SELF_DEACTIVATE_FORBIDDEN', 'Administrators cannot deactivate their own active account');
    }
    const activeAdmins = state.users.filter((u) => u.role === 'ADMIN' && u.status === 'ACTIVE');
    if (target.role === 'ADMIN' && target.status === 'ACTIVE' && activeAdmins.length <= 1 && ((body.status && body.status !== 'ACTIVE') || (body.role && body.role !== 'ADMIN'))) {
      throw createError(409, 'LAST_ADMIN_PROTECTED', 'Cannot deactivate or demote the last active Administrator');
    }
    if (body.password && !validateStrongPassword(body.password)) {
      throw createError(400, 'WEAK_PASSWORD', 'New password fails policy');
    }
    if (body.fullName) target.fullName = body.fullName;
    if (body.email) target.email = body.email;
    if (body.phone !== undefined) target.phone = body.phone;
    if (body.plazaCode !== undefined) target.plazaCode = body.plazaCode;
    if (body.role) target.role = body.role;
    if (body.status) target.status = body.status;
    if (body.password) target.password = body.password;
    addAudit(state, admin, 'USER_UPDATED', 'USER', target.id, `Updated user ${target.username}`);
    saveState(state);
    return ok(sanitizeUser(target));
  }

  // Lanes
  if (method === 'GET' && path === '/lanes') {
    requireAuth(state, headers);
    return ok(state.lanes.map((l) => enrichLane(state, l)));
  }

  if (method === 'POST' && path === '/lanes') {
    const admin = requireAuth(state, headers, ['ADMIN']);
    const laneNumber = String(body.laneNumber || '').trim().toUpperCase();
    if (!laneNumber || !body.laneName) throw createError(400, 'VALIDATION_ERROR', 'Lane number and name required');
    if (state.lanes.some((l) => l.lane_number === laneNumber)) {
      throw createError(409, 'DUPLICATE_LANE', `Lane ${laneNumber} already exists`);
    }
    const lane = {
      id: state.nextIds.lane++,
      lane_number: laneNumber,
      lane_name: body.laneName,
      lane_type: body.laneType || 'HYBRID',
      direction: body.direction || 'NORTHBOUND',
      status: body.status || 'OPEN',
      assigned_operator_id: body.assignedOperatorId ? Number(body.assignedOperatorId) : null,
    };
    state.lanes.push(lane);
    addAudit(state, admin, 'LANE_CREATED', 'LANE', lane.id, `Created lane ${lane.lane_number}`);
    saveState(state);
    emitWsEvent('LANE_UPDATED', lane);
    return ok(enrichLane(state, lane), 201);
  }

  const lanePutMatch = path.match(/^\/lanes\/(\d+)$/);
  if (method === 'PUT' && lanePutMatch) {
    const user = requireAuth(state, headers, ['ADMIN', 'TOLL_OPERATOR']);
    const lane = state.lanes.find((l) => l.id === Number(lanePutMatch[1]));
    if (!lane) throw createError(404, 'LANE_NOT_FOUND', 'Lane not found');
    if (user.role === 'TOLL_OPERATOR') {
      if (body.assignedOperatorId !== undefined) throw createError(403, 'FORBIDDEN', 'Only Administrators can reassign operators');
      if (lane.assigned_operator_id !== user.id) throw createError(403, 'LANE_NOT_ASSIGNED', 'You can only update your assigned lanes');
    }
    if (body.status && body.status !== lane.status) {
      lane.status = body.status;
      createAlert(state, {
        alertType: 'LANE_STATUS',
        severity: body.status === 'OPEN' ? 'INFO' : 'WARNING',
        message: `Lane ${lane.lane_number} status changed to ${body.status}`,
        laneId: lane.id,
      });
    }
    if (body.assignedOperatorId !== undefined && user.role === 'ADMIN') {
      lane.assigned_operator_id = body.assignedOperatorId ? Number(body.assignedOperatorId) : null;
    }
    addAudit(state, user, 'LANE_UPDATED', 'LANE', lane.id, `Updated lane ${lane.lane_number} (${lane.status})`);
    saveState(state);
    emitWsEvent('LANE_UPDATED', lane);
    return ok(enrichLane(state, lane));
  }

  // Rates
  if (method === 'GET' && path === '/rates') {
    requireAuth(state, headers);
    const today = getIstDateString();
    const activeOnly = query.activeOnly !== 'false';
    let list = state.rates.map((r) => ({ ...r, effective_status: computeRateStatus(r, today) }));
    if (activeOnly) list = list.filter((r) => r.is_active === 1);
    return ok(list);
  }

  if (method === 'POST' && path === '/rates') {
    const admin = requireAuth(state, headers, ['ADMIN']);
    const paise = Math.round(Number(body.amountInr) * 100);
    if (!Number.isFinite(paise) || paise <= 0) throw createError(400, 'INVALID_RATE', 'Rate amount must be greater than zero');
    if (!isValidCalendarDate(body.effectiveDate)) throw createError(400, 'INVALID_DATE', 'Provide a valid YYYY-MM-DD effective date');
    const dup = state.rates.find(
      (r) => r.vehicle_type === body.vehicleType && r.journey_type === body.journeyType && r.effective_date === body.effectiveDate && r.is_active === 1
    );
    if (dup) {
      if (body.replaceExisting) dup.is_active = 0;
      else throw createError(409, 'DUPLICATE_RATE', 'An active rate already exists for this vehicle, journey, and date');
    }
    const created = {
      id: state.nextIds.rate++,
      vehicle_type: body.vehicleType,
      journey_type: body.journeyType,
      amount_paise: paise,
      effective_date: body.effectiveDate,
      is_active: 1,
      notes: body.notes || '',
      created_by: admin.id,
      created_at: nowIso(),
    };
    state.rates.unshift(created);
    addAudit(state, admin, 'RATE_CREATED', 'RATE', created.id, `Created rate for ${created.vehicle_type} ${created.journey_type}: ₹${(paise / 100).toFixed(2)}`);
    saveState(state);
    return ok(created, 201);
  }

  const ratePutMatch = path.match(/^\/rates\/(\d+)$/);
  if (method === 'PUT' && ratePutMatch) {
    const admin = requireAuth(state, headers, ['ADMIN']);
    const rate = state.rates.find((r) => r.id === Number(ratePutMatch[1]));
    if (!rate) throw createError(404, 'RATE_NOT_FOUND', 'Rate not found');
    const paise = Math.round(Number(body.amountInr) * 100);
    if (!Number.isFinite(paise) || paise <= 0) throw createError(400, 'INVALID_RATE', 'Rate amount must be greater than zero');
    if (body.effectiveDate && !isValidCalendarDate(body.effectiveDate)) throw createError(400, 'INVALID_DATE', 'Invalid effective date');
    rate.amount_paise = paise;
    if (body.effectiveDate) rate.effective_date = body.effectiveDate;
    if (body.notes !== undefined) rate.notes = body.notes;
    addAudit(state, admin, 'RATE_UPDATED', 'RATE', rate.id, `Updated rate ${rate.vehicle_type} ${rate.journey_type}`);
    saveState(state);
    return ok(rate);
  }

  // Vehicles
  if (method === 'GET' && path === '/vehicles') {
    requireAuth(state, headers);
    let items = [...state.vehicles];
    if (query.search) {
      const q = String(query.search).toUpperCase();
      items = items.filter(
        (v) =>
          v.registration_number.includes(q) ||
          (v.owner_name || '').toUpperCase().includes(q) ||
          (v.fastag_id || '').toUpperCase().includes(q)
      );
    }
    if (query.vehicleType) items = items.filter((v) => v.vehicle_type === query.vehicleType);
    if (query.status) items = items.filter((v) => v.status === query.status);
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.max(1, Number(query.limit || 20));
    const start = (page - 1) * limit;
    return ok({
      items: items.slice(start, start + limit),
      pagination: { page, totalPages: Math.max(1, Math.ceil(items.length / limit)), total: items.length },
    });
  }

  if (method === 'GET' && path === '/vehicles/lookup') {
    requireAuth(state, headers);
    if (query.fastagId) {
      const f = String(query.fastagId).trim().toUpperCase();
      const found = state.vehicles.find((v) => (v.fastag_id || '').toUpperCase() === f);
      if (!found) throw createError(404, 'VEHICLE_NOT_FOUND', `No vehicle linked to FASTag ${f}`);
      return ok(found);
    }
    const reg = normalizeRegInput(query.regNumber || '');
    const found = state.vehicles.find((v) => v.registration_number === reg) || null;
    return ok(found);
  }

  const vehIdMatch = path.match(/^\/vehicles\/(\d+)$/);
  if (method === 'GET' && vehIdMatch) {
    requireAuth(state, headers);
    const v = state.vehicles.find((x) => x.id === Number(vehIdMatch[1]));
    if (!v) throw createError(404, 'VEHICLE_NOT_FOUND', 'Vehicle not found');
    const vTx = state.transactions.filter((t) => t.is_simulated === 0 && (t.vehicle_id === v.id || t.registration_number === v.registration_number));
    const ledger = state.ledger.filter((l) => l.vehicle_id === v.id);
    return ok({
      vehicle: v,
      ledger,
      transactions: vTx.slice(0, 20),
      stats: {
        total_trips: vTx.filter((t) => t.payment_status === 'SUCCESS').length,
        total_spent_paise: vTx.filter((t) => t.payment_status === 'SUCCESS').reduce((s, t) => s + t.final_amount_paise, 0),
      },
    });
  }

  if (method === 'POST' && path === '/vehicles') {
    const user = requireAuth(state, headers, ['ADMIN', 'TOLL_OPERATOR']);
    const reg = normalizeRegInput(body.registrationNumber);
    if (!isValidIndianReg(reg)) throw createError(400, 'INVALID_REG_NUMBER', 'Invalid registration number');
    if (state.vehicles.some((v) => v.registration_number === reg)) throw createError(409, 'DUPLICATE_VEHICLE', 'Vehicle already exists');
    const initPaise = Math.round(Number(body.fastagBalanceInr || 0) * 100);
    if (initPaise > 0 && user.role !== 'ADMIN') {
      throw createError(403, 'FORBIDDEN', 'Only Administrators can set an initial FASTag balance');
    }
    const fastagId = body.fastagId ? String(body.fastagId).trim().toUpperCase() : null;
    const v = {
      id: state.nextIds.vehicle++,
      registration_number: reg,
      vehicle_type: body.vehicleType || 'CAR_JEEP_VAN',
      owner_name: String(body.ownerName || '').trim(),
      owner_phone: String(body.ownerPhone || '').trim(),
      vehicle_model: String(body.vehicleModel || '').trim(),
      fastag_id: fastagId,
      fastag_balance_paise: initPaise,
      fastag_status: body.status === 'BLOCKED' ? 'BLOCKED' : fastagId ? 'ACTIVE' : 'UNLINKED',
      status: body.status || 'ACTIVE',
      created_at: nowIso(),
    };
    state.vehicles.unshift(v);
    if (initPaise > 0) {
      state.ledger.unshift({
        id: state.nextIds.ledger++,
        vehicle_id: v.id,
        entry_type: 'RECHARGE',
        amount_paise: initPaise,
        balance_after_paise: initPaise,
        description: 'Initial balance credited during registration',
        created_at: nowIso(),
      });
    }
    addAudit(state, user, 'VEHICLE_CREATED', 'VEHICLE', v.id, `Registered ${reg}`);
    saveState(state);
    return ok(v, 201);
  }

  if (method === 'PUT' && vehIdMatch) {
    const admin = requireAuth(state, headers, ['ADMIN']);
    const v = state.vehicles.find((x) => x.id === Number(vehIdMatch[1]));
    if (!v) throw createError(404, 'VEHICLE_NOT_FOUND', 'Vehicle not found');
    const reg = normalizeRegInput(body.registrationNumber || v.registration_number);
    v.registration_number = reg;
    if (body.vehicleType) v.vehicle_type = body.vehicleType;
    if (body.ownerName !== undefined) v.owner_name = body.ownerName;
    if (body.ownerPhone !== undefined) v.owner_phone = body.ownerPhone;
    if (body.vehicleModel !== undefined) v.vehicle_model = body.vehicleModel;
    if (body.fastagId !== undefined) v.fastag_id = body.fastagId ? String(body.fastagId).trim().toUpperCase() : null;
    if (body.status) {
      v.status = body.status;
      v.fastag_status = body.status === 'BLOCKED' ? 'BLOCKED' : v.fastag_id ? 'ACTIVE' : 'UNLINKED';
    }
    addAudit(state, admin, 'VEHICLE_UPDATED', 'VEHICLE', v.id, `Updated ${v.registration_number}`);
    saveState(state);
    return ok(v);
  }

  if (method === 'DELETE' && vehIdMatch) {
    const admin = requireAuth(state, headers, ['ADMIN']);
    const idx = state.vehicles.findIndex((x) => x.id === Number(vehIdMatch[1]));
    if (idx === -1) throw createError(404, 'VEHICLE_NOT_FOUND', 'Vehicle not found');
    const v = state.vehicles[idx];
    const hasTx = state.transactions.some((t) => t.vehicle_id === v.id);
    if (hasTx) {
      v.status = 'INACTIVE';
      saveState(state);
      return ok({ message: `Vehicle ${v.registration_number} deactivated (transactions preserved)` });
    }
    state.vehicles.splice(idx, 1);
    saveState(state);
    return ok({ message: `Vehicle ${v.registration_number} deleted` });
  }

  const vehRechargeMatch = path.match(/^\/vehicles\/(\d+)\/recharge$/);
  if (method === 'POST' && vehRechargeMatch) {
    const admin = requireAuth(state, headers, ['ADMIN']);
    const v = state.vehicles.find((x) => x.id === Number(vehRechargeMatch[1]));
    if (!v) throw createError(404, 'VEHICLE_NOT_FOUND', 'Vehicle not found');
    if (!v.fastag_id) throw createError(400, 'NO_FASTAG_LINKED', 'Vehicle has no FASTag ID linked');
    const paise = Math.round(Number(body.amountInr) * 100);
    if (!Number.isFinite(paise) || paise <= 0) throw createError(400, 'INVALID_AMOUNT', 'Recharge amount must be greater than zero');
    v.fastag_balance_paise += paise;
    state.ledger.unshift({
      id: state.nextIds.ledger++,
      vehicle_id: v.id,
      entry_type: 'RECHARGE',
      amount_paise: paise,
      balance_after_paise: v.fastag_balance_paise,
      description: body.description || 'FASTag Wallet Recharge',
      created_at: nowIso(),
    });
    addAudit(state, admin, 'FASTAG_RECHARGED', 'VEHICLE', v.id, `Recharged ${v.registration_number} by ₹${(paise / 100).toFixed(2)}`);
    saveState(state);
    return ok(v);
  }

  const vehApproveMatch = path.match(/^\/vehicles\/(\d+)\/approve$/);
  if (method === 'POST' && vehApproveMatch) {
    const admin = requireAuth(state, headers, ['ADMIN']);
    const v = state.vehicles.find((x) => x.id === Number(vehApproveMatch[1]));
    if (!v) throw createError(404, 'VEHICLE_NOT_FOUND', 'Vehicle not found');
    if (v.status !== 'INACTIVE') throw createError(409, 'ALREADY_PROCESSED', 'Vehicle registration already processed');
    v.status = 'ACTIVE';
    v.fastag_status = v.fastag_id ? 'ACTIVE' : 'UNLINKED';
    addAudit(state, admin, 'VEHICLE_APPROVED', 'VEHICLE', v.id, `Approved driver registration for ${v.registration_number}`);
    saveState(state);
    return ok(v);
  }

  const vehRejectMatch = path.match(/^\/vehicles\/(\d+)\/reject$/);
  if (method === 'POST' && vehRejectMatch) {
    const admin = requireAuth(state, headers, ['ADMIN']);
    const idx = state.vehicles.findIndex((x) => x.id === Number(vehRejectMatch[1]));
    if (idx === -1) throw createError(404, 'VEHICLE_NOT_FOUND', 'Vehicle not found');
    const v = state.vehicles[idx];
    state.vehicles.splice(idx, 1);
    addAudit(state, admin, 'VEHICLE_REJECTED', 'VEHICLE', v.id, `Rejected registration ${v.registration_number}`);
    saveState(state);
    return ok({ message: `Registration for ${v.registration_number} rejected and removed` });
  }

  // Transactions
  if (method === 'POST' && path === '/transactions/preview') {
    requireAuth(state, headers, ['ADMIN', 'TOLL_OPERATOR']);
    const reg = normalizeRegInput(body.registrationNumber);
    const vehicle = state.vehicles.find((v) => v.registration_number === reg) || null;
    const vehicleType = vehicle ? vehicle.vehicle_type : body.vehicleType;
    const rate = getEffectiveRate(state, vehicleType, body.journeyType || 'SINGLE');
    if (!rate) throw createError(404, 'RATE_NOT_FOUND', 'Tariff not configured for selected category/journey');
    const isExempt = vehicle?.status === 'EXEMPT';
    return ok({
      vehicle,
      rate,
      amountPaise: isExempt ? 0 : rate.amount_paise,
      isExempt,
    });
  }

  if (method === 'POST' && path === '/transactions') {
    const op = requireAuth(state, headers, ['ADMIN', 'TOLL_OPERATOR']);
    const result = processTollTransaction(state, body, op);
    return ok(result, result.idempotentReplay ? 200 : 201);
  }

  if (method === 'GET' && path === '/transactions') {
    const user = requireAuth(state, headers);
    let items = state.transactions.filter((t) => t.is_simulated === 0);
    if (user.role === 'TOLL_OPERATOR') items = items.filter((t) => t.operator_id === user.id);
    if (query.search) {
      const q = String(query.search).toUpperCase();
      items = items.filter(
        (t) =>
          t.registration_number.includes(q) ||
          t.receipt_number.toUpperCase().includes(q) ||
          t.transaction_uid.toUpperCase().includes(q)
      );
    }
    if (query.laneId) items = items.filter((t) => String(t.lane_id) === String(query.laneId));
    if (query.paymentMode) items = items.filter((t) => t.payment_mode === query.paymentMode);
    if (query.startDate) items = items.filter((t) => getIstDateString(t.created_at) >= query.startDate);
    if (query.endDate) items = items.filter((t) => getIstDateString(t.created_at) <= query.endDate);
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.max(1, Number(query.limit || 20));
    const start = (page - 1) * limit;
    return ok({
      items: items.slice(start, start + limit),
      pagination: { page, totalPages: Math.max(1, Math.ceil(items.length / limit)), total: items.length },
    });
  }

  const txIdMatch = path.match(/^\/transactions\/(\d+)$/);
  if (method === 'GET' && txIdMatch) {
    requireAuth(state, headers);
    const tx = state.transactions.find((t) => t.id === Number(txIdMatch[1]));
    if (!tx) throw createError(404, 'NOT_FOUND', 'Transaction not found');
    return ok(enrichTx(state, tx));
  }

  const txRefundMatch = path.match(/^\/transactions\/(\d+)\/refund$/);
  if (method === 'POST' && txRefundMatch) {
    const actor = requireAuth(state, headers, ['ADMIN', 'ACCOUNTANT']);
    const tx = state.transactions.find((t) => t.id === Number(txRefundMatch[1]));
    if (!tx) throw createError(404, 'NOT_FOUND', 'Transaction not found');
    if (tx.payment_status === 'REFUNDED') throw createError(409, 'ALREADY_REFUNDED', 'Transaction already refunded');
    const reason = String(body.reason || '').trim();
    if (!reason) throw createError(400, 'REFUND_REASON_REQUIRED', 'Refund reason is required');
    tx.payment_status = 'REFUNDED';
    tx.refund_reason = reason;
    if (tx.payment_mode === 'FASTAG' && tx.vehicle_id) {
      const v = state.vehicles.find((x) => x.id === tx.vehicle_id);
      if (v) {
        v.fastag_balance_paise += tx.final_amount_paise;
        state.ledger.unshift({
          id: state.nextIds.ledger++,
          vehicle_id: v.id,
          entry_type: 'REFUND',
          amount_paise: tx.final_amount_paise,
          balance_after_paise: v.fastag_balance_paise,
          description: `Refund for ${tx.receipt_number}: ${reason}`,
          created_at: nowIso(),
        });
      }
    }
    addAudit(state, actor, 'TRANSACTION_REFUNDED', 'TRANSACTION', tx.id, `Refunded ${tx.receipt_number}: ${reason}`);
    saveState(state);
    emitWsEvent('TRANSACTION_REFUNDED', tx);
    return ok(tx);
  }

  // Alerts
  if (method === 'GET' && path === '/alerts') {
    requireAuth(state, headers);
    const nonSim = state.alerts.filter((a) => a.is_simulated === 0);
    let items = [...nonSim];
    if (query.alertType) items = items.filter((a) => a.alert_type === query.alertType);
    if (query.isRead !== undefined) items = items.filter((a) => String(a.is_read) === String(query.isRead));
    const limit = query.limit ? Number(query.limit) : 100;
    return ok({
      items: items.slice(0, limit),
      unreadCount: nonSim.filter((a) => a.is_read === 0).length,
    });
  }

  const alertReadMatch = path.match(/^\/alerts\/(\d+)\/read$/);
  if (method === 'PATCH' && alertReadMatch) {
    requireAuth(state, headers);
    const a = state.alerts.find((x) => x.id === Number(alertReadMatch[1]));
    if (a) a.is_read = 1;
    saveState(state);
    return ok(a || { is_read: 1 });
  }

  if (method === 'PATCH' && path === '/alerts/read-all') {
    requireAuth(state, headers);
    state.alerts.forEach((a) => {
      if (a.is_simulated === 0) a.is_read = 1;
    });
    saveState(state);
    return ok({ message: 'All unread alerts marked as read' });
  }

  // Reports
  if (method === 'GET' && path === '/reports/dashboard') {
    const user = requireAuth(state, headers);
    const isOp = user.role === 'TOLL_OPERATOR';
    const rep = buildReportsData(state, {}, user);
    const today = getIstDateString();
    const todaySettled = rep.settled.filter((t) => getIstDateString(t.created_at) === today);
    const dailyRevenueMap = new Map();
    for (const t of rep.settled) {
      const d = getIstDateString(t.created_at);
      const item = dailyRevenueMap.get(d) || { day: d, revenue_paise: 0, vehicles: 0 };
      item.revenue_paise += t.final_amount_paise;
      item.vehicles += 1;
      dailyRevenueMap.set(d, item);
    }
    const modeMap = new Map();
    for (const t of rep.settled) {
      const m = modeMap.get(t.payment_mode) || { payment_mode: t.payment_mode, revenue_paise: 0 };
      m.revenue_paise += t.final_amount_paise;
      modeMap.set(t.payment_mode, m);
    }
    const visibleLanes = isOp
      ? state.lanes.filter((l) => l.assigned_operator_id === user.id)
      : state.lanes;
    const byLane = visibleLanes.map((l) => {
      const laneTx = rep.settled.filter((t) => t.lane_id === l.id);
      return {
        id: l.id,
        lane_number: l.lane_number,
        lane_name: l.lane_name,
        lane_type: l.lane_type,
        status: l.status,
        vehicles: laneTx.length,
        revenue_paise: laneTx.reduce((s, t) => s + t.final_amount_paise, 0),
      };
    });
    const recentAlerts = state.alerts.filter((a) => a.is_simulated === 0).slice(0, 6);
    return ok({
      scope: isOp ? 'OPERATOR_SHIFT' : 'PLAZA_WIDE',
      summary: {
        today_revenue_paise: todaySettled.reduce((s, t) => s + t.final_amount_paise, 0),
        today_vehicles: todaySettled.length,
        total_net_revenue_paise: rep.totals.net_collection_paise,
        successful_transactions: rep.totals.successful_count,
        refunded_transactions: rep.totals.refunded_count,
        fastag_revenue_paise: rep.totals.fastag_paise,
        cash_revenue_paise: rep.totals.cash_paise,
        upi_revenue_paise: rep.totals.upi_paise,
        card_revenue_paise: rep.totals.card_paise,
        open_lanes: visibleLanes.filter((l) => l.status === 'OPEN').length,
        total_lanes: visibleLanes.length,
        unread_alerts: state.alerts.filter((a) => a.is_simulated === 0 && a.is_read === 0).length,
        blocked_vehicles: state.vehicles.filter((v) => v.status === 'BLOCKED').length,
      },
      charts: {
        dailyRevenue: Array.from(dailyRevenueMap.values()).sort((a, b) => a.day.localeCompare(b.day)),
        byVehicleType: rep.vehicleTypeReport.map((v) => ({
          vehicle_type: v.vehicle_type,
          revenue_paise: v.net_paise,
          vehicles: v.vehicle_count,
        })),
        byPaymentMode: Array.from(modeMap.values()),
        byLane,
      },
      recentTransactions: rep.txs.slice(0, 8),
      recentAlerts,
      lanes: visibleLanes,
    });
  }

  if (method === 'GET' && path === '/reports/summary') {
    const user = requireAuth(state, headers);
    const rep = buildReportsData(state, query, user);
    return ok({
      totals: rep.totals,
      vehicleTypeReport: rep.vehicleTypeReport,
      laneReport: rep.laneReport,
      operatorReport: rep.operatorReport,
    });
  }

  if (method === 'GET' && path === '/reports/shift') {
    const user = requireAuth(state, headers);
    let txs = state.transactions.filter((t) => t.is_simulated === 0 && t.payment_status === 'SUCCESS');
    if (user.role === 'TOLL_OPERATOR') txs = txs.filter((t) => t.operator_id === user.id);
    if (query.startDate) txs = txs.filter((t) => getIstDateString(t.created_at) >= query.startDate);
    if (query.endDate) txs = txs.filter((t) => getIstDateString(t.created_at) <= query.endDate);
    if (query.fromLastLogin === 'true' && user.lastLoginAt) {
      txs = txs.filter((t) => new Date(t.created_at).getTime() >= new Date(user.lastLoginAt).getTime());
    }
    const sumMode = (m) => txs.filter((t) => t.payment_mode === m).reduce((s, t) => s + t.final_amount_paise, 0);
    return ok({
      operator: { username: user.username, fullName: user.fullName, role: user.role },
      shiftWindow: query.fromLastLogin === 'true' ? 'Since Last Login' : 'Filtered IST Range',
      totals: {
        vehicle_count: txs.length,
        total_collected_paise: txs.reduce((s, t) => s + t.final_amount_paise, 0),
        cash_paise: sumMode('CASH'),
        fastag_paise: sumMode('FASTAG'),
        upi_paise: sumMode('UPI'),
        card_paise: sumMode('CARD'),
      },
    });
  }

  if (method === 'GET' && path === '/reports/export/csv') {
    const user = requireAuth(state, headers);
    const rep = buildReportsData(state, query, user);
    const headerRow = ['Receipt Number', 'Transaction UID', 'IST Timestamp', 'Registration Number', 'Vehicle Type', 'Lane', 'Journey', 'Payment Mode', 'Status', 'Final Amount (INR)'];
    const lines = [
      headerRow.join(','),
      ...rep.txs.map((t) =>
        [
          t.receipt_number,
          t.transaction_uid,
          t.created_at,
          t.registration_number,
          t.vehicle_type,
          t.lane_number,
          t.journey_type,
          t.payment_mode,
          t.payment_status,
          (t.final_amount_paise / 100).toFixed(2),
        ]
          .map(escapeCsvCell)
          .join(',')
      ),
    ];
    const csvContent = lines.join('\r\n');
    const data = config.responseType === 'blob' && typeof Blob !== 'undefined' ? new Blob([csvContent], { type: 'text/csv;charset=utf-8' }) : csvContent;
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  }

  // Simulation
  if (method === 'GET' && path === '/simulation/status') {
    requireAuth(state, headers, ['ADMIN', 'TOLL_OPERATOR']);
    return ok(buildSimulationPayload(state));
  }

  if (method === 'POST' && path === '/simulation/start') {
    const user = requireAuth(state, headers, ['ADMIN', 'TOLL_OPERATOR']);
    stopSimTimer();
    const clampedMs = Math.min(15000, Math.max(800, Number(body.intervalMs || 2500)));
    state.simulation.status = 'RUNNING';
    state.simulation.intervalMs = clampedMs;
    state.simulation.successProbability = Math.min(1, Math.max(0.4, Number(body.successProbability || 0.9)));
    saveState(state);
    simTimerId = setInterval(() => runSingleSimStep(user), clampedMs);
    emitWsEvent('SIMULATION_STATUS', { status: 'RUNNING' });
    return ok(buildSimulationPayload(state));
  }

  if (method === 'POST' && path === '/simulation/pause') {
    requireAuth(state, headers, ['ADMIN', 'TOLL_OPERATOR']);
    if (state.simulation.status !== 'RUNNING') throw createError(409, 'INVALID_SIMULATION_STATE', 'Simulation is not running');
    stopSimTimer();
    state.simulation.status = 'PAUSED';
    saveState(state);
    emitWsEvent('SIMULATION_STATUS', { status: 'PAUSED' });
    return ok(buildSimulationPayload(state));
  }

  if (method === 'POST' && path === '/simulation/resume') {
    const user = requireAuth(state, headers, ['ADMIN', 'TOLL_OPERATOR']);
    if (state.simulation.status !== 'PAUSED') throw createError(409, 'INVALID_SIMULATION_STATE', 'Simulation is not paused');
    state.simulation.status = 'RUNNING';
    saveState(state);
    simTimerId = setInterval(() => runSingleSimStep(user), state.simulation.intervalMs);
    emitWsEvent('SIMULATION_STATUS', { status: 'RUNNING' });
    return ok(buildSimulationPayload(state));
  }

  if (method === 'POST' && path === '/simulation/stop') {
    requireAuth(state, headers, ['ADMIN', 'TOLL_OPERATOR']);
    stopSimTimer();
    state.simulation.status = 'STOPPED';
    saveState(state);
    emitWsEvent('SIMULATION_STATUS', { status: 'STOPPED' });
    return ok(buildSimulationPayload(state));
  }

  if (method === 'POST' && path === '/simulation/trigger') {
    const user = requireAuth(state, headers, ['ADMIN', 'TOLL_OPERATOR']);
    return ok(runSingleSimStep(user));
  }

  if (method === 'POST' && path === '/simulation/reset') {
    requireAuth(state, headers, ['ADMIN', 'TOLL_OPERATOR']);
    stopSimTimer();
    state.transactions = state.transactions.filter((t) => t.is_simulated !== 1);
    state.alerts = state.alerts.filter((a) => a.is_simulated !== 1);
    state.simulation.status = 'STOPPED';
    state.simulation.recentEvents = [];
    saveState(state);
    emitWsEvent('SIMULATION_RESET', {});
    return ok(buildSimulationPayload(state));
  }

  // System settings, audit logs, ANPR, backup, reset
  if (method === 'GET' && path === '/system/settings') {
    requireAuth(state, headers);
    return ok(
      Object.entries(state.settings).map(([setting_key, setting_value]) => ({
        setting_key,
        setting_value,
      }))
    );
  }

  if (method === 'PUT' && path === '/system/settings') {
    const admin = requireAuth(state, headers, ['ADMIN']);
    const incoming = body.settings || {};
    for (const [k, v] of Object.entries(incoming)) {
      if (['PLAZA_NAME', 'PLAZA_CODE', 'PLAZA_LOCATION'].includes(k) && !String(v || '').trim()) {
        throw createError(400, 'INVALID_SETTINGS', `${k} cannot be empty`);
      }
      if (k === 'DUPLICATE_WINDOW_MINUTES') {
        const n = Number(v);
        if (!Number.isFinite(n) || n < 1 || n > 1440) throw createError(400, 'INVALID_SETTINGS', 'DUPLICATE_WINDOW_MINUTES must be between 1 and 1440');
      }
      if (k === 'LOW_BALANCE_THRESHOLD_INR') {
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0 || n > 100000) throw createError(400, 'INVALID_SETTINGS', 'LOW_BALANCE_THRESHOLD_INR must be 0–100000');
      }
      state.settings[k] = String(v);
    }
    addAudit(state, admin, 'SETTINGS_UPDATED', 'SYSTEM', null, 'Updated plaza configuration settings');
    saveState(state);
    return ok({ message: 'Settings saved' });
  }

  if (method === 'GET' && path === '/system/audit-logs') {
    requireAuth(state, headers, ['ADMIN', 'ACCOUNTANT']);
    let items = [...state.auditLogs];
    if (query.action) items = items.filter((a) => a.action === query.action);
    if (query.startDate) items = items.filter((a) => getIstDateString(a.created_at) >= query.startDate);
    if (query.endDate) items = items.filter((a) => getIstDateString(a.created_at) <= query.endDate);
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.max(1, Number(query.limit || 25));
    const start = (page - 1) * limit;
    return ok({
      items: items.slice(start, start + limit),
      pagination: { page, totalPages: Math.max(1, Math.ceil(items.length / limit)), total: items.length },
    });
  }

  if (method === 'POST' && path === '/system/anpr/analyze') {
    requireAuth(state, headers, ['ADMIN', 'TOLL_OPERATOR']);
    const filename = String(body.filename || '');
    const cleaned = filename.replace(/\.[^.]+$/, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const match = cleaned.match(/([A-Z]{2}\d{1,2}[A-Z]{1,3}\d{1,4}|\d{2}BH\d{4}[A-Z]{1,2})/);
    const reg = match ? match[1] : null;
    const vehicle = reg ? state.vehicles.find((v) => v.registration_number === reg) || null : null;
    return ok({
      detected: Boolean(reg),
      registrationNumber: reg,
      vehicle,
      source: reg ? 'Filename ANPR OCR (Browser Demo)' : 'No plate detected in image filename',
      confidence: reg ? 0.94 : 0.0,
      note: reg ? 'Verify category and payment mode before billing.' : 'Enter plate number manually below.',
    });
  }

  if (method === 'GET' && path === '/system/backup') {
    requireAuth(state, headers, ['ADMIN']);
    const snapshot = JSON.stringify(state, null, 2);
    const data = config.responseType === 'blob' && typeof Blob !== 'undefined' ? new Blob([snapshot], { type: 'application/json' }) : snapshot;
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  }

  if (method === 'POST' && path === '/system/reset-demo') {
    requireAuth(state, headers, ['ADMIN']);
    resetLocalDemoData();
    return ok({ message: 'Demo database reset to initial defaults' });
  }

  throw createError(404, 'NOT_FOUND', `Static demo route not found: ${method} ${path}`);
}

export const handleStaticDemoRequest = handleLocalBackendRequest;
