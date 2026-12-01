import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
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
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <WebSocketProvider>
            <BrowserRouter>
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
            </BrowserRouter>
          </WebSocketProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
