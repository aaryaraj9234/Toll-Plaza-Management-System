import React, { useCallback, useEffect, useState } from 'react';
import { Search, Receipt, RotateCcw, Download } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDateTime, formatINR } from '../utils/formatters';
import { VEHICLE_TYPE_LABELS } from '../constants/enums';
import StatusBadge from '../components/StatusBadge';
import ReceiptModal from '../components/ReceiptModal';
import Modal from '../components/Modal';

export default function TransactionsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const canRefund = user?.role === 'ADMIN' || user?.role === 'ACCOUNTANT';

  const [items, setItems] = useState([]);
  const [lanes, setLanes] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);

  const [filters, setFilters] = useState({
    search: '',
    laneId: '',
    paymentMode: '',
    paymentStatus: '',
    startDate: '',
    endDate: '',
    page: 1,
  });

  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [refundTarget, setRefundTarget] = useState(null);
  const [refundReason, setRefundReason] = useState('');

  useEffect(() => {
    api.get('/lanes').then((r) => setLanes(r.data.data)).catch(() => {});
  }, []);

  const loadTransactions = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => {
        if (v !== '' && v !== null) params.set(k, String(v));
      });
      const res = await api.get(`/transactions?${params.toString()}`);
      setItems(res.data.data.items);
      setPagination(res.data.data.pagination);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, showToast]);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  const openReceipt = async (id) => {
    try {
      const res = await api.get(`/transactions/${id}`);
      setSelectedReceipt(res.data.data);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleRefund = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/transactions/${refundTarget.id}/refund`, { reason: refundReason });
      showToast(`Refund processed for ${refundTarget.receipt_number}`, 'success');
      setRefundTarget(null);
      setRefundReason('');
      loadTransactions();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleExportCsv = async () => {
    try {
      const params = new URLSearchParams();
      if (filters.startDate) params.set('startDate', filters.startDate);
      if (filters.endDate) params.set('endDate', filters.endDate);
      if (filters.laneId) params.set('laneId', filters.laneId);
      if (filters.paymentMode) params.set('paymentMode', filters.paymentMode);
      const res = await api.get(`/reports/export/csv?${params.toString()}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `toll-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Transaction History & Digital Receipts</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Search by receipt ID or vehicle registration, view printable receipts, and manage refunds
          </p>
        </div>
        <button
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <Download className="h-4 w-4" />
          Export CSV
        </button>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="lg:col-span-2 relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value, page: 1 })}
            placeholder="Reg No, Receipt No, Txn ID..."
            className="w-full pl-10 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
        </div>
        <select
          value={filters.laneId}
          onChange={(e) => setFilters({ ...filters, laneId: e.target.value, page: 1 })}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
        >
          <option value="">All Lanes</option>
          {lanes.map((l) => (
            <option key={l.id} value={l.id}>{l.lane_number}</option>
          ))}
        </select>
        <select
          value={filters.paymentMode}
          onChange={(e) => setFilters({ ...filters, paymentMode: e.target.value, page: 1 })}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
        >
          <option value="">All Modes</option>
          <option value="FASTAG">FASTAG</option>
          <option value="CASH">CASH</option>
          <option value="UPI">UPI</option>
          <option value="CARD">CARD</option>
        </select>
        <input
          type="date"
          value={filters.startDate}
          onChange={(e) => setFilters({ ...filters, startDate: e.target.value, page: 1 })}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
        />
        <input
          type="date"
          value={filters.endDate}
          onChange={(e) => setFilters({ ...filters, endDate: e.target.value, page: 1 })}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
        />
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs font-semibold uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <th className="py-3 px-4">Receipt / Txn</th>
              <th className="py-3 px-4">Vehicle</th>
              <th className="py-3 px-4">Lane</th>
              <th className="py-3 px-4">Journey</th>
              <th className="py-3 px-4">Mode</th>
              <th className="py-3 px-4">Amount</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">Time</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {loading ? (
              <tr><td colSpan={9} className="py-8 text-center text-slate-400">Loading transactions...</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={9} className="py-8 text-center text-slate-400">No transactions found for selected filters.</td></tr>
            ) : (
              items.map((tx) => (
                <tr key={tx.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4">
                    <p className="font-mono text-xs font-semibold">{tx.receipt_number}</p>
                    <p className="font-mono text-[11px] text-slate-400">{tx.transaction_uid}</p>
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-bold">{tx.registration_number}</p>
                    <p className="text-xs text-slate-400">{VEHICLE_TYPE_LABELS[tx.vehicle_type] || tx.vehicle_type}</p>
                  </td>
                  <td className="py-3 px-4">{tx.lane_number}</td>
                  <td className="py-3 px-4 text-xs">{tx.journey_type}</td>
                  <td className="py-3 px-4"><StatusBadge value={tx.payment_mode} /></td>
                  <td className="py-3 px-4 font-bold">{formatINR(tx.final_amount_paise)}</td>
                  <td className="py-3 px-4"><StatusBadge value={tx.payment_status} /></td>
                  <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">{formatDateTime(tx.created_at)}</td>
                  <td className="py-3 px-4">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => openReceipt(tx.id)}
                        className="p-1.5 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/50 text-blue-600"
                        title="View / Print Receipt"
                      >
                        <Receipt className="h-4 w-4" />
                      </button>
                      {canRefund && tx.payment_status === 'SUCCESS' && (
                        <button
                          onClick={() => setRefundTarget(tx)}
                          className="p-1.5 rounded-lg hover:bg-amber-50 dark:hover:bg-amber-950/50 text-amber-600"
                          title="Issue Refund"
                        >
                          <RotateCcw className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>Total records: {pagination.total}</span>
        <div className="flex items-center gap-2">
          <button
            disabled={pagination.page <= 1}
            onClick={() => setFilters({ ...filters, page: filters.page - 1 })}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
          >
            Previous
          </button>
          <span>Page {pagination.page} of {pagination.totalPages}</span>
          <button
            disabled={pagination.page >= pagination.totalPages}
            onClick={() => setFilters({ ...filters, page: filters.page + 1 })}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>

      <ReceiptModal transaction={selectedReceipt} onClose={() => setSelectedReceipt(null)} />

      <Modal
        open={Boolean(refundTarget)}
        title={`Refund Transaction — ${refundTarget?.receipt_number}`}
        onClose={() => setRefundTarget(null)}
      >
        {refundTarget && (
          <form onSubmit={handleRefund} className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Refund <strong>{formatINR(refundTarget.final_amount_paise)}</strong> for vehicle{' '}
              <strong>{refundTarget.registration_number}</strong> ({refundTarget.payment_mode}).
              {refundTarget.payment_mode === 'FASTAG' && ' FASTag wallet balance will be credited automatically.'}
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">Refund Reason *</label>
              <textarea
                required
                rows={3}
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="e.g. Duplicate barrier trigger or incorrect lane entry"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRefundTarget(null)} className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-sm font-semibold rounded-lg bg-amber-600 text-white">
                Confirm Refund
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
