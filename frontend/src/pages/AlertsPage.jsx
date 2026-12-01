import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, Check } from 'lucide-react';
import api from '../services/api';
import { useWebSocket } from '../context/WebSocketContext';
import { useToast } from '../context/ToastContext';
import { formatDateTime } from '../utils/formatters';
import { ALERT_TYPE_LABELS } from '../constants/enums';
import StatusBadge from '../components/StatusBadge';

export default function AlertsPage() {
  const { lastEvent } = useWebSocket();
  const { showToast } = useToast();
  const [alerts, setAlerts] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [typeFilter, setTypeFilter] = useState('');
  const [onlyUnread, setOnlyUnread] = useState(false);

  const loadAlerts = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (typeFilter) params.set('alertType', typeFilter);
      if (onlyUnread) params.set('isRead', '0');
      const res = await api.get(`/alerts?${params.toString()}`);
      setAlerts(res.data.data.items);
      setUnreadCount(res.data.data.unreadCount);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }, [typeFilter, onlyUnread, showToast]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  useEffect(() => {
    if (lastEvent?.type === 'ALERT_CREATED') {
      loadAlerts();
    }
  }, [lastEvent, loadAlerts]);

  const markRead = async (id) => {
    try {
      await api.patch(`/alerts/${id}/read`);
      loadAlerts();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const markAllRead = async () => {
    try {
      await api.patch('/alerts/read-all');
      showToast('All alerts marked as read', 'success');
      loadAlerts();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Alerts & Notifications Center</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Monitors blocked vehicle arrivals, insufficient FASTag balances, and 5-minute duplicate charges
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            onClick={markAllRead}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-navy-700 hover:bg-navy-800 text-white text-sm font-semibold"
          >
            <CheckCheck className="h-4 w-4" />
            Mark All Read ({unreadCount})
          </button>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center gap-4">
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
        >
          <option value="">All Alert Types</option>
          {Object.entries(ALERT_TYPE_LABELS).map(([k, lbl]) => (
            <option key={k} value={k}>{lbl}</option>
          ))}
        </select>
        <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={onlyUnread}
            onChange={(e) => setOnlyUnread(e.target.checked)}
          />
          Unread only
        </label>
      </div>

      <div className="space-y-3">
        {alerts.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center text-slate-400">
            <Bell className="h-8 w-8 mx-auto mb-2 opacity-50" />
            No alerts match the current filter.
          </div>
        ) : (
          alerts.map((a) => (
            <div
              key={a.id}
              className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-4 transition ${
                a.is_read === 0
                  ? 'border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
              }`}
            >
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge value={a.severity} />
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {ALERT_TYPE_LABELS[a.alert_type] || a.alert_type}
                  </span>
                  {a.lane_number && <StatusBadge value="CASH" label={`Lane ${a.lane_number}`} />}
                  {a.is_simulated === 1 && <StatusBadge value="INFO" label="SIMULATED" />}
                </div>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{a.message}</p>
                <p className="text-xs text-slate-400">{formatDateTime(a.created_at)}</p>
              </div>
              {a.is_read === 0 && (
                <button
                  onClick={() => markRead(a.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Check className="h-3.5 w-3.5" />
                  Mark Read
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
