const express = require('express');
const userService = require('../services/userService');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', authorize('ADMIN', 'ACCOUNTANT'), (req, res, next) => {
  try {
    const users = userService.listUsers(req.query);
    res.json({ success: true, data: users });
  } catch (err) {
    next(err);
  }
});

router.post('/', authorize('ADMIN'), (req, res, next) => {
  try {
    const created = userService.createUser(req.body, req.user);
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', authorize('ADMIN'), (req, res, next) => {
  try {
    const updated = userService.updateUser(Number(req.params.id), req.body, req.user);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
