import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Car, CheckCircle2, ArrowLeft } from 'lucide-react';
import api from '../services/api';
import { VEHICLE_TYPE_LABELS } from '../constants/enums';
import { isValidIndianReg, normalizeRegInput } from '../utils/formatters';

export default function DriverRegisterPage() {
  const [form, setForm] = useState({
    registrationNumber: '',
    vehicleType: 'CAR_JEEP_VAN',
    ownerName: '',
    ownerPhone: '',
    vehicleModel: '',
    fastagId: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const norm = normalizeRegInput(form.registrationNumber);
    if (!isValidIndianReg(norm)) {
      setError('Invalid Indian registration number format (e.g. WB02AB1234)');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/public/register-vehicle', {
        ...form,
        registrationNumber: norm,
      });
      setConfirmation(res.data.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-navy-900 via-navy-800 to-slate-900 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-700/60 bg-white dark:bg-slate-900 p-7 shadow-2xl">
        <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600">
              <Car className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                Driver Vehicle Self-Registration
              </h1>
              <p className="text-xs text-slate-500">
                Submit vehicle & FASTag details for Administrator approval
              </p>
            </div>
          </div>
          <Link
            to="/login"
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Staff Login
          </Link>
        </div>

        {confirmation ? (
          <div className="mt-6 text-center space-y-4">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 mx-auto">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Registration Submitted</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Vehicle <strong>{confirmation.vehicle.registration_number}</strong> is pending Administrator approval
              (initial FASTag balance: ₹0.00).
            </p>
            <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-4">
              <p className="text-xs uppercase tracking-wider text-slate-500">Confirmation Reference</p>
              <p className="text-lg font-mono font-bold text-navy-700 dark:text-blue-400 mt-1">
                {confirmation.confirmationNumber}
              </p>
            </div>
            <div className="flex justify-center gap-3 pt-2">
              <button
                onClick={() => {
                  setConfirmation(null);
                  setForm({
                    registrationNumber: '',
                    vehicleType: 'CAR_JEEP_VAN',
                    ownerName: '',
                    ownerPhone: '',
                    vehicleModel: '',
                    fastagId: '',
                  });
                }}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold"
              >
                Register Another
              </button>
              <Link
                to="/login"
                className="px-4 py-2 rounded-xl bg-navy-700 text-white text-sm font-semibold"
              >
                Back to Login
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 dark:bg-red-950/40 dark:border-red-800 p-3 text-sm text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Registration Number *</label>
                <input
                  required
                  value={form.registrationNumber}
                  onChange={(e) => setForm({ ...form, registrationNumber: e.target.value.toUpperCase() })}
                  placeholder="WB02AB1234"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Vehicle Category *</label>
                <select
                  value={form.vehicleType}
                  onChange={(e) => setForm({ ...form, vehicleType: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  {Object.entries(VEHICLE_TYPE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>{lbl}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Owner / Driver Name *</label>
                <input
                  required
                  value={form.ownerName}
                  onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Phone Number *</label>
                <input
                  required
                  value={form.ownerPhone}
                  onChange={(e) => setForm({ ...form, ownerPhone: e.target.value })}
                  placeholder="+91-98300..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Vehicle Model (Optional)</label>
                <input
                  value={form.vehicleModel}
                  onChange={(e) => setForm({ ...form, vehicleModel: e.target.value })}
                  placeholder="e.g. Maruti Swift"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">FASTag ID (Optional)</label>
                <input
                  value={form.fastagId}
                  onChange={(e) => setForm({ ...form, fastagId: e.target.value.toUpperCase() })}
                  placeholder="FTAG-WB-..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm uppercase font-mono"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-navy-700 hover:bg-navy-800 disabled:opacity-60 text-white text-sm font-semibold"
            >
              {submitting ? 'Submitting...' : 'Submit Registration Request'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
