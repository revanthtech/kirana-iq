import { useEffect, useState, useCallback } from 'react';
import {
  Bell,
  RefreshCw,
  AlertTriangle,
  Check,
  Tag,
  ShoppingCart,
  Trash2,
  XCircle,
  Plus,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import Card from '../components/ui/Card.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import StatusBadge from '../components/ui/StatusBadge.jsx';
import { LoadingState, ErrorBanner } from '../components/ui/Feedback.jsx';
import LogStockoutModal from '../components/alerts/LogStockoutModal.jsx';
import {
  fetchAlerts,
  refreshAlerts,
  recordAlertAction,
  fetchStockouts,
  createStockout,
  fetchIntelligenceOverview,
  fetchProducts,
} from '../services/apiClient.js';
import { formatPaiseToInr } from '../utils/currency.js';
import { useAuth } from '../context/AuthContext.jsx';

const SEVERITY_VARIANT = {
  critical: 'danger',
  high: 'warning',
  medium: 'info',
  low: 'neutral',
};

const ALERT_TYPE_LABELS = {
  expiry_risk: 'Expiry Risk',
  expired_stock: 'Expired Stock',
  low_stock: 'Low Stock',
  stockout_risk: 'Stockout Risk',
  reorder_recommendation: 'Reorder',
  overstock: 'Overstock',
};

const STOCKOUT_TYPE_LABELS = {
  customer_request: 'Customer Request',
  shelf_empty: 'Shelf Empty',
  partial_fulfillment: 'Partial Fulfillment',
};

export default function AlertsPage() {
  const { canManageCatalog } = useAuth();
  const [activeTab, setActiveTab] = useState('alerts'); // 'alerts' | 'stockouts'

  const [overview, setOverview] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [alertPagination, setAlertPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [alertFilters, setAlertFilters] = useState({
    status: 'open_and_ack',
    severity: '',
    alertType: '',
    page: 1,
  });
  const [alertsLoading, setAlertsLoading] = useState(true);
  const [alertsError, setAlertsError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState('');
  const [busyAlertId, setBusyAlertId] = useState(null);

  // Stockouts tab
  const [stockouts, setStockouts] = useState([]);
  const [soPagination, setSoPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [soFilters, setSoFilters] = useState({ eventType: '', page: 1 });
  const [soLoading, setSoLoading] = useState(false);
  const [soError, setSoError] = useState('');
  const [soModalOpen, setSoModalOpen] = useState(false);
  const [products, setProducts] = useState([]);

  const loadOverview = useCallback(async () => {
    try {
      const data = await fetchIntelligenceOverview({ lookbackDays: 30, expiryHorizonDays: 14 });
      setOverview(data);
    } catch {
      // Non-blocking summary
    }
  }, []);

  const loadAlerts = useCallback(async () => {
    setAlertsLoading(true);
    setAlertsError('');
    try {
      const data = await fetchAlerts({ ...alertFilters, limit: 15 });
      setAlerts(data.items);
      setAlertPagination(data.pagination);
    } catch (err) {
      setAlertsError(err.message || 'Failed to load alerts.');
    } finally {
      setAlertsLoading(false);
    }
  }, [alertFilters]);

  const loadStockouts = useCallback(async () => {
    setSoLoading(true);
    setSoError('');
    try {
      const data = await fetchStockouts({ ...soFilters, limit: 15 });
      setStockouts(data.items);
      setSoPagination(data.pagination);
    } catch (err) {
      setSoError(err.message || 'Failed to load stockout events.');
    } finally {
      setSoLoading(false);
    }
  }, [soFilters]);

  useEffect(() => {
    loadOverview();
    loadAlerts();
  }, [loadOverview, loadAlerts]);

  useEffect(() => {
    if (activeTab === 'stockouts') loadStockouts();
  }, [activeTab, loadStockouts]);

  useEffect(() => {
    fetchProducts({ status: 'active', limit: 100 })
      .then((d) => setProducts(d.items || []))
      .catch(() => {});
  }, []);

  const handleRefreshEngine = async () => {
    setRefreshing(true);
    setRefreshMsg('');
    setAlertsError('');
    try {
      const res = await refreshAlerts({ lookbackDays: 30, expiryHorizonDays: 14 });
      setRefreshMsg(
        `Intelligence refreshed: ${res.createdCount} new alerts, ${res.updatedCount} updated.`
      );
      await Promise.all([loadAlerts(), loadOverview()]);
    } catch (err) {
      setAlertsError(err.message || 'Failed to refresh intelligence alerts.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleAction = async (alertId, actionType) => {
    setBusyAlertId(alertId);
    setAlertsError('');
    try {
      await recordAlertAction(alertId, { actionType });
      await loadAlerts();
    } catch (err) {
      setAlertsError(err.message || 'Could not record action.');
    } finally {
      setBusyAlertId(null);
    }
  };

  const handleLogStockout = async (payload) => {
    await createStockout(payload);
    await Promise.all([loadStockouts(), loadOverview()]);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Alerts & Missed Demand</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Actionable alerts ranked by severity and ₹ capital impact, with separate stockout tracking.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSoModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Log Stockout
          </button>
          {canManageCatalog && (
            <button
              type="button"
              disabled={refreshing}
              onClick={handleRefreshEngine}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              {refreshing ? 'Analyzing...' : 'Refresh Alerts'}
            </button>
          )}
        </div>
      </div>

      {/* Capital-at-Risk Summary Strip */}
      {overview && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Capital at Expiry Risk (14d)</p>
            <p className="text-2xl font-semibold text-amber-700 mt-1">
              {formatPaiseToInr(overview.summary.totalCapitalAtRiskPaise)}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {overview.summary.expiryRiskBatchCount} at-risk batches
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Already Expired (Cost)</p>
            <p className="text-2xl font-semibold text-rose-700 mt-1">
              {formatPaiseToInr(overview.summary.totalExpiredValuePaise)}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {overview.summary.expiredBatchCount} expired batches
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Cash Tied in Overstock</p>
            <p className="text-2xl font-semibold text-slate-900 mt-1">
              {formatPaiseToInr(overview.summary.totalOverstockValuePaise)}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {overview.summary.overstockProductCount} slow-moving SKUs
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Missed Demand (30d)</p>
            <p className="text-2xl font-semibold text-slate-900 mt-1">
              {overview.summary.missedDemandEventsCount}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {overview.summary.missedDemandQty} units (separate from sales)
            </p>
          </div>
        </div>
      )}

      {refreshMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
          {refreshMsg}
        </div>
      )}

      {/* Tabs */}
      <div className="border-b border-slate-200 flex gap-6">
        <button
          type="button"
          onClick={() => setActiveTab('alerts')}
          className={`pb-3 inline-flex items-center gap-2 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === 'alerts'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Bell className="h-4 w-4" />
          Action Alerts
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('stockouts')}
          className={`pb-3 inline-flex items-center gap-2 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === 'stockouts'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <AlertTriangle className="h-4 w-4" />
          Missed Demand (Stockouts)
        </button>
      </div>

      {/* Action Alerts Tab */}
      {activeTab === 'alerts' && (
        <div className="space-y-4">
          <Card bodyClassName="p-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={alertFilters.status}
                onChange={(e) => setAlertFilters((p) => ({ ...p, status: e.target.value, page: 1 }))}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
              >
                <option value="open_and_ack">Open & Acknowledged</option>
                <option value="open">Open only</option>
                <option value="acknowledged">Acknowledged</option>
                <option value="resolved">Resolved</option>
                <option value="dismissed">Dismissed</option>
                <option value="all">All statuses</option>
              </select>

              <select
                value={alertFilters.severity}
                onChange={(e) => setAlertFilters((p) => ({ ...p, severity: e.target.value, page: 1 }))}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
              >
                <option value="">All severities</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>

              <select
                value={alertFilters.alertType}
                onChange={(e) => setAlertFilters((p) => ({ ...p, alertType: e.target.value, page: 1 }))}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
              >
                <option value="">All alert types</option>
                {Object.entries(ALERT_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </Card>

          {alertsError && <ErrorBanner message={alertsError} onRetry={loadAlerts} />}

          {alertsLoading ? (
            <Card>
              <LoadingState label="Loading alerts..." />
            </Card>
          ) : alerts.length === 0 ? (
            <Card>
              <EmptyState
                icon={Bell}
                title="No alerts match current filters"
                description="Click Refresh Alerts to evaluate expiry risk, low stock, overstock, and reorder needs using your latest sales and inventory data."
              />
            </Card>
          ) : (
            <div className="space-y-3">
              {alerts.map((alert) => {
                const snap = alert.metricsSnapshot;
                const capitalPaise = snap?.capitalAtRiskPaise;
                const isClosed = alert.status === 'resolved' || alert.status === 'dismissed';

                return (
                  <Card key={alert.id} bodyClassName="p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <StatusBadge variant={SEVERITY_VARIANT[alert.severity] || 'neutral'} dot>
                            {alert.severity}
                          </StatusBadge>
                          <StatusBadge variant="neutral">
                            {ALERT_TYPE_LABELS[alert.alertType] || alert.alertType}
                          </StatusBadge>
                          <StatusBadge variant={alert.status === 'resolved' ? 'success' : 'neutral'}>
                            {alert.status}
                          </StatusBadge>
                          {alert.isDemo && (
                            <span className="text-[10px] font-medium uppercase text-amber-700">
                              Demo
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-semibold text-slate-900">{alert.title}</h3>
                      </div>

                      {typeof capitalPaise === 'number' && capitalPaise > 0 && (
                        <div className="text-right flex-shrink-0">
                          <p className="text-[10px] uppercase tracking-wider text-slate-400">
                            Est. Capital Impact
                          </p>
                          <p className="text-sm font-bold text-slate-900">
                            {formatPaiseToInr(capitalPaise)}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="rounded-lg bg-emerald-50/60 border border-emerald-100 px-3.5 py-2 text-xs text-emerald-900">
                      <strong>Recommended action:</strong> {alert.recommendedAction}
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">{alert.explanation}</p>

                    {!isClosed && (
                      <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
                        {alert.status === 'open' && (
                          <button
                            type="button"
                            disabled={busyAlertId === alert.id}
                            onClick={() => handleAction(alert.id, 'acknowledged')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Acknowledge
                          </button>
                        )}
                        {alert.alertType === 'expiry_risk' && (
                          <button
                            type="button"
                            disabled={busyAlertId === alert.id}
                            onClick={() => handleAction(alert.id, 'marked_discount')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                          >
                            <Tag className="h-3.5 w-3.5" />
                            Mark Discounted
                          </button>
                        )}
                        {['low_stock', 'stockout_risk', 'reorder_recommendation'].includes(
                          alert.alertType
                        ) && (
                          <button
                            type="button"
                            disabled={busyAlertId === alert.id}
                            onClick={() => handleAction(alert.id, 'created_purchase_order')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                          >
                            <ShoppingCart className="h-3.5 w-3.5" />
                            Mark Ordered
                          </button>
                        )}
                        {alert.alertType === 'expired_stock' && (
                          <button
                            type="button"
                            disabled={busyAlertId === alert.id}
                            onClick={() => handleAction(alert.id, 'wrote_off_expired')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-xs font-medium text-amber-800 hover:bg-amber-100 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Mark Written Off
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyAlertId === alert.id}
                          onClick={() => handleAction(alert.id, 'dismissed')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-500 hover:bg-slate-100 cursor-pointer"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Dismiss
                        </button>
                      </div>
                    )}
                  </Card>
                );
              })}

              <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                <span>
                  Page {alertPagination.page} of {alertPagination.totalPages} ({alertPagination.total}{' '}
                  total)
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={alertPagination.page <= 1}
                    onClick={() => setAlertFilters((p) => ({ ...p, page: p.page - 1 }))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={alertPagination.page >= alertPagination.totalPages}
                    onClick={() => setAlertFilters((p) => ({ ...p, page: p.page + 1 }))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Stockouts Tab */}
      {activeTab === 'stockouts' && (
        <div className="space-y-4">
          <Card bodyClassName="p-4 flex flex-wrap items-center justify-between gap-3">
            <select
              value={soFilters.eventType}
              onChange={(e) => setSoFilters((p) => ({ ...p, eventType: e.target.value, page: 1 }))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-emerald-600"
            >
              <option value="">All observation types</option>
              {Object.entries(STOCKOUT_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500">
              Strictly separate from sales revenue & POS receipts.
            </p>
          </Card>

          {soError && <ErrorBanner message={soError} onRetry={loadStockouts} />}

          <Card bodyClassName="p-0 overflow-hidden">
            {soLoading ? (
              <div className="p-6">
                <LoadingState label="Loading missed-demand events..." />
              </div>
            ) : stockouts.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={AlertTriangle}
                  title="No stockout events logged"
                  description="Record customer requests for out-of-stock products to improve reorder recommendations."
                />
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3 font-medium">Observed At</th>
                        <th className="px-4 py-3 font-medium">Product</th>
                        <th className="px-4 py-3 font-medium">Type</th>
                        <th className="px-4 py-3 font-medium text-right">Requested / Fulfilled</th>
                        <th className="px-4 py-3 font-medium">Notes</th>
                        <th className="px-4 py-3 font-medium">Logged By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {stockouts.map((ev) => (
                        <tr key={ev.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                            {ev.observedAt.replace('T', ' ').slice(0, 16)}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{ev.productName}</p>
                            <p className="font-mono text-[11px] text-slate-500">{ev.productSku}</p>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <StatusBadge variant="warning">
                              {STOCKOUT_TYPE_LABELS[ev.eventType] || ev.eventType}
                            </StatusBadge>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap text-slate-800">
                            {ev.requestedQty ?? '—'} / {ev.fulfilledQty} {ev.productUnit}
                          </td>
                          <td className="px-4 py-3 text-slate-600 max-w-xs truncate">
                            {ev.notes || '—'}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                            {ev.loggedByName || 'Staff'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Page {soPagination.page} of {soPagination.totalPages} ({soPagination.total}{' '}
                    total)
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={soPagination.page <= 1}
                      onClick={() => setSoFilters((p) => ({ ...p, page: p.page - 1 }))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={soPagination.page >= soPagination.totalPages}
                      onClick={() => setSoFilters((p) => ({ ...p, page: p.page + 1 }))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </Card>
        </div>
      )}

      <LogStockoutModal
        open={soModalOpen}
        products={products}
        onClose={() => setSoModalOpen(false)}
        onSubmit={handleLogStockout}
      />
    </div>
  );
}
