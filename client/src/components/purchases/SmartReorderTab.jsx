import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  RefreshCw,
  ShoppingCart,
  AlertTriangle,
  Info,
  ArrowRight,
  PauseCircle,
} from 'lucide-react';
import Card from '../ui/Card.jsx';
import EmptyState from '../ui/EmptyState.jsx';
import StatusBadge from '../ui/StatusBadge.jsx';
import { LoadingState, ErrorBanner } from '../ui/Feedback.jsx';
import { fetchIntelligenceOverview } from '../../services/apiClient.js';
import { formatPaiseToInr } from '../../utils/currency.js';

const SEVERITY_VARIANT = {
  critical: 'danger',
  high: 'warning',
  medium: 'info',
  low: 'neutral',
};

/**
 * Displays backend-calculated Smart Reorder recommendations directly from
 * GET /api/intelligence/overview (zero duplicate client-side math).
 */
export default function SmartReorderTab({ canManageCatalog, onRecordPurchase }) {
  const [lookbackDays, setLookbackDays] = useState(30);
  const [expiryHorizonDays, setExpiryHorizonDays] = useState(14);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadRecommendations = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchIntelligenceOverview({ lookbackDays, expiryHorizonDays });
      setData(res);
    } catch (err) {
      setError(err.message || 'Failed to load smart reorder recommendations.');
    } finally {
      setLoading(false);
    }
  }, [lookbackDays, expiryHorizonDays]);

  useEffect(() => {
    loadRecommendations();
  }, [loadRecommendations]);

  const suggestions = data?.topReorderSuggestions || [];
  const skippedReviews = data?.skippedReorderReviews || [];
  const totalEstOrderPaise = suggestions.reduce(
    (sum, item) => sum + Number(item.estimatedOrderCostPaise || 0),
    0
  );

  return (
    <div className="space-y-4">
      {/* Controls */}
      <Card bodyClassName="p-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-slate-900">Smart Reorder Recommendations</p>
            <p className="text-xs text-slate-500 mt-0.5">
              Uses usable stock (excludes units projected unsold before expiry), supplier lead
              time, sales velocity, and confirmed missed demand.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Velocity lookback window"
              value={lookbackDays}
              onChange={(e) => setLookbackDays(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700"
            >
              <option value={14}>14-day velocity</option>
              <option value={30}>30-day velocity</option>
              <option value={60}>60-day velocity</option>
            </select>

            <select
              aria-label="Expiry risk horizon"
              value={expiryHorizonDays}
              onChange={(e) => setExpiryHorizonDays(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700"
            >
              <option value={7}>7-day expiry horizon</option>
              <option value={14}>14-day expiry horizon</option>
              <option value={30}>30-day expiry horizon</option>
            </select>

            <button
              type="button"
              onClick={loadRecommendations}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {data && (
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>
              Active calculation:{' '}
              <strong className="text-slate-700">{data.lookbackDays}-day velocity window</strong>{' '}
              •{' '}
              <strong className="text-slate-700">{data.expiryHorizonDays}-day expiry horizon</strong>{' '}
              • As of <strong className="text-slate-700">{data.asOfDate}</strong>
            </span>
            <span>
              Note: expiry horizon controls risk flagging/pauses; order qty excludes stock expiring
              within <code>max(leadTime + 7, 14)d</code> cover.
            </span>
          </div>
        )}
      </Card>

      {/* Summary Strip */}
      {data && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Recommended SKUs</p>
            <p className="text-2xl font-semibold text-slate-900 mt-1">
              {data.summary.reorderSuggestionCount}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Showing top {suggestions.length} by priority
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Est. Purchase Cost (Shown)</p>
            <p className="text-2xl font-semibold text-emerald-700 mt-1">
              {formatPaiseToInr(totalEstOrderPaise)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">Latest batch purchase cost basis</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Confirmed Missed Demand</p>
            <p className="text-2xl font-semibold text-slate-900 mt-1">
              {data.summary.confirmedMissedDemandQty}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {data.summary.shelfEmptyObservationCount} shelf-empty obs excluded
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Paused / Zero-Sales Reviews</p>
            <p className="text-2xl font-semibold text-amber-700 mt-1">
              {data.summary.skippedReorderReviewCount || 0}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">Held for manual review</p>
          </div>
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={loadRecommendations} />}

      {/* Reorder Recommendations Table */}
      <Card title="Actionable Reorder Queue" bodyClassName="p-0 overflow-hidden">
        {loading ? (
          <div className="p-6">
            <LoadingState label="Calculating reorder recommendations..." />
          </div>
        ) : suggestions.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={ShoppingCart}
              title="No urgent reorder recommendations"
              description="Usable stock currently covers expected demand and lead times across active products."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Product / Supplier</th>
                  <th className="px-4 py-3 font-medium">Priority & Flags</th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap">
                    Sellable / Usable
                  </th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap">
                    Velocity / Cover
                  </th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap">
                    Missed Qty
                  </th>
                  <th className="px-4 py-3 font-medium text-right whitespace-nowrap">
                    Order Qty / Est. Cost
                  </th>
                  {canManageCatalog && (
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {suggestions.map((item) => (
                  <tr key={item.productId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{item.productName}</p>
                      <p className="font-mono text-[11px] text-slate-500">{item.productSku}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {item.supplierName || 'No default supplier'} • {item.leadTimeDays}d lead
                        time
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <StatusBadge variant={SEVERITY_VARIANT[item.severity] || 'neutral'} dot>
                          {item.severity}
                        </StatusBadge>
                        {item.hasActiveExpiryRisk && (
                          <StatusBadge variant="warning">Expiry risk</StatusBadge>
                        )}
                        {item.hasInsufficientHistory && (
                          <StatusBadge variant="neutral">
                            {item.observedDays}d obs (low history)
                          </StatusBadge>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <p className="font-semibold text-slate-900">
                        {item.usableSellableQty} usable {item.productUnit}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {item.sellableQty} sellable
                        {item.expiringSoonUnsoldQty > 0
                          ? ` (−${item.expiringSoonUnsoldQty} exp. unsold)`
                          : ''}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        Reorder level: {item.reorderLevel}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <p className="text-slate-900">{item.dailyVelocity}/day</p>
                      <p className="text-[11px] text-slate-500">
                        {item.daysOfStock !== null ? `~${item.daysOfStock}d cover` : 'No sales'}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <span
                        className={
                          item.confirmedMissedDemandQty > 0
                            ? 'font-semibold text-rose-700'
                            : 'text-slate-400'
                        }
                      >
                        {item.confirmedMissedDemandQty} {item.productUnit}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <p className="font-bold text-emerald-700">
                        {item.recommendedOrderQty} {item.productUnit}
                      </p>
                      <p className="text-[11px] text-slate-600">
                        {formatPaiseToInr(item.estimatedOrderCostPaise)}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {item.costReferenceBatchCode
                          ? `Ref: ${item.costReferenceBatchCode}`
                          : 'Est. 80% selling price'}
                      </p>
                    </td>
                    {canManageCatalog && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onRecordPurchase?.(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                        >
                          <ShoppingCart className="h-3.5 w-3.5" />
                          Receive
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Paused & Zero-Sales Reviews */}
      {skippedReviews.length > 0 && (
        <Card
          title="Paused & Zero-Sales Reviews"
          subtitle="Products intentionally excluded from automatic purchase recommendations pending manual review."
          bodyClassName="p-0 overflow-hidden"
        >
          <ul className="divide-y divide-slate-100 text-xs">
            {skippedReviews.map((item) => (
              <li
                key={item.productId}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
              >
                <div className="flex items-start gap-2.5">
                  <PauseCircle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium text-slate-900">
                      {item.productName}{' '}
                      <span className="font-mono text-[11px] font-normal text-slate-500">
                        ({item.productSku})
                      </span>
                    </p>
                    <p className="text-slate-600 mt-0.5">{item.reason}</p>
                  </div>
                </div>
                <div className="text-right text-[11px] text-slate-500 whitespace-nowrap">
                  Usable: {item.usableSellableQty} / {item.sellableQty} • Reorder:{' '}
                  {item.reorderLevel}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Grounding note & cross-links */}
      <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-sky-900">
        <div className="flex items-start gap-2">
          <Info className="h-4 w-4 text-sky-600 flex-shrink-0 mt-0.5" />
          <p>
            <strong>How order qty is calculated:</strong> excludes stock projected to remain unsold
            before expiry within the replenishment cover window (<code>max(leadTime + 7, 14)d</code>
            ). Unquantified shelf-empty sightings are excluded from order totals.
          </p>
        </div>
        <div className="flex items-center gap-3 flex-shrink-0">
          <Link
            to="/expiry-intelligence"
            className="inline-flex items-center gap-1 font-medium text-emerald-800 hover:underline whitespace-nowrap"
          >
            Expiry Risk <ArrowRight className="h-3 w-3" />
          </Link>
          <Link
            to="/alerts"
            className="inline-flex items-center gap-1 font-medium text-emerald-800 hover:underline whitespace-nowrap"
          >
            Alerts <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {suggestions.some((s) => s.hasActiveExpiryRisk) && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex items-start gap-2 text-xs text-amber-900">
          <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
          <span>
            One or more recommended SKUs also have an active expiry-risk batch. Verify your actual
            shelf clearance rate before placing large replenishment orders.
          </span>
        </div>
      )}
    </div>
  );
}
