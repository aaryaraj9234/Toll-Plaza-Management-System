const { WebSocketServer } = require('ws');
const logger = require('../config/logger');

let wss = null;

function initWebSocket(server) {
  wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (ws) => {
    ws.send(JSON.stringify({ type: 'CONNECTED', timestamp: new Date().toISOString() }));
    ws.on('error', (err) => {
      logger.warn('WebSocket client error', { error: err.message });
    });
  });
  logger.info('WebSocket server attached at /ws');
  return wss;
}

function broadcastEvent(type, payload) {
  if (!wss) return;
  const message = JSON.stringify({
    type,
    payload,
    timestamp: new Date().toISOString(),
  });
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      try {
        client.send(message);
      } catch {
        // ignore broken socket
      }
    }
  }
}

module.exports = { initWebSocket, broadcastEvent };
