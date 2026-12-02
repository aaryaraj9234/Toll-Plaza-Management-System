import React, { useCallback, useEffect, useState } from 'react';
import { Play, Pause, Square, RotateCcw, Zap, Activity } from 'lucide-react';
import api from '../services/api';
import { useWebSocket } from '../context/WebSocketContext';
import { useToast } from '../context/ToastContext';
import { formatDateTime, formatINR } from '../utils/formatters';
import StatusBadge from '../components/StatusBadge';
import StatCard from '../components/StatCard';

export default function LiveSimulationPage() {
  const { lastEvent } = useWebSocket();
  const { showToast } = useToast();

  const [sim, setSim] = useState(null);
  const [intervalMs, setIntervalMs] = useState(2500);
  const [successProb, setSuccessProb] = useState(0.9);

  const loadStatus = useCallback(async () => {
    try {
      const res = await api.get('/simulation/status');
      setSim(res.data.data);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }, [showToast]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (
      lastEvent &&
      ['SIMULATION_EVENT', 'SIMULATION_STATUS', 'SIMULATION_RESET', 'TRANSACTION_CREATED'].includes(lastEvent.type)
    ) {
      loadStatus();
    }
  }, [lastEvent, loadStatus]);

  const callAction = async (endpoint, body = {}) => {
    try {
      const res = await api.post(`/simulation/${endpoint}`, body);
      if (endpoint !== 'trigger') {
        setSim(res.data.data);
      } else {
        await loadStatus();
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Live Vehicle & Plaza Simulation</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Interactive simulation mode — simulated vehicles, FASTag deductions, and barrier openings are isolated from operational records
          </p>
        </div>
        <StatusBadge
          value={sim?.status === 'RUNNING' ? 'OPEN' : sim?.status === 'PAUSED' ? 'MAINTENANCE' : 'INACTIVE'}
          label={`Simulation: ${sim?.status || 'STOPPED'}`}
        />
      </div>

      {/* Controls */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center gap-2.5">
          {sim?.status !== 'RUNNING' && sim?.status !== 'PAUSED' && (
            <button
              onClick={() => callAction('start', { intervalMs, successProbability: successProb })}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
            >
              <Play className="h-4 w-4" />
              Start Simulation
            </button>
          )}
          {sim?.status === 'RUNNING' && (
            <button
              onClick={() => callAction('pause')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold"
            >
              <Pause className="h-4 w-4" />
              Pause
            </button>
          )}
          {sim?.status === 'PAUSED' && (
            <button
              onClick={() => callAction('resume')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
            >
              <Play className="h-4 w-4" />
              Resume
            </button>
          )}
          {(sim?.status === 'RUNNING' || sim?.status === 'PAUSED') && (
            <button
              onClick={() => callAction('stop')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-800 text-white text-sm font-semibold"
            >
              <Square className="h-4 w-4" />
              Stop
            </button>
          )}
          <button
            onClick={() => callAction('trigger')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
          >
            <Zap className="h-4 w-4" />
            Trigger Single Arrival
          </button>
          <button
            onClick={async () => {
              await callAction('reset');
              showToast('Simulated records cleared (operational records untouched)', 'info');
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-sm font-semibold ml-auto"
          >
            <RotateCcw className="h-4 w-4" />
            Reset Simulated Data
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">
              Arrival Interval: {intervalMs} ms ({(intervalMs / 1000).toFixed(1)}s)
            </label>
            <input
              type="range"
              min="800"
              max="15000"
              step="200"
              value={intervalMs}
              onChange={(e) => setIntervalMs(Number(e.target.value))}
              className="w-full mt-1"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">
              Payment Success Probability: {Math.round(successProb * 100)}%
            </label>
            <input
              type="range"
              min="0.4"
              max="1"
              step="0.05"
              value={successProb}
              onChange={(e) => setSuccessProb(Number(e.target.value))}
              className="w-full mt-1"
            />
          </div>
        </div>
      </div>

      {sim && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatCard
              title="Simulated Vehicles"
              value={sim.stats.completed_count}
              subtitle={`${sim.stats.total_processed} total simulated entries`}
              icon={Activity}
              accent="blue"
            />
            <StatCard
              title="Simulated Revenue"
              value={formatINR(sim.stats.total_revenue_paise)}
              subtitle="Isolated from live plaza totals"
              accent="emerald"
            />
            <StatCard
              title="Simulated Alerts"
              value={sim.stats.alert_count}
              subtitle="Blocked / Low balance / Duplicate tests"
              accent="amber"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
              <h3 className="text-sm font-bold mb-3">Live Event Feed</h3>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {sim.recentEvents.length === 0 ? (
                  <p className="text-sm text-slate-400 py-8 text-center">Start simulation or trigger an arrival to observe live events.</p>
                ) : (
                  sim.recentEvents.map((ev) => (
                    <div key={ev.id} className="rounded-lg border border-slate-100 dark:border-slate-800 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <StatusBadge value={ev.outcome === 'BARRIER_OPENED' ? 'SUCCESS' : 'WARNING'} label={ev.outcome} />
                        <span className="text-slate-400">{new Date(ev.timestamp).toLocaleTimeString()}</span>
                      </div>
                      <p className="font-medium text-slate-700 dark:text-slate-200">{ev.message}</p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
              <h3 className="text-sm font-bold mb-3">Simulated Transactions Ledger</h3>
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <th className="py-2">Vehicle</th>
                      <th className="py-2">Lane</th>
                      <th className="py-2">Mode</th>
                      <th className="py-2">Amount</th>
                      <th className="py-2">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {sim.recentSimulated.length === 0 ? (
                      <tr><td colSpan={5} className="py-8 text-center text-slate-400">No simulated transactions yet.</td></tr>
                    ) : (
                      sim.recentSimulated.map((tx) => (
                        <tr key={tx.id}>
                          <td className="py-2 font-bold">{tx.registration_number}</td>
                          <td className="py-2">{tx.lane_number}</td>
                          <td className="py-2">{tx.payment_mode}</td>
                          <td className="py-2 font-semibold">{formatINR(tx.final_amount_paise)}</td>
                          <td className="py-2 text-slate-400">{formatDateTime(tx.created_at)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
