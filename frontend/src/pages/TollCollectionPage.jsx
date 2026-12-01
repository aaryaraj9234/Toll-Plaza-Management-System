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

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Left 2 cols: Booth Form */}
      <div className="lg:col-span-2 space-y-5">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Toll Booth Collection Terminal
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Automatic rate calculation, Cash / FASTag / UPI / Card checkout, duplicate & blocked-vehicle checks
              </p>
            </div>
            <div
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                barrierOpen
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300 animate-pulse'
                  : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
              }`}
            >
              <DoorOpen className="h-4 w-4" />
              {barrierOpen ? 'BARRIER OPEN — VEHICLE PASSING' : 'BARRIER CLOSED'}
            </div>
          </div>

          <form onSubmit={handleCollect} className="mt-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1.5">Select Toll Lane</label>
                <select
                  value={laneId}
                  onChange={(e) => setLaneId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  {lanes.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.lane_number} — {l.lane_name} [{l.status}]
                    </option>
                  ))}
                </select>
                {selectedLane && selectedLane.status !== 'OPEN' && (
                  <p className="mt-1 text-xs text-red-600 font-medium">
                    Warning: Lane is {selectedLane.status}. Collections will be rejected.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium mb-1.5">Vehicle Registration Number</label>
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
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold uppercase tracking-wider"
                  />
                  <button
                    type="button"
                    onClick={() => handleCalculatePreview()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-sm font-medium"
                  >
                    <Search className="h-4 w-4" />
                    Lookup
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1.5">Vehicle Category</label>
                <select
                  value={vehicleType}
                  disabled={Boolean(preview?.vehicle)}
                  onChange={(e) => setVehicleType(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm disabled:opacity-70"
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
                <label className="block text-sm font-medium mb-1.5">Journey Type</label>
                <select
                  value={journeyType}
                  onChange={(e) => setJourneyType(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  {Object.entries(JOURNEY_TYPE_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1.5">Payment Mode</label>
                <div className="grid grid-cols-4 gap-1">
                  {['FASTAG', 'CASH', 'UPI', 'CARD'].map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={mode === 'FASTAG' && preview && !preview.vehicle}
                      onClick={() => setPaymentMode(mode)}
                      className={`py-2.5 rounded-xl text-[11px] font-bold border transition disabled:opacity-40 ${
                        paymentMode === mode
                          ? 'bg-navy-700 text-white border-navy-700'
                          : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {paymentMode === 'CASH' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4">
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
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold"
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
                          <span className="text-sm font-bold text-red-600">
                            Short by {formatINR(preview.amountPaise - calc.cashPaise)}
                          </span>
                        );
                      }
                      return (
                        <span className="text-xl font-extrabold text-emerald-600">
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

            {paymentMode === 'UPI' && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4">
                <label className="block text-xs font-semibold mb-1">Customer UPI ID *</label>
                <input
                  type="text"
                  required
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="e.g. driver@okaxis (demo hooks: decline@okaxis, timeout@okaxis)"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            )}

            {paymentMode === 'CARD' && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4">
                <label className="block text-xs font-semibold mb-1">Card Last 4 Digits * (Full card/CVV never stored)</label>
                <input
                  type="text"
                  required
                  maxLength={4}
                  pattern="\d{4}"
                  value={cardLast4}
                  onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="e.g. 4242 (demo hooks: 0000 = decline, 9999 = timeout)"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
            )}

            <div>
              <label className="block text-sm font-medium mb-1.5">Operator Notes (Optional)</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional remarks..."
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>

            {previewError && (
              <div className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 p-4 text-sm text-red-700 dark:text-red-300 space-y-3">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
                  <p className="font-medium flex-1">{previewError}</p>
                </div>
                {duplicateWarning && (
                  <div className="rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 p-3 space-y-2 text-slate-800 dark:text-slate-100">
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                      Supervisor Approval Required for 5-Minute Duplicate Override
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={supervisorUsername}
                        onChange={(e) => setSupervisorUsername(e.target.value)}
                        placeholder="Supervisor Username (ADMIN / ACCOUNTANT)"
                        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                      />
                      <input
                        type="password"
                        value={supervisorPassword}
                        onChange={(e) => setSupervisorPassword(e.target.value)}
                        placeholder="Supervisor Password"
                        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {preview && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-wider text-slate-500">Calculated Toll Fee</p>
                    <p className="text-2xl font-extrabold text-navy-700 dark:text-blue-400">
                      {formatINR(preview.amountPaise)}
                    </p>
                  </div>
                  <div className="text-right">
                    {preview.vehicle ? (
                      <>
                        <p className="text-sm font-semibold">{preview.vehicle.owner_name}</p>
                        <div className="flex items-center justify-end gap-2 mt-1">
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
                      <StatusBadge value="WARNING" label="Unregistered Vehicle" />
                    )}
                  </div>
                </div>

                {preview.warnings?.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-700">
                    {preview.warnings.map((w, i) => (
                      <p key={i} className="text-xs font-medium text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        {w.message}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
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
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-bold shadow-sm"
              >
                <CreditCard className="h-4 w-4" />
                {processing ? 'Processing...' : 'Confirm Payment & Open Barrier'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Right Col: Quick Vehicle Test Selector */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm h-fit">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
          Quick Vehicle Lookup (Demo Fleet)
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
          Click any vehicle to test FASTag, low balance, or blocked-vehicle alerts.
        </p>
        <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
          {sampleVehicles.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => handleSelectQuickVehicle(v)}
              className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 p-3 hover:border-blue-400 dark:hover:border-blue-600 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sm text-slate-900 dark:text-white">
                  {v.registration_number}
                </span>
                <StatusBadge value={v.status} />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {VEHICLE_TYPE_LABELS[v.vehicle_type]} • {v.owner_name}
              </p>
              <div className="mt-1.5 flex items-center justify-between text-xs">
                <span className="font-mono text-slate-400">{v.fastag_id || 'No FASTag'}</span>
                {v.fastag_id && (
                  <span
                    className={`font-semibold ${
                      v.fastag_balance_paise < 15000 ? 'text-amber-600' : 'text-emerald-600'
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

      <ReceiptModal transaction={receiptTx} onClose={() => setReceiptTx(null)} />
    </div>
  );
}
