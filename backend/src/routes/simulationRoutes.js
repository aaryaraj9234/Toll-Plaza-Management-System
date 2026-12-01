const express = require('express');
const simulationService = require('../services/simulationService');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/status', (_req, res, next) => {
  try {
    res.json({ success: true, data: simulationService.getSimulationStats() });
  } catch (err) {
    next(err);
  }
});

router.post('/start', authorize('ADMIN', 'TOLL_OPERATOR'), (req, res, next) => {
  try {
    const data = simulationService.startSimulation(req.body, req.user);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/pause', authorize('ADMIN', 'TOLL_OPERATOR'), (_req, res, next) => {
  try {
    res.json({ success: true, data: simulationService.pauseSimulation() });
  } catch (err) {
    next(err);
  }
});

router.post('/resume', authorize('ADMIN', 'TOLL_OPERATOR'), (req, res, next) => {
  try {
    res.json({ success: true, data: simulationService.resumeSimulation(req.user) });
  } catch (err) {
    next(err);
  }
});

router.post('/stop', authorize('ADMIN', 'TOLL_OPERATOR'), (_req, res, next) => {
  try {
    res.json({ success: true, data: simulationService.stopSimulation() });
  } catch (err) {
    next(err);
  }
});

router.post('/trigger', authorize('ADMIN', 'TOLL_OPERATOR'), (req, res, next) => {
  try {
    const evt = simulationService.triggerSingleArrival(req.user, req.body);
    res.json({ success: true, data: evt });
  } catch (err) {
    next(err);
  }
});

router.post('/reset', authorize('ADMIN', 'TOLL_OPERATOR'), (_req, res, next) => {
  try {
    res.json({ success: true, data: simulationService.resetSimulationData() });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
