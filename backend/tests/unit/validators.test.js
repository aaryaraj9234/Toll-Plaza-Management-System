const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  validateRegNumber,
  normalizeRegNumber,
  validatePasswordStrength,
  toPaise,
  paiseToInr,
  validateDateRange,
} = require('../../src/utils/validators');

describe('Unit Tests: Validators & Financial Math (V-Model)', () => {
  it('normalizes and validates standard Indian vehicle registration numbers', () => {
    assert.equal(normalizeRegNumber(' wb-02 ab 1234 '), 'WB02AB1234');
    assert.equal(validateRegNumber('WB02AB1234'), 'WB02AB1234');
    assert.equal(validateRegNumber('22BH1234AA'), '22BH1234AA');
  });

  it('rejects invalid registration numbers', () => {
    assert.throws(() => validateRegNumber('INVALID'));
    assert.throws(() => validateRegNumber('12345'));
    assert.throws(() => validateRegNumber(''));
  });

  it('enforces strong password policy', () => {
    assert.throws(() => validatePasswordStrength('weak'));
    assert.throws(() => validatePasswordStrength('alllowercase1'));
    assert.throws(() => validatePasswordStrength('NoNumbersHere'));
    assert.doesNotThrow(() => validatePasswordStrength('Strong@123'));
  });

  it('converts INR to integer paise accurately without float drift', () => {
    assert.equal(toPaise(95), 9500);
    assert.equal(toPaise(145.5), 14550);
    assert.equal(toPaise('19.99'), 1999);
    assert.equal(paiseToInr(1999), 19.99);
    assert.throws(() => toPaise(-10));
  });

  it('validates report date ranges', () => {
    assert.doesNotThrow(() => validateDateRange('2026-10-01', '2026-10-31'));
    assert.throws(() => validateDateRange('2026-10-31', '2026-10-01'));
    assert.throws(() => validateDateRange('bad-date', '2026-10-01'));
  });
});
