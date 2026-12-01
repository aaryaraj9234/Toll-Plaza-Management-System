const jwt = require('jsonwebtoken');
const { WebSocketServer } = require('ws');
const config = require('../config/env');
const { getDb } = require('../db/database');
const logger = require('../config/logger');

let wss = null;

function verifyWsToken(token) {
  if (!token) return null;
  try {
    const payload = jwt.verify(String(token).trim(), config.jwtSecret);
    const user = getDb()
      .prepare('SELECT id, username, role, status FROM users WHERE id = ?')
      .get(payload.userId);
    if (!user || user.status !== 'ACTIVE') return null;
    return user;
  } catch {
    return null;
  }
}

function initWebSocket(server) {
  wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (ws, req) => {
    ws.isAuthenticated = false;
    ws.user = null;

    let queryToken = null;
    try {
      const parsedUrl = new URL(req.url || '/ws', 'http://localhost');
      queryToken = parsedUrl.searchParams.get('token');
    } catch {
      queryToken = null;
    }

    if (queryToken) {
      const user = verifyWsToken(queryToken);
      if (!user) {
        ws.close(4001, 'Invalid or expired authentication token');
        return;
      }
      ws.isAuthenticated = true;
      ws.user = user;
      ws.send(JSON.stringify({ type: 'CONNECTED', timestamp: new Date().toISOString() }));
    } else {
      const authTimeout = setTimeout(() => {
        if (!ws.isAuthenticated && ws.readyState === 1) {
          ws.close(4001, 'Authentication required');
        }
      }, 3000);

      ws.on('message', (raw) => {
        if (ws.isAuthenticated) return;
        try {
          const msg = JSON.parse(String(raw));
          if (msg?.type === 'AUTH' && msg?.token) {
            const user = verifyWsToken(msg.token);
            if (user) {
              clearTimeout(authTimeout);
              ws.isAuthenticated = true;
              ws.user = user;
              ws.send(JSON.stringify({ type: 'CONNECTED', timestamp: new Date().toISOString() }));
              return;
            }
          }
        } catch {
          // fall through to reject
        }
        clearTimeout(authTimeout);
        ws.close(4001, 'Invalid authentication message');
      });

      ws.on('close', () => clearTimeout(authTimeout));
    }

    ws.on('error', (err) => {
      logger.warn('WebSocket client error', { error: err.message });
    });
  });
  logger.info('WebSocket server attached at /ws (authenticated)');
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
    if (client.readyState === 1 && client.isAuthenticated === true) {
      try {
        client.send(message);
      } catch {
        // ignore broken socket
      }
    }
  }
}

function closeWebSocket() {
  if (!wss) return;
  for (const client of wss.clients) {
    try {
      client.terminate();
    } catch {
      // ignore
    }
  }
  wss.close();
  wss = null;
}

module.exports = { initWebSocket, broadcastEvent, verifyWsToken, closeWebSocket };
