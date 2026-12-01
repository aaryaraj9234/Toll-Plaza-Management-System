import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  CreditCard,
  Car,
  IndianRupee,
  GitFork,
  History,
  Bell,
  FileBarChart2,
  PlayCircle,
  Camera,
  Users,
  ShieldCheck,
  Settings,
  LogOut,
  Menu,
  X,
  Sun,
  Moon,
  ChevronLeft,
  ChevronRight,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useWebSocket } from '../context/WebSocketContext';
import { ROLE_LABELS } from '../constants/enums';
import api from '../services/api';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, roles: ['ADMIN', 'TOLL_OPERATOR', 'ACCOUNTANT'] },
  { to: '/collect', label: 'Toll Collection', icon: CreditCard, roles: ['ADMIN', 'TOLL_OPERATOR'] },
  { to: '/vehicles', label: 'Vehicles & FASTag', icon: Car, roles: ['ADMIN', 'TOLL_OPERATOR', 'ACCOUNTANT'] },
  { to: '/rates', label: 'Toll Rates', icon: IndianRupee, roles: ['ADMIN', 'TOLL_OPERATOR', 'ACCOUNTANT'] },
  { to: '/lanes', label: 'Toll Lanes', icon: GitFork, roles: ['ADMIN', 'TOLL_OPERATOR'] },
  { to: '/transactions', label: 'Transactions', icon: History, roles: ['ADMIN', 'TOLL_OPERATOR', 'ACCOUNTANT'] },
  { to: '/alerts', label: 'Alerts Center', icon: Bell, roles: ['ADMIN', 'TOLL_OPERATOR', 'ACCOUNTANT'], badge: true },
  { to: '/reports', label: 'Reports & Export', icon: FileBarChart2, roles: ['ADMIN', 'TOLL_OPERATOR', 'ACCOUNTANT'] },
  { to: '/simulation', label: 'Live Simulation', icon: PlayCircle, roles: ['ADMIN', 'TOLL_OPERATOR'] },
  { to: '/anpr-rfid', label: 'ANPR & RFID Demo', icon: Camera, roles: ['ADMIN', 'TOLL_OPERATOR'] },
  { to: '/users', label: 'User Management', icon: Users, roles: ['ADMIN'] },
  { to: '/audit-logs', label: 'Audit Logs', icon: ShieldCheck, roles: ['ADMIN', 'ACCOUNTANT'] },
  { to: '/settings', label: 'System Settings', icon: Settings, roles: ['ADMIN', 'TOLL_OPERATOR', 'ACCOUNTANT'] },
];

export default function AppLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { connected, lastEvent } = useWebSocket();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadAlerts, setUnreadAlerts] = useState(0);

  const fetchUnread = async () => {
    try {
      const res = await api.get('/alerts?limit=1');
      setUnreadAlerts(res.data.data.unreadCount || 0);
    } catch {
      // ignore badge fetch errors
    }
  };

  useEffect(() => {
    fetchUnread();
  }, [location.pathname, lastEvent]);

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user?.role));
  const currentTitle =
    visibleNav.find((n) => (n.to === '/' ? location.pathname === '/' : location.pathname.startsWith(n.to)))?.label ||
    'Toll Plaza System';

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen flex flex-col bg-navy-900 text-slate-100 border-r border-slate-800 transition-all duration-200 no-print ${
          collapsed ? 'w-20' : 'w-64'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800/80">
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-sm font-bold tracking-wide text-white truncate">TPMS Enterprise</p>
              <p className="text-[11px] text-blue-300 truncate">NH-19 Dankuni Plaza</p>
            </div>
          )}
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                  }`
                }
                title={collapsed ? item.label : undefined}
              >
                <Icon className="h-5 w-5 shrink-0" />
                {!collapsed && <span className="truncate flex-1">{item.label}</span>}
                {!collapsed && item.badge && unreadAlerts > 0 && (
                  <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-red-500 text-white">
                    {unreadAlerts}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800/80">
          {!collapsed && (
            <div className="mb-2 px-2 py-1.5 rounded-lg bg-slate-800/60">
              <p className="text-xs font-semibold text-white truncate">{user?.fullName}</p>
              <p className="text-[11px] text-blue-300 truncate">{ROLE_LABELS[user?.role] || user?.role}</p>
            </div>
          )}
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-medium text-red-300 hover:bg-red-950/50 hover:text-red-200 transition"
            title="Logout"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-slate-900 dark:text-white truncate">{currentTitle}</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block truncate">
                Toll Plaza Management System • Desktop Edition
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
                connected
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                  : 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
              }`}
              title="Real-time WebSocket status"
            >
              {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {connected ? 'Live' : 'Offline'}
            </span>

            <button
              onClick={() => navigate('/alerts')}
              className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              title="Alerts Center"
            >
              <Bell className="h-4 w-4" />
              {unreadAlerts > 0 && (
                <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-red-600 text-[10px] font-bold text-white flex items-center justify-center">
                  {unreadAlerts > 99 ? '99+' : unreadAlerts}
                </span>
              )}
            </button>

            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
