const express = require('express');
const vehicleService = require('../services/vehicleService');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', (req, res, next) => {
  try {
    const result = vehicleService.listVehicles(req.query);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.get('/lookup', (req, res, next) => {
  try {
    if (req.query.fastagId) {
      const vehicle = vehicleService.lookupVehicleByFastag(req.query.fastagId);
      return res.json({ success: true, data: vehicle });
    }
    const vehicle = vehicleService.lookupVehicleByReg(req.query.regNumber || '');
    return res.json({ success: true, data: vehicle });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', (req, res, next) => {
  try {
    const details = vehicleService.getVehicleById(Number(req.params.id));
    res.json({ success: true, data: details });
  } catch (err) {
    next(err);
  }
});

router.post('/', authorize('ADMIN', 'TOLL_OPERATOR'), (req, res, next) => {
  try {
    const created = vehicleService.createVehicle(req.body, req.user);
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', authorize('ADMIN'), (req, res, next) => {
  try {
    const updated = vehicleService.updateVehicle(Number(req.params.id), req.body, req.user);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', authorize('ADMIN'), (req, res, next) => {
  try {
    const result = vehicleService.deleteVehicle(Number(req.params.id), req.user);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/recharge', authorize('ADMIN'), (req, res, next) => {
  try {
    const result = vehicleService.rechargeFastag(
      Number(req.params.id),
      req.body.amountInr,
      req.body.description,
      req.user
    );
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/approve', authorize('ADMIN'), (req, res, next) => {
  try {
    const updated = vehicleService.approvePendingVehicle(Number(req.params.id), req.user);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/reject', authorize('ADMIN'), (req, res, next) => {
  try {
    const result = vehicleService.rejectPendingVehicle(Number(req.params.id), req.user);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
