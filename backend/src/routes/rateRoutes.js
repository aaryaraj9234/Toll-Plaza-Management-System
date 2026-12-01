const express = require('express');
const rateService = require('../services/rateService');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', (req, res, next) => {
  try {
    const rates = rateService.listRates(req.query);
    res.json({ success: true, data: rates });
  } catch (err) {
    next(err);
  }
});

router.post('/', authorize('ADMIN'), (req, res, next) => {
  try {
    const created = rateService.createRate(req.body, req.user);
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', authorize('ADMIN'), (req, res, next) => {
  try {
    const updated = rateService.updateRate(Number(req.params.id), req.body, req.user);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
