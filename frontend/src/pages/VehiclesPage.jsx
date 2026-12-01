import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Wallet, Edit3, Trash2, Eye, CheckCircle2, XCircle } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDateTime, formatINR, isValidIndianReg, normalizeRegInput } from '../utils/formatters';
import { VEHICLE_TYPE_LABELS } from '../constants/enums';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';

export default function VehiclesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'ADMIN';
  const canCreate = isAdmin || user?.role === 'TOLL_OPERATOR';

  const [vehicles, setVehicles] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState(null);
  const [rechargeVehicle, setRechargeVehicle] = useState(null);
  const [rechargeAmount, setRechargeAmount] = useState('500');
  const [detailData, setDetailData] = useState(null);

  const [form, setForm] = useState({
    registrationNumber: '',
    vehicleType: 'CAR_JEEP_VAN',
    ownerName: '',
    ownerPhone: '',
    vehicleModel: '',
    fastagId: '',
    fastagBalanceInr: '500',
    status: 'ACTIVE',
  });

  const loadVehicles = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) params.set('search', search);
      if (typeFilter) params.set('vehicleType', typeFilter);
      if (statusFilter) params.set('status', statusFilter);
      const res = await api.get(`/vehicles?${params.toString()}`);
      setVehicles(res.data.data.items);
      setPagination(res.data.data.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [page, search, typeFilter, statusFilter, showToast]);

  useEffect(() => {
    loadVehicles();
  }, [loadVehicles]);

  const openCreate = () => {
    setEditingVehicle(null);
    setForm({
      registrationNumber: '',
      vehicleType: 'CAR_JEEP_VAN',
      ownerName: '',
      ownerPhone: '',
      vehicleModel: '',
      fastagId: '',
      fastagBalanceInr: isAdmin ? '500' : '0',
      status: 'ACTIVE',
    });
    setFormOpen(true);
  };

  const openEdit = (v) => {
    setEditingVehicle(v);
    setForm({
      registrationNumber: v.registration_number,
      vehicleType: v.vehicle_type,
      ownerName: v.owner_name,
      ownerPhone: v.owner_phone || '',
      vehicleModel: v.vehicle_model || '',
      fastagId: v.fastag_id || '',
      fastagBalanceInr: String((v.fastag_balance_paise || 0) / 100),
      status: v.status,
    });
    setFormOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const norm = normalizeRegInput(form.registrationNumber);
    if (!isValidIndianReg(norm)) {
      showToast('Invalid Indian registration number format (e.g. WB02AB1234)', 'warning');
      return;
    }
    try {
      if (editingVehicle) {
        await api.put(`/vehicles/${editingVehicle.id}`, {
          ...form,
          registrationNumber: norm,
        });
        showToast('Vehicle record updated', 'success');
      } else {
        await api.post('/vehicles', {
          ...form,
          registrationNumber: norm,
        });
        showToast('Vehicle registered successfully', 'success');
      }
      setFormOpen(false);
      loadVehicles();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDelete = async (v) => {
    if (!window.confirm(`Delete or deactivate vehicle ${v.registration_number}?`)) return;
    try {
      const res = await api.delete(`/vehicles/${v.id}`);
      showToast(res.data.data.message, 'success');
      loadVehicles();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleRecharge = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/vehicles/${rechargeVehicle.id}/recharge`, {
        amountInr: Number(rechargeAmount),
        description: 'Demo Wallet Recharge via Desk',
      });
      showToast(`Recharged ${rechargeVehicle.registration_number} by ₹${rechargeAmount}`, 'success');
      setRechargeVehicle(null);
      loadVehicles();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const openDetails = async (v) => {
    try {
      const res = await api.get(`/vehicles/${v.id}`);
      setDetailData(res.data.data);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleApprove = async (v) => {
    try {
      await api.post(`/vehicles/${v.id}/approve`);
      showToast(`Approved registration for ${v.registration_number}`, 'success');
      loadVehicles();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleReject = async (v) => {
    if (!window.confirm(`Reject and remove pending registration ${v.registration_number}?`)) return;
    try {
      const res = await api.post(`/vehicles/${v.id}/reject`);
      showToast(res.data.data.message, 'info');
      loadVehicles();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Vehicles & FASTag Wallet Registry</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Search by registration number, filter by category/status, and manage prepaid FASTag balances
          </p>
        </div>
        {isAdmin && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setStatusFilter(statusFilter === 'INACTIVE' ? '' : 'INACTIVE')}
              className={`px-3.5 py-2 rounded-xl border text-sm font-semibold transition ${
                statusFilter === 'INACTIVE'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {statusFilter === 'INACTIVE' ? 'Showing Pending / Inactive' : 'Pending Registrations'}
            </button>
            <button
              onClick={openCreate}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-navy-700 hover:bg-navy-800 text-white text-sm font-semibold shadow-sm"
            >
              <Plus className="h-4 w-4" />
              Register Vehicle
            </button>
          </div>
        )}
        {!isAdmin && canCreate && (
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-navy-700 hover:bg-navy-800 text-white text-sm font-semibold shadow-sm"
          >
            <Plus className="h-4 w-4" />
            Register Vehicle
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="sm:col-span-2 relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search Reg No, FASTag ID, or Owner..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }}
          className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
        >
          <option value="">All Categories</option>
          {Object.entries(VEHICLE_TYPE_LABELS).map(([k, lbl]) => (
            <option key={k} value={k}>
              {lbl}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="BLOCKED">BLOCKED</option>
          <option value="EXEMPT">EXEMPT</option>
          <option value="INACTIVE">INACTIVE</option>
        </select>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs font-semibold uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <th className="py-3 px-4">Reg Number</th>
              <th className="py-3 px-4">Category</th>
              <th className="py-3 px-4">Owner</th>
              <th className="py-3 px-4">FASTag ID</th>
              <th className="py-3 px-4">Balance</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {loading ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-400">Loading vehicles...</td>
              </tr>
            ) : vehicles.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-400">No matching vehicles found.</td>
              </tr>
            ) : (
              vehicles.map((v) => (
                <tr key={v.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-bold tracking-wide">{v.registration_number}</td>
                  <td className="py-3 px-4">{VEHICLE_TYPE_LABELS[v.vehicle_type] || v.vehicle_type}</td>
                  <td className="py-3 px-4">
                    <p className="font-medium">{v.owner_name}</p>
                    <p className="text-xs text-slate-400">{v.vehicle_model || v.owner_phone || ''}</p>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs">{v.fastag_id || '—'}</td>
                  <td className="py-3 px-4 font-semibold">
                    {v.fastag_id ? formatINR(v.fastag_balance_paise) : '—'}
                  </td>
                  <td className="py-3 px-4"><StatusBadge value={v.status} /></td>
                  <td className="py-3 px-4">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => openDetails(v)}
                        className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                        title="View Ledger & History"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                      {isAdmin && v.fastag_id && (
                        <button
                          onClick={() => setRechargeVehicle(v)}
                          className="p-1.5 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-emerald-600"
                          title="Recharge FASTag"
                        >
                          <Wallet className="h-4 w-4" />
                        </button>
                      )}
                      {isAdmin && v.status === 'INACTIVE' && (
                        <>
                          <button
                            onClick={() => handleApprove(v)}
                            className="p-1.5 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-emerald-600"
                            title="Approve Pending Registration"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => handleReject(v)}
                            className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/50 text-red-600"
                            title="Reject Registration"
                          >
                            <XCircle className="h-4 w-4" />
                          </button>
                        </>
                      )}
                      {isAdmin && (
                        <>
                          <button
                            onClick={() => openEdit(v)}
                            className="p-1.5 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/50 text-blue-600"
                            title="Edit Vehicle"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(v)}
                            className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/50 text-red-600"
                            title="Delete / Deactivate"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </>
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
        <span>Total vehicles: {pagination.total}</span>
        <div className="flex items-center gap-2">
          <button
            disabled={pagination.page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
          >
            Previous
          </button>
          <span>Page {pagination.page} of {pagination.totalPages}</span>
          <button
            disabled={pagination.page >= pagination.totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>

      {/* Add/Edit Modal */}
      <Modal
        open={formOpen}
        title={editingVehicle ? `Edit Vehicle (${editingVehicle.registration_number})` : 'Register New Vehicle'}
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Registration Number *</label>
              <input
                required
                value={form.registrationNumber}
                onChange={(e) => setForm({ ...form, registrationNumber: e.target.value.toUpperCase() })}
                placeholder="WB02AB1234"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Vehicle Category *</label>
              <select
                value={form.vehicleType}
                onChange={(e) => setForm({ ...form, vehicleType: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {Object.entries(VEHICLE_TYPE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Owner Name *</label>
              <input
                required
                value={form.ownerName}
                onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Owner Phone</label>
              <input
                value={form.ownerPhone}
                onChange={(e) => setForm({ ...form, ownerPhone: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">FASTag ID (Optional)</label>
              <input
                value={form.fastagId}
                onChange={(e) => setForm({ ...form, fastagId: e.target.value.toUpperCase() })}
                placeholder="FTAG-WB-123456"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm uppercase"
              />
            </div>
            {!editingVehicle && isAdmin && (
              <div>
                <label className="block text-xs font-semibold mb-1">Initial FASTag Balance (INR)</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={form.fastagBalanceInr}
                  onChange={(e) => setForm({ ...form, fastagBalanceInr: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            )}
            {editingVehicle && (
              <div>
                <label className="block text-xs font-semibold mb-1">Vehicle Status</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="BLOCKED">BLOCKED</option>
                  <option value="EXEMPT">EXEMPT</option>
                  <option value="INACTIVE">INACTIVE</option>
                </select>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold rounded-lg bg-navy-700 text-white">
              {editingVehicle ? 'Save Changes' : 'Register Vehicle'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Recharge Modal */}
      <Modal
        open={Boolean(rechargeVehicle)}
        title={`FASTag Wallet Recharge — ${rechargeVehicle?.registration_number}`}
        onClose={() => setRechargeVehicle(null)}
      >
        {rechargeVehicle && (
          <form onSubmit={handleRecharge} className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Current Balance: <strong>{formatINR(rechargeVehicle.fastag_balance_paise)}</strong>
              <span className="block text-xs text-slate-400 mt-0.5">
                Demo Wallet Mode (simulated prepaid recharge, no live bank API)
              </span>
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">Recharge Amount (INR)</label>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={rechargeAmount}
                onChange={(e) => setRechargeAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRechargeVehicle(null)} className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-600 text-white">
                Confirm Recharge
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Vehicle Ledger & History Modal */}
      <Modal
        open={Boolean(detailData)}
        title={`Vehicle Profile — ${detailData?.vehicle?.registration_number}`}
        onClose={() => setDetailData(null)}
        maxWidth="max-w-2xl"
      >
        {detailData && (
          <div className="space-y-5 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl">
              <div>
                <p className="text-xs text-slate-500">Owner</p>
                <p className="font-semibold">{detailData.vehicle.owner_name}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">FASTag Balance</p>
                <p className="font-bold text-emerald-600">{formatINR(detailData.vehicle.fastag_balance_paise)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Total Toll Spent</p>
                <p className="font-bold">{formatINR(detailData.stats.total_spent_paise)} ({detailData.stats.total_trips} trips)</p>
              </div>
            </div>

            <div>
              <h4 className="font-semibold mb-2">FASTag Wallet Ledger</h4>
              {detailData.ledger.length === 0 ? (
                <p className="text-xs text-slate-400">No wallet ledger entries yet.</p>
              ) : (
                <div className="max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                  {detailData.ledger.map((l) => (
                    <div key={l.id} className="px-3 py-2 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-semibold">{l.entry_type}</span> — {l.description}
                        <p className="text-slate-400">{formatDateTime(l.created_at)}</p>
                      </div>
                      <div className="text-right">
                        <span className={l.entry_type === 'DEDUCTION' ? 'text-red-600 font-bold' : 'text-emerald-600 font-bold'}>
                          {l.entry_type === 'DEDUCTION' ? '-' : '+'}{formatINR(l.amount_paise)}
                        </span>
                        <p className="text-slate-400">Bal: {formatINR(l.balance_after_paise)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="font-semibold mb-2">Recent Toll Transactions</h4>
              {(!detailData.transactions || detailData.transactions.length === 0) ? (
                <p className="text-xs text-slate-400">No toll transactions recorded yet.</p>
              ) : (
                <div className="max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                  {detailData.transactions.map((tx) => (
                    <div key={tx.id} className="px-3 py-2 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-mono font-semibold">{tx.receipt_number}</span> • {tx.lane_number} ({tx.journey_type})
                        <p className="text-slate-400">{formatDateTime(tx.created_at)}</p>
                      </div>
                      <div className="text-right flex items-center gap-2">
                        <StatusBadge value={tx.payment_mode} />
                        <span className="font-bold">{formatINR(tx.final_amount_paise)}</span>
                        <StatusBadge value={tx.payment_status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
