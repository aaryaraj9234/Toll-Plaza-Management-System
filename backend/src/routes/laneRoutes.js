const express = require('express');
const laneService = require('../services/laneService');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', (_req, res, next) => {
  try {
    const lanes = laneService.listLanes();
    res.json({ success: true, data: lanes });
  } catch (err) {
    next(err);
  }
});

router.post('/', authorize('ADMIN'), (req, res, next) => {
  try {
    const created = laneService.createLane(req.body, req.user);
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', authorize('ADMIN', 'TOLL_OPERATOR'), (req, res, next) => {
  try {
    // Operators can only update lane status (OPEN/CLOSED/MAINTENANCE), not reassign or rename
    const payload = req.user.role === 'ADMIN' ? req.body : { status: req.body.status };
    const updated = laneService.updateLane(Number(req.params.id), payload, req.user);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
