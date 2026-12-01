const express = require('express');
const alertService = require('../services/alertService');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', (req, res, next) => {
  try {
    const result = alertService.listAlerts({
      alertType: req.query.alertType,
      isRead: req.query.isRead,
      includeSimulated: req.query.includeSimulated !== 'false',
      limit: req.query.limit,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.patch('/read-all', (_req, res, next) => {
  try {
    const result = alertService.markAllRead();
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/read', (req, res, next) => {
  try {
    const alert = alertService.markAlertRead(Number(req.params.id));
    res.json({ success: true, data: alert });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
