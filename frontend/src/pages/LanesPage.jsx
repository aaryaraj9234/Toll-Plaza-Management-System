import React, { useCallback, useEffect, useState } from 'react';
import { Plus, GitFork } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatINR } from '../utils/formatters';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';

export default function LanesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'ADMIN';

  const [lanes, setLanes] = useState([]);
  const [operators, setOperators] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    laneNumber: '',
    laneName: '',
    laneType: 'HYBRID',
    direction: 'NORTHBOUND',
    status: 'OPEN',
    assignedOperatorId: '',
  });

  const loadData = useCallback(async () => {
    try {
      const lanesRes = await api.get('/lanes');
      setLanes(lanesRes.data.data);
      if (isAdmin) {
        const usersRes = await api.get('/users?role=TOLL_OPERATOR&limit=100');
        setOperators(usersRes.data.data.items || []);
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  }, [isAdmin, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleStatusChange = async (lane, status) => {
    try {
      await api.put(`/lanes/${lane.id}`, { status });
      showToast(`${lane.lane_number} set to ${status}`, 'success');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAssignOperator = async (lane, opId) => {
    try {
      await api.put(`/lanes/${lane.id}`, { assignedOperatorId: opId || null });
      showToast(`Updated operator for ${lane.lane_number}`, 'success');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCreateLane = async (e) => {
    e.preventDefault();
    try {
      await api.post('/lanes', {
        ...form,
        assignedOperatorId: form.assignedOperatorId ? Number(form.assignedOperatorId) : null,
      });
      showToast('Toll lane created', 'success');
      setModalOpen(false);
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Toll Lane Monitoring & Control</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Open, close, or place lanes under maintenance; closed lanes block toll collection automatically
          </p>
        </div>
        {isAdmin && (
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-navy-700 hover:bg-navy-800 text-white text-sm font-semibold"
          >
            <Plus className="h-4 w-4" />
            Add Lane
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {lanes.map((lane) => (
          <div
            key={lane.id}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600">
                  <GitFork className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base">{lane.lane_number}</h3>
                  <p className="text-xs text-slate-500">{lane.lane_name}</p>
                </div>
              </div>
              <StatusBadge value={lane.status} />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl">
              <div>
                <p className="text-slate-400">Today Vehicles</p>
                <p className="font-bold text-sm">{lane.today_vehicles}</p>
              </div>
              <div>
                <p className="text-slate-400">Today Collection</p>
                <p className="font-bold text-sm text-emerald-600">{formatINR(lane.today_revenue_paise)}</p>
              </div>
              <div>
                <p className="text-slate-400">Lane Type</p>
                <p className="font-semibold">{lane.lane_type}</p>
              </div>
              <div>
                <p className="text-slate-400">Direction</p>
                <p className="font-semibold">{lane.direction}</p>
              </div>
            </div>

            {isAdmin && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">Assigned Operator</label>
                <select
                  value={lane.assigned_operator_id || ''}
                  onChange={(e) => handleAssignOperator(lane, e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                >
                  <option value="">Unassigned</option>
                  {operators.map((op) => (
                    <option key={op.id} value={op.id}>{op.fullName} ({op.username})</option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              {['OPEN', 'CLOSED', 'MAINTENANCE'].map((st) => (
                <button
                  key={st}
                  onClick={() => handleStatusChange(lane, st)}
                  disabled={lane.status === st}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition ${
                    lane.status === st
                      ? 'bg-navy-700 text-white border-navy-700'
                      : 'border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <Modal open={modalOpen} title="Add New Toll Lane" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreateLane} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Lane Number *</label>
              <input
                required
                placeholder="L7"
                value={form.laneNumber}
                onChange={(e) => setForm({ ...form, laneNumber: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Lane Type</label>
              <select
                value={form.laneType}
                onChange={(e) => setForm({ ...form, laneType: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="FASTAG">FASTAG</option>
                <option value="CASH">CASH</option>
                <option value="HYBRID">HYBRID</option>
                <option value="VIP">VIP</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Lane Name *</label>
            <input
              required
              placeholder="Lane 7 - Express Exit"
              value={form.laneName}
              onChange={(e) => setForm({ ...form, laneName: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Direction</label>
              <select
                value={form.direction}
                onChange={(e) => setForm({ ...form, direction: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="NORTHBOUND">NORTHBOUND</option>
                <option value="SOUTHBOUND">SOUTHBOUND</option>
                <option value="EASTBOUND">EASTBOUND</option>
                <option value="WESTBOUND">WESTBOUND</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Initial Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="OPEN">OPEN</option>
                <option value="CLOSED">CLOSED</option>
                <option value="MAINTENANCE">MAINTENANCE</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold rounded-lg bg-navy-700 text-white">
              Create Lane
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
