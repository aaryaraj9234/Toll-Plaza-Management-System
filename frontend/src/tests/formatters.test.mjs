import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatINR, normalizeRegInput, isValidIndianReg } from '../utils/formatters.js';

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
});
