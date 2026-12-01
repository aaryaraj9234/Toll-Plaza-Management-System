const { AppError } = require('../utils/errors');

const attemptsMap = new Map();

function loginRateLimiter(maxRequests = 30, windowMs = 60 * 1000) {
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
        new AppError(429, 'Too many login requests. Please wait a minute before trying again.', 'RATE_LIMITED')
      );
    }
    return next();
  };
}

module.exports = { loginRateLimiter };
