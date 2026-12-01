import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatINR, normalizeRegInput, isValidIndianReg, computeChangeDuePaise } from '../utils/formatters.js';

describe('Frontend Unit Tests: Formatters & Validation', () => {
  it('formats paise into Indian Rupee currency string', () => {
    const formatted = formatINR(9500);
    assert.ok(formatted.includes('95.00'));
    assert.ok(formatted.includes('₹'));
  });

  it('normalizes and validates Indian vehicle registration numbers', () => {
    assert.equal(normalizeRegInput(' wb 02 ab-1234 '), 'WB02AB1234');
    assert.equal(isValidIndianReg('WB02AB1234'), true);
    assert.equal(isValidIndianReg('22BH1234AA'), true);
    assert.equal(isValidIndianReg('INVALID123'), false);
  });

  it('computes cash change due in paise and rejects shortfall', () => {
    assert.deepEqual(computeChangeDuePaise('100', 9500), { valid: true, cashPaise: 10000, changePaise: 500 });
    assert.deepEqual(computeChangeDuePaise('50', 9500), { valid: false, cashPaise: 5000, changePaise: 0 });
  });
});
