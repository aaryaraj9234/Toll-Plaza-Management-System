import React, { useEffect, useState } from 'react';
import { Download, Save, KeyRound, RotateCcw } from 'lucide-react';
import api, { IS_STATIC_MODE } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function SettingsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'ADMIN';

  const [settings, setSettings] = useState({});
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '' });

  useEffect(() => {
    api.get('/system/settings').then((res) => {
      const obj = {};
      for (const row of res.data.data) {
        obj[row.setting_key] = row.setting_value;
      }
      setSettings(obj);
    });
  }, []);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      await api.put('/system/settings', { settings });
      showToast('System settings saved', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    try {
      await api.post('/auth/change-password', passwords);
      showToast('Password updated successfully', 'success');
      setPasswords({ currentPassword: '', newPassword: '' });
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleBackupDownload = async () => {
    try {
      const res = await api.get('/system/backup', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = IS_STATIC_MODE
        ? `toll-plaza-demo-backup-${new Date().toISOString().slice(0, 10)}.json`
        : `toll-plaza-backup-${new Date().toISOString().slice(0, 10)}.db`;
      a.click();
      window.URL.revokeObjectURL(url);
      showToast(IS_STATIC_MODE ? 'Demo data JSON snapshot downloaded' : 'SQLite database backup downloaded', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleResetDemo = async () => {
    if (!window.confirm('Reset all GitHub Pages demo vehicles, transactions, alerts, and audit logs to initial seeded defaults?')) {
      return;
    }
    try {
      await api.post('/system/reset-demo');
      const res = await api.get('/system/settings');
      const obj = {};
      for (const row of res.data.data) {
        obj[row.setting_key] = row.setting_value;
      }
      setSettings(obj);
      showToast('Demo data restored to initial defaults', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Plaza Settings */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
        <h3 className="text-lg font-bold">Plaza Configuration & Backup</h3>
        <form onSubmit={handleSaveSettings} className="space-y-3">
          {Object.entries(settings).map(([key, val]) => (
            <div key={key}>
              <label className="block text-xs font-semibold text-slate-500 mb-1">{key}</label>
              <input
                disabled={!isAdmin}
                value={val}
                onChange={(e) => setSettings({ ...settings, [key]: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm disabled:opacity-60"
              />
            </div>
          ))}

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-navy-700 text-white text-sm font-semibold"
              >
                <Save className="h-4 w-4" />
                Save Settings
              </button>
              <button
                type="button"
                onClick={handleBackupDownload}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="h-4 w-4" />
                {IS_STATIC_MODE ? 'Export Demo Data (.json)' : 'Backup SQLite DB (.db)'}
              </button>
              {IS_STATIC_MODE && (
                <button
                  type="button"
                  onClick={handleResetDemo}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-sm font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  <RotateCcw className="h-4 w-4" />
                  Reset Demo Data
                </button>
              )}
            </div>
          )}
        </form>
      </div>

      {/* Password Security */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4 h-fit">
        <div className="flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-blue-600" />
          <h3 className="text-lg font-bold">Account Security</h3>
        </div>
        <p className="text-xs text-slate-500">
          Signed in as <strong>{user?.fullName}</strong> ({user?.username})
        </p>

        <form onSubmit={handleChangePassword} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Current Password</label>
            <input
              type="password"
              required
              value={passwords.currentPassword}
              onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">New Password</label>
            <input
              type="password"
              required
              value={passwords.newPassword}
              onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })}
              placeholder="Min 8 chars, upper, lower & digit"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
          >
            Update Password
          </button>
        </form>
      </div>
    </div>
  );
}
