const http = require('http');
const path = require('path');
const config = require('./config/env');
const logger = require('./config/logger');
const { createApp } = require('./app');
const { initWebSocket } = require('./utils/websocket');
const { stopSimulation } = require('./services/simulationService');
const { closeDb } = require('./db/database');

function startServer({
  port = config.port,
  host = '127.0.0.1',
  dbPath = config.dbPath,
  staticDir = process.env.STATIC_DIR || path.resolve(__dirname, '../../frontend/dist'),
  serveStatic = process.env.SERVE_STATIC === 'true' || config.nodeEnv === 'production',
} = {}) {
  const app = createApp({
    dbPath,
    seed: true,
    staticDir: serveStatic ? staticDir : null,
  });

  const server = http.createServer(app);
  initWebSocket(server);

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, host, () => {
      const addr = server.address();
      logger.info(`Toll Plaza Backend listening on http://${host}:${addr.port}`);
      resolve({ app, server, port: addr.port, host });
    });
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    logger.error('Failed to start backend server', { error: err.message });
    process.exit(1);
  });

  const shutdown = () => {
    stopSimulation();
    closeDb();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { startServer };
