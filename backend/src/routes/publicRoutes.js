const express = require('express');
const vehicleService = require('../services/vehicleService');
const { loginRateLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.post('/register-vehicle', loginRateLimiter(15, 60 * 1000), (req, res, next) => {
  try {
    const result = vehicleService.registerVehiclePublic(req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
