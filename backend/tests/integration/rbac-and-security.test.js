process.env.NODE_ENV = 'test';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const WebSocket = require('ws');
const { createApp } = require('../../src/app');
const { startServer } = require('../../src/server');
const { closeDb, getDb } = require('../../src/db/database');
const { stopSimulation } = require('../../src/services/simulationService');
const { closeWebSocket } = require('../../src/utils/websocket');

async function loginAs(app, username, password) {
  const res = await request(app).post('/api/auth/login').send({ username, password });
  assert.equal(res.status, 200, `Expected 200 login for ${username}, got ${res.status}`);
  return res.body.data.token;
}

describe('Phase 4 Comprehensive RBAC, Security, Payment & WebSocket Suite', () => {
  let app;

  beforeEach(() => {
    app = createApp({ dbPath: ':memory:', seed: true });
  });

  afterEach(() => {
    stopSimulation();
    closeWebSocket();
    closeDb();
  });

  it('enforces full RBAC matrix across all API endpoints and rejects unauthenticated requests', async () => {
    const adminToken = await loginAs(app, 'admin', 'Admin@12345');
    const opToken = await loginAs(app, 'operator1', 'Operator@123');
    const accToken = await loginAs(app, 'accountant1', 'Account@123');

    // Unauthenticated requests return 401
    for (const [method, url] of [
      ['get', '/api/users'],
      ['get', '/api/vehicles'],
      ['get', '/api/rates'],
      ['get', '/api/lanes'],
      ['get', '/api/transactions'],
      ['get', '/api/alerts'],
      ['get', '/api/reports/dashboard'],
      ['get', '/api/reports/shift'],
      ['get', '/api/reports/summary'],
      ['get', '/api/simulation/status'],
      ['get', '/api/system/settings'],
      ['get', '/api/system/audit-logs'],
      ['get', '/api/system/backup'],
    ]) {
      const r = await request(app)[method](url);
      assert.equal(r.status, 401, `${method.toUpperCase()} ${url} must require auth`);
    }

    // Users endpoints: ADMIN full, ACCOUNTANT read-only, OPERATOR forbidden
    assert.equal((await request(app).get('/api/users').set('Authorization', `Bearer ${adminToken}`)).status, 200);
    assert.equal((await request(app).get('/api/users').set('Authorization', `Bearer ${accToken}`)).status, 200);
    assert.equal((await request(app).get('/api/users').set('Authorization', `Bearer ${opToken}`)).status, 403);
    assert.equal(
      (await request(app).post('/api/users').set('Authorization', `Bearer ${accToken}`).send({ username: 'x' })).status,
      403
    );
    assert.equal(
      (await request(app).put('/api/users/2').set('Authorization', `Bearer ${opToken}`).send({ fullName: 'X' })).status,
      403
    );

    // Vehicles endpoints: create ADMIN/OP only; put/delete/recharge/approve/reject ADMIN only
    const pendingRes = await request(app)
      .post('/api/public/register-vehicle')
      .send({
        registrationNumber: 'KA01AB9988',
        vehicleType: 'CAR_JEEP_VAN',
        ownerName: 'RBAC Driver',
        ownerPhone: '9876500001',
      });
    assert.equal(pendingRes.status, 201);
    const pendingId = pendingRes.body.data.vehicle.id;

    assert.equal(
      (await request(app).post('/api/vehicles').set('Authorization', `Bearer ${accToken}`).send({ registrationNumber: 'KA01AC1111' })).status,
      403
    );
    assert.equal(
      (await request(app).put(`/api/vehicles/${pendingId}`).set('Authorization', `Bearer ${opToken}`).send({ ownerName: 'Hack' })).status,
      403
    );
    assert.equal(
      (await request(app).delete(`/api/vehicles/${pendingId}`).set('Authorization', `Bearer ${accToken}`)).status,
      403
    );
    assert.equal(
      (await request(app).post(`/api/vehicles/${pendingId}/recharge`).set('Authorization', `Bearer ${accToken}`).send({ amountInr: 100 })).status,
      403
    );
    assert.equal(
      (await request(app).post(`/api/vehicles/${pendingId}/approve`).set('Authorization', `Bearer ${opToken}`)).status,
      403
    );
    assert.equal(
      (await request(app).post(`/api/vehicles/${pendingId}/reject`).set('Authorization', `Bearer ${accToken}`)).status,
      403
    );
    assert.equal(
      (await request(app).post(`/api/vehicles/${pendingId}/approve`).set('Authorization', `Bearer ${adminToken}`)).status,
      200
    );

    // Rates endpoints: GET all authenticated; POST/PUT ADMIN only
    assert.equal((await request(app).get('/api/rates').set('Authorization', `Bearer ${opToken}`)).status, 200);
    assert.equal((await request(app).post('/api/rates').set('Authorization', `Bearer ${opToken}`).send({})).status, 403);
    assert.equal((await request(app).put('/api/rates/1').set('Authorization', `Bearer ${accToken}`).send({})).status, 403);

    // Lanes endpoints: GET all; POST ADMIN only; PUT ADMIN + OP only (not ACCOUNTANT)
    assert.equal((await request(app).post('/api/lanes').set('Authorization', `Bearer ${opToken}`).send({})).status, 403);
    assert.equal((await request(app).put('/api/lanes/1').set('Authorization', `Bearer ${accToken}`).send({ status: 'OPEN' })).status, 403);
    assert.equal((await request(app).put('/api/lanes/1').set('Authorization', `Bearer ${opToken}`).send({ status: 'OPEN' })).status, 200);

    // Transactions: preview/create ADMIN & OP only (not ACCOUNTANT); refund ADMIN & ACCOUNTANT only (not OP)
    assert.equal((await request(app).post('/api/transactions/preview').set('Authorization', `Bearer ${accToken}`).send({})).status, 403);
    assert.equal((await request(app).post('/api/transactions').set('Authorization', `Bearer ${accToken}`).send({})).status, 403);
    assert.equal((await request(app).post('/api/transactions/1/refund').set('Authorization', `Bearer ${opToken}`).send({ reason: 'Try' })).status, 403);

    // Simulation: start/pause/resume/stop/trigger/reset forbidden for ACCOUNTANT
    for (const ep of ['start', 'pause', 'resume', 'stop', 'trigger', 'reset']) {
      assert.equal(
        (await request(app).post(`/api/simulation/${ep}`).set('Authorization', `Bearer ${accToken}`)).status,
        403,
        `ACCOUNTANT must get 403 on /api/simulation/${ep}`
      );
    }

    // System routes: settings GET all, settings PUT & backup ADMIN only; audit-logs ADMIN/ACCOUNTANT; anpr ADMIN/OP
    assert.equal((await request(app).get('/api/system/settings').set('Authorization', `Bearer ${opToken}`)).status, 200);
    assert.equal((await request(app).put('/api/system/settings').set('Authorization', `Bearer ${opToken}`).send({ settings: { PLAZA_CODE: 'X' } })).status, 403);
    assert.equal((await request(app).put('/api/system/settings').set('Authorization', `Bearer ${accToken}`).send({ settings: { PLAZA_CODE: 'X' } })).status, 403);
    assert.equal((await request(app).get('/api/system/audit-logs').set('Authorization', `Bearer ${opToken}`)).status, 403);
    assert.equal((await request(app).get('/api/system/audit-logs').set('Authorization', `Bearer ${accToken}`)).status, 200);
    assert.equal((await request(app).get('/api/system/backup').set('Authorization', `Bearer ${accToken}`)).status, 403);
    assert.equal((await request(app).get('/api/system/backup').set('Authorization', `Bearer ${opToken}`)).status, 403);
    // File-backed DB allows ADMIN consistent VACUUM INTO backup (returns 200)
    const tmpBackupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tpms-backup-rbac-'));
    try {
      closeDb();
      const fileApp = createApp({ dbPath: path.join(tmpBackupDir, 'test.db'), seed: true });
      const fileAdminToken = await loginAs(fileApp, 'admin', 'Admin@12345');
      const backupRes = await request(fileApp)
        .get('/api/system/backup')
        .set('Authorization', `Bearer ${fileAdminToken}`);
      assert.equal(backupRes.status, 200);
      assert.ok(backupRes.body.length > 0 || (backupRes.text && backupRes.text.includes('SQLite format 3')));
    } finally {
      closeDb();
      fs.rmSync(tmpBackupDir, { recursive: true, force: true });
      app = createApp({ dbPath: ':memory:', seed: true });
    }
    assert.equal((await request(app).post('/api/system/anpr/analyze').set('Authorization', `Bearer ${accToken}`).send({})).status, 403);
  });

  it('guarantees zero partial transactions or balance changes on every SRS toll error condition', async () => {
    const adminToken = await loginAs(app, 'admin', 'Admin@12345');
    const db = getDb();

    // Create a controlled registered vehicle + blocked vehicle + pending vehicle
    const activeVeh = await request(app)
      .post('/api/vehicles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        registrationNumber: 'WB09AA1010',
        vehicleType: 'CAR_JEEP_VAN',
        ownerName: 'Partial Tx Check',
        fastagId: 'FTAG-PARTIAL-01',
        fastagBalanceInr: 500,
      });
    assert.equal(activeVeh.status, 201);
    const vehId = activeVeh.body.data.id;

    const blockedVeh = await request(app)
      .post('/api/vehicles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        registrationNumber: 'WB09AA1011',
        vehicleType: 'CAR_JEEP_VAN',
        ownerName: 'Blocked Owner',
        fastagId: 'FTAG-BLOCKED-02',
        fastagBalanceInr: 500,
        status: 'BLOCKED',
      });
    assert.equal(blockedVeh.status, 201);

    const beforeTxCount = db.prepare('SELECT COUNT(*) AS cnt FROM toll_transactions').get().cnt;
    const beforeLedgerCount = db.prepare('SELECT COUNT(*) AS cnt FROM fastag_ledger').get().cnt;

    // 1. Maintenance lane rejected (lane 6 is seeded MAINTENANCE)
    const maintRes = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ registrationNumber: 'WB09AA1010', laneId: 6, journeyType: 'SINGLE', paymentMode: 'CASH', cashCollectedInr: 200 });
    assert.equal(maintRes.status, 400);
    assert.equal(maintRes.body.error.code, 'LANE_NOT_OPEN');

    // 2. Blocked vehicle rejected + raises BLOCKED_VEHICLE alert
    const blkRes = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ registrationNumber: 'WB09AA1011', laneId: 2, journeyType: 'SINGLE', paymentMode: 'FASTAG' });
    assert.equal(blkRes.status, 403);
    assert.equal(blkRes.body.error.code, 'VEHICLE_BLOCKED');

    // 3. Unregistered vehicle with FASTag rejected
    const unregFastag = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        registrationNumber: 'DL05XY7777',
        vehicleType: 'CAR_JEEP_VAN',
        laneId: 2,
        journeyType: 'SINGLE',
        paymentMode: 'FASTAG',
      });
    assert.equal(unregFastag.status, 400);

    // 4. Cash shortfall rejected
    const cashShort = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        registrationNumber: 'WB09AA1010',
        laneId: 2,
        journeyType: 'SINGLE',
        paymentMode: 'CASH',
        cashCollectedInr: 10,
      });
    assert.equal(cashShort.status, 400);
    assert.equal(cashShort.body.error.code, 'INSUFFICIENT_CASH_COLLECTED');

    // 5. Gateway DECLINED & TIMEOUT (CARD & UPI)
    for (const payload of [
      { paymentMode: 'CARD', cardNumber: '4111111111110000' },
      { paymentMode: 'CARD', cardNumber: '4111111111119999' },
      { paymentMode: 'UPI', upiId: 'fail@icici' },
      { paymentMode: 'UPI', upiId: 'timeout@sbi' },
      { paymentMode: 'CARD', cardNumber: '12' },
      { paymentMode: 'UPI', upiId: 'bad-format' },
    ]) {
      const failRes = await request(app)
        .post('/api/transactions')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          registrationNumber: 'WB09AA1010',
          laneId: 2,
          journeyType: 'SINGLE',
          ...payload,
        });
      assert.ok(failRes.status >= 400 && failRes.status < 600);
    }

    // Verify ZERO transactions written & FASTag balance unchanged
    assert.equal(db.prepare('SELECT COUNT(*) AS cnt FROM toll_transactions').get().cnt, beforeTxCount);
    assert.equal(db.prepare('SELECT COUNT(*) AS cnt FROM fastag_ledger').get().cnt, beforeLedgerCount);
    assert.equal(db.prepare('SELECT fastag_balance_paise FROM vehicles WHERE id = ?').get(vehId).fastag_balance_paise, 50000);

    // Now collect CASH, CARD, UPI, and FASTAG successfully and verify speed < 2000 ms
    const startMs = Date.now();
    const previewRes = await request(app)
      .post('/api/transactions/preview')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ registrationNumber: 'WB09AA1010', journeyType: 'SINGLE' });
    assert.equal(previewRes.status, 200);

    const cardTx = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        registrationNumber: 'WB09AA1010',
        laneId: 2,
        journeyType: 'SINGLE',
        paymentMode: 'CARD',
        cardNumber: '4111222233334444',
      });
    assert.equal(cardTx.status, 201);
    assert.ok(cardTx.body.data.transaction.payment_reference.startsWith('PGW-CARD-4444-'));
    assert.ok(!cardTx.body.data.transaction.payment_reference.includes('411122223333'));

    const receiptRes = await request(app)
      .get(`/api/transactions/${cardTx.body.data.transaction.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(receiptRes.status, 200);
    assert.equal(receiptRes.body.data.receipt_number, cardTx.body.data.transaction.receipt_number);
    const elapsedMs = Date.now() - startMs;
    assert.ok(elapsedMs < 2000, `SRS NFR-1 toll preview+payment+receipt took ${elapsedMs}ms (>= 2000ms)`);

    // Verify UPI, CASH, and FASTAG flows succeed cleanly with distinct vehicles/bypass rules
    const upiTx = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        registrationNumber: 'WB09AA1012',
        vehicleType: 'CAR_JEEP_VAN',
        laneId: 2,
        journeyType: 'SINGLE',
        paymentMode: 'UPI',
        upiId: 'driver@okaxis',
      });
    assert.equal(upiTx.status, 201);
    assert.ok(upiTx.body.data.transaction.payment_reference.startsWith('PGW-UPI-'));

    const cashTx = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        registrationNumber: 'WB09AA1013',
        vehicleType: 'CAR_JEEP_VAN',
        laneId: 2,
        journeyType: 'SINGLE',
        paymentMode: 'CASH',
        cashCollectedInr: 200,
      });
    assert.equal(cashTx.status, 201);
    assert.equal(cashTx.body.data.transaction.cash_collected_paise, 20000);
    assert.equal(cashTx.body.data.transaction.change_due_paise, 20000 - cashTx.body.data.transaction.final_amount_paise);

    const fastagVeh = await request(app)
      .post('/api/vehicles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        registrationNumber: 'WB09AA1014',
        vehicleType: 'CAR_JEEP_VAN',
        ownerName: 'Clean FASTag Driver',
        fastagId: 'FTAG-CLEAN-04',
        fastagBalanceInr: 500,
      });
    assert.equal(fastagVeh.status, 201);

    const fastagTx = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        registrationNumber: 'WB09AA1014',
        laneId: 1,
        journeyType: 'SINGLE',
        paymentMode: 'FASTAG',
      });
    assert.equal(fastagTx.status, 201);
    const remaining = db
      .prepare('SELECT fastag_balance_paise FROM vehicles WHERE id = ?')
      .get(fastagVeh.body.data.id).fastag_balance_paise;
    assert.equal(remaining, 50000 - fastagTx.body.data.transaction.final_amount_paise);
  });

  it('authenticates WebSocket connections, rejects invalid clients with 4001, and isolates broadcasts', async () => {
    stopSimulation();
    closeWebSocket();
    closeDb();

    const started = await startServer({ port: 0, host: '127.0.0.1', dbPath: ':memory:', serveStatic: false });
    try {
      const baseUrl = `http://127.0.0.1:${started.port}`;
      const wsUrl = `ws://127.0.0.1:${started.port}/ws`;

      const adminToken = await loginAs(started.app, 'admin', 'Admin@12345');

      // 1. Query token rejection for invalid token -> close 4001
      const badCloseCode = await new Promise((resolve) => {
        const ws = new WebSocket(`${wsUrl}?token=not.a.valid.jwt`);
        ws.on('close', (code) => resolve(code));
      });
      assert.equal(badCloseCode, 4001);

      // 2. Bad first-message AUTH -> close 4001
      const badMsgCloseCode = await new Promise((resolve, reject) => {
        const ws = new WebSocket(wsUrl);
        ws.on('open', () => ws.send(JSON.stringify({ type: 'AUTH', token: 'invalid' })));
        ws.on('close', (code) => resolve(code));
        ws.on('error', reject);
      });
      assert.equal(badMsgCloseCode, 4001);

      // 3. Valid query token client + valid AUTH message client + unauthenticated pending client
      const queryClientMsgs = [];
      const authMsgClientMsgs = [];
      const unauthClientMsgs = [];

      const wsQuery = await new Promise((resolve, reject) => {
        const ws = new WebSocket(`${wsUrl}?token=${encodeURIComponent(adminToken)}`);
        ws.on('message', (data) => {
          const parsed = JSON.parse(String(data));
          queryClientMsgs.push(parsed);
          if (parsed.type === 'CONNECTED') resolve(ws);
        });
        ws.on('error', reject);
      });

      const wsMsgAuth = await new Promise((resolve, reject) => {
        const ws = new WebSocket(wsUrl);
        ws.on('open', () => ws.send(JSON.stringify({ type: 'AUTH', token: adminToken })));
        ws.on('message', (data) => {
          const parsed = JSON.parse(String(data));
          authMsgClientMsgs.push(parsed);
          if (parsed.type === 'CONNECTED') resolve(ws);
        });
        ws.on('error', reject);
      });

      const wsUnauth = await new Promise((resolve, reject) => {
        const ws = new WebSocket(wsUrl);
        ws.on('message', (data) => unauthClientMsgs.push(JSON.parse(String(data))));
        ws.on('open', () => resolve(ws));
        ws.on('error', reject);
      });

      // Trigger a toll completion -> broadcasts TRANSACTION_CREATED
      const tollRes = await request(baseUrl)
        .post('/api/transactions')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          registrationNumber: 'WB99WS0001',
          vehicleType: 'CAR_JEEP_VAN',
          laneId: 2,
          journeyType: 'SINGLE',
          paymentMode: 'CASH',
          cashCollectedInr: 100,
        });
      assert.equal(tollRes.status, 201);

      await new Promise((r) => setTimeout(r, 150));

      assert.ok(queryClientMsgs.some((m) => m.type === 'TRANSACTION_CREATED'));
      assert.ok(authMsgClientMsgs.some((m) => m.type === 'TRANSACTION_CREATED'));
      assert.equal(unauthClientMsgs.length, 0, 'Unauthenticated WS client must never receive broadcasts');

      wsQuery.close();
      wsMsgAuth.close();
      wsUnauth.close();
    } finally {
      closeWebSocket();
      await new Promise((resolve) => started.server.close(resolve));
      closeDb();
    }
  });

  it('enforces forced first-login password change when enabled on bootstrap admin', async () => {
    const prevFlag = process.env.FORCE_ADMIN_PASSWORD_CHANGE;
    process.env.FORCE_ADMIN_PASSWORD_CHANGE = 'true';
    try {
      stopSimulation();
      closeDb();
      const guardedApp = createApp({ dbPath: ':memory:', seed: true });

      const loginRes = await request(guardedApp)
        .post('/api/auth/login')
        .send({ username: 'admin', password: 'Admin@12345' });
      assert.equal(loginRes.status, 200);
      assert.equal(loginRes.body.data.user.mustChangePassword, true);
      const token = loginRes.body.data.token;

      // Protected resource blocked until password changed
      const blockedRes = await request(guardedApp)
        .get('/api/vehicles')
        .set('Authorization', `Bearer ${token}`);
      assert.equal(blockedRes.status, 403);
      assert.equal(blockedRes.body.error.code, 'PASSWORD_CHANGE_REQUIRED');

      // Profile & change-password remain allowed
      const meRes = await request(guardedApp)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`);
      assert.equal(meRes.status, 200);

      const changeRes = await request(guardedApp)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPassword: 'Admin@12345', newPassword: 'NewAdmin@2026' });
      assert.equal(changeRes.status, 200);
      assert.equal(changeRes.body.data.message, 'Password updated successfully');

      const reloginRes = await request(guardedApp)
        .post('/api/auth/login')
        .send({ username: 'admin', password: 'NewAdmin@2026' });
      assert.equal(reloginRes.status, 200);
      assert.equal(reloginRes.body.data.user.mustChangePassword, false);

      const unlockedRes = await request(guardedApp)
        .get('/api/vehicles')
        .set('Authorization', `Bearer ${reloginRes.body.data.token}`);
      assert.equal(unlockedRes.status, 200);
    } finally {
      if (prevFlag === undefined) delete process.env.FORCE_ADMIN_PASSWORD_CHANGE;
      else process.env.FORCE_ADMIN_PASSWORD_CHANGE = prevFlag;
    }
  });

  it('persists generated JWT_SECRET in production when JWT_SECRET env var is unset', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tpms-jwt-test-'));
    const secretFile = path.join(tmpDir, '.jwt_secret');
    const envPath = path.resolve(__dirname, '../../src/config/env.js');

    try {
      const childEnv = {
        ...process.env,
        NODE_ENV: 'production',
        JWT_SECRET_FILE: secretFile,
      };
      delete childEnv.JWT_SECRET;

      const loadSecretScript = `const c = require(${JSON.stringify(envPath)}); process.stdout.write(c.jwtSecret);`;
      const firstSecret = execFileSync(process.execPath, ['-e', loadSecretScript], { env: childEnv, encoding: 'utf8' });
      const secondSecret = execFileSync(process.execPath, ['-e', loadSecretScript], { env: childEnv, encoding: 'utf8' });

      assert.ok(firstSecret.length >= 64);
      assert.equal(secondSecret, firstSecret);
      assert.equal(fs.readFileSync(secretFile, 'utf8').trim(), firstSecret);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('supports EXEMPT vehicles with zero toll and serves built frontend SPA routes in static mode', async () => {
    const adminToken = await loginAs(app, 'admin', 'Admin@12345');

    const exemptVeh = await request(app)
      .post('/api/vehicles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        registrationNumber: 'WB01EX0001',
        vehicleType: 'CAR_JEEP_VAN',
        ownerName: 'Ambulance / Emergency',
        status: 'EXEMPT',
      });
    assert.equal(exemptVeh.status, 201);
    assert.equal(exemptVeh.body.data.status, 'EXEMPT');

    const previewRes = await request(app)
      .post('/api/transactions/preview')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ registrationNumber: 'WB01EX0001', laneId: 1, journeyType: 'SINGLE', paymentMode: 'FASTAG' });
    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.body.data.isExempt, true);
    assert.equal(previewRes.body.data.amountPaise, 0);

    const tollRes = await request(app)
      .post('/api/transactions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ registrationNumber: 'WB01EX0001', laneId: 1, journeyType: 'SINGLE', paymentMode: 'FASTAG' });
    assert.equal(tollRes.status, 201);
    assert.equal(tollRes.body.data.transaction.final_amount_paise, 0);
    assert.equal(tollRes.body.data.transaction.payment_reference, 'EXEMPT-PASS');

    // Verify SPA static serving + React Router fallback
    const tmpStaticDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tpms-static-'));
    try {
      fs.writeFileSync(path.join(tmpStaticDir, 'index.html'), '<!doctype html><div id="root">TPMS Web</div>', 'utf8');
      closeDb();
      const staticApp = createApp({ dbPath: ':memory:', seed: false, staticDir: tmpStaticDir });
      const rootHtml = await request(staticApp).get('/');
      assert.equal(rootHtml.status, 200);
      assert.ok(rootHtml.text.includes('TPMS Web'));

      const spaFallback = await request(staticApp).get('/collect');
      assert.equal(spaFallback.status, 200);
      assert.ok(spaFallback.text.includes('TPMS Web'));

      const missingApi = await request(staticApp).get('/api/does-not-exist');
      assert.equal(missingApi.status, 404);
    } finally {
      closeDb();
      fs.rmSync(tmpStaticDir, { recursive: true, force: true });
    }
  });
});
