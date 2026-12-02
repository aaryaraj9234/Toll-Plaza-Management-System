import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { handleStaticDemoRequest, resetStaticDemoState } from '../services/staticDemoServer.js';

function req(method, url, data = undefined, token = null) {
  return handleStaticDemoRequest({
    method,
    url,
    data,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

describe('Frontend Unit Tests: GitHub Pages Static Demo Engine', () => {
  beforeEach(() => {
    resetStaticDemoState();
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
});
