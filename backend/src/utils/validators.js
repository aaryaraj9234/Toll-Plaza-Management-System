const { AppError } = require('./errors');

const VEHICLE_TYPES = [
  'CAR_JEEP_VAN',
  'LCV',
  'BUS',
  'TRUCK',
  'THREE_AXLE',
  'MULTI_AXLE',
  'HEAVY_MACHINERY',
];

const JOURNEY_TYPES = ['SINGLE', 'RETURN', 'MONTHLY_PASS'];
const PAYMENT_MODES = ['CASH', 'FASTAG', 'UPI', 'CARD'];
const USER_ROLES = ['ADMIN', 'TOLL_OPERATOR', 'ACCOUNTANT'];
const LANE_TYPES = ['FASTAG', 'CASH', 'HYBRID', 'VIP'];
const LANE_STATUSES = ['OPEN', 'CLOSED', 'MAINTENANCE'];
const VEHICLE_STATUSES = ['ACTIVE', 'BLOCKED', 'INACTIVE', 'EXEMPT'];

// Standard Indian Registration (e.g., WB02AB1234, DL01C1234, 22BH1234AA)
const INDIAN_REG_REGEX = /^([A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{1,4}|[0-9]{2}BH[0-9]{4}[A-Z]{1,2})$/;

function normalizeRegNumber(reg) {
  if (typeof reg !== 'string') return '';
  return reg.replace(/[\s-]+/g, '').toUpperCase().trim();
}

function validateRegNumber(reg) {
  const normalized = normalizeRegNumber(reg);
  if (!normalized || !INDIAN_REG_REGEX.test(normalized)) {
    throw new AppError(
      400,
      'Invalid Indian vehicle registration number format (e.g., WB02AB1234 or 22BH1234AA)',
      'INVALID_REG_NUMBER'
    );
  }
  return normalized;
}

function validatePasswordStrength(password) {
  if (typeof password !== 'string' || password.length < 8) {
    throw new AppError(400, 'Password must be at least 8 characters long', 'WEAK_PASSWORD');
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new AppError(
      400,
      'Password must include uppercase, lowercase, and numeric characters',
      'WEAK_PASSWORD'
    );
  }
}

function toPaise(amountInr) {
  const num = Number(amountInr);
  if (!Number.isFinite(num) || num < 0) {
    throw new AppError(400, 'Monetary amount must be a non-negative number', 'INVALID_AMOUNT');
  }
  return Math.round(num * 100);
}

function paiseToInr(paise) {
  return Number((Number(paise || 0) / 100).toFixed(2));
}

function formatInr(paise) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
  }).format(paiseToInr(paise));
}

function assertEnum(value, allowed, fieldName) {
  if (!allowed.includes(value)) {
    throw new AppError(
      400,
      `Invalid ${fieldName}. Allowed values: ${allowed.join(', ')}`,
      'INVALID_ENUM'
    );
  }
  return value;
}

function validateEmail(email) {
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    throw new AppError(400, 'Invalid email address', 'INVALID_EMAIL');
  }
  return email.trim().toLowerCase();
}

function validateDateRange(startDate, endDate) {
  if (startDate && !/^\d{4}-\d{2}-\d{2}/.test(startDate)) {
    throw new AppError(400, 'Invalid startDate format (expected YYYY-MM-DD)', 'INVALID_DATE');
  }
  if (endDate && !/^\d{4}-\d{2}-\d{2}/.test(endDate)) {
    throw new AppError(400, 'Invalid endDate format (expected YYYY-MM-DD)', 'INVALID_DATE');
  }
  if (startDate && endDate && startDate > endDate) {
    throw new AppError(400, 'startDate cannot be after endDate', 'INVALID_DATE_RANGE');
  }
}

module.exports = {
  VEHICLE_TYPES,
  JOURNEY_TYPES,
  PAYMENT_MODES,
  USER_ROLES,
  LANE_TYPES,
  LANE_STATUSES,
  VEHICLE_STATUSES,
  normalizeRegNumber,
  validateRegNumber,
  validatePasswordStrength,
  toPaise,
  paiseToInr,
  formatInr,
  assertEnum,
  validateEmail,
  validateDateRange,
};
