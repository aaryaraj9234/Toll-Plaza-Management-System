import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  IndianRupee,
  Car,
  CreditCard,
  GitFork,
  Bell,
  RefreshCw,
  ArrowUpRight,
  Wallet,
  ShieldAlert,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useWebSocket } from '../context/WebSocketContext';
import { formatDateTime, formatINR } from '../utils/formatters';
import { VEHICLE_TYPE_LABELS } from '../constants/enums';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';

const PIE_COLORS = ['#2563eb', '#10b981', '#6366f1', '#f59e0b'];

export default function DashboardPage() {
  const { user } = useAuth();
  const { lastEvent } = useWebSocket();
  const navigate = useNavigate();
  const canOperate = user?.role === 'ADMIN' || user?.role === 'TOLL_OPERATOR';
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    try {
      setError('');
      const res = await api.get('/reports/dashboard');
      setData(res.data.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (
      lastEvent &&
      ['TRANSACTION_CREATED', 'TRANSACTION_REFUNDED', 'LANE_UPDATED', 'ALERT_CREATED'].includes(lastEvent.type)
    ) {
      loadDashboard();
    }
  }, [lastEvent, loadDashboard]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 rounded-xl bg-slate-200 dark:bg-slate-800" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 p-6 text-red-700 dark:text-red-300">
        {error}
      </div>
    );
  }

  const s = data.summary;
  const dailyChart = data.charts.dailyRevenue.map((d) => ({
    day: d.day,
    revenue: Number((d.revenue_paise / 100).toFixed(2)),
    vehicles: d.vehicles,
  }));
  const vehicleChart = data.charts.byVehicleType.map((v) => ({
    name: VEHICLE_TYPE_LABELS[v.vehicle_type] || v.vehicle_type,
    revenue: Number((v.revenue_paise / 100).toFixed(2)),
    vehicles: v.vehicles,
  }));
  const paymentChart = data.charts.byPaymentMode.map((p) => ({
    name: p.payment_mode,
    value: Number((p.revenue_paise / 100).toFixed(2)),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            {data.scope === 'OPERATOR_SHIFT' ? 'My Shift Dashboard' : 'Plaza Operations Overview'}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {data.scope === 'OPERATOR_SHIFT'
              ? 'Your personal shift transactions & assigned lane activity'
              : 'Live SQLite metrics • Operational records only (simulated traffic isolated)'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canOperate ? (
            <button
              onClick={() => navigate('/collect')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-navy-700 hover:bg-navy-800 text-white text-sm font-semibold shadow-sm"
            >
              <CreditCard className="h-4 w-4" />
              Collect Toll
            </button>
          ) : (
            <button
              onClick={() => navigate('/reports')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-navy-700 hover:bg-navy-800 text-white text-sm font-semibold shadow-sm"
            >
              View Reports
            </button>
          )}
          <button
            onClick={loadDashboard}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Revenue Today"
          value={formatINR(s.today_revenue_paise)}
          subtitle={`${s.today_vehicles} vehicles processed today`}
          icon={IndianRupee}
          accent="emerald"
        />
        <StatCard
          title={data.scope === 'OPERATOR_SHIFT' ? 'My Shift Total' : 'Net Total Collection'}
          value={formatINR(s.total_net_revenue_paise)}
          subtitle={`${s.successful_transactions} successful • ${s.refunded_transactions} refunded`}
          icon={Wallet}
          accent="blue"
        />
        <StatCard
          title="Payment Channels"
          value={formatINR(s.fastag_revenue_paise)}
          subtitle={`Cash ${formatINR(s.cash_revenue_paise)} • UPI ${formatINR(s.upi_revenue_paise)} • Card ${formatINR(s.card_revenue_paise)}`}
          icon={Car}
          accent="indigo"
        />
        <StatCard
          title="Active Lanes & Alerts"
          value={`${s.open_lanes} / ${s.total_lanes} Open`}
          subtitle={`${s.unread_alerts} unread alerts • ${s.blocked_vehicles} blocked`}
          icon={s.unread_alerts > 0 ? ShieldAlert : GitFork}
          accent={s.unread_alerts > 0 ? 'red' : 'amber'}
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Daily Toll Collection Trend (INR)
          </h3>
          {dailyChart.length === 0 ? (
            <EmptyChart message="No completed transactions yet." />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyChart}>
                  <defs>
                    <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563eb" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.18} />
                  <XAxis dataKey="day" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(val) => [`₹${val}`, 'Revenue']} />
                  <Area type="monotone" dataKey="revenue" stroke="#2563eb" fill="url(#revGrad)" strokeWidth={2.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Payment Mode Distribution
          </h3>
          {paymentChart.length === 0 ? (
            <EmptyChart message="No payment data available." />
          ) : (
            <div className="h-64 flex flex-col items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={paymentChart} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={4}>
                    {paymentChart.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val) => `₹${val}`} />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex flex-wrap justify-center gap-3 text-xs mt-1">
                {paymentChart.map((p, idx) => (
                  <span key={p.name} className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: PIE_COLORS[idx % PIE_COLORS.length] }} />
                    {p.name}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Category Revenue + Active Lanes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
            Revenue by Vehicle Category (INR)
          </h3>
          {vehicleChart.length === 0 ? (
            <EmptyChart message="No vehicle category data yet." />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={vehicleChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.18} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(val) => [`₹${val}`, 'Revenue']} />
                  <Bar dataKey="revenue" fill="#1e3a5f" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Lane Status &amp; Collection</h3>
            {canOperate && (
              <button
                onClick={() => navigate('/lanes')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
              >
                Manage Lanes <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="space-y-2.5">
            {data.charts.byLane.map((lane) => (
              <div
                key={lane.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 dark:border-slate-800 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {lane.lane_number} — {lane.lane_name}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {lane.vehicles} vehicles • {formatINR(lane.revenue_paise)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <StatusBadge value={lane.lane_type} />
                  <StatusBadge value={lane.status} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Transactions & Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Transactions</h3>
            <button
              onClick={() => navigate('/transactions')}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              View All
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2 pr-3">Vehicle</th>
                  <th className="py-2 pr-3">Lane</th>
                  <th className="py-2 pr-3">Mode</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.recentTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      No transactions recorded yet.
                    </td>
                  </tr>
                ) : (
                  data.recentTransactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-2.5 pr-3 font-semibold">{tx.registration_number}</td>
                      <td className="py-2.5 pr-3 text-slate-500">{tx.lane_number}</td>
                      <td className="py-2.5 pr-3"><StatusBadge value={tx.payment_mode} /></td>
                      <td className="py-2.5 pr-3 font-semibold">{formatINR(tx.final_amount_paise)}</td>
                      <td className="py-2.5"><StatusBadge value={tx.payment_status} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Bell className="h-4 w-4 text-amber-500" />
              Recent Alerts
            </h3>
            <button
              onClick={() => navigate('/alerts')}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              Open Alert Center
            </button>
          </div>
          {data.recentAlerts.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              No operational alerts triggered.
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.recentAlerts.map((a) => (
                <div
                  key={a.id}
                  className="rounded-lg border border-slate-100 dark:border-slate-800 p-3 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <StatusBadge value={a.severity} />
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        {a.alert_type}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300">{a.message}</p>
                    <p className="text-[11px] text-slate-400 mt-1">{formatDateTime(a.created_at)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function EmptyChart({ message }) {
  return (
    <div className="h-64 flex items-center justify-center text-sm text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
      {message}
    </div>
  );
}
