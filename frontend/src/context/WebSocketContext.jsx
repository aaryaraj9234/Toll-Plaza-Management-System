import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { getAuthToken } from '../services/api';
import { subscribeStaticDemoEvents } from '../services/staticDemoServer';

const WebSocketContext = createContext(null);

export function WebSocketProvider({ children }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [lastEvent, setLastEvent] = useState(null);
  const [connected, setConnected] = useState(false);
  const wsRef = useRef(null);

  useEffect(() => {
    if (!user) {
      if (wsRef.current) wsRef.current.close();
      setConnected(false);
      return;
    }

    if (import.meta.env.VITE_STATIC_DEMO === 'true') {
      setConnected(true);
      const unsubscribe = subscribeStaticDemoEvents((data) => {
        setLastEvent(data);
        if (data.type === 'ALERT_CREATED' && data.payload && !data.payload.is_simulated) {
          const sev = data.payload.severity === 'CRITICAL' ? 'error' : 'warning';
          showToast(data.payload.message, sev, 6000);
        }
      });
      return () => {
        unsubscribe();
        setConnected(false);
      };
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const baseWsUrl = import.meta.env.VITE_WS_URL || `${protocol}//${window.location.host}/ws`;
    const token = getAuthToken();
    if (!token) return;
    const wsUrl = `${baseWsUrl}?token=${encodeURIComponent(token)}`;
    let active = true;
    let reconnectTimer = null;

    function connect() {
      if (!active) return;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => setConnected(true);
      ws.onclose = () => {
        setConnected(false);
        if (active) {
          reconnectTimer = setTimeout(connect, 3000);
        }
      };
      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          setLastEvent(data);
          if (data.type === 'ALERT_CREATED' && data.payload && !data.payload.is_simulated) {
            const sev = data.payload.severity === 'CRITICAL' ? 'error' : 'warning';
            showToast(data.payload.message, sev, 6000);
          }
        } catch {
          // ignore malformed messages
        }
      };
    }

    connect();
    return () => {
      active = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) wsRef.current.close();
    };
  }, [user, showToast]);

  return (
    <WebSocketContext.Provider value={{ lastEvent, connected }}>
      {children}
    </WebSocketContext.Provider>
  );
}

export function useWebSocket() {
  return useContext(WebSocketContext);
}
