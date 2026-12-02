import React from 'react';
import { resetLocalDemoData } from '../services/localBackend';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }

  componentDidCatch(error, info) {
    console.error('TPMS UI ErrorBoundary caught error:', error, info);
  }

  handleResetAndReload = () => {
    try {
      resetLocalDemoData();
      sessionStorage.removeItem('tpms_token');
    } catch {
      // ignore storage failures
    }
    window.location.hash = '#/login';
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-slate-950 p-6 text-slate-900 dark:text-slate-100">
          <div className="max-w-md w-full rounded-2xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
            <h1 className="text-lg font-bold text-rose-600 dark:text-rose-400">
              Toll Plaza System encountered a display error
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 font-mono break-words bg-slate-50 dark:bg-slate-800 p-3 rounded-lg">
              {this.state.message}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-xl bg-navy-700 text-white text-sm font-semibold"
              >
                Reload Page
              </button>
              <button
                type="button"
                onClick={this.handleResetAndReload}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold"
              >
                Reset Demo Data & Reload
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
