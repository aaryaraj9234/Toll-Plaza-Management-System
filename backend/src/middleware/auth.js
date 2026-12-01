const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { getDb } = require('../db/database');
const { AppError } = require('../utils/errors');

function authenticate(req, _res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return next(new AppError(401, 'Authentication token required', 'UNAUTHORIZED'));
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new AppError(401, 'Authentication token required', 'UNAUTHORIZED'));
  }

  try {
    const payload = jwt.verify(token, config.jwtSecret);
    const db = getDb();
    const user = db
      .prepare('SELECT id, username, full_name, email, role, status FROM users WHERE id = ?')
      .get(payload.userId);

    if (!user) {
      return next(new AppError(401, 'User account no longer exists', 'UNAUTHORIZED'));
    }
    if (user.status !== 'ACTIVE') {
      return next(new AppError(403, `Account is ${user.status.toLowerCase()}`, 'ACCOUNT_INACTIVE'));
    }

    req.user = user;
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new AppError(401, 'Session expired. Please login again.', 'TOKEN_EXPIRED'));
    }
    return next(new AppError(401, 'Invalid authentication token', 'INVALID_TOKEN'));
  }
}

function authorize(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'Authentication required', 'UNAUTHORIZED'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(
          403,
          `Access denied. Required role: ${allowedRoles.join(' or ')}`,
          'FORBIDDEN'
        )
      );
    }
    return next();
  };
}

module.exports = { authenticate, authorize };
