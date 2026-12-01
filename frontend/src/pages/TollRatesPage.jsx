import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Edit3 } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatINR } from '../utils/formatters';
import { JOURNEY_TYPE_LABELS, VEHICLE_TYPE_LABELS } from '../constants/enums';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';

export default function TollRatesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'ADMIN';

  const [rates, setRates] = useState([]);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    vehicleType: 'CAR_JEEP_VAN',
    journeyType: 'SINGLE',
    amountInr: '95',
    effectiveDate: new Date().toISOString().slice(0, 10),
    notes: '',
    replaceExisting: false,
  });

  const loadRates = useCallback(async () => {
    try {
      const res = await api.get(`/rates?activeOnly=${!showAllHistory}`);
      setRates(res.data.data);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }, [showAllHistory, showToast]);

  useEffect(() => {
    loadRates();
  }, [loadRates]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      vehicleType: 'CAR_JEEP_VAN',
      journeyType: 'SINGLE',
      amountInr: '95',
      effectiveDate: new Date().toISOString().slice(0, 10),
      notes: '',
      replaceExisting: false,
    });
    setModalOpen(true);
  };

  const openEdit = (r) => {
    setEditing(r);
    setForm({
      vehicleType: r.vehicle_type,
      journeyType: r.journey_type,
      amountInr: String((r.amount_paise || 0) / 100),
      effectiveDate: r.effective_date,
      notes: r.notes || '',
      replaceExisting: false,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/rates/${editing.id}`, {
          amountInr: Number(form.amountInr),
          effectiveDate: form.effectiveDate,
          notes: form.notes,
        });
        showToast('Toll rate updated (historical transactions preserved)', 'success');
      } else {
        await api.post('/rates', {
          ...form,
          amountInr: Number(form.amountInr),
        });
        showToast('Toll rate created', 'success');
      }
      setModalOpen(false);
      loadRates();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Dynamic Toll Rate Schedule (INR)</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Configure tariffs per vehicle category and journey type without affecting past receipts
          </p>
        </div>
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={showAllHistory}
              onChange={(e) => setShowAllHistory(e.target.checked)}
            />
            Show Inactive History
          </label>
          {isAdmin && (
            <button
              onClick={openCreate}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-navy-700 hover:bg-navy-800 text-white text-sm font-semibold"
            >
              <Plus className="h-4 w-4" />
              Add Toll Rate
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs font-semibold uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <th className="py-3 px-4">Vehicle Category</th>
              <th className="py-3 px-4">Journey Type</th>
              <th className="py-3 px-4">Tariff Amount</th>
              <th className="py-3 px-4">Effective Date</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">Notes</th>
              {isAdmin && <th className="py-3 px-4 text-right">Edit</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {rates.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="py-3 px-4 font-semibold">{VEHICLE_TYPE_LABELS[r.vehicle_type] || r.vehicle_type}</td>
                <td className="py-3 px-4">{JOURNEY_TYPE_LABELS[r.journey_type] || r.journey_type}</td>
                <td className="py-3 px-4 font-bold text-navy-700 dark:text-blue-400">{formatINR(r.amount_paise)}</td>
                <td className="py-3 px-4">{r.effective_date}</td>
                <td className="py-3 px-4">
                  <StatusBadge value={r.lifecycle_status || (r.is_active === 1 ? 'ACTIVE' : 'EXPIRED')} />
                </td>
                <td className="py-3 px-4 text-xs text-slate-500">{r.notes || '—'}</td>
                {isAdmin && (
                  <td className="py-3 px-4 text-right">
                    {r.is_active === 1 && (
                      <button
                        onClick={() => openEdit(r)}
                        className="p-1.5 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/50 text-blue-600"
                        title="Update Tariff"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        open={modalOpen}
        title={editing ? 'Update Toll Rate' : 'Add New Toll Rate'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Vehicle Category</label>
              <select
                disabled={Boolean(editing)}
                value={form.vehicleType}
                onChange={(e) => setForm({ ...form, vehicleType: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm disabled:opacity-60"
              >
                {Object.entries(VEHICLE_TYPE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Journey Type</label>
              <select
                disabled={Boolean(editing)}
                value={form.journeyType}
                onChange={(e) => setForm({ ...form, journeyType: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm disabled:opacity-60"
              >
                {Object.entries(JOURNEY_TYPE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Amount (INR) *</label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={form.amountInr}
                onChange={(e) => setForm({ ...form, amountInr: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Effective Date *</label>
              <input
                type="date"
                required
                value={form.effectiveDate}
                onChange={(e) => setForm({ ...form, effectiveDate: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Notes</label>
            <input
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          {!editing && (
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={form.replaceExisting}
                onChange={(e) => setForm({ ...form, replaceExisting: e.target.checked })}
              />
              Deactivate and replace existing active rate if one already exists
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold rounded-lg bg-navy-700 text-white">
              Save Rate
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
