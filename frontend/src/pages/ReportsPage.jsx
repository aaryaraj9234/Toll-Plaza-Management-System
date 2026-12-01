import React, { useCallback, useEffect, useState } from 'react';
import { Download, Printer, FileBarChart2, Clock } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatINR } from '../utils/formatters';
import { VEHICLE_TYPE_LABELS } from '../constants/enums';
import StatCard from '../components/StatCard';

export default function ReportsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isOperator = user?.role === 'TOLL_OPERATOR';

  const [report, setReport] = useState(null);
  const [shiftReport, setShiftReport] = useState(null);
  const [fromLastLogin, setFromLastLogin] = useState(false);
  const [lanes, setLanes] = useState([]);
  const [filters, setFilters] = useState({
    startDate: '',
    endDate: '',
    laneId: '',
    paymentMode: '',
  });

  useEffect(() => {
    api.get('/lanes').then((r) => setLanes(r.data.data)).catch(() => {});
  }, []);

  const loadReports = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => {
        if (v) params.set(k, v);
      });
      const summaryPromise = api.get(`/reports/summary?${params.toString()}`);

      const shiftParams = new URLSearchParams();
      if (filters.startDate) shiftParams.set('startDate', filters.startDate);
      if (filters.endDate) shiftParams.set('endDate', filters.endDate);
      if (fromLastLogin) shiftParams.set('fromLastLogin', 'true');
      const shiftPromise = api.get(`/reports/shift?${shiftParams.toString()}`);

      const [res, shiftRes] = await Promise.all([summaryPromise, shiftPromise]);
      setReport(res.data.data);
      setShiftReport(shiftRes.data.data);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }, [filters, fromLastLogin, showToast]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleExportCsv = async () => {
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => {
        if (v) params.set(k, v);
      });
      const res = await api.get(`/reports/export/csv?${params.toString()}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `tpms-report-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h2 className="text-xl font-bold">
            {isOperator ? 'My Shift Collection Report' : 'Financial & Operational Reports'}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {isOperator
              ? 'Personal shift totals, per-payment-mode breakdown, and printable shift summary'
              : 'Collection summary, vehicle-type, lane-wise, and operator reports (net of refunds)'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-navy-700 text-white text-sm font-semibold"
          >
            <Printer className="h-4 w-4" />
            Print / PDF
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 no-print items-end">
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Start Date (IST)</label>
          <input
            type="date"
            value={filters.startDate}
            onChange={(e) => setFilters({ ...filters, startDate: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">End Date (IST)</label>
          <input
            type="date"
            value={filters.endDate}
            onChange={(e) => setFilters({ ...filters, endDate: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Toll Lane</label>
          <select
            value={filters.laneId}
            onChange={(e) => setFilters({ ...filters, laneId: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            <option value="">All Lanes</option>
            {lanes.map((l) => (
              <option key={l.id} value={l.id}>{l.lane_number} — {l.lane_name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Payment Mode</label>
          <select
            value={filters.paymentMode}
            onChange={(e) => setFilters({ ...filters, paymentMode: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            <option value="">All Modes</option>
            <option value="FASTAG">FASTag</option>
            <option value="CASH">Cash</option>
            <option value="UPI">UPI</option>
            <option value="CARD">Card</option>
          </select>
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer py-2">
          <input
            type="checkbox"
            checked={fromLastLogin}
            onChange={(e) => setFromLastLogin(e.target.checked)}
          />
          Shift Since Last Login
        </label>
      </div>

      {/* Shift Summary Card */}
      {shiftReport && (
        <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-blue-600" />
              <h3 className="font-bold text-sm">
                My Shift Summary — {shiftReport.operator.fullName} ({shiftReport.operator.username})
              </h3>
            </div>
            <span className="text-xs font-medium text-slate-500">{shiftReport.shiftWindow}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs">
            <div className="rounded-lg bg-white dark:bg-slate-900 p-3 border border-slate-200 dark:border-slate-800">
              <p className="text-slate-400">Vehicles</p>
              <p className="text-base font-bold">{shiftReport.totals.vehicle_count}</p>
            </div>
            <div className="rounded-lg bg-white dark:bg-slate-900 p-3 border border-slate-200 dark:border-slate-800">
              <p className="text-slate-400">Total Net</p>
              <p className="text-base font-bold text-emerald-600">{formatINR(shiftReport.totals.total_collected_paise)}</p>
            </div>
            <div className="rounded-lg bg-white dark:bg-slate-900 p-3 border border-slate-200 dark:border-slate-800">
              <p className="text-slate-400">Cash</p>
              <p className="text-sm font-bold">{formatINR(shiftReport.totals.cash_paise)}</p>
            </div>
            <div className="rounded-lg bg-white dark:bg-slate-900 p-3 border border-slate-200 dark:border-slate-800">
              <p className="text-slate-400">FASTag</p>
              <p className="text-sm font-bold">{formatINR(shiftReport.totals.fastag_paise)}</p>
            </div>
            <div className="rounded-lg bg-white dark:bg-slate-900 p-3 border border-slate-200 dark:border-slate-800">
              <p className="text-slate-400">UPI</p>
              <p className="text-sm font-bold">{formatINR(shiftReport.totals.upi_paise)}</p>
            </div>
            <div className="rounded-lg bg-white dark:bg-slate-900 p-3 border border-slate-200 dark:border-slate-800">
              <p className="text-slate-400">Card</p>
              <p className="text-sm font-bold">{formatINR(shiftReport.totals.card_paise)}</p>
            </div>
          </div>
        </div>
      )}

      {report && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="Gross Collection"
              value={formatINR(report.totals.gross_collection_paise)}
              subtitle={`${report.totals.total_records} total records`}
              icon={FileBarChart2}
              accent="blue"
            />
            <StatCard
              title="Refunds"
              value={formatINR(report.totals.refunded_paise)}
              subtitle={`${report.totals.refunded_count} refunded transactions`}
              accent="amber"
            />
            <StatCard
              title="Net Collection"
              value={formatINR(report.totals.net_collection_paise)}
              subtitle={`${report.totals.successful_count} settled`}
              accent="emerald"
            />
            <StatCard
              title="Payment Split"
              value={formatINR(report.totals.fastag_paise)}
              subtitle={`Cash ${formatINR(report.totals.cash_paise)} • UPI ${formatINR(report.totals.upi_paise)} • Card ${formatINR(report.totals.card_paise)}`}
              accent="indigo"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm overflow-x-auto">
              <h3 className="font-bold text-sm mb-3">Vehicle-Category Collection Report</h3>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2">Category</th>
                    <th className="py-2">Vehicles</th>
                    <th className="py-2 text-right">Net Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {report.vehicleTypeReport.length === 0 ? (
                    <tr><td colSpan={3} className="py-6 text-center text-slate-400">No data</td></tr>
                  ) : (
                    report.vehicleTypeReport.map((row) => (
                      <tr key={row.vehicle_type}>
                        <td className="py-2.5 font-medium">{VEHICLE_TYPE_LABELS[row.vehicle_type] || row.vehicle_type}</td>
                        <td className="py-2.5">{row.vehicle_count}</td>
                        <td className="py-2.5 text-right font-semibold">{formatINR(row.net_paise)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm overflow-x-auto">
              <h3 className="font-bold text-sm mb-3">Lane-Wise Collection Report</h3>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2">Lane</th>
                    <th className="py-2">Vehicles</th>
                    <th className="py-2">FASTag</th>
                    <th className="py-2 text-right">Net Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {report.laneReport.map((row) => (
                    <tr key={row.lane_id}>
                      <td className="py-2.5 font-medium">{row.lane_number} — {row.lane_name}</td>
                      <td className="py-2.5">{row.vehicle_count}</td>
                      <td className="py-2.5">{formatINR(row.fastag_paise)}</td>
                      <td className="py-2.5 text-right font-semibold">{formatINR(row.net_paise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {!isOperator && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm overflow-x-auto">
              <h3 className="font-bold text-sm mb-3">Operator Collection Summary</h3>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2">Operator</th>
                    <th className="py-2">Username</th>
                    <th className="py-2">Transactions</th>
                    <th className="py-2 text-right">Net Collected</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {report.operatorReport.length === 0 ? (
                    <tr><td colSpan={4} className="py-6 text-center text-slate-400">No operator records</td></tr>
                  ) : (
                    report.operatorReport.map((row) => (
                      <tr key={row.operator_id}>
                        <td className="py-2.5 font-medium">{row.operator_name}</td>
                        <td className="py-2.5 font-mono text-xs">{row.operator_username}</td>
                        <td className="py-2.5">{row.transactions_count}</td>
                        <td className="py-2.5 text-right font-semibold">{formatINR(row.net_paise)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
