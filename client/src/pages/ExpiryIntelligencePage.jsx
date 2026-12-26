import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, ArrowRight, RefreshCw } from 'lucide-react';
import Card from '../components/ui/Card.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import StatusBadge from '../components/ui/StatusBadge.jsx';
import { LoadingState, ErrorBanner } from '../components/ui/Feedback.jsx';
import { fetchExpiryIntelligence } from '../services/apiClient.js';
import { formatPaiseToInr } from '../utils/currency.js';

export default function ExpiryIntelligencePage() {
  const [lookbackDays, setLookbackDays] = useState(30);
  const [expiryHorizonDays, setExpiryHorizonDays] = useState(14);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadExpiry = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchExpiryIntelligence({ lookbackDays, expiryHorizonDays });
      setData(res);
    } catch (err) {
      setError(err.message || 'Failed to load expiry intelligence.');
    } finally {
      setLoading(false);
    }
  }, [lookbackDays, expiryHorizonDays]);

  useEffect(() => {
    loadExpiry();
  }, [loadExpiry]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Expiry Intelligence</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Active and archived remaining batches ranked by cumulative FEFO{' '}
            <strong>₹ Capital at Risk</strong> and purchase cost-floor discount guidance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Sales velocity lookback window"
            value={lookbackDays}
            onChange={(e) => setLookbackDays(Number(e.target.value))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700"
          >
            <option value={14}>14-day velocity</option>
            <option value={30}>30-day velocity</option>
            <option value={60}>60-day velocity</option>
          </select>

          <select
            aria-label="Expiry horizon"
            value={expiryHorizonDays}
            onChange={(e) => setExpiryHorizonDays(Number(e.target.value))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700"
          >
            <option value={7}>Next 7 days</option>
            <option value={14}>Next 14 days</option>
            <option value={30}>Next 30 days</option>
          </select>

          <button
            type="button"
            onClick={loadExpiry}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {data && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Projected Capital at Risk</p>
            <p className="text-2xl font-semibold text-amber-700 mt-1">
              {formatPaiseToInr(data.summary.totalCapitalAtRiskPaise)}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Already Expired (Cost)</p>
            <p className="text-2xl font-semibold text-rose-700 mt-1">
              {formatPaiseToInr(data.summary.totalExpiredValuePaise)}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">At-Risk Active Batches</p>
            <p className="text-2xl font-semibold text-slate-900 mt-1">
              {data.summary.expiryRiskBatchCount}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Expired Batches</p>
            <p className="text-2xl font-semibold text-slate-900 mt-1">
              {data.summary.expiredBatchCount}
            </p>
          </div>
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={loadExpiry} />}

      <Card bodyClassName="p-0 overflow-hidden">
        {loading ? (
          <div className="p-6">
            <LoadingState label="Computing FEFO expiry exposure..." />
          </div>
        ) : !data || data.items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={CalendarClock}
              title="No expired or at-risk batches in this window"
              description={`No active or archived batch is projected to leave unsold stock within the next ${expiryHorizonDays} days at current velocity.`}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Product / Batch</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Expiry</th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Remaining</th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Velocity/d</th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap">Proj. Unsold</th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap">
                    Capital at Risk
                  </th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Cost-Floor Discount</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((item) => (
                  <tr key={item.batchId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-medium text-slate-900">{item.productName}</p>
                        {item.productIsActive === false && (
                          <StatusBadge variant="neutral">Archived</StatusBadge>
                        )}
                      </div>
                      <p className="font-mono text-[11px] text-slate-500">
                        {item.productSku} • Batch {item.batchCode}
                      </p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="text-slate-800">{item.expiryDate || '—'}</p>
                      <p className="text-[11px] text-slate-500">
                        {item.daysUntilExpiry < 0
                          ? `${Math.abs(item.daysUntilExpiry)}d ago`
                          : item.daysUntilExpiry === 0
                          ? 'Expires today'
                          : `${item.daysUntilExpiry}d left`}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap text-slate-800">
                      {item.remainingQty} {item.productUnit}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap text-slate-600">
                      <p>{item.dailyVelocity}</p>
                      {item.hasInsufficientHistory && (
                        <p className="text-[10px] text-amber-700 font-medium">
                          {item.observedDays}d obs (low history)
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap font-medium text-slate-900">
                      {item.projectedUnsoldQty} {item.productUnit}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap font-bold text-slate-900">
                      {formatPaiseToInr(item.capitalAtRiskPaise)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {item.riskCategory === 'expired' ? (
                        <span className="text-rose-600 font-medium">Write off</span>
                      ) : item.maxDiscountPctWithoutLoss > 0 ? (
                        <div>
                          <span className="text-emerald-700 font-medium">
                            Up to {item.maxDiscountPctWithoutLoss}% (floor{' '}
                            {formatPaiseToInr(item.unitCostPaise)})
                          </span>
                          {item.sellingPriceExceedsMrp && (
                            <p className="text-[10px] text-amber-700">Capped at MRP</p>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-500">
                          {item.sellingPricePaise === item.unitCostPaise
                            ? `At cost floor (${formatPaiseToInr(item.unitCostPaise)})`
                            : `No margin buffer (floor ${formatPaiseToInr(item.unitCostPaise)})`}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge
                        variant={item.riskCategory === 'expired' ? 'danger' : 'warning'}
                        dot
                      >
                        {item.riskCategory === 'expired' ? 'Expired' : 'At Risk'}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <p>
          Note: Projections consume demand in FEFO order using observed history (not full window
          for new SKUs). Cost-floor discounts use batch purchase cost only and exclude overhead or
          spoilage handling.
        </p>
        <Link
          to="/inventory"
          className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:text-emerald-800"
        >
          Manage batches & write-offs in Inventory
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
