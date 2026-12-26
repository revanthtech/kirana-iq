import { useEffect, useState, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  TrendingUp,
  TrendingDown,
  RefreshCw,
  BarChart3,
  Package,
  Boxes,
  Truck,
  AlertTriangle,
  Info,
  ArrowRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import Card from '../components/ui/Card.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import StatusBadge from '../components/ui/StatusBadge.jsx';
import { LoadingState, ErrorBanner } from '../components/ui/Feedback.jsx';
import ProductDrilldownModal from '../components/analytics/ProductDrilldownModal.jsx';
import {
  fetchAnalyticsOverview,
  fetchProductAnalytics,
  fetchOperationsAnalytics,
} from '../services/apiClient.js';
import { formatPaiseToInr } from '../utils/currency.js';

const PIE_COLORS = ['#059669', '#0284c7', '#d97706', '#7c3aed', '#db2777', '#475569', '#0d9488'];

function DeltaPill({ value, suffix = '%', inverse = false }) {
  if (value === null || value === undefined) {
    return <span className="text-[11px] text-slate-400">No prior baseline</span>;
  }
  const positive = value >= 0;
  const good = inverse ? !positive : positive;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-medium ${
        good ? 'text-emerald-700' : 'text-rose-600'
      }`}
    >
      {positive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
      {positive ? '+' : ''}
      {value}
      {suffix} vs prev
    </span>
  );
}

function paiseToRupees(paise) {
  return Number((Number(paise || 0) / 100).toFixed(2));
}

export default function SalesAnalyticsPage() {
  const [activeTab, setActiveTab] = useState('overview'); // overview | products | operations
  const [range, setRange] = useState('30d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [category, setCategory] = useState('');
  const [granularity, setGranularity] = useState('daily'); // daily | weekly | monthly
  const [productView, setProductView] = useState('revenue'); // revenue | qty | profit | up | down | slow
  const [drilldownProductId, setDrilldownProductId] = useState(null);

  const [overview, setOverview] = useState(null);
  const [productsData, setProductsData] = useState(null);
  const [opsData, setOpsData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const queryParams = useMemo(() => {
    const params = { range, category };
    if (range === 'custom') {
      params.dateFrom = customFrom;
      params.dateTo = customTo;
    }
    return params;
  }, [range, customFrom, customTo, category]);

  const canFetch = range !== 'custom' || (Boolean(customFrom) && Boolean(customTo) && customFrom <= customTo);

  const loadAll = useCallback(async () => {
    if (!canFetch) return;
    setLoading(true);
    setError('');
    try {
      const [ov, pr, op] = await Promise.all([
        fetchAnalyticsOverview(queryParams),
        fetchProductAnalytics(queryParams),
        fetchOperationsAnalytics(queryParams),
      ]);
      setOverview(ov);
      setProductsData(pr);
      setOpsData(op);
    } catch (err) {
      setError(err.message || 'Failed to load analytics data.');
    } finally {
      setLoading(false);
    }
  }, [canFetch, queryParams]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const trendSeries = useMemo(() => {
    const raw = overview?.trends?.[granularity] || [];
    return raw.map((t) => ({
      ...t,
      netSalesInr: paiseToRupees(t.netSalesPaise),
      grossSalesInr: paiseToRupees(t.grossSalesPaise),
      discountsInr: paiseToRupees(t.discountsPaise),
      grossProfitInr: paiseToRupees(t.grossProfitPaise),
      avgBillInr: paiseToRupees(t.avgBillValuePaise),
    }));
  }, [overview, granularity]);

  const activeProductRows = useMemo(() => {
    if (!productsData) return [];
    if (productView === 'qty') return productsData.topByQuantity || [];
    if (productView === 'profit') return productsData.topByProfit || [];
    if (productView === 'up') return productsData.trendingUp || [];
    if (productView === 'down') return productsData.trendingDown || [];
    if (productView === 'slow') return productsData.slowMoving || [];
    return productsData.topByRevenue || [];
  }, [productsData, productView]);

  const categoriesList = overview?.meta?.categories || [];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Business Analytics & Trends</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Real database-backed sales, batch-cost gross profitability, inventory, supplier, and
            stockout analytics
            {overview?.meta?.timeZone ? ` (${overview.meta.timeZone})` : ''}.
          </p>
        </div>
        <button
          type="button"
          onClick={loadAll}
          disabled={loading || !canFetch}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <Card bodyClassName="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Date Range</label>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {[
                { id: '7d', label: '7d' },
                { id: '30d', label: '30d' },
                { id: '90d', label: '90d' },
                { id: 'custom', label: 'Custom' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRange(opt.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    range === opt.id
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {range === 'custom' && (
            <>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">From</label>
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">To</label>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
            >
              <option value="">All Categories</option>
              {categoriesList.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {overview?.meta && (
            <div className="ml-auto text-right">
              <p className="text-[11px] text-slate-500">
                Showing <strong>{overview.meta.dateFrom}</strong> to{' '}
                <strong>{overview.meta.dateTo}</strong> ({overview.meta.periodDays}d)
              </p>
              <p className="text-[10px] text-slate-400">
                Compared with {overview.meta.prevDateFrom} to {overview.meta.prevDateTo}
              </p>
            </div>
          )}
        </div>
        {range === 'custom' && customFrom && customTo && customFrom > customTo && (
          <p className="text-xs text-rose-600 mt-2">Start date cannot be after end date.</p>
        )}
      </Card>

      {/* Tabs */}
      <div className="border-b border-slate-200 flex gap-6 overflow-x-auto">
        {[
          { id: 'overview', label: 'Overview & Sales Trends', icon: BarChart3 },
          { id: 'products', label: 'Products & Categories', icon: Package },
          { id: 'operations', label: 'Inventory, Suppliers & Stockouts', icon: Boxes },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`pb-3 inline-flex items-center gap-2 text-sm font-medium border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === id
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {error && <ErrorBanner message={error} onRetry={loadAll} />}

      {loading && !overview ? (
        <Card>
          <LoadingState label="Computing store analytics..." />
        </Card>
      ) : (
        <>
          {/* TAB 1: OVERVIEW & SALES TRENDS */}
          {activeTab === 'overview' && overview && (
            <div className="space-y-5">
              {/* 8 KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  {
                    label: 'Gross Sales',
                    value: formatPaiseToInr(overview.kpis.grossSalesPaise),
                    delta: overview.comparison.grossSalesDeltaPct,
                  },
                  {
                    label: 'Discounts Given',
                    value: formatPaiseToInr(overview.kpis.discountsPaise),
                    delta: overview.comparison.discountsDeltaPct,
                    inverse: true,
                  },
                  {
                    label: 'Net Sales',
                    value: formatPaiseToInr(overview.kpis.netSalesPaise),
                    delta: overview.comparison.netSalesDeltaPct,
                  },
                  {
                    label: 'Completed Bills',
                    value: String(overview.kpis.billCount),
                    delta: overview.comparison.billCountDeltaPct,
                  },
                  {
                    label: 'Avg Bill Value',
                    value: formatPaiseToInr(overview.kpis.avgBillValuePaise),
                    delta: overview.comparison.avgBillValueDeltaPct,
                  },
                  {
                    label: 'Units Sold',
                    value: String(overview.kpis.unitsSold),
                    delta: overview.comparison.unitsSoldDeltaPct,
                  },
                  {
                    label: 'Gross Profit (Before Tax/OpEx)',
                    value: formatPaiseToInr(overview.kpis.grossProfitPaise),
                    delta: overview.comparison.grossProfitDeltaPct,
                    accent: 'text-emerald-700',
                  },
                  {
                    label: 'Gross Margin %',
                    value:
                      overview.kpis.grossMarginPct !== null
                        ? `${overview.kpis.grossMarginPct}%`
                        : '—',
                    delta: overview.comparison.grossMarginDeltaPts,
                    suffix: ' pts',
                  },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="bg-white border border-slate-200 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                  >
                    <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                    <p className={`text-2xl font-semibold mt-1 ${kpi.accent || 'text-slate-900'}`}>
                      {kpi.value}
                    </p>
                    <div className="mt-1">
                      <DeltaPill
                        value={kpi.delta}
                        suffix={kpi.suffix || '%'}
                        inverse={kpi.inverse}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Honest accounting disclosure */}
              <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 flex items-start gap-2.5 text-xs text-sky-900">
                <Info className="h-4 w-4 text-sky-600 flex-shrink-0 mt-0.5" />
                <div>
                  <p>
                    <strong>Gross Profit Disclosure:</strong> Calculated as{' '}
                    <code>Net Sales − COGS</code> using actual batch purchase costs (
                    <code>sale_items.batch_id → batches.unit_cost_paise</code>) and proportional
                    bill-level discount allocation (Hamilton largest-remainder method).{' '}
                    <strong>Not net profit</strong> — GST, taxes, rent, wages, and other operating
                    expenses are not tracked in this schema.
                  </p>
                  {(!overview.kpis.costDataComplete || overview.kpis.zeroCostLineCount > 0) && (
                    <p className="mt-1 text-amber-800 font-medium">
                      Cost completeness warning:{' '}
                      {overview.kpis.missingCostLineCount > 0
                        ? `${overview.kpis.missingCostLineCount} sale line(s) missing batch cost. `
                        : ''}
                      {overview.kpis.zeroCostLineCount > 0
                        ? `${overview.kpis.zeroCostLineCount} sale line(s) have ₹0 unit cost.`
                        : ''}
                    </p>
                  )}
                </div>
              </div>

              {/* Granularity Switch */}
              {trendSeries.length === 0 ? (
                <Card>
                  <EmptyState
                    icon={BarChart3}
                    title="No completed sales in this period"
                    description="Record bills in Billing (POS) or pick a wider date range to see revenue, volume, and profit trends."
                  />
                </Card>
              ) : (
                <>
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">Sales Trends</h3>
                    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                      {['daily', 'weekly', 'monthly'].map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => setGranularity(g)}
                          className={`px-3 py-1 text-xs font-medium capitalize rounded-md cursor-pointer ${
                            granularity === g
                              ? 'bg-emerald-600 text-white'
                              : 'text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <Card
                      title="Net Sales & Gross Profit (₹)"
                      subtitle={`Grouped ${granularity} in ${overview.meta.timeZone}`}
                    >
                      <div className="h-72 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={trendSeries}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} />
                            <Tooltip formatter={(val) => `₹${Number(val).toFixed(2)}`} />
                            <Legend />
                            <Line
                              type="monotone"
                              dataKey="netSalesInr"
                              name="Net Sales (₹)"
                              stroke="#059669"
                              strokeWidth={2}
                              dot={{ r: 2 }}
                            />
                            <Line
                              type="monotone"
                              dataKey="grossProfitInr"
                              name="Gross Profit (₹)"
                              stroke="#0284c7"
                              strokeWidth={2}
                              dot={{ r: 2 }}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </Card>

                    <Card
                      title="Sales Volume & Bill Count"
                      subtitle="Units sold vs completed bills"
                    >
                      <div className="h-72 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={trendSeries}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} />
                            <Tooltip />
                            <Legend />
                            <Bar
                              dataKey="unitsSold"
                              name="Units Sold"
                              fill="#0d9488"
                              radius={[4, 4, 0, 0]}
                            />
                            <Bar
                              dataKey="billCount"
                              name="Bills"
                              fill="#6366f1"
                              radius={[4, 4, 0, 0]}
                            />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </Card>

                    <Card title="Average Bill Value (₹)" subtitle="Net sales divided by bill count">
                      <div className="h-64 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={trendSeries}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} />
                            <Tooltip formatter={(val) => `₹${Number(val).toFixed(2)}`} />
                            <Line
                              type="monotone"
                              dataKey="avgBillInr"
                              name="Avg Bill (₹)"
                              stroke="#d97706"
                              strokeWidth={2}
                              dot={{ r: 2 }}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </Card>

                    <Card
                      title="Payment Methods"
                      subtitle={
                        category
                          ? 'Clear category filter to view whole-bill payment mix.'
                          : 'Share of net sales by payment mode'
                      }
                    >
                      {category ? (
                        <EmptyState
                          compact
                          icon={BarChart3}
                          title="Whole-store metric"
                          description="Payment methods apply at the bill level. Set category filter to All Categories."
                        />
                      ) : overview.paymentBreakdown.length === 0 ? (
                        <EmptyState compact icon={BarChart3} title="No payment data" />
                      ) : (
                        <div className="h-64 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                              data={overview.paymentBreakdown.map((pm) => ({
                                method: pm.paymentMethod.toUpperCase(),
                                salesInr: paiseToRupees(pm.netSalesPaise),
                                bills: pm.billCount,
                              }))}
                            >
                              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                              <XAxis dataKey="method" tick={{ fontSize: 11 }} />
                              <YAxis tick={{ fontSize: 11 }} />
                              <Tooltip
                                formatter={(val, name) =>
                                  name === 'Net Sales (₹)' ? `₹${Number(val).toFixed(2)}` : val
                                }
                              />
                              <Bar
                                dataKey="salesInr"
                                name="Net Sales (₹)"
                                fill="#059669"
                                radius={[4, 4, 0, 0]}
                              />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      )}
                    </Card>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 2: PRODUCTS & CATEGORIES */}
          {activeTab === 'products' && productsData && (
            <div className="space-y-5">
              {/* Category Charts */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <Card title="Category Revenue & Gross Profit (₹)">
                  {productsData.categories.length === 0 ? (
                    <EmptyState compact icon={Package} title="No category sales in this period." />
                  ) : (
                    <div className="h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={productsData.categories.map((c) => ({
                            ...c,
                            salesInr: paiseToRupees(c.netSalesPaise),
                            profitInr: paiseToRupees(c.grossProfitPaise),
                          }))}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="category" tick={{ fontSize: 10 }} />
                          <YAxis tick={{ fontSize: 11 }} />
                          <Tooltip formatter={(val) => `₹${Number(val).toFixed(2)}`} />
                          <Legend />
                          <Bar dataKey="salesInr" name="Net Sales (₹)" fill="#059669" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="profitInr" name="Gross Profit (₹)" fill="#0284c7" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </Card>

                <Card title="Sales Share by Category">
                  {productsData.categories.length === 0 ? (
                    <EmptyState compact icon={Package} title="No category contribution data." />
                  ) : (
                    <div className="h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={productsData.categories.map((c) => ({
                              name: c.category,
                              value: paiseToRupees(c.netSalesPaise),
                              share: c.revenueSharePct,
                            }))}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={58}
                            outerRadius={95}
                            paddingAngle={2}
                          >
                            {productsData.categories.map((c, idx) => (
                              <Cell key={c.category} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip formatter={(val) => `₹${Number(val).toFixed(2)}`} />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </Card>
              </div>

              {/* Category Profitability Table */}
              {productsData.categories.length > 0 && (
                <Card title="Category Profitability Breakdown" bodyClassName="p-0 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-3">Category</th>
                          <th className="px-4 py-3 text-right">Units</th>
                          <th className="px-4 py-3 text-right">Net Sales</th>
                          <th className="px-4 py-3 text-right">COGS</th>
                          <th className="px-4 py-3 text-right">Gross Profit</th>
                          <th className="px-4 py-3 text-right">Margin %</th>
                          <th className="px-4 py-3 text-right">Share %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {productsData.categories.map((c) => (
                          <tr key={c.category} className="hover:bg-slate-50/70">
                            <td className="px-4 py-2.5 font-medium text-slate-900">{c.category}</td>
                            <td className="px-4 py-2.5 text-right">{c.unitsSold}</td>
                            <td className="px-4 py-2.5 text-right font-medium">
                              {formatPaiseToInr(c.netSalesPaise)}
                            </td>
                            <td className="px-4 py-2.5 text-right text-slate-600">
                              {formatPaiseToInr(c.cogsPaise)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-semibold text-emerald-700">
                              {formatPaiseToInr(c.grossProfitPaise)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {c.grossMarginPct !== null ? `${c.grossMarginPct}%` : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-right">{c.revenueSharePct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              )}

              {/* Product Performance Table with Drill-Down */}
              <Card
                title="Product Performance"
                subtitle="Click any product row to drill down into daily trends, batches, and stockouts."
                bodyClassName="p-0 overflow-hidden"
                action={
                  <div className="flex flex-wrap gap-1">
                    {[
                      { id: 'revenue', label: 'Top Revenue' },
                      { id: 'qty', label: 'Top Qty' },
                      { id: 'profit', label: 'Top Profit' },
                      { id: 'up', label: 'Rising' },
                      { id: 'down', label: 'Declining' },
                      { id: 'slow', label: 'Slow-Moving' },
                    ].map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setProductView(v.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                          productView === v.id
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                }
              >
                {activeProductRows.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      compact
                      icon={Package}
                      title="No products in this view"
                      description="Try another performance tab or wider date range."
                    />
                  </div>
                ) : productView === 'slow' ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-3">Product</th>
                          <th className="px-4 py-3 text-right">Sellable Qty</th>
                          <th className="px-4 py-3 text-right">Velocity/d</th>
                          <th className="px-4 py-3 text-right">Days of Stock</th>
                          <th className="px-4 py-3 text-right">Capital Tied Up</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeProductRows.map((p) => (
                          <tr
                            key={p.productId}
                            onClick={() => setDrilldownProductId(p.productId)}
                            className="hover:bg-emerald-50/40 cursor-pointer"
                          >
                            <td className="px-4 py-2.5">
                              <p className="font-medium text-slate-900">{p.productName}</p>
                              <p className="font-mono text-[11px] text-slate-500">{p.productSku}</p>
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {p.sellableQty} {p.productUnit}
                            </td>
                            <td className="px-4 py-2.5 text-right">{p.dailyVelocity}</td>
                            <td className="px-4 py-2.5 text-right">
                              {p.daysOfStock !== null ? `${p.daysOfStock}d` : 'No sales'}
                            </td>
                            <td className="px-4 py-2.5 text-right font-semibold">
                              {formatPaiseToInr(p.capitalTiedUpPaise)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-3">Product</th>
                          <th className="px-4 py-3 text-right">Units</th>
                          <th className="px-4 py-3 text-right">Net Sales</th>
                          <th className="px-4 py-3 text-right">Gross Profit</th>
                          <th className="px-4 py-3 text-right">Margin %</th>
                          <th className="px-4 py-3 text-right">vs Prev Period</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeProductRows.map((p) => (
                          <tr
                            key={p.productId}
                            onClick={() => setDrilldownProductId(p.productId)}
                            className="hover:bg-emerald-50/40 cursor-pointer"
                          >
                            <td className="px-4 py-2.5">
                              <p className="font-medium text-slate-900">{p.name}</p>
                              <p className="font-mono text-[11px] text-slate-500">
                                {p.sku} • {p.category}
                              </p>
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {p.unitsSold} {p.unit}
                            </td>
                            <td className="px-4 py-2.5 text-right font-medium">
                              {formatPaiseToInr(p.netSalesPaise)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-semibold text-emerald-700">
                              {formatPaiseToInr(p.grossProfitPaise)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {p.grossMarginPct !== null ? `${p.grossMarginPct}%` : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <span
                                className={
                                  p.deltaRevenuePaise >= 0 ? 'text-emerald-700' : 'text-rose-600'
                                }
                              >
                                {p.deltaRevenuePaise >= 0 ? '+' : ''}
                                {formatPaiseToInr(p.deltaRevenuePaise)}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* TAB 3: INVENTORY, SUPPLIERS & STOCKOUTS */}
          {activeTab === 'operations' && opsData && (
            <div className="space-y-5">
              {/* Inventory Valuation Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Sellable Inventory Value</p>
                  <p className="text-2xl font-semibold text-slate-900 mt-1">
                    {formatPaiseToInr(opsData.inventory.sellableValuePaise)}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {opsData.inventory.sellableQty} units (excludes expired/quarantined)
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Capital at Expiry Risk (14d)</p>
                  <p className="text-2xl font-semibold text-amber-700 mt-1">
                    {formatPaiseToInr(opsData.inventory.capitalAtRiskPaise)}
                  </p>
                  <Link
                    to="/expiry-intelligence"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 mt-1"
                  >
                    Open Expiry Intelligence <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Already Expired Value</p>
                  <p className="text-2xl font-semibold text-rose-700 mt-1">
                    {formatPaiseToInr(opsData.inventory.expiredValuePaise)}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {opsData.inventory.expiredQty} expired • {opsData.inventory.quarantinedQty}{' '}
                    quarantined
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Expiry Write-Offs (Period)</p>
                  <p className="text-2xl font-semibold text-slate-900 mt-1">
                    {formatPaiseToInr(opsData.inventory.expiryWriteOffValuePaise)}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {opsData.inventory.expiryWriteOffQty} units •{' '}
                    {opsData.inventory.reorderRecommendationCount} reorders suggested
                  </p>
                </div>
              </div>

              {/* Stock Movement Trends */}
              <Card
                title="Stock Movement Trends"
                subtitle="Inflows (receipts/opening/returns) vs sales deductions & write-offs"
              >
                {opsData.inventory.stockMovementTrends.length === 0 ? (
                  <EmptyState compact icon={Boxes} title="No stock movements in this period." />
                ) : (
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={opsData.inventory.stockMovementTrends}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="inflowQty" name="Inflow" fill="#059669" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="saleOutflowQty" name="Sales Out" fill="#0284c7" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="writeOffQty" name="Write-Offs" fill="#e11d48" radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>

              {/* Supplier & Purchasing Analytics */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <Card
                  title="Purchase Spend Over Time (₹)"
                  subtitle={`${opsData.purchasing.purchaseCount} received PO(s) • ${opsData.purchasing.totalQtyReceived} units`}
                >
                  {opsData.purchasing.purchaseTrends.length === 0 ? (
                    <EmptyState compact icon={Truck} title="No received purchases in this period." />
                  ) : (
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={opsData.purchasing.purchaseTrends.map((t) => ({
                            ...t,
                            spendInr: paiseToRupees(t.spendPaise),
                          }))}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                          <YAxis tick={{ fontSize: 11 }} />
                          <Tooltip formatter={(val) => `₹${Number(val).toFixed(2)}`} />
                          <Bar dataKey="spendInr" name="Spend (₹)" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </Card>

                <Card title="Spending by Supplier" bodyClassName="p-0 overflow-hidden">
                  {opsData.purchasing.bySupplier.length === 0 ? (
                    <div className="p-5">
                      <EmptyState compact icon={Truck} title="No supplier spend data." />
                    </div>
                  ) : (
                    <div className="overflow-x-auto max-h-72 overflow-y-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 border-b border-slate-200 uppercase text-slate-500 sticky top-0">
                          <tr>
                            <th className="px-4 py-2.5">Supplier</th>
                            <th className="px-4 py-2.5 text-right">POs</th>
                            <th className="px-4 py-2.5 text-right">Units</th>
                            <th className="px-4 py-2.5 text-right">Spend</th>
                            <th className="px-4 py-2.5 text-right">Share</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {opsData.purchasing.bySupplier.map((s) => (
                            <tr key={s.supplierId}>
                              <td className="px-4 py-2.5">
                                <p className="font-medium text-slate-900">{s.supplierName}</p>
                                <p className="text-[11px] text-slate-400">
                                  {s.leadTimeDays}d lead time
                                </p>
                              </td>
                              <td className="px-4 py-2.5 text-right">{s.purchaseCount}</td>
                              <td className="px-4 py-2.5 text-right">{s.totalQtyReceived}</td>
                              <td className="px-4 py-2.5 text-right font-medium">
                                {formatPaiseToInr(s.totalSpendPaise)}
                              </td>
                              <td className="px-4 py-2.5 text-right">{s.spendSharePct}%</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              </div>

              {/* Stockout Analytics (Strictly separated confirmed vs observation vs low-confidence estimate) */}
              <Card
                title="Stockout & Missed Demand Analytics"
                subtitle="Confirmed customer requests are strictly separated from unquantified shelf-empty observations and estimates."
                action={
                  <Link
                    to="/alerts"
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
                  >
                    Manage Stockouts <ArrowRight className="h-3 w-3" />
                  </Link>
                }
              >
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-4">
                  <div className="rounded-lg border border-slate-200 p-3">
                    <p className="text-[11px] text-slate-500">Total Events</p>
                    <p className="text-xl font-semibold text-slate-900">
                      {opsData.stockouts.summary.totalEvents}
                    </p>
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3">
                    <p className="text-[11px] text-emerald-800">Confirmed Missed Qty</p>
                    <p className="text-xl font-semibold text-emerald-900">
                      {opsData.stockouts.summary.confirmedMissedQty}
                    </p>
                    <p className="text-[10px] text-emerald-700">
                      {opsData.stockouts.summary.quantifiedRequestCount} quantified request(s)
                    </p>
                  </div>
                  <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-3">
                    <p className="text-[11px] text-amber-800">Shelf-Empty Observations</p>
                    <p className="text-xl font-semibold text-amber-900">
                      {opsData.stockouts.summary.shelfEmptyObservationCount}
                    </p>
                    <p className="text-[10px] text-amber-700">Unquantified (not added to orders)</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-[11px] text-slate-500">Est. Missed Demand</p>
                      <StatusBadge variant="warning">
                        {opsData.stockouts.summary.estimateConfidence === 'low'
                          ? 'Low Conf.'
                          : 'N/A'}
                      </StatusBadge>
                    </div>
                    <p className="text-xl font-semibold text-slate-800">
                      {opsData.stockouts.summary.estimatedMissedDemandQty}
                    </p>
                    <p className="text-[10px] text-slate-500">Separate heuristic estimate</p>
                  </div>
                </div>

                {opsData.stockouts.topUnavailableProducts.length === 0 ? (
                  <EmptyState
                    compact
                    icon={AlertTriangle}
                    title="No stockout events in this period"
                    description="Log customer requests or empty-shelf sightings from the Alerts page."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5">Product</th>
                          <th className="px-4 py-2.5 text-right">Events</th>
                          <th className="px-4 py-2.5 text-right">Confirmed Missed</th>
                          <th className="px-4 py-2.5 text-right">Shelf-Empty Obs</th>
                          <th className="px-4 py-2.5 text-right">Est. Missed (Low Conf.)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {opsData.stockouts.topUnavailableProducts.map((p) => (
                          <tr
                            key={p.productId}
                            onClick={() => setDrilldownProductId(p.productId)}
                            className="hover:bg-slate-50 cursor-pointer"
                          >
                            <td className="px-4 py-2.5">
                              <p className="font-medium text-slate-900">{p.productName}</p>
                              <p className="font-mono text-[11px] text-slate-500">{p.productSku}</p>
                            </td>
                            <td className="px-4 py-2.5 text-right">{p.eventCount}</td>
                            <td className="px-4 py-2.5 text-right font-semibold text-emerald-700">
                              {p.confirmedMissedQty} {p.productUnit}
                            </td>
                            <td className="px-4 py-2.5 text-right text-amber-700">
                              {p.shelfEmptyObservationCount}
                            </td>
                            <td className="px-4 py-2.5 text-right text-slate-600">
                              {p.estimatedMissedDemandQty > 0
                                ? `~${p.estimatedMissedDemandQty} ${p.productUnit}`
                                : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          )}
        </>
      )}

      <ProductDrilldownModal
        productId={drilldownProductId}
        queryParams={queryParams}
        onClose={() => setDrilldownProductId(null)}
      />
    </div>
  );
}
