import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getVisibleNavItems } from '../constants/navigation.js';

describe('Frontend Unit Tests: Role-Based Navigation Visibility', () => {
  it('shows all management sections including User Management and Audit Logs to ADMIN', () => {
    const routes = getVisibleNavItems('ADMIN').map((i) => i.to);
    assert.ok(routes.includes('/users'));
    assert.ok(routes.includes('/audit-logs'));
    assert.ok(routes.includes('/collect'));
    assert.ok(routes.includes('/simulation'));
    assert.ok(routes.includes('/settings'));
    assert.equal(routes.length, 13);
  });

  it('hides User Management and Audit Logs from TOLL_OPERATOR while keeping booth operations', () => {
    const routes = getVisibleNavItems('TOLL_OPERATOR').map((i) => i.to);
    assert.equal(routes.includes('/users'), false);
    assert.equal(routes.includes('/audit-logs'), false);
    assert.ok(routes.includes('/collect'));
    assert.ok(routes.includes('/lanes'));
    assert.ok(routes.includes('/simulation'));
    assert.ok(routes.includes('/anpr-rfid'));
    assert.ok(routes.includes('/reports'));
  });

  it('hides Toll Collection, Lanes, Simulation, ANPR and User Management from ACCOUNTANT while keeping Audit Logs and Reports', () => {
    const routes = getVisibleNavItems('ACCOUNTANT').map((i) => i.to);
    assert.equal(routes.includes('/users'), false);
    assert.equal(routes.includes('/collect'), false);
    assert.equal(routes.includes('/lanes'), false);
    assert.equal(routes.includes('/simulation'), false);
    assert.equal(routes.includes('/anpr-rfid'), false);
    assert.ok(routes.includes('/audit-logs'));
    assert.ok(routes.includes('/reports'));
    assert.ok(routes.includes('/transactions'));
  });

  it('returns no navigation items when role is missing or unrecognized', () => {
    assert.deepEqual(getVisibleNavItems(null), []);
    assert.deepEqual(getVisibleNavItems(undefined), []);
    assert.deepEqual(getVisibleNavItems('GUEST'), []);
  });
});
