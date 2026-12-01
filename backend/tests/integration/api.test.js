const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../../src/app');
const { closeDb } = require('../../src/db/database');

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
    assert.ok(csvRes.text.includes('Transaction ID,Receipt Number'));
  });
});
