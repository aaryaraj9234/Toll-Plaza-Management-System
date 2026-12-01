const bcrypt = require('bcryptjs');
const config = require('../config/env');
const logger = require('../config/logger');
const { getTodayIstDate } = require('../utils/dateTime');

function seedDatabase(db) {
  const existingUsers = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
  if (existingUsers === 0) {
    const adminHash = bcrypt.hashSync(config.bootstrapAdminPassword, config.bcryptRounds);
    const opHash = bcrypt.hashSync('Operator@123', config.bcryptRounds);
    const accHash = bcrypt.hashSync('Account@123', config.bcryptRounds);

    const insertUser = db.prepare(`
      INSERT INTO users (username, full_name, email, phone, password_hash, role, must_change_password, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE')
    `);

    const mustChangeBootstrap =
      process.env.FORCE_ADMIN_PASSWORD_CHANGE === 'true' ||
      (process.env.NODE_ENV !== 'test' && process.env.FORCE_ADMIN_PASSWORD_CHANGE !== 'false')
        ? 1
        : 0;

    insertUser.run(
      config.bootstrapAdminUsername,
      'Aarya Raj (System Admin)',
      config.bootstrapAdminEmail,
      '+91-9830011223',
      adminHash,
      'ADMIN',
      mustChangeBootstrap
    );

    if (config.seedDemoData) {
      insertUser.run('operator1', 'Aarya Raj', 'operator1@tollplaza.local', '+91-9830044556', opHash, 'TOLL_OPERATOR', 0);
      insertUser.run('operator2', 'Priya Sharma (Lane Operator)', 'operator2@tollplaza.local', '+91-9830077889', opHash, 'TOLL_OPERATOR', 0);
      insertUser.run('accountant1', 'Suresh Verma (Accountant)', 'accountant@tollplaza.local', '+91-9830099001', accHash, 'ACCOUNTANT', 0);
    }
    logger.info('Seeded default user accounts');
  }

  const existingSettings = db.prepare('SELECT COUNT(*) AS cnt FROM system_settings').get().cnt;
  if (existingSettings === 0) {
    const insertSetting = db.prepare(`
      INSERT INTO system_settings (setting_key, setting_value, description)
      VALUES (?, ?, ?)
    `);
    insertSetting.run('PLAZA_NAME', 'Dankuni Express Toll Plaza (NH-19)', 'Primary toll plaza display name');
    insertSetting.run('PLAZA_CODE', 'NH19-DK-01', 'Unique plaza identifier printed on receipts');
    insertSetting.run('PLAZA_LOCATION', 'Dankuni, Hooghly, West Bengal - 712311', 'Plaza address for receipts and reports');
    insertSetting.run('CURRENCY', 'INR', 'Currency code');
    insertSetting.run('DUPLICATE_WINDOW_MINUTES', String(config.duplicateTollWindowMinutes), 'Duplicate charge alert threshold in minutes');
    insertSetting.run('LOW_BALANCE_THRESHOLD_INR', String(config.lowFastagThresholdPaise / 100), 'Low FASTag balance warning threshold in INR');
  }

  if (!config.seedDemoData) {
    return;
  }

  const existingLanes = db.prepare('SELECT COUNT(*) AS cnt FROM toll_lanes').get().cnt;
  if (existingLanes === 0) {
    const op1 = db.prepare("SELECT id FROM users WHERE username = 'operator1'").get();
    const op2 = db.prepare("SELECT id FROM users WHERE username = 'operator2'").get();
    const insertLane = db.prepare(`
      INSERT INTO toll_lanes (lane_number, lane_name, lane_type, direction, status, assigned_operator_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertLane.run('L1', 'Lane 1 - FASTag Express', 'FASTAG', 'NORTHBOUND', 'OPEN', op1?.id || null);
    insertLane.run('L2', 'Lane 2 - Hybrid Collection', 'HYBRID', 'NORTHBOUND', 'OPEN', op1?.id || null);
    insertLane.run('L3', 'Lane 3 - Cash & UPI', 'CASH', 'NORTHBOUND', 'OPEN', op2?.id || null);
    insertLane.run('L4', 'Lane 4 - FASTag Express', 'FASTAG', 'SOUTHBOUND', 'OPEN', op2?.id || null);
    insertLane.run('L5', 'Lane 5 - Heavy Commercial', 'HYBRID', 'SOUTHBOUND', 'OPEN', op1?.id || null);
    insertLane.run('L6', 'Lane 6 - VIP / Emergency', 'VIP', 'SOUTHBOUND', 'MAINTENANCE', null);
    logger.info('Seeded 6 toll lanes');
  }

  const existingRates = db.prepare('SELECT COUNT(*) AS cnt FROM toll_rates').get().cnt;
  if (existingRates === 0) {
    const admin = db.prepare("SELECT id FROM users WHERE role = 'ADMIN' LIMIT 1").get();
    const today = getTodayIstDate();
    const insertRate = db.prepare(`
      INSERT INTO toll_rates (vehicle_type, journey_type, amount_paise, effective_date, is_active, notes, created_by)
      VALUES (?, ?, ?, ?, 1, ?, ?)
    `);

    const defaultRates = [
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
    for (const [vType, jType, paise, note] of defaultRates) {
      insertRate.run(vType, jType, paise, today, note, admin?.id || null);
    }
    logger.info('Seeded default toll rates');
  }

  const existingVehicles = db.prepare('SELECT COUNT(*) AS cnt FROM vehicles').get().cnt;
  if (existingVehicles === 0) {
    const insertVehicle = db.prepare(`
      INSERT INTO vehicles (
        registration_number, vehicle_type, owner_name, owner_phone, vehicle_model, state_code,
        fastag_id, fastag_balance_paise, low_balance_threshold_paise, fastag_status, status
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
    `);

    const demoVehicles = [
      ['WB02AB1234', 'CAR_JEEP_VAN', 'Arjun Chatterjee', '+91-9831100112', 'Hyundai Creta', 'WB', 'FTAG-WB-900101', 125000, 'ACTIVE', 'ACTIVE'],
      ['WB06CD4567', 'BUS', 'Bengal State Transport', '+91-9831100223', 'Volvo 9400', 'WB', 'FTAG-WB-900102', 450000, 'ACTIVE', 'ACTIVE'],
      ['MH12DE7890', 'TRUCK', 'Shree Logistics Pvt Ltd', '+91-9822001144', 'Tata Prima 4028', 'MH', 'FTAG-MH-900103', 320000, 'ACTIVE', 'ACTIVE'],
      ['DL01EF2345', 'CAR_JEEP_VAN', 'Neha Kapoor', '+91-9811002233', 'Maruti Brezza', 'DL', 'FTAG-DL-900104', 5000, 'ACTIVE', 'ACTIVE'], // Low balance for insufficient balance demo!
      ['KA03GH6789', 'LCV', 'FreshKart Fleet', '+91-9845003344', 'Ashok Leyland Dost', 'KA', 'FTAG-KA-900105', 85000, 'ACTIVE', 'ACTIVE'],
      ['WB10JK9999', 'TRUCK', 'Unverified Freight', '+91-9831109999', 'Eicher Pro 6028', 'WB', 'FTAG-WB-900106', 200000, 'BLOCKED', 'BLOCKED'], // Blocked vehicle for SRS alert demo!
      ['TN09LM3456', 'MULTI_AXLE', 'Southern Heavy Haulers', '+91-9840005566', 'BharatBenz 5528TT', 'TN', 'FTAG-TN-900107', 650000, 'ACTIVE', 'ACTIVE'],
      ['UP32NP7788', 'THREE_AXLE', 'Ganga Cargo Carriers', '+91-9839006677', 'Tata Signa 2823', 'UP', 'FTAG-UP-900108', 190000, 'ACTIVE', 'ACTIVE'],
      ['WB14PQ4321', 'CAR_JEEP_VAN', 'Sourav Sen', '+91-9830055443', 'Tata Nexon EV', 'WB', null, 0, 'UNLINKED', 'ACTIVE'],
    ];

    for (const v of demoVehicles) {
      insertVehicle.run(...v);
    }
    logger.info('Seeded demo vehicles');
  }

  const existingTx = db.prepare('SELECT COUNT(*) AS cnt FROM toll_transactions').get().cnt;
  if (existingTx === 0) {
    const op1 = db.prepare("SELECT id FROM users WHERE username = 'operator1'").get();
    const lanes = db.prepare('SELECT id FROM toll_lanes ORDER BY id').all();
    const vehicles = db.prepare("SELECT * FROM vehicles WHERE status = 'ACTIVE'").all();
    const rates = db.prepare("SELECT * FROM toll_rates WHERE is_active = 1").all();

    const rateMap = new Map();
    for (const r of rates) {
      rateMap.set(`${r.vehicle_type}_${r.journey_type}`, r);
    }

    const insertTx = db.prepare(`
      INSERT INTO toll_transactions (
        transaction_uid, receipt_number, lane_id, vehicle_id, rate_id, operator_id,
        registration_number, vehicle_type, journey_type, base_amount_paise, discount_paise,
        final_amount_paise, payment_mode, payment_status, is_simulated, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'SUCCESS', 0, datetime('now', ?))
    `);

    const seedSamples = [
      { idx: 0, laneIdx: 0, jType: 'SINGLE', mode: 'FASTAG', offset: '-180 minutes' },
      { idx: 1, laneIdx: 1, jType: 'RETURN', mode: 'FASTAG', offset: '-150 minutes' },
      { idx: 2, laneIdx: 4, jType: 'SINGLE', mode: 'FASTAG', offset: '-120 minutes' },
      { idx: 4, laneIdx: 2, jType: 'SINGLE', mode: 'CASH', offset: '-95 minutes' },
      { idx: 6, laneIdx: 3, jType: 'SINGLE', mode: 'FASTAG', offset: '-65 minutes' },
      { idx: 7, laneIdx: 1, jType: 'RETURN', mode: 'UPI', offset: '-40 minutes' },
      { idx: 8, laneIdx: 2, jType: 'SINGLE', mode: 'CASH', offset: '-20 minutes' },
    ];

    seedSamples.forEach((item, i) => {
      const v = vehicles[item.idx % vehicles.length];
      const l = lanes[item.laneIdx % lanes.length];
      const r = rateMap.get(`${v.vehicle_type}_${item.jType}`);
      if (!v || !l || !r) return;
      const uid = `TXN-SEED-00${i + 1}`;
      const rcpt = `RCP-SEED-00${i + 1}`;
      insertTx.run(
        uid,
        rcpt,
        l.id,
        v.id,
        r.id,
        op1?.id || null,
        v.registration_number,
        v.vehicle_type,
        item.jType,
        r.amount_paise,
        r.amount_paise,
        item.mode,
        item.offset
      );
    });
    logger.info('Seeded initial historical toll transactions');
  }
}

module.exports = { seedDatabase };
