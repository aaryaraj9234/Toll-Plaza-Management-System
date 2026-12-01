const express = require('express');
const authService = require('../services/authService');
const { authenticate } = require('../middleware/auth');
const { loginRateLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.post('/login', loginRateLimiter(), (req, res, next) => {
  try {
    const result = authService.login(req.body.username, req.body.password);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', authenticate, (_req, res) => {
  res.json({ success: true, data: { message: 'Logged out successfully' } });
});

router.get('/me', authenticate, (req, res, next) => {
  try {
    const user = authService.getProfile(req.user.id);
    res.json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
});

router.post('/change-password', authenticate, (req, res, next) => {
  try {
    const result = authService.changePassword(
      req.user.id,
      req.body.currentPassword,
      req.body.newPassword
    );
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
