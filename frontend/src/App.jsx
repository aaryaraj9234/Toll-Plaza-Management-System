import React, { useState } from 'react';
import { BrowserRouter, HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import api, { IS_STATIC_MODE } from './services/api';
import ErrorBoundary from './components/ErrorBoundary';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WebSocketProvider } from './context/WebSocketContext';
import AppLayout from './components/AppLayout';
import LoginPage from './pages/LoginPage';
import DriverRegisterPage from './pages/DriverRegisterPage';
import DashboardPage from './pages/DashboardPage';
import TollCollectionPage from './pages/TollCollectionPage';
import VehiclesPage from './pages/VehiclesPage';
import TollRatesPage from './pages/TollRatesPage';
import LanesPage from './pages/LanesPage';
import TransactionsPage from './pages/TransactionsPage';
import AlertsPage from './pages/AlertsPage';
import ReportsPage from './pages/ReportsPage';
import LiveSimulationPage from './pages/LiveSimulationPage';
import AnprRfidPage from './pages/AnprRfidPage';
import UsersPage from './pages/UsersPage';
import AuditLogsPage from './pages/AuditLogsPage';
import SettingsPage from './pages/SettingsPage';

function ForcePasswordChangeScreen() {
  const { user, reloadUser, logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setSaving(true);
    try {
      await api.post('/auth/change-password', { currentPassword, newPassword });
      await reloadUser();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-slate-950 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          First-Login Password Change Required
        </h2>
        <p className="text-xs text-slate-500">
          Account <strong>{user?.username}</strong> is using the initial bootstrap password. Please set a new strong password to continue.
        </p>
        {error && (
          <div className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 p-3 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="password"
            required
            placeholder="Current Password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <input
            type="password"
            required
            placeholder="New Password (8+ chars, upper/lower/digit)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <input
            type="password"
            required
            placeholder="Confirm New Password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <div className="flex justify-between items-center pt-2">
            <button type="button" onClick={logout} className="text-xs text-slate-500 hover:underline">
              Sign out
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-navy-700 text-white text-sm font-semibold disabled:opacity-60"
            >
              {saving ? 'Updating...' : 'Update & Continue'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ProtectedRoute({ children, roles = null }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm text-slate-500">
        Loading Toll Plaza System...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword) return <ForcePasswordChangeScreen />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const Router = IS_STATIC_MODE ? HashRouter : BrowserRouter;
  return (
    <ErrorBoundary>
      <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <WebSocketProvider>
            <Router>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register-vehicle" element={<DriverRegisterPage />} />
                <Route
                  path="/"
                  element={
                    <ProtectedRoute>
                      <AppLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<DashboardPage />} />
                  <Route
                    path="collect"
                    element={
                      <ProtectedRoute roles={['ADMIN', 'TOLL_OPERATOR']}>
                        <TollCollectionPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="vehicles" element={<VehiclesPage />} />
                  <Route path="rates" element={<TollRatesPage />} />
                  <Route
                    path="lanes"
                    element={
                      <ProtectedRoute roles={['ADMIN', 'TOLL_OPERATOR']}>
                        <LanesPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="transactions" element={<TransactionsPage />} />
                  <Route path="alerts" element={<AlertsPage />} />
                  <Route path="reports" element={<ReportsPage />} />
                  <Route
                    path="simulation"
                    element={
                      <ProtectedRoute roles={['ADMIN', 'TOLL_OPERATOR']}>
                        <LiveSimulationPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="anpr-rfid"
                    element={
                      <ProtectedRoute roles={['ADMIN', 'TOLL_OPERATOR']}>
                        <AnprRfidPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="users"
                    element={
                      <ProtectedRoute roles={['ADMIN']}>
                        <UsersPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="audit-logs"
                    element={
                      <ProtectedRoute roles={['ADMIN', 'ACCOUNTANT']}>
                        <AuditLogsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="settings" element={<SettingsPage />} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Router>
          </WebSocketProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
    </ErrorBoundary>
  );
}
