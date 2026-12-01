const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../../src/app');
const { closeDb, getDb } = require('../../src/db/database');

describe('Integration & Acceptance Tests: Toll Plaza Management System', () => {
  let app;
  let adminToken;
  let operatorToken;
  let accountantToken;

  beforeEach(async () => {
    process.env.NODE_ENV = 'test';
    app = createApp({ dbPath: ':memory:', seed: true });

    const adminRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: process.env.BOOTSTRAP_ADMIN_PASSWORD || 'Admin@12345' });
    adminToken = adminRes.body.data.token;

    const opRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'operator1', password: 'Operator@123' });
    operatorToken = opRes.body.data.token;

    const accRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'accountant1', password: 'Account@123' });
    accountantToken = accRes.body.data.token;
  });

  afterEach(() => {
    closeDb();
  });

  it('TC-AUTH-01..03: Auth, RBAC, and Account Lockout', async () => {
    assert.ok(adminToken);
    assert.ok(operatorToken);

    const forbidden = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        username: 'testop',
        fullName: 'Test Op',
        email: 't@t.com',
        role: 'TOLL_OPERATOR',
        password: 'Password@1',
      });
    assert.equal(forbidden.status, 403);

    for (let i = 0; i < 4; i += 1) {
      const fail = await request(app)
        .post('/api/auth/login')
        .send({ username: 'operator2', password: 'WrongPassword1' });
      assert.equal(fail.status, 401);
    }
    const locked = await request(app)
      .post('/api/auth/login')
      .send({ username: 'operator2', password: 'WrongPassword1' });
    assert.equal(locked.status, 423);
  });

  it('TC-VEH-01..02: Vehicle CRUD, Duplicate Prevention & FASTag Recharge', async () => {
    const createRes = await request(app)
      .post('/api/vehicles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        registrationNumber: 'WB20XY7777',
        vehicleType: 'CAR_JEEP_VAN',
        ownerName: 'Test Owner',
        fastagId: 'FTAG-TEST-7777',
        fastagBalanceInr: 500,
      });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.data.fastag_balance_paise, 50000);

    const dupRes = await request(app)
      .post('/api/vehicles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        registrationNumber: 'wb-20-xy-7777',
        vehicleType: 'CAR_JEEP_VAN',
        ownerName: 'Another',
      });
    assert.equal(dupRes.status, 409);

    const rchRes = await request(app)
      .post(`/api/vehicles/${createRes.body.data.id}/recharge`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amountInr: 250 });
    assert.equal(rchRes.status, 200);
    assert.equal(rchRes.body.data.vehicle.fastag_balance_paise, 75000);
  });

  it('TC-RATE-01: Duplicate Active Rate Rejection & Historical Rate Preservation', async () => {
    const dupRate = await request(app)
      .post('/api/rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ vehicleType: 'CAR_JEEP_VAN', journeyType: 'SINGLE', amountInr: 100 });
    assert.equal(dupRate.status, 409);

    const ratesRes = await request(app)
      .get('/api/rates?vehicleType=CAR_JEEP_VAN&journeyType=SINGLE&activeOnly=true')
      .set('Authorization', `Bearer ${adminToken}`);
    const currentRate = ratesRes.body.data[0];

    const updRes = await request(app)
      .put(`/api/rates/${currentRate.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amountInr: 110 });
    assert.equal(updRes.status, 200);
    assert.equal(updRes.body.data.amount_paise, 11000);
  });

  it('TC-TOLL-01..06: Cash, Closed Lane, Blocked Vehicle, FASTag Deduction, Insufficient Balance, 5-Min Duplicate Alert, Refund', async () => {
    const lanesRes = await request(app).get('/api/lanes').set('Authorization', `Bearer ${operatorToken}`);
    const openLane = lanesRes.body.data.find((l) => l.status === 'OPEN');
    const maintLane = lanesRes.body.data.find((l) => l.status === 'MAINTENANCE');

    const closedRes = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        laneId: maintLane.id,
        registrationNumber: 'WB02AB1234',
        journeyType: 'SINGLE',
        paymentMode: 'CASH',
      });
    assert.equal(closedRes.status, 400);

    const blockedRes = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        laneId: openLane.id,
        registrationNumber: 'WB10JK9999',
        journeyType: 'SINGLE',
        paymentMode: 'CASH',
      });
    assert.equal(blockedRes.status, 403);
    assert.equal(blockedRes.body.error.code, 'VEHICLE_BLOCKED');

    const insuffRes = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        laneId: openLane.id,
        registrationNumber: 'DL01EF2345',
        journeyType: 'SINGLE',
        paymentMode: 'FASTAG',
      });
    assert.equal(insuffRes.status, 402);
    assert.equal(insuffRes.body.error.code, 'INSUFFICIENT_FASTAG_BALANCE');

    const fastagOk = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        laneId: openLane.id,
        registrationNumber: 'WB02AB1234',
        journeyType: 'SINGLE',
        paymentMode: 'FASTAG',
        idempotencyKey: 'idem-wb02-1',
      });
    assert.equal(fastagOk.status, 201);
    assert.equal(fastagOk.body.data.transaction.final_amount_paise, 9500);
    assert.equal(fastagOk.body.data.transaction.fastag_balance_paise, 125000 - 9500);

    const replay = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        laneId: openLane.id,
        registrationNumber: 'WB02AB1234',
        journeyType: 'SINGLE',
        paymentMode: 'FASTAG',
        idempotencyKey: 'idem-wb02-1',
      });
    assert.equal(replay.status, 200);
    assert.equal(replay.body.data.idempotentReplay, true);

    const dupCharge = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        laneId: openLane.id,
        registrationNumber: 'WB02AB1234',
        journeyType: 'SINGLE',
        paymentMode: 'CASH',
      });
    assert.equal(dupCharge.status, 409);
    assert.equal(dupCharge.body.error.code, 'DUPLICATE_TOLL_WARNING');

    const alertsRes = await request(app).get('/api/alerts').set('Authorization', `Bearer ${adminToken}`);
    const alertTypes = alertsRes.body.data.items.map((a) => a.alert_type);
    assert.ok(alertTypes.includes('BLOCKED_VEHICLE'));
    assert.ok(alertTypes.includes('INSUFFICIENT_BALANCE'));
    assert.ok(alertTypes.includes('DUPLICATE_TRANSACTION'));

    const refundRes = await request(app)
      .post(`/api/transactions/${fastagOk.body.data.transaction.id}/refund`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ reason: 'Double barrier trigger' });
    assert.equal(refundRes.status, 200);
    assert.equal(refundRes.body.data.payment_status, 'REFUNDED');
    assert.equal(refundRes.body.data.fastag_balance_paise, 125000);
  });

  it('TC-REP-01 & TC-SIM-01: Reports Exclusion of Refunds & Simulation Isolation', async () => {
    const beforeReports = await request(app)
      .get('/api/reports/summary')
      .set('Authorization', `Bearer ${accountantToken}`);
    const baselineNet = beforeReports.body.data.totals.net_collection_paise;

    const simRes = await request(app)
      .post('/api/simulation/trigger')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ registrationNumber: 'KA09ZZ1111', vehicleType: 'CAR_JEEP_VAN', paymentMode: 'CASH', forceSuccess: true });
    assert.equal(simRes.status, 200);
    assert.equal(simRes.body.data.outcome, 'BARRIER_OPENED');

    const afterSimReports = await request(app)
      .get('/api/reports/summary')
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(afterSimReports.body.data.totals.net_collection_paise, baselineNet);

    const resetRes = await request(app)
      .post('/api/simulation/reset')
      .set('Authorization', `Bearer ${operatorToken}`);
    assert.equal(resetRes.status, 200);
    assert.equal(resetRes.body.data.stats.total_processed, 0);

    const afterResetReports = await request(app)
      .get('/api/reports/summary')
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(afterResetReports.body.data.totals.net_collection_paise, baselineNet);

    const csvRes = await request(app)
      .get('/api/reports/export/csv')
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.text.includes('Transaction ID,Receipt Number,Timestamp (IST)'));
  });

  it('PHASE1-1.1..1.4: Simulation Balance Isolation, Recharge Permissions, Cash Change Due & IST Boundary', async () => {
    // 1.1 Real FASTag balance unchanged before/during/after simulation reset
    const vehBeforeRes = await request(app)
      .get('/api/vehicles/lookup?regNumber=WB02AB1234')
      .set('Authorization', `Bearer ${adminToken}`);
    const balanceBefore = vehBeforeRes.body.data.fastag_balance_paise;

    const simFastag = await request(app)
      .post('/api/simulation/trigger')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ registrationNumber: 'WB02AB1234', paymentMode: 'FASTAG', forceSuccess: true });
    assert.equal(simFastag.status, 200);
    assert.equal(simFastag.body.data.outcome, 'BARRIER_OPENED');

    await request(app).post('/api/simulation/reset').set('Authorization', `Bearer ${operatorToken}`);
    const vehAfterRes = await request(app)
      .get('/api/vehicles/lookup?regNumber=WB02AB1234')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(vehAfterRes.body.data.fastag_balance_paise, balanceBefore);

    // 1.2 Operator cannot recharge FASTag or create vehicle with initial balance > 0
    const opRecharge = await request(app)
      .post(`/api/vehicles/${vehBeforeRes.body.data.id}/recharge`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ amountInr: 100 });
    assert.equal(opRecharge.status, 403);

    const opInitBal = await request(app)
      .post('/api/vehicles')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        registrationNumber: 'WB99AA1234',
        vehicleType: 'CAR_JEEP_VAN',
        ownerName: 'Op Created',
        fastagId: 'FTAG-OP-1234',
        fastagBalanceInr: 200,
      });
    assert.equal(opInitBal.status, 403);

    // 1.3 Cash handling: shortfall rejected, valid cash stores collected & change due
    const lanesRes = await request(app).get('/api/lanes').set('Authorization', `Bearer ${operatorToken}`);
    const openLane = lanesRes.body.data.find((l) => l.status === 'OPEN');

    const shortCash = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        laneId: openLane.id,
        registrationNumber: 'WB02AB1234',
        journeyType: 'SINGLE',
        paymentMode: 'CASH',
        cashCollectedInr: 50,
      });
    assert.equal(shortCash.status, 400);
    assert.equal(shortCash.body.error.code, 'INSUFFICIENT_CASH_COLLECTED');

    const validCash = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        laneId: openLane.id,
        registrationNumber: 'WB02AB1234',
        journeyType: 'SINGLE',
        paymentMode: 'CASH',
        cashCollectedInr: 100,
      });
    assert.equal(validCash.status, 201);
    assert.equal(validCash.body.data.transaction.cash_collected_paise, 10000);
    assert.equal(validCash.body.data.transaction.change_due_paise, 500);

    // 1.4 IST boundary (2026-11-30 20:00:00 UTC == 2026-12-01 01:30:00 IST)
    const db = getDb();
    db.prepare(`
      INSERT INTO toll_transactions (
        transaction_uid, receipt_number, lane_id, registration_number, vehicle_type,
        journey_type, base_amount_paise, final_amount_paise, payment_mode, payment_status,
        is_simulated, created_at
      ) VALUES ('TXN-IST-TEST', 'RCP-IST-TEST', ?, 'WB02AB9999', 'CAR_JEEP_VAN', 'SINGLE', 9500, 9500, 'UPI', 'SUCCESS', 0, '2026-11-30 20:00:00')
    `).run(openLane.id);

    const istPrevDay = await request(app)
      .get('/api/transactions?startDate=2026-11-30&endDate=2026-11-30&search=RCP-IST-TEST')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(istPrevDay.body.data.items.length, 0);

    const istCurrDay = await request(app)
      .get('/api/transactions?startDate=2026-12-01&endDate=2026-12-01&search=RCP-IST-TEST')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(istCurrDay.body.data.items.length, 1);
  });

  it('PHASE2-2.1..2.7: Card/UPI Gateway, Shift Report Scoping, Effective-Dated Rates, Supervisor Override, Driver Self-Reg & Unknown Vehicles', async () => {
    const db = getDb();
    const lanesRes = await request(app).get('/api/lanes').set('Authorization', `Bearer ${adminToken}`);
    const openLane = lanesRes.body.data.find((l) => l.status === 'OPEN');

    // 2.1 Approved UPI & CARD (last-4 only), plus DECLINED & TIMEOUT with no partial tx
    const upiOk = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        laneId: openLane.id,
        registrationNumber: 'WB02AB1234',
        journeyType: 'SINGLE',
        paymentMode: 'UPI',
        upiId: 'driver@okaxis',
      });
    assert.equal(upiOk.status, 201);
    assert.ok(upiOk.body.data.transaction.payment_reference.startsWith('PGW-UPI-'));

    const cardOk = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        laneId: openLane.id,
        registrationNumber: 'KA03GH6789',
        journeyType: 'SINGLE',
        paymentMode: 'CARD',
        cardNumber: '4111222233334242',
      });
    assert.equal(cardOk.status, 201);
    assert.ok(cardOk.body.data.transaction.payment_reference.includes('4242'));
    assert.ok(!cardOk.body.data.transaction.payment_reference.includes('411122223333'));

    const txCountBeforeFail = db.prepare('SELECT COUNT(*) AS cnt FROM toll_transactions').get().cnt;

    const upiDecline = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        laneId: openLane.id,
        registrationNumber: 'DL01EF2345',
        journeyType: 'SINGLE',
        paymentMode: 'UPI',
        upiId: 'decline@okaxis',
      });
    assert.equal(upiDecline.status, 402);
    assert.equal(upiDecline.body.error.code, 'PAYMENT_DECLINED');

    const cardTimeout = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        laneId: openLane.id,
        registrationNumber: 'DL01EF2345',
        journeyType: 'SINGLE',
        paymentMode: 'CARD',
        cardLast4: '9999',
      });
    assert.equal(cardTimeout.status, 504);
    assert.equal(cardTimeout.body.error.code, 'PAYMENT_TIMEOUT');

    const invalidCard = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        laneId: openLane.id,
        registrationNumber: 'DL01EF2345',
        journeyType: 'SINGLE',
        paymentMode: 'CARD',
        cardLast4: '12',
      });
    assert.equal(invalidCard.status, 400);

    // No partial transactions saved on gateway failures
    assert.equal(db.prepare('SELECT COUNT(*) AS cnt FROM toll_transactions').get().cnt, txCountBeforeFail);

    // 2.2 Operator Shift Report & Strict Scoping
    const opShiftRes = await request(app)
      .get('/api/reports/shift')
      .set('Authorization', `Bearer ${operatorToken}`);
    assert.equal(opShiftRes.status, 200);
    assert.ok(opShiftRes.body.data.totals.upi_paise >= 9500);
    assert.ok(opShiftRes.body.data.totals.card_paise >= 15500);

    // Operator cannot query another operator's data by passing ?operatorId=1
    const opSummarySpoof = await request(app)
      .get('/api/reports/summary?operatorId=1')
      .set('Authorization', `Bearer ${operatorToken}`);
    assert.equal(opSummarySpoof.status, 200);
    assert.equal(opSummarySpoof.body.data.scope, 'OPERATOR_SHIFT');
    assert.equal(opSummarySpoof.body.data.operatorReport.length, 0);

    // 2.3 Effective-dated rate scheduling
    const futureRateRes = await request(app)
      .post('/api/rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ vehicleType: 'CAR_JEEP_VAN', journeyType: 'SINGLE', amountInr: 199, effectiveDate: '2099-01-01' });
    assert.equal(futureRateRes.status, 201);

    const previewToday = await request(app)
      .post('/api/transactions/preview')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ laneId: openLane.id, registrationNumber: 'WB02AB1234', journeyType: 'SINGLE', paymentMode: 'CASH' });
    assert.equal(previewToday.body.data.amountPaise, 9500);

    // 2.4 Supervisor override for 5-min duplicate
    const badSup = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        laneId: openLane.id,
        registrationNumber: 'WB02AB1234',
        journeyType: 'SINGLE',
        paymentMode: 'CASH',
        cashCollectedInr: 100,
        forceDuplicateOverride: true,
        supervisorUsername: 'operator1',
        supervisorPassword: 'Operator@123',
      });
    assert.equal(badSup.status, 403);
    assert.equal(badSup.body.error.code, 'SUPERVISOR_AUTH_REQUIRED');

    const goodSup = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        laneId: openLane.id,
        registrationNumber: 'WB02AB1234',
        journeyType: 'SINGLE',
        paymentMode: 'CASH',
        cashCollectedInr: 100,
        forceDuplicateOverride: true,
        supervisorUsername: 'admin',
        supervisorPassword: process.env.BOOTSTRAP_ADMIN_PASSWORD || 'Admin@12345',
      });
    assert.equal(goodSup.status, 201);
    const overrideLog = db.prepare("SELECT * FROM audit_logs WHERE action = 'DUPLICATE_OVERRIDE'").get();
    assert.ok(overrideLog);

    // 2.6 Public Driver Self-Registration & Admin Approval
    const pubReg = await request(app)
      .post('/api/public/register-vehicle')
      .send({
        registrationNumber: 'MH14DR1234',
        vehicleType: 'CAR_JEEP_VAN',
        ownerName: 'Public Driver',
        ownerPhone: '+91-9900011223',
        fastagId: 'FTAG-PUB-1234',
      });
    assert.equal(pubReg.status, 201);
    assert.equal(pubReg.body.data.vehicle.status, 'INACTIVE');
    assert.equal(pubReg.body.data.vehicle.fastag_balance_paise, 0);
    assert.ok(pubReg.body.data.confirmationNumber.startsWith('DRV-REG-'));

    const approveRes = await request(app)
      .post(`/api/vehicles/${pubReg.body.data.vehicle.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.data.status, 'ACTIVE');

    // 2.7 Unknown vehicles: FASTag rejected, missing vehicleType rejected, Cash allowed with explicit type
    const unkFastag = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        laneId: openLane.id,
        registrationNumber: 'RJ14UN9999',
        vehicleType: 'CAR_JEEP_VAN',
        journeyType: 'SINGLE',
        paymentMode: 'FASTAG',
      });
    assert.equal(unkFastag.status, 400);

    const unkCash = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        laneId: openLane.id,
        registrationNumber: 'RJ14UN9999',
        vehicleType: 'BUS',
        journeyType: 'SINGLE',
        paymentMode: 'CASH',
        cashCollectedInr: 400,
      });
    assert.equal(unkCash.status, 201);
    assert.equal(unkCash.body.data.transaction.is_registered_vehicle, false);
  });

  it('PHASE3-3.4..3.8: Last Admin Protection, Zero Rate Guard, Lane Assignment, Audit Immutability & LOW_BALANCE_THRESHOLD_INR', async () => {
    const db = getDb();

    // 3.4 Cannot demote or deactivate last active ADMIN
    const usersRes = await request(app).get('/api/users').set('Authorization', `Bearer ${adminToken}`);
    const onlyAdmin = usersRes.body.data.items.find((u) => u.role === 'ADMIN');
    const demoteLast = await request(app)
      .put(`/api/users/${onlyAdmin.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'TOLL_OPERATOR' });
    assert.equal(demoteLast.status, 400);
    assert.equal(demoteLast.body.error.code, 'LAST_ADMIN_PROTECTED');

    // Reject zero-amount rate
    const zeroRate = await request(app)
      .post('/api/rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ vehicleType: 'BUS', journeyType: 'MONTHLY_PASS', amountInr: 0 });
    assert.equal(zeroRate.status, 400);

    // 3.5 Operator cannot collect on unassigned lane (L3 is assigned to operator2, not operator1)
    const lanesRes = await request(app).get('/api/lanes').set('Authorization', `Bearer ${adminToken}`);
    const lane3 = lanesRes.body.data.find((l) => l.lane_number === 'L3');
    const unassignedOp = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        laneId: lane3.id,
        registrationNumber: 'WB02AB1234',
        journeyType: 'SINGLE',
        paymentMode: 'CASH',
        cashCollectedInr: 100,
      });
    assert.equal(unassignedOp.status, 403);
    assert.equal(unassignedOp.body.error.code, 'LANE_NOT_ASSIGNED');

    // Admin can collect on any OPEN lane
    const adminAnyLane = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        laneId: lane3.id,
        registrationNumber: 'WB06CD4567',
        journeyType: 'SINGLE',
        paymentMode: 'CASH',
        cashCollectedInr: 500,
      });
    assert.equal(adminAnyLane.status, 201);

    // 3.7 Audit logs append-only triggers block UPDATE and DELETE
    assert.throws(() => {
      db.prepare("UPDATE audit_logs SET description = 'tampered' WHERE id = 1").run();
    });
    assert.throws(() => {
      db.prepare('DELETE FROM audit_logs WHERE id = 1').run();
    });

    // 3.8 LOW_BALANCE_THRESHOLD_INR system setting drives low-balance alert
    await request(app)
      .put('/api/system/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ settings: { LOW_BALANCE_THRESHOLD_INR: '1200' } });

    const openLane = lanesRes.body.data.find((l) => l.lane_number === 'L1');
    const triggerLow = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        laneId: openLane.id,
        registrationNumber: 'WB02AB1234',
        journeyType: 'SINGLE',
        paymentMode: 'FASTAG',
      });
    assert.equal(triggerLow.status, 201);

    const alertsRes = await request(app).get('/api/alerts?alertType=LOW_BALANCE').set('Authorization', `Bearer ${adminToken}`);
    assert.ok(alertsRes.body.data.items.some((a) => a.registration_number === 'WB02AB1234'));
  });
});
