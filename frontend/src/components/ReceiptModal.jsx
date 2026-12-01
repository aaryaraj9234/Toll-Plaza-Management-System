import React from 'react';
import { Printer, CheckCircle2, X, ShieldAlert } from 'lucide-react';
import { formatDateTime, formatINR } from '../utils/formatters';
import { JOURNEY_TYPE_LABELS, VEHICLE_TYPE_LABELS } from '../constants/enums';
import StatusBadge from './StatusBadge';

export default function ReceiptModal({ transaction, onClose }) {
  if (!transaction) return null;

  const handlePrint = async () => {
    if (window.electronAPI?.printReceipt) {
      await window.electronAPI.printReceipt();
    } else {
      window.print();
    }
  };

  const plazaName = transaction.plazaInfo?.PLAZA_NAME || 'Dankuni Express Toll Plaza (NH-19)';
  const plazaLoc = transaction.plazaInfo?.PLAZA_LOCATION || 'Dankuni, Hooghly, West Bengal';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 no-print">
          <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Digital Toll Receipt
          </span>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 text-slate-900 dark:text-slate-100" id="printable-receipt">
          <div className="text-center border-b border-dashed border-slate-300 dark:border-slate-700 pb-4">
            <div className="inline-flex items-center justify-center h-10 w-10 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 mb-2">
              {transaction.payment_status === 'REFUNDED' ? (
                <ShieldAlert className="h-5 w-5 text-amber-600" />
              ) : (
                <CheckCircle2 className="h-5 w-5" />
              )}
            </div>
            <h2 className="text-base font-bold uppercase tracking-wide">{plazaName}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {plazaLoc} • Code: {transaction.plaza_code || transaction.plazaInfo?.PLAZA_CODE || 'NH19-DK-01'}
            </p>
            <div className="mt-2 flex items-center justify-center gap-2">
              <StatusBadge value={transaction.payment_status} />
              {transaction.is_simulated === 1 && <StatusBadge value="INFO" label="SIMULATED" />}
              {transaction.is_registered_vehicle === false && (
                <StatusBadge value="WARNING" label="Unregistered Vehicle" />
              )}
            </div>
          </div>

          <div className="mt-4 space-y-2.5 text-sm">
            <Row label="Receipt No" value={transaction.receipt_number} mono />
            <Row label="Transaction ID" value={transaction.transaction_uid} mono />
            <Row label="Date & Time" value={formatDateTime(transaction.created_at)} />
            <Row label="Plaza Code" value={transaction.plaza_code || transaction.plazaInfo?.PLAZA_CODE || 'NH19-DK-01'} mono />
            <Row label="Toll Lane" value={`${transaction.lane_number || ''} ${transaction.lane_name ? `(${transaction.lane_name})` : ''}`} />
            <Row
              label="Vehicle Reg No"
              value={`${transaction.registration_number}${transaction.is_registered_vehicle === false ? ' (Unregistered)' : ''}`}
              bold
            />
            <Row label="Vehicle Category" value={VEHICLE_TYPE_LABELS[transaction.vehicle_type] || transaction.vehicle_type} />
            <Row label="Journey Type" value={JOURNEY_TYPE_LABELS[transaction.journey_type] || transaction.journey_type} />
            <Row label="Payment Mode" value={transaction.payment_mode} />
            {transaction.payment_reference && (
              <Row label="Payment Ref" value={transaction.payment_reference} mono />
            )}
            {transaction.payment_mode === 'CASH' && transaction.cash_collected_paise != null && (
              <>
                <Row label="Cash Collected" value={formatINR(transaction.cash_collected_paise)} />
                <Row label="Change Due" value={formatINR(transaction.change_due_paise || 0)} />
              </>
            )}
            <Row label="Operator" value={transaction.operator_name || transaction.operator_username || 'System'} />
          </div>

          <div className="mt-4 pt-3 border-t border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">Total Toll Paid</span>
            <span className="text-xl font-extrabold text-navy-700 dark:text-blue-400">
              {formatINR(transaction.final_amount_paise)}
            </span>
          </div>

          {transaction.payment_status === 'REFUNDED' && transaction.refund_reason && (
            <div className="mt-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 p-2.5 text-xs text-amber-800 dark:text-amber-200">
              <strong>Refunded:</strong> {transaction.refund_reason}
            </div>
          )}

          <p className="mt-5 text-center text-[11px] text-slate-400">
            Have a safe journey. Please retain this receipt for same-day return verification.
          </p>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3 no-print">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Close
          </button>
          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-navy-700 hover:bg-navy-800 text-white shadow-sm"
          >
            <Printer className="h-4 w-4" />
            Print Receipt
          </button>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, mono = false, bold = false }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-slate-500 dark:text-slate-400 shrink-0">{label}</span>
      <span
        className={`text-right truncate ${mono ? 'font-mono text-xs' : ''} ${
          bold ? 'font-bold text-slate-900 dark:text-white tracking-wide' : 'font-medium'
        }`}
      >
        {value || '—'}
      </span>
    </div>
  );
}
