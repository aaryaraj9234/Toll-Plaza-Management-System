const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { initDb, getDb } = require('./db/database');
const { seedDatabase } = require('./db/seed');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const vehicleRoutes = require('./routes/vehicleRoutes');
const rateRoutes = require('./routes/rateRoutes');
const laneRoutes = require('./routes/laneRoutes');
const tollRoutes = require('./routes/tollRoutes');
const alertRoutes = require('./routes/alertRoutes');
const reportRoutes = require('./routes/reportRoutes');
const simulationRoutes = require('./routes/simulationRoutes');
const systemRoutes = require('./routes/systemRoutes');
const publicRoutes = require('./routes/publicRoutes');

const DEFAULT_STATIC_DIR = path.resolve(__dirname, '../../frontend/dist');

function createApp({
  dbPath,
  seed = true,
  staticDir =
    process.env.NODE_ENV === 'production' || process.env.SERVE_STATIC === 'true'
      ? process.env.STATIC_DIR || DEFAULT_STATIC_DIR
      : null,
} = {}) {
  const db = initDb(dbPath);
  if (seed) {
    seedDatabase(db);
  }

  const app = express();
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    })
  );
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    const dbCheck = getDb().prepare('SELECT 1 AS ok').get();
    res.json({
      success: true,
      data: {
        status: 'UP',
        database: dbCheck.ok === 1 ? 'CONNECTED' : 'ERROR',
        timestamp: new Date().toISOString(),
      },
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/public', publicRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/vehicles', vehicleRoutes);
  app.use('/api/rates', rateRoutes);
  app.use('/api/lanes', laneRoutes);
  app.use('/api/transactions', tollRoutes);
  app.use('/api/alerts', alertRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/simulation', simulationRoutes);
  app.use('/api/system', systemRoutes);

  if (staticDir && fs.existsSync(staticDir)) {
    app.use(express.static(staticDir));
    app.get(/^(?!\/api|\/ws).*/, (_req, res) => {
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
