import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Store,
  Calendar,
  Boxes,
  CalendarClock,
  TrendingUp,
  AlertTriangle,
  ArrowRight,
  RefreshCw,
  CheckCircle2,
  Package,
  ReceiptText,
  Bell,
  ShoppingCart,
  BarChart3,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import Card from '../components/ui/Card.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import StatusBadge from '../components/ui/StatusBadge.jsx';
import { LoadingState, ErrorBanner } from '../components/ui/Feedback.jsx';
import {
  fetchApiHealth,
  fetchAnalyticsOverview,
  fetchOperationsAnalytics,
  fetchProductAnalytics,
} from '../services/apiClient.js';
import { formatPaiseToInr } from '../utils/currency.js';
import { useAuth } from '../context/AuthContext.jsx';

const QUICK_ACTIONS = [
  {
    label: 'Sales Analytics',
    description: 'Profit, trends & drill-downs',
    to: '/sales-analytics',
    icon: BarChart3,
  },
  {
    label: 'Billing (POS)',
    description: 'Camera & USB barcode checkout',
    to: '/billing',
    icon: ReceiptText,
  },
  {
    label: 'Expiry Intelligence',
    description: '₹ Capital at risk & discounts',
    to: '/expiry-intelligence',
    icon: CalendarClock,
  },
  {
    label: 'Alerts & Stockouts',
    description: 'Actions & missed demand log',
    to: '/alerts',
    icon: Bell,
  },
  {
    label: 'Inventory & Batches',
    description: 'Stock lots & movement ledger',
    to: '/inventory',
    icon: Boxes,
  },
  {
    label: 'Purchases',
    description: 'Receive distributor stock',
    to: '/purchases',
    icon: ShoppingCart,
  },
];

export default function DashboardPage() {
  const { user, store } = useAuth();
  const [health, setHealth] = useState({ state: 'loading', data: null, error: null });
  const [overview, setOverview] = useState(null);
  const [ops, setOps] = useState(null);
  const [prodData, setProdData] = useState(null);
  const [dashLoading, setDashLoading] = useState(true);

  const formattedDate = new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const loadHealth = async () => {
    setHealth({ state: 'loading', data: null, error: null });
    try {
      const data = await fetchApiHealth();
      setHealth({ state: 'ready', data, error: null });
    } catch (err) {
      setHealth({ state: 'error', data: null, error: err.message });
    }
  };

  const loadDashboard = async () => {
    setDashLoading(true);
    try {
      const [ov, op, pr] = await Promise.all([
        fetchAnalyticsOverview({ range: '30d' }),
        fetchOperationsAnalytics({ range: '30d' }),
        fetchProductAnalytics({ range: '30d' }),
      ]);
      setOverview(ov);
      setOps(op);
      setProdData(pr);
    } catch {
      // Keep honest empty state if fetch fails
    } finally {
      setDashLoading(false);
    }
  };

  useEffect(() => {
    loadHealth();
    loadDashboard();
  }, []);

  const hasSales = (overview?.kpis?.billCount || 0) > 0;
  const dailyTrend = (overview?.trends?.daily || []).map((d) => ({
    period: d.period.slice(5),
    salesInr: Number((d.netSalesPaise / 100).toFixed(2)),
  }));

  return (
    <div className="space-y-6">
      {/* Welcome & Store Context */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <StatusBadge variant={store?.isDemo ? 'warning' : 'success'}>
                {store?.isDemo ? 'Demo Workspace' : 'Active Workspace'}
              </StatusBadge>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <Calendar className="h-3.5 w-3.5" />
                {formattedDate}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900">
              Welcome back{user?.name ? `, ${user.name}` : ''}
            </h2>
            <p className="text-sm text-slate-500 mt-1 max-w-2xl">
              Live 30-day overview powered by your actual sales, batch costs, expiry risk, and
              missed-demand logs.
            </p>
          </div>

          <div className="flex-shrink-0 rounded-xl border border-slate-200 bg-slate-50 p-4 w-full lg:w-80">
            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-emerald-600 flex-shrink-0">
                <Store className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Store Information
                </p>
                <p className="text-sm font-semibold text-slate-800 mt-0.5 truncate">
                  {store?.name || 'Store'}
                </p>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {store?.code}
                  {store?.city ? ` • ${store.city}` : ''}
                  {store?.state ? `, ${store.state}` : ''}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Currency: {store?.currency || 'INR'} • Timezone: {store?.timezone || 'Asia/Kolkata'}
                </p>
                <Link
                  to="/sales-analytics"
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 mt-2"
                >
                  Open Full Analytics
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live 30d KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Net Sales (30d)</span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-semibold text-slate-900 mt-2">
            {dashLoading ? '—' : formatPaiseToInr(overview?.kpis?.netSalesPaise || 0)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {dashLoading ? 'Loading...' : `${overview?.kpis?.billCount || 0} completed bill(s)`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Gross Profit (30d)</span>
            <BarChart3 className="h-4 w-4 text-sky-600" />
          </div>
          <p className="text-2xl font-semibold text-emerald-700 mt-2">
            {dashLoading ? '—' : formatPaiseToInr(overview?.kpis?.grossProfitPaise || 0)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {overview?.kpis?.grossMarginPct !== null && overview?.kpis?.grossMarginPct !== undefined
              ? `${overview.kpis.grossMarginPct}% gross margin (before tax/opex)`
              : 'No sales yet'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Capital at Expiry Risk</span>
            <CalendarClock className="h-4 w-4 text-amber-600" />
          </div>
          <p className="text-2xl font-semibold text-amber-700 mt-2">
            {dashLoading ? '—' : formatPaiseToInr(ops?.inventory?.capitalAtRiskPaise || 0)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {ops ? `${formatPaiseToInr(ops.inventory.expiredValuePaise)} already expired` : 'Loading...'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Confirmed Missed Qty</span>
            <AlertTriangle className="h-4 w-4 text-rose-500" />
          </div>
          <p className="text-2xl font-semibold text-slate-900 mt-2">
            {dashLoading ? '—' : ops?.stockouts?.summary?.confirmedMissedQty || 0}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {ops
              ? `${ops.stockouts.summary.shelfEmptyObservationCount} shelf-empty obs (separate)`
              : 'Loading...'}
          </p>
        </div>
      </section>

      {/* Revenue Trend + Top Products */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2">
          <Card
            title="30-Day Net Sales Trend (₹)"
            subtitle="Daily revenue in store timezone"
            action={
              <Link
                to="/sales-analytics"
                className="text-xs font-medium text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
              >
                Explore <ArrowRight className="h-3 w-3" />
              </Link>
            }
          >
            {dashLoading ? (
              <LoadingState label="Loading sales trend..." />
            ) : !hasSales ? (
              <EmptyState
                compact
                icon={TrendingUp}
                title="No sales data available yet."
                description="Start recording sales in Billing (POS) to see live daily revenue trends."
              />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={dailyTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val) => `₹${Number(val).toFixed(2)}`} />
                    <Area
                      type="monotone"
                      dataKey="salesInr"
                      name="Net Sales (₹)"
                      stroke="#059669"
                      fill="#d1fae5"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </div>

        <Card
          title="Top Products (30d)"
          subtitle="Ranked by net revenue"
          action={
            <Link
              to="/sales-analytics"
              className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
            >
              View all
            </Link>
          }
        >
          {dashLoading ? (
            <LoadingState label="Loading products..." />
          ) : !prodData?.topByRevenue?.length ? (
            <EmptyState
              compact
              icon={Package}
              title="No top products yet."
              description="Complete sales in Billing (POS) to see top performers."
            />
          ) : (
            <ul className="space-y-2.5">
              {prodData.topByRevenue.slice(0, 5).map((p) => (
                <li
                  key={p.productId}
                  className="flex items-center justify-between gap-2 text-xs border-b border-slate-100 pb-2 last:border-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 truncate">{p.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {p.unitsSold} {p.unit} sold
                    </p>
                  </div>
                  <span className="font-semibold text-slate-900 whitespace-nowrap">
                    {formatPaiseToInr(p.netSalesPaise)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Quick Navigation Actions */}
      <Card
        title="Quick Navigation"
        subtitle="Jump directly to daily operations or intelligence tools."
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {QUICK_ACTIONS.map(({ label, description, to, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="group flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3.5 hover:border-emerald-300 hover:bg-emerald-50/40 transition-colors"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="h-9 w-9 rounded-lg bg-slate-100 text-slate-600 group-hover:bg-emerald-100 group-hover:text-emerald-700 flex items-center justify-center flex-shrink-0 transition-colors">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{label}</p>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">{description}</p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-slate-300 group-hover:text-emerald-600 flex-shrink-0 mt-1 transition-colors" />
            </Link>
          ))}
        </div>
      </Card>

      {/* Live Backend Connection Status */}
      <Card
        title="System Connection Status"
        subtitle="Live health check from the Express API (/api/health)."
        action={
          <button
            type="button"
            onClick={loadHealth}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        }
      >
        {health.state === 'loading' && <LoadingState label="Checking backend API status..." />}
        {health.state === 'error' && (
          <ErrorBanner
            message={`Backend API unreachable (${health.error}). Start server with npm run dev:server.`}
            onRetry={loadHealth}
          />
        )}
        {health.state === 'ready' && (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 flex-shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-900">
                  Connected to {health.data.service}
                </p>
                <p className="text-xs text-slate-500">
                  Environment: {health.data.environment} • Uptime: {health.data.uptimeSeconds}s
                </p>
              </div>
            </div>
            <StatusBadge
              variant={health.data.databaseStatus === 'connected' ? 'success' : 'warning'}
              dot
            >
              {health.data.databaseStatus === 'connected'
                ? `Database connected (${health.data.databaseMode})`
                : `Database ${health.data.databaseStatus || 'pending'}`}
            </StatusBadge>
          </div>
        )}
      </Card>
    </div>
  );
}
