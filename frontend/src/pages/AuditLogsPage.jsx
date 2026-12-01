import React, { useEffect, useState } from 'react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import { formatDateTime } from '../utils/formatters';
import StatusBadge from '../components/StatusBadge';

export default function AuditLogsPage() {
  const { showToast } = useToast();
  const [logs, setLogs] = useState([]);

  useEffect(() => {
    api
      .get('/system/audit-logs?limit=150')
      .then((res) => setLogs(res.data.data))
      .catch((err) => showToast(err.message, 'error'));
  }, [showToast]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold">System Audit Trail</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Immutable log of logins, vehicle changes, toll rates, transactions, refunds, and settings updates
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs font-semibold uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <th className="py-3 px-4">Timestamp</th>
              <th className="py-3 px-4">User</th>
              <th className="py-3 px-4">Action</th>
              <th className="py-3 px-4">Entity</th>
              <th className="py-3 px-4">Description</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {logs.length === 0 ? (
              <tr><td colSpan={5} className="py-8 text-center text-slate-400">No audit entries yet.</td></tr>
            ) : (
              logs.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">{formatDateTime(l.created_at)}</td>
                  <td className="py-3 px-4 font-mono text-xs font-semibold">{l.username || 'SYSTEM'}</td>
                  <td className="py-3 px-4"><StatusBadge value="INFO" label={l.action} /></td>
                  <td className="py-3 px-4 text-xs text-slate-500">{l.entity_type} {l.entity_id ? `#${l.entity_id}` : ''}</td>
                  <td className="py-3 px-4 text-xs">{l.description}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
