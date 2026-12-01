const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');
const { getDb, createBackupFile } = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');
const { AppError } = require('../utils/errors');
const { recordAudit } = require('../utils/audit');
const { normalizeRegNumber, validateDateRange } = require('../utils/validators');
const { istDateExpr } = require('../utils/dateTime');

const router = express.Router();

router.use(authenticate);

router.get('/settings', (_req, res, next) => {
  try {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM system_settings ORDER BY setting_key ASC').all();
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

router.put('/settings', authorize('ADMIN'), (req, res, next) => {
  try {
    const updates = req.body?.settings;
    if (!updates || typeof updates !== 'object') {
      throw new AppError(400, 'settings object is required', 'INVALID_SETTINGS');
    }
    const db = getDb();
    const stmt = db.prepare(`
      INSERT INTO system_settings (setting_key, setting_value, updated_at)
      VALUES (?, ?, datetime('now'))
      ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = datetime('now')
    `);
    for (const [k, v] of Object.entries(updates)) {
      stmt.run(String(k).trim().toUpperCase(), String(v ?? '').trim());
    }

    recordAudit({
      userId: req.user.id,
      username: req.user.username,
      action: 'SETTINGS_UPDATED',
      entityType: 'SYSTEM',
      description: `Updated system settings: ${Object.keys(updates).join(', ')}`,
    });

    const rows = db.prepare('SELECT * FROM system_settings ORDER BY setting_key ASC').all();
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

router.get('/audit-logs', authorize('ADMIN', 'ACCOUNTANT'), (req, res, next) => {
  try {
    const db = getDb();
    const startDate = req.query.startDate ? String(req.query.startDate).trim() : '';
    const endDate = req.query.endDate ? String(req.query.endDate).trim() : '';
    validateDateRange(startDate, endDate);

    const pageNum = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const offset = (pageNum - 1) * pageSize;

    const action = req.query.action ? String(req.query.action).trim() : '';
    let where = 'WHERE 1=1';
    const params = [];
    if (action) {
      where += ' AND action = ?';
      params.push(action);
    }
    if (startDate) {
      where += ` AND ${istDateExpr('created_at')} >= date(?)`;
      params.push(startDate);
    }
    if (endDate) {
      where += ` AND ${istDateExpr('created_at')} <= date(?)`;
      params.push(endDate);
    }

    const total = db.prepare(`SELECT COUNT(*) AS cnt FROM audit_logs ${where}`).get(...params).cnt;
    const items = db
      .prepare(`SELECT * FROM audit_logs ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
      .all(...params, pageSize, offset);

    res.json({
      success: true,
      data: {
        items,
        pagination: {
          page: pageNum,
          limit: pageSize,
          total,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/backup', authorize('ADMIN'), (_req, res, next) => {
  try {
    const tmpFile = path.join(os.tmpdir(), `tpms-backup-${Date.now()}.db`);
    createBackupFile(tmpFile);
    res.download(tmpFile, `toll-plaza-backup-${new Date().toISOString().slice(0, 10)}.db`, (err) => {
      try {
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      } catch {
        // ignore cleanup error
      }
      if (err && !res.headersSent) next(err);
    });
  } catch (err) {
    next(err);
  }
});

// Honest ANPR simulation / filename-hint + explicit manual fallback (no fake OCR claims)
router.post('/anpr/analyze', authorize('ADMIN', 'TOLL_OPERATOR'), (req, res) => {
  const filename = String(req.body?.filename || '').toUpperCase();
  const match = filename.match(/([A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{1,4})/);
  if (match) {
    const candidate = normalizeRegNumber(match[1]);
    const db = getDb();
    const vehicle = db.prepare('SELECT * FROM vehicles WHERE registration_number = ?').get(candidate) || null;
    return res.json({
      success: true,
      data: {
        detected: true,
        source: 'FILENAME_PATTERN_DEMO',
        registrationNumber: candidate,
        confidence: 0.92,
        manualVerificationRequired: true,
        vehicle,
        note: 'Prototype ANPR mode: extracted plate from sample filename metadata. Please verify manually before billing.',
      },
    });
  }

  return res.json({
    success: true,
    data: {
      detected: false,
      source: 'MANUAL_FALLBACK',
      registrationNumber: '',
      confidence: 0,
      manualVerificationRequired: true,
      vehicle: null,
      note: 'Offline desktop prototype does not bundle native ANPR OCR hardware/models. Please enter or correct the registration number manually.',
    },
  });
});

module.exports = router;
