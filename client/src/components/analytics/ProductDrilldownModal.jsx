import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { X, ArrowRight, Boxes, AlertTriangle } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import StatusBadge from '../ui/StatusBadge.jsx';
import { LoadingState, ErrorBanner } from '../ui/Feedback.jsx';
import { fetchProductDrilldown } from '../../services/apiClient.js';
import { formatPaiseToInr } from '../../utils/currency.js';

export default function ProductDrilldownModal({ productId, queryParams, onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!productId) return;
    let active = true;
    setLoading(true);
    setError('');
    fetchProductDrilldown(productId, queryParams)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load product analytics.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [productId, queryParams]);

  if (!productId) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-xl"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white z-10">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {data?.product?.name || 'Product Drill-Down'}
            </h2>
            {data?.product && (
              <p className="text-xs text-slate-500 font-mono">
                {data.product.sku} • {data.product.category} • {data.meta.dateFrom} to{' '}
                {data.meta.dateTo}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {loading && <LoadingState label="Loading product analytics..." />}
          {error && <ErrorBanner message={error} />}

          {!loading && !error && data && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-200 p-3">
                  <p className="text-[11px] text-slate-500">Net Sales</p>
                  <p className="text-lg font-semibold text-slate-900 mt-0.5">
                    {formatPaiseToInr(data.summary.netSalesPaise)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Prev: {formatPaiseToInr(data.previousSummary.netSalesPaise)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <p className="text-[11px] text-slate-500">Units Sold</p>
                  <p className="text-lg font-semibold text-slate-900 mt-0.5">
                    {data.summary.unitsSold} {data.product.unit}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {data.summary.billCount} bill(s)
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <p className="text-[11px] text-slate-500">Gross Profit</p>
                  <p className="text-lg font-semibold text-emerald-700 mt-0.5">
                    {formatPaiseToInr(data.summary.grossProfitPaise)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    COGS: {formatPaiseToInr(data.summary.cogsPaise)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <p className="text-[11px] text-slate-500">Gross Margin</p>
                  <p className="text-lg font-semibold text-slate-900 mt-0.5">
                    {data.summary.grossMarginPct !== null ? `${data.summary.grossMarginPct}%` : '—'}
                  </p>
                  <p className="text-[11px] text-slate-500">Before tax/opex</p>
                </div>
              </div>

              {data.dailyTrend.length > 0 && (
                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="text-xs font-semibold text-slate-700 mb-3">
                    Daily Net Sales & Gross Profit (₹)
                  </h3>
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data.dailyTrend.map((d) => ({
                          ...d,
                          salesInr: Number((d.netSalesPaise / 100).toFixed(2)),
                          profitInr: Number((d.grossProfitPaise / 100).toFixed(2)),
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip formatter={(val) => `₹${Number(val).toFixed(2)}`} />
                        <Bar dataKey="salesInr" name="Net Sales (₹)" fill="#059669" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="profitInr" name="Gross Profit (₹)" fill="#0284c7" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <Boxes className="h-4 w-4 text-slate-500" />
                    <h3 className="text-xs font-semibold text-slate-700">
                      Remaining Batches ({data.batches.length})
                    </h3>
                  </div>
                  {data.batches.length === 0 ? (
                    <p className="text-xs text-slate-500">No remaining batch stock.</p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {data.batches.map((b) => (
                        <li
                          key={b.id}
                          className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5 last:border-0"
                        >
                          <div>
                            <p className="font-mono text-slate-800">{b.batchCode}</p>
                            <p className="text-[11px] text-slate-500">
                              Exp: {b.expiryDate || 'No expiry'} • Cost:{' '}
                              {formatPaiseToInr(b.unitCostPaise)}
                            </p>
                          </div>
                          <StatusBadge
                            variant={
                              b.isExpired
                                ? 'danger'
                                : b.status === 'quarantined'
                                ? 'warning'
                                : 'success'
                            }
                          >
                            {b.remainingQty} {data.product.unit}
                          </StatusBadge>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                    <h3 className="text-xs font-semibold text-slate-700">
                      Stockout Events (Period)
                    </h3>
                  </div>
                  <div className="space-y-1.5 text-xs text-slate-600">
                    <p>Total events: <strong>{data.stockoutSummary.totalEvents}</strong></p>
                    <p>
                      Confirmed unavailable qty:{' '}
                      <strong>
                        {data.stockoutSummary.confirmedMissedQty} {data.product.unit}
                      </strong>
                    </p>
                    <p>
                      Unquantified shelf-empty obs:{' '}
                      <strong>{data.stockoutSummary.shelfEmptyObservationCount}</strong>
                    </p>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-3 text-xs">
                    <Link
                      to="/inventory"
                      className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:text-emerald-800"
                    >
                      View in Inventory <ArrowRight className="h-3 w-3" />
                    </Link>
                    <Link
                      to="/products"
                      className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-slate-900"
                    >
                      Edit Product <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
