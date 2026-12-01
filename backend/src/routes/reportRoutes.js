const express = require('express');
const reportService = require('../services/reportService');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/dashboard', (_req, res, next) => {
  try {
    const stats = reportService.getDashboardStats();
    res.json({ success: true, data: stats });
  } catch (err) {
    next(err);
  }
});

router.get('/summary', authorize('ADMIN', 'ACCOUNTANT', 'TOLL_OPERATOR'), (req, res, next) => {
  try {
    const data = reportService.getReports(req.query);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/export/csv', authorize('ADMIN', 'ACCOUNTANT', 'TOLL_OPERATOR'), (req, res, next) => {
  try {
    const csv = reportService.exportTransactionsCsv(req.query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="toll-transactions-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
