import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Store,
  Calendar,
  Boxes,
  CalendarClock,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Activity,
  ArrowRight,
  RefreshCw,
  CheckCircle2,
  Package,
  ReceiptText,
  Bell,
  Sparkles,
  ShoppingCart,
} from 'lucide-react';
import Card from '../components/ui/Card.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import StatusBadge from '../components/ui/StatusBadge.jsx';
import { LoadingState, ErrorBanner } from '../components/ui/Feedback.jsx';
import { fetchApiHealth } from '../services/apiClient.js';
import { useAuth } from '../context/AuthContext.jsx';

const QUICK_ACTIONS = [
  {
    label: 'Products Catalog',
    description: 'SKUs, pricing & reorder levels',
    to: '/products',
    icon: Package,
  },
  {
    label: 'Inventory & Batches',
    description: 'Stock lots & expiry dates',
    to: '/inventory',
    icon: Boxes,
  },
  {
    label: 'Billing (POS)',
    description: 'FEFO batch-linked checkout',
    to: '/billing',
    icon: ReceiptText,
  },
  {
    label: 'Purchases',
    description: 'Receive distributor stock',
    to: '/purchases',
    icon: ShoppingCart,
  },
  {
    label: 'Expiry Intelligence',
    description: 'At-risk perishable batches',
    to: '/expiry-intelligence',
    icon: CalendarClock,
  },
  {
    label: 'AI Assistant',
    description: 'Grounded store explanations',
    to: '/ai-assistant',
    icon: Sparkles,
  },
];

const SUMMARY_SLOTS = [
  { label: 'Active SKUs', status: 'Not connected', icon: Package },
  { label: 'Expiring Soon', status: 'Not connected', icon: CalendarClock },
  { label: 'Stockout Alerts', status: 'Not connected', icon: AlertTriangle },
  { label: 'Open Alerts', status: 'Not connected', icon: Bell },
];

export default function DashboardPage() {
  const { user, store } = useAuth();
  const [health, setHealth] = useState({ state: 'loading', data: null, error: null });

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

  useEffect(() => {
    loadHealth();
  }, []);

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
              Manage your products and suppliers below. Analytics, expiry risk, stockout trends,
              and purchasing intelligence will populate in later phases once billing and inventory
              transactions are implemented.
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
                  to="/products"
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 mt-2"
                >
                  Open Products Catalog
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Honest Summary Strip (No invented numbers) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {SUMMARY_SLOTS.map(({ label, status, icon: Icon }) => (
          <div
            key={label}
            className="bg-white border border-slate-200 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">{label}</span>
              <Icon className="h-4 w-4 text-slate-400" />
            </div>
            <p className="text-2xl font-semibold text-slate-300 mt-2">—</p>
            <p className="text-xs text-slate-500 mt-1">{status}</p>
          </div>
        ))}
      </section>

      {/* Quick Navigation Actions */}
      <Card
        title="Quick Navigation"
        subtitle="Jump to any planned workspace module (business logic added in later phases)."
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

      {/* Core Intelligence Sections (Honest Empty States) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card
          title="Inventory Health"
          subtitle="Overall stock coverage across active batches."
          action={<StatusBadge variant="neutral">No Data</StatusBadge>}
        >
          <EmptyState
            compact
            icon={Boxes}
            title="No inventory data available yet."
            description="Add products and record opening stock or purchases to monitor healthy, low-stock, and overstock items."
          />
        </Card>

        <Card
          title="Expiry Alerts"
          subtitle="Perishable batches approaching or past expiry date."
          action={<StatusBadge variant="neutral">No Data</StatusBadge>}
        >
          <EmptyState
            compact
            icon={CalendarClock}
            title="No expiry alerts yet."
            description="Batch expiry tracking will highlight lots at risk of expiring before they sell once stock batches are recorded."
          />
        </Card>

        <Card
          title="Fast-Moving Products"
          subtitle="Top SKUs ranked by daily and weekly sales velocity."
          action={<StatusBadge variant="neutral">No Data</StatusBadge>}
        >
          <EmptyState
            compact
            icon={TrendingUp}
            title="No sales data available yet."
            description="Start recording sales to see analytics and identify fast-moving products."
          />
        </Card>

        <Card
          title="Slow-Moving Products"
          subtitle="Items with low turnover or excess capital tied up on shelves."
          action={<StatusBadge variant="neutral">No Data</StatusBadge>}
        >
          <EmptyState
            compact
            icon={TrendingDown}
            title="No sales data available yet."
            description="Start recording sales to see analytics and detect slow-moving inventory."
          />
        </Card>

        <Card
          title="Stockout Alerts"
          subtitle="Missed customer demand tracked separately from fulfilled sales."
          action={<StatusBadge variant="neutral">No Data</StatusBadge>}
        >
          <EmptyState
            compact
            icon={AlertTriangle}
            title="No stockout events recorded yet."
            description="Missed demand observations will appear here to support better reorder decisions without inflating sales totals."
          />
        </Card>

        <Card
          title="Recent Activity"
          subtitle="Latest stock movements, purchases, sales, and alert actions."
          action={<StatusBadge variant="neutral">No Data</StatusBadge>}
        >
          <EmptyState
            compact
            icon={Activity}
            title="No recent activity yet."
            description="Auditable stock movements, received purchases, completed bills, and alert responses will show up here."
          />
        </Card>
      </div>

      {/* Live Backend Connection Status (real API call) */}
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
