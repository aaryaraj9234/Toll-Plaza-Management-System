import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, Lock, User, ArrowRight, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { resetStaticDemoState } from '../services/staticDemoServer';

export default function LoginPage() {
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(username, password);
      showToast(`Welcome back, ${user.fullName}`, 'success');
      navigate('/');
    } catch (err) {
      setError(err.message || 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (u, p) => {
    setUsername(u);
    setPassword(p);
    setError('');
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-navy-900 via-navy-800 to-slate-900 p-4">
      <div className="w-full max-w-4xl grid md:grid-cols-2 rounded-2xl overflow-hidden shadow-2xl border border-slate-700/60 bg-white dark:bg-slate-900">
        {/* Left Branding */}
        <div className="bg-navy-900 text-white p-8 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 border border-blue-400/30 text-blue-200 text-xs font-semibold">
              <ShieldCheck className="h-4 w-4" />
              Enterprise Web Edition
            </div>
            <h1 className="mt-5 text-3xl font-extrabold tracking-tight leading-tight">
              Toll Plaza Management System
            </h1>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              NH-19 Dankuni Express Plaza control terminal. Manage vehicle records, dynamic tariffs,
              FASTag prepaid wallets, live lane collection, alerts, and financial reports.
            </p>
          </div>

          {(import.meta.env.DEV || import.meta.env.VITE_STATIC_DEMO === 'true') && (
            <div className="mt-8 pt-6 border-t border-slate-700/70">
              <div className="flex items-center justify-between gap-2 mb-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Demo Accounts (Click to Auto-Fill)
                </p>
                {import.meta.env.VITE_STATIC_DEMO === 'true' && (
                  <button
                    type="button"
                    onClick={() => {
                      resetStaticDemoState();
                      showToast('GitHub Pages demo data reset to defaults', 'info');
                    }}
                    className="text-[11px] text-blue-300 hover:text-blue-200 underline"
                  >
                    Reset Demo Data
                  </button>
                )}
              </div>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => fillDemo('admin', 'Admin@12345')}
                  className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 border border-slate-700/70 hover:border-blue-400/60 cursor-pointer text-xs transition active:scale-[0.99]"
                >
                  <span className="font-semibold text-blue-300">Administrator:</span>{' '}
                  <span className="text-slate-200">admin / Admin@12345</span>
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo('operator1', 'Operator@123')}
                  className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 border border-slate-700/70 hover:border-emerald-400/60 cursor-pointer text-xs transition active:scale-[0.99]"
                >
                  <span className="font-semibold text-emerald-300">Toll Operator:</span>{' '}
                  <span className="text-slate-200">operator1 / Operator@123</span>
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo('accountant1', 'Account@123')}
                  className="w-full text-left px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 border border-slate-700/70 hover:border-amber-400/60 cursor-pointer text-xs transition active:scale-[0.99]"
                >
                  <span className="font-semibold text-amber-300">Accountant:</span>{' '}
                  <span className="text-slate-200">accountant1 / Account@123</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Form */}
        <div className="p-8 flex flex-col justify-center">
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Sign In</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Enter your authorized plaza credentials to continue.
          </p>

          {error && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 p-3 text-sm text-red-700 dark:text-red-300">
              <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Username or Email
              </label>
              <div className="relative">
                <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. admin or operator1"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-2.5 p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-navy-700 hover:bg-navy-800 disabled:opacity-60 text-white font-semibold text-sm shadow-sm transition"
            >
              {submitting ? 'Authenticating...' : 'Sign In to Terminal'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 text-center">
            <Link
              to="/register-vehicle"
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              Vehicle Driver? Self-register your vehicle & FASTag →
            </Link>
          </div>

          <p className="mt-4 text-xs text-slate-400 text-center">
            React • Vite • Node.js • Express • SQLite — Built per SRS v2.0 &amp; SPMP v1.0
          </p>
        </div>
      </div>
    </div>
  );
}
