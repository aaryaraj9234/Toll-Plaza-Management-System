const crypto = require('crypto');
const { AppError } = require('../utils/errors');

const UPI_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/;

function extractCardLast4(cardLast4, cardNumber) {
  if (cardLast4 !== undefined && cardLast4 !== null && String(cardLast4).trim() !== '') {
    const clean = String(cardLast4).replace(/\s+/g, '');
    if (!/^\d{4}$/.test(clean)) {
      throw new AppError(400, 'Card last 4 digits must be exactly 4 numeric digits', 'INVALID_CARD_DETAILS');
    }
    return clean;
  }
  if (cardNumber !== undefined && cardNumber !== null && String(cardNumber).trim() !== '') {
    const digits = String(cardNumber).replace(/[\s-]+/g, '');
    if (!/^\d{12,19}$/.test(digits)) {
      throw new AppError(400, 'Card number must be 12 to 19 numeric digits', 'INVALID_CARD_DETAILS');
    }
    // Never retain or log the full PAN; keep only last 4 digits
    return digits.slice(-4);
  }
  throw new AppError(400, 'Card last 4 digits are required for CARD payments', 'INVALID_CARD_DETAILS');
}

function validateUpiId(upiId) {
  const clean = String(upiId || '').trim().toLowerCase();
  if (!UPI_REGEX.test(clean)) {
    throw new AppError(400, 'Valid UPI ID is required (e.g. driver@okaxis)', 'INVALID_UPI_ID');
  }
  return clean;
}

/**
 * Local simulated Bank/Payment Gateway (SRS FR-4 / Section 3.6 prototype boundary).
 * Deterministic test hooks:
 *  - UPI starting with "decline@" or "fail@" -> DECLINED
 *  - UPI starting with "timeout@" -> TIMEOUT
 *  - Card last4 === "0000" -> DECLINED
 *  - Card last4 === "9999" -> TIMEOUT
 */
function requestPayment({ mode, amountPaise, reference, cardLast4, cardNumber, upiId, failureProbability = 0 }) {
  if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
    throw new AppError(400, 'Payment amount must be positive', 'INVALID_AMOUNT');
  }

  const refSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();

  if (mode === 'UPI') {
    const cleanUpi = validateUpiId(upiId);
    if (cleanUpi.startsWith('decline@') || cleanUpi.startsWith('fail@')) {
      return {
        status: 'DECLINED',
        paymentReference: null,
        reason: `UPI payment declined by issuer bank (${cleanUpi})`,
      };
    }
    if (cleanUpi.startsWith('timeout@')) {
      return {
        status: 'TIMEOUT',
        paymentReference: null,
        reason: `UPI payment gateway timed out awaiting response (${cleanUpi})`,
      };
    }
    if (failureProbability > 0 && Math.random() < failureProbability) {
      return {
        status: 'TIMEOUT',
        paymentReference: null,
        reason: 'Simulated UPI gateway timeout',
      };
    }
    return {
      status: 'APPROVED',
      paymentReference: `PGW-UPI-${reference || refSuffix}-${refSuffix}`,
      maskedInstrument: cleanUpi,
    };
  }

  if (mode === 'CARD') {
    const last4 = extractCardLast4(cardLast4, cardNumber);
    if (last4 === '0000') {
      return {
        status: 'DECLINED',
        paymentReference: null,
        reason: 'Card payment declined by issuer bank (****0000)',
      };
    }
    if (last4 === '9999') {
      return {
        status: 'TIMEOUT',
        paymentReference: null,
        reason: 'Card payment gateway timed out (****9999)',
      };
    }
    if (failureProbability > 0 && Math.random() < failureProbability) {
      return {
        status: 'DECLINED',
        paymentReference: null,
        reason: 'Simulated card bank decline',
      };
    }
    return {
      status: 'APPROVED',
      paymentReference: `PGW-CARD-${last4}-${refSuffix}`,
      cardLast4: last4,
      maskedInstrument: `****${last4}`,
    };
  }

  throw new AppError(400, `Unsupported gateway mode: ${mode}`, 'UNSUPPORTED_PAYMENT_MODE');
}

module.exports = {
  requestPayment,
  extractCardLast4,
  validateUpiId,
};
