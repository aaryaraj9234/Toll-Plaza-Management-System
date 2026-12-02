import React, { useEffect, useState } from 'react';
import { Camera, Radio, CheckCircle2, AlertTriangle } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import { formatINR, isValidIndianReg, normalizeRegInput } from '../utils/formatters';
import { VEHICLE_TYPE_LABELS } from '../constants/enums';
import StatusBadge from '../components/StatusBadge';
import ReceiptModal from '../components/ReceiptModal';

export default function AnprRfidPage() {
  const { showToast } = useToast();
  const [lanes, setLanes] = useState([]);
  const [laneId, setLaneId] = useState('');

  // RFID state
  const [fastagId, setFastagId] = useState('FTAG-WB-900101');
  const [rfidVehicle, setRfidVehicle] = useState(null);
  const [receiptTx, setReceiptTx] = useState(null);

  // ANPR state
  const [imagePreview, setImagePreview] = useState('');
  const [anprResult, setAnprResult] = useState(null);
  const [manualPlate, setManualPlate] = useState('');
  const [anprVehicleType, setAnprVehicleType] = useState('');
  const [anprPaymentMode, setAnprPaymentMode] = useState('');
  const [anprCashInr, setAnprCashInr] = useState('');
  const [anprUpiId, setAnprUpiId] = useState('');
  const [anprCardLast4, setAnprCardLast4] = useState('');

  useEffect(() => {
    api.get('/lanes').then((res) => {
      setLanes(res.data.data);
      const open = res.data.data.find((l) => l.status === 'OPEN') || res.data.data[0];
      if (open) setLaneId(String(open.id));
    });
  }, []);

  const handleRfidDetect = async () => {
    try {
      const res = await api.get(`/vehicles/lookup?fastagId=${encodeURIComponent(fastagId)}`);
      setRfidVehicle(res.data.data);
      showToast(`RFID Tag ${fastagId} detected for ${res.data.data.registration_number}`, 'success');
    } catch (err) {
      setRfidVehicle(null);
      showToast(err.message, 'error');
    }
  };

  const handleRfidDeduct = async () => {
    if (!rfidVehicle) return;
    try {
      const res = await api.post('/transactions', {
        laneId: Number(laneId),
        registrationNumber: rfidVehicle.registration_number,
        journeyType: 'SINGLE',
        paymentMode: 'FASTAG',
        idempotencyKey: `RFID-${Date.now()}-${rfidVehicle.registration_number}`,
      });
      setReceiptTx(res.data.data.transaction);
      showToast('FASTag RFID toll deducted & barrier opened!', 'success');
      handleRfidDetect();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setImagePreview(url);
    try {
      const res = await api.post('/system/anpr/analyze', { filename: file.name });
      const data = res.data.data;
      setAnprResult(data);
      setManualPlate(data.registrationNumber || '');
      if (data.vehicle) {
        setAnprVehicleType(data.vehicle.vehicle_type);
        setAnprPaymentMode(data.vehicle.fastag_status === 'ACTIVE' ? 'FASTAG' : '');
      } else {
        setAnprVehicleType('');
        setAnprPaymentMode('');
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAnprVerifyAndBill = async () => {
    const cleanPlate = normalizeRegInput(manualPlate);
    if (!isValidIndianReg(cleanPlate)) {
      showToast('Enter a valid Indian registration number (e.g. WB02AB1234 or 22BH1234AA)', 'warning');
      return;
    }
    if (!anprVehicleType) {
      showToast('Please explicitly confirm the Vehicle Category before billing', 'warning');
      return;
    }
    if (!anprPaymentMode) {
      showToast('Please select a Payment Mode before billing', 'warning');
      return;
    }
    try {
      const res = await api.post('/transactions', {
        laneId: Number(laneId),
        registrationNumber: cleanPlate,
        vehicleType: anprVehicleType,
        journeyType: 'SINGLE',
        paymentMode: anprPaymentMode,
        ...(anprPaymentMode === 'CASH' ? { cashCollectedInr: anprCashInr } : {}),
        ...(anprPaymentMode === 'UPI' ? { upiId: anprUpiId } : {}),
        ...(anprPaymentMode === 'CARD' ? { cardLast4: anprCardLast4 } : {}),
        idempotencyKey: `ANPR-${Date.now()}-${cleanPlate}`,
      });
      setReceiptTx(res.data.data.transaction);
      showToast('Transaction processed from ANPR terminal', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 p-4 text-xs text-blue-800 dark:text-blue-200">
        <strong>Prototype Hardware Simulation Notice:</strong> Per SRS Section 1.3 &amp; 3.6, physical RFID readers
        and ANPR OCR cameras are not connected in this local web application. This module demonstrates the hardware
        integration workflow using simulated RFID tags and manual-fallback ANPR filename analysis.
      </div>

      <div className="max-w-xs">
        <label className="block text-xs font-semibold mb-1">Active Toll Lane</label>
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
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* RFID Simulation */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600">
              <Radio className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold">Simulated RFID FASTag Reader</h3>
              <p className="text-xs text-slate-500">Scan a FASTag ID to validate account & deduct toll</p>
            </div>
          </div>

          <div className="flex gap-2">
            <input
              value={fastagId}
              onChange={(e) => setFastagId(e.target.value.toUpperCase())}
              placeholder="FTAG-WB-900101"
              className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase"
            />
            <button
              onClick={handleRfidDetect}
              className="px-4 py-2 rounded-xl bg-navy-700 text-white text-sm font-semibold"
            >
              Simulate Scan
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5 text-xs">
            {['FTAG-WB-900101', 'FTAG-DL-900104', 'FTAG-WB-900106'].map((tag) => (
              <button
                key={tag}
                onClick={() => setFastagId(tag)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 font-mono"
              >
                {tag}
              </button>
            ))}
          </div>

          {rfidVehicle && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4 space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-bold text-base">{rfidVehicle.registration_number}</span>
                <StatusBadge value={rfidVehicle.status} />
              </div>
              <p className="text-xs text-slate-500">
                {VEHICLE_TYPE_LABELS[rfidVehicle.vehicle_type]} • Owner: {rfidVehicle.owner_name}
              </p>
              <p className="font-semibold text-emerald-600">
                Wallet Balance: {formatINR(rfidVehicle.fastag_balance_paise)}
              </p>
              <button
                onClick={handleRfidDeduct}
                className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm"
              >
                Deduct Toll & Open Barrier
              </button>
            </div>
          )}
        </div>

        {/* ANPR Manual-Fallback Module */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600">
              <Camera className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold">ANPR Camera Upload & Manual Fallback</h3>
              <p className="text-xs text-slate-500">
                Upload a vehicle image (e.g. named WB02AB1234.jpg) or enter plate manually
              </p>
            </div>
          </div>

          <input
            type="file"
            accept="image/*"
            onChange={handleImageUpload}
            className="block w-full text-sm file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-navy-700 file:text-white hover:file:bg-navy-800"
          />

          {imagePreview && (
            <img
              src={imagePreview}
              alt="Uploaded vehicle frame"
              className="h-36 w-full object-cover rounded-xl border border-slate-200 dark:border-slate-700"
            />
          )}

          {anprResult && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 text-xs space-y-1">
              <div className="flex items-center gap-2 font-semibold">
                {anprResult.detected ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                )}
                <span>{anprResult.source} (Confidence: {Math.round(anprResult.confidence * 100)}%)</span>
              </div>
              <p className="text-slate-500">{anprResult.note}</p>
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Verified / Manual Registration Number</label>
              <input
                value={manualPlate}
                onChange={(e) => setManualPlate(e.target.value.toUpperCase())}
                placeholder="WB02AB1234"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold uppercase"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Confirm Vehicle Category *</label>
                <select
                  value={anprVehicleType}
                  onChange={(e) => setAnprVehicleType(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="">-- Select Category --</option>
                  {Object.entries(VEHICLE_TYPE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>{lbl}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Confirm Payment Mode *</label>
                <select
                  value={anprPaymentMode}
                  onChange={(e) => setAnprPaymentMode(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="">-- Select Mode --</option>
                  {anprResult?.vehicle?.fastag_status === 'ACTIVE' && <option value="FASTAG">FASTag</option>}
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">Card</option>
                </select>
              </div>
            </div>

            {anprPaymentMode === 'CASH' && (
              <input
                type="number"
                min="0"
                step="0.01"
                value={anprCashInr}
                onChange={(e) => setAnprCashInr(e.target.value)}
                placeholder="Cash Collected (INR)"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            )}
            {anprPaymentMode === 'UPI' && (
              <input
                value={anprUpiId}
                onChange={(e) => setAnprUpiId(e.target.value)}
                placeholder="Customer UPI ID (e.g. driver@okaxis)"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            )}
            {anprPaymentMode === 'CARD' && (
              <input
                maxLength={4}
                value={anprCardLast4}
                onChange={(e) => setAnprCardLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Card Last 4 Digits"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
              />
            )}

            <button
              onClick={handleAnprVerifyAndBill}
              className="w-full px-4 py-2.5 rounded-xl bg-navy-700 hover:bg-navy-800 text-white text-sm font-semibold"
            >
              Confirm & Bill Vehicle
            </button>
          </div>
        </div>
      </div>

      <ReceiptModal transaction={receiptTx} onClose={() => setReceiptTx(null)} />
    </div>
  );
}
