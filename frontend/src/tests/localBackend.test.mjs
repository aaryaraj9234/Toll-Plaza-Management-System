import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { handleLocalBackendRequest, resetLocalDemoData, subscribeLocalEvents } from '../services/localBackend.js';

function req(method, url, data = undefined, token = null) {
  return handleLocalBackendRequest({
    method,
    url,
    data,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

describe('Frontend Unit Tests: GitHub Pages Local Backend Engine', () => {
  beforeEach(() => {
    resetLocalDemoData();
  });

  it('authenticates demo roles, enforces RBAC, and supports public vehicle self-registration', async () => {
    const adminLogin = await req('POST', '/auth/login', { username: 'admin', password: 'Admin@12345' });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.data.data.token;

    const opLogin = await req('POST', '/auth/login', { username: 'operator1', password: 'Operator@123' });
    const opToken = opLogin.data.data.token;

    await assert.rejects(
      () => req('GET', '/users', undefined, opToken),
      (err) => err.status === 403 && err.code === 'FORBIDDEN'
    );

    const regRes = await req('POST', '/public/register-vehicle', {
      registrationNumber: '22BH1234AA',
      vehicleType: 'CAR_JEEP_VAN',
      ownerName: 'GH Pages Driver',
      ownerPhone: '+91-9830011223',
      fastagId: 'FTAG-GHP-001',
    });
    assert.equal(regRes.status, 201);
    assert.equal(regRes.data.data.vehicle.status, 'INACTIVE');

    const approved = await req('POST', `/vehicles/${regRes.data.data.vehicle.id}/approve`, {}, adminToken);
    assert.equal(approved.status, 200);
    assert.equal(approved.data.data.status, 'ACTIVE');
  });

  it('processes FASTag & Cash tolls accurately, blocks insufficient funds, and isolates simulation', async () => {
    const opLogin = await req('POST', '/auth/login', { username: 'operator1', password: 'Operator@123' });
    const opToken = opLogin.data.data.token;

    const before = await req('GET', '/vehicles/lookup?regNumber=WB02AB1234', undefined, opToken);
    const initialBal = before.data.data.fastag_balance_paise;

    const toll = await req(
      'POST',
      '/transactions',
      { laneId: 1, registrationNumber: 'WB02AB1234', journeyType: 'SINGLE', paymentMode: 'FASTAG' },
      opToken
    );
    assert.equal(toll.status, 201);
    assert.equal(toll.data.data.transaction.final_amount_paise, 9500);

    const after = await req('GET', '/vehicles/lookup?regNumber=WB02AB1234', undefined, opToken);
    assert.equal(after.data.data.fastag_balance_paise, initialBal - 9500);

    await assert.rejects(
      () =>
        req(
          'POST',
          '/transactions',
          { laneId: 1, registrationNumber: 'DL01EF2345', journeyType: 'SINGLE', paymentMode: 'FASTAG' },
          opToken
        ),
      (err) => err.status === 402 && err.code === 'INSUFFICIENT_BALANCE'
    );

    const cash = await req(
      'POST',
      '/transactions',
      { laneId: 2, registrationNumber: 'WB14PQ4321', journeyType: 'SINGLE', paymentMode: 'CASH', cashCollectedPaise: 10000 },
      opToken
    );
    assert.equal(cash.status, 201);
    assert.equal(cash.data.data.transaction.change_due_paise, 500);

    const sim = await req('POST', '/simulation/trigger', {}, opToken);
    assert.equal(sim.status, 200);
    await req('POST', '/simulation/reset', {}, opToken);

    const afterReset = await req('GET', '/vehicles/lookup?regNumber=WB02AB1234', undefined, opToken);
    assert.equal(afterReset.data.data.fastag_balance_paise, initialBal - 9500);
  });

  it('emits real-time static events and restores demo defaults via POST /system/reset-demo', async () => {
    const adminLogin = await req('POST', '/auth/login', { username: 'admin', password: 'Admin@12345' });
    const adminToken = adminLogin.data.data.token;

    const events = [];
    const unsub = subscribeLocalEvents((ev) => events.push(ev));
    try {
      await req('POST', '/vehicles/1/recharge', { amountInr: 100 }, adminToken);
      const updated = await req('GET', '/vehicles/lookup?regNumber=WB02AB1234', undefined, adminToken);
      assert.equal(updated.data.data.fastag_balance_paise, 135000);

      await req('PUT', '/lanes/1', { status: 'CLOSED' }, adminToken);
      assert.ok(events.some((e) => e.type === 'ALERT_CREATED'));
      assert.ok(events.some((e) => e.type === 'LANE_UPDATED'));

      const resetRes = await req('POST', '/system/reset-demo', {}, adminToken);
      assert.equal(resetRes.status, 200);
      assert.ok(events.some((e) => e.type === 'SIMULATION_RESET'));

      const restored = await req('GET', '/vehicles/lookup?regNumber=WB02AB1234', undefined, adminToken);
      assert.equal(restored.data.data.fastag_balance_paise, 125000);

      const dash = await req('GET', '/reports/dashboard', undefined, adminToken);
      assert.equal(dash.status, 200);
      assert.ok(Array.isArray(dash.data.data.charts.byLane) && dash.data.data.charts.byLane.length === 6);
      assert.ok(Array.isArray(dash.data.data.recentAlerts));
      assert.ok(Array.isArray(dash.data.data.recentTransactions));
    } finally {
      unsub();
    }
  });
});
