const express = require('express');
const tollService = require('../services/tollService');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', (req, res, next) => {
  try {
    const result = tollService.listTransactions(req.query);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.post('/preview', authorize('ADMIN', 'TOLL_OPERATOR'), (req, res, next) => {
  try {
    const preview = tollService.calculateTollPreview(req.body, req.user);
    res.json({ success: true, data: preview });
  } catch (err) {
    next(err);
  }
});

router.post('/', authorize('ADMIN', 'TOLL_OPERATOR'), (req, res, next) => {
  try {
    const result = tollService.processToll(req.body, req.user);
    res.status(result.idempotentReplay ? 200 : 201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', (req, res, next) => {
  try {
    const details = tollService.getTransactionDetails(Number(req.params.id));
    res.json({ success: true, data: details });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/refund', authorize('ADMIN', 'ACCOUNTANT'), (req, res, next) => {
  try {
    const details = tollService.refundTransaction(Number(req.params.id), req.body.reason, req.user);
    res.json({ success: true, data: details });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
