import React, { useEffect, useState } from 'react';
import {
  Search,
  CreditCard,
  AlertTriangle,
  ShieldAlert,
  DoorOpen,
  Wallet,
} from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import { computeChangeDuePaise, formatINR, normalizeRegInput } from '../utils/formatters';
import { JOURNEY_TYPE_LABELS, VEHICLE_TYPE_LABELS } from '../constants/enums';
import StatusBadge from '../components/StatusBadge';
import ReceiptModal from '../components/ReceiptModal';

export default function TollCollectionPage() {
  const { showToast } = useToast();

  const [lanes, setLanes] = useState([]);
  const [sampleVehicles, setSampleVehicles] = useState([]);
  const [laneId, setLaneId] = useState('');
  const [regNumber, setRegNumber] = useState('');
  const [vehicleType, setVehicleType] = useState('');
  const [journeyType, setJourneyType] = useState('SINGLE');
  const [paymentMode, setPaymentMode] = useState('FASTAG');
  const [cashCollectedInr, setCashCollectedInr] = useState('');
  const [upiId, setUpiId] = useState('');
  const [cardLast4, setCardLast4] = useState('');
  const [notes, setNotes] = useState('');

  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState('');
  const [duplicateWarning, setDuplicateWarning] = useState(false);
  const [supervisorUsername, setSupervisorUsername] = useState('');
  const [supervisorPassword, setSupervisorPassword] = useState('');
  const [processing, setProcessing] = useState(false);
  const [barrierOpen, setBarrierOpen] = useState(false);
  const [receiptTx, setReceiptTx] = useState(null);

  useEffect(() => {
    const loadInitial = async () => {
      try {
        const [lanesRes, vehRes] = await Promise.all([
          api.get('/lanes'),
          api.get('/vehicles?limit=12'),
        ]);
        const laneList = lanesRes.data.data;
        setLanes(laneList);
        const firstOpen = laneList.find((l) => l.status === 'OPEN') || laneList[0];
        if (firstOpen) setLaneId(String(firstOpen.id));
        setSampleVehicles(vehRes.data.data.items || []);
      } catch (err) {
        showToast(err.message, 'error');
      }
    };
    loadInitial();
  }, [showToast]);

  const handleCalculatePreview = async (overrideReg = null, overrideType = null, overrideMode = null) => {
    const reg = normalizeRegInput(overrideReg ?? regNumber);
    if (!reg) {
      setPreview(null);
      setPreviewError('Enter a vehicle registration number to calculate toll.');
      return;
    }
    setPreviewError('');
    const effectiveType = overrideType ?? vehicleType;
    const effectiveMode = overrideMode ?? paymentMode;

    try {
      // First check if vehicle is registered if no vehicleType was chosen yet
      let resolvedType = effectiveType;
      let resolvedMode = effectiveMode;
      if (!resolvedType) {
        const lookupRes = await api.get(`/vehicles/lookup?regNumber=${encodeURIComponent(reg)}`);
        const found = lookupRes.data.data;
        if (found) {
          resolvedType = found.vehicle_type;
          setVehicleType(found.vehicle_type);
          if (found.fastag_status !== 'ACTIVE' && resolvedMode === 'FASTAG') {
            resolvedMode = 'CASH';
            setPaymentMode('CASH');
          }
        } else {
          setPreview(null);
          if (resolvedMode === 'FASTAG') {
            setPaymentMode('CASH');
          }
          setPreviewError('Unregistered vehicle: please select the Vehicle Category manually and use CASH, UPI, or CARD.');
          return;
        }
      }

      const res = await api.post('/transactions/preview', {
        laneId: Number(laneId),
        registrationNumber: reg,
        vehicleType: resolvedType,
        journeyType,
        paymentMode: resolvedMode,
      });
      const p = res.data.data;
      setPreview(p);
      if (p.vehicle) {
        setVehicleType(p.vehicle.vehicle_type);
      } else if (resolvedMode === 'FASTAG') {
        setPaymentMode('CASH');
      }
      if (resolvedMode === 'CASH' && !cashCollectedInr) {
        setCashCollectedInr(String((p.amountPaise / 100).toFixed(2)));
      }
    } catch (err) {
      setPreview(null);
      setPreviewError(err.message);
    }
  };

  const handleSelectQuickVehicle = (v) => {
    const nextMode = v.fastag_status === 'ACTIVE' ? 'FASTAG' : 'CASH';
    setRegNumber(v.registration_number);
    setVehicleType(v.vehicle_type);
    setPaymentMode(nextMode);
    setDuplicateWarning(false);
    setSupervisorUsername('');
    setSupervisorPassword('');
    setTimeout(() => handleCalculatePreview(v.registration_number, v.vehicle_type, nextMode), 50);
  };

  const handleCollect = async (e) => {
    e.preventDefault();
    const normReg = normalizeRegInput(regNumber);
    if (!normReg) {
      showToast('Vehicle registration number is required', 'warning');
      return;
    }
    if (!preview?.vehicle && !vehicleType) {
      showToast('Please select a Vehicle Category for this unregistered vehicle', 'warning');
      return;
    }
    if (!preview?.vehicle && paymentMode === 'FASTAG') {
      showToast('Unregistered vehicles cannot pay via FASTag. Use CASH, UPI, or CARD.', 'warning');
      return;
    }

    setProcessing(true);
    setPreviewError('');
    try {
      const idempotencyKey = `BOOTH-${laneId}-${normReg}-${Date.now()}`;
      const res = await api.post('/transactions', {
        laneId: Number(laneId),
        registrationNumber: normReg,
        vehicleType,
        journeyType,
        paymentMode,
        ...(paymentMode === 'CASH' ? { cashCollectedInr } : {}),
        ...(paymentMode === 'UPI' ? { upiId } : {}),
        ...(paymentMode === 'CARD' ? { cardLast4 } : {}),
        notes,
        forceDuplicateOverride: duplicateWarning && Boolean(supervisorUsername && supervisorPassword),
        ...(duplicateWarning ? { supervisorUsername, supervisorPassword } : {}),
        idempotencyKey,
      });

      const tx = res.data.data.transaction;
      setReceiptTx(tx);
      setBarrierOpen(true);
      setDuplicateWarning(false);
      setSupervisorUsername('');
      setSupervisorPassword('');
      showToast(`Toll collected (${formatINR(tx.final_amount_paise)}) — Barrier Opened!`, 'success');
      setTimeout(() => setBarrierOpen(false), 4000);
      await handleCalculatePreview(normReg, tx.vehicle_type, paymentMode);
    } catch (err) {
      setPreviewError(err.message);
      if (err.code === 'DUPLICATE_TOLL_WARNING') {
        setDuplicateWarning(true);
      }
      showToast(err.message, err.code === 'VEHICLE_BLOCKED' ? 'error' : 'warning', 6000);
    } finally {
      setProcessing(false);
    }
  };

  const selectedLane = lanes.find((l) => String(l.id) === String(laneId));

  const exemptVehicle = Boolean(preview?.isExempt);

  return (
    <form onSubmit={handleCollect} className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Column: Booth Vehicle & Payment Inputs */}
      <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Toll Booth Collection Terminal
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Vehicle lookup, rate calculation, Cash / FASTag / UPI / Card checkout
            </p>
          </div>
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition ${
              barrierOpen
                ? 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300 animate-pulse'
                : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
            }`}
          >
            <DoorOpen className="h-3.5 w-3.5" />
            {barrierOpen ? 'BARRIER OPEN' : 'BARRIER CLOSED'}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Select Toll Lane</label>
            <select
              value={laneId}
              onChange={(e) => setLaneId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              {lanes.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.lane_number} — {l.lane_name} [{l.status}]
                </option>
              ))}
            </select>
            {selectedLane && selectedLane.status !== 'OPEN' && (
              <p className="mt-1 text-xs text-rose-600 dark:text-rose-400 font-medium">
                Lane is {selectedLane.status}. Collections will be rejected.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Vehicle Reg Number</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={regNumber}
                onChange={(e) => {
                  setRegNumber(e.target.value.toUpperCase());
                  setVehicleType('');
                  setPreview(null);
                  setDuplicateWarning(false);
                  setSupervisorUsername('');
                  setSupervisorPassword('');
                }}
                placeholder="e.g. WB02AB1234"
                className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold uppercase tracking-wider"
              />
              <button
                type="button"
                onClick={() => handleCalculatePreview()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-sm font-semibold shrink-0"
              >
                <Search className="h-4 w-4" />
                Lookup
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Vehicle Category</label>
            <select
              value={vehicleType}
              disabled={Boolean(preview?.vehicle)}
              onChange={(e) => setVehicleType(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm disabled:opacity-70"
            >
              <option value="">-- Select Category --</option>
              {Object.entries(VEHICLE_TYPE_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Journey Type</label>
            <select
              value={journeyType}
              onChange={(e) => setJourneyType(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              {Object.entries(JOURNEY_TYPE_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">Payment Mode</label>
          <div className="grid grid-cols-4 gap-2">
            {['FASTAG', 'CASH', 'UPI', 'CARD'].map((mode) => (
              <button
                key={mode}
                type="button"
                disabled={mode === 'FASTAG' && preview && !preview.vehicle}
                onClick={() => setPaymentMode(mode)}
                className={`py-2.5 rounded-xl text-xs font-bold border transition disabled:opacity-40 ${
                  paymentMode === mode
                    ? 'bg-navy-700 text-white border-navy-700 shadow-sm'
                    : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        {paymentMode === 'CASH' && !exemptVehicle && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3.5">
            <div>
              <label className="block text-xs font-semibold mb-1">Cash Collected (INR) *</label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={cashCollectedInr}
                onChange={(e) => setCashCollectedInr(e.target.value)}
                placeholder={preview ? (preview.amountPaise / 100).toFixed(2) : 'Enter cash received'}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold"
              />
            </div>
            <div className="flex flex-col justify-center">
              <span className="text-xs font-semibold text-slate-500">Change Due to Driver</span>
              {preview ? (
                (() => {
                  const calc = computeChangeDuePaise(cashCollectedInr, preview.amountPaise);
                  if (!cashCollectedInr) return <span className="text-sm text-slate-400">Enter cash amount</span>;
                  if (!calc.valid) {
                    return (
                      <span className="text-sm font-bold text-rose-600 dark:text-rose-400">
                        Short by {formatINR(preview.amountPaise - calc.cashPaise)}
                      </span>
                    );
                  }
                  return (
                    <span className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400">
                      {formatINR(calc.changePaise)}
                    </span>
                  );
                })()
              ) : (
                <span className="text-sm text-slate-400">Lookup vehicle to compute</span>
              )}
            </div>
          </div>
        )}

        {paymentMode === 'UPI' && !exemptVehicle && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3.5">
            <label className="block text-xs font-semibold mb-1">Customer UPI ID *</label>
            <input
              type="text"
              required
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="e.g. driver@okaxis (demo: decline@okaxis, timeout@okaxis)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
        )}

        {paymentMode === 'CARD' && !exemptVehicle && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3.5">
            <label className="block text-xs font-semibold mb-1">Card Last 4 Digits * (PAN/CVV never stored)</label>
            <input
              type="text"
              required
              maxLength={4}
              pattern="\d{4}"
              value={cardLast4}
              onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="e.g. 4242 (demo: 0000 = decline, 9999 = timeout)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Operator Notes (Optional)</label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional remarks..."
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
        </div>
      </div>

      {/* Right Column: Live Calculation, Action Controls & Quick Fleet */}
      <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-20">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {preview ? 'Calculated Toll Payable' : 'Toll Checkout Summary'}
              </p>
              <p className="text-3xl font-extrabold text-navy-700 dark:text-blue-400 mt-1">
                {preview ? formatINR(preview.amountPaise) : '—'}
              </p>
              {preview?.isExempt && (
                <p className="text-xs font-semibold text-sky-600 dark:text-sky-400 mt-0.5">
                  Exempt Vehicle (Base {formatINR(preview.baseAmountPaise)} waived)
                </p>
              )}
            </div>
            <div className="text-right">
              {preview ? (
                preview.vehicle ? (
                  <>
                    <p className="text-sm font-semibold truncate max-w-[160px]">{preview.vehicle.owner_name}</p>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 mt-1">
                      <StatusBadge value={preview.vehicle.status} />
                      {preview.vehicle.fastag_id && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-300">
                          <Wallet className="h-3.5 w-3.5" />
                          {formatINR(preview.vehicle.fastag_balance_paise)}
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <StatusBadge value="WARNING" label="Unregistered" />
                )
              ) : (
                <span className="text-xs text-slate-400">Awaiting vehicle lookup</span>
              )}
            </div>
          </div>

          {preview?.warnings?.length > 0 && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3 space-y-1">
              {preview.warnings.map((w, i) => (
                <p key={i} className="text-xs font-medium text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {w.message}
                </p>
              ))}
            </div>
          )}

          {previewError && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300 space-y-2.5">
              <div className="flex items-start gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                <p className="font-medium flex-1">{previewError}</p>
              </div>
              {duplicateWarning && (
                <div className="rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 p-2.5 space-y-2 text-slate-800 dark:text-slate-100">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    Supervisor Override Required (5-Min Duplicate)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={supervisorUsername}
                      onChange={(e) => setSupervisorUsername(e.target.value)}
                      placeholder="ADMIN / ACCOUNTANT User"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                    />
                    <input
                      type="password"
                      value={supervisorPassword}
                      onChange={(e) => setSupervisorPassword(e.target.value)}
                      placeholder="Supervisor Password"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => handleCalculatePreview()}
              className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Calculate Toll
            </button>
            <button
              type="submit"
              disabled={processing}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-bold shadow-sm"
            >
              <CreditCard className="h-4 w-4 shrink-0" />
              {processing ? 'Processing...' : 'Collect & Print Receipt'}
            </button>
          </div>
        </div>

        {/* Quick Vehicle Lookup (Demo Fleet) */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 mb-0.5">
            Quick Vehicle Lookup (Sample Fleet)
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">
            Click a vehicle to test FASTag, low balance, exempt, or blocked alerts.
          </p>
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {sampleVehicles.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => handleSelectQuickVehicle(v)}
                className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 hover:border-blue-400 dark:hover:border-blue-600 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-xs text-slate-900 dark:text-white">
                    {v.registration_number}
                  </span>
                  <StatusBadge value={v.status} />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {VEHICLE_TYPE_LABELS[v.vehicle_type]} • {v.owner_name}
                </p>
                <div className="mt-1 flex items-center justify-between text-[11px]">
                  <span className="font-mono text-slate-400">{v.fastag_id || 'No FASTag'}</span>
                  {v.fastag_id && (
                    <span
                      className={`font-semibold ${
                        v.fastag_balance_paise < 15000 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {formatINR(v.fastag_balance_paise)}
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      <ReceiptModal transaction={receiptTx} onClose={() => setReceiptTx(null)} />
    </form>
  );
}
