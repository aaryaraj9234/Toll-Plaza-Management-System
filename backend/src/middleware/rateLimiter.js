const { AppError } = require('../utils/errors');

const allLimiters = [];

function loginRateLimiter(maxRequests = 30, windowMs = 60 * 1000) {
  const attemptsMap = new Map();
  allLimiters.push(attemptsMap);

  return (req, _res, next) => {
    if (process.env.NODE_ENV === 'test' && req.headers['x-test-rate-limit'] !== 'true') {
      return next();
    }
    const key = req.ip || 'local';
    const now = Date.now();
    const record = attemptsMap.get(key) || { count: 0, resetAt: now + windowMs };
    if (now > record.resetAt) {
      record.count = 0;
      record.resetAt = now + windowMs;
    }
    record.count += 1;
    attemptsMap.set(key, record);
    if (record.count > maxRequests) {
      return next(
        new AppError(429, 'Too many requests. Please wait a minute before trying again.', 'RATE_LIMITED')
      );
    }
    return next();
  };
}

function resetRateLimiters() {
  for (const map of allLimiters) {
    map.clear();
  }
}

module.exports = { loginRateLimiter, resetRateLimiters };
