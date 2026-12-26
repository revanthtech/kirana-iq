import { useEffect, useState } from 'react';
import { CheckCircle2, XCircle, RefreshCw, Database, Layers, ShieldCheck } from 'lucide-react';
import { fetchApiHealth } from '../services/apiClient.js';

const plannedPillars = [
  {
    title: 'Batch & Expiry Tracking',
    phase: 'Phase 2',
    description: 'Multiple batches per product with individual expiry dates and remaining quantities.',
  },
  {
    title: 'Billing & FEFO Deduction',
    phase: 'Phase 3',
    description: 'Multi-item sales linked directly to deducted stock batches and audit movements.',
  },
  {
    title: 'Stockouts & Smart Reorder',
    phase: 'Phase 4',
    description: 'Separate missed-demand logging combined with sales velocity and expiry risk.',
  },
  {
    title: 'Grounded AI Explanations',
    phase: 'Phase 6',
    description: 'Plain-language recommendations explaining what action to take and why.',
  },
];

export default function HomePage() {
  const [health, setHealth] = useState({ status: 'loading', data: null, error: null });

  const checkHealth = async () => {
    setHealth({ status: 'loading', data: null, error: null });
    try {
      const data = await fetchApiHealth();
      setHealth({ status: 'ok', data, error: null });
    } catch (err) {
      setHealth({ status: 'error', data: null, error: err.message });
    }
  };

  useEffect(() => {
    checkHealth();
  }, []);

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {health.status === 'ok' ? (
              <CheckCircle2 className="h-6 w-6 text-emerald-600 flex-shrink-0" />
            ) : health.status === 'error' ? (
              <XCircle className="h-6 w-6 text-rose-600 flex-shrink-0" />
            ) : (
              <RefreshCw className="h-5 w-5 text-slate-500 animate-spin flex-shrink-0" />
            )}
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Backend API Health Check</h3>
              <p className="text-xs text-slate-500">
                {health.status === 'ok' && `Connected to ${health.data.service} (${health.data.environment})`}
                {health.status === 'loading' && 'Checking /api/health...'}
                {health.status === 'error' &&
                  'Backend API is unreachable. Start the server with npm run dev:server.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={checkHealth}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>

        {health.status === 'ok' && (
          <dl className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <dt className="text-slate-500">Status</dt>
              <dd className="font-medium text-emerald-700 uppercase mt-0.5">{health.data.status}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Database Configured</dt>
              <dd className="font-medium text-slate-800 mt-0.5">
                {health.data.databaseConfigured ? 'Yes' : 'Not yet (Phase 1)'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Uptime</dt>
              <dd className="font-medium text-slate-800 mt-0.5">{health.data.uptimeSeconds}s</dd>
            </div>
          </dl>
        )}

        {health.status === 'error' && (
          <p className="mt-3 text-xs text-rose-600 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2">
            {health.error}
          </p>
        )}
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3">
          <Layers className="h-5 w-5 text-slate-600 mt-0.5 flex-shrink-0" />
          <div>
            <h4 className="text-sm font-medium text-slate-900">Clean Monorepo</h4>
            <p className="text-xs text-slate-500 mt-1">
              Separated React/Vite frontend and modular Express backend with documented architecture.
            </p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3">
          <Database className="h-5 w-5 text-slate-600 mt-0.5 flex-shrink-0" />
          <div>
            <h4 className="text-sm font-medium text-slate-900">Turso / libSQL Ready</h4>
            <p className="text-xs text-slate-500 mt-1">
              13-table schema documented in docs/DATABASE_DESIGN.md with full batch auditability.
            </p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-slate-600 mt-0.5 flex-shrink-0" />
          <div>
            <h4 className="text-sm font-medium text-slate-900">Single-Store First</h4>
            <p className="text-xs text-slate-500 mt-1">
              Simple v1 scope with store_id foreign keys prepared for future multi-store SaaS growth.
            </p>
          </div>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="text-sm font-semibold text-slate-900">Planned Intelligence Pillars</h3>
        <p className="text-xs text-slate-500 mt-1">
          Intentionally not implemented in Phase 0. Review docs/FEATURE_ROADMAP.md for delivery order.
        </p>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {plannedPillars.map((pillar) => (
            <div key={pillar.title} className="border border-slate-200 rounded-lg p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-medium text-slate-800">{pillar.title}</h4>
                <span className="text-[11px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                  {pillar.phase}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1.5">{pillar.description}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
