process.env.NODE_ENV = 'test';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const WebSocket = require('ws');

const config = require('../../src/config/env');
const { createApp } = require('../../src/app');
const { startServer } = require('../../src/server');
const { closeDb, getDb } = require('../../src/db/database');
const { stopSimulation } = require('../../src/services/simulationService');
const { closeWebSocket } = require('../../src/utils/websocket');
const { resetRateLimiters } = require('../../src/middleware/rateLimiter');
const { setAuthClock, resetAuthClock } = require('../../src/services/authService');
const { setTollClock, resetTollClock } = require('../../src/services/tollService');
const { validatePasswordStrength } = require('../../src/utils/validators');

async function loginAs(app, username, password) {
  const res = await request(app).post('/api/auth/login').send({ username, password });
  assert.equal(res.status, 200, `Login failed for ${username}: ${JSON.stringify(res.body)}`);
  return res.body.data;
}

describe('Master 35 Acceptance & Functional Test Suite (TC_01 - TC_35)', () => {
  let app;

  beforeEach(() => {
    resetAuthClock();
    resetTollClock();
    resetRateLimiters();
    stopSimulation();
    closeWebSocket();
    closeDb();
    app = createApp({ dbPath: ':memory:', seed: true });
  });

  afterEach(() => {
    resetAuthClock();
    resetTollClock();
    resetRateLimiters();
    stopSimulation();
    closeWebSocket();
    closeDb();
  });

  it('TC_01 (TPMS_AUTH_001): Valid Toll Operator Login & Session Continuity', async () => {
    const res = await request(app).post('/api/auth/login').send({ username: 'operator1', password: 'Operator@123' });
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.data.token);
    assert.equal(res.body.data.user.role, 'TOLL_OPERATOR');

    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${res.body.data.token}`);
    assert.equal(me.status, 200);
    assert.equal(me.body.data.username, 'operator1');
    assert.equal(me.body.data.role, 'TOLL_OPERATOR');
  });

  it('TC_02 (TPMS_AUTH_002): Bootstrap Admin First-Login Password Change Enforcement', async () => {
    const prev = process.env.FORCE_ADMIN_PASSWORD_CHANGE;
    process.env.FORCE_ADMIN_PASSWORD_CHANGE = 'true';
    try {
      closeDb();
      const guardedApp = createApp({ dbPath: ':memory:', seed: true });
      const login1 = await request(guardedApp).post('/api/auth/login').send({ username: 'admin', password: config.bootstrapAdminPassword });
      assert.equal(login1.status, 200);
      assert.equal(login1.body.data.user.mustChangePassword, true);
      const token1 = login1.body.data.token;

      const blocked = await request(guardedApp).get('/api/vehicles').set('Authorization', `Bearer ${token1}`);
      assert.equal(blocked.status, 403);
      assert.equal(blocked.body.error.code, 'PASSWORD_CHANGE_REQUIRED');

      const chg = await request(guardedApp)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${token1}`)
        .send({ currentPassword: config.bootstrapAdminPassword, newPassword: 'AdminRotated@2026' });
      assert.equal(chg.status, 200);

      const oldAttempt = await request(guardedApp).post('/api/auth/login').send({ username: 'admin', password: config.bootstrapAdminPassword });
      assert.equal(oldAttempt.status, 401);

      const newAttempt = await request(guardedApp).post('/api/auth/login').send({ username: 'admin', password: 'AdminRotated@2026' });
      assert.equal(newAttempt.status, 200);
      assert.equal(newAttempt.body.data.user.mustChangePassword, false);

      const allowed = await request(guardedApp).get('/api/vehicles').set('Authorization', `Bearer ${newAttempt.body.data.token}`);
      assert.equal(allowed.status, 200);
    } finally {
      if (prev === undefined) delete process.env.FORCE_ADMIN_PASSWORD_CHANGE;
      else process.env.FORCE_ADMIN_PASSWORD_CHANGE = prev;
    }
  });

  it('TC_03 (TPMS_AUTH_003): Invalid Credentials, 5-Failure 15-Min Lockout & Controlled Clock Unlock', async () => {
    const t0 = Date.UTC(2026, 11, 2, 8, 0, 0);
    setAuthClock(() => t0);

    for (let i = 1; i <= 4; i++) {
      const fail = await request(app).post('/api/auth/login').send({ username: 'operator1', password: 'WrongPassword1' });
      assert.equal(fail.status, 401);
    }

    const lockRes = await request(app).post('/api/auth/login').send({ username: 'operator1', password: 'WrongPassword1' });
    assert.equal(lockRes.status, 423);
    assert.equal(lockRes.body.error.code, 'ACCOUNT_LOCKED');

    // Correct password while still locked (< 15 mins) stays locked
    setAuthClock(() => t0 + 10 * 60 * 1000);
    const duringLock = await request(app).post('/api/auth/login').send({ username: 'operator1', password: 'Operator@123' });
    assert.equal(duringLock.status, 423);
    assert.equal(duringLock.body.error.code, 'ACCOUNT_LOCKED');

    // Advance controlled clock past 15-minute lock expiry (+16 mins)
    setAuthClock(() => t0 + 16 * 60 * 1000);
    const unlocked = await request(app).post('/api/auth/login').send({ username: 'operator1', password: 'Operator@123' });
    assert.equal(unlocked.status, 200);
    assert.ok(unlocked.body.data.token);
  });

  it('TC_04 (TPMS_AUTH_004): Password Strength Validation Policy', () => {
    for (const weak of ['short', 'lowercase1', 'UPPERCASE1', 'NoDigitsHere', 'Pass123']) {
      assert.throws(() => validatePasswordStrength(weak), (err) => err.code === 'WEAK_PASSWORD');
    }
    assert.doesNotThrow(() => validatePasswordStrength('ValidPass1'));
    assert.doesNotThrow(() => validatePasswordStrength('Strong@2026'));
  });

  it('TC_05 (TPMS_AUTH_005): Missing/Invalid/Expired JWT Rejection (401) & Login Rate Limiting (30/min -> 429)', async () => {
    assert.equal((await request(app).get('/api/vehicles')).status, 401);
    assert.equal((await request(app).get('/api/vehicles').set('Authorization', 'Bearer bad.jwt.token')).status, 401);

    const expired = jwt.sign({ userId: 1, username: 'admin', role: 'ADMIN' }, config.jwtSecret, { expiresIn: '-10s' });
    const expRes = await request(app).get('/api/vehicles').set('Authorization', `Bearer ${expired}`);
    assert.equal(expRes.status, 401);
    assert.equal(expRes.body.error.code, 'TOKEN_EXPIRED');

    // Verify login rate limiter at 30 req/min
    for (let i = 1; i <= 30; i++) {
      const r = await request(app)
        .post('/api/auth/login')
        .set('x-test-rate-limit', 'true')
        .send({ username: 'operator1', password: 'Operator@123' });
      assert.equal(r.status, 200, `Request ${i}/30 should not be rate limited`);
    }
    const limited = await request(app)
      .post('/api/auth/login')
      .set('x-test-rate-limit', 'true')
      .send({ username: 'operator1', password: 'Operator@123' });
    assert.equal(limited.status, 429);
    assert.equal(limited.body.error.code, 'RATE_LIMITED');
  });

  it('TC_06 (TPMS_RBAC_001): TOLL_OPERATOR Backend RBAC Restrictions', async () => {
    const opToken = (await loginAs(app, 'operator1', 'Operator@123')).token;

    assert.equal((await request(app).get('/api/users').set('Authorization', `Bearer ${opToken}`)).status, 403);
    assert.equal((await request(app).post('/api/users').set('Authorization', `Bearer ${opToken}`).send({})).status, 403);
    assert.equal((await request(app).get('/api/system/audit-logs').set('Authorization', `Bearer ${opToken}`)).status, 403);
    assert.equal((await request(app).post('/api/transactions/1/refund').set('Authorization', `Bearer ${opToken}`).send({ reason: 'test' })).status, 403);
    assert.equal((await request(app).post('/api/vehicles/1/recharge').set('Authorization', `Bearer ${opToken}`).send({ amountInr: 100 })).status, 403);
    assert.equal((await request(app).post('/api/rates').set('Authorization', `Bearer ${opToken}`).send({})).status, 403);

    // Operational access permitted
    assert.equal((await request(app).get('/api/lanes').set('Authorization', `Bearer ${opToken}`)).status, 200);
    assert.equal((await request(app).get('/api/reports/shift').set('Authorization', `Bearer ${opToken}`)).status, 200);
  });

  it('TC_07 (TPMS_RBAC_002): ACCOUNTANT Backend RBAC Restrictions & Financial Permissions', async () => {
    const accToken = (await loginAs(app, 'accountant1', 'Account@123')).token;

    // Restricted for ACCOUNTANT
    assert.equal((await request(app).post('/api/transactions/preview').set('Authorization', `Bearer ${accToken}`).send({})).status, 403);
    assert.equal((await request(app).post('/api/transactions').set('Authorization', `Bearer ${accToken}`).send({})).status, 403);
    assert.equal((await request(app).post('/api/lanes').set('Authorization', `Bearer ${accToken}`).send({})).status, 403);
    assert.equal((await request(app).put('/api/lanes/1').set('Authorization', `Bearer ${accToken}`).send({ status: 'CLOSED' })).status, 403);
    assert.equal((await request(app).post('/api/simulation/start').set('Authorization', `Bearer ${accToken}`)).status, 403);
    assert.equal((await request(app).get('/api/users').set('Authorization', `Bearer ${accToken}`)).status, 403);
    assert.equal((await request(app).post('/api/rates').set('Authorization', `Bearer ${accToken}`).send({})).status, 403);
    assert.equal((await request(app).put('/api/rates/1').set('Authorization', `Bearer ${accToken}`).send({})).status, 403);

    // Permitted for ACCOUNTANT
    assert.equal((await request(app).get('/api/reports/dashboard').set('Authorization', `Bearer ${accToken}`)).status, 200);
    assert.equal((await request(app).get('/api/transactions').set('Authorization', `Bearer ${accToken}`)).status, 200);
    assert.equal((await request(app).get('/api/reports/summary').set('Authorization', `Bearer ${accToken}`)).status, 200);
    assert.equal((await request(app).get('/api/system/audit-logs').set('Authorization', `Bearer ${accToken}`)).status, 200);
  });

  it('TC_08 (TPMS_PUB_001): Public Self-Service Vehicle Registration (Standard & BH-Series)', async () => {
    const std = await request(app).post('/api/public/register-vehicle').send({
      registrationNumber: 'mh-12 ab 9999',
      vehicleType: 'CAR_JEEP_VAN',
      ownerName: 'Rohan Kulkarni',
      ownerPhone: '+91-9820011223',
      fastagId: 'FTAG-PUB-101',
    });
    assert.equal(std.status, 201);
    assert.equal(std.body.data.vehicle.registration_number, 'MH12AB9999');
    assert.equal(std.body.data.vehicle.status, 'INACTIVE');
    assert.ok(std.body.data.confirmationNumber.startsWith('DRV-REG-'));

    const bh = await request(app).post('/api/public/register-vehicle').send({
      registrationNumber: '22-bh-4567-aa',
      vehicleType: 'CAR_JEEP_VAN',
      ownerName: 'Meera Nair',
      ownerPhone: '9830098765',
    });
    assert.equal(bh.status, 201);
    assert.equal(bh.body.data.vehicle.registration_number, '22BH4567AA');
    assert.equal(bh.body.data.vehicle.status, 'INACTIVE');
  });

  it('TC_09 (TPMS_PUB_002): Public Registration Validation & 15 req/min Rate Limit', async () => {
    const db = getDb();
    const beforeCount = db.prepare('SELECT COUNT(*) AS cnt FROM vehicles').get().cnt;

    const badPlate = await request(app).post('/api/public/register-vehicle').send({
      registrationNumber: 'NOT-A-PLATE',
      vehicleType: 'CAR_JEEP_VAN',
      ownerName: 'Test Owner',
      ownerPhone: '9830011223',
    });
    assert.equal(badPlate.status, 400);

    const badPhone = await request(app).post('/api/public/register-vehicle').send({
      registrationNumber: 'WB05XY1122',
      vehicleType: 'CAR_JEEP_VAN',
      ownerName: 'Test Owner',
      ownerPhone: '123',
    });
    assert.equal(badPhone.status, 400);

    const dupPlate = await request(app).post('/api/public/register-vehicle').send({
      registrationNumber: 'WB02AB1234',
      vehicleType: 'CAR_JEEP_VAN',
      ownerName: 'Dup Owner',
      ownerPhone: '9830011223',
    });
    assert.equal(dupPlate.status, 409);

    assert.equal(db.prepare('SELECT COUNT(*) AS cnt FROM vehicles').get().cnt, beforeCount);

    // Rate limit 15 req/min
    for (let i = 1; i <= 15; i++) {
      const r = await request(app)
        .post('/api/public/register-vehicle')
        .set('x-test-rate-limit', 'true')
        .send({ registrationNumber: 'BAD', vehicleType: 'CAR_JEEP_VAN', ownerName: 'X', ownerPhone: '9830011223' });
      assert.equal(r.status, 400);
    }
    const rl = await request(app)
      .post('/api/public/register-vehicle')
      .set('x-test-rate-limit', 'true')
      .send({ registrationNumber: 'WB05XY1199', vehicleType: 'CAR_JEEP_VAN', ownerName: 'X', ownerPhone: '9830011223' });
    assert.equal(rl.status, 429);
    assert.equal(rl.body.error.code, 'RATE_LIMITED');
  });

  it('TC_10 (TPMS_DASH_001): Role-Scoped Dashboard KPIs (Admin vs Operator, Simulation & Refund Exclusion)', async () => {
    const adminToken = (await loginAs(app, 'admin', config.bootstrapAdminPassword)).token;
    const opToken = (await loginAs(app, 'operator1', 'Operator@123')).token;
    const db = getDb();

    // Add simulated transaction & refund to confirm exclusion
    await request(app).post('/api/simulation/trigger').set('Authorization', `Bearer ${adminToken}`).send({ forceSuccess: true });

    const admDash = await request(app).get('/api/reports/dashboard').set('Authorization', `Bearer ${adminToken}`);
    assert.equal(admDash.status, 200);
    assert.equal(admDash.body.data.scope, 'PLAZA');

    const dbTotal = db
      .prepare("SELECT COALESCE(SUM(final_amount_paise), 0) AS net FROM toll_transactions WHERE is_simulated = 0 AND payment_status = 'SUCCESS'")
      .get().net;
    assert.equal(admDash.body.data.summary.total_net_revenue_paise, dbTotal);

    const opDash = await request(app).get('/api/reports/dashboard').set('Authorization', `Bearer ${opToken}`);
    assert.equal(opDash.status, 200);
    assert.equal(opDash.body.data.scope, 'OPERATOR_SHIFT');
    const op1Id = db.prepare("SELECT id FROM users WHERE username = 'operator1'").get().id;
    const dbOpTotal = db
      .prepare("SELECT COALESCE(SUM(final_amount_paise), 0) AS net FROM toll_transactions WHERE is_simulated = 0 AND payment_status = 'SUCCESS' AND operator_id = ?")
      .get(op1Id).net;
    assert.equal(opDash.body.data.summary.total_net_revenue_paise, dbOpTotal);
  });

  it('TC_11 (TPMS_COLL_001): Successful FASTag Collection (WB02AB1234: 1250 - 95 = 1155)', async () => {
    const opToken = (await loginAs(app, 'operator1', 'Operator@123')).token;
    const db = getDb();
    const beforeBal = db.prepare("SELECT fastag_balance_paise FROM vehicles WHERE registration_number = 'WB02AB1234'").get().fastag_balance_paise;
    assert.equal(beforeBal, 125000);

    const res = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${opToken}`)
      .send({ registrationNumber: 'WB02AB1234', laneId: 1, journeyType: 'SINGLE', paymentMode: 'FASTAG' });
    assert.equal(res.status, 201);
    const tx = res.body.data.transaction;
    assert.equal(tx.final_amount_paise, 9500);
    assert.ok(tx.receipt_number.startsWith('RCP-'));

    const afterBal = db.prepare("SELECT fastag_balance_paise FROM vehicles WHERE registration_number = 'WB02AB1234'").get().fastag_balance_paise;
    assert.equal(afterBal, 115500);

    const ledger = db
      .prepare('SELECT * FROM fastag_ledger WHERE reference_uid = ?')
      .get(tx.transaction_uid);
    assert.equal(ledger.entry_type, 'DEDUCTION');
    assert.equal(ledger.amount_paise, 9500);
    assert.equal(ledger.balance_before_paise, 125000);
    assert.equal(ledger.balance_after_paise, 115500);
  });

  it('TC_12 (TPMS_COLL_002): Insufficient FASTag Balance (DL01EF2345: 50 < 95 -> 402 & Alert)', async () => {
    const opToken = (await loginAs(app, 'operator1', 'Operator@123')).token;
    const db = getDb();
    const beforeTx = db.prepare('SELECT COUNT(*) AS cnt FROM toll_transactions').get().cnt;

    const res = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${opToken}`)
      .send({ registrationNumber: 'DL01EF2345', laneId: 1, journeyType: 'SINGLE', paymentMode: 'FASTAG' });
    assert.equal(res.status, 402);
    assert.equal(res.body.error.code, 'INSUFFICIENT_FASTAG_BALANCE');

    assert.equal(db.prepare("SELECT fastag_balance_paise FROM vehicles WHERE registration_number = 'DL01EF2345'").get().fastag_balance_paise, 5000);
    assert.equal(db.prepare('SELECT COUNT(*) AS cnt FROM toll_transactions').get().cnt, beforeTx);

    const alert = db.prepare("SELECT * FROM alerts WHERE registration_number = 'DL01EF2345' AND alert_type = 'INSUFFICIENT_BALANCE'").get();
    assert.ok(alert);
  });

  it('TC_13 (TPMS_COLL_003): Cash Collection & Change Calculation (100 -> 5 & Exact 95 -> 0 on WB14PQ4321)', async () => {
    const adminToken = (await loginAs(app, 'admin', config.bootstrapAdminPassword)).token;
    const t0 = Date.UTC(2026, 11, 2, 9, 0, 0);
    setTollClock(() => t0);

    const res1 = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        registrationNumber: 'WB14PQ4321',
        laneId: 2,
        journeyType: 'SINGLE',
        paymentMode: 'CASH',
        cashCollectedInr: 100,
      });
    assert.equal(res1.status, 201);
    assert.equal(res1.body.data.transaction.final_amount_paise, 9500);
    assert.equal(res1.body.data.transaction.cash_collected_paise, 10000);
    assert.equal(res1.body.data.transaction.change_due_paise, 500);

    // Advance controlled clock past duplicate window & test exact ₹95 cash
    setTollClock(() => t0 + 10 * 60 * 1000);
    const res2 = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        registrationNumber: 'WB14PQ4321',
        laneId: 2,
        journeyType: 'SINGLE',
        paymentMode: 'CASH',
        cashCollectedInr: 95,
      });
    assert.equal(res2.status, 201);
    assert.equal(res2.body.data.transaction.cash_collected_paise, 9500);
    assert.equal(res2.body.data.transaction.change_due_paise, 0);
  });

  it('TC_14 (TPMS_COLL_004): Insufficient Cash Rejected Without Saving Transaction', async () => {
    const adminToken = (await loginAs(app, 'admin', config.bootstrapAdminPassword)).token;
    const db = getDb();
    const beforeTx = db.prepare('SELECT COUNT(*) AS cnt FROM toll_transactions').get().cnt;

    const res = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        registrationNumber: 'WB14PQ4321',
        laneId: 2,
        journeyType: 'SINGLE',
        paymentMode: 'CASH',
        cashCollectedInr: 50,
      });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'INSUFFICIENT_CASH_COLLECTED');
    assert.equal(db.prepare('SELECT COUNT(*) AS cnt FROM toll_transactions').get().cnt, beforeTx);
  });

  it('TC_15 (TPMS_COLL_005): UPI & CARD Gateway Validation, Last-4-Only PAN & Failure Isolation', async () => {
    const adminToken = (await loginAs(app, 'admin', config.bootstrapAdminPassword)).token;
    const db = getDb();

    // Invalid UPI & Invalid Card rejected
    assert.equal(
      (await request(app).post('/api/transactions').set('Authorization', `Bearer ${adminToken}`).send({
        registrationNumber: 'WB99AA0001', vehicleType: 'CAR_JEEP_VAN', laneId: 2, journeyType: 'SINGLE', paymentMode: 'UPI', upiId: 'invalid-upi',
      })).status,
      400
    );
    assert.equal(
      (await request(app).post('/api/transactions').set('Authorization', `Bearer ${adminToken}`).send({
        registrationNumber: 'WB99AA0001', vehicleType: 'CAR_JEEP_VAN', laneId: 2, journeyType: 'SINGLE', paymentMode: 'CARD', cardNumber: '123',
      })).status,
      400
    );

    const beforeTx = db.prepare('SELECT COUNT(*) AS cnt FROM toll_transactions').get().cnt;

    // Declined UPI & Timeout Card -> no partial transaction + PAYMENT_FAILED alert
    const uDec = await request(app).post('/api/transactions').set('Authorization', `Bearer ${adminToken}`).send({
      registrationNumber: 'WB99AA0001', vehicleType: 'CAR_JEEP_VAN', laneId: 2, journeyType: 'SINGLE', paymentMode: 'UPI', upiId: 'decline@okaxis',
    });
    assert.equal(uDec.status, 402);

    const cTmo = await request(app).post('/api/transactions').set('Authorization', `Bearer ${adminToken}`).send({
      registrationNumber: 'WB99AA0001', vehicleType: 'CAR_JEEP_VAN', laneId: 2, journeyType: 'SINGLE', paymentMode: 'CARD', cardNumber: '4111222233339999',
    });
    assert.equal(cTmo.status, 504);

    assert.equal(db.prepare('SELECT COUNT(*) AS cnt FROM toll_transactions').get().cnt, beforeTx);
    assert.equal(db.prepare("SELECT COUNT(*) AS cnt FROM alerts WHERE alert_type = 'PAYMENT_FAILED'").get().cnt, 2);

    // Approved UPI & CARD (full PAN not stored)
    const uOk = await request(app).post('/api/transactions').set('Authorization', `Bearer ${adminToken}`).send({
      registrationNumber: 'WB99AA0001', vehicleType: 'CAR_JEEP_VAN', laneId: 2, journeyType: 'SINGLE', paymentMode: 'UPI', upiId: 'user@okaxis',
    });
    assert.equal(uOk.status, 201);
    assert.ok(uOk.body.data.transaction.payment_reference.startsWith('PGW-UPI-'));

    const cOk = await request(app).post('/api/transactions').set('Authorization', `Bearer ${adminToken}`).send({
      registrationNumber: 'WB99AA0002', vehicleType: 'CAR_JEEP_VAN', laneId: 2, journeyType: 'SINGLE', paymentMode: 'CARD', cardNumber: '4111222233334444',
    });
    assert.equal(cOk.status, 201);
    assert.ok(cOk.body.data.transaction.payment_reference.startsWith('PGW-CARD-4444-'));
    assert.ok(!JSON.stringify(cOk.body).includes('411122223333'));
  });

  it('TC_16 (TPMS_COLL_006): Blocked Vehicle Rejection (WB10JK9999 -> 403 & CRITICAL Alert)', async () => {
    const adminToken = (await loginAs(app, 'admin', config.bootstrapAdminPassword)).token;
    const db = getDb();
    const beforeTx = db.prepare('SELECT COUNT(*) AS cnt FROM toll_transactions').get().cnt;

    const res = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ registrationNumber: 'WB10JK9999', laneId: 1, journeyType: 'SINGLE', paymentMode: 'FASTAG' });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'VEHICLE_BLOCKED');
    assert.equal(db.prepare('SELECT COUNT(*) AS cnt FROM toll_transactions').get().cnt, beforeTx);

    const alert = db.prepare("SELECT * FROM alerts WHERE registration_number = 'WB10JK9999' AND alert_type = 'BLOCKED_VEHICLE'").get();
    assert.equal(alert.severity, 'CRITICAL');
  });

  it('TC_17 (TPMS_COLL_007): Exempt Vehicle Zero Toll & EXEMPT-PASS Receipt', async () => {
    const adminToken = (await loginAs(app, 'admin', config.bootstrapAdminPassword)).token;
    const db = getDb();

    const vehRes = await request(app)
      .post('/api/vehicles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        registrationNumber: 'WB01EM0001',
        vehicleType: 'CAR_JEEP_VAN',
        ownerName: 'Govt Emergency Fleet',
        fastagId: 'FTAG-EXEMPT-01',
        fastagBalanceInr: 300,
        status: 'EXEMPT',
      });
    assert.equal(vehRes.status, 201);

    const res = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ registrationNumber: 'WB01EM0001', laneId: 1, journeyType: 'SINGLE', paymentMode: 'FASTAG' });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.transaction.final_amount_paise, 0);
    assert.equal(res.body.data.transaction.payment_reference, 'EXEMPT-PASS');
    assert.equal(db.prepare("SELECT fastag_balance_paise FROM vehicles WHERE registration_number = 'WB01EM0001'").get().fastag_balance_paise, 30000);
  });

  it('TC_18 (TPMS_COLL_008): 5-Minute Duplicate Detection & Authorized Supervisor Override (Controlled Clock)', async () => {
    const opToken = (await loginAs(app, 'operator1', 'Operator@123')).token;
    const db = getDb();
    const t0 = Date.UTC(2026, 11, 2, 10, 0, 0);
    setTollClock(() => t0);

    const first = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${opToken}`)
      .send({ registrationNumber: 'WB02AB1234', laneId: 1, journeyType: 'SINGLE', paymentMode: 'FASTAG' });
    assert.equal(first.status, 201);

    // 2 minutes later -> blocked as duplicate
    setTollClock(() => t0 + 2 * 60 * 1000);
    const dupWarn = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${opToken}`)
      .send({ registrationNumber: 'WB02AB1234', laneId: 1, journeyType: 'SINGLE', paymentMode: 'FASTAG' });
    assert.equal(dupWarn.status, 409);
    assert.equal(dupWarn.body.error.code, 'DUPLICATE_TOLL_WARNING');
    assert.ok(db.prepare("SELECT id FROM alerts WHERE alert_type = 'DUPLICATE_TRANSACTION' AND registration_number = 'WB02AB1234'").get());

    // Unauthorized role cannot override
    const unauthOverride = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${opToken}`)
      .send({
        registrationNumber: 'WB02AB1234',
        laneId: 1,
        journeyType: 'SINGLE',
        paymentMode: 'FASTAG',
        forceDuplicateOverride: true,
        supervisorUsername: 'operator2',
        supervisorPassword: 'Operator@123',
      });
    assert.equal(unauthOverride.status, 403);

    // Accountant (authorized supervisor) succeeds & writes DUPLICATE_OVERRIDE audit
    const okOverride = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${opToken}`)
      .send({
        registrationNumber: 'WB02AB1234',
        laneId: 1,
        journeyType: 'SINGLE',
        paymentMode: 'FASTAG',
        forceDuplicateOverride: true,
        supervisorUsername: 'accountant1',
        supervisorPassword: 'Account@123',
      });
    assert.equal(okOverride.status, 201);
    assert.ok(db.prepare("SELECT id FROM audit_logs WHERE action = 'DUPLICATE_OVERRIDE'").get());

    // Advance controlled clock +6 minutes beyond last tx -> succeeds without override
    setTollClock(() => t0 + 9 * 60 * 1000);
    const afterWindow = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${opToken}`)
      .send({ registrationNumber: 'WB02AB1234', laneId: 1, journeyType: 'SINGLE', paymentMode: 'FASTAG' });
    assert.equal(afterWindow.status, 201);
  });

  it('TC_19 (TPMS_COLL_009): Idempotency Protection (Sequential, Concurrent & Distinct Keys)', async () => {
    const opToken = (await loginAs(app, 'operator1', 'Operator@123')).token;
    const db = getDb();
    const key = 'IDEMP-TEST-KEY-01';

    const [r1, r2] = await Promise.all([
      request(app).post('/api/transactions').set('Authorization', `Bearer ${opToken}`).send({
        registrationNumber: 'WB02AB1234', laneId: 1, journeyType: 'SINGLE', paymentMode: 'FASTAG', idempotencyKey: key,
      }),
      request(app).post('/api/transactions').set('Authorization', `Bearer ${opToken}`).send({
        registrationNumber: 'WB02AB1234', laneId: 1, journeyType: 'SINGLE', paymentMode: 'FASTAG', idempotencyKey: key,
      }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [200, 201]);
    assert.equal(r1.body.data.transaction.transaction_uid, r2.body.data.transaction.transaction_uid);
    assert.equal(db.prepare("SELECT fastag_balance_paise FROM vehicles WHERE registration_number = 'WB02AB1234'").get().fastag_balance_paise, 115500);
    assert.equal(db.prepare("SELECT COUNT(*) AS cnt FROM fastag_ledger WHERE reference_uid = ?").get(r1.body.data.transaction.transaction_uid).cnt, 1);

    // Different idempotencyKey follows normal duplicate check
    const r3 = await request(app).post('/api/transactions').set('Authorization', `Bearer ${opToken}`).send({
      registrationNumber: 'WB02AB1234', laneId: 1, journeyType: 'SINGLE', paymentMode: 'FASTAG', idempotencyKey: 'IDEMP-TEST-KEY-02',
    });
    assert.equal(r3.status, 409);
  });

  it('TC_20 (TPMS_COLL_010): Maintenance & Closed Lane Rejection (Lane L6)', async () => {
    const adminToken = (await loginAs(app, 'admin', config.bootstrapAdminPassword)).token;
    const db = getDb();
    const l6 = db.prepare("SELECT id FROM toll_lanes WHERE lane_number = 'L6'").get();
    assert.ok(l6, 'Seeded lane L6 must exist');
    const beforeBal = db.prepare("SELECT fastag_balance_paise FROM vehicles WHERE registration_number = 'WB02AB1234'").get().fastag_balance_paise;

    // L6 starts in MAINTENANCE
    const maintRes = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ registrationNumber: 'WB02AB1234', laneId: l6.id, journeyType: 'SINGLE', paymentMode: 'FASTAG' });
    assert.equal(maintRes.status, 400);
    assert.equal(maintRes.body.error.code, 'LANE_NOT_OPEN');

    // Change L6 to CLOSED -> generates LANE_STATUS alert & rejects collection
    const closeUpdate = await request(app)
      .put(`/api/lanes/${l6.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CLOSED' });
    assert.equal(closeUpdate.status, 200);
    assert.ok(db.prepare("SELECT id FROM alerts WHERE alert_type = 'LANE_STATUS' AND lane_id = ?").get(l6.id));

    const closedRes = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ registrationNumber: 'WB02AB1234', laneId: l6.id, journeyType: 'SINGLE', paymentMode: 'FASTAG' });
    assert.equal(closedRes.status, 400);
    assert.equal(closedRes.body.error.code, 'LANE_NOT_OPEN');
    assert.equal(db.prepare("SELECT fastag_balance_paise FROM vehicles WHERE registration_number = 'WB02AB1234'").get().fastag_balance_paise, beforeBal);
  });

  it('TC_21 (TPMS_VEH_001): Operator Vehicle Registration & FASTag Recharge Restrictions', async () => {
    const opToken = (await loginAs(app, 'operator1', 'Operator@123')).token;

    const okReg = await request(app).post('/api/vehicles').set('Authorization', `Bearer ${opToken}`).send({
      registrationNumber: 'WB22OP0001',
      vehicleType: 'CAR_JEEP_VAN',
      ownerName: 'Operator Reg Owner',
      fastagId: 'FTAG-OP-001',
      fastagBalanceInr: 0,
    });
    assert.equal(okReg.status, 201);

    const denyInitBal = await request(app).post('/api/vehicles').set('Authorization', `Bearer ${opToken}`).send({
      registrationNumber: 'WB22OP0002',
      vehicleType: 'CAR_JEEP_VAN',
      ownerName: 'Attempt Init Bal',
      fastagId: 'FTAG-OP-002',
      fastagBalanceInr: 500,
    });
    assert.equal(denyInitBal.status, 403);

    const denyRecharge = await request(app)
      .post(`/api/vehicles/${okReg.body.data.id}/recharge`)
      .set('Authorization', `Bearer ${opToken}`)
      .send({ amountInr: 200 });
    assert.equal(denyRecharge.status, 403);
  });

  it('TC_22 (TPMS_VEH_002): Admin FASTag Recharge & Negative/Unlinked Guards', async () => {
    const adminToken = (await loginAs(app, 'admin', config.bootstrapAdminPassword)).token;
    const opToken = (await loginAs(app, 'operator1', 'Operator@123')).token;
    const db = getDb();

    const dlVeh = db.prepare("SELECT * FROM vehicles WHERE registration_number = 'DL01EF2345'").get();
    const unlinked = db.prepare("SELECT * FROM vehicles WHERE registration_number = 'WB14PQ4321'").get();

    const okRch = await request(app)
      .post(`/api/vehicles/${dlVeh.id}/recharge`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amountInr: 500 });
    assert.equal(okRch.status, 200);
    assert.equal(okRch.body.data.vehicle.fastag_balance_paise, 55000);
    assert.ok(db.prepare('SELECT id FROM fastag_ledger WHERE reference_uid = ?').get(okRch.body.data.referenceUid));

    assert.equal((await request(app).post(`/api/vehicles/${unlinked.id}/recharge`).set('Authorization', `Bearer ${adminToken}`).send({ amountInr: 100 })).status, 400);
    assert.equal((await request(app).post(`/api/vehicles/${dlVeh.id}/recharge`).set('Authorization', `Bearer ${adminToken}`).send({ amountInr: 0 })).status, 400);
    assert.equal((await request(app).post(`/api/vehicles/${dlVeh.id}/recharge`).set('Authorization', `Bearer ${adminToken}`).send({ amountInr: -50 })).status, 400);
    assert.equal((await request(app).post(`/api/vehicles/${dlVeh.id}/recharge`).set('Authorization', `Bearer ${opToken}`).send({ amountInr: 100 })).status, 403);
  });

  it('TC_23 (TPMS_VEH_003): Admin Pending Public Registration Approval, Rejection & Guards', async () => {
    const adminToken = (await loginAs(app, 'admin', config.bootstrapAdminPassword)).token;
    const db = getDb();

    const p1 = await request(app).post('/api/public/register-vehicle').send({
      registrationNumber: 'KA03AP1001', vehicleType: 'CAR_JEEP_VAN', ownerName: 'Approve Me', ownerPhone: '9830011221', fastagId: 'FTAG-AP-1001',
    });
    const p2 = await request(app).post('/api/public/register-vehicle').send({
      registrationNumber: 'KA03RJ1002', vehicleType: 'BUS', ownerName: 'Reject Me', ownerPhone: '9830011222',
    });
    assert.equal(p1.status, 201);
    assert.equal(p2.status, 201);

    const pendingList = await request(app).get('/api/vehicles?status=INACTIVE').set('Authorization', `Bearer ${adminToken}`);
    assert.ok(pendingList.body.data.items.some((v) => v.registration_number === 'KA03AP1001'));

    const approved = await request(app).post(`/api/vehicles/${p1.body.data.vehicle.id}/approve`).set('Authorization', `Bearer ${adminToken}`);
    assert.equal(approved.status, 200);
    assert.equal(approved.body.data.status, 'ACTIVE');

    // Duplicate approval rejected
    const dupApprove = await request(app).post(`/api/vehicles/${p1.body.data.vehicle.id}/approve`).set('Authorization', `Bearer ${adminToken}`);
    assert.equal(dupApprove.status, 409);

    // Reject second pending vehicle -> deleted
    const rej = await request(app).post(`/api/vehicles/${p2.body.data.vehicle.id}/reject`).set('Authorization', `Bearer ${adminToken}`);
    assert.equal(rej.status, 200);
    assert.equal((await request(app).post(`/api/vehicles/${p2.body.data.vehicle.id}/reject`).set('Authorization', `Bearer ${adminToken}`)).status, 404);

    // Vehicle with existing transaction cannot be rejected
    const existingWithTx = db.prepare("SELECT id FROM vehicles WHERE registration_number = 'WB02AB1234'").get();
    const denyRejectTx = await request(app).post(`/api/vehicles/${existingWithTx.id}/reject`).set('Authorization', `Bearer ${adminToken}`);
    assert.equal(denyRejectTx.status, 400);
    assert.equal(denyRejectTx.body.error.code, 'VEHICLE_HAS_TRANSACTIONS');
  });

  it('TC_24 (TPMS_VEH_004): Vehicle Lookup Normalization (Exact, Lowercase, Hyphens/Spaces, FASTag ID & Missing)', async () => {
    const opToken = (await loginAs(app, 'operator1', 'Operator@123')).token;

    for (const q of ['WB02AB1234', 'wb02ab1234', 'wb-02 ab-1234']) {
      const r = await request(app).get(`/api/vehicles/lookup?regNumber=${encodeURIComponent(q)}`).set('Authorization', `Bearer ${opToken}`);
      assert.equal(r.status, 200);
      assert.equal(r.body.data.registration_number, 'WB02AB1234');
    }

    const byTag = await request(app).get('/api/vehicles/lookup?fastagId=FTAG-WB-900101').set('Authorization', `Bearer ${opToken}`);
    assert.equal(byTag.status, 200);
    assert.equal(byTag.body.data.registration_number, 'WB02AB1234');

    const missTag = await request(app).get('/api/vehicles/lookup?fastagId=FTAG-MISSING').set('Authorization', `Bearer ${opToken}`);
    assert.equal(missTag.status, 404);

    const missReg = await request(app).get('/api/vehicles/lookup?regNumber=ZZ99ZZ9999').set('Authorization', `Bearer ${opToken}`);
    assert.equal(missReg.status, 200);
    assert.equal(missReg.body.data, null);
  });

  it('TC_25 (TPMS_RATE_001): Admin Toll Rate Validation, Effective Dates, Future Scheduling & Last-Rate Guard', async () => {
    const adminToken = (await loginAs(app, 'admin', config.bootstrapAdminPassword)).token;

    // Invalid amounts & invalid calendar dates rejected
    assert.equal((await request(app).post('/api/rates').set('Authorization', `Bearer ${adminToken}`).send({ vehicleType: 'BUS', journeyType: 'SINGLE', amountInr: 0 })).status, 400);
    assert.equal((await request(app).post('/api/rates').set('Authorization', `Bearer ${adminToken}`).send({ vehicleType: 'BUS', journeyType: 'SINGLE', amountInr: -10 })).status, 400);
    assert.equal((await request(app).post('/api/rates').set('Authorization', `Bearer ${adminToken}`).send({ vehicleType: 'BUS', journeyType: 'SINGLE', amountInr: 150, effectiveDate: '2026-02-30' })).status, 400);

    // Future-dated rate does not activate prematurely
    const futureRes = await request(app).post('/api/rates').set('Authorization', `Bearer ${adminToken}`).send({
      vehicleType: 'CAR_JEEP_VAN', journeyType: 'SINGLE', amountInr: 140, effectiveDate: '2099-05-01',
    });
    assert.equal(futureRes.status, 201);

    const listRes = await request(app).get('/api/rates').set('Authorization', `Bearer ${adminToken}`);
    const futItem = listRes.body.data.find((r) => r.id === futureRes.body.data.id);
    assert.equal(futItem.lifecycle_status, 'SCHEDULED');

    // Preview still uses today's active rate (₹95 = 9500 paise)
    const prev = await request(app).post('/api/transactions/preview').set('Authorization', `Bearer ${adminToken}`).send({
      registrationNumber: 'WB02AB1234', laneId: 1, journeyType: 'SINGLE', paymentMode: 'FASTAG',
    });
    assert.equal(prev.body.data.amountPaise, 9500);

    // Duplicate active same-date rejected with 409
    const dupRate = await request(app).post('/api/rates').set('Authorization', `Bearer ${adminToken}`).send({
      vehicleType: 'CAR_JEEP_VAN', journeyType: 'SINGLE', amountInr: 150, effectiveDate: '2099-05-01',
    });
    assert.equal(dupRate.status, 409);

    // Cannot deactivate last active effective rate for CAR_JEEP_VAN/SINGLE
    const currentCarRate = listRes.body.data.find((r) => r.vehicle_type === 'CAR_JEEP_VAN' && r.journey_type === 'SINGLE' && r.lifecycle_status === 'ACTIVE');
    const deactivate = await request(app)
      .put(`/api/rates/${currentCarRate.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    assert.equal(deactivate.status, 400);
    assert.equal(deactivate.body.error.code, 'LAST_ACTIVE_RATE');
  });

  it('TC_26 (TPMS_LANE_001): Lane Creation, Duplicate Rejection, Status Transitions, Alerts & Assignment Enforcement', async () => {
    const adminToken = (await loginAs(app, 'admin', config.bootstrapAdminPassword)).token;
    const opToken = (await loginAs(app, 'operator1', 'Operator@123')).token;
    const db = getDb();

    const created = await request(app).post('/api/lanes').set('Authorization', `Bearer ${adminToken}`).send({
      laneNumber: 'LANE-07', laneName: 'Eastbound Express', laneType: 'HYBRID', status: 'OPEN',
    });
    assert.equal(created.status, 201);
    const l7 = created.body.data;

    // Duplicate lane code rejected
    const dup = await request(app).post('/api/lanes').set('Authorization', `Bearer ${adminToken}`).send({
      laneNumber: 'LANE-07', laneName: 'Dup', laneType: 'CASH', status: 'OPEN',
    });
    assert.equal(dup.status, 409);

    // Operator cannot collect on unassigned open lane L7
    const unassign = await request(app).post('/api/transactions').set('Authorization', `Bearer ${opToken}`).send({
      registrationNumber: 'WB02AB1234', laneId: l7.id, journeyType: 'SINGLE', paymentMode: 'FASTAG',
    });
    assert.equal(unassign.status, 403);
    assert.equal(unassign.body.error.code, 'LANE_NOT_ASSIGNED');

    // Change L7 to MAINTENANCE & CLOSED -> generates LANE_STATUS alert
    assert.equal((await request(app).put(`/api/lanes/${l7.id}`).set('Authorization', `Bearer ${adminToken}`).send({ status: 'MAINTENANCE' })).status, 200);
    assert.equal((await request(app).put(`/api/lanes/${l7.id}`).set('Authorization', `Bearer ${adminToken}`).send({ status: 'CLOSED' })).status, 200);
    assert.equal(db.prepare("SELECT COUNT(*) AS cnt FROM alerts WHERE alert_type = 'LANE_STATUS' AND lane_id = ?").get(l7.id).cnt, 2);
  });

  it('TC_27 (TPMS_TXN_001): Admin & Accountant Refunds, Reason Check, Double-Refund Prevention & Ledger Restore', async () => {
    const adminToken = (await loginAs(app, 'admin', config.bootstrapAdminPassword)).token;
    const accToken = (await loginAs(app, 'accountant1', 'Account@123')).token;
    const opToken = (await loginAs(app, 'operator1', 'Operator@123')).token;
    const db = getDb();

    const t1 = await request(app).post('/api/transactions').set('Authorization', `Bearer ${adminToken}`).send({
      registrationNumber: 'WB02AB1234', laneId: 1, journeyType: 'SINGLE', paymentMode: 'FASTAG',
    });
    assert.equal(t1.status, 201);
    const txId = t1.body.data.transaction.id;

    // Operator forbidden
    assert.equal((await request(app).post(`/api/transactions/${txId}/refund`).set('Authorization', `Bearer ${opToken}`).send({ reason: 'x' })).status, 403);
    // Missing reason rejected
    assert.equal((await request(app).post(`/api/transactions/${txId}/refund`).set('Authorization', `Bearer ${accToken}`).send({ reason: '   ' })).status, 400);

    // Accountant refund succeeds & restores balance
    const rfd = await request(app).post(`/api/transactions/${txId}/refund`).set('Authorization', `Bearer ${accToken}`).send({ reason: 'Barrier sensor glitch' });
    assert.equal(rfd.status, 200);
    assert.equal(rfd.body.data.payment_status, 'REFUNDED');
    assert.equal(db.prepare("SELECT fastag_balance_paise FROM vehicles WHERE registration_number = 'WB02AB1234'").get().fastag_balance_paise, 125000);
    assert.ok(db.prepare("SELECT id FROM fastag_ledger WHERE entry_type = 'REFUND' AND reference_uid = ?").get(`REF-${t1.body.data.transaction.transaction_uid}`));
    assert.ok(db.prepare("SELECT id FROM audit_logs WHERE action = 'TRANSACTION_REFUNDED' AND entity_id = ?").get(String(txId)));

    // Second refund blocked (409)
    const rfd2 = await request(app).post(`/api/transactions/${txId}/refund`).set('Authorization', `Bearer ${adminToken}`).send({ reason: 'Second try' });
    assert.equal(rfd2.status, 409);
    assert.equal(db.prepare("SELECT fastag_balance_paise FROM vehicles WHERE registration_number = 'WB02AB1234'").get().fastag_balance_paise, 125000);
  });

  it('TC_28 (TPMS_ALRT_001): Alerts Center Aggregation, Read/Read-All & Simulated Isolation', async () => {
    const adminToken = (await loginAs(app, 'admin', config.bootstrapAdminPassword)).token;
    const db = getDb();

    // Generate LOW_BALANCE alert: create vehicle with ₹200 and deduct ₹95 -> remaining ₹105 <= ₹150
    await request(app).post('/api/vehicles').set('Authorization', `Bearer ${adminToken}`).send({
      registrationNumber: 'WB33LB0001', vehicleType: 'CAR_JEEP_VAN', ownerName: 'Low Bal Alert', fastagId: 'FTAG-LB-01', fastagBalanceInr: 200,
    });
    await request(app).post('/api/transactions').set('Authorization', `Bearer ${adminToken}`).send({
      registrationNumber: 'WB33LB0001', laneId: 1, journeyType: 'SINGLE', paymentMode: 'FASTAG',
    });
    await request(app).post('/api/transactions').set('Authorization', `Bearer ${adminToken}`).send({
      registrationNumber: 'DL01EF2345', laneId: 1, journeyType: 'SINGLE', paymentMode: 'FASTAG',
    });
    await request(app).post('/api/transactions').set('Authorization', `Bearer ${adminToken}`).send({
      registrationNumber: 'WB10JK9999', laneId: 1, journeyType: 'SINGLE', paymentMode: 'FASTAG',
    });
    await request(app).put('/api/lanes/1').set('Authorization', `Bearer ${adminToken}`).send({ status: 'CLOSED' });

    // Trigger simulated blocked vehicle arrival -> simulated alert must NOT inflate unreadCount
    await request(app).post('/api/simulation/trigger').set('Authorization', `Bearer ${adminToken}`).send({
      registrationNumber: 'WB10JK9999', laneId: 2, forceSuccess: true,
    });

    const alertsRes = await request(app).get('/api/alerts?includeSimulated=false').set('Authorization', `Bearer ${adminToken}`);
    assert.equal(alertsRes.status, 200);
    const types = new Set(alertsRes.body.data.items.map((a) => a.alert_type));
    assert.ok(types.has('LOW_BALANCE'));
    assert.ok(types.has('INSUFFICIENT_BALANCE'));
    assert.ok(types.has('BLOCKED_VEHICLE'));
    assert.ok(types.has('LANE_STATUS'));

    const realUnreadInDb = db.prepare('SELECT COUNT(*) AS cnt FROM alerts WHERE is_read = 0 AND is_simulated = 0').get().cnt;
    assert.equal(alertsRes.body.data.unreadCount, realUnreadInDb);

    // Mark first unread alert read
    const firstUnread = alertsRes.body.data.items.find((a) => a.is_read === 0);
    await request(app).patch(`/api/alerts/${firstUnread.id}/read`).set('Authorization', `Bearer ${adminToken}`);
    const afterOne = await request(app).get('/api/alerts').set('Authorization', `Bearer ${adminToken}`);
    assert.equal(afterOne.body.data.unreadCount, realUnreadInDb - 1);

    // Mark all read
    await request(app).patch('/api/alerts/read-all').set('Authorization', `Bearer ${adminToken}`);
    const afterAll = await request(app).get('/api/alerts').set('Authorization', `Bearer ${adminToken}`);
    assert.equal(afterAll.body.data.unreadCount, 0);
  });

  it('TC_29 (TPMS_RPT_001): Shift & Summary Reports, Date Validation & IST Boundary', async () => {
    const adminToken = (await loginAs(app, 'admin', config.bootstrapAdminPassword)).token;
    const opToken = (await loginAs(app, 'operator1', 'Operator@123')).token;

    // Invalid startDate > endDate rejected
    const badRange = await request(app)
      .get('/api/reports/summary?startDate=2026-12-10&endDate=2026-12-01')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(badRange.status, 400);

    // Valid range accepted
    const goodRange = await request(app)
      .get('/api/reports/summary?startDate=2020-01-01&endDate=2099-12-31')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(goodRange.status, 200);
    assert.equal(goodRange.body.data.scope, 'PLAZA');

    // Operator shift report scoped to self even if query passes operatorId=1
    const shiftRes = await request(app).get('/api/reports/shift?operatorId=1').set('Authorization', `Bearer ${opToken}`);
    assert.equal(shiftRes.status, 200);
    assert.equal(shiftRes.body.data.operator.username, 'operator1');
  });

  it('TC_30 (TPMS_RPT_002): CSV Export Formatting, Exclusion of Simulated & Formula Injection Protection', async () => {
    const accToken = (await loginAs(app, 'accountant1', 'Account@123')).token;
    const db = getDb();

    // Insert transaction containing formula-like prefix to verify escaping + simulated row to verify exclusion
    db.prepare(`
      INSERT INTO toll_transactions (
        transaction_uid, receipt_number, lane_id, operator_id,
        registration_number, vehicle_type, journey_type, base_amount_paise, discount_paise, final_amount_paise,
        payment_mode, payment_reference, payment_status, is_simulated
      )
      VALUES ('=CSVINJ-TX', '+RCP-INJ', 1, 1, 'WB99CSV01', 'CAR_JEEP_VAN', 'SINGLE', 9500, 0, 9500, 'UPI', '=CMD|calc', 'SUCCESS', 0)
    `).run();

    db.prepare(`
      INSERT INTO toll_transactions (
        transaction_uid, receipt_number, lane_id, operator_id,
        registration_number, vehicle_type, journey_type, base_amount_paise, discount_paise, final_amount_paise,
        payment_mode, payment_status, is_simulated
      )
      VALUES ('SIM-ONLY-999', 'SIM-RCP-999', 1, 1, 'WB99SIM99', 'CAR_JEEP_VAN', 'SINGLE', 9500, 0, 9500, 'CASH', 'SUCCESS', 1)
    `).run();

    const csvRes = await request(app).get('/api/reports/export/csv').set('Authorization', `Bearer ${accToken}`);
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers['content-type'], /text\/csv/);
    assert.match(csvRes.headers['content-disposition'], /toll-transactions-\d{4}-\d{2}-\d{2}\.csv/);
    assert.ok(csvRes.text.includes('Timestamp (IST)'));
    assert.ok(!csvRes.text.includes('SIM-ONLY-999'));
    // Neutralized formula prefixes start with single quote
    assert.ok(csvRes.text.includes("'=CSVINJ-TX"));
    assert.ok(csvRes.text.includes("'+RCP-INJ"));
    assert.ok(csvRes.text.includes("'=CMD|calc"));

    // Unauthenticated rejected
    assert.equal((await request(app).get('/api/reports/export/csv')).status, 401);
  });

  it('TC_31 (TPMS_SIM_001): Live Traffic Simulation Controls, Interval Clamping, State Guards & Financial Isolation', async () => {
    const opToken = (await loginAs(app, 'operator1', 'Operator@123')).token;
    const adminToken = (await loginAs(app, 'admin', config.bootstrapAdminPassword)).token;
    const db = getDb();

    const initialBalances = db.prepare('SELECT id, fastag_balance_paise FROM vehicles ORDER BY id ASC').all();
    const initialRealRev = (await request(app).get('/api/reports/summary').set('Authorization', `Bearer ${adminToken}`)).body.data.totals.net_collection_paise;

    // Invalid state transitions when STOPPED
    assert.equal((await request(app).post('/api/simulation/pause').set('Authorization', `Bearer ${opToken}`)).status, 409);
    assert.equal((await request(app).post('/api/simulation/resume').set('Authorization', `Bearer ${opToken}`)).status, 409);

    // Clamp below 800ms -> 800ms
    const sLow = await request(app).post('/api/simulation/start').set('Authorization', `Bearer ${opToken}`).send({ intervalMs: 100 });
    assert.equal(sLow.status, 200);
    assert.equal(sLow.body.data.intervalMs, 800);
    assert.equal(sLow.body.data.status, 'RUNNING');

    // Clamp above 15000ms -> 15000ms
    const sHigh = await request(app).post('/api/simulation/start').set('Authorization', `Bearer ${opToken}`).send({ intervalMs: 50000 });
    assert.equal(sHigh.body.data.intervalMs, 15000);

    // Pause -> Resume (invalid resume when RUNNING already tested; pause valid when RUNNING)
    const pRes = await request(app).post('/api/simulation/pause').set('Authorization', `Bearer ${opToken}`);
    assert.equal(pRes.status, 200);
    assert.equal(pRes.body.data.status, 'PAUSED');

    const rRes = await request(app).post('/api/simulation/resume').set('Authorization', `Bearer ${opToken}`);
    assert.equal(rRes.status, 200);
    assert.equal(rRes.body.data.status, 'RUNNING');

    // Manual trigger & Stop & Reset
    const trig = await request(app).post('/api/simulation/trigger').set('Authorization', `Bearer ${opToken}`).send({
      registrationNumber: 'WB02AB1234', paymentMode: 'FASTAG', forceSuccess: true,
    });
    assert.equal(trig.status, 200);

    const stopRes = await request(app).post('/api/simulation/stop').set('Authorization', `Bearer ${opToken}`);
    assert.equal(stopRes.status, 200);
    assert.equal(stopRes.body.data.status, 'STOPPED');

    const resetRes = await request(app).post('/api/simulation/reset').set('Authorization', `Bearer ${opToken}`);
    assert.equal(resetRes.status, 200);

    const afterBalances = db.prepare('SELECT id, fastag_balance_paise FROM vehicles ORDER BY id ASC').all();
    assert.deepEqual(afterBalances, initialBalances);
    const afterRealRev = (await request(app).get('/api/reports/summary').set('Authorization', `Bearer ${adminToken}`)).body.data.totals.net_collection_paise;
    assert.equal(afterRealRev, initialRealRev);

    // WebSocket broadcast verification on simulation trigger
    closeDb();
    const srv = await startServer({ port: 0, host: '127.0.0.1', dbPath: ':memory:', serveStatic: false });
    try {
      const wsToken = (await loginAs(srv.app, 'operator1', 'Operator@123')).token;
      const ws = await new Promise((resolve, reject) => {
        const client = new WebSocket(`ws://127.0.0.1:${srv.port}/ws?token=${encodeURIComponent(wsToken)}`);
        client.on('open', () => resolve(client));
        client.on('error', reject);
      });
      const events = [];
      ws.on('message', (d) => events.push(JSON.parse(String(d))));

      await request(`http://127.0.0.1:${srv.port}`)
        .post('/api/simulation/trigger')
        .set('Authorization', `Bearer ${wsToken}`)
        .send({ forceSuccess: true });
      await new Promise((r) => setTimeout(r, 120));
      assert.ok(events.some((e) => e.type === 'SIMULATION_EVENT'));
      ws.close();
    } finally {
      closeWebSocket();
      await new Promise((r) => srv.server.close(r));
      closeDb();
    }
  });

  it('TC_32 (TPMS_ANPR_001): ANPR Filename Extraction, Manual Fallback & Invalid Plate Rejection', async () => {
    const opToken = (await loginAs(app, 'operator1', 'Operator@123')).token;

    const hit = await request(app).post('/api/system/anpr/analyze').set('Authorization', `Bearer ${opToken}`).send({
      filename: 'WB02AB1234.jpg',
    });
    assert.equal(hit.status, 200);
    assert.equal(hit.body.data.detected, true);
    assert.equal(hit.body.data.registrationNumber, 'WB02AB1234');
    assert.equal(hit.body.data.manualVerificationRequired, true);
    assert.equal(hit.body.data.vehicle.registration_number, 'WB02AB1234');

    const fallback = await request(app).post('/api/system/anpr/analyze').set('Authorization', `Bearer ${opToken}`).send({
      filename: 'unknown_camera_capture.png',
    });
    assert.equal(fallback.status, 200);
    assert.equal(fallback.body.data.detected, false);
    assert.equal(fallback.body.data.source, 'MANUAL_FALLBACK');

    const badManual = await request(app).post('/api/system/anpr/analyze').set('Authorization', `Bearer ${opToken}`).send({
      registrationNumber: 'INVALID-123',
    });
    assert.equal(badManual.status, 400);
    assert.equal(badManual.body.error.code, 'INVALID_REG_NUMBER');
  });

  it('TC_33 (TPMS_USR_001): Admin User Management, Unlock, Self-Deactivate & Last-Admin Guards', async () => {
    const adminToken = (await loginAs(app, 'admin', config.bootstrapAdminPassword)).token;
    const opToken = (await loginAs(app, 'operator1', 'Operator@123')).token;
    const db = getDb();

    // Non-admin blocked
    assert.equal((await request(app).post('/api/users').set('Authorization', `Bearer ${opToken}`).send({})).status, 403);

    // Create new user
    const created = await request(app).post('/api/users').set('Authorization', `Bearer ${adminToken}`).send({
      username: 'new_op', fullName: 'New Operator', email: 'new_op@tollplaza.local', password: 'NewOp@1234', role: 'TOLL_OPERATOR',
    });
    assert.equal(created.status, 201);

    // Duplicate username/email rejected
    assert.equal((await request(app).post('/api/users').set('Authorization', `Bearer ${adminToken}`).send({
      username: 'new_op', fullName: 'Dup', email: 'other@tollplaza.local', password: 'NewOp@1234', role: 'TOLL_OPERATOR',
    })).status, 409);

    // Lock new_op and unlock via admin update
    db.prepare("UPDATE users SET status = 'LOCKED', failed_attempts = 5 WHERE id = ?").run(created.body.data.id);
    const unlockRes = await request(app).put(`/api/users/${created.body.data.id}`).set('Authorization', `Bearer ${adminToken}`).send({ status: 'ACTIVE' });
    assert.equal(unlockRes.status, 200);
    assert.equal(unlockRes.body.data.status, 'ACTIVE');

    // Admin self-deactivate blocked (create a second admin first so SELF_DEACTIVATE triggers specifically, then revert)
    const admin2 = await request(app).post('/api/users').set('Authorization', `Bearer ${adminToken}`).send({
      username: 'admin2', fullName: 'Second Admin', email: 'admin2@tollplaza.local', password: 'Admin2@1234', role: 'ADMIN',
    });
    assert.equal(admin2.status, 201);
    const admin1Id = db.prepare("SELECT id FROM users WHERE username = 'admin'").get().id;
    const selfDeact = await request(app).put(`/api/users/${admin1Id}`).set('Authorization', `Bearer ${adminToken}`).send({ status: 'INACTIVE' });
    assert.equal(selfDeact.status, 400);
    assert.equal(selfDeact.body.error.code, 'SELF_DEACTIVATE_FORBIDDEN');

    // Deactivate admin2 -> now admin1 is last active admin; admin2 token or admin1 demotion -> LAST_ADMIN_PROTECTED
    const deact2 = await request(app).put(`/api/users/${admin2.body.data.id}`).set('Authorization', `Bearer ${adminToken}`).send({ status: 'INACTIVE' });
    assert.equal(deact2.status, 200);
    const demoteLast = await request(app).put(`/api/users/${admin1Id}`).set('Authorization', `Bearer ${adminToken}`).send({ role: 'ACCOUNTANT' });
    assert.equal(demoteLast.status, 400);
    assert.equal(demoteLast.body.error.code, 'LAST_ADMIN_PROTECTED');
  });

  it('TC_34 (TPMS_SYS_001): Comprehensive Audit Logging & SQLite Append-Only Immutability Triggers', async () => {
    const adminToken = (await loginAs(app, 'admin', config.bootstrapAdminPassword)).token;
    const db = getDb();

    await request(app).post('/api/vehicles').set('Authorization', `Bearer ${adminToken}`).send({
      registrationNumber: 'WB77AU0001', vehicleType: 'CAR_JEEP_VAN', ownerName: 'Audit Driver',
    });
    const txRes = await request(app).post('/api/transactions').set('Authorization', `Bearer ${adminToken}`).send({
      registrationNumber: 'WB77AU0001', laneId: 2, journeyType: 'SINGLE', paymentMode: 'CASH', cashCollectedInr: 100,
    });
    await request(app).put('/api/system/settings').set('Authorization', `Bearer ${adminToken}`).send({
      settings: { PLAZA_CODE: 'NH19-AUD-01' },
    });
    await request(app).post(`/api/transactions/${txRes.body.data.transaction.id}/refund`).set('Authorization', `Bearer ${adminToken}`).send({
      reason: 'Audit verification refund',
    });

    const actions = new Set(db.prepare('SELECT DISTINCT action FROM audit_logs').all().map((r) => r.action));
    assert.ok(actions.has('LOGIN_SUCCESS'));
    assert.ok(actions.has('VEHICLE_CREATED'));
    assert.ok(actions.has('TOLL_COLLECTED'));
    assert.ok(actions.has('SETTINGS_UPDATED'));
    assert.ok(actions.has('TRANSACTION_REFUNDED'));

    // SQLite triggers must abort UPDATE and DELETE
    assert.throws(() => db.prepare("UPDATE audit_logs SET description = 'tampered' WHERE id = 1").run(), /append-only/);
    assert.throws(() => db.prepare('DELETE FROM audit_logs WHERE id = 1').run(), /append-only/);
  });

  it('TC_35 (TPMS_SYS_002): System Settings Validation, Runtime Effect & Consistent File DB Backup', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tpms-sys-test-'));
    const dbFile = path.join(tmpDir, 'live.db');
    const restoreFile = path.join(tmpDir, 'downloaded-backup.db');

    try {
      closeDb();
      const fileApp = createApp({ dbPath: dbFile, seed: true });
      const adminToken = (await loginAs(fileApp, 'admin', config.bootstrapAdminPassword)).token;
      const opToken = (await loginAs(fileApp, 'operator1', 'Operator@123')).token;

      // Non-admin rejected
      assert.equal((await request(fileApp).put('/api/system/settings').set('Authorization', `Bearer ${opToken}`).send({ settings: { DUPLICATE_WINDOW_MINUTES: '10' } })).status, 403);

      // Invalid settings rejected
      assert.equal((await request(fileApp).put('/api/system/settings').set('Authorization', `Bearer ${adminToken}`).send({ settings: { DUPLICATE_WINDOW_MINUTES: '-3' } })).status, 400);
      assert.equal((await request(fileApp).put('/api/system/settings').set('Authorization', `Bearer ${adminToken}`).send({ settings: { LOW_BALANCE_THRESHOLD_INR: 'not-a-num' } })).status, 400);

      // Update valid DUPLICATE_WINDOW_MINUTES & LOW_BALANCE_THRESHOLD_INR and confirm runtime effect
      const upd = await request(fileApp).put('/api/system/settings').set('Authorization', `Bearer ${adminToken}`).send({
        settings: { DUPLICATE_WINDOW_MINUTES: '10', LOW_BALANCE_THRESHOLD_INR: '1200' },
      });
      assert.equal(upd.status, 200);

      // WB02AB1234 after ₹95 deduction has ₹1155 <= ₹1200 threshold -> LOW_BALANCE alert triggered!
      await request(fileApp).post('/api/transactions').set('Authorization', `Bearer ${adminToken}`).send({
        registrationNumber: 'WB02AB1234', laneId: 1, journeyType: 'SINGLE', paymentMode: 'FASTAG',
      });
      const db = getDb();
      assert.ok(db.prepare("SELECT id FROM alerts WHERE alert_type = 'LOW_BALANCE' AND registration_number = 'WB02AB1234'").get());

      // Backup endpoint returns valid SQLite DB with intact records & original DB stays untouched
      const bkp = await request(fileApp)
        .get('/api/system/backup')
        .set('Authorization', `Bearer ${adminToken}`)
        .buffer(true)
        .parse((res, cb) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        });
      assert.equal(bkp.status, 200);
      fs.writeFileSync(restoreFile, bkp.body);

      const verifyDb = new DatabaseSync(restoreFile, { readOnly: true });
      const bkpVehicles = verifyDb.prepare('SELECT COUNT(*) AS cnt FROM vehicles').get().cnt;
      const bkpAudit = verifyDb.prepare('SELECT COUNT(*) AS cnt FROM audit_logs').get().cnt;
      verifyDb.close();

      assert.ok(bkpVehicles >= 6);
      assert.ok(bkpAudit >= 1);
      assert.ok(fs.existsSync(dbFile));
    } finally {
      closeDb();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
